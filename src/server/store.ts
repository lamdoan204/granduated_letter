import { randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { EventInfo, Guest, State, Wish } from '../types'

const emptyEvent: EventInfo = {
  host: '', date: '', ceremony: '', meeting: '', school: '', address: '',
  gate: '', spot: '', contact: '', mapUrl: '', directions: '', gatePhoto: '',
}

let database: DatabaseSync | undefined

export function db(): DatabaseSync {
  if (database) return database
  const directory = process.env.DATA_DIR || '.data'
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const connection = new DatabaseSync(join(directory, 'invitations.sqlite'))
  connection.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS event (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS guests (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, note TEXT NOT NULL, photo TEXT NOT NULL,
      token TEXT UNIQUE, sent INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_attempts (attempted INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS wishes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS removed_wish_requests (request_id TEXT PRIMARY KEY);
    CREATE TRIGGER IF NOT EXISTS remember_removed_wish AFTER DELETE ON wishes
    BEGIN
      INSERT INTO removed_wish_requests (request_id) VALUES (OLD.request_id);
    END;
    CREATE TABLE IF NOT EXISTS wish_attempts (
      client TEXT NOT NULL,
      attempted INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS wish_attempts_client ON wish_attempts (client, attempted);
  `)
  // Additive migration: existing guests keep their data and get a blank sender.
  const guestColumns = connection.prepare('PRAGMA table_info(guests)').all()
  if (!guestColumns.some(column => String(column.name) === 'sender')) {
    connection.exec(`ALTER TABLE guests ADD COLUMN sender TEXT NOT NULL DEFAULT ''`)
  }
  database = connection
  return connection
}

function getEvent(): EventInfo {
  const row = db().prepare('SELECT data FROM event WHERE id = 1').get()
  return row ? JSON.parse(String(row.data)) : { ...emptyEvent }
}

export function getState(): State {
  const guests = db().prepare('SELECT * FROM guests ORDER BY rowid').all().map(row => ({
    id: String(row.id), name: String(row.name), sender: String(row.sender ?? ''), note: String(row.note),
    photo: String(row.photo), token: String(row.token ?? ''), sent: row.sent === 1,
  }))
  return { event: getEvent(), guests }
}

export function saveEvent(event: EventInfo): void {
  db().prepare('INSERT INTO event VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data')
    .run(JSON.stringify(event))
}

function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function saveGuest(guest: Pick<Guest, 'id' | 'name' | 'note' | 'photo'> & { sender?: string }): boolean {
  const { id, name, note, photo, sender } = guest
  if (id) {
    // sender === undefined: older clients omitting it must not lose a custom sender.
    // sender === '': explicitly cleared, falls back to the event host.
    return sender === undefined
      ? db().prepare('UPDATE guests SET name = ?, note = ?, photo = ? WHERE id = ?')
          .run(name, note, photo, id).changes !== 0
      : db().prepare('UPDATE guests SET name = ?, note = ?, photo = ?, sender = ? WHERE id = ?')
          .run(name, note, photo, sender, id).changes !== 0
  }
  db().prepare('INSERT INTO guests (id, name, note, photo, token, sent, sender) VALUES (?, ?, ?, ?, ?, 0, ?)')
    .run(randomUUID(), name, note, photo, newToken(), sender ?? '')
  return true
}

export function changeGuest(action: 'revoke' | 'rotate' | 'delete' | 'sent', id: string): boolean {
  switch (action) {
    case 'revoke':
      return db().prepare('UPDATE guests SET token = NULL, sent = 0 WHERE id = ?').run(id).changes !== 0
    case 'rotate':
      return db().prepare('UPDATE guests SET token = ?, sent = 0 WHERE id = ?').run(newToken(), id).changes !== 0
    case 'delete':
      return db().prepare('DELETE FROM guests WHERE id = ?').run(id).changes !== 0
    case 'sent':
      return db().prepare('UPDATE guests SET sent = 1 WHERE id = ?').run(id).changes !== 0
  }
}

export function getPublicEvent(): EventInfo {
  const { gatePhoto: _gate, stopPhotos: _stops, hallPhoto: _hall, dinner: _dinner, ...event } = getEvent()
  return { ...event, gatePhoto: '' }
}

export function getInvitation(token: string): { event: EventInfo, guest: Pick<Guest, 'name' | 'sender' | 'note' | 'photo'> } | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const row = db().prepare('SELECT name, sender, note, photo FROM guests WHERE token = ?').get(token)
  if (!row) return null
  return {
    event: getPublicEvent(),
    guest: { name: String(row.name), sender: String(row.sender ?? ''), note: String(row.note), photo: String(row.photo) },
  }
}

type WishRow = Record<string, unknown>

function toWish(row: WishRow): Wish {
  return {
    id: Number(row.id),
    name: String(row.name),
    message: String(row.message),
    createdAt: Number(row.created_at),
  }
}

const wishColumns = 'SELECT id, name, message, created_at FROM wishes'

export function listAllWishes(): Wish[] {
  const rows = db().prepare(wishColumns + ' ORDER BY id DESC').all() as WishRow[]
  return rows.map(toWish)
}

export function listWishes({ limit = 12, before }: { limit?: number, before?: number } = {}): { wishes: Wish[], nextCursor: number | null } {
  const connection = db()
  const params: number[] = []
  let sql = wishColumns
  if (before !== undefined) {
    sql += ' WHERE id < ?'
    params.push(before)
  }
  sql += ' ORDER BY id DESC LIMIT ?'
  params.push(limit + 1)
  const rows = connection.prepare(sql).all(...params) as WishRow[]
  const hasMore = rows.length > limit
  const wishes = rows.slice(0, limit).map(toWish)
  return {
    wishes,
    nextCursor: hasMore && wishes.length ? wishes[wishes.length - 1].id : null,
  }
}

function allowWishAttempt(connection: DatabaseSync, client: string): boolean {
  const now = Date.now()
  const windowMs = 10 * 60 * 1000
  const max = 20
  connection.prepare('DELETE FROM wish_attempts WHERE attempted <= ?').run(now - windowMs)
  const row = connection.prepare('SELECT COUNT(*) AS count FROM wish_attempts WHERE client = ? AND attempted > ?')
    .get(client, now - windowMs)
  if (Number(row?.count ?? 0) >= max) return false
  connection.prepare('INSERT INTO wish_attempts (client, attempted) VALUES (?, ?)').run(client, now)
  return true
}

export function addWish(input: { requestId: string, name: string, message: string }, client: string): { wish: Wish, created: boolean } | 'removed' | null {
  const connection = db()
  connection.exec('BEGIN IMMEDIATE')
  try {
    const existing = connection.prepare(wishColumns + ' WHERE request_id = ?').get(input.requestId)
    const removed = connection.prepare('SELECT 1 FROM removed_wish_requests WHERE request_id = ?').get(input.requestId)
    let result: { wish: Wish, created: boolean } | 'removed' | null = null
    if (existing) {
      result = { wish: toWish(existing), created: false }
    } else if (removed) {
      result = 'removed'
    } else if (allowWishAttempt(connection, client)) {
      const row = connection.prepare(`
        INSERT INTO wishes (request_id, name, message, created_at) VALUES (?, ?, ?, ?)
        RETURNING id, name, message, created_at
      `).get(input.requestId, input.name, input.message, Date.now()) as WishRow
      result = { wish: toWish(row), created: true }
    }
    connection.exec('COMMIT')
    return result
  } catch (cause) {
    connection.exec('ROLLBACK')
    throw cause
  }
}

export function deleteWish(id: number): boolean {
  return db().prepare('DELETE FROM wishes WHERE id = ?').run(id).changes !== 0
}

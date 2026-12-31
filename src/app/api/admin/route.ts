import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { changeGuest, db, deleteWish, getState, listAllWishes, saveEvent, saveGuest } from '../../../server/store'
import { field, InputError, readEvent, readGuest, record } from '../../../server/validation'

export const runtime = 'nodejs'

const cookieName = 'invitation_admin'
const sessionSeconds = 8 * 60 * 60
const loginWindow = 15 * 60 * 1000
const bodyLimit = 3_000_000
const eventBodyLimit = 14_000_000

function reply(data: unknown, status = 200, headers?: Record<string, string>) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  })
}

function error(message: string, status: number, headers?: Record<string, string>) {
  return reply({ error: message }, status, headers)
}

function adminState() {
  return { ...getState(), wishes: listAllWishes() }
}

function sessionDigest(token: string, password: string): string {
  return createHmac('sha256', password).update(token).digest('hex')
}

function session(request: NextRequest, password: string): string | null {
  const token = request.cookies.get(cookieName)?.value
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const digest = sessionDigest(token, password)
  return db().prepare('SELECT 1 FROM sessions WHERE digest = ? AND expires > ?')
    .get(digest, Date.now()) ? digest : null
}

function setCookie(response: NextResponse, request: NextRequest, value: string, maxAge: number) {
  response.cookies.set(cookieName, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || request.nextUrl.protocol === 'https:'
      || request.headers.get('origin')?.startsWith('https://') === true,
    sameSite: 'strict',
    path: '/api/admin',
    maxAge,
  })
  return response
}

function sameOrigin(request: NextRequest): boolean {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false
  const host = request.headers.get('host') ?? request.nextUrl.host
  const protocol = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.slice(0, -1)
  if (protocol !== 'http' && protocol !== 'https') return false
  const expected = URL.parse(`${protocol}://${host}`)
  return expected !== null && request.headers.get('origin') === expected.origin
}

async function body(request: NextRequest, password: string | undefined): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader()
  if (!reader) throw new InputError('Thiếu dữ liệu.')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let limit = bodyLimit
  let json = ''
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > limit && limit === bodyLimit && password && session(request, password)) {
        limit = eventBodyLimit
      }
      if (size > limit) {
        await reader.cancel()
        throw new InputError('Dữ liệu quá lớn.')
      }
      json += decoder.decode(chunk.value, { stream: true })
    }
    const data = record(JSON.parse(json + decoder.decode()))
    if (size > bodyLimit && data.action !== 'event') {
      throw new InputError('Dữ liệu quá lớn.')
    }
    return data
  } catch (cause) {
    if (cause instanceof InputError) throw cause
    throw new InputError('JSON không hợp lệ.')
  } finally {
    reader.releaseLock()
  }
}

function login(request: NextRequest, data: Record<string, unknown>, password: string) {
  const supplied = field(data.password, 'password', 4096)
  const now = Date.now()
  const cutoff = now - loginWindow
  const connection = db()
  connection.prepare('DELETE FROM login_attempts WHERE attempted <= ?').run(cutoff)
  const attempt = connection.prepare(`
    INSERT INTO login_attempts (attempted)
    SELECT ? WHERE (SELECT COUNT(*) FROM login_attempts WHERE attempted > ?) < 10
  `).run(now, cutoff)
  if (attempt.changes === 0) {
    return error('Quá nhiều lần đăng nhập. Vui lòng thử lại sau.', 429, { 'Retry-After': '900' })
  }

  const hash = (value: string) => createHash('sha256').update(value).digest()
  if (!timingSafeEqual(hash(supplied), hash(password))) return error('Mật khẩu không đúng.', 401)

  connection.prepare('DELETE FROM login_attempts').run()
  connection.prepare('DELETE FROM sessions WHERE expires <= ?').run(now)
  const previous = session(request, password)
  if (previous) connection.prepare('DELETE FROM sessions WHERE digest = ?').run(previous)
  const token = randomBytes(32).toString('base64url')
  connection.prepare('INSERT INTO sessions VALUES (?, ?)')
    .run(sessionDigest(token, password), now + sessionSeconds * 1000)
  return setCookie(reply(adminState()), request, token, sessionSeconds)
}

export function GET(request: NextRequest) {
  try {
    const password = process.env.ADMIN_PASSWORD
    if (!password || !session(request, password)) return error('Vui lòng đăng nhập.', 401)
    return reply(adminState())
  } catch (cause) {
    console.error('Admin GET failed', cause)
    return error('Không thể đọc dữ liệu quản trị.', 500)
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return error('Nguồn yêu cầu không hợp lệ.', 403)
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return error('Yêu cầu phải dùng JSON.', 415)
  }
  try {
    const password = process.env.ADMIN_PASSWORD
    const data = await body(request, password)
    if (data.action === 'login') {
      if (!password) return error('Chưa cấu hình mật khẩu quản trị.', 503)
      return login(request, data, password)
    }

    const digest = password ? session(request, password) : null
    if (!digest) return error('Vui lòng đăng nhập.', 401)

    switch (data.action) {
      case 'logout':
        db().prepare('DELETE FROM sessions WHERE digest = ?').run(digest)
        return setCookie(reply({}), request, '', 0)
      case 'event':
        saveEvent(readEvent(data.event))
        break
      case 'save':
        if (!saveGuest(readGuest(data.guest))) return error('Không tìm thấy khách.', 404)
        break
      case 'revoke':
      case 'rotate':
      case 'delete':
      case 'sent':
        if (!changeGuest(data.action, field(data.id, 'id', 64))) return error('Không tìm thấy khách.', 404)
        break
      case 'deleteWish': {
        const id = data.id
        if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
          throw new InputError('Mã lời chúc không hợp lệ.')
        }
        if (!deleteWish(id)) return error('Không tìm thấy lời chúc.', 404)
        break
      }
      default:
        return error('Thao tác không hợp lệ.', 400)
    }
    return reply(adminState())
  } catch (cause) {
    if (cause instanceof InputError) return error(cause.message, 400)
    console.error('Admin POST failed', cause)
    return error('Không thể xử lý yêu cầu quản trị.', 500)
  }
}

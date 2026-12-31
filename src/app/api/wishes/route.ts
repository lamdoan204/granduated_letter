import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { addWish, listWishes } from '../../../server/store'
import { InputError, readWish, record } from '../../../server/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const bodyLimit = 8_000

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

function error(message: string, status: number) {
  return reply({ error: message }, status)
}

function sameOrigin(request: NextRequest): boolean {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false
  const host = request.headers.get('host') ?? request.nextUrl.host
  const protocol = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.slice(0, -1)
  if (protocol !== 'http' && protocol !== 'https') return false
  const expected = URL.parse(`${protocol}://${host}`)
  return expected !== null && request.headers.get('origin') === expected.origin
}

async function body(request: NextRequest): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > bodyLimit) throw new InputError('Dữ liệu quá lớn.')
  const reader = request.body?.getReader()
  if (!reader) throw new InputError('Thiếu dữ liệu.')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let json = ''
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > bodyLimit) {
        await reader.cancel()
        throw new InputError('Dữ liệu quá lớn.')
      }
      json += decoder.decode(chunk.value, { stream: true })
    }
    return record(JSON.parse(json + decoder.decode()))
  } catch (cause) {
    if (cause instanceof InputError) throw cause
    throw new InputError('JSON không hợp lệ.')
  } finally {
    reader.releaseLock()
  }
}

function cursor(value: string | null, key: string): number | undefined {
  if (value === null || value === '') return undefined
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number <= 0) throw new InputError(`Mốc ${key} không hợp lệ.`)
  return number
}

function clientKey(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const ip = forwarded || request.headers.get('x-real-ip')?.trim() || 'local'
  return createHash('sha256').update(ip).digest('hex')
}

export function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams
    const requestedLimit = params.get('limit')
    const limit = requestedLimit === null || requestedLimit === '' ? 12 : Number(requestedLimit)
    if (!Number.isInteger(limit) || limit < 1 || limit > 30) {
      throw new InputError('Số lời chúc mỗi trang không hợp lệ.')
    }
    return reply(listWishes({ limit, before: cursor(params.get('before'), 'before') }))
  } catch (cause) {
    if (cause instanceof InputError) return error(cause.message, 400)
    console.error('Wishes GET failed', cause)
    return error('Không thể đọc bảng lời chúc.', 500)
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return error('Nguồn yêu cầu không hợp lệ.', 403)
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return error('Yêu cầu phải dùng JSON.', 415)
  }
  try {
    const input = readWish(await body(request))
    const result = addWish(input, clientKey(request))
    if (!result) return error('Bạn đã gửi quá nhiều lời chúc. Vui lòng thử lại sau.', 429)
    if (result === 'removed') return error('Lời chúc này đã được gỡ khỏi bảng.', 410)
    return reply({ wish: result.wish }, result.created ? 201 : 200)
  } catch (cause) {
    if (cause instanceof InputError) return error(cause.message, 400)
    console.error('Wishes POST failed', cause)
    return error('Không thể gửi lời chúc.', 500)
  }
}

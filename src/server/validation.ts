import type { Dinner, EventInfo, Guest, Place } from '../types'

export class InputError extends Error {}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InputError('Dữ liệu không hợp lệ.')
  return value as Record<string, unknown>
}

export function field(value: unknown, key: string, limit = 300): string {
  if (typeof value !== 'string' || value.length > limit || value.includes('\0')) {
    throw new InputError(`Trường ${key} không hợp lệ.`)
  }
  return value
}

function photo(value: unknown, key: string, limit = 2_800_000): string {
  const data = field(value, key, limit)
  if (data && (!/^data:image\/(?:jpeg|png|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)
    || (data.length - data.indexOf(',') - 1) % 4 !== 0)) {
    throw new InputError(`Ảnh ${key} không hợp lệ.`)
  }
  return data
}

function optionalField(value: unknown, key: string, limit = 300): string {
  return field(value === undefined ? '' : value, key, limit).trim()
}

function newMapUrl(value: unknown, key: string): string {
  const mapUrl = optionalField(value, key, 2048)
  if (mapUrl) {
    const url = URL.parse(mapUrl)
    if (!url || url.protocol !== 'https:' || url.username || url.password) {
      throw new InputError(`Đường dẫn bản đồ ${key} không hợp lệ.`)
    }
  }
  return mapUrl
}

function readPlaces(value: unknown): Place[] {
  if (!Array.isArray(value)) throw new InputError('Danh sách địa điểm không hợp lệ.')
  return value.map(item => {
    const place = record(item)
    const kind = place.kind
    if (kind !== 'wait' && kind !== 'store' && kind !== 'food') {
      throw new InputError('Loại địa điểm không hợp lệ.')
    }
    const name = field(place.name, 'places.name').trim()
    if (!name) throw new InputError('Vui lòng nhập tên địa điểm.')
    return {
      kind, name,
      address: optionalField(place.address, 'places.address', 1000),
      mapUrl: newMapUrl(place.mapUrl, 'places.mapUrl'),
    }
  })
}

// Legacy dinner data stays readable and savable even when incomplete.
function readDinner(value: unknown): Dinner | undefined {
  const dinner = record(value)
  const venue = optionalField(dinner.venue, 'dinner.venue')
  const time = optionalField(dinner.time, 'dinner.time')
  const address = optionalField(dinner.address, 'dinner.address', 1000)
  const mapUrl = optionalField(dinner.mapUrl, 'dinner.mapUrl', 2048)
  const note = optionalField(dinner.note, 'dinner.note', 10_000)
  if (!venue && !time && !address && !mapUrl && !note) return undefined
  return { venue, time, address, mapUrl, note }
}

export function readEvent(value: unknown): EventInfo {
  const event = record(value)
  const date = field(event.date, 'date', 10)
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date)
    || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) {
    throw new InputError('Ngày không hợp lệ.')
  }
  const ceremony = field(event.ceremony, 'ceremony', 5)
  const ceremonyEnd = event.ceremonyEnd === undefined ? undefined : field(event.ceremonyEnd, 'ceremonyEnd', 5)
  const meeting = field(event.meeting, 'meeting', 5)
  if ([ceremony, ceremonyEnd, meeting].some(time => time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) {
    throw new InputError('Giờ không hợp lệ.')
  }
  if (ceremonyEnd && (!ceremony || ceremonyEnd <= ceremony)) {
    throw new InputError('Giờ kết thúc phải sau giờ bắt đầu lễ.')
  }
  const mapUrl = field(event.mapUrl, 'mapUrl', 2048).trim()
  if (mapUrl) {
    const url = URL.parse(mapUrl)
    if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
      throw new InputError('Đường dẫn bản đồ không hợp lệ.')
    }
  }
  const result: EventInfo = {
    host: field(event.host, 'host'), date, ceremony, meeting,
    school: field(event.school, 'school'), address: field(event.address, 'address', 1000),
    gate: field(event.gate, 'gate'), spot: field(event.spot, 'spot'),
    contact: field(event.contact, 'contact'), mapUrl,
    directions: field(event.directions, 'directions', 10_000),
    gatePhoto: event.gatePhoto === undefined ? '' : photo(event.gatePhoto, 'gatePhoto'),
  }
  if (ceremonyEnd !== undefined) result.ceremonyEnd = ceremonyEnd
  if (event.stopPhotos !== undefined) {
    if (!Array.isArray(event.stopPhotos) || event.stopPhotos.length > 12) {
      throw new InputError('Chỉ được thêm tối đa 12 ảnh chỉ đường.')
    }
    result.stopPhotos = event.stopPhotos.map((value, index) => photo(value, `stopPhotos[${index}]`, 600_000))
  }
  if (event.hallPhoto !== undefined) {
    result.hallPhoto = photo(event.hallPhoto, 'hallPhoto', 600_000)
  }
  if (event.places !== undefined) result.places = readPlaces(event.places)
  if (event.dinner !== undefined) {
    const dinner = readDinner(event.dinner)
    if (dinner) result.dinner = dinner
  }
  return result
}

export function readGuest(value: unknown): Pick<Guest, 'id' | 'name' | 'note' | 'photo'> & { sender?: string } {
  const guest = record(value)
  const name = field(guest.name, 'name').trim()
  if (!name) throw new InputError('Vui lòng nhập tên khách.')
  // Undefined means an older client omitted sender: preserve any saved custom sender on edit.
  const sender = guest.sender === undefined ? undefined : optionalField(guest.sender, 'sender', 300)
  return {
    id: field(guest.id, 'id', 64), name, note: field(guest.note, 'note', 10_000),
    photo: photo(guest.photo, 'photo'),
    ...(sender === undefined ? {} : { sender }),
  }
}

function textLength(value: string): number {
  return [...value].length
}

export function readWish(value: unknown): { requestId: string, name: string, message: string } {
  const wish = record(value)
  const requestId = field(wish.requestId, 'requestId', 64)
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(requestId)) {
    throw new InputError('Mã lời chúc không hợp lệ.')
  }
  if (wish.name !== undefined && typeof wish.name !== 'string') {
    throw new InputError('Tên hiển thị không hợp lệ.')
  }
  const rawName = typeof wish.name === 'string' ? wish.name : ''
  if (rawName.includes('\0')) throw new InputError('Tên hiển thị không hợp lệ.')
  const name = rawName.trim()
  if (textLength(name) > 50) throw new InputError('Tên hiển thị tối đa 50 ký tự.')
  if (typeof wish.message !== 'string' || wish.message.includes('\0')) {
    throw new InputError('Lời chúc không hợp lệ.')
  }
  const message = wish.message.trim()
  const length = textLength(message)
  if (length < 1 || length > 500) {
    throw new InputError('Lời chúc phải từ 1 đến 500 ký tự.')
  }
  return { requestId, name: name || 'Ẩn danh', message }
}

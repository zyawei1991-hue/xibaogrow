export interface EventRecord {
  id: string
  eventType: string
  city: string
  title: string
  eventDate: string
  endDate?: string
  venue?: string
  latitude?: number | null
  longitude?: number | null
  priceRange?: string
  description?: string
  tags: string[]
  source?: string
  url?: string
}

export interface EventsStats {
  total: number
  this_week: number
  by_city: Array<{ city: string; count: number }>
  by_type: Array<{ type: string; count: number }>
}

export type TimeFilter = 'all' | 'this_week' | 'this_weekend' | 'next_week' | 'this_month'

const TYPE_META: Record<string, { label: string; emoji: string }> = {
  concert: { label: '演唱会', emoji: '🎤' },
  exhibition: { label: '展览', emoji: '🖼️' },
  show: { label: '演出', emoji: '🎭' },
  sports: { label: '体育', emoji: '⚽' },
  parenting: { label: '亲子', emoji: '🧒' },
  演唱会: { label: '演唱会', emoji: '🎤' },
  展览: { label: '展览', emoji: '🖼️' },
  阅读: { label: '阅读', emoji: '📚' },
  市集: { label: '市集', emoji: '🛍️' },
  博览会: { label: '博览会', emoji: '🏛️' },
  演出: { label: '演出', emoji: '🎭' },
  体育: { label: '体育', emoji: '⚽' },
  亲子: { label: '亲子', emoji: '🧒' },
}

export function getEventTypeMeta(type: string) {
  return TYPE_META[type] ?? { label: type || '其他', emoji: '📍' }
}

export function formatEventDate(event: Pick<EventRecord, 'eventDate' | 'endDate'>) {
  if (!event.eventDate) return '待定'
  if (event.endDate && event.endDate !== event.eventDate) {
    return `${event.eventDate} - ${event.endDate}`
  }
  return event.eventDate
}

export function hasCoordinates(event: Pick<EventRecord, 'latitude' | 'longitude'>) {
  return typeof event.latitude === 'number' && typeof event.longitude === 'number'
}

export function getAmapMarkerLink(event: Pick<EventRecord, 'latitude' | 'longitude' | 'title' | 'venue'>) {
  if (!hasCoordinates(event)) return ''
  const name = encodeURIComponent(event.venue || event.title)
  return `https://uri.amap.com/marker?position=${event.longitude},${event.latitude}&name=${name}`
}

export function getDistanceKm(
  from: { latitude: number; longitude: number },
  to: Pick<EventRecord, 'latitude' | 'longitude'>,
) {
  if (!hasCoordinates(to)) return null

  const radiusKm = 6371
  const toLatitude = to.latitude as number
  const toLongitude = to.longitude as number
  const toRadians = (value: number) => (value * Math.PI) / 180
  const lat1 = toRadians(from.latitude)
  const lat2 = toRadians(toLatitude)
  const deltaLat = toRadians(toLatitude - from.latitude)
  const deltaLng = toRadians(toLongitude - from.longitude)
  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) * Math.sin(deltaLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

  return radiusKm * c
}

export function formatDistanceKm(distanceKm: number | null | undefined) {
  if (distanceKm === null || distanceKm === undefined) return ''
  if (distanceKm < 1) return `${Math.round(distanceKm * 1000)}m`
  return `${distanceKm.toFixed(distanceKm < 10 ? 1 : 0)}km`
}

export function isFreePrice(priceRange?: string) {
  if (!priceRange) return false
  return priceRange.includes('免费')
}

export function isTbdPrice(priceRange?: string) {
  return priceRange === '待定'
}

export function isPaidPrice(priceRange?: string) {
  if (!priceRange) return false
  return !isFreePrice(priceRange) && !isTbdPrice(priceRange)
}

function parseDateOnly(value: string) {
  const match = value.match(/\d{4}-\d{2}-\d{2}/)
  if (!match) return null

  const parsed = new Date(`${match[0]}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed
}

function formatDateOnly(value: Date) {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDays(value: Date, days: number) {
  const next = new Date(value)
  next.setDate(next.getDate() + days)
  return next
}

function getToday() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

function getThisWeekendRange(today = getToday()) {
  const day = today.getDay()
  const daysUntilSaturday = day === 6 ? 0 : day === 0 ? 6 : 6 - day
  const saturday = addDays(today, daysUntilSaturday)
  const sunday = addDays(saturday, 1)
  return { from: saturday, to: sunday }
}

export function getTimeFilterDateRange(filter: TimeFilter) {
  if (filter === 'all') return null

  const today = getToday()

  if (filter === 'this_week') {
    return { from: formatDateOnly(today), to: formatDateOnly(addDays(today, 7)) }
  }

  if (filter === 'next_week') {
    return { from: formatDateOnly(addDays(today, 7)), to: formatDateOnly(addDays(today, 14)) }
  }

  if (filter === 'this_month') {
    return { from: formatDateOnly(today), to: formatDateOnly(addDays(today, 30)) }
  }

  const weekend = getThisWeekendRange(today)
  return { from: formatDateOnly(weekend.from), to: formatDateOnly(weekend.to) }
}

export function matchesTimeFilter(event: Pick<EventRecord, 'eventDate' | 'endDate'>, filter: TimeFilter) {
  if (filter === 'all' || !event.eventDate) return true

  if (event.eventDate.includes('长期')) return true

  const startDate = parseDateOnly(event.eventDate)
  if (!startDate) return false

  const endDate = event.endDate ? (parseDateOnly(event.endDate) ?? startDate) : startDate

  const today = getToday()
  const eventStart = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate())
  const eventEnd = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate())

  function overlaps(from: Date, to: Date) {
    return eventStart <= to && eventEnd >= from
  }

  if (filter === 'this_week') return overlaps(today, addDays(today, 7))
  if (filter === 'next_week') return overlaps(addDays(today, 7), addDays(today, 14))
  if (filter === 'this_month') return overlaps(today, addDays(today, 30))

  if (filter === 'this_weekend') {
    const { from: saturday, to: sunday } = getThisWeekendRange(today)
    return overlaps(saturday, sunday)
  }

  return true
}

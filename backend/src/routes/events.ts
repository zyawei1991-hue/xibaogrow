import { Prisma } from '@prisma/client'
import axios from 'axios'
import { Router } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { authenticate } from '../middleware/auth'

const router = Router()

const DEFAULT_LIMIT = 80
const MAX_LIMIT = 500
const MAP_LABELS = '123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

interface EventRow {
  id: string | number
  eventType: string | null
  city: string | null
  title: string
  eventDate: string | null
  endDate: string | null
  venue: string | null
  latitude: number | null
  longitude: number | null
  priceRange: string | null
  description: string | null
  tags: string[] | string | null
  source: string | null
  url: string | null
}

interface CountRow {
  count: number
}

interface CityCountRow {
  city: string | null
  count: number
}

interface TypeCountRow {
  eventType: string | null
  count: number
}

interface StaticMapMarker {
  title?: string
  latitude: number
  longitude: number
}

function normalizeTags(tags: EventRow['tags']): string[] {
  if (!tags) return []

  if (Array.isArray(tags)) {
    return tags.map((tag) => tag.trim()).filter(Boolean)
  }

  return tags
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function serializeEvent(row: EventRow) {
  return {
    id: String(row.id),
    eventType: row.eventType ?? '',
    city: row.city ?? '',
    title: row.title,
    eventDate: row.eventDate ?? '',
    endDate: row.endDate ?? undefined,
    venue: row.venue ?? undefined,
    latitude: toNumber(row.latitude),
    longitude: toNumber(row.longitude),
    priceRange: row.priceRange ?? undefined,
    description: row.description ?? undefined,
    tags: normalizeTags(row.tags),
    source: row.source ?? undefined,
    url: row.url ?? undefined,
  }
}

function parseLimit(input: unknown): number {
  const parsed = Number(input)
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_LIMIT
  return Math.min(Math.trunc(parsed), MAX_LIMIT)
}

function buildWhereClause(filters: Prisma.Sql[]): Prisma.Sql {
  if (filters.length === 0) return Prisma.empty
  return Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}`
}

function buildEventFilters(query: Record<string, unknown>): Prisma.Sql[] {
  const filters: Prisma.Sql[] = []
  const city = typeof query.city === 'string' ? query.city.trim() : ''
  const cities = typeof query.cities === 'string' ? query.cities.trim() : ''
  const type = typeof query.type === 'string' ? query.type.trim() : ''
  const keyword = typeof query.keyword === 'string' ? query.keyword.trim() : ''
  const from = typeof query.from === 'string' ? query.from.trim() : ''
  const to = typeof query.to === 'string' ? query.to.trim() : ''

  if (cities) {
    const cityList = cities
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)

    if (cityList.length > 0) {
      filters.push(Prisma.sql`city IN (${Prisma.join(cityList)})`)
    }
  } else if (city) {
    filters.push(Prisma.sql`city = ${city}`)
  }

  if (type) {
    filters.push(Prisma.sql`"eventType" = ${type}`)
  }

  if (keyword) {
    const fuzzy = `%${keyword}%`
    filters.push(
      Prisma.sql`(
        title ILIKE ${fuzzy}
        OR COALESCE(description, '') ILIKE ${fuzzy}
        OR COALESCE(venue, '') ILIKE ${fuzzy}
      )`,
    )
  }

  if (from && to) {
    filters.push(
      Prisma.sql`(
        "eventDate" ILIKE '%长期%'
        OR (
          substring("eventDate" from 1 for 10) ~ '^\\d{4}-\\d{2}-\\d{2}$'
          AND substring("eventDate" from 1 for 10)::date <= CAST(${to} AS date)
          AND COALESCE(
            CASE
              WHEN substring(COALESCE("endDate", '') from 1 for 10) ~ '^\\d{4}-\\d{2}-\\d{2}$'
                THEN substring(COALESCE("endDate", '') from 1 for 10)::date
              ELSE NULL
            END,
            substring("eventDate" from 1 for 10)::date
          ) >= CAST(${from} AS date)
        )
      )`,
    )
  } else if (from) {
    filters.push(
      Prisma.sql`(
        "eventDate" ILIKE '%长期%'
        OR (
          substring("eventDate" from 1 for 10) ~ '^\\d{4}-\\d{2}-\\d{2}$'
          AND COALESCE(
            CASE
              WHEN substring(COALESCE("endDate", '') from 1 for 10) ~ '^\\d{4}-\\d{2}-\\d{2}$'
                THEN substring(COALESCE("endDate", '') from 1 for 10)::date
              ELSE NULL
            END,
            substring("eventDate" from 1 for 10)::date
          ) >= CAST(${from} AS date)
        )
      )`,
    )
  } else if (to) {
    filters.push(
      Prisma.sql`(
        "eventDate" ILIKE '%长期%'
        OR (
          substring("eventDate" from 1 for 10) ~ '^\\d{4}-\\d{2}-\\d{2}$'
          AND substring("eventDate" from 1 for 10)::date <= CAST(${to} AS date)
        )
      )`,
    )
  }

  return filters
}

function buildMarkerString(markers: StaticMapMarker[]): string {
  return markers
    .slice(0, MAP_LABELS.length)
    .map((marker, index) => {
      const label = MAP_LABELS[index] ?? 'Z'
      return `mid,0xD86A3D,${label}:${marker.longitude},${marker.latitude}`
    })
    .join('|')
}

function computeMapViewport(markers: StaticMapMarker[]) {
  const lats = markers.map((marker) => marker.latitude)
  const lngs = markers.map((marker) => marker.longitude)
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const minLng = Math.min(...lngs)
  const maxLng = Math.max(...lngs)
  const centerLat = Number(((minLat + maxLat) / 2).toFixed(6))
  const centerLng = Number(((minLng + maxLng) / 2).toFixed(6))
  const span = Math.max(maxLat - minLat, maxLng - minLng)

  let zoom = 11
  if (span < 0.01) zoom = 14
  else if (span < 0.03) zoom = 13
  else if (span < 0.08) zoom = 12
  else if (span < 0.2) zoom = 11
  else if (span < 0.5) zoom = 10
  else if (span < 1) zoom = 9
  else zoom = 8

  return {
    centerLat,
    centerLng,
    zoom,
  }
}

router.get('/', authenticate, async (req, res) => {
  try {
    const limit = parseLimit(req.query.limit)
    const whereClause = buildWhereClause(buildEventFilters(req.query as Record<string, unknown>))

    const rows = await prisma.$queryRaw<EventRow[]>(Prisma.sql`
      SELECT
        id,
        "eventType",
        city,
        title,
        "eventDate",
        "endDate",
        venue,
        latitude,
        longitude,
        "priceRange",
        description,
        tags,
        source,
        url
      FROM public."Event"
      ${whereClause}
      ORDER BY
        CASE
          WHEN substring("eventDate" from 1 for 10) ~ '^\\d{4}-\\d{2}-\\d{2}$'
            THEN substring("eventDate" from 1 for 10)::date
          ELSE NULL
        END ASC NULLS LAST,
        "updatedAt" DESC NULLS LAST,
        "createdAt" DESC NULLS LAST
      LIMIT ${limit}
    `)

    const data = rows.map(serializeEvent)
    res.json({ code: 0, data, total: data.length })
  } catch (error) {
    console.error('获取活动列表失败:', error)
    res.status(500).json({ code: 500, error: '获取活动列表失败' })
  }
})

router.get('/meta/cities', authenticate, async (_req, res) => {
  try {
    const rows = await prisma.$queryRaw<Array<{ city: string | null }>>(Prisma.sql`
      SELECT DISTINCT city
      FROM public."Event"
      WHERE city IS NOT NULL AND city <> ''
      ORDER BY city ASC
    `)

    res.json({
      code: 0,
      data: rows.map((row) => row.city).filter((city): city is string => Boolean(city)),
    })
  } catch (error) {
    console.error('获取城市列表失败:', error)
    res.status(500).json({ code: 500, error: '获取城市列表失败' })
  }
})

router.get('/meta/stats', authenticate, async (_req, res) => {
  try {
    const [totalRow] = await prisma.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT COUNT(*)::int AS count
      FROM public."Event"
    `)

    const [thisWeekRow] = await prisma.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT COUNT(*)::int AS count
      FROM public."Event"
      WHERE
        substring("eventDate" from 1 for 10) ~ '^\\d{4}-\\d{2}-\\d{2}$'
        AND substring("eventDate" from 1 for 10)::date BETWEEN CURRENT_DATE AND CURRENT_DATE + 7
    `)

    const byCity = await prisma.$queryRaw<CityCountRow[]>(Prisma.sql`
      SELECT city, COUNT(*)::int AS count
      FROM public."Event"
      WHERE city IS NOT NULL AND city <> ''
      GROUP BY city
      ORDER BY COUNT(*) DESC, city ASC
      LIMIT 8
    `)

    const byType = await prisma.$queryRaw<TypeCountRow[]>(Prisma.sql`
      SELECT "eventType", COUNT(*)::int AS count
      FROM public."Event"
      WHERE "eventType" IS NOT NULL AND "eventType" <> ''
      GROUP BY "eventType"
      ORDER BY COUNT(*) DESC, "eventType" ASC
      LIMIT 8
    `)

    res.json({
      code: 0,
      data: {
        total: totalRow?.count ?? 0,
        this_week: thisWeekRow?.count ?? 0,
        by_city: byCity
          .filter((row) => row.city)
          .map((row) => ({ city: row.city as string, count: row.count })),
        by_type: byType
          .filter((row) => row.eventType)
          .map((row) => ({ type: row.eventType as string, count: row.count })),
      },
    })
  } catch (error) {
    console.error('获取活动统计失败:', error)
    res.status(500).json({ code: 500, error: '获取活动统计失败' })
  }
})

router.get('/:id', authenticate, async (req, res) => {
  try {
    const rows = await prisma.$queryRaw<EventRow[]>(Prisma.sql`
      SELECT
        id,
        "eventType",
        city,
        title,
        "eventDate",
        "endDate",
        venue,
        latitude,
        longitude,
        "priceRange",
        description,
        tags,
        source,
        url
      FROM public."Event"
      WHERE id::text = ${req.params.id}
      LIMIT 1
    `)

    const event = rows[0]
    if (!event) {
      return res.status(404).json({ code: 404, error: '活动不存在' })
    }

    res.json({ code: 0, data: serializeEvent(event) })
  } catch (error) {
    console.error('获取活动详情失败:', error)
    res.status(500).json({ code: 500, error: '获取活动详情失败' })
  }
})

router.post('/meta/static-map', authenticate, async (req, res) => {
  const schema = z.object({
    markers: z
      .array(
        z.object({
          title: z.string().optional(),
          latitude: z.number(),
          longitude: z.number(),
        }),
      )
      .min(1)
      .max(MAP_LABELS.length),
    size: z.enum(['list', 'detail']).optional(),
  })

  const parsed = schema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(422).json({ code: 422, error: '地图参数不合法' })
  }

  const amapKey = process.env.AMAP_KEY
  if (!amapKey) {
    return res.status(503).json({ code: 503, error: '地图服务暂未配置' })
  }

  try {
    const markers = parsed.data.markers
    const { centerLat, centerLng, zoom } = computeMapViewport(markers)
    const markerString = buildMarkerString(markers)
    const size = parsed.data.size === 'detail' ? '1120*560' : '960*560'

    const response = await axios.get<ArrayBuffer>('https://restapi.amap.com/v3/staticmap', {
      params: {
        key: amapKey,
        location: `${centerLng},${centerLat}`,
        zoom,
        size,
        scale: 2,
        traffic: 0,
        markers: markerString,
      },
      responseType: 'arraybuffer',
      timeout: 10000,
    })

    res.setHeader('Content-Type', response.headers['content-type'] || 'image/png')
    res.setHeader('Cache-Control', 'private, max-age=300')
    res.send(Buffer.from(response.data))
  } catch (error) {
    console.error('生成静态地图失败:', error)
    res.status(502).json({ code: 502, error: '地图生成失败' })
  }
})

export default router

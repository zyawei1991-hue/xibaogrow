import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  CalendarDays,
  ExternalLink,
  List,
  LocateFixed,
  MapPin,
  MapPinned,
  Search,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import StaticEventsMap from './StaticEventsMap'
import api from '../../lib/api'
import {
  EventRecord,
  formatDistanceKm,
  formatEventDate,
  getAmapMarkerLink,
  getDistanceKm,
  getEventTypeMeta,
  getTimeFilterDateRange,
  hasCoordinates,
  matchesTimeFilter,
} from '../../lib/events'

type ViewMode = 'list' | 'map'
type RadiusFilter = 'all' | '3' | '5' | '10' | '20'

const RADIUS_OPTIONS: Array<{ value: RadiusFilter; label: string }> = [
  { value: 'all', label: '全部距离' },
  { value: '3', label: '3km 内' },
  { value: '5', label: '5km 内' },
  { value: '10', label: '10km 内' },
  { value: '20', label: '20km 内' },
]

function EventSummaryCard({
  event,
  distanceKm,
  onOpenDetail,
}: {
  event: EventRecord
  distanceKm?: number | null
  onOpenDetail: (id: string) => void
}) {
  const typeMeta = getEventTypeMeta(event.eventType)
  const amapLink = getAmapMarkerLink(event)

  return (
    <article className="soft-panel rounded-[1.25rem] p-3.5 sm:rounded-[1.6rem] sm:p-4">
      <div className="flex items-start gap-3">
        <div className="flex min-w-[3.5rem] shrink-0 flex-col items-center justify-center rounded-[1rem] bg-primary-50 px-2.5 py-2.5 text-center text-primary-700 sm:min-w-[4.25rem] sm:rounded-[1.2rem] sm:px-3 sm:py-3">
          <span className="text-xl">{typeMeta.emoji}</span>
          <span className="mt-1 text-xs font-semibold">{typeMeta.label}</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <button
              type="button"
              onClick={() => onOpenDetail(event.id)}
              className="text-left text-sm font-semibold leading-5 text-ink-800 hover:text-primary-700 sm:leading-6"
            >
              {event.title}
            </button>

            <div className="flex shrink-0 flex-col items-end gap-1">
              {distanceKm !== undefined && distanceKm !== null && (
                <span className="rounded-full bg-sage-50 px-2.5 py-1 text-xs font-semibold text-sage-700">
                  {formatDistanceKm(distanceKm)}
                </span>
              )}
              {event.priceRange && (
                <span className="rounded-full bg-primary-50 px-2.5 py-1 text-xs font-medium text-primary-700">
                  {event.priceRange}
                </span>
              )}
            </div>
          </div>

          <div className="mt-2 space-y-1.5 text-xs leading-5 text-ink-500">
            <div className="flex items-center gap-2">
              <CalendarDays size={14} className="shrink-0" />
              <span>{formatEventDate(event)}</span>
            </div>

            {event.venue && (
              <div className="flex items-center gap-2">
                <MapPin size={14} className="shrink-0" />
                <span className="truncate">{event.venue}</span>
              </div>
            )}

            {event.city && <div>{event.city}</div>}
          </div>

          {event.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {event.tags.slice(0, 4).map((tag) => (
                <span key={tag} className="rounded-full bg-primary-50 px-2.5 py-1 text-xs text-primary-700">
                  {tag}
                </span>
              ))}
            </div>
          )}

          {event.description && (
            <p className="mt-3 text-sm leading-6 text-ink-500">{event.description}</p>
          )}

          <div className="mt-3 flex flex-wrap gap-2 sm:mt-4">
            <button type="button" onClick={() => onOpenDetail(event.id)} className="secondary-button !px-3 !py-2">
              查看详情
            </button>

            {event.url && (
              <a
                href={event.url}
                target="_blank"
                rel="noopener noreferrer"
                className="secondary-button !px-3 !py-2"
              >
                原文链接
                <ExternalLink size={14} />
              </a>
            )}

            {amapLink && (
              <a
                href={amapLink}
                target="_blank"
                rel="noopener noreferrer"
                className="secondary-button !px-3 !py-2"
              >
                高德导航
              </a>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}

export default function WeekendEventsPanel() {
  const navigate = useNavigate()
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [city, setCity] = useState('上海')
  const [keyword, setKeyword] = useState('')
  const [radiusFilter, setRadiusFilter] = useState<RadiusFilter>('all')
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null)
  const [locationError, setLocationError] = useState('')
  const [locating, setLocating] = useState(false)
  const [selectedMapEventId, setSelectedMapEventId] = useState<string | null>(null)

  const deferredKeyword = useDeferredValue(keyword.trim())
  const weekendRange = useMemo(() => getTimeFilterDateRange('this_weekend'), [])

  const { data: cities = [] } = useQuery<string[]>({
    queryKey: ['event-cities'],
    queryFn: async () => {
      const response = await api.get('/events/meta/cities')
      return response.data.data as string[]
    },
  })

  const {
    data: events = [],
    isLoading,
    isFetching,
  } = useQuery<EventRecord[]>({
    queryKey: ['weekend-events', city, deferredKeyword, weekendRange?.from, weekendRange?.to],
    queryFn: async () => {
      const response = await api.get('/events', {
        params: {
          city: city || undefined,
          keyword: deferredKeyword || undefined,
          from: weekendRange?.from,
          to: weekendRange?.to,
          limit: 500,
        },
      })

      return response.data.data as EventRecord[]
    },
  })

  const weekendEvents = useMemo(
    () => events.filter((event) => matchesTimeFilter(event, 'this_weekend')),
    [events],
  )

  const distanceByEventId = useMemo(() => {
    if (!userLocation) return new Map<string, number>()

    return new Map(
      weekendEvents
        .map((event) => [event.id, getDistanceKm(userLocation, event)] as const)
        .filter((entry): entry is readonly [string, number] => entry[1] !== null),
    )
  }, [weekendEvents, userLocation])

  const visibleEvents = useMemo(() => {
    const radiusKm = radiusFilter === 'all' ? null : Number(radiusFilter)
    const filtered = weekendEvents.filter((event) => {
      if (!radiusKm || !userLocation) return true
      const distance = distanceByEventId.get(event.id)
      return distance !== undefined && distance <= radiusKm
    })

    if (!userLocation) return filtered

    return [...filtered].sort((a, b) => {
      const distanceA = distanceByEventId.get(a.id) ?? Number.POSITIVE_INFINITY
      const distanceB = distanceByEventId.get(b.id) ?? Number.POSITIVE_INFINITY
      return distanceA - distanceB
    })
  }, [distanceByEventId, radiusFilter, userLocation, weekendEvents])

  const mapEvents = useMemo(
    () => visibleEvents.filter(hasCoordinates),
    [visibleEvents],
  )

  useEffect(() => {
    if (mapEvents.length === 0) {
      setSelectedMapEventId(null)
      return
    }

    if (!selectedMapEventId || !mapEvents.some((event) => event.id === selectedMapEventId)) {
      setSelectedMapEventId(mapEvents[0].id)
    }
  }, [mapEvents, selectedMapEventId])

  const selectedMapEvent =
    mapEvents.find((event) => event.id === selectedMapEventId) ?? mapEvents[0] ?? null

  function openDetail(eventId: string) {
    navigate(`/events/${eventId}`)
  }

  function locateNearbyEvents() {
    if (!navigator.geolocation) {
      setLocationError('当前浏览器不支持定位')
      return
    }

    setLocating(true)
    setLocationError('')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        })
        setRadiusFilter('10')
        setLocating(false)
        setViewMode('map')
      },
      () => {
        setLocationError('定位失败，可检查浏览器定位权限')
        setLocating(false)
      },
      {
        enableHighAccuracy: true,
        maximumAge: 300000,
        timeout: 10000,
      },
    )
  }

  function resetFilters() {
    setCity('上海')
    setKeyword('')
    setRadiusFilter('all')
  }

  return (
    <div className="space-y-4">
      <section className="glass-panel rounded-[1.5rem] px-4 py-4 sm:rounded-[2rem] sm:px-6 sm:py-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <div>
              <p className="section-kicker">周末活动</p>
              <h3 className="text-xl font-semibold leading-7 text-ink-800 sm:text-2xl">直接看活动，不再单独跳转活动库</h3>
            </div>
            <p className="page-copy hidden max-w-none sm:block">
              这里直接展示已经整理入库的亲子活动。默认看本周末结果，可在列表和地图之间切换。
            </p>
            <div className="flex flex-wrap gap-2">
              <span className="status-pill">{isLoading ? '活动加载中' : `${weekendEvents.length} 个周末活动`}</span>
              <span className="status-pill">{mapEvents.length} 个可上图</span>
              {city && <span className="status-pill">{city}</span>}
            </div>
          </div>

          <div className="flex items-center gap-2 self-start">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={[
                'secondary-button !px-3 !py-2',
                viewMode === 'list' ? '!border-primary-200 !text-primary-700' : '',
              ].join(' ')}
            >
              <List size={16} />
              列表
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={[
                'secondary-button !px-3 !py-2',
                viewMode === 'map' ? '!border-primary-200 !text-primary-700' : '',
              ].join(' ')}
            >
              <MapPinned size={16} />
              地图
            </button>
          </div>
        </div>
      </section>

      <section className="soft-panel rounded-[1.35rem] p-4 sm:rounded-[1.85rem] sm:p-6">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(12rem,0.75fr)_minmax(11rem,0.65fr)_auto]">
          <label className="space-y-2 text-sm font-medium text-ink-600">
            搜索活动
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索标题、地点或关键词"
                className="w-full py-3 pl-10 pr-4"
              />
            </div>
          </label>

          <label className="space-y-2 text-sm font-medium text-ink-600">
            城市
            <select
              value={city}
              onChange={(event) => setCity(event.target.value)}
              className="w-full px-4 py-3"
            >
              <option value="">全部城市</option>
              {cities.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 text-sm font-medium text-ink-600">
            距离
            <select
              value={radiusFilter}
              onChange={(event) => setRadiusFilter(event.target.value as RadiusFilter)}
              disabled={!userLocation}
              className="w-full px-4 py-3 disabled:opacity-60"
            >
              {RADIUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col justify-end gap-2">
            <button
              type="button"
              onClick={locateNearbyEvents}
              disabled={locating}
              className="secondary-button h-[3.1rem] !px-3 !py-2"
            >
              <LocateFixed size={16} />
              {locating ? '定位中' : userLocation ? '更新定位' : '定位附近'}
            </button>
          </div>
        </div>

        {(locationError || userLocation) && (
          <div className="mt-3 text-xs leading-5 text-ink-500">
            {locationError || `已按你的位置排序，当前显示 ${visibleEvents.length} 个匹配活动。`}
          </div>
        )}

        {(city !== '上海' || keyword) && (
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={resetFilters} className="secondary-button !px-3 !py-2">
              恢复默认
            </button>
          </div>
        )}
      </section>

      {viewMode === 'list' && (
        <section className="space-y-4">
          {isLoading && (
            <div className="empty-state">
              <p className="text-sm text-ink-500">正在加载周末活动...</p>
            </div>
          )}

          {!isLoading && visibleEvents.length === 0 && (
            <div className="empty-state space-y-2">
              <h3 className="text-lg font-semibold text-ink-800">这个筛选条件下还没有周末活动</h3>
              <p className="text-sm leading-6 text-ink-500">
                可以换个城市，或者清空搜索条件后再看。
              </p>
            </div>
          )}

          {visibleEvents.map((event) => (
            <EventSummaryCard
              key={event.id}
              event={event}
              distanceKm={distanceByEventId.get(event.id)}
              onOpenDetail={openDetail}
            />
          ))}

          {isFetching && !isLoading && (
            <div className="text-center text-sm text-ink-400">正在更新活动结果...</div>
          )}
        </section>
      )}

      {viewMode === 'map' && (
        <section className="space-y-4">
          <StaticEventsMap
            markers={mapEvents.map((event) => ({
              id: event.id,
              title: event.title,
              subtitle: [
                distanceByEventId.has(event.id) ? formatDistanceKm(distanceByEventId.get(event.id)) : '',
                formatEventDate(event),
                event.venue,
              ].filter(Boolean).join(' · '),
              latitude: event.latitude as number,
              longitude: event.longitude as number,
            }))}
            selectedId={selectedMapEventId}
            onSelect={setSelectedMapEventId}
            emptyTitle="暂无可展示的地图点位"
            emptyDescription="当前周末活动里还没有带坐标的数据，先切回列表浏览，后续补齐坐标后会自动显示在地图上。"
          />

          {selectedMapEvent && (
            <EventSummaryCard
              event={selectedMapEvent}
              distanceKm={distanceByEventId.get(selectedMapEvent.id)}
              onOpenDetail={openDetail}
            />
          )}

          {!isLoading && weekendEvents.length > mapEvents.length && (
            <div className="soft-panel rounded-[1.4rem] px-4 py-3 text-sm text-ink-500">
              还有 {weekendEvents.length - mapEvents.length} 个活动暂时没有坐标，所以只在列表里展示。
            </div>
          )}

          {(isFetching || isLoading) && (
            <div className="text-center text-sm text-ink-400">正在更新地图结果...</div>
          )}
        </section>
      )}
    </div>
  )
}

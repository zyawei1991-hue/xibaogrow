import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  CalendarDays,
  ExternalLink,
  List,
  MapPin,
  MapPinned,
  Search,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import StaticEventsMap from '../components/events/StaticEventsMap'
import api from '../lib/api'
import {
  EventRecord,
  EventsStats,
  TimeFilter,
  formatEventDate,
  getAmapMarkerLink,
  getEventTypeMeta,
  getTimeFilterDateRange,
  hasCoordinates,
  isFreePrice,
  isPaidPrice,
  isTbdPrice,
  matchesTimeFilter,
} from '../lib/events'

type ViewMode = 'list' | 'map'
type PriceFilter = 'all' | 'free' | 'paid' | 'tbd'

const TIME_OPTIONS: Array<{ value: TimeFilter; label: string }> = [
  { value: 'all', label: '全部时间' },
  { value: 'this_week', label: '本周' },
  { value: 'this_weekend', label: '本周末' },
  { value: 'next_week', label: '下周' },
  { value: 'this_month', label: '本月' },
]

const PRICE_OPTIONS: Array<{ value: PriceFilter; label: string }> = [
  { value: 'all', label: '全部费用' },
  { value: 'free', label: '免费' },
  { value: 'paid', label: '付费' },
  { value: 'tbd', label: '待定' },
]

const TYPE_OPTIONS = ['演唱会', '展览', '阅读', '市集', '博览会', '演出', '体育', '亲子']

function matchesPriceFilter(event: EventRecord, filter: PriceFilter) {
  if (filter === 'all') return true
  if (filter === 'free') return isFreePrice(event.priceRange)
  if (filter === 'paid') return isPaidPrice(event.priceRange)
  return isTbdPrice(event.priceRange)
}

function EventSummaryCard({
  event,
  onOpenDetail,
}: {
  event: EventRecord
  onOpenDetail: (id: string) => void
}) {
  const typeMeta = getEventTypeMeta(event.eventType)
  const amapLink = getAmapMarkerLink(event)

  return (
    <article className="soft-panel rounded-[1.6rem] p-4">
      <div className="flex items-start gap-3">
        <div className="flex min-w-[4.25rem] shrink-0 flex-col items-center justify-center rounded-[1.2rem] bg-primary-50 px-3 py-3 text-center text-primary-700">
          <span className="text-xl">{typeMeta.emoji}</span>
          <span className="mt-1 text-xs font-semibold">{typeMeta.label}</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <button
              type="button"
              onClick={() => onOpenDetail(event.id)}
              className="text-left text-sm font-semibold leading-6 text-ink-800 hover:text-primary-700"
            >
              {event.title}
            </button>

            {event.priceRange && (
              <span
                className={[
                  'rounded-full px-2.5 py-1 text-xs font-medium',
                  isFreePrice(event.priceRange)
                    ? 'bg-sage-50 text-sage-700'
                    : isTbdPrice(event.priceRange)
                      ? 'bg-sand-100 text-ink-500'
                      : 'bg-primary-50 text-primary-700',
                ].join(' ')}
              >
                {event.priceRange}
              </span>
            )}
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

          <div className="mt-4 flex flex-wrap gap-2">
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

export default function EventsPage() {
  const navigate = useNavigate()
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [filters, setFilters] = useState({
    city: '',
    type: '',
    keyword: '',
  })
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all')
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all')
  const [selectedMapEventId, setSelectedMapEventId] = useState<string | null>(null)

  const deferredKeyword = useDeferredValue(filters.keyword.trim())
  const timeRange = useMemo(() => getTimeFilterDateRange(timeFilter), [timeFilter])

  const { data: cities = [] } = useQuery<string[]>({
    queryKey: ['event-cities'],
    queryFn: async () => {
      const response = await api.get('/events/meta/cities')
      return response.data.data as string[]
    },
  })

  const { data: stats } = useQuery<EventsStats>({
    queryKey: ['event-stats'],
    queryFn: async () => {
      const response = await api.get('/events/meta/stats')
      return response.data.data as EventsStats
    },
  })

  const {
    data: events = [],
    isLoading,
    isFetching,
  } = useQuery<EventRecord[]>({
    queryKey: ['events', filters.city, filters.type, deferredKeyword, timeRange?.from, timeRange?.to],
    queryFn: async () => {
      const response = await api.get('/events', {
        params: {
          city: filters.city || undefined,
          type: filters.type || undefined,
          keyword: deferredKeyword || undefined,
          from: timeRange?.from,
          to: timeRange?.to,
          limit: 500,
        },
      })

      return response.data.data as EventRecord[]
    },
  })

  const filteredEvents = useMemo(() => {
    return events.filter((event) => {
      if (!matchesPriceFilter(event, priceFilter)) return false
      if (!matchesTimeFilter(event, timeFilter)) return false
      return true
    })
  }, [events, priceFilter, timeFilter])

  const mapEvents = useMemo(
    () => filteredEvents.filter(hasCoordinates),
    [filteredEvents],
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

  function resetFilters() {
    setFilters({ city: '', type: '', keyword: '' })
    setPriceFilter('all')
    setTimeFilter('all')
  }

  return (
    <div className="space-y-6">
      <section className="glass-panel rounded-[2rem] px-5 py-6 sm:px-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => navigate(-1)} className="icon-button" aria-label="返回">
                <ArrowLeft size={18} />
              </button>
              <div>
                <p className="section-kicker">活动库</p>
                <h1 className="page-title">周末活动</h1>
              </div>
            </div>

            <p className="page-copy">
              这里不再做实时抓取展示，前端只展示已经整理进活动库的内容。你可以按城市、类型、时间和费用筛选，也可以切到地图模式查看点位分布。
            </p>

            <div className="flex flex-wrap gap-2">
              <span className="status-pill">{isLoading ? '活动加载中' : `${filteredEvents.length} 个结果`}</span>
              <span className="status-pill">{stats ? `活动库总量 ${stats.total}` : '活动库统计加载中'}</span>
              <span className="status-pill">{mapEvents.length} 个活动可上图</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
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

      <section className="soft-panel rounded-[1.85rem] p-5 sm:p-6">
        <div className="grid gap-3 lg:grid-cols-[1.3fr_repeat(4,minmax(0,1fr))]">
          <label className="space-y-2 text-sm font-medium text-ink-600">
            搜索活动
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
              <input
                value={filters.keyword}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    keyword: event.target.value,
                  }))
                }
                placeholder="搜索标题、地点或关键词"
                className="w-full py-3 pl-10 pr-4"
              />
            </div>
          </label>

          <label className="space-y-2 text-sm font-medium text-ink-600">
            城市
            <select
              value={filters.city}
              onChange={(event) => setFilters((current) => ({ ...current, city: event.target.value }))}
              className="w-full px-4 py-3"
            >
              <option value="">全部城市</option>
              {cities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 text-sm font-medium text-ink-600">
            类型
            <select
              value={filters.type}
              onChange={(event) => setFilters((current) => ({ ...current, type: event.target.value }))}
              className="w-full px-4 py-3"
            >
              <option value="">全部类型</option>
              {TYPE_OPTIONS.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 text-sm font-medium text-ink-600">
            时间
            <select
              value={timeFilter}
              onChange={(event) => setTimeFilter(event.target.value as TimeFilter)}
              className="w-full px-4 py-3"
            >
              {TIME_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 text-sm font-medium text-ink-600">
            费用
            <select
              value={priceFilter}
              onChange={(event) => setPriceFilter(event.target.value as PriceFilter)}
              className="w-full px-4 py-3"
            >
              {PRICE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {(filters.city || filters.type || filters.keyword || priceFilter !== 'all' || timeFilter !== 'all') && (
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={resetFilters} className="secondary-button !px-3 !py-2">
              清空筛选
            </button>
          </div>
        )}
      </section>

      {stats && (
        <section className="grid gap-3 sm:grid-cols-3">
          <div className="metric-card">
            <p className="text-sm text-ink-500">活动库总量</p>
            <p className="mt-3 metric-value">{stats.total}</p>
          </div>
          <div className="metric-card">
            <p className="text-sm text-ink-500">未来 7 天</p>
            <p className="mt-3 metric-value">{stats.this_week}</p>
          </div>
          <div className="metric-card">
            <p className="text-sm text-ink-500">最活跃城市</p>
            <p className="mt-3 metric-value">{stats.by_city[0]?.city ?? '待补充'}</p>
          </div>
        </section>
      )}

      {viewMode === 'list' && (
        <section className="space-y-4">
          {isLoading && (
            <div className="empty-state">
              <p className="text-sm text-ink-500">正在加载活动...</p>
            </div>
          )}

          {!isLoading && filteredEvents.length === 0 && (
            <div className="empty-state space-y-2">
              <h3 className="text-lg font-semibold text-ink-800">没有符合条件的活动</h3>
              <p className="text-sm leading-6 text-ink-500">可以先放宽筛选条件，或者稍后再导入新的活动内容。</p>
            </div>
          )}

          {!isLoading && filteredEvents.length > 0 && (
            <div className="space-y-3">
              {filteredEvents.map((event) => (
                <EventSummaryCard key={event.id} event={event} onOpenDetail={openDetail} />
              ))}
            </div>
          )}
        </section>
      )}

      {viewMode === 'map' && (
        <section className="space-y-4">
          <StaticEventsMap
            markers={mapEvents.map((event) => ({
              id: event.id,
              title: event.title,
              subtitle: [formatEventDate(event), event.venue].filter(Boolean).join(' · '),
              latitude: event.latitude as number,
              longitude: event.longitude as number,
            }))}
            selectedId={selectedMapEventId}
            onSelect={setSelectedMapEventId}
            emptyDescription="当前筛选结果里没有带坐标的活动。后续导入时补齐经纬度，这里就会自动显示点位。"
          />

          {selectedMapEvent && (
            <EventSummaryCard event={selectedMapEvent} onOpenDetail={openDetail} />
          )}

          {!isLoading && filteredEvents.length > mapEvents.length && (
            <div className="soft-panel rounded-[1.4rem] px-4 py-3 text-sm text-ink-500">
              还有 {filteredEvents.length - mapEvents.length} 个活动暂时没有坐标，所以只在列表里展示。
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

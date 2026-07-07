import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  CalendarDays,
  ExternalLink,
  MapPin,
  MapPinned,
  Tags,
} from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import StaticEventsMap from '../components/events/StaticEventsMap'
import api from '../lib/api'
import {
  EventRecord,
  formatEventDate,
  getAmapMarkerLink,
  getEventTypeMeta,
  hasCoordinates,
} from '../lib/events'

export default function EventDetailPage() {
  const navigate = useNavigate()
  const { eventId } = useParams<{ eventId: string }>()

  const { data: event, isLoading } = useQuery<EventRecord | null>({
    queryKey: ['event', eventId],
    queryFn: async () => {
      const response = await api.get(`/events/${eventId}`)
      return response.data.data as EventRecord
    },
    enabled: Boolean(eventId),
  })

  if (isLoading) {
    return (
      <div className="empty-state">
        <p className="text-sm text-ink-500">正在加载活动详情...</p>
      </div>
    )
  }

  if (!event) {
    return (
      <div className="empty-state space-y-3">
        <h2 className="text-lg font-semibold text-ink-800">活动不存在</h2>
        <button type="button" onClick={() => navigate('/events')} className="primary-button">
          返回活动列表
        </button>
      </div>
    )
  }

  const typeMeta = getEventTypeMeta(event.eventType)
  const amapLink = getAmapMarkerLink(event)

  return (
    <div className="space-y-6">
      <section className="glass-panel rounded-[2rem] px-5 py-6 sm:px-7">
        <div className="flex items-start gap-4">
          <button type="button" onClick={() => navigate('/events')} className="icon-button" aria-label="返回活动列表">
            <ArrowLeft size={18} />
          </button>

          <div className="min-w-0 flex-1 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-primary-50 px-3 py-1.5 text-sm font-medium text-primary-700">
                <span>{typeMeta.emoji}</span>
                {typeMeta.label}
              </span>
              {event.city && <span className="status-pill">{event.city}</span>}
              {event.priceRange && <span className="status-pill">{event.priceRange}</span>}
            </div>

            <div className="space-y-3">
              <h1 className="page-title !text-[2rem] sm:!text-[2.2rem]">{event.title}</h1>
              {event.description && <p className="page-copy max-w-none">{event.description}</p>}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="space-y-4">
          <div className="soft-panel rounded-[1.75rem] p-5">
            <h2 className="text-lg font-semibold text-ink-800">活动信息</h2>

            <div className="mt-5 space-y-4 text-sm text-ink-600">
              <div className="flex items-start gap-3">
                <CalendarDays size={18} className="mt-0.5 shrink-0 text-primary-600" />
                <div>
                  <p className="font-medium text-ink-800">时间</p>
                  <p className="mt-1">{formatEventDate(event)}</p>
                </div>
              </div>

              {event.venue && (
                <div className="flex items-start gap-3">
                  <MapPin size={18} className="mt-0.5 shrink-0 text-primary-600" />
                  <div>
                    <p className="font-medium text-ink-800">地点</p>
                    <p className="mt-1">{event.venue}</p>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-3">
                <Tags size={18} className="mt-0.5 shrink-0 text-primary-600" />
                <div>
                  <p className="font-medium text-ink-800">标签</p>
                  {event.tags.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {event.tags.map((tag) => (
                        <span key={tag} className="rounded-full bg-primary-50 px-2.5 py-1 text-xs text-primary-700">
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1 text-ink-500">暂无标签</p>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              {event.url && (
                <a
                  href={event.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="primary-button"
                >
                  查看原文
                  <ExternalLink size={16} />
                </a>
              )}

              {amapLink && (
                <a
                  href={amapLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="secondary-button"
                >
                  高德导航
                  <MapPinned size={16} />
                </a>
              )}
            </div>
          </div>

          {hasCoordinates(event) ? (
            <StaticEventsMap
              size="detail"
              markers={[
                {
                  id: event.id,
                  title: event.title,
                  subtitle: event.venue || formatEventDate(event),
                  latitude: event.latitude as number,
                  longitude: event.longitude as number,
                },
              ]}
              selectedId={event.id}
              emptyTitle="暂无地图点位"
              emptyDescription="当前活动还没有坐标信息。"
            />
          ) : (
            <div className="empty-state space-y-2">
              <h3 className="text-lg font-semibold text-ink-800">暂无地图点位</h3>
              <p className="text-sm leading-6 text-ink-500">
                这条活动记录还没有坐标信息，后续补齐经纬度后会自动出现在地图视图里。
              </p>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="metric-card">
            <p className="text-sm text-ink-500">数据来源</p>
            <p className="mt-3 text-base font-semibold text-ink-800">{event.source || '活动库整理'}</p>
          </div>

          <div className="metric-card">
            <p className="text-sm text-ink-500">展示方式</p>
            <p className="mt-3 text-base font-semibold text-ink-800">列表 + 地图</p>
            <p className="mt-2 text-sm leading-6 text-ink-500">
              这页只负责展示已经整理进数据库的活动，不再承担实时抓取逻辑。
            </p>
          </div>

          <div className="metric-card">
            <p className="text-sm text-ink-500">下一步</p>
            <p className="mt-2 text-sm leading-6 text-ink-500">
              如果你后续把新的育儿或亲子活动内容导入库里，这里会自动显示最新结果。
            </p>
          </div>
        </aside>
      </section>
    </div>
  )
}

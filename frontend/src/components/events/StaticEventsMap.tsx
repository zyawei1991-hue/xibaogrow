import { useEffect, useMemo, useRef, useState } from 'react'
import api from '../../lib/api'

export interface StaticMapMarker {
  id: string
  title: string
  subtitle?: string
  latitude: number
  longitude: number
}

interface StaticEventsMapProps {
  markers: StaticMapMarker[]
  size?: 'list' | 'detail'
  selectedId?: string | null
  onSelect?: (id: string) => void
  emptyTitle?: string
  emptyDescription?: string
}

const LABELS = '123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

function normalizeMarkerPositions(markers: StaticMapMarker[]) {
  if (markers.length === 1) {
    return [{ ...markers[0], x: 50, y: 50 }]
  }

  const latitudes = markers.map((marker) => marker.latitude)
  const longitudes = markers.map((marker) => marker.longitude)
  const minLat = Math.min(...latitudes)
  const maxLat = Math.max(...latitudes)
  const minLng = Math.min(...longitudes)
  const maxLng = Math.max(...longitudes)
  const latSpan = Math.max(maxLat - minLat, 0.01)
  const lngSpan = Math.max(maxLng - minLng, 0.01)

  return markers.map((marker) => {
    const x = 14 + ((marker.longitude - minLng) / lngSpan) * 72
    const y = 16 + (1 - (marker.latitude - minLat) / latSpan) * 68

    return {
      ...marker,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
    }
  })
}

export default function StaticEventsMap({
  markers,
  size = 'list',
  selectedId,
  onSelect,
  emptyTitle = '暂无可展示的地图点位',
  emptyDescription = '当前筛选结果里还没有带坐标的活动，先切回列表看看其他活动。',
}: StaticEventsMapProps) {
  const [mapUrl, setMapUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const objectUrlRef = useRef<string | null>(null)

  const markerRequestKey = useMemo(
    () =>
      JSON.stringify({
        size,
        markers: markers.slice(0, LABELS.length).map((marker) => ({
          id: marker.id,
          title: marker.title,
          latitude: marker.latitude,
          longitude: marker.longitude,
        })),
      }),
    [markers, size],
  )
  const limitedMarkers = useMemo(() => markers.slice(0, LABELS.length), [markerRequestKey, markers])
  const fallbackMarkers = useMemo(
    () => normalizeMarkerPositions(limitedMarkers),
    [limitedMarkers],
  )

  useEffect(() => {
    let canceled = false
    const requestBody = JSON.parse(markerRequestKey) as {
      markers: Array<{ title: string; latitude: number; longitude: number }>
      size: 'list' | 'detail'
    }

    if (limitedMarkers.length === 0) {
      setLoading(false)
      setError(null)
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current)
        objectUrlRef.current = null
      }
      setMapUrl(null)
      return
    }

    setLoading(true)
    setError(null)

    void api
      .post('/events/meta/static-map', requestBody, { responseType: 'blob' })
      .then((response) => {
        if (canceled) return

        const nextUrl = URL.createObjectURL(response.data as Blob)
        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current)
        }
        objectUrlRef.current = nextUrl
        setMapUrl(nextUrl)
      })
      .catch(() => {
        if (!canceled) {
          if (objectUrlRef.current) {
            URL.revokeObjectURL(objectUrlRef.current)
            objectUrlRef.current = null
          }
          setError('静态地图服务暂时不可用，已切换为坐标示意图')
          setMapUrl(null)
        }
      })
      .finally(() => {
        if (!canceled) {
          setLoading(false)
        }
      })

    return () => {
      canceled = true
    }
  }, [markerRequestKey])

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current)
        objectUrlRef.current = null
      }
    }
  }, [])

  if (limitedMarkers.length === 0) {
    return (
      <div className="empty-state space-y-2">
        <h3 className="text-base font-semibold text-ink-800">{emptyTitle}</h3>
        <p className="text-sm leading-6 text-ink-500">{emptyDescription}</p>
      </div>
    )
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="soft-panel overflow-hidden rounded-[1.35rem] p-2.5 sm:rounded-[1.75rem] sm:p-3">
        <div className="relative overflow-hidden rounded-[1rem] bg-sand-50 sm:rounded-[1.2rem]">
          {loading && (
            <div className="flex h-[14rem] items-center justify-center text-sm text-ink-400 sm:h-[22rem]">
              正在生成地图...
            </div>
          )}

          {!loading && error && (
            <div className="relative h-[14rem] bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.9),_rgba(249,243,237,0.95)_42%,_rgba(243,234,225,1)_100%)] sm:h-[22rem]">
              <svg viewBox="0 0 100 100" className="h-full w-full">
                <defs>
                  <pattern id="map-grid" width="10" height="10" patternUnits="userSpaceOnUse">
                    <path d="M 10 0 L 0 0 0 10" fill="none" stroke="rgba(168, 140, 114, 0.18)" strokeWidth="0.4" />
                  </pattern>
                </defs>

                <rect x="0" y="0" width="100" height="100" fill="url(#map-grid)" />

                {fallbackMarkers.length > 1 && (
                  <polyline
                    points={fallbackMarkers.map((marker) => `${marker.x},${marker.y}`).join(' ')}
                    fill="none"
                    stroke="rgba(216, 106, 61, 0.28)"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                  />
                )}

                {fallbackMarkers.map((marker, index) => {
                  const label = LABELS[index] ?? `${index + 1}`
                  const isSelected = marker.id === selectedId

                  return (
                    <g
                      key={marker.id}
                      onClick={() => onSelect?.(marker.id)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={marker.x}
                        cy={marker.y}
                        r={isSelected ? 5.8 : 4.8}
                        fill={isSelected ? '#d86a3d' : '#e4a07f'}
                        stroke="rgba(255,255,255,0.96)"
                        strokeWidth="1.5"
                      />
                      <text
                        x={marker.x}
                        y={marker.y + 0.8}
                        textAnchor="middle"
                        fontSize="3.1"
                        fontWeight="700"
                        fill="#ffffff"
                      >
                        {label}
                      </text>
                    </g>
                  )
                })}
              </svg>

              <div className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[0.68rem] font-medium text-ink-700 shadow-sm sm:left-4 sm:top-4 sm:px-3 sm:text-xs">
                地图示意图
              </div>
              <div className="absolute bottom-2 left-2 right-2 rounded-xl bg-white/90 px-3 py-2 text-xs leading-5 text-ink-500 shadow-sm backdrop-blur sm:bottom-4 sm:left-4 sm:right-4 sm:rounded-2xl sm:px-4 sm:py-3 sm:text-sm">
                <p className="font-medium text-ink-700">{error}</p>
                <p className="mt-1 hidden sm:block">点位基于活动坐标做相对分布展示，仍可正常切换地图视图和查看活动详情。</p>
              </div>
            </div>
          )}

          {!loading && !error && mapUrl && (
            <img
              src={mapUrl}
              alt="活动地图"
              className="block h-[14rem] w-full object-cover sm:h-[22rem]"
            />
          )}
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-2 md:overflow-visible md:pb-0">
        {limitedMarkers.map((marker, index) => {
          const isSelected = marker.id === selectedId
          const label = LABELS[index] ?? `${index + 1}`

          return (
            <button
              key={marker.id}
              type="button"
              onClick={() => onSelect?.(marker.id)}
              className={[
                'soft-panel flex min-w-[13rem] items-start gap-2.5 rounded-[1.1rem] p-2.5 text-left md:min-w-0 md:gap-3 md:rounded-[1.35rem] md:p-3',
                isSelected ? 'border-primary-200 ring-2 ring-primary-100' : 'hover:border-primary-100',
              ].join(' ')}
            >
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-500 text-xs font-semibold text-white md:h-8 md:w-8 md:text-sm">
                {label}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink-800">{marker.title}</span>
                {marker.subtitle && (
                  <span className="mt-1 block text-xs leading-5 text-ink-500">{marker.subtitle}</span>
                )}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

import { useState, useRef, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Star, CheckCircle, X, Zap, MapPin, ExternalLink } from 'lucide-react'
import { useAuthStore } from '../store/auth'
import { useChildStore } from '../store/child'
import api from '../lib/api'

type SceneType = 'weekend_trip' | 'car_time' | 'home_play' | 'bedtime'

const SCENE_META: Record<SceneType, { title: string; emoji: string; message: string }> = {
  weekend_trip: { title: '周末出游', emoji: '🏖️', message: '我们准备周末出游，请给我一些适合宝宝的活动和注意事项建议' },
  car_time: { title: '车上时光', emoji: '🚗', message: '我们现在在车上，请给我一些适合宝宝在车里玩的游戏和互动建议' },
  home_play: { title: '在家玩什么', emoji: '🏠', message: '我们在家，请给我一些适合宝宝在家玩的活动和游戏建议' },
  bedtime: { title: '睡前陪伴', emoji: '🌙', message: '快到睡觉时间了，请给我一些睡前陪伴宝宝的建议和安抚技巧' },
}

interface HistoryItem {
  id: string
  suggestionSummary: string
  userActions: Record<string, string[]>
  createdAt: string
}

interface ActivityEvent {
  title: string
  date: string
  location: string
  address: string
  price: string
  ageRange: string
  description: string
  sourceUrl: string
  lat?: number
  lng?: number
}

export default function SceneAssistantPage() {
  const { sceneType } = useParams<{ sceneType: string }>()
  const navigate = useNavigate()
  const accessToken = useAuthStore((s) => s.accessToken)
  const currentChildId = useChildStore((s) => s.currentChildId)
  const [city, setCity] = useState('上海')
  const [showCityInput, setShowCityInput] = useState(false)
  const scene = SCENE_META[sceneType as SceneType]

  const [suggestion, setSuggestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [skillHint, setSkillHint] = useState<string | null>(null)
  const [actionDone, setActionDone] = useState<string | null>(null)
  const sessionId = useRef(Date.now().toString())

  const { data: history = [], refetch: refetchHistory } = useQuery<HistoryItem[]>({
    queryKey: ['scene-history', currentChildId, sceneType],
    queryFn: () =>
      api.get(`/children/${currentChildId}/scenes/${sceneType}/history`).then((r) => r.data),
    enabled: !!currentChildId && !!sceneType && !!accessToken,
  })

  // 周末出游专属：小红书活动数据
  const { data: xhsData, isLoading: xhsLoading, refetch: refetchXHS } = useQuery<{
    events: ActivityEvent[]
    source: string
    error?: string
  }>({
    queryKey: ['xhs-events', currentChildId, city],
    queryFn: () =>
      api.get('/ai/xhs/events', { params: { childId: currentChildId, city } }).then((r) => r.data),
    enabled: !!currentChildId && sceneType === 'weekend_trip' && !!accessToken,
    staleTime: 30 * 60 * 1000,
  })

  useEffect(() => {
    sessionId.current = Date.now().toString()
    setSuggestion('')
    setActionDone(null)
  }, [sceneType])

  if (!scene) {
    return (
      <div className="text-center py-12 text-gray-400">
        <p>未知场景类型</p>
      </div>
    )
  }

  if (!currentChildId) {
    return (
      <div className="text-center py-12 text-gray-400 space-y-3">
        <p className="text-4xl">👶</p>
        <p>请先在首页选择宝宝</p>
        <button
          onClick={() => navigate('/')}
          className="bg-purple-600 text-white px-4 py-2 rounded-xl text-sm"
        >
          去首页选择
        </button>
      </div>
    )
  }

  async function getSuggestion() {
    setSuggestion('')
    setLoading(true)
    setSkillHint(null)
    setActionDone(null)

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          childId: currentChildId,
          sessionId: sessionId.current,
          message: scene.message,
          sceneType,
        }),
      })

      if (!response.ok || !response.body) throw new Error('请求失败')

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const raw = line.slice(6).trim()
          if (!raw) continue
          try {
            const event = JSON.parse(raw)
            if (event.type === 'chunk') {
              setSuggestion((prev) => prev + event.content)
            } else if (event.type === 'skill_start') {
              setSkillHint(event.skillName)
            } else if (event.type === 'done') {
              setSkillHint(null)
            } else if (event.type === 'error') {
              setSuggestion(`❌ ${event.content}`)
              setSkillHint(null)
            }
          } catch {
            // skip
          }
        }
      }
    } catch {
      setSuggestion('❌ 请求失败，请稍后重试')
    } finally {
      setLoading(false)
      setSkillHint(null)
    }
  }

  async function handleAction(action: 'favorite' | 'played' | 'ignored') {
    try {
      await api.put(`/children/${currentChildId}/scenes/${sceneType}/action`, {
        action,
        suggestion,
      })
      setActionDone(action)
      refetchHistory()
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="text-gray-400 hover:text-gray-600">
          <ArrowLeft size={20} />
        </button>
        <div className="flex items-center gap-2">
          <span className="text-2xl">{scene.emoji}</span>
          <h2 className="font-bold text-gray-800 text-lg">{scene.title}</h2>
        </div>
      </div>

      {/* Get suggestion button */}
      <button
        onClick={getSuggestion}
        disabled={loading}
        className="w-full bg-purple-600 text-white rounded-2xl py-3 font-medium disabled:opacity-60"
      >
        {loading ? '正在生成建议...' : '获取建议 ✨'}
      </button>

      {/* Skill hint */}
      {skillHint && (
        <div className="flex items-center gap-2 bg-yellow-50 border border-yellow-200 text-yellow-700 text-xs px-3 py-2 rounded-xl">
          <Zap size={13} className="animate-pulse" />
          正在使用技能：{skillHint}...
        </div>
      )}

      {/* Suggestion card */}
      {suggestion && (
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-3">
          <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">{suggestion}</p>

          {!loading && (
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => handleAction('favorite')}
                disabled={!!actionDone}
                className={`flex-1 flex items-center justify-center gap-1 text-sm py-2 rounded-xl border transition-colors ${
                  actionDone === 'favorite'
                    ? 'bg-yellow-50 border-yellow-300 text-yellow-600'
                    : 'border-gray-200 text-gray-600 hover:bg-yellow-50 hover:border-yellow-300 hover:text-yellow-600 disabled:opacity-50'
                }`}
              >
                <Star size={15} /> 收藏
              </button>
              <button
                onClick={() => handleAction('played')}
                disabled={!!actionDone}
                className={`flex-1 flex items-center justify-center gap-1 text-sm py-2 rounded-xl border transition-colors ${
                  actionDone === 'played'
                    ? 'bg-green-50 border-green-300 text-green-600'
                    : 'border-gray-200 text-gray-600 hover:bg-green-50 hover:border-green-300 hover:text-green-600 disabled:opacity-50'
                }`}
              >
                <CheckCircle size={15} /> 已玩过
              </button>
              <button
                onClick={() => handleAction('ignored')}
                disabled={!!actionDone}
                className={`flex-1 flex items-center justify-center gap-1 text-sm py-2 rounded-xl border transition-colors ${
                  actionDone === 'ignored'
                    ? 'bg-gray-100 border-gray-300 text-gray-500'
                    : 'border-gray-200 text-gray-600 hover:bg-gray-100 disabled:opacity-50'
                }`}
              >
                <X size={15} /> 忽略
              </button>
            </div>
          )}
        </div>
      )}

      {/* 周末出游专属：小红书活动 + 城市选择 */}
      {sceneType === 'weekend_trip' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-700">📍 {city}本周末亲子活动</h3>
            <button
              onClick={() => setShowCityInput(!showCityInput)}
              className="text-xs text-purple-600 underline"
            >
              换城市
            </button>
          </div>

          {showCityInput && (
            <div className="flex gap-2">
              <input
                defaultValue={city}
                onBlur={(e) => { setCity(e.target.value); setShowCityInput(false) }}
                onKeyDown={(e) => { if (e.key === 'Enter') { setCity((e.target as HTMLInputElement).value); setShowCityInput(false) } }}
                className="flex-1 border rounded-lg px-3 py-1.5 text-sm"
                placeholder="输入城市名"
                autoFocus
              />
            </div>
          )}

          {xhsLoading && (
            <div className="text-center py-4 text-gray-400 text-sm">正在从小红书获取活动信息...</div>
          )}

          {xhsData?.error === 'XHS_SERVICE_OFFLINE' && (
            <div className="bg-orange-50 border border-orange-200 text-orange-600 text-xs px-3 py-2 rounded-xl">
              小红书服务未启动，请先运行 spider_xhs/server.py
            </div>
          )}

          {xhsData?.events && xhsData.events.length > 0 && (
            <div className="space-y-2">
              {xhsData.events.map((event, i) => (
                <div key={i} className="bg-white rounded-xl p-3 shadow-sm border border-gray-100">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <div className="font-medium text-sm text-gray-800">{event.title}</div>
                      <div className="text-xs text-gray-500 mt-1 space-y-0.5">
                        {event.date && <div>📅 {event.date}</div>}
                        {event.location && (
                          <div className="flex items-center gap-1">
                            <MapPin size={11} />
                            {event.location}
                            {event.address && ` · ${event.address}`}
                          </div>
                        )}
                        {event.price && <div>💰 {event.price}</div>}
                        {event.ageRange && <div>👶 适合 {event.ageRange}</div>}
                      </div>
                      {event.description && (
                        <p className="text-xs text-gray-600 mt-1 line-clamp-2">{event.description}</p>
                      )}
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      {event.sourceUrl && event.sourceUrl !== 'AI推荐' && (
                        <a
                          href={event.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-purple-600 hover:text-purple-800"
                        >
                          <ExternalLink size={14} />
                        </a>
                      )}
                      {event.lat && event.lng && (
                        <a
                          href={`https://uri.amap.com/marker?position=${event.lng},${event.lat}&name=${encodeURIComponent(event.location)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-green-600 hover:text-green-800"
                          title="在高德地图查看"
                        >
                          <MapPin size={14} />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              <div className="text-xs text-gray-400 text-center">
                数据来源：{xhsData.source === 'xhs' ? '小红书' : 'AI推荐'}
                <button onClick={() => refetchXHS()} className="ml-2 text-purple-500 underline">刷新</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* History */}
      {history.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-600">历史记录</h3>
          {history.map((item) => (
            <div key={item.id} className="bg-white rounded-xl p-3 shadow-sm border border-gray-100 text-sm">
              <p className="text-gray-700 line-clamp-3">{item.suggestionSummary}</p>
              <div className="flex items-center justify-between mt-2">
                <span className="text-xs text-gray-400">
                  {new Date(item.createdAt).toLocaleDateString('zh-CN')}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

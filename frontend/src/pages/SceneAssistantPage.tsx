import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Star, CheckCircle, X, Zap } from 'lucide-react'
import WeekendEventsPanel from '../components/events/WeekendEventsPanel'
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

export default function SceneAssistantPage() {
  const { sceneType } = useParams<{ sceneType: string }>()
  const navigate = useNavigate()
  const accessToken = useAuthStore((s) => s.accessToken)
  const currentChildId = useChildStore((s) => s.currentChildId)
  const scene = SCENE_META[sceneType as SceneType]
  const isWeekendScene = sceneType === 'weekend_trip'

  const [suggestion, setSuggestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [skillHint, setSkillHint] = useState<string | null>(null)
  const [actionDone, setActionDone] = useState<string | null>(null)
  const sessionId = useRef(Date.now().toString())

  const { data: history = [], refetch: refetchHistory } = useQuery<HistoryItem[]>({
    queryKey: ['scene-history', currentChildId, sceneType],
    queryFn: () =>
      api.get(`/children/${currentChildId}/scenes/${sceneType}/history`).then((r) => r.data),
    enabled: !!currentChildId && !!sceneType && !!accessToken && !isWeekendScene,
  })

  useEffect(() => {
    sessionId.current = Date.now().toString()
    setSuggestion('')
    setActionDone(null)
    setSkillHint(null)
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
          className="bg-primary-500 text-white px-4 py-2 rounded-xl text-sm"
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
            // ignore stream parse noise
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
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="text-gray-400 hover:text-gray-600">
          <ArrowLeft size={20} />
        </button>
        <div className="flex items-center gap-2">
          <span className="text-2xl">{scene.emoji}</span>
          <h2 className="font-bold text-gray-800 text-lg">{scene.title}</h2>
        </div>
      </div>

      {isWeekendScene ? (
        <WeekendEventsPanel />
      ) : (
        <>
          <button
            onClick={getSuggestion}
            disabled={loading}
            className="w-full bg-primary-500 text-white rounded-2xl py-3 font-medium disabled:opacity-60"
          >
            {loading ? '正在生成建议...' : '获取建议 ✨'}
          </button>

          {skillHint && (
            <div className="flex items-center gap-2 bg-yellow-50 border border-yellow-200 text-yellow-700 text-xs px-3 py-2 rounded-xl">
              <Zap size={13} className="animate-pulse" />
              正在使用技能：{skillHint}...
            </div>
          )}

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
        </>
      )}
    </div>
  )
}

import { useState, useRef, useEffect, useCallback } from 'react'
import { Send, Zap } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '../store/auth'
import { useChildStore } from '../store/child'
import api from '../lib/api'
import ExtractionConfirmation, { ExtractedRecord } from '../components/chat/ExtractionConfirmation'

interface Child {
  id: string
  name: string
  gender: string
}

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  skillHint?: string
  extraction?: ExtractedRecord[]
}

const SCENES = [
  { label: '周末出游', emoji: '🏖️', message: '我们准备周末出游，请给我一些适合宝宝的活动建议' },
  { label: '车上时光', emoji: '🚗', message: '我们现在在车上，请给我一些适合宝宝在车里玩的游戏' },
  { label: '在家玩', emoji: '🏠', message: '我们在家，请给我一些适合宝宝在家玩的活动建议' },
  { label: '睡前陪伴', emoji: '🌙', message: '快到睡觉时间了，请给我一些睡前陪伴宝宝的建议' },
]

export default function AIBrainPage() {
  const accessToken = useAuthStore((s) => s.accessToken)
  const currentChildId = useChildStore((s) => s.currentChildId)

  const { data: children = [] } = useQuery<Child[]>({
    queryKey: ['children'],
    queryFn: () => api.get('/children').then((r) => r.data),
  })

  const currentChild = children.find((c) => c.id === currentChildId)

  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [skillHint, setSkillHint] = useState<string | null>(null)
  const sessionId = useRef(Date.now().toString())
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, skillHint])

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || loading) return
      const userMsg: Message = { id: Date.now().toString(), role: 'user', content: text }
      setMessages((prev) => [...prev, userMsg])
      setInput('')
      setLoading(true)
      setSkillHint(null)

      const assistantId = (Date.now() + 1).toString()
      setMessages((prev) => [...prev, { id: assistantId, role: 'assistant', content: '' }])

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
            message: text,
          }),
        })

        if (!response.ok || !response.body) {
          throw new Error('请求失败')
        }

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
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, content: m.content + event.content } : m
                  )
                )
              } else if (event.type === 'skill_start') {
                setSkillHint(event.skillName)
              } else if (event.type === 'extraction') {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, extraction: event.records } : m
                  )
                )
                setSkillHint(null)
              } else if (event.type === 'done') {
                setSkillHint(null)
              } else if (event.type === 'error') {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId
                      ? { ...m, content: `❌ ${event.content}` }
                      : m
                  )
                )
                setSkillHint(null)
              }
            } catch {
              // skip malformed line
            }
          }
        }
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: '❌ 请求失败，请稍后重试' } : m
          )
        )
      } finally {
        setLoading(false)
        setSkillHint(null)
      }
    },
    [accessToken, currentChildId, loading]
  )

  function handleSend() {
    sendMessage(input)
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)]">
      {/* Header */}
      <div className="flex items-center gap-2 pb-3 border-b border-gray-100">
        <div className="w-8 h-8 rounded-full bg-purple-100 flex items-center justify-center text-lg">
          🧠
        </div>
        <div>
          <h2 className="font-bold text-gray-800 text-sm">AI 育儿助手</h2>
          {currentChild ? (
            <p className="text-xs text-purple-600">当前宝宝：{currentChild.name}</p>
          ) : (
            <p className="text-xs text-gray-400">未选择宝宝</p>
          )}
        </div>
      </div>

      {/* Scene shortcuts */}
      <div className="flex gap-2 py-2 overflow-x-auto scrollbar-hide">
        {SCENES.map((s) => (
          <button
            key={s.label}
            onClick={() => sendMessage(s.message)}
            disabled={loading}
            className="flex-shrink-0 flex items-center gap-1 bg-purple-50 text-purple-700 text-xs px-3 py-1.5 rounded-full border border-purple-100 hover:bg-purple-100 disabled:opacity-50"
          >
            <span>{s.emoji}</span>
            {s.label}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-3 py-2">
        {messages.length === 0 && (
          <div className="text-center text-gray-400 text-sm py-12">
            <p className="text-3xl mb-2">🧠</p>
            <p>你好！我是喜宝 AI 助手</p>
            <p className="text-xs mt-1">可以问我育儿建议、记录宝宝成长</p>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] space-y-2`}>
              <div
                className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-purple-600 text-white rounded-br-sm'
                    : 'bg-white text-gray-800 shadow-sm border border-gray-100 rounded-bl-sm'
                }`}
              >
                {msg.content || (msg.role === 'assistant' && loading ? (
                  <span className="inline-flex gap-1">
                    <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </span>
                ) : null)}
              </div>

              {msg.extraction && currentChildId && (
                <ExtractionConfirmation
                  records={msg.extraction}
                  childId={currentChildId}
                  onClose={() =>
                    setMessages((prev) =>
                      prev.map((m) => (m.id === msg.id ? { ...m, extraction: undefined } : m))
                    )
                  }
                />
              )}
            </div>
          </div>
        ))}

        {skillHint && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 bg-yellow-50 border border-yellow-200 text-yellow-700 text-xs px-3 py-2 rounded-xl">
              <Zap size={13} className="animate-pulse" />
              正在使用技能：{skillHint}...
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="pt-2 border-t border-gray-100">
        <div className="flex gap-2 items-end">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="问我任何育儿问题..."
            rows={1}
            className="flex-1 border border-gray-200 rounded-2xl px-4 py-2.5 text-sm resize-none focus:outline-none focus:border-purple-400 max-h-32"
          />
          <button
            onClick={handleSend}
            disabled={loading || !input.trim()}
            className="w-10 h-10 bg-purple-600 text-white rounded-full flex items-center justify-center disabled:opacity-40 flex-shrink-0"
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}

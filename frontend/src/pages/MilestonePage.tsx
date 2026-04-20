import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import api from '../lib/api'
import dayjs from 'dayjs'

type Category = 'MOTOR' | 'LANGUAGE' | 'SOCIAL' | 'COGNITIVE'

interface Milestone {
  id: string
  title: string
  description: string | null
  achievedAt: string | null
  achievedNote: string | null
  category: Category
  targetAgeMin: number
  targetAgeMax: number
  isCustom: boolean
}

interface GroupedMilestones {
  items: Milestone[]
  achievedCount: number
  totalCount: number
}

const categoryConfig: Record<Category, { label: string; emoji: string; color: string }> = {
  MOTOR:    { label: '运动', emoji: '🏃', color: 'bg-blue-50 text-blue-700' },
  LANGUAGE: { label: '语言', emoji: '💬', color: 'bg-purple-50 text-purple-700' },
  SOCIAL:   { label: '社交', emoji: '🤝', color: 'bg-pink-50 text-pink-700' },
  COGNITIVE:{ label: '认知', emoji: '🧠', color: 'bg-yellow-50 text-yellow-700' },
}

export default function MilestonePage() {
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ title: '', description: '', targetAgeMin: 0, targetAgeMax: 12, category: 'MOTOR' as Category })

  const { data: grouped } = useQuery<Record<Category, GroupedMilestones>>({
    queryKey: ['milestones', id],
    queryFn: () => api.get(`/children/${id}/milestones`).then(r => r.data),
  })

  const addMilestone = useMutation({
    mutationFn: (data: typeof form) => api.post(`/children/${id}/milestones`, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['milestones', id] }); setShowForm(false) },
  })

  const achieveMilestone = useMutation({
    mutationFn: (milestoneId: string) => api.put(`/children/${id}/milestones/${milestoneId}`, { achievedAt: new Date().toISOString() }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['milestones', id] }),
  })

  const allMilestones = grouped
    ? (Object.values(grouped) as GroupedMilestones[]).flatMap(g => g.items)
    : []

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-800">成长里程碑</h2>
        <button onClick={() => setShowForm(true)} className="flex items-center gap-1 bg-primary-600 text-white px-3 py-1.5 rounded-lg text-sm">
          <Plus size={16} /> 记录
        </button>
      </div>

      {showForm && (
        <div className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <input placeholder="里程碑标题（如：第一次走路）" value={form.title}
            onChange={e => setForm({ ...form, title: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" required />
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(categoryConfig) as Category[]).map(c => (
              <button key={c} type="button" onClick={() => setForm({ ...form, category: c })}
                className={`p-2 rounded-xl text-center text-xs ${form.category === c ? 'ring-2 ring-primary-500' : ''} ${categoryConfig[c].color}`}>
                <div>{categoryConfig[c].emoji}</div>
                <div>{categoryConfig[c].label}</div>
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input type="number" placeholder="目标月龄（最小）" value={form.targetAgeMin}
              onChange={e => setForm({ ...form, targetAgeMin: Number(e.target.value) })}
              className="flex-1 border rounded-lg px-3 py-2 text-sm" />
            <input type="number" placeholder="目标月龄（最大）" value={form.targetAgeMax}
              onChange={e => setForm({ ...form, targetAgeMax: Number(e.target.value) })}
              className="flex-1 border rounded-lg px-3 py-2 text-sm" />
          </div>
          <textarea placeholder="描述（可选）" value={form.description}
            onChange={e => setForm({ ...form, description: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" rows={2} />
          <div className="flex gap-2">
            <button onClick={() => addMilestone.mutate(form)} className="flex-1 bg-primary-600 text-white rounded-lg py-2 text-sm">保存</button>
            <button onClick={() => setShowForm(false)} className="flex-1 border rounded-lg py-2 text-sm">取消</button>
          </div>
        </div>
      )}

      {/* 分维度进度 */}
      {grouped && (
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(categoryConfig) as Category[]).map(cat => {
            const g = grouped[cat]
            const pct = g.totalCount > 0 ? Math.round((g.achievedCount / g.totalCount) * 100) : 0
            const cfg = categoryConfig[cat]
            return (
              <div key={cat} className={`rounded-xl p-3 ${cfg.color}`}>
                <div className="flex items-center gap-1 text-sm font-medium mb-1">
                  <span>{cfg.emoji}</span><span>{cfg.label}</span>
                </div>
                <div className="text-xs opacity-70">{g.achievedCount}/{g.totalCount} 已达成</div>
                <div className="mt-1 h-1.5 bg-white/50 rounded-full">
                  <div className="h-full bg-current rounded-full opacity-70" style={{ width: `${pct}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="space-y-2">
        {allMilestones.map(m => {
          const cfg = categoryConfig[m.category]
          return (
            <div key={m.id} className="bg-white rounded-2xl p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <span className="text-xl">{cfg.emoji}</span>
                <div className="flex-1">
                  <div className={`font-medium text-sm ${m.achievedAt ? 'text-gray-800' : 'text-gray-500'}`}>{m.title}</div>
                  {m.description && <div className="text-xs text-gray-400 mt-0.5">{m.description}</div>}
                  <div className="text-xs text-gray-400 mt-1">{m.targetAgeMin}-{m.targetAgeMax} 个月</div>
                  {m.achievedAt && (
                    <div className="text-xs text-green-600 mt-1">✓ {dayjs(m.achievedAt).format('YYYY年MM月DD日')} 达成</div>
                  )}
                </div>
                {!m.achievedAt && (
                  <button onClick={() => achieveMilestone.mutate(m.id)}
                    className="text-xs bg-primary-100 text-primary-700 px-2 py-1 rounded-lg shrink-0">
                    标记达成
                  </button>
                )}
              </div>
            </div>
          )
        })}
        {allMilestones.length === 0 && <p className="text-center text-gray-400 py-8">暂无里程碑数据 ⭐</p>}
      </div>
    </div>
  )
}

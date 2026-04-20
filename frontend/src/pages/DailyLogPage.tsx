import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import api from '../lib/api'
import dayjs from 'dayjs'

type LogType = 'FEED' | 'SLEEP' | 'DIAPER' | 'MOOD'

interface DailyLog {
  id: string
  type: LogType
  startTime: string
  endTime?: string
  data: Record<string, unknown>
  note?: string
}

const typeConfig: Record<LogType, { label: string; emoji: string; color: string }> = {
  FEED:   { label: '喂食', emoji: '🍼', color: 'bg-orange-50 text-orange-700' },
  SLEEP:  { label: '睡眠', emoji: '😴', color: 'bg-blue-50 text-blue-700' },
  DIAPER: { label: '排便', emoji: '🧷', color: 'bg-yellow-50 text-yellow-700' },
  MOOD:   { label: '心情', emoji: '😊', color: 'bg-pink-50 text-pink-700' },
}

export default function DailyLogPage() {
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [selectedDate, setSelectedDate] = useState(dayjs().format('YYYY-MM-DD'))
  const [form, setForm] = useState({ type: 'FEED' as LogType, startTime: dayjs().format('HH:mm'), note: '' })

  const { data: logs = [] } = useQuery<DailyLog[]>({
    queryKey: ['logs', id, selectedDate],
    queryFn: () => api.get(`/children/${id}/logs`, { params: { date: selectedDate } }).then(r => r.data),
  })

  const addLog = useMutation({
    mutationFn: (data: Record<string, unknown>) => api.post(`/children/${id}/logs`, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['logs', id, selectedDate] }); setShowForm(false) },
  })

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    addLog.mutate({
      type: form.type,
      startTime: `${selectedDate}T${form.startTime}:00`,
      data: { feedType: 'solid' },
      note: form.note || undefined,
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-800">日常记录</h2>
        <button onClick={() => setShowForm(true)} className="flex items-center gap-1 bg-primary-600 text-white px-3 py-1.5 rounded-lg text-sm">
          <Plus size={16} /> 添加
        </button>
      </div>

      <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)}
        className="w-full border rounded-lg px-3 py-2 text-sm bg-white" />

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(typeConfig) as LogType[]).map(t => (
              <button key={t} type="button" onClick={() => setForm({ ...form, type: t })}
                className={`p-2 rounded-xl text-center text-sm ${form.type === t ? 'ring-2 ring-primary-500' : ''} ${typeConfig[t].color}`}>
                <div>{typeConfig[t].emoji}</div>
                <div>{typeConfig[t].label}</div>
              </button>
            ))}
          </div>
          <input type="time" value={form.startTime} onChange={e => setForm({ ...form, startTime: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" required />
          <input placeholder="备注（可选）" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" />
          <div className="flex gap-2">
            <button type="submit" className="flex-1 bg-primary-600 text-white rounded-lg py-2 text-sm">保存</button>
            <button type="button" onClick={() => setShowForm(false)} className="flex-1 border rounded-lg py-2 text-sm">取消</button>
          </div>
        </form>
      )}

      <div className="space-y-2">
        {logs.map(log => {
          const cfg = typeConfig[log.type]
          return (
            <div key={log.id} className={`rounded-xl p-3 shadow-sm flex items-center gap-3 ${cfg.color}`}>
              <span className="text-2xl">{cfg.emoji}</span>
              <div className="flex-1">
                <div className="font-medium text-sm">{cfg.label}</div>
                {log.note && <div className="text-xs opacity-70">{log.note}</div>}
              </div>
              <span className="text-xs opacity-70">{dayjs(log.startTime).format('HH:mm')}</span>
            </div>
          )
        })}
        {logs.length === 0 && <p className="text-center text-gray-400 py-8">今天还没有记录</p>}
      </div>
    </div>
  )
}

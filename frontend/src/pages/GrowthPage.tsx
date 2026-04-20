import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { Plus } from 'lucide-react'
import api from '../lib/api'
import dayjs from 'dayjs'

interface GrowthRecord {
  id: string
  date: string
  height: number | null
  weight: number | null
  headCirc: number | null
}

export default function GrowthPage() {
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ date: dayjs().format('YYYY-MM-DD'), height: '', weight: '', headCirc: '' })

  const { data: growthData } = useQuery<{ records: GrowthRecord[] }>({
    queryKey: ['growth', id],
    queryFn: () => api.get(`/children/${id}/growth`).then(r => r.data),
  })
  const records = growthData?.records ?? []

  const addRecord = useMutation({
    mutationFn: (data: Record<string, unknown>) => api.post(`/children/${id}/growth`, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['growth', id] }); setShowForm(false) },
  })

  const chartData = records.map(r => ({
    date: dayjs(r.date).format('MM/DD'),
    身高: r.height,
    体重: r.weight,
    头围: r.headCirc,
  }))

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    addRecord.mutate({
      date: form.date,
      height: form.height ? Number(form.height) : undefined,
      weight: form.weight ? Number(form.weight) : undefined,
      headCirc: form.headCirc ? Number(form.headCirc) : undefined,
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-800">成长记录</h2>
        <button onClick={() => setShowForm(true)} className="flex items-center gap-1 bg-primary-600 text-white px-3 py-1.5 rounded-lg text-sm">
          <Plus size={16} /> 添加
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" required />
          <input type="number" step="0.1" placeholder="身高 (cm)" value={form.height}
            onChange={e => setForm({ ...form, height: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" />
          <input type="number" step="0.01" placeholder="体重 (kg)" value={form.weight}
            onChange={e => setForm({ ...form, weight: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" />
          <input type="number" step="0.1" placeholder="头围 (cm)" value={form.headCirc}
            onChange={e => setForm({ ...form, headCirc: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" />
          <div className="flex gap-2">
            <button type="submit" className="flex-1 bg-primary-600 text-white rounded-lg py-2 text-sm">保存</button>
            <button type="button" onClick={() => setShowForm(false)} className="flex-1 border rounded-lg py-2 text-sm">取消</button>
          </div>
        </form>
      )}

      {records.length > 0 && (
        <div className="bg-white rounded-2xl p-4 shadow-sm">
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="身高" stroke="#a855f7" dot={false} />
              <Line type="monotone" dataKey="体重" stroke="#3b82f6" dot={false} />
              <Line type="monotone" dataKey="头围" stroke="#10b981" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="space-y-2">
        {records.slice().reverse().map(r => (
          <div key={r.id} className="bg-white rounded-xl p-3 shadow-sm flex justify-between text-sm">
            <span className="text-gray-500">{dayjs(r.date).format('YYYY年MM月DD日')}</span>
            <span className="text-gray-700">
              {r.height && `${r.height}cm`} {r.weight && `${r.weight}kg`} {r.headCirc && `头围${r.headCirc}cm`}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

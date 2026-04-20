import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, CheckCircle, Clock } from 'lucide-react'
import api from '../lib/api'
import dayjs from 'dayjs'

interface Vaccine {
  id: string
  name: string
  scheduledAt: string
  completedAt: string | null
  hospital: string | null
  status: 'PENDING' | 'COMPLETED' | 'OVERDUE'
  note: string | null
}

export default function VaccinePage() {
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', scheduledAt: '', hospital: '', note: '' })

  const { data: vaccines = [] } = useQuery<Vaccine[]>({
    queryKey: ['vaccines', id],
    queryFn: () => api.get(`/children/${id}/vaccines`).then(r => r.data),
  })

  const addVaccine = useMutation({
    mutationFn: (data: typeof form) => api.post(`/children/${id}/vaccines`, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['vaccines', id] }); setShowForm(false) },
  })

  const completeVaccine = useMutation({
    mutationFn: (vaccineId: string) => api.put(`/children/${id}/vaccines/${vaccineId}`, { completedAt: new Date().toISOString() }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vaccines', id] }),
  })

  const pending = vaccines.filter(v => v.status !== 'COMPLETED')
  const completed = vaccines.filter(v => v.status === 'COMPLETED')

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-800">疫苗计划</h2>
        <button onClick={() => setShowForm(true)} className="flex items-center gap-1 bg-primary-600 text-white px-3 py-1.5 rounded-lg text-sm">
          <Plus size={16} /> 添加
        </button>
      </div>

      {showForm && (
        <div className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <input placeholder="疫苗名称" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" required />
          <input type="date" value={form.scheduledAt} onChange={e => setForm({ ...form, scheduledAt: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" required />
          <input placeholder="接种医院（可选）" value={form.hospital} onChange={e => setForm({ ...form, hospital: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" />
          <div className="flex gap-2">
            <button onClick={() => addVaccine.mutate(form)} className="flex-1 bg-primary-600 text-white rounded-lg py-2 text-sm">保存</button>
            <button onClick={() => setShowForm(false)} className="flex-1 border rounded-lg py-2 text-sm">取消</button>
          </div>
        </div>
      )}

      {pending.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-gray-500 mb-2">待接种</h3>
          <div className="space-y-2">
            {pending.map(v => (
              <div key={v.id} className="bg-white rounded-xl p-3 shadow-sm flex items-center gap-3">
                <Clock size={20} className="text-orange-400 shrink-0" />
                <div className="flex-1">
                  <div className="font-medium text-sm">{v.name}</div>
                  <div className="text-xs text-gray-500">{dayjs(v.scheduledAt).format('YYYY年MM月DD日')} {v.hospital}</div>
                </div>
                <button onClick={() => completeVaccine.mutate(v.id)}
                  className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded-lg">
                  已接种
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {completed.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-gray-500 mb-2">已完成</h3>
          <div className="space-y-2">
            {completed.map(v => (
              <div key={v.id} className="bg-gray-50 rounded-xl p-3 flex items-center gap-3">
                <CheckCircle size={20} className="text-green-500 shrink-0" />
                <div className="flex-1">
                  <div className="font-medium text-sm text-gray-600">{v.name}</div>
                  <div className="text-xs text-gray-400">{dayjs(v.completedAt!).format('YYYY年MM月DD日')} 完成</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

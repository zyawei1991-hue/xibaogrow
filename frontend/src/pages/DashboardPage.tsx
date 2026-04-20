import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, TrendingUp, BookOpen, Syringe, Star, CheckCircle } from 'lucide-react'
import api from '../lib/api'
import { useChildStore } from '../store/child'
import { useAuthStore } from '../store/auth'
import dayjs from 'dayjs'

interface Child {
  id: string
  name: string
  birthDate: string
  gender: string
  role: string
}

const SCENES = [
  { label: '周末出游', emoji: '🏖️', path: '/scene/weekend_trip' },
  { label: '车上时光', emoji: '🚗', path: '/scene/car_time' },
  { label: '在家玩什么', emoji: '🏠', path: '/scene/home_play' },
  { label: '睡前陪伴', emoji: '🌙', path: '/scene/bedtime' },
]

export default function DashboardPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { currentChildId, setCurrentChild } = useChildStore()
  const accessToken = useAuthStore((s) => s.accessToken)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', birthDate: '', gender: 'female' })
  const [sceneAlert, setSceneAlert] = useState(false)

  const { data: children = [] } = useQuery<Child[]>({
    queryKey: ['children'],
    queryFn: () => api.get('/children').then(r => r.data),
    enabled: !!accessToken,
  })

  // 自动选中第一个宝宝
  useEffect(() => {
    if (children.length > 0 && !currentChildId) {
      setCurrentChild(children[0].id)
    }
  }, [children, currentChildId, setCurrentChild])

  const addChild = useMutation({
    mutationFn: (data: typeof form) => api.post('/children', data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['children'] }); setShowForm(false) },
  })

  function handleSceneClick(path: string) {
    if (!currentChildId) {
      setSceneAlert(true)
      setTimeout(() => setSceneAlert(false), 2500)
      return
    }
    navigate(path)
  }

  function getAge(birthDate: string) {
    const months = dayjs().diff(dayjs(birthDate), 'month')
    if (months < 12) return `${months} 个月`
    return `${Math.floor(months / 12)} 岁 ${months % 12} 个月`
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-800">我的宝宝</h2>
        <button onClick={() => setShowForm(true)} className="flex items-center gap-1 bg-primary-600 text-white px-3 py-1.5 rounded-lg text-sm">
          <Plus size={16} /> 添加宝宝
        </button>
      </div>

      {showForm && (
        <div className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <input placeholder="宝宝名字" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" />
          <input type="date" value={form.birthDate} onChange={e => setForm({ ...form, birthDate: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm" />
          <select value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}
            className="w-full border rounded-lg px-3 py-2 text-sm">
            <option value="female">女宝</option>
            <option value="male">男宝</option>
          </select>
          <div className="flex gap-2">
            <button onClick={() => addChild.mutate(form)} className="flex-1 bg-primary-600 text-white rounded-lg py-2 text-sm">保存</button>
            <button onClick={() => setShowForm(false)} className="flex-1 border rounded-lg py-2 text-sm">取消</button>
          </div>
        </div>
      )}

      {children.map(child => {
        const isSelected = currentChildId === child.id
        return (
          <div
            key={child.id}
            onClick={() => setCurrentChild(child.id)}
            className={`bg-white rounded-2xl p-4 shadow-sm cursor-pointer transition-all ${isSelected ? 'ring-2 ring-purple-500' : 'hover:shadow-md'}`}
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center text-2xl">
                {child.gender === 'FEMALE' || child.gender === 'female' ? '👧' : '👦'}
              </div>
              <div className="flex-1">
                <h3 className="font-bold text-gray-800">{child.name}</h3>
                <p className="text-sm text-gray-500">{getAge(child.birthDate)}</p>
              </div>
              {isSelected && <CheckCircle size={20} className="text-purple-500 shrink-0" />}
            </div>
            <div className="grid grid-cols-2 gap-2" onClick={e => e.stopPropagation()}>
              <Link to={`/child/${child.id}/growth`} className="flex items-center gap-2 p-3 bg-purple-50 rounded-xl text-sm text-purple-700">
                <TrendingUp size={18} /> 成长记录
              </Link>
              <Link to={`/child/${child.id}/daily`} className="flex items-center gap-2 p-3 bg-blue-50 rounded-xl text-sm text-blue-700">
                <BookOpen size={18} /> 日常记录
              </Link>
              <Link to={`/child/${child.id}/vaccines`} className="flex items-center gap-2 p-3 bg-green-50 rounded-xl text-sm text-green-700">
                <Syringe size={18} /> 疫苗计划
              </Link>
              <Link to={`/child/${child.id}/milestones`} className="flex items-center gap-2 p-3 bg-yellow-50 rounded-xl text-sm text-yellow-700">
                <Star size={18} /> 成长里程碑
              </Link>
            </div>
          </div>
        )
      })}

      {children.length === 0 && !showForm && (
        <div className="text-center py-12 text-gray-400">
          <p>还没有添加宝宝，点击右上角开始吧 🍼</p>
        </div>
      )}

      {/* Scene shortcuts */}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-gray-600">场景助手</h3>
        {sceneAlert && (
          <div className="bg-orange-50 border border-orange-200 text-orange-600 text-sm px-3 py-2 rounded-xl">
            请先选择一个宝宝再进入场景助手
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          {SCENES.map((s) => (
            <button
              key={s.label}
              onClick={() => handleSceneClick(s.path)}
              className="flex items-center gap-2 p-3 bg-purple-50 rounded-xl text-sm text-purple-700 hover:bg-purple-100 text-left"
            >
              <span className="text-xl">{s.emoji}</span>
              {s.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

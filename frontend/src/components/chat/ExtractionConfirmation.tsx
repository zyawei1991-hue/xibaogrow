import { useState } from 'react'
import { CheckCircle, X } from 'lucide-react'
import { useAuthStore } from '../../store/auth'

export interface ExtractedRecord {
  type: 'DailyLog' | 'GrowthRecord' | 'Milestone'
  data: Record<string, unknown>
  missingFields: string[]
  confirmationText: string
}

interface Props {
  records: ExtractedRecord[]
  childId: string
  onClose: () => void
}

const typeLabel: Record<ExtractedRecord['type'], string> = {
  DailyLog: '日常记录',
  GrowthRecord: '成长记录',
  Milestone: '里程碑',
}

export default function ExtractionConfirmation({ records, childId, onClose }: Props) {
  const accessToken = useAuthStore((s) => s.accessToken)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  async function handleSave() {
    setSaving(true)
    try {
      await fetch('/api/ai/extract/confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ childId, records }),
      })
      setSaved(true)
      setTimeout(onClose, 1200)
    } catch {
      // ignore
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="bg-white border border-purple-200 rounded-2xl p-4 shadow-md space-y-3 mx-2">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-purple-700 text-sm">AI 提取到以下记录</span>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
          <X size={16} />
        </button>
      </div>

      {records.map((rec, i) => (
        <div key={i} className="bg-purple-50 rounded-xl p-3 text-sm space-y-1">
          <span className="inline-block bg-purple-200 text-purple-800 text-xs px-2 py-0.5 rounded-full">
            {typeLabel[rec.type]}
          </span>
          <p className="text-gray-700">{rec.confirmationText}</p>
          {rec.missingFields.length > 0 && (
            <p className="text-orange-500 text-xs">缺少字段：{rec.missingFields.join('、')}</p>
          )}
        </div>
      ))}

      <div className="flex gap-2 pt-1">
        <button
          onClick={handleSave}
          disabled={saving || saved}
          className="flex-1 flex items-center justify-center gap-1 bg-purple-600 text-white rounded-xl py-2 text-sm disabled:opacity-60"
        >
          {saved ? <><CheckCircle size={15} /> 已保存</> : saving ? '保存中...' : '确认保存'}
        </button>
        <button onClick={onClose} className="flex-1 border border-gray-200 rounded-xl py-2 text-sm text-gray-600">
          取消
        </button>
      </div>
    </div>
  )
}

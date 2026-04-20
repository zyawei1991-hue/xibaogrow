import prisma from '../lib/prisma'
import llm, { LLM_MODEL } from '../lib/llm'
import { emitToFamily } from '../lib/socket'

export type ExtractedType = 'DailyLog' | 'GrowthRecord' | 'Milestone'

export interface ExtractedRecord {
  type: ExtractedType
  data: Record<string, unknown>
  missingFields: string[]
  confirmationText: string
}

export class ExtractionService {
  /**
   * 用 LLM 从对话中提取结构化数据
   */
  static async extractFromMessage(
    message: string,
    childId: string,
  ): Promise<ExtractedRecord[]> {
    const child = await prisma.child.findUnique({ where: { id: childId } })
    if (!child) return []

    const systemPrompt = `你是育儿记录提取助手。从用户消息中提取育儿记录数据，以JSON数组返回。
每条记录格式：
{
  "type": "DailyLog" | "GrowthRecord" | "Milestone",
  "data": { ... },
  "missingFields": ["缺失字段名"],
  "confirmationText": "确认文字描述"
}

DailyLog data字段：type(FEED/SLEEP/DIAPER/MOOD), startTime(ISO), endTime(ISO,可选), data(JSON), note(可选)
GrowthRecord data字段：date(ISO), height(cm,可选), weight(kg,可选), headCirc(cm,可选), note(可选)
Milestone data字段：title, category(MOTOR/LANGUAGE/SOCIAL/COGNITIVE), achievedAt(ISO), achievedNote(可选)

若消息中无育儿记录信息，返回空数组[]。`

    try {
      const resp = await llm.chat.completions.create({
        model: LLM_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `宝宝：${child.name}，当前时间：${new Date().toISOString()}\n用户消息：${message}`,
          },
        ],
        response_format: { type: 'json_object' },
        max_tokens: 800,
      })

      const raw = resp.choices[0]?.message?.content ?? '{}'
      const parsed = JSON.parse(raw)
      const records: ExtractedRecord[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.records)
          ? parsed.records
          : []

      return records.filter((r) => r.type && r.data)
    } catch {
      return []
    }
  }

  /**
   * 校验必填字段
   */
  static validateExtraction(extracted: ExtractedRecord): string[] {
    const missing: string[] = []

    if (extracted.type === 'DailyLog') {
      if (!extracted.data.type) missing.push('记录类型')
      if (!extracted.data.startTime) missing.push('开始时间')
      const logType = extracted.data.type as string
      if (logType === 'FEED' && !(extracted.data.data as Record<string, unknown>)?.feedType) {
        missing.push('喂食类型')
      }
      if (logType === 'MOOD' && !(extracted.data.data as Record<string, unknown>)?.level) {
        missing.push('情绪等级')
      }
    } else if (extracted.type === 'GrowthRecord') {
      if (!extracted.data.date) missing.push('记录日期')
      if (!extracted.data.height && !extracted.data.weight && !extracted.data.headCirc) {
        missing.push('至少一项测量值（身高/体重/头围）')
      }
    } else if (extracted.type === 'Milestone') {
      if (!extracted.data.title) missing.push('里程碑名称')
      if (!extracted.data.category) missing.push('发育类别')
      if (!extracted.data.achievedAt) missing.push('达成时间')
    }

    return missing
  }

  /**
   * 写入数据库，触发 WebSocket
   */
  static async writeExtractedRecord(
    type: ExtractedType,
    data: Record<string, unknown>,
    childId: string,
    userId: string,
  ): Promise<Record<string, unknown>> {
    let record: Record<string, unknown>

    if (type === 'DailyLog') {
      record = await prisma.dailyLog.create({
        data: {
          childId,
          type: data.type as 'FEED' | 'SLEEP' | 'DIAPER' | 'MOOD',
          startTime: new Date(data.startTime as string),
          endTime: data.endTime ? new Date(data.endTime as string) : undefined,
          data: (data.data as object) ?? {},
          note: data.note as string | undefined,
          createdBy: userId,
        },
      })
    } else if (type === 'GrowthRecord') {
      const { whoService } = await import('./WHOService')
      const child = await prisma.child.findUnique({ where: { id: childId } })
      const ageMonths = child
        ? Math.floor(
            (new Date().getTime() - child.birthDate.getTime()) / (1000 * 60 * 60 * 24 * 30.44),
          )
        : 0
      const gender = child?.gender ?? 'MALE'

      const height = data.height as number | undefined
      const weight = data.weight as number | undefined
      const headCirc = data.headCirc as number | undefined

      record = await prisma.growthRecord.create({
        data: {
          childId,
          date: new Date(data.date as string),
          height,
          weight,
          headCirc,
          heightPct: height ? whoService.calculatePercentile(height, ageMonths, gender, 'height') : undefined,
          weightPct: weight ? whoService.calculatePercentile(weight, ageMonths, gender, 'weight') : undefined,
          headCircPct: headCirc ? whoService.calculatePercentile(headCirc, ageMonths, gender, 'headCirc') : undefined,
          note: data.note as string | undefined,
          createdBy: userId,
        },
      })
    } else {
      // Milestone
      record = await prisma.milestone.create({
        data: {
          childId,
          title: data.title as string,
          description: data.description as string | undefined,
          category: data.category as 'MOTOR' | 'LANGUAGE' | 'SOCIAL' | 'COGNITIVE',
          targetAgeMin: (data.targetAgeMin as number) ?? 0,
          targetAgeMax: (data.targetAgeMax as number) ?? 72,
          isCustom: true,
          isPreset: false,
          achievedAt: data.achievedAt ? new Date(data.achievedAt as string) : undefined,
          achievedNote: data.achievedNote as string | undefined,
        },
      })
    }

    // 触发 WebSocket data:updated
    try {
      const child = await prisma.child.findUnique({
        where: { id: childId },
        select: { familySpaceId: true },
      })
      if (child) {
        emitToFamily(child.familySpaceId, 'data:updated', {
          resourceType: type,
          childId,
          recordId: (record as { id: string }).id,
        })
      }
    } catch {
      // ignore socket errors
    }

    return record as Record<string, unknown>
  }
}

export default ExtractionService

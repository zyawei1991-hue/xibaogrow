import prisma from '../lib/prisma'
import llm, { LLM_MODEL } from '../lib/llm'

export interface MemoryData {
  profileSummary: string
  parentPreferences: Record<string, unknown>
  recentContext: Array<{ role: string; content: string; sessionId: string }>
}

export class MemoryService {
  /**
   * 加载 ChildMemory（profileSummary + parentPreferences）和最近20轮 ConversationContext
   */
  static async loadMemory(childId: string): Promise<MemoryData> {
    const [memory, contexts] = await Promise.all([
      prisma.childMemory.findUnique({ where: { childId } }),
      prisma.conversationContext.findMany({
        where: { childId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ])

    return {
      profileSummary: memory?.profileSummary ?? '',
      parentPreferences: (memory?.parentPreferences as Record<string, unknown>) ?? {},
      recentContext: contexts.reverse().map((c) => ({
        role: c.role,
        content: c.content,
        sessionId: c.sessionId,
      })),
    }
  }

  /**
   * 写入 ConversationContext，异步用 LLM 提炼摘要
   */
  static async saveContext(
    childId: string,
    sessionId: string,
    role: string,
    content: string,
  ): Promise<void> {
    const record = await prisma.conversationContext.create({
      data: { childId, sessionId, role, content },
    })

    // 异步提炼摘要，不阻塞主流程
    MemoryService.extractSummaryAsync(record.id, content).catch(() => {/* ignore */})
  }

  private static async extractSummaryAsync(recordId: string, content: string): Promise<void> {
    try {
      const resp = await llm.chat.completions.create({
        model: LLM_MODEL,
        messages: [
          {
            role: 'system',
            content: '请用一句话（不超过50字）提炼以下对话内容的关键育儿信息，若无关键信息则返回空字符串。',
          },
          { role: 'user', content },
        ],
        max_tokens: 100,
      })
      const summary = resp.choices[0]?.message?.content?.trim() ?? ''
      if (summary) {
        await prisma.conversationContext.update({
          where: { id: recordId },
          data: { summary },
        })
      }
    } catch {
      // LLM 失败时忽略，摘要为空
    }
  }

  /**
   * 查询该 Child 的全量业务数据，用 LLM 生成 profileSummary，upsert ChildMemory
   */
  static async updateProfileSummary(childId: string): Promise<void> {
    const child = await prisma.child.findUnique({
      where: { id: childId },
      include: {
        growthRecords: { orderBy: { date: 'desc' }, take: 5 },
        dailyLogs: { orderBy: { startTime: 'desc' }, take: 20 },
        milestones: { where: { achievedAt: { not: null } }, orderBy: { achievedAt: 'desc' }, take: 10 },
        allergies: true,
        vaccines: { where: { status: 'PENDING' }, orderBy: { scheduledAt: 'asc' }, take: 5 },
        medicalRecords: { orderBy: { visitDate: 'desc' }, take: 3 },
      },
    })

    if (!child) return

    const ageMonths = MemoryService.calcAgeMonths(child.birthDate)
    const dataSnapshot = JSON.stringify({
      name: child.name,
      gender: child.gender,
      ageMonths,
      latestGrowth: child.growthRecords[0] ?? null,
      recentLogs: child.dailyLogs.slice(0, 10),
      achievedMilestones: child.milestones.map((m) => m.title),
      allergies: child.allergies.map((a) => `${a.allergen}(${a.severity})`),
      upcomingVaccines: child.vaccines.map((v) => v.name),
      recentMedical: child.medicalRecords[0] ?? null,
    })

    let profileSummary = ''
    try {
      const resp = await llm.chat.completions.create({
        model: LLM_MODEL,
        messages: [
          {
            role: 'system',
            content:
              '你是育儿助手，请根据以下宝宝数据生成一段简洁的宝宝档案摘要（200字以内），供AI助手了解宝宝基本情况。',
          },
          { role: 'user', content: dataSnapshot },
        ],
        max_tokens: 300,
      })
      profileSummary = resp.choices[0]?.message?.content?.trim() ?? ''
    } catch {
      profileSummary = `${child.name}，${ageMonths}个月，${child.gender === 'MALE' ? '男' : '女'}宝宝。`
    }

    await prisma.childMemory.upsert({
      where: { childId },
      create: { childId, profileSummary, parentPreferences: {} },
      update: { profileSummary },
    })
  }

  /**
   * 更新 ChildMemory.parentPreferences JSON
   */
  static async updateParentPreference(
    childId: string,
    key: string,
    value: unknown,
  ): Promise<void> {
    const existing = await prisma.childMemory.findUnique({ where: { childId } })
    const prefs = (existing?.parentPreferences as Record<string, unknown>) ?? {}
    prefs[key] = value

    await prisma.childMemory.upsert({
      where: { childId },
      create: { childId, profileSummary: '', parentPreferences: prefs },
      update: { parentPreferences: prefs },
    })
  }

  /**
   * 删除超过90天的 ConversationContext
   */
  static async cleanupOldContext(): Promise<number> {
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - 90)

    const result = await prisma.conversationContext.deleteMany({
      where: { createdAt: { lt: cutoff } },
    })
    return result.count
  }

  private static calcAgeMonths(birthDate: Date): number {
    const now = new Date()
    let months = (now.getFullYear() - birthDate.getFullYear()) * 12
    months += now.getMonth() - birthDate.getMonth()
    if (now.getDate() < birthDate.getDate()) months -= 1
    return Math.max(0, months)
  }
}

export default MemoryService

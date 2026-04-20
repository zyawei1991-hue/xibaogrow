import prisma from '../lib/prisma'
import redis from '../lib/redis'
import llm, { LLM_MODEL } from '../lib/llm'
import { calcAgeMonths } from '../routes/children'
import type { AISkill } from '@prisma/client'

const SKILL_CACHE_KEY = 'skill:registry'
const SKILL_CACHE_TTL = 300 // 5 minutes

export interface SkillInvocationResult {
  success: boolean
  output: string
  durationMs: number
}

export class SkillService {
  /**
   * 从数据库加载所有 ENABLED 的 AISkill，Redis 缓存5分钟
   */
  static async loadSkillRegistry(): Promise<AISkill[]> {
    const cached = await redis.get(SKILL_CACHE_KEY)
    if (cached) {
      try {
        return JSON.parse(cached) as AISkill[]
      } catch {
        // ignore parse error, reload from DB
      }
    }

    const skills = await prisma.aISkill.findMany({
      where: { status: 'ENABLED' },
      orderBy: { createdAt: 'asc' },
    })

    await redis.setex(SKILL_CACHE_KEY, SKILL_CACHE_TTL, JSON.stringify(skills))
    return skills
  }

  /**
   * 使技能缓存失效
   */
  static async invalidateSkillCache(): Promise<void> {
    await redis.del(SKILL_CACHE_KEY)
  }

  /**
   * 关键词匹配，返回最匹配的技能列表
   */
  static matchSkills(message: string, skills: AISkill[]): AISkill[] {
    const lower = message.toLowerCase()
    return skills.filter((skill) =>
      skill.triggerKeywords.some((kw) => lower.includes(kw.toLowerCase())),
    )
  }

  /**
   * 查询近3个月 GrowthRecord + DailyLog，用 LLM 分析趋势
   */
  static async invokeDataAnalysis(
    childId: string,
    params: Record<string, unknown>,
  ): Promise<SkillInvocationResult> {
    const start = Date.now()
    const threeMonthsAgo = new Date()
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3)

    try {
      const [child, growthRecords, dailyLogs] = await Promise.all([
        prisma.child.findUnique({ where: { id: childId } }),
        prisma.growthRecord.findMany({
          where: { childId, date: { gte: threeMonthsAgo } },
          orderBy: { date: 'asc' },
        }),
        prisma.dailyLog.findMany({
          where: { childId, startTime: { gte: threeMonthsAgo } },
          orderBy: { startTime: 'asc' },
        }),
      ])

      if (!child) {
        return { success: false, output: '未找到儿童档案', durationMs: Date.now() - start }
      }

      const ageMonths = calcAgeMonths(child.birthDate)
      const prompt = `宝宝${child.name}，${ageMonths}个月，${child.gender === 'MALE' ? '男' : '女'}。
近3个月成长记录：${JSON.stringify(growthRecords)}
近3个月日常记录摘要：共${dailyLogs.length}条，类型分布：${JSON.stringify(
        dailyLogs.reduce((acc: Record<string, number>, l) => {
          acc[l.type] = (acc[l.type] ?? 0) + 1
          return acc
        }, {}),
      )}
${params.question ? `家长问题：${params.question}` : ''}
请分析宝宝近3个月的成长趋势，给出温暖、专业的育儿建议。`

      const resp = await llm.chat.completions.create({
        model: LLM_MODEL,
        messages: [
          { role: 'system', content: '你是专业的育儿AI助手，请基于宝宝实际数据给出分析。' },
          { role: 'user', content: prompt },
        ],
        max_tokens: 500,
      })

      const output = resp.choices[0]?.message?.content?.trim() ?? '暂无分析结果'
      return { success: true, output, durationMs: Date.now() - start }
    } catch (err) {
      return {
        success: false,
        output: 'AI数据分析暂时不可用，请稍后重试',
        durationMs: Date.now() - start,
      }
    }
  }

  /**
   * 调用 ReportService 生成报告
   */
  static async invokeReportGeneration(
    childId: string,
    params: Record<string, unknown>,
  ): Promise<SkillInvocationResult> {
    const start = Date.now()
    try {
      const { ReportService } = await import('./ReportService')
      const now = new Date()
      const weekStart = new Date(now)
      weekStart.setDate(now.getDate() - 7)

      const report = await ReportService.generateWeeklyReport(childId, weekStart, now)
      return {
        success: true,
        output: report.aiNarrative,
        durationMs: Date.now() - start,
      }
    } catch {
      return {
        success: false,
        output: '报告生成暂时不可用，请稍后重试',
        durationMs: Date.now() - start,
      }
    }
  }

  /**
   * 查询 Milestone，用 LLM 评估发育进度
   */
  static async invokeMilestoneEvaluation(childId: string): Promise<SkillInvocationResult> {
    const start = Date.now()
    try {
      const child = await prisma.child.findUnique({
        where: { id: childId },
        include: { milestones: { orderBy: { targetAgeMin: 'asc' } } },
      })

      if (!child) {
        return { success: false, output: '未找到儿童档案', durationMs: Date.now() - start }
      }

      const ageMonths = calcAgeMonths(child.birthDate)
      const achieved = child.milestones.filter((m) => m.achievedAt)
      const pending = child.milestones.filter(
        (m) => !m.achievedAt && m.targetAgeMin <= ageMonths + 3,
      )

      const prompt = `宝宝${child.name}，${ageMonths}个月。
已达成里程碑（${achieved.length}项）：${achieved.map((m) => m.title).join('、')}
近期待关注里程碑：${pending.map((m) => `${m.title}（${m.targetAgeMin}-${m.targetAgeMax}月）`).join('、')}
请评估宝宝的发育进度，给出温暖鼓励的反馈和下一步关注建议。`

      const resp = await llm.chat.completions.create({
        model: LLM_MODEL,
        messages: [
          { role: 'system', content: '你是专业的儿童发育评估AI助手。' },
          { role: 'user', content: prompt },
        ],
        max_tokens: 400,
      })

      const output = resp.choices[0]?.message?.content?.trim() ?? '暂无评估结果'
      return { success: true, output, durationMs: Date.now() - start }
    } catch {
      return {
        success: false,
        output: '里程碑评估暂时不可用，请稍后重试',
        durationMs: Date.now() - start,
      }
    }
  }

  /**
   * 查询近14天 MOOD 类型 DailyLog，用 LLM 分析情绪趋势
   */
  static async invokeMoodAnalysis(childId: string): Promise<SkillInvocationResult> {
    const start = Date.now()
    try {
      const fourteenDaysAgo = new Date()
      fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14)

      const [child, moodLogs] = await Promise.all([
        prisma.child.findUnique({ where: { id: childId } }),
        prisma.dailyLog.findMany({
          where: { childId, type: 'MOOD', startTime: { gte: fourteenDaysAgo } },
          orderBy: { startTime: 'asc' },
        }),
      ])

      if (!child) {
        return { success: false, output: '未找到儿童档案', durationMs: Date.now() - start }
      }

      if (moodLogs.length === 0) {
        return {
          success: true,
          output: '近14天暂无情绪记录，建议坚持记录宝宝的情绪状态，有助于了解宝宝的情绪规律。',
          durationMs: Date.now() - start,
        }
      }

      const moodData = moodLogs.map((l) => ({
        date: l.startTime.toISOString().split('T')[0],
        level: (l.data as Record<string, unknown>)?.level,
      }))

      const prompt = `宝宝${child.name}近14天情绪记录：${JSON.stringify(moodData)}
情绪等级1-5分，5分最好。请分析情绪趋势，给出温暖的育儿建议。`

      const resp = await llm.chat.completions.create({
        model: LLM_MODEL,
        messages: [
          { role: 'system', content: '你是专业的儿童情绪分析AI助手。' },
          { role: 'user', content: prompt },
        ],
        max_tokens: 400,
      })

      const output = resp.choices[0]?.message?.content?.trim() ?? '暂无分析结果'
      return { success: true, output, durationMs: Date.now() - start }
    } catch {
      return {
        success: false,
        output: '情绪分析暂时不可用，请稍后重试',
        durationMs: Date.now() - start,
      }
    }
  }

  /**
   * 写入 SkillInvocationLog
   */
  static async logInvocation(
    skillId: string,
    childId: string | null,
    triggerReason: string,
    input: string,
    output: string,
    durationMs: number,
    success: boolean,
    errorMessage?: string,
  ): Promise<void> {
    try {
      await prisma.skillInvocationLog.create({
        data: {
          skillId,
          childId,
          triggerReason: triggerReason.slice(0, 100),
          inputSummary: input.slice(0, 200),
          outputSummary: output.slice(0, 200),
          durationMs,
          success,
          errorMessage,
        },
      })
      // 更新技能最后调用时间
      await prisma.aISkill.update({
        where: { id: skillId },
        data: { lastInvokedAt: new Date() },
      })
    } catch {
      // ignore log errors
    }
  }

  // ─── 场景技能 ─────────────────────────────────────────────────────────────

  private static async buildChildContext(childId: string) {
    const child = await prisma.child.findUnique({
      where: { id: childId },
      include: {
        allergies: true,
        dailyLogs: { orderBy: { startTime: 'desc' }, take: 10 },
        sceneHistories: { orderBy: { createdAt: 'desc' }, take: 30 },
      },
    })
    if (!child) return null

    const ageMonths = calcAgeMonths(child.birthDate)
    return { child, ageMonths }
  }

  private static buildAllergyNote(allergies: Array<{ allergen: string; severity: string }>): string {
    if (allergies.length === 0) return '无已知过敏'
    return `过敏注意：${allergies.map((a) => `${a.allergen}(${a.severity})`).join('、')}`
  }

  private static buildHistoryNote(histories: Array<{ suggestionSummary: string; sceneType: string }>): string {
    if (histories.length === 0) return ''
    return `历史建议（请避免重复）：${histories
      .slice(0, 5)
      .map((h) => h.suggestionSummary)
      .join('；')}`
  }

  private static async invokeLLMScene(
    childId: string,
    systemPrompt: string,
    userPrompt: string,
    sceneType: string,
  ): Promise<SkillInvocationResult> {
    const start = Date.now()
    try {
      const resp = await llm.chat.completions.create({
        model: LLM_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: 600,
      })
      const output = resp.choices[0]?.message?.content?.trim() ?? '暂无建议'

      // 保存 SceneHistory
      await prisma.sceneHistory.create({
        data: {
          childId,
          sceneType,
          suggestionSummary: output.slice(0, 200),
          userActions: {},
        },
      })

      return { success: true, output, durationMs: Date.now() - start }
    } catch {
      return {
        success: false,
        output: '场景建议暂时不可用，请稍后重试',
        durationMs: Date.now() - start,
      }
    }
  }

  /**
   * 生成周末出游建议
   */
  static async invokeSceneWeekendTrip(
    childId: string,
    city?: string,
  ): Promise<SkillInvocationResult> {
    const ctx = await SkillService.buildChildContext(childId)
    if (!ctx) return { success: false, output: '未找到儿童档案', durationMs: 0 }

    const { child, ageMonths } = ctx
    const allergyNote = SkillService.buildAllergyNote(child.allergies)
    const historyNote = SkillService.buildHistoryNote(
      child.sceneHistories.filter((h) => h.sceneType === 'weekend_trip'),
    )

    const userPrompt = `宝宝${child.name}，${ageMonths}个月，${child.gender === 'MALE' ? '男' : '女'}宝宝。
${allergyNote}
${city ? `目标城市：${city}` : ''}
${historyNote}
请生成3-5条个性化的周末出游建议，包含适合月龄的活动、注意事项和物品清单。`

    return SkillService.invokeLLMScene(
      childId,
      '你是专业的育儿出行顾问，请根据宝宝月龄和过敏情况给出安全、有趣的出游建议。',
      userPrompt,
      'weekend_trip',
    )
  }

  /**
   * 生成车上活动建议
   */
  static async invokeSceneCarTime(childId: string): Promise<SkillInvocationResult> {
    const ctx = await SkillService.buildChildContext(childId)
    if (!ctx) return { success: false, output: '未找到儿童档案', durationMs: 0 }

    const { child, ageMonths } = ctx
    const historyNote = SkillService.buildHistoryNote(
      child.sceneHistories.filter((h) => h.sceneType === 'car_time'),
    )

    const userPrompt = `宝宝${child.name}，${ageMonths}个月。
${historyNote}
请生成3-5条适合在车上进行的亲子互动活动建议，考虑安全性和月龄适宜性。`

    return SkillService.invokeLLMScene(
      childId,
      '你是专业的育儿顾问，请给出安全有趣的车上亲子活动建议。',
      userPrompt,
      'car_time',
    )
  }

  /**
   * 生成在家玩耍建议
   */
  static async invokeSceneHomePlay(childId: string): Promise<SkillInvocationResult> {
    const ctx = await SkillService.buildChildContext(childId)
    if (!ctx) return { success: false, output: '未找到儿童档案', durationMs: 0 }

    const { child, ageMonths } = ctx
    const allergyNote = SkillService.buildAllergyNote(child.allergies)
    const historyNote = SkillService.buildHistoryNote(
      child.sceneHistories.filter((h) => h.sceneType === 'home_play'),
    )

    const userPrompt = `宝宝${child.name}，${ageMonths}个月。
${allergyNote}
${historyNote}
请生成3-5条适合在家进行的亲子游戏建议，促进宝宝发育。`

    return SkillService.invokeLLMScene(
      childId,
      '你是专业的儿童早教顾问，请给出促进宝宝发育的在家游戏建议。',
      userPrompt,
      'home_play',
    )
  }

  /**
   * 生成睡前陪伴建议
   */
  static async invokeSceneBedtime(childId: string): Promise<SkillInvocationResult> {
    const ctx = await SkillService.buildChildContext(childId)
    if (!ctx) return { success: false, output: '未找到儿童档案', durationMs: 0 }

    const { child, ageMonths } = ctx
    const historyNote = SkillService.buildHistoryNote(
      child.sceneHistories.filter((h) => h.sceneType === 'bedtime'),
    )

    // 获取近期睡眠质量
    const recentSleep = child.dailyLogs
      .filter((l) => l.type === 'SLEEP')
      .slice(0, 3)
      .map((l) => (l.data as Record<string, unknown>)?.quality)

    const userPrompt = `宝宝${child.name}，${ageMonths}个月。
近期睡眠质量（1-5分）：${recentSleep.join('、') || '暂无记录'}
${historyNote}
请生成3-5条睡前陪伴建议，帮助宝宝建立良好的睡眠习惯。`

    return SkillService.invokeLLMScene(
      childId,
      '你是专业的儿童睡眠顾问，请给出温馨的睡前陪伴建议。',
      userPrompt,
      'bedtime',
    )
  }
}

export default SkillService

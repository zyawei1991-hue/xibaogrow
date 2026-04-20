import prisma from '../lib/prisma'
import llm, { LLM_MODEL } from '../lib/llm'
import { NotificationService } from './NotificationService'
import { emitToFamily } from '../lib/socket'
import { calcAgeMonths } from '../routes/children'
import { whoService } from './WHOService'

export class InsightService {
  /**
   * 检测4类异常
   */
  static async detectAnomalies(childId: string): Promise<void> {
    const child = await prisma.child.findUnique({
      where: { id: childId },
      select: { id: true, name: true, birthDate: true, gender: true, familySpaceId: true },
    })
    if (!child) return

    await Promise.all([
      InsightService.detectWeightStagnation(child),
      InsightService.detectSleepDecline(child),
      InsightService.detectMoodAnomaly(child),
      InsightService.detectFeedFrequency(child),
    ])
  }

  private static async detectWeightStagnation(child: {
    id: string
    name: string
    birthDate: Date
    gender: 'MALE' | 'FEMALE'
    familySpaceId: string
  }): Promise<void> {
    const fourWeeksAgo = new Date()
    fourWeeksAgo.setDate(fourWeeksAgo.getDate() - 28)

    const records = await prisma.growthRecord.findMany({
      where: { childId: child.id, date: { gte: fourWeeksAgo }, weight: { not: null } },
      orderBy: { date: 'asc' },
    })

    if (records.length < 2) return

    const ageMonths = calcAgeMonths(child.birthDate)
    const firstWeight = records[0].weight!
    const lastWeight = records[records.length - 1].weight!
    const weightGain = lastWeight - firstWeight

    // 计算 P10 增长量（近似：P10 对应 Z=-1.28，月增重约为 M*S*(-1.28)*L 的变化）
    // 简化：若4周增重 < 0.1kg（约P10以下），触发预警
    const p10Threshold = ageMonths < 6 ? 0.3 : ageMonths < 12 ? 0.15 : 0.1

    if (weightGain < p10Threshold) {
      await InsightService.createInsight(
        child.id,
        child.familySpaceId,
        'ANOMALY_WEIGHT',
        `${child.name}体重增长缓慢`,
        `近4周体重增长${weightGain.toFixed(2)}kg，低于同月龄P10参考值，建议关注宝宝营养摄入。`,
        { weightGain, threshold: p10Threshold, records: records.length },
      )
    }
  }

  private static async detectSleepDecline(child: {
    id: string
    name: string
    familySpaceId: string
  }): Promise<void> {
    const threeDaysAgo = new Date()
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3)

    const sleepLogs = await prisma.dailyLog.findMany({
      where: { childId: child.id, type: 'SLEEP', startTime: { gte: threeDaysAgo } },
      orderBy: { startTime: 'asc' },
    })

    if (sleepLogs.length < 3) return

    const allLowQuality = sleepLogs.every(
      (l) => ((l.data as Record<string, unknown>)?.quality as number) < 3,
    )

    if (allLowQuality) {
      await InsightService.createInsight(
        child.id,
        child.familySpaceId,
        'ANOMALY_SLEEP',
        `${child.name}连续睡眠质量下降`,
        `近3天睡眠质量评分均低于3分，建议检查睡眠环境和作息规律。`,
        { days: 3, logs: sleepLogs.length },
      )
    }
  }

  private static async detectMoodAnomaly(child: {
    id: string
    name: string
    familySpaceId: string
  }): Promise<void> {
    const fiveDaysAgo = new Date()
    fiveDaysAgo.setDate(fiveDaysAgo.getDate() - 5)

    const moodLogs = await prisma.dailyLog.findMany({
      where: { childId: child.id, type: 'MOOD', startTime: { gte: fiveDaysAgo } },
      orderBy: { startTime: 'asc' },
    })

    if (moodLogs.length < 5) return

    const allLowMood = moodLogs.every(
      (l) => ((l.data as Record<string, unknown>)?.level as number) < 2,
    )

    if (allLowMood) {
      await InsightService.createInsight(
        child.id,
        child.familySpaceId,
        'ANOMALY_MOOD',
        `${child.name}情绪持续低落`,
        `近5天情绪评分均低于2分，建议关注宝宝情绪状态，必要时咨询医生。`,
        { days: 5, logs: moodLogs.length },
      )
    }
  }

  private static async detectFeedFrequency(child: {
    id: string
    name: string
    birthDate: Date
    familySpaceId: string
  }): Promise<void> {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)

    const feedLogs = await prisma.dailyLog.findMany({
      where: { childId: child.id, type: 'FEED', startTime: { gte: today, lt: tomorrow } },
    })

    const ageMonths = calcAgeMonths(child.birthDate)
    // 同月龄建议喂食次数
    const recommendedFeeds =
      ageMonths < 1 ? 8 : ageMonths < 3 ? 7 : ageMonths < 6 ? 6 : ageMonths < 12 ? 5 : 3

    if (feedLogs.length < recommendedFeeds * 0.5) {
      await InsightService.createInsight(
        child.id,
        child.familySpaceId,
        'ANOMALY_FEED',
        `${child.name}今日喂食次数偏少`,
        `今日喂食${feedLogs.length}次，低于${ageMonths}个月宝宝建议次数（${recommendedFeeds}次）的50%，请关注宝宝饮食。`,
        { actual: feedLogs.length, recommended: recommendedFeeds, ageMonths },
      )
    }
  }

  /**
   * 生成本周亮点 ProactiveInsight
   */
  static async generateWeeklyHighlight(childId: string): Promise<void> {
    const child = await prisma.child.findUnique({
      where: { id: childId },
      select: { id: true, name: true, birthDate: true, familySpaceId: true },
    })
    if (!child) return

    const weekAgo = new Date()
    weekAgo.setDate(weekAgo.getDate() - 7)

    const [milestones, growthRecords, moodLogs] = await Promise.all([
      prisma.milestone.findMany({
        where: { childId, achievedAt: { gte: weekAgo } },
      }),
      prisma.growthRecord.findMany({
        where: { childId, date: { gte: weekAgo } },
        orderBy: { date: 'desc' },
        take: 1,
      }),
      prisma.dailyLog.findMany({
        where: { childId, type: 'MOOD', startTime: { gte: weekAgo } },
      }),
    ])

    const highlights: string[] = []
    if (milestones.length > 0) {
      highlights.push(`达成${milestones.length}个新里程碑：${milestones.map((m) => m.title).join('、')}`)
    }
    if (growthRecords.length > 0 && growthRecords[0].weight) {
      highlights.push(`最新体重${growthRecords[0].weight}kg`)
    }
    if (moodLogs.length > 0) {
      const avgMood =
        moodLogs.reduce((s, l) => s + (((l.data as Record<string, unknown>)?.level as number) ?? 3), 0) /
        moodLogs.length
      if (avgMood >= 4) highlights.push(`本周情绪状态良好（平均${avgMood.toFixed(1)}分）`)
    }

    if (highlights.length === 0) return

    let body = highlights.join('；')
    try {
      const resp = await llm.chat.completions.create({
        model: LLM_MODEL,
        messages: [
          { role: 'system', content: '你是育儿AI助手，请用温暖的语气总结宝宝本周亮点（100字以内）。' },
          { role: 'user', content: `${child.name}本周亮点：${highlights.join('；')}` },
        ],
        max_tokens: 150,
      })
      body = resp.choices[0]?.message?.content?.trim() ?? body
    } catch {
      // use raw highlights
    }

    await InsightService.createInsight(
      child.id,
      child.familySpaceId,
      'WEEKLY_HIGHLIGHT',
      `${child.name}本周成长亮点`,
      body,
      { highlights },
    )
  }

  /**
   * 检查6/12/18/24月龄节点，提前7天提醒
   */
  static async checkDevelopmentNodes(childId: string): Promise<void> {
    const child = await prisma.child.findUnique({
      where: { id: childId },
      select: { id: true, name: true, birthDate: true, familySpaceId: true },
    })
    if (!child) return

    const developmentNodes = [6, 12, 18, 24]
    const ageMonths = calcAgeMonths(child.birthDate)

    for (const node of developmentNodes) {
      const daysUntilNode = Math.floor(
        (new Date(child.birthDate.getFullYear(), child.birthDate.getMonth() + node, child.birthDate.getDate()).getTime() -
          Date.now()) /
          86400000,
      )

      if (daysUntilNode >= 0 && daysUntilNode <= 7) {
        // 检查是否已经创建过该节点提醒
        const existing = await prisma.proactiveInsight.findFirst({
          where: {
            childId,
            type: 'DEVELOPMENT_NODE',
            title: { contains: `${node}个月` },
            createdAt: { gte: new Date(Date.now() - 14 * 86400000) },
          },
        })
        if (existing) continue

        await InsightService.createInsight(
          child.id,
          child.familySpaceId,
          'DEVELOPMENT_NODE',
          `${child.name}即将迎来${node}个月发育节点`,
          `${child.name}还有${daysUntilNode}天就满${node}个月了！这是重要的发育里程碑节点，建议安排儿保检查。`,
          { node, daysUntilNode, ageMonths },
        )
      }
    }
  }

  /**
   * 逾期14天疫苗生成 ProactiveInsight
   */
  static async checkOverdueVaccineInsight(childId: string): Promise<void> {
    const child = await prisma.child.findUnique({
      where: { id: childId },
      select: { id: true, name: true, familySpaceId: true },
    })
    if (!child) return

    const fourteenDaysAgo = new Date()
    fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14)

    const overdueVaccines = await prisma.vaccineRecord.findMany({
      where: {
        childId,
        status: { in: ['PENDING', 'OVERDUE'] },
        scheduledAt: { lt: fourteenDaysAgo },
      },
    })

    for (const vaccine of overdueVaccines) {
      const existing = await prisma.proactiveInsight.findFirst({
        where: {
          childId,
          type: 'VACCINE_OVERDUE',
          title: { contains: vaccine.name },
          createdAt: { gte: new Date(Date.now() - 7 * 86400000) },
        },
      })
      if (existing) continue

      const daysOverdue = Math.floor(
        (Date.now() - vaccine.scheduledAt.getTime()) / 86400000,
      )

      await InsightService.createInsight(
        child.id,
        child.familySpaceId,
        'VACCINE_OVERDUE',
        `${child.name}疫苗逾期提醒`,
        `${vaccine.name}已逾期${daysOverdue}天，请尽快安排接种。`,
        { vaccineId: vaccine.id, vaccineName: vaccine.name, daysOverdue },
      )
    }
  }

  private static async createInsight(
    childId: string,
    familySpaceId: string,
    type: 'ANOMALY_WEIGHT' | 'ANOMALY_SLEEP' | 'ANOMALY_MOOD' | 'ANOMALY_FEED' | 'MILESTONE_REMINDER' | 'VACCINE_OVERDUE' | 'WEEKLY_HIGHLIGHT' | 'DEVELOPMENT_NODE',
    title: string,
    body: string,
    dataEvidence: Record<string, unknown>,
  ): Promise<void> {
    const insight = await prisma.proactiveInsight.create({
      data: { childId, type, title, body, dataEvidence, isRead: false },
    })

    // 推送通知
    const notificationType = type.startsWith('ANOMALY') ? 'ANOMALY_ALERT' : 'PROACTIVE_INSIGHT'
    await NotificationService.createFamilyNotification(
      familySpaceId,
      notificationType,
      title,
      body,
      { insightId: insight.id, childId },
    )

    // WebSocket 推送
    try {
      emitToFamily(familySpaceId, 'insight:new', { insight })
    } catch {
      // ignore
    }
  }
}

export default InsightService

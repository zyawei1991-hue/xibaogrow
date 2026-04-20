import prisma from '../lib/prisma'
import llm, { LLM_MODEL } from '../lib/llm'
import { NotificationService } from './NotificationService'
import { calcAgeMonths } from '../routes/children'

export interface ReportContent {
  summary: string
  feedStats: Record<string, unknown>
  sleepStats: Record<string, unknown>
  growthData: Record<string, unknown>
  milestones: string[]
  insights: string[]
  recommendations: string[]
}

export class ReportService {
  /**
   * 聚合本周数据，LLM 生成叙述
   */
  static async generateWeeklyReport(
    childId: string,
    weekStart: Date,
    weekEnd: Date,
  ): Promise<{ id: string; aiNarrative: string; content: ReportContent }> {
    const report = await prisma.growthReport.create({
      data: {
        childId,
        type: 'WEEKLY',
        periodStart: weekStart,
        periodEnd: weekEnd,
        content: {},
        aiNarrative: '',
        status: 'GENERATING',
      },
    })

    try {
      const content = await ReportService.aggregateData(childId, weekStart, weekEnd)
      const narrative = await ReportService.generateNarrative(childId, content, 'weekly')

      await prisma.growthReport.update({
        where: { id: report.id },
        data: { content: content as object, aiNarrative: narrative, status: 'READY' },
      })

      // 通知家庭成员
      const child = await prisma.child.findUnique({
        where: { id: childId },
        select: { familySpaceId: true, name: true },
      })
      if (child) {
        await NotificationService.createFamilyNotification(
          child.familySpaceId,
          'REPORT_READY',
          `${child.name}的周报已生成`,
          `${child.name}本周成长报告已准备好，快来查看吧！`,
          { reportId: report.id, childId },
        )
      }

      return { id: report.id, aiNarrative: narrative, content }
    } catch (err) {
      await prisma.growthReport.update({
        where: { id: report.id },
        data: { status: 'FAILED' },
      })
      throw err
    }
  }

  /**
   * 聚合月度数据，LLM 生成报告
   */
  static async generateMonthlyReport(
    childId: string,
    month: Date,
  ): Promise<{ id: string; aiNarrative: string; content: ReportContent }> {
    const monthStart = new Date(month.getFullYear(), month.getMonth(), 1)
    const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0, 23, 59, 59)

    const report = await prisma.growthReport.create({
      data: {
        childId,
        type: 'MONTHLY',
        periodStart: monthStart,
        periodEnd: monthEnd,
        content: {},
        aiNarrative: '',
        status: 'GENERATING',
      },
    })

    try {
      const content = await ReportService.aggregateData(childId, monthStart, monthEnd)
      const narrative = await ReportService.generateNarrative(childId, content, 'monthly')

      await prisma.growthReport.update({
        where: { id: report.id },
        data: { content: content as object, aiNarrative: narrative, status: 'READY' },
      })

      const child = await prisma.child.findUnique({
        where: { id: childId },
        select: { familySpaceId: true, name: true },
      })
      if (child) {
        await NotificationService.createFamilyNotification(
          child.familySpaceId,
          'REPORT_READY',
          `${child.name}的月报已生成`,
          `${child.name}本月成长报告已准备好，快来查看吧！`,
          { reportId: report.id, childId },
        )
      }

      return { id: report.id, aiNarrative: narrative, content }
    } catch (err) {
      await prisma.growthReport.update({
        where: { id: report.id },
        data: { status: 'FAILED' },
      })
      throw err
    }
  }

  /**
   * 自定义时间范围报告
   */
  static async generateCustomReport(
    childId: string,
    periodStart: Date,
    periodEnd: Date,
  ): Promise<{ id: string; aiNarrative: string; content: ReportContent }> {
    const report = await prisma.growthReport.create({
      data: {
        childId,
        type: 'CUSTOM',
        periodStart,
        periodEnd,
        content: {},
        aiNarrative: '',
        status: 'GENERATING',
      },
    })

    try {
      const content = await ReportService.aggregateData(childId, periodStart, periodEnd)
      const narrative = await ReportService.generateNarrative(childId, content, 'custom')

      await prisma.growthReport.update({
        where: { id: report.id },
        data: { content: content as object, aiNarrative: narrative, status: 'READY' },
      })

      return { id: report.id, aiNarrative: narrative, content }
    } catch (err) {
      await prisma.growthReport.update({
        where: { id: report.id },
        data: { status: 'FAILED' },
      })
      throw err
    }
  }

  private static async aggregateData(
    childId: string,
    start: Date,
    end: Date,
  ): Promise<ReportContent> {
    const [child, dailyLogs, growthRecords, milestones] = await Promise.all([
      prisma.child.findUnique({ where: { id: childId } }),
      prisma.dailyLog.findMany({
        where: { childId, startTime: { gte: start, lte: end } },
        orderBy: { startTime: 'asc' },
      }),
      prisma.growthRecord.findMany({
        where: { childId, date: { gte: start, lte: end } },
        orderBy: { date: 'asc' },
      }),
      prisma.milestone.findMany({
        where: { childId, achievedAt: { gte: start, lte: end } },
      }),
    ])

    const feedLogs = dailyLogs.filter((l) => l.type === 'FEED')
    const sleepLogs = dailyLogs.filter((l) => l.type === 'SLEEP')
    const moodLogs = dailyLogs.filter((l) => l.type === 'MOOD')

    const totalSleepMs = sleepLogs.reduce((sum, l) => {
      if (l.endTime) return sum + (l.endTime.getTime() - l.startTime.getTime())
      return sum
    }, 0)

    const avgMood =
      moodLogs.length > 0
        ? moodLogs.reduce((sum, l) => sum + (((l.data as Record<string, unknown>)?.level as number) ?? 3), 0) /
          moodLogs.length
        : null

    const dataInsufficient = dailyLogs.length < 3

    return {
      summary: dataInsufficient
        ? `数据不足（仅${dailyLogs.length}条记录），建议坚持记录以获得更准确的分析。`
        : `共记录${dailyLogs.length}条日常记录`,
      feedStats: {
        totalFeedings: feedLogs.length,
        avgPerDay: feedLogs.length / Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000)),
      },
      sleepStats: {
        totalSleepHours: Math.round(totalSleepMs / 3600000 * 10) / 10,
        avgSleepHoursPerDay:
          Math.round((totalSleepMs / 3600000 / Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000))) * 10) / 10,
        avgMoodLevel: avgMood ? Math.round(avgMood * 10) / 10 : null,
      },
      growthData: {
        records: growthRecords.length,
        latest: growthRecords[growthRecords.length - 1] ?? null,
        ageMonths: child ? calcAgeMonths(child.birthDate) : null,
      },
      milestones: milestones.map((m) => m.title),
      insights: dataInsufficient ? ['数据不足，建议增加记录频率'] : [],
      recommendations: [],
    }
  }

  private static async generateNarrative(
    childId: string,
    content: ReportContent,
    type: 'weekly' | 'monthly' | 'custom',
  ): Promise<string> {
    const child = await prisma.child.findUnique({ where: { id: childId } })
    if (!child) return '报告生成失败'

    const typeLabel = type === 'weekly' ? '本周' : type === 'monthly' ? '本月' : '本期'

    try {
      const resp = await llm.chat.completions.create({
        model: LLM_MODEL,
        messages: [
          {
            role: 'system',
            content: '你是专业的育儿AI助手，请根据宝宝数据生成温暖、专业的成长报告叙述（300字以内）。',
          },
          {
            role: 'user',
            content: `宝宝${child.name}${typeLabel}成长数据：${JSON.stringify(content)}
请生成一段温暖的成长报告叙述，包含数据亮点和育儿建议。`,
          },
        ],
        max_tokens: 500,
      })
      return resp.choices[0]?.message?.content?.trim() ?? '报告生成完成'
    } catch {
      return `${child.name}${typeLabel}共记录${content.feedStats.totalFeedings}次喂食，睡眠${content.sleepStats.totalSleepHours}小时，达成${content.milestones.length}个里程碑。`
    }
  }
}

export default ReportService

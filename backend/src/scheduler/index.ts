import cron from 'node-cron'
import prisma from '../lib/prisma'
import { InsightService } from '../services/InsightService'
import { MemoryService } from '../services/MemoryService'
import { ReportService } from '../services/ReportService'
import { ReminderService } from '../services/ReminderService'

export function initScheduler(): void {
  // 每日凌晨2点：遍历所有 Child 执行 detectAnomalies
  cron.schedule('0 2 * * *', async () => {
    console.log('[Scheduler] Running detectAnomalies for all children...')
    try {
      const children = await prisma.child.findMany({ select: { id: true } })
      for (const child of children) {
        await InsightService.detectAnomalies(child.id).catch((err) =>
          console.error(`detectAnomalies failed for child ${child.id}:`, err),
        )
      }
    } catch (err) {
      console.error('[Scheduler] detectAnomalies error:', err)
    }
  })

  // 每日凌晨3点：遍历所有 Child 执行 updateProfileSummary
  cron.schedule('0 3 * * *', async () => {
    console.log('[Scheduler] Running updateProfileSummary for all children...')
    try {
      const children = await prisma.child.findMany({ select: { id: true } })
      for (const child of children) {
        await MemoryService.updateProfileSummary(child.id).catch((err) =>
          console.error(`updateProfileSummary failed for child ${child.id}:`, err),
        )
      }
      // 清理超过90天的对话上下文
      const deleted = await MemoryService.cleanupOldContext()
      console.log(`[Scheduler] Cleaned up ${deleted} old conversation contexts`)
    } catch (err) {
      console.error('[Scheduler] updateProfileSummary error:', err)
    }
  })

  // 每周日23:59：触发周度报告生成
  cron.schedule('59 23 * * 0', async () => {
    console.log('[Scheduler] Generating weekly reports...')
    try {
      const children = await prisma.child.findMany({ select: { id: true } })
      const now = new Date()
      const weekEnd = new Date(now)
      const weekStart = new Date(now)
      weekStart.setDate(now.getDate() - 7)

      for (const child of children) {
        await ReportService.generateWeeklyReport(child.id, weekStart, weekEnd).catch((err) =>
          console.error(`Weekly report failed for child ${child.id}:`, err),
        )
      }
    } catch (err) {
      console.error('[Scheduler] Weekly report error:', err)
    }
  })

  // 每月最后一天23:59：触发月度报告生成
  // 使用每天检查是否是月末
  cron.schedule('59 23 28-31 * *', async () => {
    const now = new Date()
    const tomorrow = new Date(now)
    tomorrow.setDate(now.getDate() + 1)
    if (tomorrow.getMonth() === now.getMonth()) return // 不是月末

    console.log('[Scheduler] Generating monthly reports...')
    try {
      const children = await prisma.child.findMany({ select: { id: true } })
      for (const child of children) {
        await ReportService.generateMonthlyReport(child.id, now).catch((err) =>
          console.error(`Monthly report failed for child ${child.id}:`, err),
        )
      }
    } catch (err) {
      console.error('[Scheduler] Monthly report error:', err)
    }
  })

  // 每日上午9点：checkDevelopmentNodes + checkOverdueVaccineInsight + generateWeeklyHighlight（仅周一）
  cron.schedule('0 9 * * *', async () => {
    console.log('[Scheduler] Running daily morning tasks...')
    try {
      const children = await prisma.child.findMany({ select: { id: true } })
      const isMonday = new Date().getDay() === 1

      for (const child of children) {
        await InsightService.checkDevelopmentNodes(child.id).catch((err) =>
          console.error(`checkDevelopmentNodes failed for child ${child.id}:`, err),
        )
        await InsightService.checkOverdueVaccineInsight(child.id).catch((err) =>
          console.error(`checkOverdueVaccineInsight failed for child ${child.id}:`, err),
        )
        if (isMonday) {
          await InsightService.generateWeeklyHighlight(child.id).catch((err) =>
            console.error(`generateWeeklyHighlight failed for child ${child.id}:`, err),
          )
        }
      }
    } catch (err) {
      console.error('[Scheduler] Daily morning tasks error:', err)
    }
  })

  // 每日检查逾期疫苗（更新 status 为 OVERDUE）
  cron.schedule('0 1 * * *', async () => {
    console.log('[Scheduler] Checking overdue vaccines...')
    try {
      await ReminderService.checkOverdueVaccines()
    } catch (err) {
      console.error('[Scheduler] checkOverdueVaccines error:', err)
    }
  })

  // 每日检查7天内到期疫苗（创建系统提醒）
  cron.schedule('30 1 * * *', async () => {
    console.log('[Scheduler] Checking upcoming vaccines...')
    try {
      await ReminderService.checkUpcomingVaccines()
    } catch (err) {
      console.error('[Scheduler] checkUpcomingVaccines error:', err)
    }
  })

  // 每小时检查到期 Reminder（触发通知）
  cron.schedule('0 * * * *', async () => {
    try {
      await ReminderService.checkDueReminders()
    } catch (err) {
      console.error('[Scheduler] checkDueReminders error:', err)
    }
  })

  console.log('Scheduler initialized')
}

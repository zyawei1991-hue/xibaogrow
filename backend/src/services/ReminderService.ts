import prisma from '../lib/prisma'
import { NotificationService } from './NotificationService'

interface RepeatingReminder {
  id: string
  triggerAt: Date
  repeatRule: string
  childId: string | null
  familySpaceId: string
  title: string
  createdBy: string
}

export class ReminderService {
  /**
   * 根据 repeatRule 计算下一周期 triggerAt，并创建新的 Reminder 记录
   */
  static async processRepeating(reminder: RepeatingReminder): Promise<void> {
    const next = new Date(reminder.triggerAt)

    switch (reminder.repeatRule) {
      case 'DAILY':
        next.setDate(next.getDate() + 1)
        break
      case 'WEEKLY':
        next.setDate(next.getDate() + 7)
        break
      case 'MONTHLY':
        next.setMonth(next.getMonth() + 1)
        break
      default:
        return // ONCE — 不创建下一条
    }

    await prisma.reminder.create({
      data: {
        childId: reminder.childId,
        familySpaceId: reminder.familySpaceId,
        title: reminder.title,
        triggerAt: next,
        repeatRule: reminder.repeatRule as 'ONCE' | 'DAILY' | 'WEEKLY' | 'MONTHLY',
        isCompleted: false,
        isSystem: false,
        createdBy: reminder.createdBy,
      },
    })
  }

  /**
   * 将所有 status=PENDING 且 scheduledAt < now 的 VaccineRecord 更新为 OVERDUE
   */
  static async checkOverdueVaccines(): Promise<void> {
    const now = new Date()
    await prisma.vaccineRecord.updateMany({
      where: {
        status: 'PENDING',
        scheduledAt: { lt: now },
      },
      data: { status: 'OVERDUE' },
    })
  }

  /**
   * 为 7 天内到期的 PENDING 疫苗创建系统提醒（避免重复）
   */
  static async checkUpcomingVaccines(): Promise<void> {
    const now = new Date()
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)

    const upcoming = await prisma.vaccineRecord.findMany({
      where: {
        status: 'PENDING',
        scheduledAt: { gte: now, lte: in7Days },
      },
      include: {
        child: { select: { familySpaceId: true } },
      },
    })

    for (const vaccine of upcoming) {
      const title = `疫苗提醒：${vaccine.name}`

      // 检查是否已有同名系统提醒
      const existing = await prisma.reminder.findFirst({
        where: {
          childId: vaccine.childId,
          title,
          isSystem: true,
          isCompleted: false,
        },
      })

      if (!existing) {
        await prisma.reminder.create({
          data: {
            childId: vaccine.childId,
            familySpaceId: vaccine.child.familySpaceId,
            title,
            triggerAt: vaccine.scheduledAt,
            repeatRule: 'ONCE',
            isSystem: true,
            isCompleted: false,
            createdBy: 'system',
          },
        })
      }
    }
  }

  /**
   * 检查到期 Reminder，触发通知
   */
  static async checkDueReminders(): Promise<void> {
    const now = new Date()
    const dueReminders = await prisma.reminder.findMany({
      where: {
        isCompleted: false,
        triggerAt: { lte: now },
      },
      include: {
        child: { select: { familySpaceId: true } },
      },
    })

    for (const reminder of dueReminders) {
      const familySpaceId = reminder.child?.familySpaceId ?? reminder.familySpaceId
      await NotificationService.createFamilyNotification(
        familySpaceId,
        'CUSTOM_REMINDER',
        reminder.title,
        `提醒时间已到：${reminder.title}`,
        { reminderId: reminder.id },
      ).catch(() => {/* ignore */})
    }
  }
}

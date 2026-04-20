import { Router } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { authenticate, AuthRequest } from '../middleware/auth'
import { requireChildAccess } from '../middleware/permission'
import { ReminderService } from '../services/ReminderService'

const router = Router()

const createReminderSchema = z.object({
  title: z.string().min(1),
  triggerAt: z.string().datetime({ offset: true }).or(z.string().refine(s => !isNaN(Date.parse(s)), { message: '无效的日期格式' })),
  repeatRule: z.enum(['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY']).default('ONCE'),
})

// GET /api/children/:id/reminders
router.get('/:id/reminders', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const childId = req.params.id
    const showAll = req.query.all === 'true'

    const reminders = await prisma.reminder.findMany({
      where: {
        childId,
        ...(showAll ? {} : { isCompleted: false }),
      },
      orderBy: { triggerAt: 'asc' },
    })

    res.json(reminders)
  } catch {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// POST /api/children/:id/reminders
router.post('/:id/reminders', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  const result = createReminderSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  try {
    const childId = req.params.id
    const { title, triggerAt, repeatRule } = result.data

    const reminder = await prisma.reminder.create({
      data: {
        childId,
        familySpaceId: req.userFamilySpaceId!,
        title,
        triggerAt: new Date(triggerAt),
        repeatRule,
        isCompleted: false,
        isSystem: false,
        createdBy: req.userId!,
      },
    })

    res.status(201).json(reminder)
  } catch {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// PUT /api/children/:id/reminders/:reminderId
router.put('/:id/reminders/:reminderId', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const { id: childId, reminderId } = req.params

    const reminder = await prisma.reminder.findUnique({ where: { id: reminderId } })
    if (!reminder || reminder.childId !== childId) {
      return res.status(404).json({ error: '提醒不存在', code: 'NOT_FOUND' })
    }

    const updated = await prisma.reminder.update({
      where: { id: reminderId },
      data: { isCompleted: true, completedAt: new Date() },
    })

    // 若为重复提醒，创建下一周期
    if (reminder.repeatRule !== 'ONCE') {
      await ReminderService.processRepeating({
        id: reminder.id,
        triggerAt: reminder.triggerAt,
        repeatRule: reminder.repeatRule,
        childId: reminder.childId,
        familySpaceId: reminder.familySpaceId,
        title: reminder.title,
        createdBy: reminder.createdBy,
      })
    }

    res.json(updated)
  } catch {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// DELETE /api/children/:id/reminders/:reminderId
router.delete('/:id/reminders/:reminderId', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const { id: childId, reminderId } = req.params

    const reminder = await prisma.reminder.findUnique({ where: { id: reminderId } })
    if (!reminder || reminder.childId !== childId) {
      return res.status(404).json({ error: '提醒不存在', code: 'NOT_FOUND' })
    }

    await prisma.reminder.delete({ where: { id: reminderId } })
    res.status(204).send()
  } catch {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

export default router

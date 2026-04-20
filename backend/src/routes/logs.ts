import { Router } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { authenticate, AuthRequest } from '../middleware/auth'
import { requireChildAccess } from '../middleware/permission'

const router = Router()

// 各类型 data 校验
const feedDataSchema = z.object({
  feedType: z.enum(['breast', 'formula', 'solid', 'water']),
  amount: z.number().optional(),
  unit: z.enum(['ml', 'g']).optional(),
})

const sleepDataSchema = z.object({
  quality: z.number().int().min(1).max(5).optional(),
  duration: z.number().optional(), // 自动计算，允许传入但会被覆盖
})

const diaperDataSchema = z.object({
  count: z.number().int().positive(),
  consistency: z.string().optional(),
  color: z.string().optional(),
})

const moodDataSchema = z.object({
  level: z.number().int().min(1).max(5),
})

const logSchema = z.object({
  type: z.enum(['FEED', 'SLEEP', 'DIAPER', 'MOOD']),
  startTime: z.string().min(1, 'startTime 必填'),
  endTime: z.string().optional(),
  data: z.record(z.unknown()),
  note: z.string().optional(),
})

// GET /api/children/:id/logs
router.get('/:id/logs', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const childId = req.params.id
    const { type, date, startDate, endDate } = req.query

    const where: Record<string, unknown> = { childId }

    if (type) {
      where.type = type
    }

    if (date) {
      const dayStart = new Date(date as string)
      dayStart.setHours(0, 0, 0, 0)
      const dayEnd = new Date(dayStart)
      dayEnd.setDate(dayEnd.getDate() + 1)
      where.startTime = { gte: dayStart, lt: dayEnd }
    } else if (startDate || endDate) {
      const timeFilter: Record<string, Date> = {}
      if (startDate) timeFilter.gte = new Date(startDate as string)
      if (endDate) timeFilter.lte = new Date(endDate as string)
      where.startTime = timeFilter
    }

    const logs = await prisma.dailyLog.findMany({
      where,
      orderBy: { startTime: 'desc' },
    })

    res.json(logs)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// POST /api/children/:id/logs
router.post('/:id/logs', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  const result = logSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  const { type, startTime, endTime, data, note } = result.data

  try {
    const startDt = new Date(startTime)
    let endDt = endTime ? new Date(endTime) : undefined
    let finalData: Record<string, unknown> = { ...(data as Record<string, unknown>) }

    // 按类型校验 data
    if (type === 'FEED') {
      const feedResult = feedDataSchema.safeParse(data)
      if (!feedResult.success) {
        return res.status(400).json({ error: feedResult.error.flatten(), code: 'VALIDATION_ERROR' })
      }
      finalData = feedResult.data
    } else if (type === 'SLEEP') {
      if (!endTime) {
        return res.status(400).json({ error: 'SLEEP 类型 endTime 必填', code: 'VALIDATION_ERROR' })
      }
      if (endDt! <= startDt) {
        return res.status(422).json({ error: 'endTime 必须晚于 startTime', code: 'INVALID_TIME_RANGE' })
      }
      const sleepResult = sleepDataSchema.safeParse(data)
      if (!sleepResult.success) {
        return res.status(400).json({ error: sleepResult.error.flatten(), code: 'VALIDATION_ERROR' })
      }
      const durationMinutes = Math.round((endDt!.getTime() - startDt.getTime()) / 60000)
      finalData = { ...sleepResult.data, duration: durationMinutes }
    } else if (type === 'DIAPER') {
      const diaperResult = diaperDataSchema.safeParse(data)
      if (!diaperResult.success) {
        return res.status(400).json({ error: diaperResult.error.flatten(), code: 'VALIDATION_ERROR' })
      }
      finalData = diaperResult.data
    } else if (type === 'MOOD') {
      const moodResult = moodDataSchema.safeParse(data)
      if (!moodResult.success) {
        return res.status(400).json({ error: moodResult.error.flatten(), code: 'VALIDATION_ERROR' })
      }
      finalData = moodResult.data
    }

    const log = await prisma.dailyLog.create({
      data: {
        childId: req.params.id,
        type: type as 'FEED' | 'SLEEP' | 'DIAPER' | 'MOOD',
        startTime: startDt,
        endTime: endDt ?? null,
        data: finalData,
        note: note ?? null,
        createdBy: req.userId!,
      },
    })

    res.status(201).json(log)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// DELETE /api/children/:id/logs/:logId
router.delete('/:id/logs/:logId', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const { logId } = req.params

    const log = await prisma.dailyLog.findUnique({ where: { id: logId } })
    if (!log || log.childId !== req.params.id) {
      return res.status(404).json({ error: '记录不存在', code: 'NOT_FOUND' })
    }

    const isOwner = log.createdBy === req.userId
    if (!isOwner) {
      const member = await prisma.familyMember.findFirst({
        where: { userId: req.userId, familySpaceId: req.userFamilySpaceId },
      })
      if (!member || member.role !== 'ADMIN') {
        return res.status(403).json({ error: '无权删除该记录', code: 'FORBIDDEN' })
      }
    }

    await prisma.dailyLog.delete({ where: { id: logId } })
    res.json({ message: '记录已删除' })
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

export default router

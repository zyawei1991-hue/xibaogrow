import { Router } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { authenticate, AuthRequest } from '../middleware/auth'
import { requireChildAccess } from '../middleware/permission'
import { whoService } from '../services/WHOService'

const router = Router()

const growthSchema = z.object({
  date: z.string().min(1, 'date 必填'),
  height: z.number().min(30).max(200).optional(),
  weight: z.number().min(0.5).max(100).optional(),
  headCirc: z.number().min(20).max(65).optional(),
  note: z.string().optional(),
})

// GET /api/children/:id/growth
router.get('/:id/growth', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const childId = req.params.id

    const [child, records] = await Promise.all([
      prisma.child.findUnique({ where: { id: childId } }),
      prisma.growthRecord.findMany({
        where: { childId },
        orderBy: { date: 'asc' },
      }),
    ])

    if (!child) {
      return res.status(404).json({ error: '儿童档案不存在', code: 'NOT_FOUND' })
    }

    const gender = child.gender as 'MALE' | 'FEMALE'

    // 附加百分位描述
    const recordsWithDesc = records.map((r) => {
      const birthDate = child.birthDate
      const recordDate = r.date
      let ageMonths =
        (recordDate.getFullYear() - birthDate.getFullYear()) * 12 +
        (recordDate.getMonth() - birthDate.getMonth())
      if (recordDate.getDate() < birthDate.getDate()) ageMonths -= 1
      ageMonths = Math.max(0, ageMonths)

      return {
        ...r,
        heightPctDesc: r.heightPct != null ? whoService.getPercentileDescription(r.heightPct) : null,
        weightPctDesc: r.weightPct != null ? whoService.getPercentileDescription(r.weightPct) : null,
        headCircPctDesc: r.headCircPct != null ? whoService.getPercentileDescription(r.headCircPct) : null,
      }
    })

    // WHO 曲线数据
    const whoCurves = {
      height: whoService.getWHOCurveData(gender, 'height'),
      weight: whoService.getWHOCurveData(gender, 'weight'),
      headCirc: whoService.getWHOCurveData(gender, 'headCirc'),
    }

    res.json({ records: recordsWithDesc, whoCurves })
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// POST /api/children/:id/growth
router.post('/:id/growth', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  const result = growthSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  const { date, height, weight, headCirc, note } = result.data

  if (height == null && weight == null && headCirc == null) {
    return res.status(400).json({ error: '至少提供 height、weight、headCirc 之一', code: 'VALIDATION_ERROR' })
  }

  try {
    const childId = req.params.id
    const child = await prisma.child.findUnique({ where: { id: childId } })
    if (!child) {
      return res.status(404).json({ error: '儿童档案不存在', code: 'NOT_FOUND' })
    }

    const gender = child.gender as 'MALE' | 'FEMALE'
    const recordDate = new Date(date)
    let ageMonths =
      (recordDate.getFullYear() - child.birthDate.getFullYear()) * 12 +
      (recordDate.getMonth() - child.birthDate.getMonth())
    if (recordDate.getDate() < child.birthDate.getDate()) ageMonths -= 1
    ageMonths = Math.max(0, ageMonths)

    const heightPct = height != null ? whoService.calculatePercentile(height, ageMonths, gender, 'height') : null
    const weightPct = weight != null ? whoService.calculatePercentile(weight, ageMonths, gender, 'weight') : null
    const headCircPct = headCirc != null ? whoService.calculatePercentile(headCirc, ageMonths, gender, 'headCirc') : null

    const record = await prisma.growthRecord.create({
      data: {
        childId,
        date: recordDate,
        height: height ?? null,
        weight: weight ?? null,
        headCirc: headCirc ?? null,
        heightPct,
        weightPct,
        headCircPct,
        note: note ?? null,
        createdBy: req.userId!,
      },
    })

    res.status(201).json(record)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// DELETE /api/children/:id/growth/:recordId
router.delete('/:id/growth/:recordId', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const { recordId } = req.params

    const record = await prisma.growthRecord.findUnique({ where: { id: recordId } })
    if (!record || record.childId !== req.params.id) {
      return res.status(404).json({ error: '记录不存在', code: 'NOT_FOUND' })
    }

    // 检查是否为记录创建者或 ADMIN
    const isOwner = record.createdBy === req.userId
    if (!isOwner) {
      const member = await prisma.familyMember.findFirst({
        where: { userId: req.userId, familySpaceId: req.userFamilySpaceId },
      })
      if (!member || member.role !== 'ADMIN') {
        return res.status(403).json({ error: '无权删除该记录', code: 'FORBIDDEN' })
      }
    }

    await prisma.growthRecord.delete({ where: { id: recordId } })
    res.json({ message: '记录已删除' })
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

export default router

import { Router } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { authenticate, AuthRequest } from '../middleware/auth'
import { requireChildAccess } from '../middleware/permission'

const router = Router()

const completeVaccineSchema = z.object({
  completedAt: z.string().optional(),
  hospital: z.string().optional(),
  batchNo: z.string().optional(),
})

// GET /api/children/:id/vaccines
router.get('/:id/vaccines', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const childId = req.params.id
    const now = new Date()

    // 自动将逾期的 PENDING 疫苗更新为 OVERDUE
    await prisma.vaccineRecord.updateMany({
      where: {
        childId,
        status: 'PENDING',
        scheduledAt: { lt: now },
      },
      data: { status: 'OVERDUE' },
    })

    const vaccines = await prisma.vaccineRecord.findMany({
      where: { childId },
      orderBy: { scheduledAt: 'asc' },
    })

    res.json(vaccines)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// PUT /api/children/:id/vaccines/:vaccineId
router.put('/:id/vaccines/:vaccineId', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  const result = completeVaccineSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  try {
    const { vaccineId } = req.params
    const vaccine = await prisma.vaccineRecord.findUnique({ where: { id: vaccineId } })
    if (!vaccine || vaccine.childId !== req.params.id) {
      return res.status(404).json({ error: '疫苗记录不存在', code: 'NOT_FOUND' })
    }

    const completedAt = result.data.completedAt ? new Date(result.data.completedAt) : new Date()

    const updated = await prisma.vaccineRecord.update({
      where: { id: vaccineId },
      data: {
        status: 'COMPLETED',
        completedAt,
        hospital: result.data.hospital ?? vaccine.hospital,
        batchNo: result.data.batchNo ?? vaccine.batchNo,
      },
    })

    res.json(updated)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

export default router

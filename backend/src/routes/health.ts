import { Router } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { authenticate, AuthRequest } from '../middleware/auth'
import { requireChildAccess } from '../middleware/permission'

const router = Router()

// ─── Medical Records ──────────────────────────────────────────────────────────

const medicalSchema = z.object({
  visitDate: z.string().min(1, 'visitDate 必填'),
  hospital: z.string().min(1, 'hospital 必填'),
  chiefComplaint: z.string().min(1, 'chiefComplaint 必填'),
  diagnosis: z.string().optional(),
  prescription: z.string().optional(),
  note: z.string().optional(),
})

// GET /api/children/:id/medical
router.get('/:id/medical', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const records = await prisma.medicalRecord.findMany({
      where: { childId: req.params.id },
      orderBy: { visitDate: 'desc' },
    })
    res.json(records)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// POST /api/children/:id/medical
router.post('/:id/medical', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  const result = medicalSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  try {
    const record = await prisma.medicalRecord.create({
      data: {
        childId: req.params.id,
        visitDate: new Date(result.data.visitDate),
        hospital: result.data.hospital,
        chiefComplaint: result.data.chiefComplaint,
        diagnosis: result.data.diagnosis ?? null,
        prescription: result.data.prescription ?? null,
        note: result.data.note ?? null,
        createdBy: req.userId!,
      },
    })
    res.status(201).json(record)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// DELETE /api/children/:id/medical/:recordId
router.delete('/:id/medical/:recordId', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const { recordId } = req.params
    const record = await prisma.medicalRecord.findUnique({ where: { id: recordId } })
    if (!record || record.childId !== req.params.id) {
      return res.status(404).json({ error: '记录不存在', code: 'NOT_FOUND' })
    }

    const isOwner = record.createdBy === req.userId
    if (!isOwner) {
      const member = await prisma.familyMember.findFirst({
        where: { userId: req.userId, familySpaceId: req.userFamilySpaceId },
      })
      if (!member || member.role !== 'ADMIN') {
        return res.status(403).json({ error: '无权删除该记录', code: 'FORBIDDEN' })
      }
    }

    await prisma.medicalRecord.delete({ where: { id: recordId } })
    res.json({ message: '记录已删除' })
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// ─── Allergy Profiles ─────────────────────────────────────────────────────────

const allergySchema = z.object({
  allergen: z.string().min(1, 'allergen 必填'),
  allergyType: z.enum(['FOOD', 'DRUG', 'ENVIRONMENT']),
  reaction: z.string().min(1, 'reaction 必填'),
  severity: z.enum(['MILD', 'MODERATE', 'SEVERE']),
})

// GET /api/children/:id/allergies
router.get('/:id/allergies', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const allergies = await prisma.allergyProfile.findMany({
      where: { childId: req.params.id },
    })
    res.json(allergies)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// POST /api/children/:id/allergies
router.post('/:id/allergies', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  const result = allergySchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  try {
    const allergy = await prisma.allergyProfile.create({
      data: {
        childId: req.params.id,
        allergen: result.data.allergen,
        allergyType: result.data.allergyType,
        reaction: result.data.reaction,
        severity: result.data.severity,
      },
    })
    res.status(201).json(allergy)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// DELETE /api/children/:id/allergies/:allergyId
router.delete('/:id/allergies/:allergyId', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const { allergyId } = req.params
    const allergy = await prisma.allergyProfile.findUnique({ where: { id: allergyId } })
    if (!allergy || allergy.childId !== req.params.id) {
      return res.status(404).json({ error: '过敏记录不存在', code: 'NOT_FOUND' })
    }

    await prisma.allergyProfile.delete({ where: { id: allergyId } })
    res.json({ message: '过敏记录已删除' })
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

export default router

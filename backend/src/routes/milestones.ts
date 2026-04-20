import { Router } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { authenticate, AuthRequest } from '../middleware/auth'
import { requireChildAccess } from '../middleware/permission'
import { calcAgeMonths } from '../routes/children'

const router = Router()

const customMilestoneSchema = z.object({
  title: z.string().min(1, 'title 必填'),
  description: z.string().optional(),
  category: z.enum(['MOTOR', 'LANGUAGE', 'SOCIAL', 'COGNITIVE']),
  targetAgeMin: z.number().int().min(0),
  targetAgeMax: z.number().int().min(0),
})

const achieveMilestoneSchema = z.object({
  achievedAt: z.string().optional(),
  achievedNote: z.string().optional(),
})

// GET /api/children/:id/milestones — 按 category 分组返回
router.get('/:id/milestones', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const milestones = await prisma.milestone.findMany({
      where: { childId: req.params.id },
      orderBy: { targetAgeMin: 'asc' },
    })

    type CategoryKey = 'MOTOR' | 'LANGUAGE' | 'SOCIAL' | 'COGNITIVE'
    const grouped: Record<CategoryKey, { items: typeof milestones; achievedCount: number; totalCount: number }> = {
      MOTOR: { items: [], achievedCount: 0, totalCount: 0 },
      LANGUAGE: { items: [], achievedCount: 0, totalCount: 0 },
      SOCIAL: { items: [], achievedCount: 0, totalCount: 0 },
      COGNITIVE: { items: [], achievedCount: 0, totalCount: 0 },
    }

    for (const m of milestones) {
      const cat = m.category as CategoryKey
      grouped[cat].items.push(m)
      grouped[cat].totalCount++
      if (m.achievedAt != null) grouped[cat].achievedCount++
    }

    res.json(grouped)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// POST /api/children/:id/milestones — 创建自定义里程碑
router.post('/:id/milestones', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  const result = customMilestoneSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  try {
    const milestone = await prisma.milestone.create({
      data: {
        childId: req.params.id,
        title: result.data.title,
        description: result.data.description ?? null,
        category: result.data.category,
        targetAgeMin: result.data.targetAgeMin,
        targetAgeMax: result.data.targetAgeMax,
        isCustom: true,
        isPreset: false,
      },
    })
    res.status(201).json(milestone)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// PUT /api/children/:id/milestones/:milestoneId — 标记达成
router.put('/:id/milestones/:milestoneId', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  const result = achieveMilestoneSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  try {
    const { milestoneId } = req.params
    const milestone = await prisma.milestone.findUnique({ where: { id: milestoneId } })
    if (!milestone || milestone.childId !== req.params.id) {
      return res.status(404).json({ error: '里程碑不存在', code: 'NOT_FOUND' })
    }

    const child = await prisma.child.findUnique({ where: { id: req.params.id } })
    if (!child) {
      return res.status(404).json({ error: '儿童档案不存在', code: 'NOT_FOUND' })
    }

    const achievedAt = result.data.achievedAt ? new Date(result.data.achievedAt) : new Date()

    // 计算达成时月龄
    let achievedAge =
      (achievedAt.getFullYear() - child.birthDate.getFullYear()) * 12 +
      (achievedAt.getMonth() - child.birthDate.getMonth())
    if (achievedAt.getDate() < child.birthDate.getDate()) achievedAge -= 1
    achievedAge = Math.max(0, achievedAge)

    const updated = await prisma.milestone.update({
      where: { id: milestoneId },
      data: {
        achievedAt,
        achievedNote: result.data.achievedNote ?? null,
        achievedAge,
      },
    })

    res.json(updated)
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// DELETE /api/children/:id/milestones/:milestoneId — 仅允许删除自定义里程碑
router.delete('/:id/milestones/:milestoneId', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  try {
    const { milestoneId } = req.params
    const milestone = await prisma.milestone.findUnique({ where: { id: milestoneId } })
    if (!milestone || milestone.childId !== req.params.id) {
      return res.status(404).json({ error: '里程碑不存在', code: 'NOT_FOUND' })
    }

    if (!milestone.isCustom) {
      return res.status(400).json({ error: '只能删除自定义里程碑', code: 'CANNOT_DELETE_PRESET' })
    }

    await prisma.milestone.delete({ where: { id: milestoneId } })
    res.json({ message: '里程碑已删除' })
  } catch (err) {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

export default router

import { Router } from 'express'
import { z } from 'zod'
import prisma from '../lib/prisma'
import { authenticate, AuthRequest } from '../middleware/auth'
import { requireAdmin, requireChildAccess } from '../middleware/permission'
import { CHINA_VACCINE_SCHEDULE } from '../../prisma/seed'

const router = Router()

/** 计算完整月数差（非负整数） */
export function calcAgeMonths(birthDate: Date): number {
  const now = new Date()
  let months = (now.getFullYear() - birthDate.getFullYear()) * 12
  months += now.getMonth() - birthDate.getMonth()
  if (now.getDate() < birthDate.getDate()) months -= 1
  return Math.max(0, months)
}

const childSchema = z.object({
  name: z.string().min(1, '姓名不能为空'),
  birthDate: z.string().refine((d) => {
    const date = new Date(d)
    return !isNaN(date.getTime()) && date <= new Date()
  }, '出生日期不能晚于今天'),
  gender: z.enum(['male', 'female']),
  avatar: z.string().optional(),
})

const updateChildSchema = z.object({
  name: z.string().min(1).optional(),
  avatar: z.string().optional(),
})

// GET /api/children — 列出当前 FamilySpace 所有 Child，附加 ageMonths
router.get('/', authenticate, async (req: AuthRequest, res) => {
  if (!req.userFamilySpaceId) {
    return res.status(400).json({ error: '未加入任何家庭空间', code: 'BAD_REQUEST' })
  }

  const children = await prisma.child.findMany({
    where: { familySpaceId: req.userFamilySpaceId },
  })

  res.json(children.map((c) => ({ ...c, ageMonths: calcAgeMonths(c.birthDate) })))
})

// POST /api/children — 创建 Child（requireAdmin）
router.post('/', authenticate, requireAdmin, async (req: AuthRequest, res) => {
  const result = childSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  if (!req.userFamilySpaceId) {
    return res.status(400).json({ error: '未加入任何家庭空间', code: 'BAD_REQUEST' })
  }

  // 检查 Child 数量上限 5
  const count = await prisma.child.count({ where: { familySpaceId: req.userFamilySpaceId } })
  if (count >= 5) {
    return res.status(400).json({ error: '家庭空间最多添加 5 个儿童档案', code: 'CHILD_LIMIT_EXCEEDED' })
  }

  const birthDate = new Date(result.data.birthDate)

  // 根据出生日期生成疫苗记录
  const vaccineData = CHINA_VACCINE_SCHEDULE.map((v) => {
    const scheduledAt = new Date(birthDate)
    scheduledAt.setMonth(scheduledAt.getMonth() + v.scheduledMonths)
    return { name: v.name, scheduledAt }
  })

  const child = await prisma.child.create({
    data: {
      familySpaceId: req.userFamilySpaceId,
      name: result.data.name,
      birthDate,
      gender: result.data.gender === 'male' ? 'MALE' : 'FEMALE',
      avatar: result.data.avatar,
      vaccines: {
        create: vaccineData,
      },
    },
    include: { vaccines: true },
  })

  res.status(201).json({ ...child, ageMonths: calcAgeMonths(child.birthDate) })
})

// GET /api/children/:id — 返回 Child 信息含 ageMonths（requireChildAccess）
router.get('/:id', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  const child = await prisma.child.findUnique({ where: { id: req.params.id } })
  if (!child) return res.status(404).json({ error: '儿童档案不存在', code: 'NOT_FOUND' })
  res.json({ ...child, ageMonths: calcAgeMonths(child.birthDate) })
})

// PUT /api/children/:id — 更新 name、avatar（requireAdmin + requireChildAccess）
router.put('/:id', authenticate, requireAdmin, requireChildAccess, async (req: AuthRequest, res) => {
  const result = updateChildSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  const child = await prisma.child.update({
    where: { id: req.params.id },
    data: result.data,
  })

  res.json({ ...child, ageMonths: calcAgeMonths(child.birthDate) })
})

// DELETE /api/children/:id — 需要 { confirm: true }（requireAdmin + requireChildAccess）
router.delete('/:id', authenticate, requireAdmin, requireChildAccess, async (req: AuthRequest, res) => {
  if (req.body?.confirm !== true) {
    return res.status(400).json({ error: '请在请求体中传入 { confirm: true } 以确认删除', code: 'CONFIRM_REQUIRED' })
  }

  await prisma.child.delete({ where: { id: req.params.id } })
  res.json({ message: '儿童档案已删除' })
})

export default router

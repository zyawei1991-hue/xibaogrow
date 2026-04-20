import { Router } from 'express'
import { z } from 'zod'
import { authenticate, AuthRequest } from '../middleware/auth'
import { requireAdmin } from '../middleware/permission'
import { SkillService } from '../services/SkillService'
import prisma from '../lib/prisma'

const router = Router()

const skillSchema = z.object({
  name: z.string().min(1, '技能名称不能为空'),
  description: z.string().min(1, '技能描述不能为空'),
  triggerKeywords: z
    .array(z.string().min(1))
    .min(1, '触发关键词不能为空'),
  triggerSemantic: z.string().optional(),
  inputSchema: z.record(z.unknown()).optional().default({}),
  outputFormat: z.record(z.unknown()).optional().default({}),
  apiEndpoint: z.string().url().optional(),
  queryLogic: z.string().optional(),
})

const updateSkillSchema = skillSchema.partial().extend({
  status: z.enum(['ENABLED', 'DISABLED']).optional(),
})

// GET /api/skills — 技能列表（Admin）
router.get('/', authenticate, requireAdmin, async (_req: AuthRequest, res) => {
  const skills = await prisma.aISkill.findMany({
    orderBy: { createdAt: 'asc' },
    include: {
      _count: { select: { invocationLogs: true } },
    },
  })
  res.json(skills)
})

// POST /api/skills — 创建 CustomSkill（Admin）
router.post('/', authenticate, requireAdmin, async (req: AuthRequest, res) => {
  const result = skillSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(422).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  // 检查名称唯一性
  const existing = await prisma.aISkill.findUnique({ where: { name: result.data.name } })
  if (existing) {
    return res.status(409).json({ error: '技能名称已存在', code: 'SKILL_EXISTS' })
  }

  const skill = await prisma.aISkill.create({
    data: {
      ...result.data,
      skillType: 'CUSTOM',
      status: 'ENABLED',
      inputSchema: result.data.inputSchema as object,
      outputFormat: result.data.outputFormat as object,
    },
  })

  await SkillService.invalidateSkillCache()
  res.status(201).json(skill)
})

// PUT /api/skills/:id — 更新技能（Admin）
router.put('/:id', authenticate, requireAdmin, async (req: AuthRequest, res) => {
  const result = updateSkillSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(422).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  const skill = await prisma.aISkill.findUnique({ where: { id: req.params.id } })
  if (!skill) {
    return res.status(404).json({ error: '技能不存在', code: 'NOT_FOUND' })
  }

  // triggerKeywords 不能为空
  if (result.data.triggerKeywords !== undefined && result.data.triggerKeywords.length === 0) {
    return res.status(422).json({ error: '触发关键词不能为空', code: 'VALIDATION_ERROR' })
  }

  const updated = await prisma.aISkill.update({
    where: { id: req.params.id },
    data: {
      ...result.data,
      ...(result.data.inputSchema ? { inputSchema: result.data.inputSchema as object } : {}),
      ...(result.data.outputFormat ? { outputFormat: result.data.outputFormat as object } : {}),
    },
  })

  await SkillService.invalidateSkillCache()
  res.json(updated)
})

// DELETE /api/skills/:id — 删除技能（Admin，BuiltinSkill 不可删）
router.delete('/:id', authenticate, requireAdmin, async (req: AuthRequest, res) => {
  const skill = await prisma.aISkill.findUnique({ where: { id: req.params.id } })
  if (!skill) {
    return res.status(404).json({ error: '技能不存在', code: 'NOT_FOUND' })
  }

  if (skill.skillType === 'BUILTIN') {
    return res.status(400).json({ error: '内置技能不可删除', code: 'BUILTIN_SKILL_PROTECTED' })
  }

  if (req.body?.confirm !== true) {
    return res.status(400).json({
      error: '请在请求体中传入 { confirm: true } 以确认删除',
      code: 'CONFIRM_REQUIRED',
    })
  }

  await prisma.aISkill.delete({ where: { id: req.params.id } })
  await SkillService.invalidateSkillCache()
  res.json({ message: '技能已删除' })
})

// GET /api/skills/:id/logs — 调用日志（Admin，默认最近30天）
router.get('/:id/logs', authenticate, requireAdmin, async (req: AuthRequest, res) => {
  const skill = await prisma.aISkill.findUnique({ where: { id: req.params.id } })
  if (!skill) {
    return res.status(404).json({ error: '技能不存在', code: 'NOT_FOUND' })
  }

  const { startDate, endDate } = req.query
  const defaultStart = new Date()
  defaultStart.setDate(defaultStart.getDate() - 30)

  const start = startDate ? new Date(startDate as string) : defaultStart
  const end = endDate ? new Date(endDate as string) : new Date()

  const logs = await prisma.skillInvocationLog.findMany({
    where: {
      skillId: req.params.id,
      createdAt: { gte: start, lte: end },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })

  res.json(logs)
})

export default router

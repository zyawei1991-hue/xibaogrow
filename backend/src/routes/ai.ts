import { Router } from 'express'
import { z } from 'zod'
import { authenticate, AuthRequest } from '../middleware/auth'
import { requireChildAccess } from '../middleware/permission'
import { AIBrainService } from '../services/AIBrainService'
import { ExtractionService } from '../services/ExtractionService'
import { fetchXHSFamilyEvents, checkXHSService } from '../services/XHSService'
import { emitToFamily } from '../lib/socket'
import prisma from '../lib/prisma'
import { calcAgeMonths } from '../routes/children'

const router = Router()
export const sceneRouter = Router()

// POST /api/ai/chat — SSE 流式对话
router.post('/chat', authenticate, async (req: AuthRequest, res) => {
  const schema = z.object({
    childId: z.string().min(1),
    sessionId: z.string().optional(),
    message: z.string().min(1, '消息不能为空'),
    sceneType: z.string().optional(),
  })

  const result = schema.safeParse(req.body)
  if (!result.success) {
    return res.status(422).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  const { childId, message, sceneType } = result.data
  const sessionId = result.data.sessionId ?? `session_${Date.now()}`

  // 验证 childId 归属
  if (!req.userFamilySpaceId) {
    return res.status(403).json({ error: '无权限', code: 'FORBIDDEN' })
  }
  const child = await prisma.child.findUnique({
    where: { id: childId },
    select: { familySpaceId: true },
  })
  if (!child || child.familySpaceId !== req.userFamilySpaceId) {
    return res.status(403).json({ error: '无权访问该儿童档案', code: 'FORBIDDEN' })
  }

  // 若是场景类型，在消息前加场景上下文
  const finalMessage = sceneType
    ? `[场景：${sceneType}] ${message}`
    : message

  await AIBrainService.processMessage(childId, sessionId, finalMessage, req.userId!, res)
})

// POST /api/ai/extract/confirm — 确认提取记录写入数据库
router.post('/extract/confirm', authenticate, async (req: AuthRequest, res) => {
  const schema = z.object({
    type: z.enum(['DailyLog', 'GrowthRecord', 'Milestone']),
    data: z.record(z.unknown()),
    childId: z.string().min(1),
  })

  const result = schema.safeParse(req.body)
  if (!result.success) {
    return res.status(422).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
  }

  const { type, data, childId } = result.data

  // 验证 childId 归属
  if (!req.userFamilySpaceId) {
    return res.status(403).json({ error: '无权限', code: 'FORBIDDEN' })
  }
  const child = await prisma.child.findUnique({
    where: { id: childId },
    select: { familySpaceId: true },
  })
  if (!child || child.familySpaceId !== req.userFamilySpaceId) {
    return res.status(403).json({ error: '无权访问该儿童档案', code: 'FORBIDDEN' })
  }

  try {
    const record = await ExtractionService.writeExtractedRecord(
      type,
      data,
      childId,
      req.userId!,
    )

    // 触发 WebSocket data:updated
    try {
      emitToFamily(child.familySpaceId, 'data:updated', {
        resourceType: type,
        childId,
        recordId: (record as { id: string }).id,
      })
    } catch {
      // ignore
    }

    res.status(201).json({ success: true, record })
  } catch (err) {
    res.status(500).json({ error: '写入失败，请重试', code: 'WRITE_ERROR' })
  }
})

// GET /api/children/:id/scenes/:sceneType/history — 场景历史
sceneRouter.get(
  '/:id/scenes/:sceneType/history',
  authenticate,
  requireChildAccess,
  async (req: AuthRequest, res) => {
    const { id: childId, sceneType } = req.params

    const histories = await prisma.sceneHistory.findMany({
      where: { childId, sceneType },
      orderBy: { createdAt: 'desc' },
      take: 30,
    })

    res.json(histories)
  },
)

// PUT /api/children/:id/scenes/:sceneType/action — 记录用户操作
sceneRouter.put(
  '/:id/scenes/:sceneType/action',
  authenticate,
  requireChildAccess,
  async (req: AuthRequest, res) => {
    const schema = z.object({
      action: z.enum(['saved', 'played', 'ignored']),
      itemTitle: z.string().min(1),
    })

    const result = schema.safeParse(req.body)
    if (!result.success) {
      return res.status(422).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
    }

    const { id: childId, sceneType } = req.params
    const { action, itemTitle } = result.data

    // 找到最近一条该场景的历史记录
    const latest = await prisma.sceneHistory.findFirst({
      where: { childId, sceneType },
      orderBy: { createdAt: 'desc' },
    })

    if (!latest) {
      return res.status(404).json({ error: '未找到场景历史', code: 'NOT_FOUND' })
    }

    const userActions = (latest.userActions as Record<string, string[]>) ?? {}
    if (!Array.isArray(userActions[action])) {
      userActions[action] = []
    }
    if (!userActions[action].includes(itemTitle)) {
      userActions[action].push(itemTitle)
    }

    const updated = await prisma.sceneHistory.update({
      where: { id: latest.id },
      data: { userActions },
    })

    res.json(updated)
  },
)

export default router

// GET /api/ai/xhs/status — 检查小红书爬虫服务状态
router.get('/xhs/status', authenticate, async (_req: AuthRequest, res) => {
  const online = await checkXHSService()
  res.json({ online, message: online ? '小红书服务在线' : '小红书服务离线或 Cookie 未配置' })
})

// GET /api/ai/xhs/events — 获取小红书亲子活动（周末出游场景专用）
router.get('/xhs/events', authenticate, async (req: AuthRequest, res) => {
  const { childId, city } = req.query

  if (!childId || !city) {
    return res.status(400).json({ error: 'childId 和 city 参数必填', code: 'VALIDATION_ERROR' })
  }

  // 验证 childId 归属
  if (!req.userFamilySpaceId) {
    return res.status(403).json({ error: '无权限', code: 'FORBIDDEN' })
  }
  const child = await prisma.child.findUnique({
    where: { id: childId as string },
    select: { familySpaceId: true, birthDate: true },
  })
  if (!child || child.familySpaceId !== req.userFamilySpaceId) {
    return res.status(403).json({ error: '无权访问该儿童档案', code: 'FORBIDDEN' })
  }

  const ageMonths = calcAgeMonths(child.birthDate)
  const result = await fetchXHSFamilyEvents(city as string, ageMonths)

  res.json(result)
})

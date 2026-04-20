import { Router } from 'express'
import { z } from 'zod'
import { authenticate, AuthRequest } from '../middleware/auth'
import { requireChildAccess } from '../middleware/permission'
import { ReportService } from '../services/ReportService'
import prisma from '../lib/prisma'

const router = Router()

// GET /api/children/:id/reports — 报告列表
router.get('/:id/reports', authenticate, requireChildAccess, async (req: AuthRequest, res) => {
  const { id: childId } = req.params
  const { type, status } = req.query

  const reports = await prisma.growthReport.findMany({
    where: {
      childId,
      ...(type ? { type: type as 'WEEKLY' | 'MONTHLY' | 'CUSTOM' } : {}),
      ...(status ? { status: status as 'GENERATING' | 'READY' | 'FAILED' } : {}),
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      type: true,
      periodStart: true,
      periodEnd: true,
      status: true,
      pdfUrl: true,
      createdAt: true,
      aiNarrative: true,
    },
  })

  res.json(reports)
})

// GET /api/children/:id/reports/:reportId — 报告详情
router.get(
  '/:id/reports/:reportId',
  authenticate,
  requireChildAccess,
  async (req: AuthRequest, res) => {
    const { id: childId, reportId } = req.params

    const report = await prisma.growthReport.findFirst({
      where: { id: reportId, childId },
    })

    if (!report) {
      return res.status(404).json({ error: '报告不存在', code: 'NOT_FOUND' })
    }

    res.json(report)
  },
)

// POST /api/children/:id/reports/generate — 触发自定义报告生成
router.post(
  '/:id/reports/generate',
  authenticate,
  requireChildAccess,
  async (req: AuthRequest, res) => {
    const schema = z.object({
      periodStart: z.string().refine((d) => !isNaN(new Date(d).getTime()), '无效日期'),
      periodEnd: z.string().refine((d) => !isNaN(new Date(d).getTime()), '无效日期'),
    })

    const result = schema.safeParse(req.body)
    if (!result.success) {
      return res.status(422).json({ error: result.error.flatten(), code: 'VALIDATION_ERROR' })
    }

    const { id: childId } = req.params
    const periodStart = new Date(result.data.periodStart)
    const periodEnd = new Date(result.data.periodEnd)

    if (periodStart >= periodEnd) {
      return res.status(422).json({ error: '开始时间必须早于结束时间', code: 'VALIDATION_ERROR' })
    }

    // 异步生成，立即返回 202
    res.status(202).json({ message: '报告生成中，完成后将推送通知' })

    ReportService.generateCustomReport(childId, periodStart, periodEnd).catch((err) => {
      console.error('Custom report generation failed:', err)
    })
  },
)

export default router

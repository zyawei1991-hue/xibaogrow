import { Router } from 'express'
import prisma from '../lib/prisma'
import { authenticate, AuthRequest } from '../middleware/auth'

const router = Router()

// GET /api/notifications
router.get('/', authenticate, async (req: AuthRequest, res) => {
  try {
    const unreadOnly = req.query.unread === 'true'

    const notifications = await prisma.notification.findMany({
      where: {
        userId: req.userId!,
        ...(unreadOnly ? { isRead: false } : {}),
      },
      orderBy: { createdAt: 'desc' },
    })

    res.json(notifications)
  } catch {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// PUT /api/notifications/read-all  (must be before /:id/read to avoid route conflict)
router.put('/read-all', authenticate, async (req: AuthRequest, res) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.userId!, isRead: false },
      data: { isRead: true },
    })

    res.json({ success: true })
  } catch {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

// PUT /api/notifications/:id/read
router.put('/:id/read', authenticate, async (req: AuthRequest, res) => {
  try {
    const notification = await prisma.notification.findUnique({
      where: { id: req.params.id },
    })

    if (!notification || notification.userId !== req.userId) {
      return res.status(404).json({ error: '通知不存在', code: 'NOT_FOUND' })
    }

    const updated = await prisma.notification.update({
      where: { id: req.params.id },
      data: { isRead: true },
    })

    res.json(updated)
  } catch {
    res.status(500).json({ error: '服务器错误', code: 'INTERNAL_ERROR' })
  }
})

export default router

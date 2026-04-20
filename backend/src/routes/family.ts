import { Router } from 'express'
import { randomBytes } from 'crypto'
import prisma from '../lib/prisma'
import { authenticate, AuthRequest } from '../middleware/auth'
import { requireAdmin } from '../middleware/permission'

const router = Router()

// GET /api/family — 返回当前用户的 FamilySpace 信息及所有成员列表
router.get('/', authenticate, async (req: AuthRequest, res) => {
  if (!req.userFamilySpaceId) {
    return res.status(404).json({ error: '未加入任何家庭空间', code: 'NOT_FOUND' })
  }

  const familySpace = await prisma.familySpace.findUnique({
    where: { id: req.userFamilySpaceId },
    include: {
      members: {
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  })

  if (!familySpace) {
    return res.status(404).json({ error: '家庭空间不存在', code: 'NOT_FOUND' })
  }

  const members = familySpace.members.map((m) => ({
    id: m.id,
    userId: m.userId,
    name: m.user.name,
    email: m.user.email,
    role: m.role,
    lastActiveAt: m.lastActiveAt,
  }))

  res.json({ id: familySpace.id, name: familySpace.name, createdAt: familySpace.createdAt, members })
})

// POST /api/family/invite — 生成 7 天有效期的唯一邀请令牌
router.post('/invite', authenticate, requireAdmin, async (req: AuthRequest, res) => {
  if (!req.userFamilySpaceId) {
    return res.status(400).json({ error: '未加入任何家庭空间', code: 'BAD_REQUEST' })
  }

  const token = randomBytes(24).toString('hex')
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

  const invite = await prisma.familyInvite.create({
    data: {
      familySpaceId: req.userFamilySpaceId,
      token,
      expiresAt,
    },
  })

  const inviteLink = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/join?token=${invite.token}`
  res.json({ token: invite.token, expiresAt: invite.expiresAt, inviteLink })
})

// POST /api/family/join — 验证邀请令牌，将当前用户以 MEMBER 角色加入 FamilySpace
router.post('/join', authenticate, async (req: AuthRequest, res) => {
  const { token } = req.body
  if (!token) {
    return res.status(400).json({ error: '缺少邀请令牌', code: 'BAD_REQUEST' })
  }

  const invite = await prisma.familyInvite.findUnique({ where: { token } })

  if (!invite) {
    return res.status(400).json({ error: '邀请令牌无效', code: 'INVALID_TOKEN' })
  }
  if (invite.usedAt) {
    return res.status(400).json({ error: '邀请令牌已使用', code: 'TOKEN_USED' })
  }
  if (invite.expiresAt < new Date()) {
    return res.status(400).json({ error: '邀请令牌已过期', code: 'TOKEN_EXPIRED' })
  }

  // 检查是否已是成员
  const existing = await prisma.familyMember.findUnique({
    where: {
      userId_familySpaceId: {
        userId: req.userId!,
        familySpaceId: invite.familySpaceId,
      },
    },
  })
  if (existing) {
    return res.status(400).json({ error: '已是该家庭空间成员', code: 'ALREADY_MEMBER' })
  }

  // 加入家庭空间并标记令牌已使用
  const [member] = await prisma.$transaction([
    prisma.familyMember.create({
      data: {
        userId: req.userId!,
        familySpaceId: invite.familySpaceId,
        role: 'MEMBER',
      },
    }),
    prisma.familyInvite.update({
      where: { id: invite.id },
      data: { usedAt: new Date() },
    }),
  ])

  res.json({ message: '成功加入家庭空间', familySpaceId: invite.familySpaceId, role: member.role })
})

// DELETE /api/family/members/:memberId — 移除成员（不能移除自己）
router.delete('/members/:memberId', authenticate, requireAdmin, async (req: AuthRequest, res) => {
  const { memberId } = req.params

  const target = await prisma.familyMember.findUnique({ where: { id: memberId } })
  if (!target) {
    return res.status(404).json({ error: '成员不存在', code: 'NOT_FOUND' })
  }

  // 不能移除自己
  if (target.userId === req.userId) {
    return res.status(400).json({ error: '不能移除自己', code: 'CANNOT_REMOVE_SELF' })
  }

  // 只能移除同一家庭空间的成员
  if (target.familySpaceId !== req.userFamilySpaceId) {
    return res.status(403).json({ error: '无权操作', code: 'FORBIDDEN' })
  }

  await prisma.familyMember.delete({ where: { id: memberId } })
  res.json({ message: '成员已移除' })
})

export default router

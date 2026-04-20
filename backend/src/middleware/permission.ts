import { Response, NextFunction } from 'express'
import { AuthRequest } from './auth'
import prisma from '../lib/prisma'

/**
 * 检查当前用户在 FamilySpace 中的角色是否为 ADMIN
 */
export async function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.userId || !req.userFamilySpaceId) {
    return res.status(403).json({ error: '无权限', code: 'FORBIDDEN' })
  }

  const member = await prisma.familyMember.findUnique({
    where: {
      userId_familySpaceId: {
        userId: req.userId,
        familySpaceId: req.userFamilySpaceId,
      },
    },
  })

  if (!member || member.role !== 'ADMIN') {
    return res.status(403).json({ error: '需要管理员权限', code: 'FORBIDDEN' })
  }

  next()
}

/**
 * 验证 req.params.childId 对应的 Child 属于 req.userFamilySpaceId
 */
export async function requireChildAccess(req: AuthRequest, res: Response, next: NextFunction) {
  const childId = req.params.childId || req.params.id
  if (!childId || !req.userFamilySpaceId) {
    return res.status(403).json({ error: '无权限', code: 'FORBIDDEN' })
  }

  const child = await prisma.child.findUnique({
    where: { id: childId },
    select: { familySpaceId: true },
  })

  if (!child || child.familySpaceId !== req.userFamilySpaceId) {
    return res.status(403).json({ error: '无权访问该儿童档案', code: 'FORBIDDEN' })
  }

  next()
}

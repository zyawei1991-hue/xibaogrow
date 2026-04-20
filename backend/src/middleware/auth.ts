import { Request, Response, NextFunction } from 'express'
import { verifyAccessToken } from '../lib/jwt'
import prisma from '../lib/prisma'

export interface AuthRequest extends Request {
  userId?: string
  userFamilySpaceId?: string
}

export async function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.split(' ')[1]
  if (!token) {
    return res.status(401).json({ error: '未授权', code: 'UNAUTHORIZED' })
  }

  try {
    const { userId } = verifyAccessToken(token)
    req.userId = userId

    // Query FamilyMember to get familySpaceId and update lastActiveAt
    const member = await prisma.familyMember.findFirst({
      where: { userId },
      orderBy: { lastActiveAt: 'desc' },
    })

    if (member) {
      req.userFamilySpaceId = member.familySpaceId
      // Update lastActiveAt without blocking the request
      prisma.familyMember.update({
        where: { id: member.id },
        data: { lastActiveAt: new Date() },
      }).catch(() => {/* ignore update errors */})
    }

    next()
  } catch {
    res.status(401).json({ error: 'Token 无效', code: 'INVALID_TOKEN' })
  }
}

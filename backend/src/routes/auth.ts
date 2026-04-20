import { Router, Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import prisma from '../lib/prisma'
import redis from '../lib/redis'
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  revokeRefreshToken,
} from '../lib/jwt'
import { authenticate, AuthRequest } from '../middleware/auth'
import { loginRateLimit } from '../middleware/rateLimit'

const router = Router()

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
})

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
})

const refreshSchema = z.object({
  userId: z.string(),
  refreshToken: z.string(),
})

const logoutSchema = z.object({
  refreshToken: z.string(),
})

// POST /api/auth/register
router.post('/register', async (req: Request, res: Response) => {
  const result = registerSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: '请求参数无效', code: 'VALIDATION_ERROR', details: result.error.flatten() })
  }

  const { email, password, name } = result.data

  const exists = await prisma.user.findUnique({ where: { email } })
  if (exists) {
    return res.status(409).json({ error: '邮箱已被注册', code: 'EMAIL_EXISTS' })
  }

  const hashed = await bcrypt.hash(password, 12)

  const user = await prisma.user.create({
    data: {
      email,
      password: hashed,
      name,
      familyMemberships: {
        create: {
          role: 'ADMIN',
          familySpace: {
            create: { name: `${name}的家庭` },
          },
        },
      },
    },
    include: {
      familyMemberships: { include: { familySpace: true } },
    },
  })

  const accessToken = generateAccessToken(user.id)
  const refreshToken = await generateRefreshToken(user.id)
  const familySpaceId = user.familyMemberships[0]?.familySpaceId

  return res.status(201).json({
    accessToken,
    refreshToken,
    user: { id: user.id, email: user.email, name: user.name, familySpaceId },
  })
})

// POST /api/auth/login
router.post('/login', loginRateLimit, async (req: Request, res: Response) => {
  const result = loginSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: '请求参数无效', code: 'VALIDATION_ERROR', details: result.error.flatten() })
  }

  const { email, password } = result.data

  const user = await prisma.user.findUnique({ where: { email } })

  // Check lock status first (even if user not found, to avoid timing attacks)
  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    return res.status(423).json({
      error: '账户已锁定',
      code: 'ACCOUNT_LOCKED',
      lockedUntil: user.lockedUntil,
    })
  }

  if (!user) {
    return res.status(401).json({ error: '邮箱或密码错误', code: 'INVALID_CREDENTIALS' })
  }

  const valid = await bcrypt.compare(password, user.password)
  if (!valid) {
    // Increment fail count in Redis
    const failKey = `loginFail:${user.id}`
    const failCount = await redis.incr(failKey)
    await redis.expire(failKey, 15 * 60) // 15 minutes TTL

    if (failCount >= 5) {
      const lockedUntil = new Date(Date.now() + 15 * 60 * 1000)
      await prisma.user.update({
        where: { id: user.id },
        data: { lockedUntil },
      })
      await redis.del(failKey)
      return res.status(423).json({
        error: '账户已锁定',
        code: 'ACCOUNT_LOCKED',
        lockedUntil,
      })
    }

    return res.status(401).json({ error: '邮箱或密码错误', code: 'INVALID_CREDENTIALS' })
  }

  // Clear fail count on success
  await redis.del(`loginFail:${user.id}`)

  // Clear any previous lock
  if (user.lockedUntil) {
    await prisma.user.update({ where: { id: user.id }, data: { lockedUntil: null } })
  }

  const member = await prisma.familyMember.findFirst({
    where: { userId: user.id },
    orderBy: { lastActiveAt: 'desc' },
  })

  const accessToken = generateAccessToken(user.id)
  const refreshToken = await generateRefreshToken(user.id)

  return res.json({
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      familySpaceId: member?.familySpaceId,
    },
  })
})

// POST /api/auth/refresh
router.post('/refresh', async (req: Request, res: Response) => {
  const result = refreshSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: '请求参数无效', code: 'VALIDATION_ERROR', details: result.error.flatten() })
  }

  const { userId, refreshToken } = result.data

  const valid = await verifyRefreshToken(refreshToken, userId)
  if (!valid) {
    return res.status(401).json({ error: 'Refresh Token 无效', code: 'INVALID_REFRESH_TOKEN' })
  }

  const accessToken = generateAccessToken(userId)
  return res.json({ accessToken })
})

// POST /api/auth/logout
router.post('/logout', authenticate, async (req: AuthRequest, res: Response) => {
  const result = logoutSchema.safeParse(req.body)
  if (!result.success) {
    return res.status(400).json({ error: '请求参数无效', code: 'VALIDATION_ERROR', details: result.error.flatten() })
  }

  const { refreshToken } = result.data
  const userId = req.userId!

  await revokeRefreshToken(refreshToken, userId)
  return res.status(200).json({ message: '已退出登录' })
})

export default router

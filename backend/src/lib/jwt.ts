import jwt from 'jsonwebtoken'
import redis from './redis'

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'access_secret'
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'refresh_secret'
const ACCESS_EXPIRES = '15m'
const REFRESH_EXPIRES_SECONDS = 30 * 24 * 60 * 60 // 30 days

export function generateAccessToken(userId: string): string {
  return jwt.sign({ userId }, ACCESS_SECRET, { expiresIn: ACCESS_EXPIRES })
}

export async function generateRefreshToken(userId: string): Promise<string> {
  const token = jwt.sign({ userId }, REFRESH_SECRET, { expiresIn: REFRESH_EXPIRES_SECONDS })
  const key = `refresh:${userId}:${token}`
  await redis.set(key, '1', 'EX', REFRESH_EXPIRES_SECONDS)
  return token
}

export function verifyAccessToken(token: string): { userId: string } {
  const payload = jwt.verify(token, ACCESS_SECRET) as { userId: string }
  return { userId: payload.userId }
}

export async function verifyRefreshToken(token: string, userId: string): Promise<boolean> {
  const key = `refresh:${userId}:${token}`
  const val = await redis.get(key)
  return val !== null
}

export async function revokeRefreshToken(token: string, userId: string): Promise<void> {
  const key = `refresh:${userId}:${token}`
  await redis.del(key)
}

import { Server as SocketIOServer } from 'socket.io'
import { Server as HttpServer } from 'http'
import { verifyAccessToken } from './jwt'
import prisma from './prisma'

let io: SocketIOServer

export function initSocket(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: process.env.FRONTEND_URL || 'http://localhost:5173',
      methods: ['GET', 'POST'],
    },
  })

  io.on('connection', async (socket) => {
    console.log(`Socket connected: ${socket.id}`)

    // JWT 身份验证
    const token = socket.handshake.auth?.token as string | undefined
    let userId: string | null = null

    if (token) {
      try {
        const payload = verifyAccessToken(token)
        userId = payload.userId

        // 自动加入用户所属的所有 FamilySpace 房间
        const memberships = await prisma.familyMember.findMany({
          where: { userId },
          select: { familySpaceId: true },
        })
        for (const m of memberships) {
          socket.join(`room:${m.familySpaceId}`)
        }
      } catch {
        console.warn(`Socket ${socket.id}: invalid token`)
      }
    }

    socket.on('room:join', ({ familySpaceId }: { familySpaceId: string }) => {
      socket.join(`room:${familySpaceId}`)
    })

    socket.on('room:leave', ({ familySpaceId }: { familySpaceId: string }) => {
      socket.leave(`room:${familySpaceId}`)
    })

    // 标记通知已读
    socket.on('notification:read', async ({ notificationId }: { notificationId: string }) => {
      if (!userId) return
      try {
        const notification = await prisma.notification.findUnique({
          where: { id: notificationId },
        })
        if (notification && notification.userId === userId) {
          await prisma.notification.update({
            where: { id: notificationId },
            data: { isRead: true },
          })
        }
      } catch {
        // ignore errors
      }
    })

    socket.on('disconnect', () => {
      console.log(`Socket disconnected: ${socket.id}`)
    })
  })

  return io
}

export function getIO(): SocketIOServer {
  if (!io) {
    throw new Error('Socket.io not initialized. Call initSocket first.')
  }
  return io
}

export function emitToFamily(familySpaceId: string, event: string, data: unknown): void {
  getIO().to(`room:${familySpaceId}`).emit(event, data)
}

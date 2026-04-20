import prisma from '../lib/prisma'
import { emitToFamily } from '../lib/socket'

export class NotificationService {
  /**
   * 为单个用户创建通知，并通过 Socket.io 推送
   */
  static async createNotification(
    userId: string,
    type: string,
    title: string,
    body: string,
    data?: object,
  ): Promise<void> {
    const notification = await prisma.notification.create({
      data: {
        userId,
        type: type as any,
        title,
        body,
        data: data ?? undefined,
        isRead: false,
      },
    })

    // Socket.io 推送失败不影响数据库写入
    try {
      // 查找用户所属的 FamilySpace，向对应房间推送
      const member = await prisma.familyMember.findFirst({
        where: { userId },
        orderBy: { lastActiveAt: 'desc' },
      })
      if (member) {
        emitToFamily(member.familySpaceId, 'notification:new', { notification })
      }
    } catch {
      // ignore socket errors
    }
  }

  /**
   * 为 FamilySpace 所有成员创建通知
   */
  static async createFamilyNotification(
    familySpaceId: string,
    type: string,
    title: string,
    body: string,
    data?: object,
  ): Promise<void> {
    const members = await prisma.familyMember.findMany({
      where: { familySpaceId },
      select: { userId: true },
    })

    for (const member of members) {
      await NotificationService.createNotification(member.userId, type, title, body, data)
    }
  }
}

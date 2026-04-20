import { useEffect, useRef } from 'react'
import { io, Socket } from 'socket.io-client'
import { useAuthStore } from '../store/auth'
import { useNotificationsStore } from '../store/notifications'
import { queryClient } from '../lib/queryClient'
import type { Notification } from '../store/notifications'

export function useWebSocket() {
  const accessToken = useAuthStore((s) => s.accessToken)
  const user = useAuthStore((s) => s.user)
  const addNotification = useNotificationsStore((s) => s.addNotification)
  const socketRef = useRef<Socket | null>(null)

  useEffect(() => {
    if (!accessToken || !user) {
      socketRef.current?.disconnect()
      socketRef.current = null
      return
    }

    // Disconnect existing socket before reconnecting
    socketRef.current?.disconnect()

    const socket = io(window.location.origin, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
    })

    socketRef.current = socket

    socket.on('connect', () => {
      if (user.familySpaceId) {
        socket.emit('join:familySpace', user.familySpaceId)
      }
    })

    socket.on('data:updated', (payload: { resource: string }) => {
      if (payload?.resource) {
        queryClient.invalidateQueries({ queryKey: [payload.resource] })
      }
    })

    socket.on('notification:new', (notification: Notification) => {
      addNotification(notification)
    })

    socket.on('insight:new', (insight: { id: string; title: string; body: string; createdAt: string }) => {
      addNotification({
        id: insight.id,
        type: 'insight',
        title: insight.title,
        body: insight.body,
        isRead: false,
        createdAt: insight.createdAt,
      })
    })

    socket.on('report:ready', () => {
      queryClient.invalidateQueries({ queryKey: ['reports'] })
    })

    return () => {
      socket.disconnect()
    }
  }, [accessToken, user?.familySpaceId])

  return socketRef.current
}

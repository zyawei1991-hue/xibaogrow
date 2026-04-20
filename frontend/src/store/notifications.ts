import { create } from 'zustand'

export interface Notification {
  id: string
  type: string
  title: string
  body: string
  isRead: boolean
  createdAt: string
  data?: unknown
}

interface NotificationsState {
  notifications: Notification[]
  unreadCount: number
  addNotification: (n: Notification) => void
  markRead: (id: string) => void
  setNotifications: (ns: Notification[]) => void
}

export const useNotificationsStore = create<NotificationsState>((set) => ({
  notifications: [],
  unreadCount: 0,
  addNotification: (n) =>
    set((state) => {
      const notifications = [n, ...state.notifications]
      return { notifications, unreadCount: notifications.filter((x) => !x.isRead).length }
    }),
  markRead: (id) =>
    set((state) => {
      const notifications = state.notifications.map((n) =>
        n.id === id ? { ...n, isRead: true } : n
      )
      return { notifications, unreadCount: notifications.filter((x) => !x.isRead).length }
    }),
  setNotifications: (ns) =>
    set({ notifications: ns, unreadCount: ns.filter((x) => !x.isRead).length }),
}))

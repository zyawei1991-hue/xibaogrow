import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/auth'
import { useNotificationsStore } from '../store/notifications'
import { Baby, LogOut, Bell, Home, MessageCircle, Settings } from 'lucide-react'

export default function Layout() {
  const { user, logout } = useAuthStore()
  const unreadCount = useNotificationsStore((s) => s.unreadCount)
  const navigate = useNavigate()

  function handleLogout() {
    logout()
    navigate('/login')
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top header */}
      <header className="bg-white shadow-sm px-4 py-3 flex items-center justify-between">
        <NavLink to="/" className="flex items-center gap-2 text-primary-600 font-bold text-lg">
          <Baby size={24} />
          喜宝成长
        </NavLink>
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-600">{user?.name}</span>
          {/* Notification bell */}
          <button className="relative text-gray-400 hover:text-gray-600">
            <Bell size={20} />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center leading-none">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
          <button onClick={handleLogout} className="text-gray-400 hover:text-gray-600">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 container mx-auto px-4 py-6 max-w-2xl pb-20">
        <Outlet />
      </main>

      {/* Bottom navigation (mobile-friendly) */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 flex justify-around py-2 z-10">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 px-4 py-1 text-xs ${isActive ? 'text-primary-600' : 'text-gray-400'}`
          }
        >
          <Home size={22} />
          首页
        </NavLink>
        <NavLink
          to="/ai"
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 px-4 py-1 text-xs ${isActive ? 'text-primary-600' : 'text-gray-400'}`
          }
        >
          <MessageCircle size={22} />
          AI对话
        </NavLink>
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 px-4 py-1 text-xs ${isActive ? 'text-primary-600' : 'text-gray-400'}`
          }
        >
          <Settings size={22} />
          设置
        </NavLink>
      </nav>
    </div>
  )
}

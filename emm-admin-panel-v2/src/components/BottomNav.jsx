import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  Smartphone,
  Users as UsersIcon,
  Coins,
  Network,
} from 'lucide-react'

const items = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/devices', label: 'Devices', icon: Smartphone },
  { to: '/users', label: 'Users', icon: UsersIcon },
  { to: '/tokens', label: 'Tokens', icon: Coins },
  { to: '/hierarchy', label: 'Hierarchy', icon: Network },
]

export default function BottomNav() {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-slate-200 bg-white/95 backdrop-blur-md shadow-[0_-2px_10px_rgba(0,0,0,0.06)] md:hidden">
      <div
        className="flex overflow-x-auto scrollbar-hide"
        style={{
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {items.map((item) => {
          const { to, label, icon: Icon } = item
          return (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex min-w-[72px] flex-1 flex-col items-center gap-0.5 px-2 py-2.5 text-[10px] font-medium transition-colors ${
                  isActive
                    ? 'text-indigo-600'
                    : 'text-slate-400 hover:text-slate-600'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div
                    className={`flex h-7 w-7 items-center justify-center rounded-lg transition-all ${
                      isActive
                        ? 'bg-indigo-100 text-indigo-600 scale-110'
                        : 'text-slate-400'
                    }`}
                  >
                    <Icon size={18} />
                  </div>
                  <span className="truncate">{label}</span>
                  {isActive && (
                    <div className="h-0.5 w-4 rounded-full bg-indigo-500 mt-0.5" />
                  )}
                </>
              )}
            </NavLink>
          )
        })}
      </div>
    </nav>
  )
}

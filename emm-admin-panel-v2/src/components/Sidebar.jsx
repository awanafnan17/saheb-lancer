import React from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Smartphone,
  Users,
  UserCheck,
  GitBranch,
  Coins,
  BarChart3,
  Settings,
  LogOut,
  X,
  Shield,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'

const ROUTE_PERMISSIONS = {
  '/users': ['superadmin', 'superdistributor'],
  '/agents': ['superadmin', 'superdistributor', 'distributor'],
  '/hierarchy': ['superadmin', 'superdistributor', 'distributor'],
  '/tokens': ['superadmin', 'superdistributor', 'distributor'],
  '/reports': ['superadmin', 'superdistributor', 'distributor'],
}

const mainNav = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/devices', label: 'Devices', icon: Smartphone },
  { path: '/users', label: 'Users', icon: Users },
  { path: '/agents', label: 'Agents', icon: UserCheck },
]

const managementNav = [
  { path: '/hierarchy', label: 'Hierarchy', icon: GitBranch },
  { path: '/tokens', label: 'Tokens', icon: Coins },
  { path: '/reports', label: 'Reports', icon: BarChart3 },
  { path: '/settings', label: 'Settings', icon: Settings },
]

export default function Sidebar({
  isOpen,
  onClose,
  className = '',
  style = {},
  ...props
}) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const renderNavItem = (item) => {
    const Icon = item.icon
    return (
      <NavLink
        key={item.path}
        to={item.path}
        onClick={onClose}
        className={({ isActive }) =>
          `sl-nav-item-3d ${isActive ? 'sl-nav-item-active' : ''}`
        }
      >
        <Icon size={18} className="nav-icon transition-transform duration-200" />
        <span className="font-semibold">{item.label}</span>
      </NavLink>
    )
  }

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-slate-950/80 backdrop-blur-sm transition-opacity duration-300"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed top-0 left-0 h-full z-50
          flex flex-col sl-shell-sidebar
          transition-transform duration-300 ease-in-out
          lg:translate-x-0
          ${isOpen ? 'translate-x-0' : '-translate-x-full'}
          ${className}
        `}
        style={{
          width: 'var(--sidebar-width, 280px)',
          ...style,
        }}
        {...props}
      >
        {/* Logo Area */}
        <div
          className="flex items-center justify-between px-6"
          style={{
            height: 'var(--topbar-height, 70px)',
            borderBottom: '1px solid var(--sl-border-metal)',
          }}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex flex-col justify-center">
              <div className="flex items-center gap-2 sl-brand-plate">
                <Shield size={14} className="text-[var(--sl-gold)]" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--sl-text-main)]">
                  SecureLock Command
                </span>
              </div>
              <span className="text-[9px] text-[var(--sl-text-muted)] font-semibold mt-1 uppercase tracking-wider px-1">
                Fleet Control Platform
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-6 overflow-y-auto sidebar-scroll space-y-7">
          <div>
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest px-6 mb-3">
              Main Menu
            </div>
            <div className="space-y-1">
              {mainNav
                .filter((item) => {
                  const allowed = ROUTE_PERMISSIONS[item.path]
                  return !allowed || (user?.role && allowed.includes(user.role))
                })
                .map(renderNavItem)}
            </div>
          </div>

          <div>
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest px-6 mb-3">
              Management
            </div>
            <div className="space-y-1">
              {managementNav
                .filter((item) => {
                  const allowed = ROUTE_PERMISSIONS[item.path]
                  return !allowed || (user?.role && allowed.includes(user.role))
                })
                .map(renderNavItem)}
            </div>
          </div>
        </nav>

        {/* User Info and Logout */}
        <div
          className="p-4 border-t border-[var(--sl-border-metal)]"
        >
          <div className="flex items-center gap-3 mb-4 px-2 py-2 sl-command-control">
            <div className="flex items-center justify-center rounded-lg bg-[rgba(47,128,237,0.1)] border border-[var(--sl-border-metal)] w-8.5 h-8.5 flex-shrink-0">
              <Shield size={16} className="text-[var(--sl-command-blue)]" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">
                {user?.fullName || user?.name || 'Admin'}
              </p>
              <p className="text-[10px] font-semibold text-[var(--sl-text-muted)] truncate">
                {user?.email || 'admin@emm.local'}
              </p>
            </div>
          </div>
          
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 sl-3d-button sl-3d-button-danger text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            <LogOut size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>
    </>
  )
}

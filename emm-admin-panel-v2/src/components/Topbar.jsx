import React, { useState, useEffect, useRef } from 'react'
import { Bell, LogOut, Menu, User } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import { useLocation, useNavigate } from 'react-router-dom'
import StatusBadge from './v2/StatusBadge.jsx'

const pageTitles = {
  '/dashboard': 'Dashboard',
  '/devices': 'Devices',
  '/users': 'Users',
  '/agents': 'Agents',
  '/hierarchy': 'Hierarchy',
  '/tokens': 'Tokens',
  '/reports': 'Reports',
  '/settings': 'Settings',
}

const pageSubtitles = {
  '/dashboard': 'Overview of your device fleet',
  '/devices': 'Manage enrolled devices',
  '/users': 'Manage system users',
  '/agents': 'Manage field agents',
  '/hierarchy': 'Organization structure',
  '/tokens': 'Enrollment tokens',
  '/reports': 'Analytics and reports',
  '/settings': 'System configuration',
}

export default function Topbar({
  onMenuClick,
  className = '',
  style = {},
  ...props
}) {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)

  const notificationsRef = useRef(null)
  const profileMenuRef = useRef(null)

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (notificationsRef.current && !notificationsRef.current.contains(event.target)) {
        setNotificationsOpen(false)
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setProfileMenuOpen(false)
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setNotificationsOpen(false)
        setProfileMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const title = pageTitles[location.pathname] || 'Dashboard'
  const subtitle = pageSubtitles[location.pathname] || 'Saheb SecureLock Management Portal'

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <header
      className={`fixed top-0 right-0 z-30 flex items-center justify-between px-6 sl-shell-topbar ${className}`}
      style={{
        left: 'var(--sidebar-width, 280px)',
        height: 'var(--topbar-height, 70px)',
        ...style,
      }}
      {...props}
    >
      {/* Left side */}
      <div className="flex items-center gap-4">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-xl text-slate-400 hover:bg-white/5 hover:text-white transition-colors"
          aria-label="Toggle menu"
        >
          <Menu size={20} />
        </button>
        <div>
          <h1 className="text-lg font-bold text-white leading-tight">
            {title}
          </h1>
          <p className="text-xs text-slate-400 font-semibold hidden sm:block mt-0.5">
            {subtitle}
          </p>
        </div>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-2">
        {/* Notification Bell */}
        <div className="relative" ref={notificationsRef}>
          <button
            type="button"
            onClick={() => {
              setNotificationsOpen(!notificationsOpen)
              setProfileMenuOpen(false)
            }}
            className="relative p-2.5 rounded-xl text-slate-400 hover:bg-white/5 hover:text-white transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-[var(--sl-command-blue)]"
            id="notification-bell"
            aria-label="Open notifications"
            aria-haspopup="true"
            aria-expanded={notificationsOpen}
          >
            <Bell size={18} />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-rose-500 rounded-full" />
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 mt-2 w-72 bg-[var(--sl-surface-raised)] border border-[var(--sl-border-metal)] rounded-xl shadow-[var(--sl-shadow-raised)] p-4 z-40 animate-fade-in text-left">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider mb-2 pb-2 border-b border-white/5">
                Notifications
              </h3>
              <p className="text-xs text-white/90 font-medium">No new notifications</p>
              <p className="text-[10px] text-[var(--sl-text-muted)] font-semibold mt-1">
                Local console alerts will appear here.
              </p>
            </div>
          )}
        </div>

        {/* Separator */}
        <div className="hidden sm:block w-px h-8 bg-white/5 mx-1" />

        {/* User Badge Button */}
        <div className="relative" ref={profileMenuRef}>
          <button
            type="button"
            onClick={() => {
              setProfileMenuOpen(!profileMenuOpen)
              setNotificationsOpen(false)
            }}
            className="hidden sm:flex items-center gap-3 pl-2 cursor-pointer hover:opacity-90 transition-opacity focus-visible:ring-1 focus-visible:ring-[var(--sl-gold)] rounded-xl outline-none"
            aria-label="Open user menu"
            aria-haspopup="true"
            aria-expanded={profileMenuOpen}
          >
            <div className="text-right">
              <p className="text-xs font-bold text-white leading-none mb-1.5">
                {user?.fullName || user?.name || 'Admin'}
              </p>
              <StatusBadge status={user?.role || 'superadmin'} className="text-[9px] py-0.5" />
            </div>
            <div
              className="flex items-center justify-center rounded-xl text-[var(--sl-gold)] font-bold text-xs border border-[var(--sl-border-metal)] bg-[var(--sl-surface-raised)] shadow-[var(--sl-shadow-raised)]"
              style={{
                width: '38px',
                height: '38px',
              }}
            >
              {(user?.fullName || user?.name || 'A').charAt(0).toUpperCase()}
            </div>
          </button>

          {profileMenuOpen && (
            <div className="absolute right-0 mt-2 w-64 bg-[var(--sl-surface-raised)] border border-[var(--sl-border-metal)] rounded-xl shadow-[var(--sl-shadow-raised)] p-4 z-40 animate-fade-in text-left">
              <div className="mb-3 pb-3 border-b border-white/5">
                <p className="text-xs font-bold text-white">
                  {user?.fullName || user?.name || 'Admin'}
                </p>
                <p className="text-[10px] text-[var(--sl-text-muted)] font-semibold mt-0.5 truncate">
                  {user?.email || 'admin@emm.local'}
                </p>
              </div>
              
              <div className="space-y-1">
                <div className="flex justify-between items-center text-[10px] text-[var(--sl-text-muted)] font-bold uppercase tracking-wider px-1">
                  <span>Role Privilege</span>
                  <span className="text-[var(--sl-gold)]">{user?.role || 'superadmin'}</span>
                </div>
              </div>

              <hr className="sl-inset-divider my-3" />

              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center justify-center gap-2 w-full px-4 py-2.5 sl-3d-button sl-3d-button-danger text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>

        {/* Logout */}
        <button
          onClick={handleLogout}
          className="p-2.5 rounded-xl text-slate-400 hover:bg-rose-500/10 hover:text-rose-400 transition-colors ml-1 cursor-pointer"
          title="Sign Out"
          id="topbar-logout"
          aria-label="Sign out"
        >
          <LogOut size={18} />
        </button>
      </div>

      {/* Mobile responsive override */}
      <style>{`
        @media (max-width: 1023px) {
          header[class*="fixed"] {
            left: 0 !important;
          }
        }
      `}</style>
    </header>
  )
}

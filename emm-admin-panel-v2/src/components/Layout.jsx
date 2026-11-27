import React, { useState } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar.jsx'
import Topbar from './Topbar.jsx'

export default function Layout({ className = '', style = {}, ...props }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <div
      className={`flex h-screen overflow-hidden sl-3d-shell ${className}`}
      style={style}
      {...props}
    >
      {/* Sidebar */}
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div
        className="flex-1 flex flex-col min-w-0 min-h-0 transition-all duration-300"
        style={{ marginLeft: 'var(--sidebar-width, 280px)' }}
      >
        {/* Topbar */}
        <Topbar onMenuClick={() => setSidebarOpen(true)} />

        {/* Page Content */}
        <main
          className="flex-1 overflow-y-auto p-6 sm:p-8 relative"
          style={{
            marginTop: 'var(--topbar-height, 70px)',
          }}
        >
          {/* Subtle lighting overlay */}
          <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-blue-500/[0.02] rounded-full blur-[100px] pointer-events-none" />
          <div className="relative z-10">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile responsive override */}
      <style>{`
        @media (max-width: 1023px) {
          div[style*="marginLeft: var(--sidebar-width, 280px)"] {
            margin-left: 0 !important;
          }
        }
      `}</style>
    </div>
  )
}

import React, { useEffect } from 'react'
import { X } from 'lucide-react'

export default function DetailDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  className = '',
  style = {},
  ...props
}) {
  useEffect(() => {
    if (!open) return
    const handleEsc = (e) => e.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', handleEsc)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', handleEsc)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  return (
    <div
      className={`fixed inset-0 z-45 transition-all duration-300 ${
        open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      } ${className}`}
      style={style}
      {...props}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Drawer Body */}
      <div
        className={`absolute top-0 right-0 h-full w-full max-w-lg md:max-w-xl bg-[var(--sl-surface-gunmetal)] border-l border-[var(--sl-border-metal)] shadow-2xl flex flex-col transition-transform duration-300 cubic-bezier(0.16, 1, 0.3, 1) ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[var(--sl-border-metal)] bg-[var(--sl-surface-recessed)]">
          <div>
            <h3 className="text-lg font-bold text-white leading-tight">{title}</h3>
            {subtitle && <p className="text-xs text-slate-400 mt-1">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/5 transition-colors"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 sl-scrollbar-metal">
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="px-6 py-4 border-t border-[var(--sl-border-metal)] bg-[var(--sl-surface-recessed)] flex items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

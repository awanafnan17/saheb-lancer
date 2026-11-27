import React from 'react'

export default function SectionPanel({
  title,
  subtitle,
  icon: Icon,
  actions,
  children,
  className = '',
  style = {},
  ...props
}) {
  return (
    <div
      className={`sl-3d-panel overflow-hidden ${className}`}
      style={style}
      {...props}
    >
      {/* Panel Header */}
      {(title || actions) && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 px-6 py-5 border-b border-[var(--sl-border-metal)] bg-[var(--sl-surface-recessed)]">
          <div className="flex items-center gap-3">
            {Icon && (
              <div className="p-2 rounded-lg bg-[rgba(47,128,237,0.1)] text-[var(--sl-command-blue)] border border-[var(--sl-border-metal)]">
                <Icon size={18} />
              </div>
            )}
            <div>
              <h2 className="text-base font-bold text-white leading-tight">{title}</h2>
              {subtitle && <p className="text-xs text-slate-400 mt-1">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="flex items-center gap-2 self-end sm:self-auto">{actions}</div>}
        </div>
      )}

      {/* Panel Body */}
      <div className="p-6">{children}</div>
    </div>
  )
}

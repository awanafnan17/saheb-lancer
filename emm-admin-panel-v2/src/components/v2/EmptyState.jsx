import React from 'react'
import CommandButton from './CommandButton.jsx'

export default function EmptyState({
  title = 'No records found',
  description = 'There are no active records matching your filters.',
  actionLabel,
  onAction,
  icon: Icon,
  className = '',
  style = {},
  ...props
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center p-8 sm:p-12 sl-3d-recessed ${className}`}
      style={style}
      {...props}
    >
      <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-[var(--sl-surface-raised)] text-[var(--sl-gold)] mb-4 border border-[var(--sl-border-metal)]">
        {Icon ? (
          <Icon size={24} />
        ) : (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            className="w-6 h-6"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5m6 4.125l2.25 2.25m0 0l2.25 2.25m-2.25-2.25l-2.25 2.25m2.25-2.25l2.25-2.25M3.75 7.5L4.875 3.75A2.25 2.25 0 017.1 2.25h9.8a2.25 2.25 0 012.225 1.5l1.125 3.75m-18 0h18"
            />
          </svg>
        )}
      </div>
      <h3 className="text-base font-bold text-white mb-1.5">{title}</h3>
      <p className="text-sm text-slate-400 max-w-sm mb-6 leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <CommandButton variant="secondary" size="sm" onClick={onAction}>
          {actionLabel}
        </CommandButton>
      )}
    </div>
  )
}

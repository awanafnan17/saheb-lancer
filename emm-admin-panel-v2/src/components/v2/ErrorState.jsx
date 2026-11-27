import React from 'react'
import CommandButton from './CommandButton.jsx'

export default function ErrorState({
  title = 'Failed to load data',
  message = 'An unexpected error occurred while fetching information.',
  onRetry,
  className = '',
  style = {},
  ...props
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center p-8 sm:p-12 sl-3d-card border-[var(--sl-danger)] bg-[var(--sl-surface-recessed)] ${className}`}
      style={style}
      role="alert"
      {...props}
    >
      <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-rose-950/20 text-[var(--sl-danger)] mb-4 border border-[var(--sl-danger)]">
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
            d="M12 9v3.75m0-10.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.75c0 5.592 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.57-.598-3.75h-.152c-3.196 0-6.1-1.249-8.25-3.286zm0 13.036h.008v.008H12v-.008z"
          />
        </svg>
      </div>
      <h3 className="text-base font-bold text-white mb-1.5">{title}</h3>
      <p className="text-sm text-slate-400 max-w-sm mb-6 leading-relaxed">
        {message}
      </p>
      {onRetry && (
        <CommandButton variant="secondary" size="sm" onClick={onRetry}>
          Try Again
        </CommandButton>
      )}
    </div>
  )
}

import React from 'react'

export default function LoadingState({
  message = 'Loading details...',
  className = '',
  style = {},
  ...props
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center py-10 text-center space-y-4 ${className}`}
      style={style}
      {...props}
    >
      {/* Serious control-room status indicator */}
      <div className="relative w-10 h-10">
        <div className="absolute inset-0 rounded-full border-[3px] border-[var(--sl-border-soft)]" />
        <div className="absolute inset-0 rounded-full border-[3px] border-transparent border-t-[var(--sl-command-blue)] border-r-[var(--sl-gold)] animate-spin" />
      </div>
      <p className="text-xs font-semibold tracking-wider text-[var(--sl-gold)] uppercase animate-pulse">
        {message}
      </p>
    </div>
  )
}

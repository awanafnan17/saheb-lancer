import React from 'react'

export default function GlassCard({
  children,
  className = '',
  hover = true,
  interactive = false,
  glow = false,
  onClick,
  ...props
}) {
  const baseClass = 'sl-3d-card p-6'
  const hoverClass = hover ? 'sl-3d-card-hover' : ''
  const interactiveClass = interactive ? 'cursor-pointer' : ''
  const glowClass = glow ? 'animate-glow-pulse border-[rgba(59,130,246,0.2)]' : ''

  return (
    <div
      onClick={onClick}
      className={`${baseClass} ${hoverClass} ${interactiveClass} ${glowClass} ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}

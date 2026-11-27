import React from 'react'

export default function CommandButton({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
  onClick,
  icon: Icon,
  ...props
}) {
  const variants = {
    primary: 'sl-3d-button sl-3d-button-primary',
    secondary: 'sl-3d-button',
    danger: 'sl-3d-button sl-3d-button-danger',
    success: 'sl-3d-button bg-gradient-to-b from-[var(--sl-success)] to-emerald-800 text-white border-emerald-600 hover:border-[var(--sl-gold)]',
    ghost: 'bg-transparent text-slate-400 hover:bg-white/5 hover:text-white',
    outline: 'sl-3d-button border-[var(--sl-border-metal)] hover:border-[var(--sl-gold)] text-slate-300 hover:text-white bg-transparent',
  }

  const sizes = {
    sm: 'text-xs px-3 py-1.5 rounded-lg',
    md: 'text-sm px-4 py-2 rounded-xl',
    lg: 'text-base px-6 py-3 rounded-xl',
  }

  const isDisabled = disabled || loading

  const handleOnClick = (e) => {
    if (isDisabled) {
      e.preventDefault()
      return
    }
    onClick?.(e)
  }

  return (
    <button
      type={type}
      onClick={handleOnClick}
      disabled={isDisabled}
      className={`premium-btn ${variants[variant] || variants.primary} ${sizes[size] || sizes.md} ${className}`}
      {...props}
    >
      {loading && (
        <svg
          className="animate-spin -ml-1 mr-2 h-4 w-4 text-current"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
          />
        </svg>
      )}
      {!loading && Icon && <Icon size={size === 'sm' ? 14 : 16} className="flex-shrink-0" />}
      {children}
    </button>
  )
}

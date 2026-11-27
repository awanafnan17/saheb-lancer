import Spinner from './Spinner.jsx'

const VARIANTS = {
  primary: 'bg-indigo-600 hover:bg-indigo-700 text-white focus:ring-indigo-400',
  secondary: 'bg-slate-100 hover:bg-slate-200 text-slate-800 focus:ring-slate-300',
  danger: 'bg-rose-600 hover:bg-rose-700 text-white focus:ring-rose-400',
  success: 'bg-emerald-600 hover:bg-emerald-700 text-white focus:ring-emerald-400',
  ghost: 'bg-transparent hover:bg-slate-100 text-slate-700',
  outline: 'border border-slate-300 hover:bg-slate-50 text-slate-700',
}

const SIZES = {
  sm: 'text-xs px-2.5 py-1.5',
  md: 'text-sm px-3.5 py-2',
  lg: 'text-base px-5 py-2.5',
}

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
  onClick,
  ...rest
}) {
  const isDisabled = disabled || loading
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={isDisabled}
      className={`inline-flex items-center justify-center gap-2 rounded-md font-medium transition focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-60 disabled:cursor-not-allowed ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...rest}
    >
      {loading && <Spinner size={14} />}
      {children}
    </button>
  )
}

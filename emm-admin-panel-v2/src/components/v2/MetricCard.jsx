import React from 'react'
import GlassCard from './GlassCard.jsx'

export default function MetricCard({
  label,
  value,
  icon: Icon,
  tone = 'blue',
  hint,
  trend,
  trendUp = true,
  onClick,
  className = '',
  ...props
}) {
  const glowTones = {
    blue: {
      bg: 'rgba(59, 130, 246, 0.1)',
      text: '#60a5fa',
      border: 'rgba(59, 130, 246, 0.2)',
      glow: 'shadow-[0_0_15px_rgba(59,130,246,0.25)]',
    },
    emerald: {
      bg: 'rgba(16, 185, 129, 0.1)',
      text: '#34d399',
      border: 'rgba(16, 185, 129, 0.2)',
      glow: 'shadow-[0_0_15px_rgba(16,185,129,0.25)]',
    },
    rose: {
      bg: 'rgba(244, 63, 94, 0.1)',
      text: '#fb7185',
      border: 'rgba(244, 63, 94, 0.2)',
      glow: 'shadow-[0_0_15px_rgba(244,63,94,0.25)]',
    },
    amber: {
      bg: 'rgba(245, 158, 11, 0.1)',
      text: '#fbbf24',
      border: 'rgba(245, 158, 11, 0.2)',
      glow: 'shadow-[0_0_15px_rgba(245,158,11,0.25)]',
    },
    purple: {
      bg: 'rgba(139, 92, 246, 0.1)',
      text: '#a78bfa',
      border: 'rgba(139, 92, 246, 0.2)',
      glow: 'shadow-[0_0_15px_rgba(139,92,246,0.25)]',
    },
    cyan: {
      bg: 'rgba(6, 182, 212, 0.1)',
      text: '#22d3ee',
      border: 'rgba(6, 182, 212, 0.2)',
      glow: 'shadow-[0_0_15px_rgba(6,182,212,0.25)]',
    },
  }

  // Fallback tones from V1 to V2 map
  const toneMap = {
    indigo: 'blue',
    emerald: 'emerald',
    rose: 'rose',
    amber: 'amber',
    slate: 'blue',
    sky: 'cyan',
  }

  const activeTone = glowTones[tone] || glowTones[toneMap[tone]] || glowTones.blue

  return (
    <GlassCard
      interactive={!!onClick}
      onClick={onClick}
      className={`group relative overflow-hidden flex flex-col justify-between h-full border-[var(--sl-border-metal)] bg-[var(--sl-surface-raised)] shadow-[var(--sl-shadow-raised)] ${className}`}
      {...props}
    >
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            {label}
          </span>
          <div className="flex items-baseline gap-2">
            <h3 className="text-3xl font-bold tracking-tight text-white mt-1">
              {value}
            </h3>
            {trend && (
              <span
                className={`text-xs font-bold px-1.5 py-0.5 rounded ${
                  trendUp ? 'text-emerald-400 bg-emerald-500/10' : 'text-rose-400 bg-rose-500/10'
                }`}
              >
                {trendUp ? '+' : ''}{trend}
              </span>
            )}
          </div>
        </div>
        {Icon && (
          <div
            className="flex items-center justify-center w-12 h-12 rounded-xl border transition-all duration-300 group-hover:scale-110"
            style={{
              backgroundColor: activeTone.bg,
              borderColor: activeTone.border,
              color: activeTone.text,
            }}
          >
            <Icon size={22} className="filter drop-shadow-sm" />
          </div>
        )}
      </div>

      {hint && (
        <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between text-xs text-slate-400">
          <span>{hint}</span>
        </div>
      )}

      {/* Decorative mirror sheen effect */}
      <div className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out bg-gradient-to-r from-transparent via-white/5 to-transparent pointer-events-none" />
    </GlassCard>
  )
}

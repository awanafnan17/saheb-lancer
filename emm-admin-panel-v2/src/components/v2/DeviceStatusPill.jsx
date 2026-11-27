import React from 'react'
import StatusBadge from './StatusBadge.jsx'

export default function DeviceStatusPill({
  type,
  value,
  className = '',
  style = {},
  ...props
}) {
  if (type === 'lock') {
    const isLocked = !!value
    return (
      <StatusBadge
        status={isLocked ? 'locked' : 'unlocked'}
        text={isLocked ? 'Locked' : 'Unlocked'}
        className={className}
        style={style}
        {...props}
      />
    )
  }

  if (type === 'frp') {
    const isFrpEnabled = !!value
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider border ${
          isFrpEnabled
            ? 'bg-amber-500/10 text-amber-400 border-[var(--sl-warning)]'
            : 'bg-emerald-500/10 text-emerald-400 border-[var(--sl-success)]'
        } ${className}`}
        style={style}
        {...props}
      >
        <span className={`sl-status-light ${isFrpEnabled ? 'sl-status-light-warning' : 'sl-status-light-success'} mr-0.5`} />
        FRP: {isFrpEnabled ? 'ON' : 'OFF'}
      </span>
    )
  }

  if (type === 'network') {
    const isOnline = !!value
    return (
      <StatusBadge
        status={isOnline ? 'online' : 'offline'}
        text={isOnline ? 'Online' : 'Offline'}
        pulse={isOnline}
        className={className}
        style={style}
        {...props}
      />
    )
  }

  if (type === 'sim') {
    const simChanged = !!value
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider border ${
          simChanged
            ? 'bg-rose-500/10 text-rose-400 border-[var(--sl-danger)]'
            : 'bg-slate-500/10 text-slate-400 border-[var(--sl-border-metal)]'
        } ${className}`}
        style={style}
        {...props}
      >
        <span className={`sl-status-light ${simChanged ? 'sl-status-light-danger' : 'sl-status-light-warning'} mr-0.5`} />
        SIM: {simChanged ? 'CHANGED' : 'OK'}
      </span>
    )
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold text-slate-300 bg-white/5 border border-[var(--sl-border-metal)] ${className}`}
      style={style}
      {...props}
    >
      {String(value)}
    </span>
  )
}

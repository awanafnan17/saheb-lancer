import React from 'react'

export default function StatusBadge({
  status,
  text,
  pulse = false,
  className = '',
  style = {},
  ...props
}) {
  const normalized = String(status).toLowerCase().trim()

  const configs = {
    // Device states
    locked: {
      color: 'badge-premium-rose border-[var(--sl-danger)]',
      pulseColor: 'sl-status-light-danger',
      label: 'Locked',
    },
    unlocked: {
      color: 'badge-premium-green border-[var(--sl-success)]',
      pulseColor: 'sl-status-light-success',
      label: 'Unlocked',
    },
    online: {
      color: 'badge-premium-green border-[var(--sl-success)]',
      pulseColor: 'sl-status-light-success',
      label: 'Online',
    },
    offline: {
      color: 'badge-premium-rose border-[var(--sl-danger)]',
      pulseColor: 'sl-status-light-danger',
      label: 'Offline',
    },
    
    // User statuses
    active: {
      color: 'badge-premium-green border-[var(--sl-success)]',
      pulseColor: 'sl-status-light-success',
      label: 'Active',
    },
    inactive: {
      color: 'badge-premium-rose border-[var(--sl-danger)]',
      pulseColor: 'sl-status-light-danger',
      label: 'Inactive',
    },
    suspended: {
      color: 'badge-premium-rose border-[var(--sl-danger)]',
      pulseColor: 'sl-status-light-danger',
      label: 'Suspended',
    },
    
    // Roles
    superadmin: {
      color: 'badge-premium-purple border-purple-500/30',
      pulseColor: 'sl-status-light-warning',
      label: 'Super Admin',
    },
    superdistributor: {
      color: 'badge-premium-blue border-blue-500/30',
      pulseColor: 'sl-status-light-warning',
      label: 'Super Distributor',
    },
    distributor: {
      color: 'badge-premium-amber border-[var(--sl-gold)]',
      pulseColor: 'sl-status-light-warning',
      label: 'Distributor',
    },
    agent: {
      color: 'badge-premium-blue border-blue-500/30',
      pulseColor: 'sl-status-light-warning',
      label: 'Agent',
    },
  }

  const config = configs[normalized] || {
    color: 'badge-premium-blue border-blue-500/30',
    pulseColor: 'sl-status-light-warning',
    label: text || status,
  }

  const displayText = text || config.label

  return (
    <span
      className={`badge-premium ${config.color} ${className}`}
      style={style}
      {...props}
    >
      {(pulse || normalized === 'online' || normalized === 'active' || normalized === 'locked' || normalized === 'unlocked' || normalized === 'offline') && (
        <span className={`sl-status-light ${config.pulseColor} mr-1.5`} />
      )}
      {displayText}
    </span>
  )
}

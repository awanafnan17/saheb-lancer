import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Smartphone,
  Wifi,
  Lock,
  Users,
  Activity,
  ArrowUpRight,
  Shield,
  AlertTriangle,
  Plus,
  RefreshCw,
} from 'lucide-react'
import { listDevices, lockDevice } from '../api/devices.js'
import { listUsers } from '../api/users.js'
import toast from 'react-hot-toast'

import PageHeader from '../components/v2/PageHeader.jsx'
import MetricCard from '../components/v2/MetricCard.jsx'
import SectionPanel from '../components/v2/SectionPanel.jsx'
import CommandButton from '../components/v2/CommandButton.jsx'
import DeviceStatusPill from '../components/v2/DeviceStatusPill.jsx'
import ConfirmDialog from '../components/v2/ConfirmDialog.jsx'
import GlassCard from '../components/v2/GlassCard.jsx'

const safeGetTime = (dateVal) => {
  if (!dateVal) return 0
  const time = new Date(dateVal).getTime()
  return isNaN(time) ? 0 : time
}

function timeAgo(d) {
  if (!d) return 'Never'
  const timeMs = new Date(d).getTime()
  if (isNaN(timeMs)) return 'Never'
  const s = Math.floor((Date.now() - timeMs) / 1000)
  if (s < 0) return 'Just now'
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return new Date(d).toLocaleDateString('en', { month: 'short', day: 'numeric' })
}

export default function Dashboard() {
  const navigate = useNavigate()
  const [devices, setDevices] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [lastSync, setLastSync] = useState(null)
  const [lockAllLoading, setLockAllLoading] = useState(false)
  const [showLockAllConfirm, setShowLockAllConfirm] = useState(false)

  const fetchAll = useCallback(async () => {
    setLoading(true)
    try {
      const [dRes, uRes] = await Promise.all([listDevices(), listUsers()])
      setDevices(dRes.data || [])
      setUsers(uRes.data || [])
      setLastSync(new Date())
    } catch {
      toast.error('Failed to load dashboard statistics')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    fetchAll()
  }, [fetchAll])

  /* eslint-disable-next-line react-hooks/purity */
  const now = Date.now()
  const isOnline = (d) =>
    d.lastHeartbeatAt && now - new Date(d.lastHeartbeatAt).getTime() < 600000

  const totalDevices = devices.length
  const onlineDevices = devices.filter(isOnline).length
  const lockedDevices = devices.filter((d) => d.lockStatus === 'locked').length
  const totalAgents = users.filter((u) => u.role === 'agent').length

  const recentDevices = [...devices]
    .sort((a, b) => safeGetTime(b.enrolledAt) - safeGetTime(a.enrolledAt))
    .slice(0, 5)

  const recentLockActions = [...devices]
    .filter((d) => d.lockedAt && !isNaN(new Date(d.lockedAt).getTime()))
    .sort((a, b) => safeGetTime(b.lockedAt) - safeGetTime(a.lockedAt))
    .slice(0, 5)

  const handleLockAllConfirm = async () => {
    setShowLockAllConfirm(false)
    setLockAllLoading(true)
    const unlocked = devices.filter((d) => d.lockStatus !== 'locked')
    
    if (unlocked.length === 0) {
      toast.success('No unlocked devices found.')
      setLockAllLoading(false)
      return
    }

    const promises = unlocked.map((d) =>
      lockDevice(d._id, 'Mass lock by admin')
        .then(() => ({ id: d._id, success: true }))
        .catch((err) => {
          console.error(`Failed to lock device ${d._id}:`, err)
          return {
            id: d._id,
            success: false,
            error: err?.response?.data?.message || err?.message || 'Unknown error',
          }
        })
    )

    const results = await Promise.allSettled(promises)
    
    let successCount = 0
    let failureCount = 0
    const failedDetails = []

    results.forEach((r, idx) => {
      const val = r.status === 'fulfilled' ? r.value : null
      if (val && val.success) {
        successCount++
      } else {
        failureCount++
        const deviceName = unlocked[idx]?.deviceName || unlocked[idx]?.name || unlocked[idx]?.deviceId || `ID ${unlocked[idx]?._id}`
        const errorMsg = val?.error || (r.status === 'rejected' ? r.reason?.message : 'Rejected')
        failedDetails.push(`${deviceName}: ${errorMsg}`)
      }
    })

    if (failureCount > 0) {
      toast.error(`Locked ${successCount} devices, but failed for ${failureCount} device${failureCount !== 1 ? 's' : ''}: ${failedDetails.join(', ')}`)
    } else {
      toast.success(`Successfully locked all ${successCount} device${successCount !== 1 ? 's' : ''}.`)
    }

    setLockAllLoading(false)
    fetchAll()
  }


  return (
    <div className="space-y-8 animate-fade-in">
      <PageHeader
        title="Command Overview"
        subtitle="Local console view and SecureLock command dashboard"
        actions={
          <CommandButton
            variant="secondary"
            size="md"
            onClick={fetchAll}
            loading={loading}
            icon={RefreshCw}
          >
            Refresh
          </CommandButton>
        }
      />

      {/* Executive Command Hero Panel */}
      <div className="sl-recovery-dashboard-hero p-6 flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-6">
        <div className="space-y-1">
          <h2 className="text-xl font-black text-white uppercase tracking-wider flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--sl-command-blue)] animate-pulse" />
            Fleet Command Center
          </h2>
          <p className="text-xs text-[var(--sl-text-muted)] font-medium">
            Secure device finance operations and locker command overview
          </p>
        </div>

        {/* Diagnostic readouts */}
        <div className="flex flex-wrap gap-3 font-mono text-[10px] text-slate-400">
          <div className="px-3.5 py-2.5 bg-black/40 border border-white/5 rounded-xl shadow-[inset_0_1px_5px_rgba(0,0,0,0.5)]">
            <span className="text-slate-500 uppercase font-bold tracking-wider block mb-0.5 text-[8px]">Fleet Records Loaded</span>
            <span className="text-white font-extrabold text-xs">{loading ? '...' : totalDevices} Terminals</span>
          </div>
          <div className="px-3.5 py-2.5 bg-black/40 border border-white/5 rounded-xl shadow-[inset_0_1px_5px_rgba(0,0,0,0.5)]">
            <span className="text-slate-500 uppercase font-bold tracking-wider block mb-0.5 text-[8px]">Operators Loaded</span>
            <span className="text-white font-extrabold text-xs">{loading ? '...' : users.length} Accounts</span>
          </div>
          <div className="px-3.5 py-2.5 bg-black/40 border border-white/5 rounded-xl shadow-[inset_0_1px_5px_rgba(0,0,0,0.5)]">
            <span className="text-slate-500 uppercase font-bold tracking-wider block mb-0.5 text-[8px]">Locked Terminals</span>
            <span className="text-rose-400 font-extrabold text-xs">{loading ? '...' : lockedDevices} Locked</span>
          </div>
          <div className="px-3.5 py-2.5 bg-black/40 border border-white/5 rounded-xl shadow-[inset_0_1px_5px_rgba(0,0,0,0.5)]">
            <span className="text-slate-500 uppercase font-bold tracking-wider block mb-0.5 text-[8px]">Last Dashboard Refresh</span>
            <span className="text-[var(--sl-gold)] font-extrabold text-xs">
              {lastSync ? lastSync.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : '--:--'}
            </span>
          </div>
        </div>
      </div>

      {/* KPI Command Deck */}
      <div className="sl-recovery-kpi-grid">
        {/* Total Devices Card */}
        <div className="sl-recovery-kpi-card">
          <div className="sl-recovery-kpi-header">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shadow-[0_0_6px_#3b82f6]" />
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">DEVICES REGISTERED</span>
            </div>
            <Smartphone size={14} className="text-blue-400" />
          </div>
          <div className="space-y-1">
            <div className="text-3xl font-black text-white tracking-tight font-mono">
              {loading ? '...' : totalDevices}
            </div>
            <p className="text-[10px] text-[var(--sl-text-muted)] font-semibold uppercase tracking-wider">
              Enrolled Terminals: {totalDevices}
            </p>
          </div>
        </div>

        {/* Online Devices Card */}
        <div className="sl-recovery-kpi-card">
          <div className="sl-recovery-kpi-header">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]" />
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">ONLINE DEVICES</span>
            </div>
            <Wifi size={14} className="text-emerald-400" />
          </div>
          <div className="space-y-1">
            <div className="text-3xl font-black text-white tracking-tight font-mono">
              {loading ? '...' : onlineDevices}
            </div>
            <p className="text-[10px] text-[var(--sl-text-muted)] font-semibold uppercase tracking-wider">
              Offline Devices: {totalDevices - onlineDevices}
            </p>
          </div>
        </div>

        {/* Locked Devices Card */}
        <div className="sl-recovery-kpi-card">
          <div className="sl-recovery-kpi-header">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-[0_0_6px_#f43f5e]" />
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">LOCKER POLICY</span>
            </div>
            <Lock size={14} className="text-rose-400" />
          </div>
          <div className="space-y-1">
            <div className="text-3xl font-black text-white tracking-tight font-mono">
              {loading ? '...' : lockedDevices}
            </div>
            <p className="text-[10px] text-[var(--sl-text-muted)] font-semibold uppercase tracking-wider">
              Unlocked Devices: {totalDevices - lockedDevices}
            </p>
          </div>
        </div>

        {/* Total Agents Card */}
        <div className="sl-recovery-kpi-card">
          <div className="sl-recovery-kpi-header">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-purple-500 shadow-[0_0_6px_#8b5cf6]" />
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">DELEGATION READY</span>
            </div>
            <Users size={14} className="text-purple-400" />
          </div>
          <div className="space-y-1">
            <div className="text-3xl font-black text-white tracking-tight font-mono">
              {loading ? '...' : totalAgents}
            </div>
            <p className="text-[10px] text-[var(--sl-text-muted)] font-semibold uppercase tracking-wider">
              Assigned Agents: {totalAgents}
            </p>
          </div>
        </div>
      </div>

      {/* Emergency Operations & Restricted Controls Panel */}
      <div className="sl-recovery-command-zone p-6 flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-6">
        <div className="flex items-start gap-4">
          <div className="flex items-center justify-center rounded-xl bg-red-500/10 text-rose-500 border border-red-500/20 w-12 h-12 flex-shrink-0 shadow-[0_0_15px_rgba(239,68,68,0.15)] mt-0.5">
            <AlertTriangle size={22} className="animate-pulse" />
          </div>
          <div className="space-y-1 max-w-xl">
            <h3 className="text-sm font-black text-rose-500 uppercase tracking-widest">
              RESTRICTED AREA: MASS FLEET ENFORCEMENT
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed font-medium">
              MASS ENFORCEMENT LOCKOUT - Trigger mass restriction protocol. This command will transmit lock commands to all active unlocked terminals registered in the database, locking them out of system resources.
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end">
          <CommandButton
            variant="danger"
            size="md"
            onClick={() => setShowLockAllConfirm(true)}
            className="sl-3d-button-danger py-4 px-8 font-black uppercase tracking-widest text-xs"
          >
            Emergency Lock All
          </CommandButton>
        </div>
      </div>

      {/* Operations Shortcuts Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <GlassCard
          interactive
          role="button"
          tabIndex={0}
          onClick={() => navigate('/devices')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              navigate('/devices')
            }
          }}
          className="sl-3d-card sl-3d-card-hover flex items-center gap-5 p-6 border-blue-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sl-command-blue)]/50"
        >
          <div className="flex items-center justify-center rounded-xl bg-blue-500/10 text-[var(--sl-command-blue)] border border-blue-500/20 w-12 h-12 flex-shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <Smartphone size={20} />
          </div>
          <div>
            <h4 className="text-sm font-black text-white uppercase tracking-wider">Terminal Command Center</h4>
            <p className="text-xs text-[var(--sl-text-muted)] mt-1 font-semibold">View status list, location metrics, and locker controls</p>
          </div>
        </GlassCard>

        <GlassCard
          interactive
          role="button"
          tabIndex={0}
          onClick={() => navigate('/agents')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              navigate('/agents')
            }
          }}
          className="sl-3d-card sl-3d-card-hover flex items-center gap-5 p-6 border-purple-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sl-command-blue)]/50"
        >
          <div className="flex items-center justify-center rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20 w-12 h-12 flex-shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <Users size={20} />
          </div>
          <div>
            <h4 className="text-sm font-black text-white uppercase tracking-wider">Manage Field Agents</h4>
            <p className="text-xs text-[var(--sl-text-muted)] mt-1 font-semibold">Oversee field operations, hierarchies, and transactions</p>
          </div>
        </GlassCard>
      </div>

      {/* Main Lists Grid (Activity Terminals) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Devices Terminal */}
        <div className="sl-recovery-terminal-panel space-y-6">
          <div className="flex items-center justify-between border-b border-white/5 pb-4">
            <div className="flex items-center gap-3">
              <Smartphone size={16} className="text-blue-400" />
              <h3 className="text-xs font-black text-white uppercase tracking-wider">Recent Enrollments</h3>
            </div>
            <CommandButton
              variant="ghost"
              size="sm"
              onClick={() => navigate('/devices')}
              icon={ArrowUpRight}
              className="text-[10px] uppercase font-bold tracking-wider"
            >
              See All
            </CommandButton>
          </div>

          <div className="overflow-x-auto -mx-6 -mb-6 sl-scrollbar-metal max-h-72">
            <table className="sl-table-3d">
              <thead>
                <tr>
                  <th>Device Name</th>
                  <th>Network State</th>
                  <th>Lock Policy</th>
                  <th>Agent Assigned</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx} className="sl-table-row-3d animate-pulse">
                      <td colSpan={4} className="p-4">
                        <div className="h-4 bg-white/5 rounded w-full" />
                      </td>
                    </tr>
                  ))
                ) : recentDevices.length === 0 ? (
                  <tr className="sl-table-row-3d">
                    <td colSpan={4} className="p-8 text-center text-xs text-[var(--sl-text-muted)] font-semibold uppercase tracking-wider">
                      No terminals registered.
                    </td>
                  </tr>
                ) : (
                  recentDevices.map((d) => {
                    const online = isOnline(d)
                    return (
                      <tr key={d._id} className="sl-table-row-3d">
                        <td className="font-semibold text-white text-xs">
                          {d.deviceName || d.deviceModel || 'Unknown Terminal'}
                        </td>
                        <td>
                          <div className="flex items-center gap-2">
                            <span className={`sl-status-light ${online ? 'sl-status-light-success' : 'sl-status-light-warning'}`} />
                            <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wider">
                              {online ? 'Online' : 'Offline'}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div className="flex items-center gap-2">
                            <span className={`sl-status-light ${d.lockStatus === 'locked' ? 'sl-status-light-danger' : 'sl-status-light-success'}`} />
                            <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wider">
                              {d.lockStatus === 'locked' ? 'Locked' : 'Unlocked'}
                            </span>
                          </div>
                        </td>
                        <td className="text-[10px] text-[var(--sl-text-muted)] font-bold uppercase tracking-wider">
                          {d.assignedAgent?.fullName || 'Unassigned'}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Locks Terminal */}
        <div className="sl-recovery-terminal-panel space-y-6">
          <div className="flex items-center justify-between border-b border-white/5 pb-4">
            <div className="flex items-center gap-3">
              <Lock size={16} className="text-rose-400" />
              <h3 className="text-xs font-black text-white uppercase tracking-wider">Enforcement Log</h3>
            </div>
            <CommandButton
              variant="ghost"
              size="sm"
              onClick={() => navigate('/reports')}
              icon={ArrowUpRight}
              className="text-[10px] uppercase font-bold tracking-wider"
            >
              See Logs
            </CommandButton>
          </div>

          <div className="overflow-x-auto -mx-6 -mb-6 sl-scrollbar-metal max-h-72">
            <table className="sl-table-3d">
              <thead>
                <tr>
                  <th>Restricted Device</th>
                  <th>Locker Action</th>
                  <th>Agent Executed</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx} className="sl-table-row-3d animate-pulse">
                      <td colSpan={4} className="p-4">
                        <div className="h-4 bg-white/5 rounded w-full" />
                      </td>
                    </tr>
                  ))
                ) : recentLockActions.length === 0 ? (
                  <tr className="sl-table-row-3d">
                    <td colSpan={4} className="p-8 text-center text-xs text-[var(--sl-text-muted)] font-semibold uppercase tracking-wider">
                      No recent lock enforcement events available.
                    </td>
                  </tr>
                ) : (
                  recentLockActions.map((d) => (
                    <tr key={d._id} className="sl-table-row-3d">
                      <td className="font-semibold text-white text-xs">
                        {d.deviceName || d.deviceModel || 'Unknown Terminal'}
                      </td>
                      <td>
                        <span className="badge-premium badge-premium-rose text-[9px] font-black tracking-widest uppercase">
                          Locker Enabled
                        </span>
                      </td>
                      <td className="text-[10px] text-[var(--sl-text-muted)] font-bold uppercase tracking-wider">
                        {d.assignedAgent?.fullName || 'Admin'}
                      </td>
                      <td className="text-[10px] text-[var(--sl-text-muted)] font-bold uppercase tracking-wider">
                        {timeAgo(d.lockedAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Local Console Summary Strip */}
      <div className="sl-recovery-local-strip p-4 px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 font-mono text-[9px] text-[var(--sl-text-muted)] font-semibold shadow-[inset_0_2px_8px_rgba(0,0,0,0.5)]">
        <div className="flex items-center gap-3">
          <Activity size={12} className="text-emerald-400 animate-pulse" />
          <span className="uppercase tracking-widest">
            Local console view | Fleet records loaded: {totalDevices} | Operators loaded: {users.length}
          </span>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="sl-status-light sl-status-light-success" />
            <span className="text-white uppercase tracking-wider">Local view ready</span>
          </div>
          {lastSync && (
            <span className="uppercase tracking-wider">
              Last dashboard refresh: {lastSync.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
            </span>
          )}
        </div>
      </div>

      {/* Confirm Emergency Lock All Modal */}
      <ConfirmDialog
        open={showLockAllConfirm}
        onClose={() => setShowLockAllConfirm(false)}
        onConfirm={handleLockAllConfirm}
        title="Emergency Lock ALL Terminals"
        message="This command will trigger a lock payload to all unlocked terminals currently registered. Locked terminals will restrict access. Are you sure you want to proceed?"
        confirmText="Lock All"
        cancelText="Cancel"
        danger
        requireTextInput="LOCK ALL"
        loading={lockAllLoading}
      />
    </div>
  )
}

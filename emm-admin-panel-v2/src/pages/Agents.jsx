import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  UserCheck,
  Activity,
  Smartphone,
  Lock,
  Unlock,
  Search,
  Plus,
  X,
  Edit2,
  Trash2,
  ToggleLeft,
  ToggleRight,
  Eye,
  EyeOff,
} from 'lucide-react'
import {
  listUsers,
  createUser,
  updateUser,
  deleteUser,
  toggleUserStatus,
} from '../api/users.js'
import {
  listDevices,
  lockDevice as lockDeviceApi,
  unlockDevice as unlockDeviceApi,
} from '../api/devices.js'
import toast from 'react-hot-toast'

import PageHeader from '../components/v2/PageHeader.jsx'
import MetricCard from '../components/v2/MetricCard.jsx'
import CommandButton from '../components/v2/CommandButton.jsx'
import ConfirmDialog from '../components/v2/ConfirmDialog.jsx'
import DetailDrawer from '../components/v2/DetailDrawer.jsx'
import StatusBadge from '../components/v2/StatusBadge.jsx'
import GlassCard from '../components/v2/GlassCard.jsx'

function Avatar({ name, size = 48 }) {
  const initials = (name || '?')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .substring(0, 2)
    .toUpperCase()
  return (
    <div
      className="flex items-center justify-center rounded-2xl text-white font-bold flex-shrink-0 bg-gradient-to-br from-emerald-500/20 to-emerald-800/25 border border-emerald-500/30"
      style={{ width: size, height: size, fontSize: size * 0.32 }}
    >
      {initials}
    </div>
  )
}

function isOnline(device) {
  if (!device.lastHeartbeatAt) return false
  const time = new Date(device.lastHeartbeatAt).getTime()
  if (isNaN(time)) return false
  const diff = Date.now() - time
  return diff < 5 * 60 * 1000
}

export default function Agents() {
  const [agents, setAgents] = useState([])
  const [allDevices, setAllDevices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  
  // Modal states
  const [showForm, setShowForm] = useState(false)
  const [editAgent, setEditAgent] = useState(null)
  const [deviceListAgent, setDeviceListAgent] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  
  // Double-submit & action controls
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [togglingId, setTogglingId] = useState(null)
  const [actionLoading, setActionLoading] = useState(null)
  
  // Form states
  const [form, setForm] = useState({ fullName: '', email: '', password: '', phone: '' })
  const [showPw, setShowPw] = useState(false)
  const [formLoading, setFormLoading] = useState(false)

  const isFetchingRef = useRef(false)

  const fetchAll = useCallback(async () => {
    if (isFetchingRef.current) return
    isFetchingRef.current = true
    setError('')
    setLoading(true)
    try {
      const [uRes, dRes] = await Promise.all([listUsers({ role: 'agent' }), listDevices()])
      setAgents(uRes.data || [])
      setAllDevices(dRes.data || [])
    } catch {
      setError('Failed to load field agent operator lists')
      toast.error('Failed to load agents list', { id: 'agents-fetch-error' })
    } finally {
      setLoading(false)
      isFetchingRef.current = false
    }
  }, [])

  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    fetchAll()
  }, [fetchAll])

  // Setup form fields on edit mode toggle
  useEffect(() => {
    if (editAgent) {
      /* eslint-disable-next-line react-hooks/set-state-in-effect */
      setForm({
        fullName: editAgent.fullName || '',
        email: editAgent.email || '',
        password: '',
        phone: editAgent.phone || '',
      })
    } else {
      setForm({ fullName: '', email: '', password: '', phone: '' })
    }
  }, [editAgent, showForm])

  const getAgentDevices = (agentId) =>
    allDevices.filter((d) => {
      const aid = d.assignedAgent?._id || d.assignedAgent
      return aid === agentId
    })

  const handleToggle = async (agent, event) => {
    event?.stopPropagation()
    if (togglingId === agent._id) return
    setTogglingId(agent._id)
    const prev = [...agents]
    setAgents((a) =>
      a.map((x) => (x._id === agent._id ? { ...x, isActive: !x.isActive } : x))
    )
    try {
      await toggleUserStatus(agent._id)
      toast.success(`${agent.fullName} status updated successfully`, { id: 'agent-status-success' })
      fetchAll()
    } catch {
      setAgents(prev)
      toast.error('Toggle status failed', { id: 'agent-status-error' })
    } finally {
      setTogglingId(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget || deleteLoading) return
    setDeleteLoading(true)
    try {
      await deleteUser(deleteTarget._id)
      toast.success(`${deleteTarget.fullName} deleted successfully`, { id: 'agent-delete-success' })
      setDeleteTarget(null)
      fetchAll()
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Delete agent failed', { id: 'agent-delete-error' })
    } finally {
      setDeleteLoading(false)
    }
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (formLoading) return
    if (!form.fullName.trim() || !form.email.trim()) {
      toast.error('Name and email are required', { id: 'agent-validation-error' })
      return
    }
    if (!editAgent && !form.password) {
      toast.error('Password is required for new agent', { id: 'agent-validation-error' })
      return
    }
    setFormLoading(true)
    try {
      const payload = {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        role: 'agent',
        phone: form.phone.trim() || '+910000000000',
      }
      if (form.password) payload.password = form.password
      
      if (editAgent) {
        await updateUser(editAgent._id, payload)
        toast.success('Agent updated successfully', { id: 'agent-save-success' })
      } else {
        await createUser(payload)
        toast.success('Agent created successfully', { id: 'agent-save-success' })
      }
      setShowForm(false)
      setEditAgent(null)
      fetchAll()
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save agent', { id: 'agent-save-error' })
    } finally {
      setFormLoading(false)
    }
  }

  const handleLockUnlock = async (dev) => {
    if (actionLoading) return
    const isLocked = dev.lockStatus === 'locked'
    setActionLoading(dev._id)
    try {
      if (isLocked) {
        await unlockDeviceApi(dev._id)
        toast.success('Device unlocked successfully', { id: 'device-action-success' })
      } else {
        await lockDeviceApi(dev._id, 'Manual lock from agent control')
        toast.success('Device locked successfully', { id: 'device-action-success' })
      }
      // Re-fetch device info silently
      const dRes = await listDevices()
      setAllDevices(dRes.data || [])
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Action command failed', { id: 'device-action-error' })
    } finally {
      setActionLoading(null)
    }
  }

  const filtered = agents.filter((a) => {
    const q = search.toLowerCase()
    const ms =
      !q ||
      (a.fullName || '').toLowerCase().includes(q) ||
      (a.email || '').toLowerCase().includes(q)
    const mst = statusFilter === 'all' || (statusFilter === 'active' ? a.isActive : !a.isActive)
    return ms && mst
  })

  const totalAgents = agents.length
  const activeAgents = agents.filter((a) => a.isActive).length
  const totalManaged = agents.reduce((s, a) => s + getAgentDevices(a._id).length, 0)
  const lockedManaged = agents.reduce(
    (s, a) => s + getAgentDevices(a._id).filter((d) => d.lockStatus === 'locked').length,
    0
  )

  const agentDevicesList = deviceListAgent ? getAgentDevices(deviceListAgent._id) : []

  return (
    <div className="space-y-8 animate-fade-in">
      <PageHeader
        title="Field Agent Operations Console"
        subtitle="Monitor field operators, assigned devices, and agent account readiness."
        breadcrumbs={['SecureLock', 'Agents']}
        actions={
          <CommandButton
            variant="primary"
            size="md"
            onClick={() => {
              setEditAgent(null)
              setShowForm(true)
            }}
            icon={Plus}
          >
            Add New Agent
          </CommandButton>
        }
      />

      {/* Executive Agent Control Hero Panel */}
      <div className="sl-agent-ops-hero p-6 flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-6">
        <div className="space-y-1">
          <h2 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--sl-command-blue)] animate-pulse" />
            Field Ops Diagnostics
          </h2>
          <p className="text-xs text-[var(--sl-text-muted)] font-medium">
            Overview of client device locker distributions across field agent operator accounts
          </p>
        </div>

        {/* Real data diagnostic readouts */}
        <div className="flex flex-wrap gap-3 font-mono text-[10px] text-slate-400">
          <div className="px-3.5 py-2.5 bg-black/40 border border-white/5 rounded-xl shadow-[inset_0_1px_5px_rgba(0,0,0,0.5)]">
            <span className="text-slate-500 uppercase font-bold tracking-wider block mb-0.5 text-[8px]">Active Status</span>
            <span className="text-emerald-400 font-extrabold text-xs">{loading ? '...' : activeAgents} Active</span>
          </div>
          <div className="px-3.5 py-2.5 bg-black/40 border border-white/5 rounded-xl shadow-[inset_0_1px_5px_rgba(0,0,0,0.5)]">
            <span className="text-slate-500 uppercase font-bold tracking-wider block mb-0.5 text-[8px]">Assigned Enforcements</span>
            <span className="text-rose-400 font-extrabold text-xs">{loading ? '...' : lockedManaged} Locked</span>
          </div>
          <div className="px-3.5 py-2.5 bg-black/40 border border-white/5 rounded-xl shadow-[inset_0_1px_5px_rgba(0,0,0,0.5)]">
            <span className="text-slate-500 uppercase font-bold tracking-wider block mb-0.5 text-[8px]">Diagnostics Source</span>
            <span className="text-[var(--sl-gold)] font-extrabold text-xs font-mono">LOCAL VIEW</span>
          </div>
        </div>
      </div>

      {/* Agent KPI Deck */}
      <div className="sl-directory-kpi-grid">
        <MetricCard label="Total Agents" value={totalAgents} icon={UserCheck} tone="blue" className="sl-directory-kpi-card" />
        <MetricCard label="Active Agents" value={activeAgents} icon={Activity} tone="emerald" className="sl-directory-kpi-card" />
        <MetricCard label="Assigned Devices" value={totalManaged} icon={Smartphone} tone="purple" className="sl-directory-kpi-card" />
        <MetricCard label="Locked Devices" value={lockedManaged} icon={Lock} tone="rose" className="sl-directory-kpi-card" />
      </div>

      {/* Agents Console Directory Panel */}
      <div className="sl-directory-panel p-6 space-y-6">
        {/* Toolbar filters */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
          <div className="relative flex-grow max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Search agents by name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="premium-input pl-10"
              aria-label="Search agents"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="premium-input max-w-[150px] cursor-pointer"
            aria-label="Filter by status"
          >
            <option value="all">All States</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>

        {/* Directory cards grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {Array.from({ length: 3 }).map((_, idx) => (
              <GlassCard key={idx} className="h-56 border border-white/5 bg-slate-950/20">
                <div className="shimmer h-12 w-3/4 mb-4" />
                <div className="shimmer h-8 w-1/2 mb-4" />
                <div className="shimmer h-10 w-full" />
              </GlassCard>
            ))}
          </div>
        ) : error ? (
          <div className="p-16 text-center">
            <p className="text-sm text-rose-400 font-bold">{error}</p>
            <CommandButton variant="secondary" size="sm" onClick={fetchAll} className="mt-4">
              Retry Sync
            </CommandButton>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 px-6">
            <div className="w-14 h-14 rounded-2xl bg-white/5 text-slate-400 border border-white/5 flex items-center justify-center mx-auto mb-4">
              <UserCheck size={24} />
            </div>
            <h3 className="text-base font-bold text-white mb-1.5">No Agents Found</h3>
            <p className="text-sm text-slate-400 max-w-sm mx-auto">
              No field agent accounts match your search.
            </p>
          </div>
        ) : (
          <div className="sl-agent-card-grid">
            {filtered.map((agent) => {
              const devs = getAgentDevices(agent._id)
              const lockedCount = devs.filter((d) => d.lockStatus === 'locked').length
              const isToggling = togglingId === agent._id
              return (
                <div
                  key={agent._id}
                  className="sl-agent-command-card flex flex-col justify-between"
                >
                  <div className="space-y-4">
                    {/* Card Header info */}
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <Avatar name={agent.fullName} />
                        <div>
                          <h4 className="text-sm font-bold text-white leading-tight">
                            {agent.fullName}
                          </h4>
                          <p className="text-[11px] text-slate-400 mt-1 font-semibold font-mono">
                            {agent.email}
                          </p>
                        </div>
                      </div>
                      <StatusBadge
                        status={agent.isActive ? 'active' : 'inactive'}
                        className="text-[9px] py-0.5"
                      />
                    </div>

                    {/* Device counts summary */}
                    <div className="grid grid-cols-2 gap-3 p-3 bg-black/40 border border-white/5 rounded-xl text-center">
                      <div>
                        <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">
                          Assigned Devices
                        </span>
                        <span className="text-base font-extrabold text-blue-400 block mt-1 font-mono">
                          {devs.length}
                        </span>
                      </div>
                      <div>
                        <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">
                          Enforcements
                        </span>
                        <span className="text-base font-extrabold text-rose-400 block mt-1 font-mono">
                          {lockedCount}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="flex items-center gap-2 mt-6 pt-4 border-t border-white/5">
                    <CommandButton
                      variant="outline"
                      size="sm"
                      className="flex-grow text-[11px] h-9"
                      onClick={() => setDeviceListAgent(agent)}
                      icon={Smartphone}
                    >
                      View Devices
                    </CommandButton>
                    <button
                      type="button"
                      onClick={() => {
                        setEditAgent(agent)
                        setShowForm(true)
                      }}
                      className="p-2 rounded-xl text-slate-400 hover:text-blue-400 hover:bg-white/5 transition-colors border border-white/5"
                      title="Edit agent"
                    >
                      <Edit2 size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleToggle(agent, e)}
                      disabled={isToggling}
                      className="p-2 rounded-xl text-slate-400 hover:text-amber-400 hover:bg-white/5 transition-colors border border-white/5 disabled:opacity-50"
                      title="Toggle state"
                    >
                      {isToggling ? (
                        <div className="w-4 h-4 border-2 border-slate-500 border-t-amber-400 rounded-full animate-spin" />
                      ) : agent.isActive ? (
                        <ToggleRight size={16} className="text-emerald-400" />
                      ) : (
                        <ToggleLeft size={16} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(agent)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-white/5 transition-colors border border-white/5"
                      title="Delete agent"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Slide drawer for agent devices list */}
      <DetailDrawer
        open={!!deviceListAgent}
        onClose={() => setDeviceListAgent(null)}
        title={deviceListAgent ? `${deviceListAgent.fullName}'s Devices` : ''}
        subtitle={deviceListAgent ? `${agentDevicesList.length} total devices assigned` : ''}
      >
        {deviceListAgent && (
          <div className="space-y-4">
            {agentDevicesList.length === 0 ? (
              <div className="text-center py-12">
                <Smartphone size={32} className="text-slate-500 mx-auto mb-2" />
                <p className="text-sm text-slate-400">No active devices assigned to agent.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {agentDevicesList.map((dev) => {
                  const locked = dev.lockStatus === 'locked'
                  const online = isOnline(dev)
                  const isProcessing = actionLoading === dev._id
                  return (
                    <GlassCard
                      key={dev._id}
                      className="p-4 border border-white/5 bg-slate-950/20 flex items-center justify-between"
                    >
                      <div>
                        <h4 className="text-sm font-bold text-white">
                          {dev.deviceName || dev.deviceModel || 'Unknown Device'}
                        </h4>
                        <span className="text-[10px] font-semibold text-slate-400 font-mono block mt-1">
                          IMEI: {dev.imei || 'N/A'}
                        </span>
                        <div className="flex items-center gap-2 mt-2">
                          <span className={`w-1.5 h-1.5 rounded-full ${online ? 'bg-emerald-500' : 'bg-slate-500'}`} />
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                            {online ? 'Online' : 'Offline'}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2.5">
                        <StatusBadge
                          status={locked ? 'locked' : 'unlocked'}
                          className="text-[9px] py-0.5"
                        />
                        <CommandButton
                          variant={locked ? 'success' : 'danger'}
                          size="sm"
                          disabled={isProcessing || !!actionLoading}
                          loading={isProcessing}
                          onClick={() => handleLockUnlock(dev)}
                        >
                          {locked ? 'Unlock' : 'Lock'}
                        </CommandButton>
                      </div>
                    </GlassCard>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </DetailDrawer>

      {/* Agent creation form modal */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in"
          onClick={() => {
            if (formLoading) return
            setShowForm(false)
            setEditAgent(null)
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl glass-panel-elevated bg-slate-900 border border-white/10 shadow-2xl p-6 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-white">
                {editAgent ? 'Edit Agent Profile' : 'Enroll Field Agent'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false)
                  setEditAgent(null)
                }}
                disabled={formLoading}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-1">
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Adeel Khan"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="premium-input"
                  disabled={formLoading}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. adeel@emm.local"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="premium-input"
                  disabled={formLoading}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  {editAgent ? 'New Password (optional)' : 'Password *'}
                </label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    placeholder={editAgent ? 'Leave blank to preserve' : 'At least 8 characters'}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="premium-input pr-10"
                    disabled={formLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    disabled={formLoading}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors disabled:opacity-50"
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Phone Number
                </label>
                <input
                  type="text"
                  placeholder="e.g. +919876543210"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="premium-input"
                  disabled={formLoading}
                />
              </div>

              <div className="flex gap-3 mt-6">
                <CommandButton
                  variant="ghost"
                  size="md"
                  onClick={() => {
                    setShowForm(false)
                    setEditAgent(null)
                  }}
                  className="flex-1"
                  disabled={formLoading}
                >
                  Cancel
                </CommandButton>
                <CommandButton
                  type="submit"
                  variant="primary"
                  size="md"
                  className="flex-1"
                  loading={formLoading}
                >
                  Save
                </CommandButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Agent"
        message={`Are you sure you want to delete ${deleteTarget?.fullName}? Device association mappings will clear.`}
        confirmText="Delete Agent"
        cancelText="Cancel"
        danger
        loading={deleteLoading}
      />
    </div>
  )
}

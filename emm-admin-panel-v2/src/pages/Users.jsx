/* eslint-disable react-hooks/set-state-in-effect */
import React, { useState, useEffect, useCallback } from 'react'
import {
  Users as UsersIcon,
  UserCheck,
  UserX,
  Shield,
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
import { listDevices } from '../api/devices.js'
import toast from 'react-hot-toast'

import PageHeader from '../components/v2/PageHeader.jsx'
import MetricCard from '../components/v2/MetricCard.jsx'
import CommandButton from '../components/v2/CommandButton.jsx'
import ConfirmDialog from '../components/v2/ConfirmDialog.jsx'
import DetailDrawer from '../components/v2/DetailDrawer.jsx'
import StatusBadge from '../components/v2/StatusBadge.jsx'
import GlassCard from '../components/v2/GlassCard.jsx'

const ROLES = ['superadmin', 'superdistributor', 'distributor', 'agent']
const ROLE_LABELS = {
  superadmin: 'Super Admin',
  superdistributor: 'Super Distributor',
  distributor: 'Distributor',
  agent: 'Agent',
}

function timeAgo(d) {
  if (!d) return 'N/A'
  const time = new Date(d).getTime()
  if (isNaN(time)) return 'N/A'
  const s = Math.floor((Date.now() - time) / 1000)
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return new Date(d).toLocaleDateString()
}

function Avatar({ name, role, size = 38 }) {
  const initials = (name || '?')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .substring(0, 2)
    .toUpperCase()

  const colors = {
    superadmin: 'from-purple-500/20 to-indigo-600/25 border-purple-500/30 text-purple-300',
    superdistributor: 'from-blue-500/20 to-blue-800/25 border-blue-500/30 text-blue-300',
    distributor: 'from-amber-500/20 to-orange-600/25 border-[var(--sl-gold)]/30 text-[var(--sl-gold)]',
    agent: 'from-emerald-500/20 to-emerald-800/25 border-emerald-500/30 text-emerald-300',
  }

  const activeGrad = colors[role] || colors.agent

  return (
    <div
      className={`flex items-center justify-center rounded-xl font-bold flex-shrink-0 bg-gradient-to-br border ${activeGrad}`}
      style={{ width: size, height: size, fontSize: size * 0.35 }}
    >
      {initials}
    </div>
  )
}

export default function UsersPage() {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  
  // Modal controllers
  const [showForm, setShowForm] = useState(false)
  const [editUser, setEditUser] = useState(null)
  const [selectedUser, setSelectedUser] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  
  // Action state protectors
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [togglingId, setTogglingId] = useState(null)
  const [deviceCounts, setDeviceCounts] = useState({})
  
  // Form controllers
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'agent',
    phone: '',
  })
  const [showPw, setShowPw] = useState(false)
  const [formLoading, setFormLoading] = useState(false)
  const [formError, setFormError] = useState('')

  const fetchAll = useCallback(async () => {
    setError('')
    setLoading(true)
    try {
      const [uRes, dRes] = await Promise.all([listUsers(), listDevices()])
      setUsers(uRes.data || [])
      const counts = {}
      ;(dRes.data || []).forEach((d) => {
        const aid = d.assignedAgent?._id || d.assignedAgent
        if (aid) counts[aid] = (counts[aid] || 0) + 1
      })
      setDeviceCounts(counts)
    } catch {
      setError('Failed to sync console operator records')
      toast.error('Failed to load system users')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  // Form setup for edit or create
  useEffect(() => {
    if (editUser) {
      setForm({
        fullName: editUser.fullName || '',
        email: editUser.email || '',
        password: '',
        role: editUser.role || 'agent',
        phone: editUser.phone || '',
      })
    } else {
      setForm({
        fullName: '',
        email: '',
        password: '',
        role: 'agent',
        phone: '',
      })
    }
  }, [editUser, showForm])

  const handleToggle = async (user, event) => {
    event?.stopPropagation()
    if (togglingId === user._id) return
    setTogglingId(user._id)
    const prev = [...users]
    setUsers((u) =>
      u.map((x) => (x._id === user._id ? { ...x, isActive: !x.isActive } : x))
    )
    try {
      await toggleUserStatus(user._id)
      toast.success(`${user.fullName} status updated successfully`)
    } catch {
      setUsers(prev)
      toast.error('Toggle status failed')
    } finally {
      setTogglingId(null)
    }
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (formLoading) return
    setFormError('')

    const trimmedName = (form.fullName || '').trim()
    const trimmedEmail = (form.email || '').trim()
    const trimmedPhone = (form.phone || '').trim()

    if (!trimmedName || !trimmedEmail) {
      setFormError('Name and email are required')
      toast.error('Name and email are required')
      return
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(trimmedEmail)) {
      setFormError('Please enter a valid email address')
      toast.error('Please enter a valid email address')
      return
    }

    if (trimmedPhone) {
      const phoneRegex = /^\+?[0-9]{7,15}$/
      if (!phoneRegex.test(trimmedPhone)) {
        setFormError('Please enter a valid phone number')
        toast.error('Please enter a valid phone number')
        return
      }
    }

    if (!editUser && !form.password) {
      setFormError('Password is required for new user')
      toast.error('Password is required for new user')
      return
    }

    setFormLoading(true)
    try {
      const payload = {
        fullName: trimmedName,
        email: trimmedEmail,
        role: form.role,
        phone: trimmedPhone || '+910000000000',
      }
      if (form.password) payload.password = form.password
      
      if (editUser) {
        await updateUser(editUser._id, payload)
        toast.success('User updated successfully')
      } else {
        await createUser(payload)
        toast.success('User created successfully')
      }
      setShowForm(false)
      setEditUser(null)
      fetchAll()
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to save user'
      setFormError(msg)
      toast.error(msg)
    } finally {
      setFormLoading(false)
    }
  }


  const handleDelete = async () => {
    if (!deleteTarget || deleteLoading) return
    setDeleteLoading(true)
    try {
      await deleteUser(deleteTarget._id)
      toast.success(`${deleteTarget.fullName} deleted successfully`)
      setDeleteTarget(null)
      if (selectedUser?._id === deleteTarget._id) setSelectedUser(null)
      fetchAll()
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Delete user failed')
    } finally {
      setDeleteLoading(false)
    }
  }

  const filtered = users.filter((u) => {
    const q = search.toLowerCase()
    const ms =
      !q ||
      (u.fullName || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q)
    const mr = roleFilter === 'all' || u.role === roleFilter
    const mst =
      statusFilter === 'all' || (statusFilter === 'active' ? u.isActive : !u.isActive)
    return ms && mr && mst
  })

  const total = users.length
  const active = users.filter((u) => u.isActive).length
  const inactive = total - active
  const admins = users.filter((u) => u.role === 'superadmin').length

  return (
    <div className="space-y-8 animate-fade-in">
      <PageHeader
        title="User Access Command Center"
        subtitle="Manage platform operators, role access, and SecureLock account control."
        breadcrumbs={['SecureLock', 'Users']}
        actions={
          <CommandButton
            variant="primary"
            size="md"
            data-testid="open-add-user"
            onClick={() => {
              setEditUser(null)
              setFormError('')
              setShowForm(true)
            }}
            icon={Plus}
          >
            Add New User
          </CommandButton>
        }
      />

      {/* Executive User Control Hero Panel */}
      <div className="sl-directory-hero p-6 flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-6">
        <div className="space-y-1">
          <h2 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--sl-command-blue)] animate-pulse" />
            Operator Access Control
          </h2>
          <p className="text-xs text-[var(--sl-text-muted)] font-medium">
            Monitor administrative hierarchy and operator security privilege
          </p>
        </div>

        {/* Real data readouts */}
        <div className="flex flex-wrap gap-3 font-mono text-[10px] text-slate-400">
          <div className="px-3.5 py-2.5 bg-black/40 border border-white/5 rounded-xl shadow-[inset_0_1px_5px_rgba(0,0,0,0.5)]">
            <span className="text-slate-500 uppercase font-bold tracking-wider block mb-0.5 text-[8px]">Active Staff</span>
            <span className="text-emerald-400 font-extrabold text-xs">{loading ? '...' : active} Active</span>
          </div>
          <div className="px-3.5 py-2.5 bg-black/40 border border-white/5 rounded-xl shadow-[inset_0_1px_5px_rgba(0,0,0,0.5)]">
            <span className="text-slate-500 uppercase font-bold tracking-wider block mb-0.5 text-[8px]">Suspended accounts</span>
            <span className="text-rose-400 font-extrabold text-xs">{loading ? '...' : inactive} Inactive</span>
          </div>
          <div className="px-3.5 py-2.5 bg-black/40 border border-white/5 rounded-xl shadow-[inset_0_1px_5px_rgba(0,0,0,0.5)]">
            <span className="text-slate-500 uppercase font-bold tracking-wider block mb-0.5 text-[8px]">Current Registry Source</span>
            <span className="text-[var(--sl-gold)] font-extrabold text-xs font-mono">LOCAL CACHE</span>
          </div>
        </div>
      </div>

      {/* User KPI Deck */}
      <div className="sl-directory-kpi-grid">
        <MetricCard label="Total Accounts" value={total} icon={UsersIcon} tone="blue" className="sl-directory-kpi-card" />
        <MetricCard label="Active Staff" value={active} icon={UserCheck} tone="emerald" className="sl-directory-kpi-card" />
        <MetricCard label="Inactive Accounts" value={inactive} icon={UserX} tone="rose" className="sl-directory-kpi-card" />
        <MetricCard label="Superadmins" value={admins} icon={Shield} tone="purple" className="sl-directory-kpi-card" />
      </div>

      {/* User Directory Panel */}
      <div className="sl-directory-panel p-6 space-y-6">
        {/* Toolbar filters */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
          <div className="relative flex-grow max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Search by full name or email address..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="premium-input pl-10"
              aria-label="Search operators"
            />
          </div>
          <div className="flex items-center gap-3">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="premium-input max-w-[150px] cursor-pointer"
              aria-label="Filter by privilege level"
            >
              <option value="all">All Roles</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="premium-input max-w-[150px] cursor-pointer"
              aria-label="Filter by status"
            >
              <option value="all">All Status</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
        </div>

        {/* Directory table grid */}
        <div className="sl-directory-table-shell overflow-hidden">
          {loading ? (
            <div className="p-16 flex flex-col items-center justify-center space-y-4">
              <div className="w-10 h-10 border-4 border-white/5 border-t-blue-500 rounded-full animate-spin" />
              <p className="text-sm text-slate-400 font-semibold">Synchronizing account directories...</p>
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
                <UsersIcon size={24} />
              </div>
              <h3 className="text-base font-bold text-white mb-1.5">No Members Found</h3>
              <p className="text-sm text-slate-400 max-w-sm mx-auto">
                No operators currently match your filter selections.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="sl-table-3d">
                <thead>
                  <tr>
                    <th>User Identity</th>
                    <th>Role Tag</th>
                    <th>Phone Number</th>
                    <th>Status</th>
                    <th>Active Devices</th>
                    <th>Joined Date</th>
                    <th className="text-right">Operations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filtered.map((u) => {
                    const dc = deviceCounts[u._id] || 0
                    const isToggling = togglingId === u._id
                    return (
                      <tr
                        key={u._id}
                        onClick={() => setSelectedUser(u)}
                        className="sl-table-row-3d cursor-pointer hover:bg-white/[0.02]"
                      >
                        <td>
                          <div className="flex items-center gap-3">
                            <Avatar name={u.fullName} role={u.role} />
                            <div>
                              <span className="font-semibold text-white block">
                                {u.fullName}
                              </span>
                              <span className="text-[10px] font-semibold text-slate-500 block font-mono">
                                {u.email}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={u.role} />
                        </td>
                        <td className="text-sm font-semibold text-slate-300 font-mono">
                          {u.phone || 'N/A'}
                        </td>
                        <td>
                          <StatusBadge status={u.isActive ? 'active' : 'inactive'} />
                        </td>
                        <td className="text-sm font-bold text-indigo-400 font-mono">
                          {dc}
                        </td>
                        <td className="text-xs font-semibold text-slate-400">
                          {timeAgo(u.createdAt)}
                        </td>
                        <td className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditUser(u)
                                setShowForm(true)
                              }}
                              className="p-2 rounded-lg text-slate-400 hover:text-blue-400 hover:bg-white/5 transition-colors"
                              title="Edit profile"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleToggle(u, e)}
                              disabled={isToggling}
                              className="p-2 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-white/5 transition-colors disabled:opacity-50"
                              title="Toggle status"
                            >
                              {isToggling ? (
                                <div className="w-4.5 h-4.5 border-2 border-slate-500 border-t-amber-400 rounded-full animate-spin" />
                              ) : u.isActive ? (
                                <ToggleRight size={18} className="text-emerald-400" />
                              ) : (
                                <ToggleLeft size={18} />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(u)}
                              className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/5 transition-colors"
                              title="Delete user"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* User Details Slide Drawer */}
      <DetailDrawer
        open={!!selectedUser}
        onClose={() => setSelectedUser(null)}
        title={selectedUser ? selectedUser.fullName : ''}
        subtitle={selectedUser ? `Permission Role: ${ROLE_LABELS[selectedUser.role]}` : ''}
        footer={
          selectedUser && (
            <div className="flex items-center gap-2.5 w-full">
              <CommandButton
                variant="outline"
                size="md"
                className="flex-1"
                onClick={() => {
                  setEditUser(selectedUser)
                  setShowForm(true)
                  setSelectedUser(null)
                }}
                icon={Edit2}
              >
                Edit
              </CommandButton>
              <CommandButton
                variant="danger"
                size="md"
                className="flex-1"
                onClick={() => {
                  setDeleteTarget(selectedUser)
                  setSelectedUser(null)
                }}
                icon={Trash2}
              >
                Delete
              </CommandButton>
            </div>
          )
        }
      >
        {selectedUser && (
          <div className="space-y-6">
            <div className="flex flex-col items-center py-4 bg-white/[0.01] border border-white/5 rounded-2xl">
              <Avatar name={selectedUser.fullName} role={selectedUser.role} size={64} />
              <h4 className="text-base font-bold text-white mt-3">{selectedUser.fullName}</h4>
              <p className="text-xs text-slate-400 mt-1">{selectedUser.email}</p>
            </div>

            <div className="space-y-4 bg-white/[0.02] border border-white/5 rounded-2xl p-4">
              {[
                ['Account Role', ROLE_LABELS[selectedUser.role] || selectedUser.role],
                ['Email Contact', selectedUser.email],
                ['Phone Number', selectedUser.phone || 'N/A'],
                ['Active status', selectedUser.isActive ? 'Active' : 'Inactive'],
                ['Devices Managed', (deviceCounts[selectedUser._id] || 0).toString()],
                ['Registered Date', selectedUser.createdAt ? new Date(selectedUser.createdAt).toLocaleDateString() : 'N/A'],
              ].map(([key, val]) => (
                <div key={key} className="flex justify-between items-center py-1">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">{key}</span>
                  <span className="text-xs font-semibold text-slate-200">{val}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </DetailDrawer>

      {/* User Create / Edit Dialog Modal */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in"
          onClick={() => {
            if (formLoading) return
            setShowForm(false)
            setEditUser(null)
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl glass-panel-elevated bg-slate-900 border border-white/10 shadow-2xl p-6 relative"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-white">
                {editUser ? 'Edit Staff Member' : 'Enroll New Member'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false)
                  setEditUser(null)
                }}
                disabled={formLoading}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSave} noValidate className="space-y-4">
              {formError && (
                <div role="alert" className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-rose-500/20 bg-rose-500/10 animate-fade-in">
                  <div className="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 bg-rose-500" />
                  <p className="text-xs sm:text-sm text-rose-400 font-semibold">{formError}</p>
                </div>
              )}
              <div className="space-y-1">
                <label htmlFor="user-fullname" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Full Name *
                </label>
                <input
                  id="user-fullname"
                  type="text"
                  required
                  placeholder="e.g. Saad Malik"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="premium-input"
                  disabled={formLoading}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="user-email" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Email Address *
                </label>
                <input
                  id="user-email"
                  type="email"
                  required
                  placeholder="e.g. saad@emm.local"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="premium-input"
                  disabled={formLoading}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="user-password" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  {editUser ? 'New Password (optional)' : 'Password *'}
                </label>
                <div className="relative">
                  <input
                     id="user-password"
                     type={showPw ? 'text' : 'password'}
                     placeholder={editUser ? 'Leave blank to preserve current' : 'At least 8 characters'}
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
                <label htmlFor="user-role" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Role
                </label>
                <select
                  id="user-role"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className="premium-input cursor-pointer"
                  disabled={formLoading}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="user-phone" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Phone Number
                </label>
                <input
                  id="user-phone"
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
                    setEditUser(null)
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
                  data-testid="submit-add-user"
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

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete User"
        message={`Are you sure you want to delete ${deleteTarget?.fullName}? Staff metadata and assignments will be destroyed.`}
        confirmText="Delete Member"
        cancelText="Cancel"
        danger
        loading={deleteLoading}
      />
    </div>
  )
}

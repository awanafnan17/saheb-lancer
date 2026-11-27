import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  Smartphone,
  Wifi,
  WifiOff,
  Lock,
  Unlock,
  Search,
  RefreshCw,
  Clock,
  AlertTriangle,
  Shield,
  MapPin,
  Download,
  CheckSquare,
  Square,
  Minus,
  X,
  Activity,
} from 'lucide-react'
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
import DeviceStatusPill from '../components/v2/DeviceStatusPill.jsx'
import GlassCard from '../components/v2/GlassCard.jsx'



const getDeviceLat = (d) => {
  if (!d) return null
  if (d.lastLatitude != null) return d.lastLatitude
  return d.lastKnownLocation?.lat != null ? d.lastKnownLocation.lat : null
}

const getDeviceLng = (d) => {
  if (!d) return null
  if (d.lastLongitude != null) return d.lastLongitude
  return d.lastKnownLocation?.lng != null ? d.lastKnownLocation.lng : null
}

function timeAgo(dateStr) {
  if (!dateStr) return 'Never'
  const now = Date.now()
  const then = new Date(dateStr).getTime()
  if (isNaN(then)) return 'Never'
  const diff = Math.floor((now - then) / 1000)
  if (diff < 0) return 'Just now'
  if (diff < 60) return 'Just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`
  return new Date(dateStr).toLocaleDateString()
}

function isOnline(device) {
  if (!device.lastHeartbeatAt) return false
  const time = new Date(device.lastHeartbeatAt).getTime()
  if (isNaN(time)) return false
  const diff = Date.now() - time
  return diff < 5 * 60 * 1000
}

function maskImei(imei) {
  if (!imei) return 'N/A'
  return imei.substring(0, 8) + '...'
}

function getDeviceName(d) {
  return d.deviceName || d.deviceModel || 'Unknown Device'
}

function formatCoord(val) {
  if (val == null || val === undefined) return null
  return Number(val).toFixed(4)
}

function escapeCsv(val) {
  if (val == null || val === undefined) return ''
  const str = String(val)
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return '"' + str.replace(/"/g, '""') + '"'
  }
  return str
}

export default function Devices() {
  const [devices, setDevices] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search)
    }, 300)
    return () => clearTimeout(handler)
  }, [search])

  const [statusFilter, setStatusFilter] = useState('all')
  const [lockFilter, setLockFilter] = useState('all')
  const [selectedDevice, setSelectedDevice] = useState(null)
  
  // Dialog controls
  const [confirmLockOpen, setConfirmLockOpen] = useState(false)
  const [confirmUnlockOpen, setConfirmUnlockOpen] = useState(false)
  const [modalDevice, setModalDevice] = useState(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [, setLastUpdated] = useState(null)
  
  // Multi selection
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [bulkLockOpen, setBulkLockOpen] = useState(false)
  const [bulkUnlockOpen, setBulkUnlockOpen] = useState(false)
  
  const intervalRef = useRef(null)

  const fetchDevices = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await listDevices()
      const fetchedData = res.data || []
      setDevices(fetchedData)
      setLastUpdated(new Date())
      
      // Update selectedDevice object references if open in drawer
      if (selectedDevice) {
        const updatedDev = fetchedData.find((d) => d._id === selectedDevice._id)
        if (updatedDev) setSelectedDevice(updatedDev)
      }
    } catch {
      if (!silent) toast.error('Failed to load enrolled devices')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [selectedDevice])

  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    fetchDevices()
    intervalRef.current = setInterval(() => fetchDevices(true), 60000)
    return () => clearInterval(intervalRef.current)
  }, [fetchDevices])

  const triggerLockDialog = (device) => {
    setModalDevice(device)
    setConfirmLockOpen(true)
  }

  const triggerUnlockDialog = (device) => {
    setModalDevice(device)
    setConfirmUnlockOpen(true)
  }

  const confirmLock = async (reason) => {
    if (actionLoading) return
    if (!modalDevice) return
    setActionLoading(true)
    try {
      await lockDeviceApi(modalDevice._id, reason)
      toast.success(`${getDeviceName(modalDevice)} locked successfully`)
      setConfirmLockOpen(false)
      fetchDevices(true)
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Lock payload failed')
    } finally {
      setActionLoading(false)
    }
  }

  const confirmUnlock = async () => {
    if (actionLoading) return
    if (!modalDevice) return
    setActionLoading(true)
    try {
      await unlockDeviceApi(modalDevice._id)
      toast.success(`${getDeviceName(modalDevice)} unlocked successfully`)
      setConfirmUnlockOpen(false)
      fetchDevices(true)
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unlock payload failed')
    } finally {
      setActionLoading(false)
    }
  }

  // Bulk actions
  const confirmBulkLock = async (reason) => {
    if (actionLoading) return
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    setActionLoading(true)
    
    const promises = ids.map((id) => 
      lockDeviceApi(id, reason)
        .then(() => ({ id, success: true }))
        .catch((err) => {
          console.error(`Failed to lock device ${id}:`, err)
          return {
            id,
            success: false,
            error: err?.response?.data?.message || err?.message || 'Lock payload failed',
          }
        })
    )

    const results = await Promise.allSettled(promises)
    const successIds = []
    const failures = []

    results.forEach((r, idx) => {
      const val = r.status === 'fulfilled' ? r.value : null
      const targetId = ids[idx]
      const matchingDevice = devices.find((d) => d._id === targetId)
      const deviceName = matchingDevice ? getDeviceName(matchingDevice) : `ID ${targetId}`

      if (val && val.success) {
        successIds.push(val.id)
      } else {
        const errorMsg = val?.error || (r.status === 'rejected' ? r.reason?.message : 'Rejected')
        failures.push(`${deviceName}: ${errorMsg}`)
      }
    })

    // Clear only successful IDs from selectedIds
    const newSelectedIds = new Set(selectedIds)
    successIds.forEach((id) => newSelectedIds.delete(id))
    setSelectedIds(newSelectedIds)

    if (failures.length > 0) {
      toast.error(`Locked ${successIds.length} devices, but failed for ${failures.length}: ${failures.join(', ')}`)
    } else {
      toast.success(`${successIds.length} device(s) locked successfully`)
      setBulkLockOpen(false)
    }

    setActionLoading(false)
    fetchDevices(true)
  }

  const confirmBulkUnlock = async () => {
    if (actionLoading) return
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    setActionLoading(true)
    
    const promises = ids.map((id) => 
      unlockDeviceApi(id)
        .then(() => ({ id, success: true }))
        .catch((err) => {
          console.error(`Failed to unlock device ${id}:`, err)
          return {
            id,
            success: false,
            error: err?.response?.data?.message || err?.message || 'Unlock payload failed',
          }
        })
    )

    const results = await Promise.allSettled(promises)
    const successIds = []
    const failures = []

    results.forEach((r, idx) => {
      const val = r.status === 'fulfilled' ? r.value : null
      const targetId = ids[idx]
      const matchingDevice = devices.find((d) => d._id === targetId)
      const deviceName = matchingDevice ? getDeviceName(matchingDevice) : `ID ${targetId}`

      if (val && val.success) {
        successIds.push(val.id)
      } else {
        const errorMsg = val?.error || (r.status === 'rejected' ? r.reason?.message : 'Rejected')
        failures.push(`${deviceName}: ${errorMsg}`)
      }
    })

    // Clear only successful IDs from selectedIds
    const newSelectedIds = new Set(selectedIds)
    successIds.forEach((id) => newSelectedIds.delete(id))
    setSelectedIds(newSelectedIds)

    if (failures.length > 0) {
      toast.error(`Unlocked ${successIds.length} devices, but failed for ${failures.length}: ${failures.join(', ')}`)
    } else {
      toast.success(`${successIds.length} device(s) unlocked successfully`)
      setBulkUnlockOpen(false)
    }

    setActionLoading(false)
    fetchDevices(true)
  }

  const toggleSelect = (id, event) => {
    event.stopPropagation()
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filtered.map((d) => d._id)))
    }
  }

  const exportCsv = () => {
    const headers = [
      'Device Name',
      'Model',
      'Manufacturer',
      'IMEI',
      'Agent',
      'Status',
      'Lock Status',
      'Lock Reason',
      'Last Seen',
      'Enrolled Date',
      'Latitude',
      'Longitude',
      'FRP Enabled',
      'SIM Change Detected',
      'SIM Change Date',
    ]

    const rows = filtered.map((d) => [
      getDeviceName(d),
      d.deviceModel || '',
      d.manufacturer || '',
      d.imei || '',
      d.assignedAgent?.fullName || '',
      isOnline(d) ? 'Online' : 'Offline',
      d.lockStatus || 'unknown',
      d.lockReason || '',
      d.lastHeartbeatAt ? new Date(d.lastHeartbeatAt).toLocaleString() : '',
      d.enrolledAt ? new Date(d.enrolledAt).toLocaleString() : '',
      getDeviceLat(d) != null ? String(getDeviceLat(d)) : '',
      getDeviceLng(d) != null ? String(getDeviceLng(d)) : '',
      d.frpEnabled ? 'Yes' : 'No',
      d.simChangeDetected ? 'Yes' : 'No',
      d.simChangeAt ? new Date(d.simChangeAt).toLocaleString() : '',
    ])

    const csvContent = [
      headers.map(escapeCsv).join(','),
      ...rows.map((row) => row.map(escapeCsv).join(',')),
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'saheb-securelock-devices-' + new Date().toISOString().split('T')[0] + '.csv'
    a.click()
    URL.revokeObjectURL(url)
    toast.success('CSV export completed')
  }

  const filtered = devices.filter((d) => {
    const q = debouncedSearch.toLowerCase()
    const matchSearch =
      !q ||
      getDeviceName(d).toLowerCase().includes(q) ||
      (d.imei || '').includes(q) ||
      (d.assignedAgent?.fullName || '').toLowerCase().includes(q)
    const matchStatus =
      statusFilter === 'all' ||
      (statusFilter === 'online' && isOnline(d)) ||
      (statusFilter === 'offline' && !isOnline(d))
    let matchLock = true
    if (lockFilter === 'locked') matchLock = d.lockStatus === 'locked'
    else if (lockFilter === 'unlocked') matchLock = d.lockStatus === 'unlocked'
    else if (lockFilter === 'sim_changed') matchLock = d.simChangeDetected === true
    return matchSearch && matchStatus && matchLock
  })

  const totalDevices = devices.length
  const onlineDevices = devices.filter(isOnline).length
  const lockedDevices = devices.filter((d) => d.lockStatus === 'locked').length
  const offlineDevices = totalDevices - onlineDevices

  const allSelected = filtered.length > 0 && selectedIds.size === filtered.length
  const someSelected = selectedIds.size > 0 && selectedIds.size < filtered.length

  return (
    <div className="space-y-8 animate-fade-in">
      <PageHeader
        title="Terminal Management"
        subtitle="Command center for enrolling, tracking, and enforcing device locks"
        breadcrumbs={['SecureLock', 'Devices']}
        actions={
          <div className="flex items-center gap-2">
            <CommandButton variant="secondary" size="md" onClick={exportCsv} icon={Download}>
              Export CSV
            </CommandButton>
            <CommandButton variant="ghost" size="md" onClick={() => fetchDevices()} icon={RefreshCw}>
              Refresh
            </CommandButton>
          </div>
        }
      />

      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <MetricCard label="Total Devices" value={totalDevices} icon={Smartphone} tone="blue" className="sl-3d-card" />
        <MetricCard label="Online" value={onlineDevices} icon={Wifi} tone="emerald" className="sl-3d-card" />
        <MetricCard label="Locked" value={lockedDevices} icon={Lock} tone="rose" className="sl-3d-card" />
        <MetricCard label="Offline" value={offlineDevices} icon={WifiOff} tone="purple" className="sl-3d-card" />
      </div>

      {/* Command Center Radar and Telemetry incident feeds */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <GlassCard className="lg:col-span-2 relative overflow-hidden sl-3d-panel p-6 h-64 flex flex-col justify-between command-radar">
          {/* Grid lines overlay */}
          <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.01)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.01)_1px,transparent_1px)] bg-[size:20px_20px] pointer-events-none" />
          
          <div className="relative z-10 flex items-center justify-between border-b border-white/5 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-2 w-2">
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
              </span>
              <h3 className="text-xs font-extrabold uppercase tracking-widest text-slate-300">
                Console Activity Overview
              </h3>
            </div>
            <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider font-mono">
              Data Sync: 60s Polling
            </span>
          </div>

          {/* Radar Scan Points */}
          <div className="relative flex-1 flex items-center justify-center">
            {/* Target active nodes */}
            <div className="absolute top-[30%] left-[25%] flex flex-col items-center">
              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full shadow-[0_0_8px_#10b981]" />
              <span className="text-[7px] text-slate-500 font-bold uppercase mt-1 font-mono">Node Indicator 01</span>
            </div>
            <div className="absolute bottom-[20%] right-[35%] flex flex-col items-center">
              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full shadow-[0_0_8px_#10b981]" />
              <span className="text-[7px] text-slate-500 font-bold uppercase mt-1 font-mono">Node Indicator 02</span>
            </div>
            <div className="absolute top-[40%] right-[15%] flex flex-col items-center">
              <span className="w-1.5 h-1.5 bg-rose-500 rounded-full shadow-[0_0_8px_#f43f5e]" />
              <span className="text-[7px] text-rose-400 font-bold uppercase mt-1 font-mono">Locker Indicator 01</span>
            </div>
            <div className="absolute bottom-[45%] left-[45%] flex flex-col items-center">
              <span className="w-1.5 h-1.5 bg-amber-500 rounded-full shadow-[0_0_8px_#f59e0b]" />
              <span className="text-[7px] text-amber-400 font-bold uppercase mt-1 font-mono">Swap Alert Node</span>
            </div>
            
            {/* Scope lines grid */}
            <div className="w-40 h-40 rounded-full border border-white/5 flex items-center justify-center">
              <div className="w-24 h-24 rounded-full border border-white/5 flex items-center justify-center">
                <div className="w-10 h-10 rounded-full border border-white/5" />
              </div>
            </div>
          </div>
          
          <div className="relative z-10 flex items-center justify-between text-[10px] text-slate-400 font-semibold border-t border-white/5 pt-3">
            <span>Fleet Availability: <strong className="text-white">{totalDevices > 0 ? (onlineDevices/totalDevices * 100).toFixed(0) : 0}%</strong></span>
            <span>Live Enforcements Active: <strong className="text-rose-400">{lockedDevices} Terminals</strong></span>
          </div>
        </GlassCard>

        {/* Real-time Incident Feed Logs */}
        <GlassCard className="lg:col-span-1 sl-3d-panel p-6 h-64 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-white/5 pb-3">
            <div className="flex items-center gap-2">
              <Activity size={14} className="text-indigo-400" />
              <h3 className="text-xs font-extrabold uppercase tracking-widest text-slate-300">
                Command Incident Feed
              </h3>
            </div>
            <span className="text-[8px] bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 px-1.5 py-0.5 rounded font-black">
              LOCAL
            </span>
          </div>
          
          <div className="flex-1 my-3 overflow-y-auto space-y-2.5 font-mono text-[9px] leading-relaxed text-slate-400 scrollbar-hide pr-1">
            {devices.slice(0, 4).map((d, i) => {
              const time = d.lastHeartbeatAt ? new Date(d.lastHeartbeatAt).toLocaleTimeString() : new Date().toLocaleTimeString();
              return (
                <div key={i} className="flex gap-2 items-start border-l border-white/5 pl-2">
                  <span className="text-slate-600">[{time}]</span>
                  <div className="flex-1">
                    <span className="text-slate-300 font-bold">{getDeviceName(d)}</span>
                    <span className="text-slate-500"> - heartbeat {isOnline(d) ? 'received' : 'missed'}</span>
                    {d.lockStatus === 'locked' && <span className="text-rose-400 block font-bold mt-0.5">&gt; POLICY: LOCKED ACTIVE</span>}
                    {d.simChangeDetected && <span className="text-amber-500 block font-bold mt-0.5">&gt; INCIDENT: SIM SWAPPED</span>}
                  </div>
                </div>
              )
            })}
            {devices.length === 0 && (
              <div className="text-center text-slate-600 py-10">Waiting for terminal beacons...</div>
            )}
          </div>
          
          <div className="border-t border-white/5 pt-3 text-[10px] text-slate-500 font-bold uppercase tracking-wider flex items-center justify-between">
            <span>Local Console Feed</span>
            <span className="flex items-center gap-1.5 text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              SYNC READY
            </span>
          </div>
        </GlassCard>
      </div>


      {/* Filters Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Search by terminal name, IMEI, agent..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="premium-input pl-10"
          />
        </div>
        <div className="flex items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="premium-input max-w-[160px] cursor-pointer"
          >
            <option value="all">All Connection States</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
          </select>
          <select
            value={lockFilter}
            onChange={(e) => setLockFilter(e.target.value)}
            className="premium-input max-w-[160px] cursor-pointer"
          >
            <option value="all">All Lock States</option>
            <option value="locked">Locked Only</option>
            <option value="unlocked">Unlocked Only</option>
            <option value="sim_changed">SIM Swapped</option>
          </select>
        </div>
      </div>

      {/* Bulk Action Panel */}
      <div
        className="transition-all duration-300 ease-in-out"
        style={{
          maxHeight: selectedIds.size > 0 ? '80px' : '0',
          opacity: selectedIds.size > 0 ? 1 : 0,
          overflow: 'hidden',
        }}
      >
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 shadow-[0_0_20px_rgba(99,102,241,0.1)]">
          <span className="text-sm font-semibold text-indigo-400">
            {selectedIds.size} device{selectedIds.size !== 1 ? 's' : ''} selected
          </span>
          <div className="flex items-center gap-2">
            <CommandButton
              variant="danger"
              size="sm"
              onClick={() => setBulkLockOpen(true)}
              icon={Lock}
            >
              Lock Selected
            </CommandButton>
            <CommandButton
              variant="success"
              size="sm"
              onClick={() => setBulkUnlockOpen(true)}
              icon={Unlock}
            >
              Unlock Selected
            </CommandButton>
            <CommandButton
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds(new Set())}
              icon={X}
            >
              Clear
            </CommandButton>
          </div>
        </div>
      </div>

      {/* Table Section */}
      <div className="premium-table-container sl-3d-panel p-0 overflow-hidden">
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center space-y-4">
            <div className="w-10 h-10 border-4 border-white/5 border-t-blue-500 rounded-full animate-spin" />
            <p className="text-sm text-slate-400 font-semibold">Syncing device fleet...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 px-6">
            <div className="w-14 h-14 rounded-2xl bg-white/5 text-slate-400 border border-white/5 flex items-center justify-center mx-auto mb-4">
              <Smartphone size={24} />
            </div>
            <h3 className="text-base font-bold text-white mb-1.5">No Terminals Found</h3>
            <p className="text-sm text-slate-400 max-w-sm mx-auto">
              {search ? 'No terminals match your current query.' : 'Device lists will populate once phones enroll.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="sl-table-3d">
              <thead>
                <tr>
                  <th className="w-10">
                    <button
                      onClick={toggleSelectAll}
                      aria-label="Select all devices"
                      className="flex items-center justify-center text-slate-400 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--sl-command-blue)]"
                    >
                      {allSelected ? (
                        <CheckSquare size={16} className="text-blue-400" />
                      ) : someSelected ? (
                        <Minus size={16} className="text-blue-400" />
                      ) : (
                        <Square size={16} />
                      )}
                    </button>
                  </th>
                  <th>Device / Manufacturer</th>
                  <th>Agent</th>
                  <th>IMEI</th>
                  <th>Status</th>
                  <th>Lock status</th>
                  <th>Location</th>
                  <th>Last heartbeat</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filtered.map((device) => {
                  const online = isOnline(device)
                  const locked = device.lockStatus === 'locked'
                  const hasLocation = getDeviceLat(device) != null && getDeviceLng(device) != null
                  const isSelected = selectedIds.has(device._id)

                  return (
                    <tr
                      key={device._id}
                      onClick={() => setSelectedDevice(device)}
                      className={`sl-table-row-3d cursor-pointer hover:bg-white/[0.02] transition-colors ${
                        isSelected ? 'bg-indigo-500/[0.04]' : ''
                      }`}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={(e) => toggleSelect(device._id, e)}
                          aria-label={isSelected ? `Deselect device ${getDeviceName(device)}` : `Select device ${getDeviceName(device)}`}
                          className="flex items-center justify-center text-slate-400 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--sl-command-blue)]"
                        >
                          {isSelected ? (
                            <CheckSquare size={16} className="text-blue-400" />
                          ) : (
                            <Square size={16} />
                          )}
                        </button>
                      </td>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 flex-shrink-0">
                            <Smartphone size={16} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-white">{getDeviceName(device)}</span>
                              {device.simChangeDetected && (
                                <span title="SIM changed since last checkpoint">
                                  <AlertTriangle size={13} className="text-amber-500" />
                                </span>
                              )}
                              {device.frpEnabled && (
                                <span title="FRP Enabled">
                                  <Shield size={13} className="text-emerald-500" />
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block mt-0.5">
                              {device.manufacturer || 'Unknown'}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="text-sm font-semibold text-slate-300">
                        {device.assignedAgent?.fullName || 'Unassigned'}
                      </td>
                      <td className="text-xs font-semibold text-slate-400 font-mono">
                        {maskImei(device.imei)}
                      </td>
                      <td>
                        <DeviceStatusPill type="network" value={online} />
                      </td>
                      <td>
                        <DeviceStatusPill type="lock" value={locked} />
                      </td>
                      <td>
                        {hasLocation ? (
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-400 font-mono">
                              {formatCoord(getDeviceLat(device))}, {formatCoord(getDeviceLng(device))}
                            </span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                window.open(
                                  `https://maps.google.com/?q=${getDeviceLat(device)},${getDeviceLng(device)}`,
                                  '_blank'
                                )
                              }}
                              className="text-blue-400 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--sl-command-blue)]"
                              title={`Updated: ${timeAgo(device.lastLocationAt || device.lastHeartbeatAt)}`}
                              aria-label={`Open last known coordinates of ${getDeviceName(device)} in Google Maps`}
                            >
                              <MapPin size={13} />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-600 font-mono text-xs">-</span>
                        )}
                      </td>
                      <td className="text-xs font-semibold text-slate-400">
                        {timeAgo(device.lastHeartbeatAt)}
                      </td>
                      <td className="text-right" onClick={(e) => e.stopPropagation()}>
                        <CommandButton
                          variant={locked ? 'success' : 'danger'}
                          size="sm"
                          data-testid={locked ? `unlock-${device._id}` : `lock-${device._id}`}
                          onClick={() => {
                            if (locked) triggerUnlockDialog(device)
                            else triggerLockDialog(device)
                          }}
                        >
                          {locked ? 'Unlock' : 'Lock'}
                        </CommandButton>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Terminal Details Slide Drawer */}
      <DetailDrawer
        open={!!selectedDevice}
        onClose={() => setSelectedDevice(null)}
        title={selectedDevice ? getDeviceName(selectedDevice) : ''}
        subtitle={selectedDevice ? `Terminal manufacture: ${selectedDevice.manufacturer || 'Unknown'}` : ''}
        footer={
          selectedDevice && (
            <CommandButton
              variant={selectedDevice.lockStatus === 'locked' ? 'success' : 'danger'}
              size="md"
              onClick={() => {
                if (selectedDevice.lockStatus === 'locked') triggerUnlockDialog(selectedDevice)
                else triggerLockDialog(selectedDevice)
              }}
              className="w-full"
            >
              {selectedDevice.lockStatus === 'locked' ? 'Unlock Terminal' : 'Lock Terminal'}
            </CommandButton>
          )
        }
      >
        {selectedDevice && (
          <div className="space-y-6">
            {/* Status pills */}
            <div className="flex flex-wrap gap-2">
              <DeviceStatusPill type="network" value={isOnline(selectedDevice)} />
              <DeviceStatusPill type="lock" value={selectedDevice.lockStatus === 'locked'} />
              <DeviceStatusPill type="frp" value={selectedDevice.frpEnabled} />
              <DeviceStatusPill type="sim" value={selectedDevice.simChangeDetected} />
            </div>

            {/* Console Diagnostics Output */}
            <div className="space-y-2 bg-black/80 border border-slate-900 rounded-2xl p-4.5 font-mono text-[10px] leading-relaxed shadow-[inset_0_2px_12px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between text-slate-500 border-b border-slate-900 pb-2 mb-2 font-sans font-bold uppercase tracking-widest text-[9px]">
                <span>Console Diagnostics Output</span>
                <span className="flex items-center gap-1.5 text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  LOCAL DATA
                </span>
              </div>
              <div className="text-emerald-400/90 space-y-1">
                <div>{'{'}</div>
                <div className="pl-3">"device_id": "{selectedDevice.deviceId}",</div>
                <div className="pl-3">"imei_fingerprint": "{selectedDevice.imei}",</div>
                <div className="pl-3">"lock_status": "{selectedDevice.lockStatus}",</div>
                <div className="pl-3">"sim_state": "{selectedDevice.simSlot1 ? 'ROAMING_SIM1' : 'NO_SIM'}",</div>
                <div className="pl-3">"battery_status": {selectedDevice.batteryLevel != null ? selectedDevice.batteryLevel : 100},</div>
                <div className="pl-3">"geoloc_coords": [{getDeviceLat(selectedDevice) || '0.0'}, {getDeviceLng(selectedDevice) || '0.0'}]</div>
                <div>{'}'}</div>
              </div>
            </div>

            {/* Metadata Section */}
            <div className="space-y-4 bg-white/[0.02] border border-white/5 rounded-2xl p-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-white/5 pb-2">
                Terminal Parameters
              </h4>
              {[
                ['IMEI Hardware', selectedDevice.imei || 'N/A'],
                ['Android SDK Version', selectedDevice.androidVersion || 'N/A'],
                ['Assigned Agent', selectedDevice.assignedAgent?.fullName || 'Unassigned'],
                ['Enrolled On', selectedDevice.enrolledAt ? new Date(selectedDevice.enrolledAt).toLocaleDateString() : 'N/A'],
                ['Last Heartbeat', timeAgo(selectedDevice.lastHeartbeatAt)],
                ['IP Address', selectedDevice.lastKnownIp || 'N/A'],
                [
                  'Power / Battery',
                  selectedDevice.batteryLevel != null
                    ? `${selectedDevice.batteryLevel}%${selectedDevice.isCharging ? ' (Charging)' : ''}`
                    : 'N/A',
                ],
                ['Enforcement Locker', selectedDevice.frpEnabled ? 'Active (FRP ON)' : 'Standard (FRP OFF)'],
                [
                  'Last known coordinates',
                  getDeviceLat(selectedDevice) != null && getDeviceLng(selectedDevice) != null
                    ? `${formatCoord(getDeviceLat(selectedDevice))}, ${formatCoord(getDeviceLng(selectedDevice))}`
                    : 'Not available',
                ],
                ...(selectedDevice.lockStatus === 'locked'
                  ? [
                      ['Lock Cause', selectedDevice.lockReason || 'Manual restriction'],
                      ['Locked Date', selectedDevice.lockedAt ? new Date(selectedDevice.lockedAt).toLocaleString() : 'N/A'],
                    ]
                  : []),
                ...(selectedDevice.simChangeDetected
                  ? [
                      ['SIM swap time', selectedDevice.simChangeAt ? new Date(selectedDevice.simChangeAt).toLocaleString() : 'Yes'],
                    ]
                  : []),
              ].map(([key, val]) => (
                <div key={key} className="flex justify-between items-center py-1">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">{key}</span>
                  <span className="text-xs font-semibold text-slate-200 text-right max-w-[60%] truncate">
                    {val}
                  </span>
                </div>
              ))}
            </div>

            {/* Location Map shortcut */}
            {getDeviceLat(selectedDevice) != null && getDeviceLng(selectedDevice) != null && (
              <CommandButton
                variant="outline"
                size="md"
                className="w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sl-command-blue)]/50"
                onClick={() =>
                  window.open(
                    `https://maps.google.com/?q=${getDeviceLat(selectedDevice)},${getDeviceLng(selectedDevice)}`,
                    '_blank'
                  )
                }
                icon={MapPin}
                aria-label={`Open last known coordinates of ${getDeviceName(selectedDevice)} in Google Maps`}
              >
                Inspect Coordinates on Google Maps
              </CommandButton>
            )}

            {/* Pending commands */}
            {selectedDevice.pendingCommand && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-3">
                <AlertTriangle className="text-amber-400 flex-shrink-0 mt-0.5" size={16} />
                <div>
                  <h5 className="text-xs font-bold text-amber-400 uppercase tracking-wide">
                    Command Queued
                  </h5>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    Terminal payload: <span className="font-semibold text-white">{selectedDevice.pendingCommand.action}</span> issued by {selectedDevice.pendingCommand.issuedBy}.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </DetailDrawer>

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmLockOpen}
        onClose={() => setConfirmLockOpen(false)}
        onConfirm={confirmLock}
        title="Lock Terminal"
        message={`This action locks ${modalDevice ? getDeviceName(modalDevice) : 'this device'}. Users will be restricted from accessing phone systems.`}
        confirmText="Restrict Access"
        cancelText="Cancel"
        danger
        showReasonInput
        loading={actionLoading}
      />

      <ConfirmDialog
        open={confirmUnlockOpen}
        onClose={() => setConfirmUnlockOpen(false)}
        onConfirm={confirmUnlock}
        title="Unlock Terminal"
        message={`This action unlocks ${modalDevice ? getDeviceName(modalDevice) : 'this device'}. Standard access permissions will restore.`}
        confirmText="Restore Access"
        cancelText="Cancel"
        loading={actionLoading}
      />

      {/* Bulk Confirmation Dialogs */}
      <ConfirmDialog
        open={bulkLockOpen}
        onClose={() => setBulkLockOpen(false)}
        onConfirm={confirmBulkLock}
        title={`Lock ${selectedIds.size} Enrolled Devices`}
        message={`You are sending lock commands to ${selectedIds.size} devices. Users will lose system accessibility.`}
        confirmText="Confirm Bulk Lock"
        cancelText="Cancel"
        danger
        showReasonInput
        loading={actionLoading}
      />

      <ConfirmDialog
        open={bulkUnlockOpen}
        onClose={() => setBulkUnlockOpen(false)}
        onConfirm={confirmBulkUnlock}
        title={`Unlock ${selectedIds.size} Enrolled Devices`}
        message={`You are sending unlock commands to ${selectedIds.size} devices. Normal access states will restore.`}
        confirmText="Confirm Bulk Unlock"
        cancelText="Cancel"
        loading={actionLoading}
      />
    </div>
  )
}

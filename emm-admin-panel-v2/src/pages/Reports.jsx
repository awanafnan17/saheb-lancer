import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { BarChart3, Smartphone, Lock, Activity, Users, Download, Clock } from 'lucide-react'
import { listDevices } from '../api/devices.js'
import { listUsers } from '../api/users.js'
import toast from 'react-hot-toast'

import PageHeader from '../components/v2/PageHeader.jsx'
import MetricCard from '../components/v2/MetricCard.jsx'
import SectionPanel from '../components/v2/SectionPanel.jsx'
import CommandButton from '../components/v2/CommandButton.jsx'
import StatusBadge from '../components/v2/StatusBadge.jsx'
import GlassCard from '../components/v2/GlassCard.jsx'

function DonutChart({ data }) {
  const total = data.reduce((sum, d) => sum + d.value, 0)
  if (total === 0) return <div className="text-center py-10 text-xs text-slate-500 font-semibold">No active terminal data.</div>
  
  let acc = 0
  const segments = data.map((d) => {
    const pct = d.value / total
    const start = acc
    /* eslint-disable-next-line react-hooks/immutability */
    acc += pct
    return { ...d, start, pct }
  })
  
  const R = 60
  const C = 2 * Math.PI * R
  
  return (
    <div className="flex flex-col items-center gap-6 py-4">
      <div className="relative w-40 h-40">
        <svg width="160" height="160" viewBox="0 0 160 160">
          {segments.map((s, idx) => (
            <circle
              key={idx}
              cx="80"
              cy="80"
              r={R}
              fill="none"
              stroke={s.color}
              strokeWidth="14"
              strokeDasharray={`${s.pct * C} ${C}`}
              strokeDashoffset={-s.start * C}
              transform="rotate(-90 80 80)"
              className="transition-all duration-700 ease-out"
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-extrabold text-white leading-none">{total}</span>
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-1.5">
            Terminals
          </span>
        </div>
      </div>
      
      <div className="grid grid-cols-2 gap-3 w-full px-4">
        {segments.map((s, idx) => (
          <div key={idx} className="flex items-center gap-2 text-xs font-semibold">
            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
            <span className="text-slate-400 truncate">
              {s.label}: <strong className="text-white font-bold">{s.value}</strong>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function BarChartCSS({ data }) {
  const maxVal = Math.max(...data.map((d) => d.value), 1)
  const step = data.length <= 10 ? 1 : data.length <= 30 ? 5 : 10
  const gapClass = data.length > 30 ? 'gap-0.5' : data.length > 10 ? 'gap-1' : 'gap-3'

  return (
    <div className={`flex items-end h-40 px-2 py-4 ${gapClass}`}>
      {data.map((d, idx) => {
        const pct = (d.value / maxVal) * 100
        const isSampled = idx % step === 0 || idx === data.length - 1
        return (
          <div key={idx} className="flex-1 flex flex-col items-center gap-2">
            <span
              className="text-[10px] font-bold text-slate-300"
              style={{ visibility: isSampled ? 'visible' : 'hidden' }}
            >
              {d.value}
            </span>
            <div className="w-full relative group">
              <div
                className="w-full rounded-t-lg bg-gradient-to-t from-[#1e3a8a] to-[#2f80ed] shadow-md transition-all duration-500 ease-out"
                style={{ height: `${Math.max(pct, 6)}px` }}
              />
            </div>
            <span
              className="text-[10px] font-bold text-slate-500 uppercase tracking-wide"
              style={{ visibility: isSampled ? 'visible' : 'hidden' }}
            >
              {d.label}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function LineChartSVG({ data }) {
  const maxY = Math.max(...data.map((d) => d.value), 1)
  const W = 400
  const H = 140
  const PX = 40
  const PY = 15
  const cw = W - PX * 2
  const ch = H - PY * 2
  const step = data.length <= 10 ? 1 : data.length <= 30 ? 5 : 10
  
  const pts = data.map((d, i) => ({
    x: PX + (i / (data.length - 1 || 1)) * cw,
    y: PY + ch - (d.value / maxY) * ch,
  }))
  
  const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ')
  
  return (
    <div className="py-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-40">
        <defs>
          <linearGradient id="lineGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2f80ed" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#2f80ed" stopOpacity="0" />
          </linearGradient>
        </defs>
        
        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <line
            key={f}
            x1={PX}
            y1={PY + ch * (1 - f)}
            x2={W - PX}
            y2={PY + ch * (1 - f)}
            stroke="rgba(255,255,255,0.05)"
            strokeWidth="0.5"
          />
        ))}
        
        {/* Shaded Area */}
        {pts.length > 0 && (
          <path
            d={`${pathD} L${pts[pts.length - 1].x},${PY + ch} L${PX},${PY + ch} Z`}
            fill="url(#lineGrad)"
          />
        )}
        
        {/* Connected path line */}
        <path
          d={pathD}
          fill="none"
          stroke="#2f80ed"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="filter drop-shadow-[0_2px_4px_rgba(47,128,237,0.3)]"
        />
        
        {/* Dot nodes */}
        {pts.map((p, i) => {
          if (i % step !== 0 && i !== data.length - 1) return null
          return (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r="4"
              fill="#2f80ed"
              stroke="#080c14"
              strokeWidth="1.5"
            />
          )
        })}
        
        {/* Labels text */}
        {data.map((d, i) => {
          if (i % step !== 0 && i !== data.length - 1) return null
          return (
            <text
              key={i}
              x={pts[i]?.x}
              y={H - 2}
              textAnchor="middle"
              fill="#64748b"
              fontSize="9"
              className="font-semibold uppercase tracking-wider"
            >
              {d.label}
            </text>
          )
        })}
      </svg>
    </div>
  )
}

function triggerCsvExport(devices) {
  const headers = 'Device,Model,IMEI,Status,Lock Status,Agent,Enrolled Date\n'
  const rows = devices
    .map(
      (d) =>
        `${d.deviceName || d.deviceModel || 'Unknown'},${d.deviceModel || ''},${d.imei || ''},${
          d.isOnline ? 'Online' : 'Offline'
        },${d.lockStatus || 'unlocked'},${d.assignedAgent?.fullName || 'Unassigned'},${
          d.enrolledAt || ''
        }`
    )
    .join('\n')
  
  const blob = new Blob([headers + rows], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `saheb_securelock_reports_${new Date().toISOString().split('T')[0]}.csv`
  a.click()
  URL.revokeObjectURL(url)
  toast.success('CSV report exported')
}

export default function Reports() {
  const [devices, setDevices] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [range, setRange] = useState(7)

  const fetchAll = useCallback(async () => {
    setLoading(true)
    try {
      const [dRes, uRes] = await Promise.all([listDevices(), listUsers()])
      setDevices(dRes.data || [])
      setUsers(uRes.data || [])
    } catch {
      toast.error('Failed to load reports summary')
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

  const locked = devices.filter((d) => d.lockStatus === 'locked')
  const unlocked = devices.filter((d) => d.lockStatus !== 'locked')
  const onlineCount = devices.filter(isOnline).length
  const offlineCount = devices.length - onlineCount

  const donutData = [
    { label: 'Locked', value: locked.length, color: '#ef4444' },
    { label: 'Unlocked', value: unlocked.length, color: '#22c55e' },
    { label: 'Online', value: onlineCount, color: '#2f80ed' },
    { label: 'Offline', value: offlineCount, color: '#64748b' },
  ]

  const dayLabels = useMemo(() => {
    const labels = []
    for (let i = range - 1; i >= 0; i--) {
      const d = new Date(now - i * 86400000)
      labels.push({ label: d.toLocaleDateString('en', { weekday: 'short' }), date: d.toDateString() })
    }
    return labels
  }, [range, now])

  const enrollmentData = useMemo(() => {
    return dayLabels.map((dl) => ({
      label: dl.label,
      value: devices.filter(
        (d) => d.enrolledAt && new Date(d.enrolledAt).toDateString() === dl.date
      ).length,
    }))
  }, [dayLabels, devices])

  const lockEventData = useMemo(() => {
    return dayLabels.map((dl) => ({
      label: dl.label,
      value: devices.filter((d) => d.lockedAt && new Date(d.lockedAt).toDateString() === dl.date).length,
    }))
  }, [dayLabels, devices])

  const agents = users.filter((u) => u.role === 'agent')
  
  const agentActivity = agents
    .map((a) => ({
      name: a.fullName,
      devices: devices.filter((d) => (d.assignedAgent?._id || d.assignedAgent) === a._id).length,
      locked: devices.filter(
        (d) => (d.assignedAgent?._id || d.assignedAgent) === a._id && d.lockStatus === 'locked'
      ).length,
    }))
    .sort((a, b) => b.devices - a.devices)
    .slice(0, 5)

  const recentLocked = devices
    .filter((d) => d.lockStatus === 'locked' && d.lockedAt)
    .sort((a, b) => new Date(b.lockedAt) - new Date(a.lockedAt))
    .slice(0, 5)

  const recentEnrolled = [...devices]
    .sort((a, b) => new Date(b.enrolledAt || 0) - new Date(a.enrolledAt || 0))
    .slice(0, 5)

  return (
    <div className="space-y-8 animate-fade-in">
      <PageHeader
        title="Reports and Audit Console"
        subtitle="System breakdowns, active locker status records, and device registration summaries"
        breadcrumbs={['SecureLock', 'Reports']}
        actions={
          <div className="flex items-center gap-3">
            <select
              value={range}
              onChange={(e) => setRange(Number(e.target.value))}
              className="premium-input bg-[#0a0e17] border-[#2a3548] text-white focus:border-[#2f80ed] cursor-pointer py-2 max-w-[140px]"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            <CommandButton
              variant="primary"
              size="md"
              onClick={() => triggerCsvExport(devices)}
              icon={Download}
            >
              Export CSV
            </CommandButton>
          </div>
        }
      />

      {/* Metrics overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <MetricCard label="Total Terminals" value={devices.length} icon={Smartphone} tone="blue" />
        <MetricCard label="Locked Terminals" value={locked.length} icon={Lock} tone="rose" />
        <MetricCard label="Online Terminals" value={onlineCount} icon={Activity} tone="emerald" />
        <MetricCard label="Active Agents" value={agents.length} icon={Users} tone="purple" />
      </div>

      {loading ? (
        <div className="p-16 flex flex-col items-center justify-center space-y-4">
          <div className="w-10 h-10 border-4 border-white/5 border-t-blue-500 rounded-full animate-spin" />
          <p className="text-sm text-slate-400 font-semibold">Generating report charts...</p>
        </div>
      ) : (
        <>
          {/* Charts panels grid */}
          <div className="sl-reports-chart-deck">
            <SectionPanel
              title="Fleet Connection & Lock Status"
              subtitle="Connection and security configurations summaries"
              icon={Activity}
              className="sl-reports-chart-panel"
            >
              <DonutChart data={donutData} />
            </SectionPanel>

            <SectionPanel
              title="Device Registrations"
              subtitle="Terminal registrations over time"
              icon={Smartphone}
              className="sl-reports-chart-panel"
            >
              <LineChartSVG data={enrollmentData} />
            </SectionPanel>

            <SectionPanel
              title="Locker Activations"
              subtitle={`Active lock status records (${range} days)`}
              icon={Lock}
              className="sl-reports-chart-panel"
            >
              <BarChartCSS data={lockEventData} />
            </SectionPanel>
          </div>

          {/* Sub tables logs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Locked Device Records */}
            <SectionPanel
              title="Locked Device Records"
              icon={Lock}
              className="sl-directory-panel"
            >
              <div className="overflow-x-auto -mx-6 -mb-6 sl-scrollbar-metal">
                {recentLocked.length === 0 ? (
                  <p className="text-xs text-slate-500 font-semibold py-8 text-center">
                    No locked terminals found.
                  </p>
                ) : (
                  <table className="sl-table-3d">
                    <thead>
                      <tr>
                        <th>Terminal</th>
                        <th>Agent</th>
                        <th>Locked Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2a3548]/30">
                      {recentLocked.map((d) => (
                        <tr key={d._id} className="sl-table-row-3d">
                          <td className="font-semibold text-white">
                            {d.deviceName || d.deviceModel || 'Unknown Terminal'}
                          </td>
                          <td className="text-xs font-semibold text-slate-300">
                            {d.assignedAgent?.fullName || 'Unassigned'}
                          </td>
                          <td className="text-xs text-slate-400 font-semibold">
                            {d.lockedAt ? new Date(d.lockedAt).toLocaleDateString() : 'N/A'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </SectionPanel>

            {/* Agent performance */}
            <SectionPanel
              title="Active Operations Leaders"
              icon={Users}
              className="sl-directory-panel"
            >
              <div className="overflow-x-auto -mx-6 -mb-6 sl-scrollbar-metal">
                {agentActivity.length === 0 ? (
                  <p className="text-xs text-slate-500 font-semibold py-8 text-center">
                    No active agent data loaded.
                  </p>
                ) : (
                  <table className="sl-table-3d">
                    <thead>
                      <tr>
                        <th>Agent</th>
                        <th>Terminals Assigned</th>
                        <th>Active Locks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2a3548]/30">
                      {agentActivity.map((a, idx) => (
                        <tr key={idx} className="sl-table-row-3d">
                          <td className="font-semibold text-white">{a.name}</td>
                          <td className="text-sm font-bold text-blue-400">{a.devices}</td>
                          <td className="text-sm font-bold text-rose-400">{a.locked}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </SectionPanel>
          </div>

          {/* Full audit of enrolled */}
          <SectionPanel
            title="Device Registration Records"
            icon={Smartphone}
            className="sl-directory-panel"
          >
            <div className="overflow-x-auto -mx-6 -mb-6 sl-scrollbar-metal">
              {recentEnrolled.length === 0 ? (
                <p className="text-xs text-slate-500 font-semibold py-8 text-center">
                  No terminal registrations captured yet.
                </p>
              ) : (
                <table className="sl-table-3d">
                  <thead>
                    <tr>
                      <th>Terminal</th>
                      <th>Model Reference</th>
                      <th>Operator</th>
                      <th>Lock Status</th>
                      <th>Registration Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2a3548]/30">
                    {recentEnrolled.map((d) => (
                      <tr key={d._id} className="sl-table-row-3d">
                        <td className="font-semibold text-white">{d.deviceName || 'Unknown'}</td>
                        <td className="text-xs text-slate-300 font-semibold">{d.deviceModel || 'N/A'}</td>
                        <td className="text-xs text-slate-400 font-semibold">
                          {d.assignedAgent?.fullName || 'Unassigned'}
                        </td>
                        <td>
                          <StatusBadge status={d.lockStatus || 'unlocked'} className="text-[9px] py-0.5" />
                        </td>
                        <td className="text-xs text-slate-400 font-semibold">
                          {d.enrolledAt ? new Date(d.enrolledAt).toLocaleDateString() : 'N/A'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </SectionPanel>
        </>
      )}
    </div>
  )
}

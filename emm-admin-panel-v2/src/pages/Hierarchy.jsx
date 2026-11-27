import React, { useState, useEffect, useCallback } from 'react'
import {
  GitBranch,
  Users,
  Shield,
  ChevronDown,
  ChevronRight,
  Smartphone,
  Maximize2,
  Minimize2,
  Crown,
  Award,
  Gem,
  CircleDot,
  Search,
} from 'lucide-react'
import { listUsers } from '../api/users.js'
import { listDevices } from '../api/devices.js'
import toast from 'react-hot-toast'

import PageHeader from '../components/v2/PageHeader.jsx'
import MetricCard from '../components/v2/MetricCard.jsx'
import GlassCard from '../components/v2/GlassCard.jsx'
import CommandButton from '../components/v2/CommandButton.jsx'
import SectionPanel from '../components/v2/SectionPanel.jsx'
import StatusBadge from '../components/v2/StatusBadge.jsx'

const ROLE_META = {
  superadmin: {
    label: 'Super Admin',
    colors: 'from-violet-600 via-indigo-600 to-indigo-800',
    border: 'border-violet-500/20 shadow-[0_0_20px_rgba(139,92,246,0.15)]',
    bg: 'bg-violet-950/10',
    icon: Crown,
    glowText: 'text-violet-400',
  },
  superdistributor: {
    label: 'Super Distributor',
    colors: 'from-blue-600 via-sky-600 to-indigo-800',
    border: 'border-blue-500/20 shadow-[0_0_20px_rgba(59,130,246,0.15)]',
    bg: 'bg-blue-950/10',
    icon: Award,
    glowText: 'text-blue-400',
  },
  distributor: {
    label: 'Distributor',
    colors: 'from-amber-500 via-orange-500 to-orange-700',
    border: 'border-amber-500/20 shadow-[0_0_20px_rgba(245,158,11,0.15)]',
    bg: 'bg-amber-950/10',
    icon: Gem,
    glowText: 'text-amber-400',
  },
  agent: {
    label: 'Agent',
    colors: 'from-emerald-500 via-teal-600 to-emerald-700',
    border: 'border-emerald-500/20 shadow-[0_0_20px_rgba(16,185,129,0.15)]',
    bg: 'bg-emerald-950/10',
    icon: CircleDot,
    glowText: 'text-emerald-400',
  },
}

function computeNodeMetrics(node, deviceCountMap, metricsCache, visited = new Set()) {
  if (!node) return { downlineMembers: 0, downlineDevices: 0 }
  if (visited.has(node._id)) {
    console.warn(`Circular relationship detected at node ID ${node._id}. Aborting metrics sub-branch.`)
    return { downlineMembers: 0, downlineDevices: 0 }
  }

  const nextVisited = new Set(visited)
  nextVisited.add(node._id)

  let downlineMembers = 0
  let downlineDevices = deviceCountMap[node._id] || 0

  if (node.children && node.children.length > 0) {
    node.children.forEach((child) => {
      const childStats = computeNodeMetrics(child, deviceCountMap, metricsCache, nextVisited)
      downlineMembers += 1 + childStats.downlineMembers
      downlineDevices += childStats.downlineDevices
    })
  }

  metricsCache[node._id] = { downlineMembers, downlineDevices }
  return { downlineMembers, downlineDevices }
}

function TreeNode({
  node,
  deviceCountMap,
  treeMetrics,
  toggleNode,
  expandedNodes,
  level = 0,
  highlightedNodeId,
  ancestors = new Set(),
}) {
  const meta = ROLE_META[node.role] || ROLE_META.agent
  const hasChildren = node.children && node.children.length > 0 && !ancestors.has(node._id)
  const isExpanded = expandedNodes[node._id] !== false
  const Icon = meta.icon

  const nodeStats = treeMetrics[node._id] || { downlineMembers: 0, downlineDevices: 0 }
  const immediateDeviceCount = deviceCountMap[node._id] || 0
  const isHighlighted = highlightedNodeId === node._id

  const initials = (node.fullName || '?')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .substring(0, 2)
    .toUpperCase()

  return (
    <div className="relative pl-8 sm:pl-12 select-none" id={`tree-node-${node._id}`}>
      {/* Node connecting branches */}
      {level > 0 && (
        <div className="absolute left-0 top-0 bottom-0 w-8 sm:w-12 pointer-events-none">
          <div className="absolute left-0 top-9 w-8 sm:w-12 h-[1.5px] bg-slate-800/80 group-hover:bg-blue-500/30 transition-colors" />
          <div className="absolute left-0 top-0 bottom-0 w-[1.5px] bg-slate-800/80" />
        </div>
      )}

      {/* Node Container Card */}
      <div className="relative z-10 flex items-center gap-3.5 my-4 max-w-2xl group">
        <GlassCard
          className={`p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 flex-1 transition-all duration-300 ${
            isHighlighted
              ? 'border-blue-500 shadow-[0_0_20px_rgba(59,130,246,0.3)] bg-blue-950/20'
              : 'hover:border-blue-500/30 hover:shadow-[0_0_20px_rgba(59,130,246,0.12)]'
          } ${meta.border} ${meta.bg}`}
        >
          <div className="flex items-center gap-4 flex-1">
            <div className="relative flex-shrink-0">
              <div
                className={`flex items-center justify-center rounded-2xl text-white font-extrabold bg-gradient-to-br ${meta.colors} w-12 h-12 text-sm shadow-[0_4px_12px_rgba(0,0,0,0.3)]`}
              >
                {initials}
              </div>
              <div className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-xl bg-slate-950 border border-white/10 flex items-center justify-center text-slate-300">
                <Icon size={11} className={meta.glowText} />
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center flex-wrap gap-2">
                <h4 className="text-sm font-extrabold text-white truncate">
                  {node.fullName}
                </h4>
                <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-white/5 text-slate-400 border border-white/5">
                  {meta.label}
                </span>
                <span className="text-[8px] font-bold tracking-widest text-slate-500 uppercase">
                  TIER {level + 1}
                </span>
              </div>
              <p className="text-xs text-slate-400 font-semibold truncate mt-1">
                {node.email} {node.phone ? `| ${node.phone}` : ''}
              </p>
              
              {/* Detailed Downline Counts */}
              {level < 3 && (
                <div className="flex items-center gap-3.5 mt-2 text-[10px] text-slate-500 font-semibold">
                  <span className="flex items-center gap-1">
                    <Users size={11} />
                    Downline: <strong className="text-slate-300 font-bold">{nodeStats.downlineMembers}</strong>
                  </span>
                  <span className="flex items-center gap-1">
                    <Smartphone size={11} />
                    Fleet: <strong className="text-slate-300 font-bold">{nodeStats.downlineDevices}</strong>
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-5 flex-shrink-0 border-t sm:border-t-0 border-white/5 pt-3.5 sm:pt-0">
            <div className="text-left sm:text-right">
              <span className="text-[9px] text-slate-500 font-bold uppercase block tracking-widest">
                Direct Enrolled
              </span>
              <div className="flex items-center sm:justify-end gap-1.5 mt-0.5">
                <Smartphone size={12} className="text-blue-400" />
                <span className="text-sm font-black text-white">{immediateDeviceCount}</span>
              </div>
            </div>
            {hasChildren && (
              <button
                type="button"
                onClick={() => toggleNode(node._id)}
                className="w-8 h-8 rounded-xl bg-white/5 border border-white/5 flex items-center justify-center text-slate-400 hover:text-white hover:bg-blue-500/10 hover:border-blue-500/25 transition-all cursor-pointer"
                aria-label="Toggle node collapse"
              >
                {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
            )}
          </div>
        </GlassCard>
      </div>

      {/* Children Nodes */}
      {hasChildren && isExpanded && (
        <div className="relative pl-4 sm:pl-6">
          <div className="absolute left-[12px] top-0 bottom-9 w-[1.5px] bg-slate-800/80" />
          {node.children
            .filter((child) => !ancestors.has(child._id))
            .map((child) => {
              const nextAncestors = new Set(ancestors)
              nextAncestors.add(node._id)
              return (
                <TreeNode
                  key={child._id}
                  node={child}
                  deviceCountMap={deviceCountMap}
                  treeMetrics={treeMetrics}
                  toggleNode={toggleNode}
                  expandedNodes={expandedNodes}
                  level={level + 1}
                  highlightedNodeId={highlightedNodeId}
                  ancestors={nextAncestors}
                />
              )
            })}
        </div>
      )}
    </div>
  )
}

export default function Hierarchy() {
  const [users, setUsers] = useState([])
  const [devices, setDevices] = useState([])
  const [loading, setLoading] = useState(true)
  const [expandedNodes, setExpandedNodes] = useState({})
  const [treeRoots, setTreeRoots] = useState([])
  const [treeMetrics, setTreeMetrics] = useState({})
  const [searchQuery, setSearchQuery] = useState('')
  const [highlightedNodeId, setHighlightedNodeId] = useState(null)

  const fetchAll = useCallback(async () => {
    setLoading(true)
    try {
      const [uRes, dRes] = await Promise.all([listUsers(), listDevices()])
      const allUsers = uRes.data || []
      const allDevices = dRes.data || []
      
      setUsers(allUsers)
      setDevices(allDevices)

      // Calculate device frequencies
      const deviceCountMap = {}
      allDevices.forEach((d) => {
        const aid = d.assignedAgent?._id || d.assignedAgent
        if (aid) deviceCountMap[aid] = (deviceCountMap[aid] || 0) + 1
      })

      // Build hierarchy hash table
      const userMap = {}
      allUsers.forEach((u) => {
        userMap[u._id] = { ...u, children: [] }
      })

      const roots = []
      allUsers.forEach((u) => {
        const mappedUser = userMap[u._id]
        if (!u.parentId) {
          roots.push(mappedUser)
        } else {
          const parent = userMap[u.parentId]
          if (parent) {
            parent.children.push(mappedUser)
          } else {
            roots.push(mappedUser)
          }
        }
      })

      // Precompute downline metrics
      const cache = {}
      roots.forEach((rootNode) => {
        computeNodeMetrics(rootNode, deviceCountMap, cache)
      })

      setTreeRoots(roots)
      setTreeMetrics(cache)
    } catch {
      toast.error('Failed to load system operator hierarchy map')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    fetchAll()
  }, [fetchAll])

  // Aggregate stats map
  const deviceCountMap = {}
  devices.forEach((d) => {
    const aid = d.assignedAgent?._id || d.assignedAgent
    if (aid) deviceCountMap[aid] = (deviceCountMap[aid] || 0) + 1
  })

  const toggleNode = (nodeId) => {
    setExpandedNodes((prev) => ({
      ...prev,
      [nodeId]: prev[nodeId] === false ? true : false,
    }))
  }

  const handleExpandAll = () => {
    const nextState = {}
    users.forEach((u) => {
      nextState[u._id] = true
    })
    setExpandedNodes(nextState)
  }

  const handleCollapseAll = () => {
    const nextState = {}
    users.forEach((u) => {
      nextState[u._id] = false
    })
    setExpandedNodes(nextState)
  }

  const handleFocusNode = (userId) => {
    const nextState = { ...expandedNodes }
    let current = users.find((u) => u._id === userId)
    while (current && current.parentId) {
      nextState[current.parentId] = true
      current = users.find((u) => u._id === current.parentId)
    }
    nextState[userId] = true
    setExpandedNodes(nextState)
    setHighlightedNodeId(userId)
    toast.success(`Focused ${users.find((u) => u._id === userId)?.fullName} in hierarchy map`)

    setTimeout(() => {
      const el = document.getElementById(`tree-node-${userId}`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }, 150)
  }

  const sdCount = users.filter((u) => u.role === 'superdistributor').length
  const distCount = users.filter((u) => u.role === 'distributor').length
  const agentCount = users.filter((u) => u.role === 'agent').length

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.toLowerCase()
    return (
      u.fullName?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.role?.toLowerCase().includes(q)
    )
  })

  return (
    <div className="space-y-8 animate-fade-in">
      <PageHeader
        title="Access Hierarchy Console"
        subtitle="Show platform role hierarchy and operator relationships using only real users/API data."
        breadcrumbs={['SecureLock', 'Hierarchy']}
        actions={
          <div className="flex items-center gap-2">
            <CommandButton
              variant="outline"
              size="sm"
              onClick={handleCollapseAll}
              icon={Minimize2}
            >
              Collapse All
            </CommandButton>
            <CommandButton
              variant="primary"
              size="sm"
              onClick={handleExpandAll}
              icon={Maximize2}
            >
              Expand All
            </CommandButton>
          </div>
        }
      />

      {/* Stats Board */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <MetricCard label="Total Operators" value={users.length} icon={Users} tone="blue" />
        <MetricCard label="Super Distributors" value={sdCount} icon={Shield} tone="purple" />
        <MetricCard label="Distributors" value={distCount} icon={GitBranch} tone="amber" />
        <MetricCard label="Agents" value={agentCount} icon={Users} tone="emerald" />
      </div>

      <div className="grid grid-cols-1 gap-8">
        {/* Hierarchy Tree Visual Panel */}
        <SectionPanel
          title="Role Hierarchy Map"
          subtitle="Structural connection layout displaying operator relationship tiers"
          icon={GitBranch}
          className="sl-hierarchy-tree-panel"
        >
          {loading ? (
            <div className="space-y-4 py-6">
              {[1, 2, 3].map((i) => (
                <GlassCard key={i} className="h-16 border border-white/5 bg-slate-950/20 shimmer" />
              ))}
            </div>
          ) : treeRoots.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20">
              <GitBranch className="text-slate-500 mb-3" size={32} />
              <h5 className="text-xs font-bold text-slate-300">No hierarchy records available</h5>
              <p className="text-[10px] text-slate-500 font-semibold mt-1">
                Relationship data unavailable. No link parameters detected.
              </p>
            </div>
          ) : (
            <div className="min-h-[400px] max-h-[600px] overflow-auto pr-2 -mr-2 sl-scrollbar-metal">
              <div className="inline-block min-w-full py-2">
                {treeRoots.map((root) => (
                  <TreeNode
                    key={root._id}
                    node={root}
                    deviceCountMap={deviceCountMap}
                    treeMetrics={treeMetrics}
                    toggleNode={toggleNode}
                    expandedNodes={expandedNodes}
                    level={0}
                    highlightedNodeId={highlightedNodeId}
                  />
                ))}
              </div>
            </div>
          )}
        </SectionPanel>

        {/* Directory Table Panel */}
        <SectionPanel
          title="Operator Directory"
          subtitle="Flat list directory of all active administrative platform credentials"
          icon={Users}
          className="sl-hierarchy-table-panel"
        >
          {/* Search strip */}
          <div className="mb-4 relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={14} />
            <input
              type="text"
              placeholder="Search operators by name, email, or role..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="premium-input pl-9 text-xs"
            />
          </div>

          <div className="overflow-x-auto -mx-6 -mb-6 sl-scrollbar-metal">
            <table className="sl-table-3d">
              <thead>
                <tr>
                  <th>Operator</th>
                  <th>Role Privilege</th>
                  <th>Upper-Tier Operator</th>
                  <th>Status</th>
                  <th className="text-right">Hierarchy Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a3548]/30">
                {loading ? (
                  Array.from({ length: 3 }).map((_, idx) => (
                    <tr key={idx} className="sl-table-row-3d">
                      <td colSpan={5} className="p-4">
                        <div className="shimmer h-4 w-full" />
                      </td>
                    </tr>
                  ))
                ) : filteredUsers.length === 0 ? (
                  <tr className="sl-table-row-3d">
                    <td colSpan={5} className="p-6 text-center text-xs text-slate-500 font-semibold">
                      No matching operators found.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const parent = users.find((p) => p._id === u.parentId)
                    return (
                      <tr key={u._id} className="sl-table-row-3d">
                        <td>
                          <div>
                            <span className="font-semibold text-white block">
                              {u.fullName}
                            </span>
                            <span className="text-[10px] text-slate-500 font-semibold block">
                              {u.email}
                            </span>
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={u.role} className="text-[9px] py-0.5" />
                        </td>
                        <td>
                          <span className="text-xs font-semibold text-slate-300">
                            {parent ? (
                              `${parent.fullName} (${parent.role.toUpperCase()})`
                            ) : (
                              <span className="text-slate-500 italic">None (Root Administrator)</span>
                            )}
                          </span>
                        </td>
                        <td>
                          <StatusBadge status={u.isActive ? 'active' : 'inactive'} />
                        </td>
                        <td className="text-right">
                          <CommandButton
                            variant="outline"
                            size="sm"
                            onClick={() => handleFocusNode(u._id)}
                          >
                            Focus in Map
                          </CommandButton>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </SectionPanel>
      </div>
    </div>
  )
}

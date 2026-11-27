import React, { useState, useEffect, useCallback } from 'react'
import {
  Coins,
  ArrowRightLeft,
  X,
  Clock,
  Users,
} from 'lucide-react'
import { listUsers } from '../api/users.js'
import client from '../api/client.js'
import { transferTokens, listTransactions } from '../api/tokens.js'
import toast from 'react-hot-toast'

import PageHeader from '../components/v2/PageHeader.jsx'
import MetricCard from '../components/v2/MetricCard.jsx'
import CommandButton from '../components/v2/CommandButton.jsx'
import WalletCard from '../components/v2/WalletCard.jsx'
import SectionPanel from '../components/v2/SectionPanel.jsx'
import StatusBadge from '../components/v2/StatusBadge.jsx'

const ROLE_LABELS = {
  superadmin: 'Super Admin',
  superdistributor: 'Super Distributor',
  distributor: 'Distributor',
  agent: 'Agent',
}

export default function Tokens() {
  const [balance, setBalance] = useState(0)
  const [transactions, setTransactions] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  
  // Modals
  const [showTransfer, setShowTransfer] = useState(false)

  // Transfer state
  const [transferForm, setTransferForm] = useState({ recipientId: '', amount: '', note: '' })
  const [transferLoading, setTransferLoading] = useState(false)
  const [transferError, setTransferError] = useState('')

  const fetchAll = useCallback(async () => {
    setLoading(true)
    try {
      const [bRes, tRes, uRes] = await Promise.all([
        client.get('/tokens/balance').catch(() => ({ data: { balance: 0 } })),
        listTransactions().catch(() => ({ data: [] })),
        listUsers(),
      ])
      setBalance(bRes.data?.balance || 0)
      setTransactions(Array.isArray(tRes.data) ? tRes.data : [])
      setUsers(uRes.data || [])
    } catch {
      toast.error('Failed to load token metadata')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    fetchAll()
  }, [fetchAll])

  const handleTransferSubmit = async (e) => {
    e.preventDefault()
    if (transferLoading) return
    setTransferError('')

    const rawAmt = String(transferForm.amount || '').trim()
    const amt = Number(rawAmt)

    if (!transferForm.recipientId) {
      setTransferError('Please select a recipient')
      toast.error('Please select a recipient')
      return
    }

    if (!rawAmt || isNaN(amt) || !Number.isInteger(amt) || amt <= 0 || !/^\d+$/.test(rawAmt)) {
      setTransferError('Amount must be a positive integer greater than zero')
      toast.error('Amount must be a positive integer greater than zero')
      return
    }

    if (amt > balance) {
      setTransferError('Insufficient balance')
      toast.error('Insufficient balance')
      return
    }

    setTransferLoading(true)
    try {
      await transferTokens({
        receiverId: transferForm.recipientId,
        amount: amt,
        note: transferForm.note.trim() || 'Admin transfer',
      })
      toast.success('Tokens transferred successfully')
      setShowTransfer(false)
      setTransferForm({ recipientId: '', amount: '', note: '' })
      fetchAll()
    } catch (err) {
      const msg = err?.response?.data?.message || 'Token transfer failed'
      setTransferError(msg)
      toast.error(msg)
    } finally {
      setTransferLoading(false)
    }
  }


  const totalTransferred = transactions.reduce((sum, tx) => sum + (tx.amount || 0), 0)

  return (
    <div className="space-y-8 animate-fade-in">
      <PageHeader
        title="Token Operations Console"
        subtitle="Allocate and distribute SecureLock platform tokens using existing token workflows."
        breadcrumbs={['SecureLock', 'Tokens']}
        actions={
          <div className="flex items-center gap-2">
            <CommandButton
              variant="primary"
              size="md"
              onClick={() => {
                setTransferForm({ recipientId: '', amount: '', note: '' })
                setTransferError('')
                setShowTransfer(true)
              }}
              icon={ArrowRightLeft}
            >
              Transfer Tokens
            </CommandButton>
          </div>
        }
      />

      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <MetricCard label="Token Balance" value={balance} icon={Coins} tone="blue" />
        <MetricCard label="Total Members" value={users.length} icon={Users} tone="purple" />
        <MetricCard label="Allocated Tokens" value={totalTransferred} icon={ArrowRightLeft} tone="amber" />
        <MetricCard label="Transaction Records" value={transactions.length} icon={Clock} tone="emerald" />
      </div>

      {/* Wallet Card Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-1">
          <div className="sl-tokens-hero-panel p-6 flex flex-col justify-center items-center">
            <WalletCard
              balance={balance}
              role="Super Admin"
              onTransfer={() => {
                setTransferForm({ recipientId: '', amount: '', note: '' })
                setTransferError('')
                setShowTransfer(true)
              }}
            />
          </div>
        </div>

        {/* Token Distribution Table */}
        <div className="lg:col-span-2">
          <SectionPanel
            title="Token Distribution"
            subtitle="Staff member balance allocations"
            icon={Coins}
            className="sl-directory-panel"
          >
            <div className="overflow-x-auto -mx-6 -mb-6 sl-scrollbar-metal">
              <table className="sl-table-3d">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2a3548]/30">
                  {loading ? (
                    Array.from({ length: 3 }).map((_, idx) => (
                      <tr key={idx} className="sl-table-row-3d">
                        <td colSpan={4} className="p-4">
                          <div className="shimmer h-4 w-full" />
                        </td>
                      </tr>
                    ))
                  ) : users.length === 0 ? (
                    <tr className="sl-table-row-3d">
                      <td colSpan={4} className="p-6 text-center text-xs text-slate-500 font-semibold">
                        No users mapped.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u._id} className="sl-table-row-3d">
                        <td>
                          <div className="flex items-center gap-3">
                            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 font-bold text-xs shadow-inner">
                              {(u.fullName || '?')[0].toUpperCase()}
                            </div>
                            <div>
                              <span className="font-semibold text-white block">
                                {u.fullName}
                              </span>
                              <span className="text-[10px] text-slate-500 font-semibold block">
                                {u.email}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={u.role} className="text-[9px] py-0.5" />
                        </td>
                        <td>
                          <StatusBadge status={u.isActive ? 'active' : 'inactive'} />
                        </td>
                        <td className="text-right">
                          <CommandButton
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setTransferForm({ recipientId: u._id, amount: '', note: '' })
                              setTransferError('')
                              setShowTransfer(true)
                            }}
                          >
                            Allocate
                          </CommandButton>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </SectionPanel>
        </div>
      </div>

      {/* Transaction History Section */}
      <SectionPanel
        title="Transaction Records"
        subtitle="Recent token allocation transactions"
        icon={Clock}
        className="sl-directory-panel"
      >
        <div className="overflow-x-auto -mx-6 -mb-6 sl-scrollbar-metal">
          <table className="sl-table-3d">
            <thead>
              <tr>
                <th>Date</th>
                <th>From</th>
                <th>To</th>
                <th>Amount</th>
                <th>Description Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a3548]/30">
              {transactions.length === 0 ? (
                <tr className="sl-table-row-3d">
                  <td colSpan={5} className="p-12 text-center">
                    <div className="w-12 h-12 rounded-xl bg-slate-900 text-slate-500 border border-slate-800 flex items-center justify-center mx-auto mb-3">
                      <Coins size={20} />
                    </div>
                    <h5 className="text-xs font-bold text-slate-300">No Transactions</h5>
                    <p className="text-[11px] text-slate-500 font-semibold mt-1">
                      Token movements will populate here once transactions process.
                    </p>
                  </td>
                </tr>
              ) : (
                transactions.map((tx, idx) => (
                  <tr key={tx._id || idx} className="sl-table-row-3d">
                    <td className="text-xs font-semibold text-slate-400">
                      {tx.createdAt ? new Date(tx.createdAt).toLocaleDateString() : 'N/A'}
                    </td>
                    <td className="text-sm font-semibold text-slate-300">
                      {tx.from?.fullName || 'System Hub'}
                    </td>
                    <td className="text-sm font-semibold text-slate-300">
                      {tx.to?.fullName || 'Unknown Node'}
                    </td>
                    <td className="text-sm font-bold text-indigo-400">
                      +{tx.amount} tokens
                    </td>
                    <td className="text-xs text-slate-400 font-semibold">
                      {tx.note || 'Allocation transfer'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SectionPanel>

      {/* Transfer Tokens Modal */}
      {showTransfer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in"
          onClick={() => setShowTransfer(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#121826] border border-[#2a3548] shadow-2xl p-6 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <ArrowRightLeft className="text-indigo-400" size={18} /> Transfer Tokens
              </h3>
              <button
                type="button"
                onClick={() => setShowTransfer(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleTransferSubmit} noValidate className="space-y-4">
              {transferError && (
                <div role="alert" className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-rose-500/20 bg-rose-500/10 animate-fade-in">
                  <div className="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 bg-rose-500" />
                  <p className="text-xs sm:text-sm text-rose-400 font-semibold">{transferError}</p>
                </div>
              )}
              <div className="space-y-1">
                <label htmlFor="token-recipient" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Recipient User *
                </label>
                <select
                  id="token-recipient"
                  required
                  value={transferForm.recipientId}
                  onChange={(e) => setTransferForm({ ...transferForm, recipientId: e.target.value })}
                  className="premium-input bg-[#0a0e17] border-[#2a3548] text-white focus:border-[#2f80ed] cursor-pointer"
                  disabled={transferLoading}
                >
                  <option value="">Select receiver...</option>
                  {users.map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.fullName} ({ROLE_LABELS[u.role] || u.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="token-amount" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Token Amount *
                </label>
                <input
                  id="token-amount"
                  type="number"
                  required
                  min="1"
                  placeholder="e.g. 50"
                  value={transferForm.amount}
                  onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })}
                  className="premium-input bg-[#0a0e17] border-[#2a3548] text-white focus:border-[#2f80ed]"
                  data-testid="transfer-amount"
                  disabled={transferLoading}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="token-note" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Transaction Note
                </label>
                <input
                  id="token-note"
                  type="text"
                  placeholder="e.g. Distributor allocation"
                  value={transferForm.note}
                  onChange={(e) => setTransferForm({ ...transferForm, note: e.target.value })}
                  className="premium-input bg-[#0a0e17] border-[#2a3548] text-white focus:border-[#2f80ed]"
                  disabled={transferLoading}
                />
              </div>

              <div className="flex gap-3 mt-6">
                <CommandButton
                  variant="ghost"
                  size="md"
                  onClick={() => setShowTransfer(false)}
                  className="flex-1"
                  disabled={transferLoading}
                >
                  Cancel
                </CommandButton>
                <CommandButton
                  type="submit"
                  variant="primary"
                  size="md"
                  data-testid="transfer-submit"
                  className="flex-1"
                  loading={transferLoading}
                  disabled={transferLoading}
                >
                  Confirm Transfer
                </CommandButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

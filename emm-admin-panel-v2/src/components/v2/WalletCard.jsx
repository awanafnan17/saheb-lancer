import React from 'react'
import { Coins, Plus, ArrowUpRight, Wifi } from 'lucide-react'
import CommandButton from './CommandButton.jsx'

export default function WalletCard({
  balance = 0,
  role = 'Agent',
  onMint,
  onTransfer,
  className = '',
}) {
  return (
    <div
      className={`fintech-card flex flex-col justify-between h-56 w-full max-w-sm p-6 select-none ${className}`}
    >
      {/* Metallic shine reflection effect */}
      <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.03] to-transparent pointer-events-none" />
      <div className="absolute -top-24 -right-24 w-48 h-48 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
      
      {/* Card Header */}
      <div className="flex items-start justify-between z-10">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-white/5 border border-white/10 text-indigo-400 backdrop-blur-md">
            <Coins size={18} />
          </div>
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-white block">
              Saheb Pay
            </span>
            <span className="text-[8px] font-bold text-slate-500 tracking-wider block">
              SECURELOCK NETWORK
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-slate-400">
          <Wifi size={14} className="rotate-90 opacity-60" />
          <span className="text-[9px] font-extrabold uppercase tracking-widest bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-2.5 py-0.5 rounded-full">
            {role}
          </span>
        </div>
      </div>

      {/* Gold Smart Chip & Contactless */}
      <div className="flex items-center justify-between my-2 z-10">
        <div className="card-chip shadow-lg shadow-amber-600/10" />
      </div>

      {/* Balance display */}
      <div className="z-10">
        <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
          Available Token Assets
        </span>
        <div className="flex items-baseline gap-2 mt-0.5">
          <h2 className="text-3xl font-black text-white tracking-tight">
            {(balance || 0).toLocaleString()}
          </h2>
          <span className="text-[10px] text-indigo-400 font-extrabold tracking-wider uppercase bg-indigo-500/15 border border-indigo-500/20 px-2 py-0.5 rounded">
            Tokens
          </span>
        </div>
      </div>

      {/* Card Footer: Mock Numbers and Actions */}
      <div className="flex items-end justify-between mt-4 pt-4 border-t border-white/5 z-10">
        <div className="font-mono text-[10px] text-slate-500 tracking-wider">
          CARD ID: **** **** **** 8820
        </div>
        <div className="flex items-center gap-2">
          {onMint && (
            <button
              onClick={onMint}
              className="flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 hover:border-emerald-500/30 transition-all cursor-pointer"
            >
              <Plus size={10} />
              <span>Mint</span>
            </button>
          )}
          {onTransfer && (
            <button
              onClick={onTransfer}
              className="flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider text-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 hover:border-indigo-500/30 transition-all cursor-pointer"
            >
              <ArrowUpRight size={10} />
              <span>Send</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}


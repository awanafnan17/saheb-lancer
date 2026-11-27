import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Mail, Lock, Eye, EyeOff, Shield, ArrowRight } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext.jsx'
import CommandButton from '../components/v2/CommandButton.jsx'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(false)
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (isLoading) return
    setError('')

    const trimmedEmail = email.trim()
    const trimmedPassword = password.trim()

    if (!trimmedEmail || !trimmedPassword) {
      setError('Please enter both email and password.')
      return
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(trimmedEmail)) {
      setError('Please enter a valid email address.')
      return
    }

    setIsLoading(true)
    try {
      await login(trimmedEmail, trimmedPassword)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Login failed. Please check your credentials.'
      setError(msg)
    } finally {
      setIsLoading(false)
    }
  }


  return (
    <div className="sl-recovery-login-shell">
      {/* Background division details */}
      <div className="absolute inset-0 pointer-events-none opacity-[0.03]">
        <div className="absolute inset-0" style={{ backgroundImage: 'radial-gradient(var(--sl-border-metal) 1px, transparent 1px)', backgroundSize: '24px 24px' }} />
      </div>

      <div className="sl-recovery-login-grid">
        {/* Left Side: Identity & Capabilities Panel */}
        <div className="sl-recovery-login-identity">
          <div className="space-y-8 max-w-lg mx-auto lg:mx-0">
            {/* Header branding */}
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center rounded-xl bg-blue-500/10 border border-blue-500/20 w-11 h-11 shadow-[0_0_15px_rgba(59,130,246,0.1)]">
                <Shield size={22} className="text-[var(--sl-command-blue)]" />
              </div>
              <span className="text-sm font-black uppercase tracking-widest text-white font-sans">
                SecureLock Network
              </span>
            </div>

            {/* Title & Status Indicator */}
            <div className="space-y-4">
              <div>
                <span className="px-3 py-1 text-[10px] font-bold tracking-widest uppercase rounded bg-black/40 border border-white/5 inline-flex items-center gap-2 text-slate-400">
                  <span className="w-2 h-2 rounded-full bg-[var(--sl-success)] animate-pulse shadow-[0_0_8px_var(--sl-success)]" />
                  Secure Access Console
                </span>
              </div>
              <h1 className="text-3xl font-black text-white tracking-tight uppercase font-sans">
                Saheb SecureLock Command
              </h1>
              <p className="text-sm text-[var(--sl-text-muted)] font-medium leading-relaxed">
                Device Finance Locker & Fleet Control Platform
              </p>
            </div>

            {/* Divider */}
            <hr className="sl-inset-divider" />

            {/* Operator Capabilities List */}
            <div className="space-y-4">
              <h2 className="text-[10px] font-bold text-[var(--sl-text-muted)] uppercase tracking-wider">
                Platform Access Rules
              </h2>
              
              <div className="sl-recovery-login-capability">
                <div className="flex items-center justify-center w-8 h-8 rounded bg-blue-500/10 border border-blue-500/20 text-[var(--sl-command-blue)] flex-shrink-0">
                  <Shield size={16} />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">Fleet Lock Control</h3>
                  <p className="text-[10px] text-[var(--sl-text-muted)] mt-0.5 font-semibold">Restrict or restore device operations remotely.</p>
                </div>
              </div>

              <div className="sl-recovery-login-capability">
                <div className="flex items-center justify-center w-8 h-8 rounded bg-blue-500/10 border border-blue-500/20 text-[var(--sl-command-blue)] flex-shrink-0">
                  <Shield size={16} />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">Agent Hierarchy Access</h3>
                  <p className="text-[10px] text-[var(--sl-text-muted)] mt-0.5 font-semibold">Monitor downline allocations and permissions.</p>
                </div>
              </div>

              <div className="sl-recovery-login-capability">
                <div className="flex items-center justify-center w-8 h-8 rounded bg-blue-500/10 border border-blue-500/20 text-[var(--sl-command-blue)] flex-shrink-0">
                  <Shield size={16} />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">Secure Token Operations</h3>
                  <p className="text-[10px] text-[var(--sl-text-muted)] mt-0.5 font-semibold">Allocate and audit finance platform assets.</p>
                </div>
              </div>

              <div className="sl-recovery-login-capability">
                <div className="flex items-center justify-center w-8 h-8 rounded bg-blue-500/10 border border-blue-500/20 text-[var(--sl-command-blue)] flex-shrink-0">
                  <Shield size={16} />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">Device Finance Enforcement</h3>
                  <p className="text-[10px] text-[var(--sl-text-muted)] mt-0.5 font-semibold">Automated hardware-level lock policies.</p>
                </div>
              </div>
            </div>

            {/* Bottom Status strip */}
            <div className="pt-4">
              <div className="p-3 bg-black/45 border border-white/5 rounded-xl font-mono text-[9px] text-[var(--sl-text-muted)] font-semibold flex items-center justify-between tracking-wide uppercase shadow-[inset_0_2px_8px_rgba(0,0,0,0.5)]">
                <span>Local console view</span>
                <span>Current API response access</span>
                <span className="text-emerald-400">SecureLock operator access</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side: Login Operator Console Panel */}
        <div className="sl-recovery-login-console">
          <div className="sl-recovery-login-panel">
            {/* Heading */}
            <div className="mb-6">
              <h2 className="text-lg font-black text-white uppercase tracking-wider">
                Authorized Operator Login
              </h2>
              <p className="text-xs text-[var(--sl-text-muted)] mt-1 font-medium">
                Sign in to access the SecureLock command console.
              </p>
            </div>

            {/* Divider */}
            <hr className="sl-inset-divider mb-6" />

            {/* Form */}
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {/* Email Input */}
              <div className="space-y-2">
                <label
                  htmlFor="login-email"
                  className="block text-[10px] font-bold text-[var(--sl-text-muted)] uppercase tracking-wider"
                >
                  Operator Email Address
                </label>
                <div className="relative">
                  <input
                    id="login-email"
                    type="email"
                    placeholder="admin@emm.local"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    autoFocus
                    required
                    className="sl-login-field"
                  />
                  <Mail 
                    size={16} 
                    className="absolute text-slate-400 pointer-events-none" 
                    style={{ left: '18px', top: '50%', transform: 'translateY(-50%)' }} 
                  />
                </div>
              </div>

              {/* Password Input */}
              <div className="space-y-2">
                <label
                  htmlFor="login-password"
                  className="block text-[10px] font-bold text-[var(--sl-text-muted)] uppercase tracking-wider"
                >
                  Console Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                    className="sl-login-field"
                  />
                  <Lock 
                    size={16} 
                    className="absolute text-slate-400 pointer-events-none" 
                    style={{ left: '18px', top: '50%', transform: 'translateY(-50%)' }} 
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute p-2 text-slate-400 hover:text-white transition-colors cursor-pointer flex items-center justify-center outline-none focus-visible:ring-1 focus-visible:ring-[var(--sl-gold)] rounded"
                    style={{ right: '16px', top: '50%', transform: 'translateY(-50%)' }}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {/* Remember checkbox */}
              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="w-4 h-4 rounded border-[var(--sl-border-metal)] bg-[var(--sl-surface-recessed)] text-[var(--sl-command-blue)] focus:ring-[var(--sl-command-blue)]/20 accent-[var(--sl-command-blue)]"
                    id="remember-me"
                  />
                  <span className="text-xs text-[var(--sl-text-muted)] font-bold hover:text-white transition-colors uppercase tracking-wider">
                    Remember this session
                  </span>
                </label>
              </div>

              {/* Error Message */}
              <div
                id="login-error-alert"
                role="alert"
                aria-live="polite"
                className={`sl-login-alert transition-all duration-200 ${
                  error ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1 pointer-events-none select-none'
                }`}
                style={{ 
                  minHeight: '46px',
                  visibility: error ? 'visible' : 'hidden'
                }}
              >
                {error && (
                  <>
                    <div className="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 bg-[var(--sl-danger)]" />
                    <p className="text-xs sm:text-sm text-red-300 font-semibold">{error}</p>
                  </>
                )}
              </div>

              {/* Submit Action */}
              <CommandButton
                type="submit"
                loading={isLoading}
                className="w-full text-xs font-bold uppercase tracking-widest py-3.5 sl-3d-button-primary"
                icon={ArrowRight}
              >
                Sign In
              </CommandButton>
            </form>

            {/* Footer */}
            <div className="mt-6 pt-5 border-t border-[var(--sl-border-metal)] text-center">
              <p className="text-[9px] text-[var(--sl-text-muted)] font-semibold leading-relaxed uppercase tracking-widest">
                Protected by enterprise-grade security.
                <br />
                &copy; {new Date().getFullYear()} Saheb SecureLock. All rights reserved.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

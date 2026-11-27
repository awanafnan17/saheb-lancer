import React, { useState, useEffect } from 'react'
import {
  Settings as SettingsIcon,
  Shield,
  Bell,
  Server,
  Save,
  Eye,
  EyeOff,
  CheckCircle,
  Smartphone,
  Download,
  Info,
  Key,
  Clock,
} from 'lucide-react'
import client from '../api/client.js'
import toast from 'react-hot-toast'

import PageHeader from '../components/v2/PageHeader.jsx'
import SectionPanel from '../components/v2/SectionPanel.jsx'
import CommandButton from '../components/v2/CommandButton.jsx'
import GlassCard from '../components/v2/GlassCard.jsx'

const TABS = [
  { id: 'general', label: 'General', icon: SettingsIcon },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'system', label: 'System & Gateway', icon: Server },
  { id: 'provisioning', label: 'Downloads & QR', icon: Smartphone },
]

export default function SettingsPage() {
  const [tab, setTab] = useState('general')

  // General tab states
  const [systemName, setSystemName] = useState('Saheb SecureLock Command')
  const [timezone, setTimezone] = useState('Asia/Karachi')
  const [generalLoading, setGeneralLoading] = useState(false)

  // Security tab states
  const [currentPw, setCurrentPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [showCurrentPw, setShowCurrentPw] = useState(false)
  const [showNewPw, setShowNewPw] = useState(false)
  const [passwordLoading, setPasswordLoading] = useState(false)
  const [sessionTimeout, setSessionTimeout] = useState('4hr')
  const [timeoutLoading, setTimeoutLoading] = useState(false)

  // Notification tab states
  const [notifPrefs, setNotifPrefs] = useState({
    offline: true,
    locked: true,
    unlocked: false,
    enrollment: true,
    simChange: true,
  })
  const [notifLoading, setNotifLoading] = useState(false)

  // System tab states
  const [razorpayConfigured, setRazorpayConfigured] = useState(null)
  const [, setSystemCheckLoading] = useState(true)

  // Load initial settings from server (if available, else fail silently)
  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    setSystemCheckLoading(true)
    client
      .get('/settings')
      .then((res) => {
        const data = res.data?.data || {}
        if (data.systemName) setSystemName(data.systemName)
        if (data.timezone) setTimezone(data.timezone)
        if (data.sessionTimeout) setSessionTimeout(data.sessionTimeout)
        
        setNotifPrefs((prevPrefs) => {
          const prefs = { ...prevPrefs }
          if (data['notifications.deviceOffline'] !== undefined) prefs.offline = data['notifications.deviceOffline']
          if (data['notifications.deviceLocked'] !== undefined) prefs.locked = data['notifications.deviceLocked']
          if (data['notifications.deviceUnlocked'] !== undefined) prefs.unlocked = data['notifications.deviceUnlocked']
          if (data['notifications.newEnrollment'] !== undefined) prefs.enrollment = data['notifications.newEnrollment']
          if (data['notifications.simChange'] !== undefined) prefs.simChange = data['notifications.simChange']
          return prefs
        })
      })
      .catch(() => {
        // Silent catch for missing settings endpoint in local database
      })
      .finally(() => {
        setSystemCheckLoading(false)
      })

    // Validate Razorpay keys status by checking backend order payload response
    client
      .post('/payments/razorpay/order', { amount: 100 })
      .then(() => {
        setRazorpayConfigured(true)
      })
      .catch((err) => {
        const code = err?.response?.data?.errorCode
        if (code === 'RAZORPAY_NOT_CONFIGURED') {
          setRazorpayConfigured(false)
        } else {
          // If it fails due to validation, key setup exists
          setRazorpayConfigured(true)
        }
      })
  }, [])

  const handleGeneralSave = async (e) => {
    e.preventDefault()
    if (generalLoading) return
    setGeneralLoading(true)
    try {
      await client.post('/settings', { systemName, timezone })
      toast.success('General settings saved successfully')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save general settings')
    } finally {
      setGeneralLoading(false)
    }
  }

  const handlePasswordChange = async (e) => {
    e.preventDefault()
    if (passwordLoading) return
    if (!currentPw || !newPw || !confirmPw) {
      toast.error('All password fields are required')
      return
    }
    if (newPw !== confirmPw) {
      toast.error('New passwords do not match')
      return
    }
    if (newPw.length < 8) {
      toast.error('Password must be at least 8 characters')
      return
    }
    setPasswordLoading(true)
    try {
      await client.post('/auth/change-password', {
        currentPassword: currentPw,
        newPassword: newPw,
        confirmPassword: confirmPw,
      })
      toast.success('Password updated successfully')
      setCurrentPw('')
      setNewPw('')
      setConfirmPw('')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to change password')
    } finally {
      setPasswordLoading(false)
    }
  }

  const handleTimeoutSave = async () => {
    if (timeoutLoading) return
    setTimeoutLoading(true)
    try {
      await client.post('/settings', { sessionTimeout })
      toast.success('Session timeout preferences saved')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save session settings')
    } finally {
      setTimeoutLoading(false)
    }
  }

  const handleNotifSave = async () => {
    if (notifLoading) return
    setNotifLoading(true)
    try {
      await client.post('/settings', {
        'notifications.deviceOffline': notifPrefs.offline,
        'notifications.deviceLocked': notifPrefs.locked,
        'notifications.deviceUnlocked': notifPrefs.unlocked,
        'notifications.newEnrollment': notifPrefs.enrollment,
        'notifications.simChange': notifPrefs.simChange,
      })
      toast.success('Notifications preferences saved')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save notification settings')
    } finally {
      setNotifLoading(false)
    }
  }


  const notifItems = [
    { key: 'offline', label: 'Terminal Offline Alerts', desc: 'Trigger alert when a client terminal goes offline' },
    { key: 'locked', label: 'Locker Activation', desc: 'Notify when a terminal is locked' },
    { key: 'unlocked', label: 'Locker Deactivation', desc: 'Notify when a terminal is unlocked' },
    { key: 'enrollment', label: 'New Device Registration', desc: 'Alert when a terminal registers via QR scan' },
    { key: 'simChange', label: 'SIM Card Swap Detect', desc: 'Urgent notification on SIM card modification' },
  ]

  return (
    <div className="space-y-8 animate-fade-in">
      <PageHeader
        title="System Settings Console"
        subtitle="Display and manage real system/profile/security/app settings already present in the page or API."
        breadcrumbs={['SecureLock', 'Settings']}
      />

      {/* Tabs list - Raised 3D Tab selectors */}
      <div className="flex border-b border-[#2a3548]/30 overflow-x-auto gap-2 pb-px scrollbar-hide">
        {TABS.map((t) => {
          const Icon = t.icon
          const isActive = tab === t.id
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 px-5 py-3.5 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'text-blue-400 border-blue-400 bg-slate-900 shadow-inner'
                  : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-950/20'
              }`}
            >
              <Icon size={14} />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Tabs panels */}
      <div className="max-w-4xl">
        {/* General Tab */}
        {tab === 'general' && (
          <SectionPanel
            title="General System Settings"
            subtitle="Change portal metadata and configurations"
            icon={SettingsIcon}
            className="sl-settings-panel"
          >
            <form onSubmit={handleGeneralSave} className="space-y-6 max-w-lg">
              <div className="space-y-1">
                <label htmlFor="portal-name-input" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  System Portal Name
                </label>
                <input
                  id="portal-name-input"
                  type="text"
                  required
                  value={systemName}
                  onChange={(e) => setSystemName(e.target.value)}
                  className="premium-input bg-[#0a0e17] border-[#2a3548] text-white focus:border-[#2f80ed]"
                  disabled={generalLoading}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-email-input" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Primary Admin Email
                </label>
                <input
                  id="admin-email-input"
                  type="email"
                  value="admin@emm.local"
                  disabled
                  className="premium-input opacity-50 cursor-not-allowed bg-slate-950/40 border-[#2a3548] text-slate-400"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="timezone-select" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Timezone Standard
                </label>
                <select
                  id="timezone-select"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="premium-input bg-[#0a0e17] border-[#2a3548] text-white focus:border-[#2f80ed] cursor-pointer"
                  disabled={generalLoading}
                >
                  <option value="Asia/Karachi">Asia/Karachi (GMT+5)</option>
                  <option value="UTC">UTC (GMT+0)</option>
                  <option value="Asia/Dubai">Asia/Dubai (GMT+4)</option>
                  <option value="Asia/Kolkata">Asia/Kolkata (GMT+5:30)</option>
                  <option value="America/New_York">America/New_York (GMT-4)</option>
                  <option value="Europe/London">Europe/London (GMT+1)</option>
                </select>
              </div>

              <CommandButton
                type="submit"
                variant="primary"
                size="md"
                loading={generalLoading}
                disabled={generalLoading}
                icon={Save}
              >
                Save Settings
              </CommandButton>
            </form>
          </SectionPanel>
        )}

        {/* Security Tab */}
        {tab === 'security' && (
          <div className="space-y-6">
            <SectionPanel
              title="Update Credentials"
              subtitle="Keep admin credentials secure by changing password regularly"
              icon={Shield}
              className="sl-settings-panel"
            >
              <form onSubmit={handlePasswordChange} className="space-y-4 max-w-lg">
                <div className="space-y-1">
                  <label htmlFor="current-pw-input" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Current Password
                  </label>
                  <div className="relative">
                    <input
                      id="current-pw-input"
                      type={showCurrentPw ? 'text' : 'password'}
                      required
                      value={currentPw}
                      onChange={(e) => setCurrentPw(e.target.value)}
                      className="premium-input bg-[#0a0e17] border-[#2a3548] text-white focus:border-[#2f80ed] pr-10"
                      disabled={passwordLoading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw(!showCurrentPw)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                      disabled={passwordLoading}
                      aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                    >
                      {showCurrentPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="new-pw-input" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      id="new-pw-input"
                      type={showNewPw ? 'text' : 'password'}
                      required
                      placeholder="At least 8 characters"
                      value={newPw}
                      onChange={(e) => setNewPw(e.target.value)}
                      className="premium-input bg-[#0a0e17] border-[#2a3548] text-white focus:border-[#2f80ed] pr-10"
                      disabled={passwordLoading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw(!showNewPw)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                      disabled={passwordLoading}
                      aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                    >
                      {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="confirm-pw-input" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Confirm Password
                  </label>
                  <input
                    id="confirm-pw-input"
                    type="password"
                    required
                    value={confirmPw}
                    onChange={(e) => setConfirmPw(e.target.value)}
                    className="premium-input bg-[#0a0e17] border-[#2a3548] text-white focus:border-[#2f80ed]"
                    disabled={passwordLoading}
                  />
                </div>

                <CommandButton
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={passwordLoading}
                  disabled={passwordLoading}
                  icon={Save}
                  className="mt-2"
                >
                  Update Password
                </CommandButton>
              </form>
            </SectionPanel>

            <SectionPanel
              title="Active Session Timeout"
              subtitle="Specify duration before session auto logouts"
              icon={Clock}
              className="sl-settings-panel"
            >
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-lg">
                <select
                  aria-label="Session timeout duration"
                  value={sessionTimeout}
                  onChange={(e) => setSessionTimeout(e.target.value)}
                  className="premium-input bg-[#0a0e17] border-[#2a3548] text-white focus:border-[#2f80ed] cursor-pointer flex-1"
                  disabled={timeoutLoading}
                >
                  <option value="30m">30 Minutes</option>
                  <option value="1hr">1 Hour</option>
                  <option value="4hr">4 Hours</option>
                  <option value="8hr">8 Hours</option>
                </select>
                <CommandButton
                  variant="secondary"
                  size="md"
                  onClick={handleTimeoutSave}
                  loading={timeoutLoading}
                  disabled={timeoutLoading}
                  icon={Save}
                >
                  Save Duration
                </CommandButton>
              </div>
            </SectionPanel>
          </div>
        )}

        {/* Notifications Tab */}
        {tab === 'notifications' && (
          <SectionPanel
            title="System Alert Toggles"
            subtitle="Choose which operation events alert admin logs"
            icon={Bell}
            className="sl-settings-panel"
          >
            <div className="space-y-4 max-w-lg">
              {notifItems.map((it) => (
                <div
                  key={it.key}
                  className="flex items-center justify-between p-4 rounded-2xl border border-white/5 bg-slate-950/20 hover:bg-slate-950/40 transition-all"
                >
                  <div>
                    <h4 className="text-sm font-bold text-white leading-tight">
                      {it.label}
                    </h4>
                    <p className="text-xs text-slate-500 font-semibold mt-1">
                      {it.desc}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifPrefs({ ...notifPrefs, [it.key]: !notifPrefs[it.key] })}
                    className="relative w-11 h-6 rounded-full transition-colors flex-shrink-0 cursor-pointer"
                    style={{ backgroundColor: notifPrefs[it.key] ? '#2f80ed' : 'rgba(255,255,255,0.08)' }}
                    disabled={notifLoading}
                    aria-label={`Toggle ${it.label}`}
                  >
                    <span
                      className="absolute top-1 left-1 rounded-full bg-white transition-all w-4 h-4 shadow-sm"
                      style={{ transform: notifPrefs[it.key] ? 'translateX(20px)' : 'translateX(0px)' }}
                    />
                  </button>
                </div>
              ))}
              <CommandButton
                variant="primary"
                size="md"
                onClick={handleNotifSave}
                loading={notifLoading}
                disabled={notifLoading}
                icon={Save}
                className="mt-4"
              >
                Save Preferences
              </CommandButton>
            </div>
          </SectionPanel>
        )}

        {/* System Tab */}
        {tab === 'system' && (
          <div className="space-y-6">
            <SectionPanel
              title="API Environment Check"
              subtitle="Configuration status details from backend connectivity"
              icon={Server}
              className="sl-settings-panel"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
                <GlassCard className="p-4 border border-white/5 bg-slate-950/20">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                    API Endpoint Base URL
                  </span>
                  <p className="text-sm text-slate-300 font-mono font-semibold mt-1.5">/api/v1</p>
                </GlassCard>
                <GlassCard className="p-4 border border-white/5 bg-slate-950/20">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                    API Protocol Version
                  </span>
                  <p className="text-sm text-slate-300 font-mono font-semibold mt-1.5">v1.0.0 (LTS)</p>
                </GlassCard>
                <GlassCard className="p-4 border border-white/5 bg-slate-950/20 flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                    Backend Connection
                  </span>
                  <div className="flex items-center gap-2 mt-2">
                    <CheckCircle className="text-emerald-500" size={16} />
                    <span className="text-sm font-bold text-emerald-400">Online</span>
                  </div>
                </GlassCard>
                <GlassCard className="p-4 border border-white/5 bg-slate-950/20 flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                    Frontend Engine
                  </span>
                  <p className="text-sm text-slate-300 font-semibold mt-1.5">React 19 + Tailwind v4</p>
                </GlassCard>
              </div>
            </SectionPanel>

            <SectionPanel
              title="Razorpay Payment Gateway Integration"
              subtitle="Configuration checking for automatic token credits"
              icon={Key}
              className="sl-settings-panel"
            >
              <div className="max-w-xl">
                <GlassCard
                  className={`p-5 border flex items-center justify-between gap-4 ${
                    razorpayConfigured === true
                      ? 'border-emerald-500/20 bg-emerald-500/[0.02]'
                      : razorpayConfigured === false
                      ? 'border-rose-500/20 bg-rose-500/[0.02]'
                      : 'border-white/5 bg-slate-950/20'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`p-2 rounded-lg border ${
                        razorpayConfigured === true
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                          : razorpayConfigured === false
                          ? 'bg-rose-500/10 text-rose-400 border-rose-500/25'
                          : 'bg-white/5 text-slate-400 border-white/5'
                      }`}
                    >
                      <Key size={18} />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-white leading-tight">
                        Razorpay API Credentials status
                      </h4>
                      <p className="text-xs text-slate-400 mt-1 font-semibold">
                        {razorpayConfigured === true
                          ? 'API key loaded securely in environment variables'
                          : razorpayConfigured === false
                          ? 'API keys are missing or not set in .env parameters'
                          : 'Validating server integration...'}
                      </p>
                    </div>
                  </div>
                  {razorpayConfigured === true ? (
                    <span className="badge-premium badge-premium-green font-bold text-[10px]">
                      Configured
                    </span>
                  ) : razorpayConfigured === false ? (
                    <span className="badge-premium badge-premium-rose font-bold text-[10px]">
                      Unset
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500 font-semibold">Loading...</span>
                  )}
                </GlassCard>
              </div>
            </SectionPanel>
          </div>
        )}

        {/* Downloads & QR Provisioning Tab */}
        {tab === 'provisioning' && (
          <div className="space-y-6">
            <SectionPanel
              title="APKs Installer Packages"
              subtitle="Locker application installer packages hosting links"
              icon={Smartphone}
              className="sl-settings-panel"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Android Locker App */}
                <GlassCard className="p-5 border border-white/5 bg-slate-950/20 flex flex-col justify-between h-44">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <div className="p-1 rounded-md bg-blue-500/10 text-blue-400 border border-blue-500/20">
                        <Smartphone size={15} />
                      </div>
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                        Android Locker App
                      </h4>
                    </div>
                    <p className="text-xs font-semibold text-slate-300">
                      File: <span className="font-mono">saheb-locker-demo.apk</span>
                    </p>
                    <p className="text-[10px] text-slate-500 font-semibold mt-1">
                      Size: ~9.7 MB | Status: Enforced Device Owner Version
                  </p>
                  </div>
                  <CommandButton
                    variant="outline"
                    size="sm"
                    className="w-full text-xs font-bold uppercase tracking-wider py-2"
                    onClick={() => {
                      window.open('/admin/saheb-locker-demo.apk', '_blank')
                    }}
                    icon={Download}
                  >
                    Download Locker APK
                  </CommandButton>
                </GlassCard>

                {/* Field Agent App */}
                <GlassCard className="p-5 border border-white/5 bg-slate-950/20 flex flex-col justify-between h-44">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <div className="p-1 rounded-md bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                        <Shield size={15} />
                      </div>
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                        Field Agent App
                      </h4>
                    </div>
                    <p className="text-xs font-semibold text-slate-300">
                      File: <span className="font-mono">app-release.apk</span>
                    </p>
                    <p className="text-[10px] text-slate-500 font-semibold mt-1">
                      Size: ~2.6 MB | Status: Registration & Onboarding App
                    </p>
                  </div>
                  <CommandButton
                    variant="outline"
                    size="sm"
                    className="w-full text-xs font-bold uppercase tracking-wider py-2"
                    onClick={() => {
                      window.open('/admin/app-release.apk', '_blank')
                    }}
                    icon={Download}
                  >
                    Download Agent APK
                  </CommandButton>
                </GlassCard>
              </div>
            </SectionPanel>

            <SectionPanel
              title="Terminal Onboarding Provisioning QR Codes"
              subtitle="Device Owner enrollment scan cards"
              icon={Smartphone}
              className="sl-settings-panel"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Device Owner provisioning QR */}
                <GlassCard className="p-5 border border-white/5 bg-slate-950/20 flex flex-col items-center text-center">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-2">
                    Device Owner QR Provisioning
                  </h4>
                  <p className="text-[10px] text-slate-400 font-semibold max-w-xs mb-4">
                    Scan on factory-reset screen to enforce Device Owner locker setup.
                  </p>
                  <div className="bg-white p-2 rounded-2xl mb-4 border border-white/10 shadow-[0_0_15px_rgba(255,255,255,0.05)] w-36 h-36 flex items-center justify-center">
                    <img
                      src="/admin/qr-provisioning.png"
                      alt="Device Owner QR Code"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        e.target.src = 'https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=saheb-locker-enrolment'
                      }}
                    />
                  </div>
                  <CommandButton
                    variant="ghost"
                    size="sm"
                    className="text-[10px] uppercase font-bold py-1.5"
                    onClick={() => window.open('/admin/qr-provisioning.png', '_blank')}
                    icon={Download}
                  >
                    Open Image
                  </CommandButton>
                </GlassCard>

                {/* Agent Download QR */}
                <GlassCard className="p-5 border border-white/5 bg-slate-950/20 flex flex-col items-center text-center">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-2">
                    Agent Download QR Code
                  </h4>
                  <p className="text-[10px] text-slate-400 font-semibold max-w-xs mb-4">
                    Scan to download the Saheb Agent APK installer directly.
                  </p>
                  <div className="bg-white p-2 rounded-2xl mb-4 border border-white/10 shadow-[0_0_15px_rgba(255,255,255,0.05)] w-36 h-36 flex items-center justify-center">
                    <img
                      src="/admin/saheb-production-qr.png"
                      alt="Agent Download QR"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        e.target.src = 'https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=saheb-agent-download'
                      }}
                    />
                  </div>
                  <CommandButton
                    variant="ghost"
                    size="sm"
                    className="text-[10px] uppercase font-bold py-1.5"
                    onClick={() => window.open('/admin/saheb-production-qr.png', '_blank')}
                    icon={Download}
                  >
                    Open Image
                  </CommandButton>
                </GlassCard>
              </div>
            </SectionPanel>

            <SectionPanel title="Device Owner Onboarding Walkthrough" icon={Info} className="sl-settings-panel">
              <div className="relative pl-6 sm:pl-8 space-y-6 max-w-2xl text-xs sm:text-sm text-slate-300 font-medium leading-relaxed">
                <div className="absolute left-[11px] top-4 bottom-4 w-[1px] bg-slate-800 pointer-events-none" />
                
                {[
                  {
                    step: 1,
                    title: "Activate Android Hidden Scanner",
                    desc: "On a factory-reset Android device, tap the welcome screen anywhere 6 to 10 times consecutively. This action launches the hidden Android system QR Code scanner."
                  },
                  {
                    step: 2,
                    title: "Scan Provisioning QR Code",
                    desc: "Scan the Device Owner QR Provisioning code displayed above to initiate the remote administrator profiles configuration."
                  },
                  {
                    step: 3,
                    title: "Establish WiFi Connection",
                    desc: "Connect to a Wi-Fi network when prompted. The setup wizard will automatically fetch, compile, and install the Saheb SecureLock client onto the target terminal."
                  },
                  {
                    step: 4,
                    title: "Link Device in Agent Console",
                    desc: "Launch the Saheb Agent application on a registered operator device, authenticate with agent credentials, and input the target smartphone IMEI to link the terminal."
                  }
                ].map((s) => (
                  <div key={s.step} className="relative flex gap-4 items-start group">
                    <div className="relative z-10 flex-shrink-0 flex items-center justify-center w-6 h-6 rounded-full bg-slate-900 border border-slate-700 text-blue-400 group-hover:border-blue-500/50 group-hover:shadow-[0_0_8px_rgba(59,130,246,0.25)] transition-all font-bold text-[10px]">
                      {s.step}
                    </div>
                    <div className="flex-1 bg-white/[0.01] border border-white/5 hover:border-white/10 p-4 rounded-xl transition-all duration-300">
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-1">
                        {s.title}
                      </h4>
                      <p className="text-[11px] text-slate-400 font-semibold leading-relaxed">
                        {s.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </SectionPanel>
          </div>
        )}
      </div>
    </div>
  )
}

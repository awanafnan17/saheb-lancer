/* eslint-disable react-hooks/set-state-in-effect */
import React, { useState, useEffect } from 'react'
import { X, AlertTriangle } from 'lucide-react'
import CommandButton from './CommandButton.jsx'

export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = 'Are you sure?',
  message = 'This action cannot be undone.',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  loading = false,
  danger = false,
  requireTextInput = '',
  showReasonInput = false,
  reasonPlaceholder = 'e.g. Payment overdue',
  className = '',
  style = {},
  ...props
}) {
  const [inputText, setInputText] = useState('')
  const [reasonText, setReasonText] = useState('')

  useEffect(() => {
    if (open) {
      setInputText('')
      setReasonText('')
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleEsc = (e) => e.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', handleEsc)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', handleEsc)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  if (!open) return null

  const isConfirmedDisabled = requireTextInput
    ? inputText.trim().toLowerCase() !== requireTextInput.toLowerCase()
    : false

  const handleConfirmSubmit = () => {
    if (showReasonInput) {
      onConfirm(reasonText.trim())
    } else {
      onConfirm()
    }
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in ${className}`}
      style={style}
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      {...props}
    >
      <div
        className="w-full max-w-md sl-3d-panel p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${danger ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'}`}>
              <AlertTriangle size={20} />
            </div>
            <h3 className="text-lg font-bold text-white">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Message */}
        <div className="space-y-4 mb-6">
          <p className="text-sm text-slate-300 leading-relaxed">
            {message}
          </p>

          {showReasonInput && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Reason (Required)
              </label>
              <input
                type="text"
                placeholder={reasonPlaceholder}
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                className="premium-input w-full"
                disabled={loading}
              />
            </div>
          )}

          {requireTextInput && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Type <span className="font-mono text-white underline">{requireTextInput}</span> to confirm
              </label>
              <input
                type="text"
                placeholder={requireTextInput}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                className="premium-input w-full"
                disabled={loading}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5">
          <CommandButton
            variant="ghost"
            size="md"
            onClick={onClose}
            disabled={loading}
          >
            {cancelText}
          </CommandButton>
          <CommandButton
            variant={danger ? 'danger' : 'primary'}
            size="md"
            onClick={handleConfirmSubmit}
            loading={loading}
            disabled={
              loading ||
              isConfirmedDisabled ||
              (showReasonInput && !reasonText.trim())
            }
          >
            {confirmText}
          </CommandButton>
        </div>
      </div>
    </div>
  )
}

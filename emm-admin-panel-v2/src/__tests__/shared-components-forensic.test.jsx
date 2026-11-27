import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'

// Import the components
import GlassCard from '../components/v2/GlassCard.jsx'
import MetricCard from '../components/v2/MetricCard.jsx'
import CommandButton from '../components/v2/CommandButton.jsx'
import PremiumTable from '../components/v2/PremiumTable.jsx'
import StatusBadge from '../components/v2/StatusBadge.jsx'
import DeviceStatusPill from '../components/v2/DeviceStatusPill.jsx'
import ConfirmDialog from '../components/v2/ConfirmDialog.jsx'
import DetailDrawer from '../components/v2/DetailDrawer.jsx'
import SectionPanel from '../components/v2/SectionPanel.jsx'
import LoadingState from '../components/v2/LoadingState.jsx'
import ErrorState from '../components/v2/ErrorState.jsx'
import EmptyState from '../components/v2/EmptyState.jsx'
import WalletCard from '../components/v2/WalletCard.jsx'
import ActivityTimeline from '../components/v2/ActivityTimeline.jsx'

describe('Shared Components Forensic Unit Tests', () => {
  // 1. GlassCard
  it('GlassCard renders children, merges className, and forwards props', () => {
    render(
      <GlassCard className="custom-class" data-testid="glass-card" data-custom="value">
        <div>Child Content</div>
      </GlassCard>
    )
    const element = screen.getByTestId('glass-card')
    expect(element).toBeInTheDocument()
    expect(element).toHaveClass('custom-class')
    expect(element).toHaveClass('sl-3d-card')
    expect(element).toHaveAttribute('data-custom', 'value')
    expect(screen.getByText('Child Content')).toBeInTheDocument()
  })

  // 2. MetricCard
  it('MetricCard renders labels, values, hints, trends, and handles style tones', () => {
    render(
      <MetricCard
        label="Total Devices"
        value="124"
        hint="Registered fleet terminals"
        trend="12%"
        trendUp={true}
        className="custom-metric"
        data-testid="metric-card"
      />
    )
    expect(screen.getByText('Total Devices')).toBeInTheDocument()
    expect(screen.getByText('124')).toBeInTheDocument()
    expect(screen.getByText('Registered fleet terminals')).toBeInTheDocument()
    expect(screen.getByText('+12%')).toBeInTheDocument()
    const element = screen.getByTestId('metric-card')
    expect(element).toHaveClass('custom-metric')
  })

  // 3. CommandButton
  it('CommandButton handles variant classes, size classes, and handles click guard in loading state', () => {
    const handleClick = vi.fn()
    const { rerender } = render(
      <CommandButton variant="danger" size="lg" onClick={handleClick} data-testid="cmd-btn">
        Click Me
      </CommandButton>
    )
    const btn = screen.getByTestId('cmd-btn')
    expect(btn).toHaveClass('sl-3d-button-danger')
    expect(btn).toHaveClass('text-base')
    
    fireEvent.click(btn)
    expect(handleClick).toHaveBeenCalledTimes(1)

    // Re-render with loading=true
    rerender(
      <CommandButton variant="danger" size="lg" loading={true} onClick={handleClick} data-testid="cmd-btn">
        Click Me
      </CommandButton>
    )
    expect(btn).toBeDisabled()
    fireEvent.click(btn)
    // Click should be blocked, count should remain 1
    expect(handleClick).toHaveBeenCalledTimes(1)
  })

  // 4. PremiumTable
  it('PremiumTable renders table header and data, empty state, and handles loading spinner', () => {
    const columns = [
      { key: 'name', label: 'Name' },
      { key: 'status', label: 'Status' }
    ]
    const data = [
      { id: 1, name: 'Term-A', status: 'Online' },
      { id: 2, name: 'Term-B', status: 'Offline' }
    ]

    const { rerender } = render(
      <PremiumTable
        columns={columns}
        data={data}
        data-testid="premium-table"
      />
    )
    expect(screen.getByText('Name')).toBeInTheDocument()
    expect(screen.getByText('Term-A')).toBeInTheDocument()
    expect(screen.getByText('Term-B')).toBeInTheDocument()

    // Test loading state
    rerender(
      <PremiumTable
        columns={columns}
        data={data}
        loading={true}
        data-testid="premium-table"
      />
    )
    expect(screen.getByText('Fetching records...')).toBeInTheDocument()

    // Test empty state
    rerender(
      <PremiumTable
        columns={columns}
        data={[]}
        loading={false}
        emptyMessage="Custom Empty Message"
        data-testid="premium-table"
      />
    )
    expect(screen.getByText('Custom Empty Message')).toBeInTheDocument()
  })

  // 5. StatusBadge
  it('StatusBadge normalizes status inputs and maps configuration badges', () => {
    render(
      <div data-testid="badge-container">
        <StatusBadge status="LOCKED" />
        <StatusBadge status="ONLINE" />
        <StatusBadge status="superadmin" />
        <StatusBadge status="custom-unknown" text="Custom Label" />
      </div>
    )
    expect(screen.getByText('Locked')).toBeInTheDocument()
    expect(screen.getByText('Online')).toBeInTheDocument()
    expect(screen.getByText('Super Admin')).toBeInTheDocument()
    expect(screen.getByText('Custom Label')).toBeInTheDocument()
  })

  // 6. DeviceStatusPill
  it('DeviceStatusPill maps different lock, network, frp, and sim states', () => {
    render(
      <div data-testid="pills-container">
        <DeviceStatusPill type="lock" value={true} />
        <DeviceStatusPill type="frp" value={false} />
        <DeviceStatusPill type="network" value={true} />
        <DeviceStatusPill type="sim" value={true} />
      </div>
    )
    expect(screen.getByText('Locked')).toBeInTheDocument()
    expect(screen.getByText('FRP: OFF')).toBeInTheDocument()
    expect(screen.getByText('Online')).toBeInTheDocument()
    expect(screen.getByText('SIM: CHANGED')).toBeInTheDocument()
  })

  // 7. ConfirmDialog
  it('ConfirmDialog handles modal status, reasons inputs, and validations', () => {
    const handleConfirm = vi.fn()
    const handleClose = vi.fn()
    render(
      <ConfirmDialog
        open={true}
        onClose={handleClose}
        onConfirm={handleConfirm}
        title="Restricted Locker"
        message="Type LOCK to verify"
        requireTextInput="LOCK"
        showReasonInput={true}
        reasonPlaceholder="Specify reason"
      />
    )

    expect(screen.getByText('Restricted Locker')).toBeInTheDocument()
    
    // The confirm button should be disabled initially because text input matches "LOCK" are incomplete and reason is empty
    const confirmBtn = screen.getByRole('button', { name: /confirm/i })
    expect(confirmBtn).toBeDisabled()

    // Type reason
    const reasonInput = screen.getByPlaceholderText('Specify reason')
    fireEvent.change(reasonInput, { target: { value: 'Finance Late' } })

    // Type verification text
    const verificationInput = screen.getByPlaceholderText('LOCK')
    fireEvent.change(verificationInput, { target: { value: 'LOCK' } })

    expect(confirmBtn).not.toBeDisabled()
    fireEvent.click(confirmBtn)
    expect(handleConfirm).toHaveBeenCalledWith('Finance Late')
  })

  // 8. DetailDrawer
  it('DetailDrawer shows content when open and closes on button clicks', () => {
    const handleClose = vi.fn()
    render(
      <DetailDrawer open={true} onClose={handleClose} title="Terminal Information">
        <div data-testid="drawer-children">Internal Drawer Details</div>
      </DetailDrawer>
    )
    expect(screen.getByText('Terminal Information')).toBeInTheDocument()
    expect(screen.getByTestId('drawer-children')).toBeInTheDocument()

    const closeBtn = screen.getByRole('button', { name: /close/i })
    fireEvent.click(closeBtn)
    expect(handleClose).toHaveBeenCalled()
  })

  // 9. SectionPanel
  it('SectionPanel renders titles, actions, and children content safely', () => {
    render(
      <SectionPanel
        title="Locker Policies"
        subtitle="Manage lock flags"
        actions={<button>Reset policy</button>}
      >
        <div data-testid="panel-body">Main Section Details</div>
      </SectionPanel>
    )
    expect(screen.getByText('Locker Policies')).toBeInTheDocument()
    expect(screen.getByText('Manage lock flags')).toBeInTheDocument()
    expect(screen.getByText('Reset policy')).toBeInTheDocument()
    expect(screen.getByTestId('panel-body')).toBeInTheDocument()
  })

  // 10. LoadingState
  it('LoadingState renders message safely', () => {
    render(<LoadingState message="Processing payload..." />)
    expect(screen.getByText('Processing payload...')).toBeInTheDocument()
  })

  // 11. ErrorState
  it('ErrorState renders titles, messages, and calls retry callback', () => {
    const handleRetry = vi.fn()
    render(
      <ErrorState
        title="Diagnostics Failure"
        message="Unable to map client properties"
        onRetry={handleRetry}
      />
    )
    expect(screen.getByText('Diagnostics Failure')).toBeInTheDocument()
    expect(screen.getByText('Unable to map client properties')).toBeInTheDocument()
    
    const retryBtn = screen.getByRole('button', { name: /try again/i })
    fireEvent.click(retryBtn)
    expect(handleRetry).toHaveBeenCalled()
  })

  // 12. EmptyState
  it('EmptyState renders descriptions and handles action buttons', () => {
    const handleAction = vi.fn()
    render(
      <EmptyState
        title="No terminals registered"
        description="Please register a device"
        actionLabel="Register Now"
        onAction={handleAction}
      />
    )
    expect(screen.getByText('No terminals registered')).toBeInTheDocument()
    expect(screen.getByText('Please register a device')).toBeInTheDocument()

    const actionBtn = screen.getByRole('button', { name: /register now/i })
    fireEvent.click(actionBtn)
    expect(handleAction).toHaveBeenCalled()
  })

  // 13. WalletCard Null Safety
  it('WalletCard renders safely even if balance is explicitly passed as null', () => {
    render(<WalletCard balance={null} role="Agent" />)
    expect(screen.getByText('Saheb Pay')).toBeInTheDocument()
    // Null should fallback to 0. 0.toLocaleString() is "0"
    expect(screen.getByText('0')).toBeInTheDocument()
  })

  // 14. ActivityTimeline Null Safety
  it('ActivityTimeline renders safely even if items is explicitly passed as null', () => {
    render(<ActivityTimeline items={null} />)
    expect(screen.getByText('No recent activities recorded.')).toBeInTheDocument()
  })
})

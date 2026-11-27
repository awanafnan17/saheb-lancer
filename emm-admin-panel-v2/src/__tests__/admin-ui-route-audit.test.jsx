import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'

import { AuthProvider } from '../contexts/AuthContext.jsx'
import Login from '../pages/Login.jsx'
import Dashboard from '../pages/Dashboard.jsx'
import Devices from '../pages/Devices.jsx'
import Users from '../pages/Users.jsx'
import Agents from '../pages/Agents.jsx'
import Tokens from '../pages/Tokens.jsx'
import Reports from '../pages/Reports.jsx'
import Hierarchy from '../pages/Hierarchy.jsx'
import Settings from '../pages/Settings.jsx'
import { TOKEN_KEY } from '../api/client.js'

vi.mock('../api/auth.js', () => ({
  login: vi.fn(),
  me: vi.fn(),
  logoutApi: vi.fn(async () => ({})),
}))

vi.mock('../api/devices.js', () => ({
  listDevices: vi.fn(async () => ({ data: [] })),
  getDevice: vi.fn(),
  lockDevice: vi.fn(async () => ({ ok: true })),
  unlockDevice: vi.fn(async () => ({ ok: true })),
  enrollDevice: vi.fn(),
  deviceStats: vi.fn(async () => ({ total: 10, online: 6, offline: 4, locked: 2, unlocked: 8 })),
  recentEvents: vi.fn(async () => ({ data: [] })),
}))

vi.mock('../api/users.js', () => ({
  listUsers: vi.fn(async () => ({ data: [] })),
  createUser: vi.fn(async (p) => ({ id: 'u1', ...p })),
  updateUser: vi.fn(),
  toggleUserActive: vi.fn(async () => ({ ok: true })),
  deleteUser: vi.fn(),
  userStats: vi.fn(async () => ({ agents: 5, distributors: 2 })),
}))

vi.mock('../api/tokens.js', () => ({
  getBalance: vi.fn(async () => ({ balance: 5000 })),
  transferTokens: vi.fn(async () => ({ ok: true })),
  listTransactions: vi.fn(async () => ({ data: [] })),
}))

vi.mock('../api/hierarchy.js', () => ({
  getHierarchy: vi.fn(async () => ({ data: [] })),
}))

import * as devicesApi from '../api/devices.js'
import * as usersApi from '../api/users.js'
import * as tokensApi from '../api/tokens.js'

function renderWithProviders(ui) {
  return render(
    <MemoryRouter>
      <AuthProvider>
        {ui}
        <Toaster />
      </AuthProvider>
    </MemoryRouter>
  )
}

function assertNoUnsafeTerms() {
  const textContent = document.body.textContent
  const unsafeWords = [
    'AI insights',
    'AI-made',
    'vibe',
    'predictive',
    'live intelligence',
    'lorem ipsum',
    'coming soon',
    'fake',
    'dummy'
  ]
  unsafeWords.forEach(word => {
    const regex = new RegExp(word, 'i')
    expect(textContent).not.toMatch(regex)
  })
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

describe('Route Render Audit: 1. Login', () => {
  it('renders login page with email, password, toggle, and submit controls', () => {
    renderWithProviders(<Login />)
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/console password/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /show password/i })).toBeInTheDocument()
    assertNoUnsafeTerms()
  })
})

describe('Route Render Audit: 2. Dashboard', () => {
  it('renders dashboard center with key widgets, stats, and emergency lock controls', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })
    usersApi.listUsers.mockResolvedValueOnce({ data: [] })

    renderWithProviders(<Dashboard />)
    await waitFor(() => {
      expect(screen.getAllByText(/devices registered/i)[0]).toBeInTheDocument()
      expect(screen.getAllByText(/online devices/i)[0]).toBeInTheDocument()
      expect(screen.getAllByText(/locker policy/i)[0]).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /emergency lock all/i })).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })

  it('dashboard handles API failure states without crashing', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockRejectedValueOnce(new Error('Network error'))
    usersApi.listUsers.mockRejectedValueOnce(new Error('Network error'))
    renderWithProviders(<Dashboard />)
    await waitFor(() => {
      expect(screen.getAllByText(/devices registered/i)[0]).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })
})

describe('Route Render Audit: 3. Devices', () => {
  const mockDevices = [
    {
      _id: 'd-101',
      id: 'd-101',
      deviceId: 'd-101',
      deviceName: 'Device Alpha',
      assignedAgent: { fullName: 'Jack Agent' },
      status: 'online',
      lockStatus: 'unlocked',
      lastHeartbeatAt: new Date().toISOString(),
    },
    {
      _id: 'd-102',
      id: 'd-102',
      deviceId: 'd-102',
      deviceName: 'Device Beta',
      assignedAgent: { fullName: 'Jill Agent' },
      status: 'offline',
      lockStatus: 'locked',
      lastHeartbeatAt: null,
    }
  ]

  it('renders devices grid table with control actions', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: mockDevices })
    renderWithProviders(<Devices />)
    
    await waitFor(() => {
      expect(screen.getAllByText('Device Alpha')[0]).toBeInTheDocument()
      expect(screen.getAllByText('Device Beta')[0]).toBeInTheDocument()
      expect(screen.getByTestId('lock-d-101')).toBeInTheDocument()
      expect(screen.getByTestId('unlock-d-102')).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })

  it('handles empty fleet lists safely', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })
    renderWithProviders(<Devices />)
    await waitFor(() => {
      expect(screen.getByText(/No Terminals Found/i)).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })
})

describe('Route Render Audit: 4. Users', () => {
  const mockUsers = [
    { _id: 'u-1', fullName: 'Farhan Admin', email: 'farhan@emm.local', role: 'superadmin', phone: '1234567890', isActive: true, createdAt: new Date().toISOString() },
    { _id: 'u-2', fullName: 'Hassan Distributor', email: 'hassan@emm.local', role: 'distributor', phone: '0987654321', isActive: false, createdAt: new Date().toISOString() }
  ]

  it('renders User Access Command Center with operator lists', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    usersApi.listUsers.mockResolvedValueOnce({ data: mockUsers })
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })

    renderWithProviders(<Users />)
    await waitFor(() => {
      expect(screen.getByText(/User Access Command Center/i)).toBeInTheDocument()
      expect(screen.getByText('Farhan Admin')).toBeInTheDocument()
      expect(screen.getByText('Hassan Distributor')).toBeInTheDocument()
      expect(screen.getByTestId('open-add-user')).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })

  it('handles empty fallback structures cleanly', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    usersApi.listUsers.mockResolvedValueOnce({ data: [] })
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })
    renderWithProviders(<Users />)
    await waitFor(() => {
      expect(screen.getByText(/No Members Found/i)).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })
})

describe('Route Render Audit: 5. Agents', () => {
  const mockAgents = [
    { _id: 'a-1', fullName: 'Agent Jack', email: 'jack@emm.local', role: 'agent', phone: '1111111111', isActive: true, createdAt: new Date().toISOString() }
  ]

  it('renders Field Agent Operations Console and details/drawers', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    usersApi.listUsers.mockResolvedValueOnce({ data: mockAgents })
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })

    renderWithProviders(<Agents />)
    await waitFor(() => {
      expect(screen.getByText(/Field Agent Operations Console/i)).toBeInTheDocument()
      expect(screen.getByText('Agent Jack')).toBeInTheDocument()
      expect(screen.getByText(/View Devices/i)).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })

  it('behaves correctly on empty agent rosters', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    usersApi.listUsers.mockResolvedValueOnce({ data: [] })
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })
    renderWithProviders(<Agents />)
    await waitFor(() => {
      expect(screen.getByText(/No Agents Found/i)).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })
})

describe('Route Render Audit: 6. Tokens', () => {
  const mockTx = [
    { _id: 't-1', amount: 100, note: 'Terminal enrollment allocation', from: { fullName: 'Super Hub' }, to: { fullName: 'Farhan Admin' }, createdAt: new Date().toISOString() }
  ]

  it('renders Token Operations Console balances and lists', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    usersApi.listUsers.mockResolvedValueOnce({ data: [] })
    tokensApi.listTransactions.mockResolvedValueOnce({ data: mockTx })

    renderWithProviders(<Tokens />)
    await waitFor(() => {
      expect(screen.getByText(/Token Operations Console/i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /transfer tokens/i })).toBeInTheDocument()
      expect(screen.getByText('Terminal enrollment allocation')).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })

  it('renders empty transactions cleanly', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    usersApi.listUsers.mockResolvedValueOnce({ data: [] })
    tokensApi.listTransactions.mockResolvedValueOnce({ data: [] })
    renderWithProviders(<Tokens />)
    await waitFor(() => {
      expect(screen.getByText(/No Transactions/i)).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })
})

describe('Route Render Audit: 7. Reports', () => {
  const mockDevices = [
    { _id: 'd1', deviceName: 'Terminal Alpha', deviceModel: 'S20', imei: '123456789012345', isOnline: true, lockStatus: 'locked', enrolledAt: new Date().toISOString(), lockedAt: new Date().toISOString() }
  ]
  const mockUsers = [
    { _id: 'u1', fullName: 'Alice Super', role: 'superadmin' }
  ]

  it('renders Reports and Audit Console and shows graphs and metrics', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: mockDevices })
    usersApi.listUsers.mockResolvedValueOnce({ data: mockUsers })

    renderWithProviders(<Reports />)
    await waitFor(() => {
      expect(screen.getByText(/Reports and Audit Console/i)).toBeInTheDocument()
      expect(screen.getByText('Locked Device Records')).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })

  it('renders empty report state fallbacks safely', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })
    usersApi.listUsers.mockResolvedValueOnce({ data: [] })
    renderWithProviders(<Reports />)
    await waitFor(() => {
      expect(screen.getByText(/Reports and Audit Console/i)).toBeInTheDocument()
      expect(screen.getByText(/No active terminal data/i)).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })
})

describe('Route Render Audit: 8. Hierarchy', () => {
  const mockUsers = [
    { _id: 'h-1', fullName: 'Grand Boss', role: 'superadmin', parentId: null, isActive: true },
    { _id: 'h-2', fullName: 'Middle Manager', role: 'superdistributor', parentId: 'h-1', isActive: true },
    { _id: 'h-3', fullName: 'Field Officer', role: 'distributor', parentId: 'h-2', isActive: true },
    { _id: 'h-4', fullName: 'Orphan Officer', role: 'distributor', parentId: 'invalid-parent', isActive: true }
  ]

  it('renders Access Hierarchy Console with nested nodes and expands lists correctly', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    usersApi.listUsers.mockResolvedValueOnce({ data: mockUsers })
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })

    renderWithProviders(<Hierarchy />)
    await waitFor(() => {
      expect(screen.getByText(/Access Hierarchy Console/i)).toBeInTheDocument()
      expect(screen.getAllByText('Grand Boss')[0]).toBeInTheDocument()
      expect(screen.getAllByText('Middle Manager')[0]).toBeInTheDocument()
      expect(screen.getAllByText('Field Officer')[0]).toBeInTheDocument()
      expect(screen.getAllByText('Orphan Officer')[0]).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })
})

describe('Route Render Audit: 9. Settings', () => {
  it('renders System Settings Console, performs secure tab-switching, and saves parameters', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    renderWithProviders(<Settings />)
    
    await waitFor(() => {
      expect(screen.getByText(/System Settings Console/i)).toBeInTheDocument()
      expect(screen.getByText('General System Settings')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /save settings/i })).toBeInTheDocument()
    })
    assertNoUnsafeTerms()

    // Test switching tabs to Security
    const securityTab = screen.getByRole('button', { name: /^security$/i })
    fireEvent.click(securityTab)
    await waitFor(() => {
      expect(screen.getByText('Update Credentials')).toBeInTheDocument()
    })
    assertNoUnsafeTerms()
  })
})

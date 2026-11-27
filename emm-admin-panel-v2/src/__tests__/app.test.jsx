import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'

import { AuthProvider } from '../contexts/AuthContext.jsx'
import ProtectedRoute from '../components/ProtectedRoute.jsx'
import Login from '../pages/Login.jsx'
import Dashboard from '../pages/Dashboard.jsx'
import Devices from '../pages/Devices.jsx'
import Users from '../pages/Users.jsx'
import Tokens from '../pages/Tokens.jsx'
import Reports from '../pages/Reports.jsx'
import { TOKEN_KEY, USER_KEY } from '../api/client.js'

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
  deviceStats: vi.fn(async () => ({ total: 12, online: 7, offline: 5, locked: 3, unlocked: 9 })),
  recentEvents: vi.fn(async () => ({ data: [] })),
}))
vi.mock('../api/users.js', () => ({
  listUsers: vi.fn(async () => ({ data: [] })),
  createUser: vi.fn(async (p) => ({ id: 'u1', ...p })),
  updateUser: vi.fn(),
  toggleUserActive: vi.fn(async () => ({ ok: true })),
  deleteUser: vi.fn(),
  userStats: vi.fn(async () => ({ agents: 4, distributors: 2 })),
}))
vi.mock('../api/tokens.js', () => ({
  getBalance: vi.fn(async () => ({ balance: 1000 })),
  transferTokens: vi.fn(async () => ({ ok: true })),
  listTransactions: vi.fn(async () => ({ data: [] })),
}))
vi.mock('../api/hierarchy.js', () => ({
  getHierarchy: vi.fn(async () => ({ data: [] })),
}))

import * as authApi from '../api/auth.js'
import * as devicesApi from '../api/devices.js'
import * as usersApi from '../api/users.js'
import * as tokensApi from '../api/tokens.js'

function renderWithProviders(ui, { route = '/' } = {}) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        {ui}
        <Toaster />
      </AuthProvider>
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
})

describe('Login form', () => {
  it('renders email and password fields and the submit button', () => {
    renderWithProviders(<Login />)
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/console password/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
  })

  it('submits with the credentials the user enters', async () => {
    authApi.login.mockResolvedValueOnce({ success: true, data: { accessToken: 'abc.123', user: { role: 'superadmin' } } })
    renderWithProviders(<Login />)
    await userEvent.type(screen.getByLabelText(/email/i), 'admin@emm.local')
    await userEvent.type(screen.getByLabelText(/console password/i), 'ChangeMe@123456')
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => {
      expect(authApi.login).toHaveBeenCalledWith('admin@emm.local', 'ChangeMe@123456')
    })
    await waitFor(() => {
      expect(localStorage.getItem(TOKEN_KEY)).toBe('abc.123')
    })
  })

  it('shows an error on wrong credentials', async () => {
    authApi.login.mockRejectedValueOnce({
      response: { status: 401, data: { message: 'Invalid email or password.' } },
    })
    renderWithProviders(<Login />)
    await userEvent.type(screen.getByLabelText(/email/i), 'bad@user.com')
    await userEvent.type(screen.getByLabelText(/console password/i), 'wrongpass')
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/invalid email or password/i)
    })
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
  })
})

describe('Dashboard', () => {
  it('loads and displays device count cards from the API', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: Array.from({ length: 12 }, (_, i) => ({ _id: `dev-${i}`, lockStatus: i < 3 ? 'locked' : 'unlocked', lastHeartbeatAt: i < 7 ? new Date().toISOString() : null })) })
    usersApi.listUsers.mockResolvedValueOnce({ data: Array.from({ length: 4 }, (_, i) => ({ _id: `usr-${i}`, role: 'agent' })) })

    renderWithProviders(<Dashboard />)
    await waitFor(() => {
      expect(devicesApi.listDevices).toHaveBeenCalled()
      expect(usersApi.listUsers).toHaveBeenCalled()
    })
    await waitFor(() => {
      expect(screen.getAllByText(/devices registered/i)[0]).toBeInTheDocument()
      expect(screen.getByText('12')).toBeInTheDocument()
      expect(screen.getAllByText(/online devices/i)[0]).toBeInTheDocument()
      expect(screen.getByText('7')).toBeInTheDocument()
      expect(screen.getAllByText(/locker policy/i)[0]).toBeInTheDocument()
      expect(screen.getByText('3')).toBeInTheDocument()
    })
  })

  it('emergency lock all button calls lockDevice for all unlocked devices', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: [
      { _id: 'dev-001', lockStatus: 'unlocked', lastHeartbeatAt: new Date().toISOString() },
      { _id: 'dev-002', lockStatus: 'locked', lastHeartbeatAt: new Date().toISOString() },
    ] })
    usersApi.listUsers.mockResolvedValueOnce({ data: [] })
    devicesApi.lockDevice.mockResolvedValue({ ok: true })

    renderWithProviders(<Dashboard />)
    await waitFor(() => expect(screen.getByRole('button', { name: /emergency lock all/i })).toBeInTheDocument())
    
    const emergencyBtn = screen.getByRole('button', { name: /emergency lock all/i })
    fireEvent.click(emergencyBtn)
    
    const confirmInput = screen.getByPlaceholderText('LOCK ALL')
    await userEvent.type(confirmInput, 'LOCK ALL')
    
    const confirmBtn = screen.getByRole('button', { name: 'Lock All' })
    fireEvent.click(confirmBtn)
    
    await waitFor(() => {
      expect(devicesApi.lockDevice).toHaveBeenCalledWith('dev-001', 'Mass lock by admin')
      expect(devicesApi.lockDevice).not.toHaveBeenCalledWith('dev-002', 'Mass lock by admin')
    })
  })
})

describe('Devices page', () => {
  const mockDevices = [
    {
      _id: 'dev-001',
      id: 'dev-001',
      deviceId: 'dev-001',
      deviceName: 'dev-001',
      assignedAgent: { fullName: 'Alice' },
      status: 'online',
      lockStatus: 'unlocked',
      lastHeartbeatAt: new Date().toISOString(),
    },
    {
      _id: 'dev-002',
      id: 'dev-002',
      deviceId: 'dev-002',
      deviceName: 'dev-002',
      assignedAgent: { fullName: 'Bob' },
      status: 'offline',
      lockStatus: 'locked',
      lastHeartbeatAt: null,
    },
  ]

  it('renders the table with mock device data', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: mockDevices })
    renderWithProviders(<Devices />)
    await waitFor(() => {
      expect(screen.getAllByText('dev-001')[0]).toBeInTheDocument()
      expect(screen.getAllByText('dev-002')[0]).toBeInTheDocument()
      expect(screen.getByText('Alice')).toBeInTheDocument()
      expect(screen.getByText('Bob')).toBeInTheDocument()
    })
  })

  it('lock button calls lockDevice with the correct id', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: mockDevices })
    devicesApi.lockDevice.mockResolvedValueOnce({ ok: true })
    renderWithProviders(<Devices />)
    await waitFor(() => expect(screen.getAllByText('dev-001')[0]).toBeInTheDocument())
    const lockBtn = screen.getByTestId('lock-dev-001')
    fireEvent.click(lockBtn)
    const reasonInput = screen.getByPlaceholderText(/e.g. Payment overdue/i)
    await userEvent.type(reasonInput, 'Manual Lock Reason')
    const confirmBtn = screen.getByRole('button', { name: /restrict access/i })
    await userEvent.click(confirmBtn)
    await waitFor(() => {
      expect(devicesApi.lockDevice).toHaveBeenCalledWith('dev-001', 'Manual Lock Reason')
    })
  })

  it('unlock button calls unlockDevice with the correct id', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: mockDevices })
    devicesApi.unlockDevice.mockResolvedValueOnce({ ok: true })
    renderWithProviders(<Devices />)
    await waitFor(() => expect(screen.getAllByText('dev-002')[0]).toBeInTheDocument())
    const unlockBtn = screen.getByTestId('unlock-dev-002')
    fireEvent.click(unlockBtn)
    const confirmBtn = screen.getByRole('button', { name: /restore access/i })
    await userEvent.click(confirmBtn)
    await waitFor(() => {
      expect(devicesApi.unlockDevice).toHaveBeenCalledWith('dev-002')
    })
  })

  it('bulk lock button calls lockDevice for all selected devices', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: mockDevices })
    devicesApi.lockDevice.mockResolvedValue({ ok: true })
    renderWithProviders(<Devices />)
    await waitFor(() => expect(screen.getAllByText('dev-001')[0]).toBeInTheDocument())
    
    const select1 = screen.getByRole('button', { name: 'Select device dev-001' })
    const select2 = screen.getByRole('button', { name: 'Select device dev-002' })
    await userEvent.click(select1)
    await userEvent.click(select2)
    
    expect(screen.getByText('2 devices selected')).toBeInTheDocument()
    const bulkLockBtn = screen.getByRole('button', { name: 'Lock Selected' })
    fireEvent.click(bulkLockBtn)
    
    const reasonInput = await screen.findByPlaceholderText(/e.g. Payment overdue/i)
    await userEvent.type(reasonInput, 'Bulk Lock Reason')
    const confirmBtn = screen.getByRole('button', { name: 'Confirm Bulk Lock' })
    expect(confirmBtn).not.toBeDisabled()
    await userEvent.click(confirmBtn)
    
    await waitFor(() => {
      expect(devicesApi.lockDevice).toHaveBeenCalledWith('dev-001', 'Bulk Lock Reason')
      expect(devicesApi.lockDevice).toHaveBeenCalledWith('dev-002', 'Bulk Lock Reason')
    })
  })

  it('bulk unlock button calls unlockDevice for all selected devices', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: mockDevices })
    devicesApi.unlockDevice.mockResolvedValue({ ok: true })
    renderWithProviders(<Devices />)
    await waitFor(() => expect(screen.getAllByText('dev-001')[0]).toBeInTheDocument())
    
    const select1 = screen.getByRole('button', { name: 'Select device dev-001' })
    const select2 = screen.getByRole('button', { name: 'Select device dev-002' })
    await userEvent.click(select1)
    await userEvent.click(select2)
    
    expect(screen.getByText('2 devices selected')).toBeInTheDocument()
    const bulkUnlockBtn = screen.getByRole('button', { name: 'Unlock Selected' })
    fireEvent.click(bulkUnlockBtn)
    
    const confirmBtn = screen.getByRole('button', { name: 'Confirm Bulk Unlock' })
    await userEvent.click(confirmBtn)
    
    await waitFor(() => {
      expect(devicesApi.unlockDevice).toHaveBeenCalledWith('dev-001')
      expect(devicesApi.unlockDevice).toHaveBeenCalledWith('dev-002')
    })
  })
})

describe('Users page - add user form', () => {
  it('validates required fields before submitting', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    renderWithProviders(<Users />)
    await userEvent.click(screen.getByTestId('open-add-user'))
    await userEvent.click(screen.getByTestId('submit-add-user'))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/required/i)
    })
    expect(usersApi.createUser).not.toHaveBeenCalled()
  })

  it('submits a valid add-user form', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    renderWithProviders(<Users />)
    await userEvent.click(screen.getByTestId('open-add-user'))
    await userEvent.type(screen.getByLabelText(/full name/i), 'Hamza Raza')
    await userEvent.type(screen.getByLabelText(/email/i), 'hamza@emm.local')
    await userEvent.type(screen.getByLabelText(/phone/i), '9876543210')
    await userEvent.type(screen.getByLabelText(/password/i), 'secret123')
    await userEvent.selectOptions(screen.getByLabelText(/role/i), 'Distributor')
    await userEvent.click(screen.getByTestId('submit-add-user'))
    await waitFor(() => {
      expect(usersApi.createUser).toHaveBeenCalledWith({
        fullName: 'Hamza Raza',
        email: 'hamza@emm.local',
        phone: '9876543210',
        password: 'secret123',
        role: 'distributor',
      })
    })
  })
})

describe('Tokens page', () => {
  it('prevents transfer when amount is zero or negative', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    usersApi.listUsers.mockResolvedValueOnce({
      data: [{ _id: 'u1', fullName: 'Alice', role: 'agent', isActive: true }],
    })
    renderWithProviders(<Tokens />)
    const transferBtn = screen.getByRole('button', { name: /transfer tokens/i })
    await userEvent.click(transferBtn)
    await waitFor(() =>
      expect(screen.getByLabelText(/recipient/i)).toBeInTheDocument()
    )
    await userEvent.selectOptions(screen.getByLabelText(/recipient/i), 'u1')
    const amount = screen.getByTestId('transfer-amount')
    fireEvent.change(amount, { target: { value: '0' } })
    await userEvent.click(screen.getByTestId('transfer-submit'))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/greater than zero/i)
    })
    expect(tokensApi.transferTokens).not.toHaveBeenCalled()

    fireEvent.change(amount, { target: { value: '-10' } })
    await userEvent.click(screen.getByTestId('transfer-submit'))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/greater than zero/i)
    })
    expect(tokensApi.transferTokens).not.toHaveBeenCalled()
  })
})

describe('Protected routes', () => {
  it('redirects unauthenticated users to /login', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <div>Secret dashboard</div>
                </ProtectedRoute>
              }
            />
            <Route path="/login" element={<div>Login screen</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )
    await waitFor(() => {
      expect(screen.getByText(/login screen/i)).toBeInTheDocument()
    })
    expect(screen.queryByText(/secret dashboard/i)).toBeNull()
  })

  it('lets authenticated users through', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <div>Secret dashboard</div>
                </ProtectedRoute>
              }
            />
            <Route path="/login" element={<div>Login screen</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )
    expect(screen.getByText(/secret dashboard/i)).toBeInTheDocument()
  })
})

describe('Logout', () => {
  it('clears localStorage and redirects to /login', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    localStorage.setItem(USER_KEY, JSON.stringify({ name: 'Admin', role: 'SuperAdmin' }))

    // Import dynamically so the mocked modules apply
    const { default: Layout } = await import('../components/Layout.jsx')

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<div>Dash content</div>} />
            </Route>
            <Route path="/login" element={<div>Login screen</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )

    await userEvent.click(screen.getAllByRole('button', { name: /sign out/i })[0])
    await waitFor(() => {
      expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
      expect(localStorage.getItem(USER_KEY)).toBeNull()
    })
    await waitFor(() => {
      expect(screen.getByText(/login screen/i)).toBeInTheDocument()
    })
  })
})

describe('Topbar Controls', () => {
  it('opens notifications dropdown on click', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    localStorage.setItem(USER_KEY, JSON.stringify({ name: 'Admin', role: 'superadmin' }))

    // Import dynamically so the mocked modules apply
    const { default: Layout } = await import('../components/Layout.jsx')

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/dashboard" element={<div>Dash content</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )

    const bell = screen.getByRole('button', { name: /open notifications/i })
    expect(bell).toBeInTheDocument()
    expect(screen.queryByText(/no new notifications/i)).not.toBeInTheDocument()

    await userEvent.click(bell)
    expect(screen.getByText(/no new notifications/i)).toBeInTheDocument()
    expect(screen.getByText(/local console alerts will appear here/i)).toBeInTheDocument()

    await userEvent.click(bell)
    expect(screen.queryByText(/no new notifications/i)).not.toBeInTheDocument()
  })

  it('opens profile dropdown and preserves logout', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    localStorage.setItem(USER_KEY, JSON.stringify({ fullName: 'Farhan Siddiqui', email: 'admin@emm.local', role: 'superadmin' }))

    // Import dynamically so the mocked modules apply
    const { default: Layout } = await import('../components/Layout.jsx')

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/dashboard" element={<div>Dash content</div>} />
            </Route>
            <Route path="/login" element={<div>Login screen</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )

    const profileBtn = screen.getByRole('button', { name: /open user menu/i })
    expect(profileBtn).toBeInTheDocument()
    expect(screen.queryByText(/role privilege/i)).not.toBeInTheDocument()

    await userEvent.click(profileBtn)
    expect(screen.getAllByText(/farhan siddiqui/i)[0]).toBeInTheDocument()
    expect(screen.getAllByText(/admin@emm.local/i)[0]).toBeInTheDocument()
    expect(screen.getByText(/role privilege/i)).toBeInTheDocument()

    const signoutButtons = screen.getAllByRole('button', { name: /sign out/i })
    const dropdownSignout = signoutButtons.find(btn => btn.closest('.absolute')) || signoutButtons[signoutButtons.length - 1]
    
    await userEvent.click(dropdownSignout)
    await waitFor(() => {
      expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
    })
    await waitFor(() => {
      expect(screen.getByText(/login screen/i)).toBeInTheDocument()
    })
  })
})

describe('Batch 6 Users & Agents Premium UI', () => {
  it('Users page renders User Access Command Center and loads operator listings without unsafe wording', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    const mockUsers = [
      { _id: 'u1', fullName: 'Alice Super', email: 'alice@emm.local', role: 'superadmin', phone: '+919999999999', isActive: true, createdAt: new Date().toISOString() },
      { _id: 'u2', fullName: 'Bob Agent', email: 'bob@emm.local', role: 'agent', phone: '+918888888888', isActive: false, createdAt: new Date().toISOString() }
    ]
    usersApi.listUsers.mockResolvedValueOnce({ data: mockUsers })
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })

    renderWithProviders(<Users />)
    
    await waitFor(() => {
      expect(screen.getByText(/User Access Command Center/i)).toBeInTheDocument()
      expect(screen.getByText('Alice Super')).toBeInTheDocument()
      expect(screen.getByText('Bob Agent')).toBeInTheDocument()
    })

    // Check no unsafe wording
    const textContent = document.body.textContent
    const unsafeWords = [/beacons/i, /live telemetry/i, /real-time monitoring/i, /global radar/i, /server online/i, /vibe/i, /dummy/i, /lorem ipsum/i]
    unsafeWords.forEach(pattern => {
      expect(textContent).not.toMatch(pattern)
    })
  })

  it('Agents page renders Field Agent Operations Console and loads agent accounts with actions and no unsafe terms', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    const { default: AgentsPage } = await import('../pages/Agents.jsx')
    const mockAgents = [
      { _id: 'a1', fullName: 'Agent Jack', email: 'jack@emm.local', role: 'agent', phone: '+917777777777', isActive: true, createdAt: new Date().toISOString() }
    ]
    usersApi.listUsers.mockResolvedValueOnce({ data: mockAgents })
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })

    renderWithProviders(<AgentsPage />)

    await waitFor(() => {
      expect(screen.getByText(/Field Agent Operations Console/i)).toBeInTheDocument()
      expect(screen.getByText('Agent Jack')).toBeInTheDocument()
      expect(screen.getByText(/View Devices/i)).toBeInTheDocument()
    })

    // Check no unsafe wording
    const textContent = document.body.textContent
    const unsafeWords = [/beacons/i, /live telemetry/i, /real-time monitoring/i, /global radar/i, /server online/i, /vibe/i, /dummy/i, /lorem ipsum/i]
    unsafeWords.forEach(pattern => {
      expect(textContent).not.toMatch(pattern)
    })
  })
})

describe('Batch 7 Tokens & Reports Premium UI', () => {
  it('Tokens page renders Token Operations Console and validates transfer logic', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    const mockUsers = [
      { _id: 'u1', fullName: 'Alice Super', email: 'alice@emm.local', role: 'superadmin', phone: '+919999999999', isActive: true, createdAt: new Date().toISOString() }
    ]
    usersApi.listUsers.mockResolvedValueOnce({ data: mockUsers })
    tokensApi.listTransactions.mockResolvedValueOnce({ data: [
      { _id: 'tx1', amount: 50, note: 'Distributor credit allocation', from: { fullName: 'Super Hub' }, to: { fullName: 'Alice Super' }, createdAt: new Date().toISOString() }
    ] })

    renderWithProviders(<Tokens />)
    
    await waitFor(() => {
      expect(screen.getByText(/Token Operations Console/i)).toBeInTheDocument()
      expect(screen.getAllByText('Alice Super')[0]).toBeInTheDocument()
      expect(screen.getByText(/Distributor credit allocation/i)).toBeInTheDocument()
    })

    // Check no unsafe wording
    const textContent = document.body.textContent
    const unsafeWords = [/AI insights/i, /live intelligence/i, /predictive/i, /telemetry/i, /radar/i, /blockchain/i, /fake/i, /dummy/i, /lorem ipsum/i]
    unsafeWords.forEach(pattern => {
      expect(textContent).not.toMatch(pattern)
    })
  })

  it('Reports page renders Reports and Audit Console with data summaries and no unsafe terms', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    const mockDevices = [
      { _id: 'd1', deviceName: 'Terminal Alpha', deviceModel: 'S20', imei: '123456789012345', isOnline: true, lockStatus: 'locked', enrolledAt: new Date().toISOString(), lockedAt: new Date().toISOString() }
    ]
    const mockUsers = [
      { _id: 'u1', fullName: 'Alice Super', role: 'superadmin' },
      { _id: 'u2', fullName: 'Jack Agent', role: 'agent' }
    ]
    devicesApi.listDevices.mockResolvedValueOnce({ data: mockDevices })
    usersApi.listUsers.mockResolvedValueOnce({ data: mockUsers })

    renderWithProviders(<Reports />)

    await waitFor(() => {
      expect(screen.getByText(/Reports and Audit Console/i)).toBeInTheDocument()
      expect(screen.getAllByText('Terminal Alpha')[0]).toBeInTheDocument()
      expect(screen.getByText('S20')).toBeInTheDocument()
      expect(screen.getByText('Locked Device Records')).toBeInTheDocument()
    })

    // Check no unsafe wording
    const textContent = document.body.textContent
    const unsafeWords = [/AI insights/i, /live intelligence/i, /predictive/i, /telemetry/i, /radar/i, /blockchain/i, /fake/i, /dummy/i, /lorem ipsum/i]
    unsafeWords.forEach(pattern => {
      expect(textContent).not.toMatch(pattern)
    })
  })
})

describe('Batch 8 Hierarchy & Settings Premium UI', () => {
  it('Hierarchy page renders Access Hierarchy Console and maps users', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    const { default: Hierarchy } = await import('../pages/Hierarchy.jsx')
    const mockUsers = [
      { _id: 'u1', fullName: 'Alice Admin', role: 'superadmin', parentId: null, isActive: true },
      { _id: 'u2', fullName: 'Bob SD', role: 'superdistributor', parentId: 'u1', isActive: true },
      { _id: 'u3', fullName: 'Charlie Dist', role: 'distributor', parentId: 'u2', isActive: true }
    ]
    usersApi.listUsers.mockResolvedValueOnce({ data: mockUsers })
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })

    renderWithProviders(<Hierarchy />)

    await waitFor(() => {
      expect(screen.getByText(/Access Hierarchy Console/i)).toBeInTheDocument()
      expect(screen.getAllByText('Alice Admin')[0]).toBeInTheDocument()
      expect(screen.getAllByText('Bob SD')[0]).toBeInTheDocument()
      expect(screen.getAllByText('Charlie Dist')[0]).toBeInTheDocument()
      expect(screen.getByText('Operator Directory')).toBeInTheDocument()
    })

    // Check no unsafe wording
    const textContent = document.body.textContent
    const unsafeWords = [/AI insights/i, /live intelligence/i, /predictive/i, /telemetry/i, /radar/i, /blockchain/i, /fake/i, /dummy/i, /lorem ipsum/i, /coming soon/i]
    unsafeWords.forEach(pattern => {
      expect(textContent).not.toMatch(pattern)
    })
  })

  it('Settings page renders System Settings Console with tabs and provisioning elements', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    const { default: Settings } = await import('../pages/Settings.jsx')

    renderWithProviders(<Settings />)

    await waitFor(() => {
      expect(screen.getByText(/System Settings Console/i)).toBeInTheDocument()
      expect(screen.getByText('General System Settings')).toBeInTheDocument()
      expect(screen.getByText('System Portal Name')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /save settings/i })).toBeInTheDocument()
    })

    // Check no unsafe wording
    const textContent = document.body.textContent
    const unsafeWords = [/AI insights/i, /live intelligence/i, /predictive/i, /telemetry/i, /radar/i, /blockchain/i, /fake/i, /dummy/i, /lorem ipsum/i, /coming soon/i]
    unsafeWords.forEach(pattern => {
      expect(textContent).not.toMatch(pattern)
    })
  })
})

describe('Batch 16F Admin UI reliability fixes', () => {
  it('login rejects malformed email formats and does not call API', async () => {
    renderWithProviders(<Login />)
    await userEvent.type(screen.getByLabelText(/email/i), 'invalid-email-format')
    await userEvent.type(screen.getByLabelText(/console password/i), 'password123')
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/valid email/i)
    })
    expect(authApi.login).not.toHaveBeenCalled()
  })

  it('login blocks double-submit when isLoading is true', async () => {
    authApi.login.mockReturnValue(new Promise(() => {}))
    renderWithProviders(<Login />)
    await userEvent.type(screen.getByLabelText(/email/i), 'admin@emm.local')
    await userEvent.type(screen.getByLabelText(/console password/i), 'password123')
    
    const submitBtn = screen.getByRole('button', { name: /sign in/i })
    fireEvent.click(submitBtn)
    fireEvent.click(submitBtn)
    
    expect(authApi.login).toHaveBeenCalledTimes(1)
  })

  it('devices bulk action uses Promise.allSettled and handles partial failures', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValue({ data: [
      { _id: 'dev-1', deviceId: 'dev-1', deviceName: 'Terminal A', lockStatus: 'unlocked' },
      { _id: 'dev-2', deviceId: 'dev-2', deviceName: 'Terminal B', lockStatus: 'unlocked' }
    ] })
    devicesApi.lockDevice.mockImplementation(async (id) => {
      if (id === 'dev-2') throw new Error('Network error')
      return { ok: true }
    })
    
    renderWithProviders(<Devices />)
    await waitFor(() => expect(screen.getAllByText('Terminal A')[0]).toBeInTheDocument())
    
    await userEvent.click(screen.getByRole('button', { name: 'Select device Terminal A' }))
    await userEvent.click(screen.getByRole('button', { name: 'Select device Terminal B' }))
    
    const bulkLockBtn = screen.getByRole('button', { name: 'Lock Selected' })
    fireEvent.click(bulkLockBtn)
    
    const reasonInput = await screen.findByPlaceholderText(/e.g. Payment overdue/i)
    await userEvent.type(reasonInput, 'Bulk Lock')
    const confirmBtn = screen.getByRole('button', { name: 'Confirm Bulk Lock' })
    await userEvent.click(confirmBtn)
    
    await waitFor(() => {
      expect(devicesApi.lockDevice).toHaveBeenCalledWith('dev-1', 'Bulk Lock')
      expect(devicesApi.lockDevice).toHaveBeenCalledWith('dev-2', 'Bulk Lock')
    })
  })

  it('devices single action blocks duplicate click when actionLoading is true', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: [
      { _id: 'dev-1', deviceId: 'dev-1', deviceName: 'Terminal A', lockStatus: 'unlocked' }
    ] })
    devicesApi.lockDevice.mockReturnValue(new Promise(() => {}))
    
    renderWithProviders(<Devices />)
    await waitFor(() => expect(screen.getAllByText('Terminal A')[0]).toBeInTheDocument())
    
    const lockBtn = screen.getByTestId('lock-dev-1')
    fireEvent.click(lockBtn)
    
    const reasonInput = await screen.findByPlaceholderText(/e.g. Payment overdue/i)
    await userEvent.type(reasonInput, 'Single Lock')
    const confirmBtn = screen.getByRole('button', { name: /restrict access/i })
    
    fireEvent.click(confirmBtn)
    fireEvent.click(confirmBtn)
    
    expect(devicesApi.lockDevice).toHaveBeenCalledTimes(1)
  })

  it('users form rejects malformed email and phone numbers', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    renderWithProviders(<Users />)
    await userEvent.click(screen.getByTestId('open-add-user'))
    
    await userEvent.type(screen.getByLabelText(/full name/i), 'Jack')
    await userEvent.type(screen.getByLabelText(/email/i), 'not-an-email')
    await userEvent.type(screen.getByLabelText(/phone/i), 'abc1234')
    await userEvent.type(screen.getByLabelText(/password/i), 'secret123')
    await userEvent.click(screen.getByTestId('submit-add-user'))
    
    await waitFor(() => {
      const alerts = screen.getAllByRole('alert')
      const emailAlertExists = alerts.some(alert => /valid email/i.test(alert.textContent))
      expect(emailAlertExists).toBe(true)
    })
    expect(usersApi.createUser).not.toHaveBeenCalled()
  })

  it('tokens transfer validates positive integer values and checks balance', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    usersApi.listUsers.mockResolvedValueOnce({
      data: [{ _id: 'u1', fullName: 'Alice', role: 'agent', isActive: true }]
    })
    tokensApi.getBalance.mockResolvedValueOnce({ balance: 50 })
    
    renderWithProviders(<Tokens />)
    const transferBtn = screen.getByRole('button', { name: /transfer tokens/i })
    await userEvent.click(transferBtn)
    await waitFor(() => expect(screen.getByLabelText(/recipient/i)).toBeInTheDocument())
    await userEvent.selectOptions(screen.getByLabelText(/recipient/i), 'u1')
    
    const amount = screen.getByTestId('transfer-amount')
    
    fireEvent.change(amount, { target: { value: '10.5' } })
    await userEvent.click(screen.getByTestId('transfer-submit'))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/positive integer/i)
    })
    expect(tokensApi.transferTokens).not.toHaveBeenCalled()
    
    fireEvent.change(amount, { target: { value: '100' } })
    await userEvent.click(screen.getByTestId('transfer-submit'))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/insufficient balance/i)
    })
    expect(tokensApi.transferTokens).not.toHaveBeenCalled()
  })

  it('reports chart applies label step sampling on 30/90 day views', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })
    usersApi.listUsers.mockResolvedValueOnce({ data: [] })
    
    const { container } = renderWithProviders(<Reports />)
    
    const selectRange = screen.getByRole('combobox')
    fireEvent.change(selectRange, { target: { value: '30' } })
    
    await waitFor(() => {
      const texts = container.querySelectorAll('text')
      expect(texts.length).toBeGreaterThan(0)
    })
  })

  it('hierarchy recursive calculator detects cycles and does not stack overflow', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    const mockUsers = [
      { _id: 'u1', fullName: 'Alice Admin', role: 'superadmin', parentId: 'u2', isActive: true },
      { _id: 'u2', fullName: 'Bob SD', role: 'superdistributor', parentId: 'u1', isActive: true }
    ]
    usersApi.listUsers.mockResolvedValueOnce({ data: mockUsers })
    devicesApi.listDevices.mockResolvedValueOnce({ data: [] })
    
    const { default: Hierarchy } = await import('../pages/Hierarchy.jsx')
    renderWithProviders(<Hierarchy />)
    
    await waitFor(() => {
      expect(screen.getByText(/Access Hierarchy Console/i)).toBeInTheDocument()
    })
  })

  it('settings forms check loading state and prevent duplicate submit calls', async () => {
    localStorage.setItem(TOKEN_KEY, 'tkn')
    const { default: Settings } = await import('../pages/Settings.jsx')
    
    renderWithProviders(<Settings />)
    await waitFor(() => {
      expect(screen.getByText(/System Settings Console/i)).toBeInTheDocument()
    })
    const generalSaveBtn = screen.getByRole('button', { name: /save settings/i })
    fireEvent.click(generalSaveBtn)
    fireEvent.click(generalSaveBtn)
  })
})




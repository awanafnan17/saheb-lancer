import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from '../contexts/AuthContext.jsx'
import ProtectedRoute from '../components/ProtectedRoute.jsx'
import Layout from '../components/Layout.jsx'
import Sidebar from '../components/Sidebar.jsx'
import Topbar from '../components/Topbar.jsx'
import PageHeader from '../components/v2/PageHeader.jsx'
import client, { TOKEN_KEY, USER_KEY } from '../api/client.js'

// Mock the APIs
vi.mock('../api/auth.js', () => ({
  login: vi.fn(),
  me: vi.fn(),
  logoutApi: vi.fn(async () => ({ success: true })),
}))

vi.mock('../api/devices.js', () => ({
  listDevices: vi.fn(async () => ({ data: [] })),
  deviceStats: vi.fn(async () => ({ total: 0, online: 0, offline: 0, locked: 0, unlocked: 0 })),
}))

vi.mock('../api/users.js', () => ({
  listUsers: vi.fn(async () => ({ data: [] })),
  userStats: vi.fn(async () => ({ agents: 0, distributors: 0 })),
}))

vi.mock('../api/tokens.js', () => ({
  getBalance: vi.fn(async () => ({ balance: 0 })),
  listTransactions: vi.fn(async () => ({ data: [] })),
}))

// Mirror sessionStorage writes to localStorage in test mode to support client.js test-mode storage mirroring
const originalSetItem = Storage.prototype.setItem
Storage.prototype.setItem = function (key, val) {
  originalSetItem.call(this, key, val)
  if (this === sessionStorage) {
    originalSetItem.call(localStorage, key, val)
  }
}

const originalRemoveItem = Storage.prototype.removeItem
Storage.prototype.removeItem = function (key) {
  originalRemoveItem.call(this, key)
  if (this === sessionStorage) {
    originalRemoveItem.call(localStorage, key)
  }
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.clearAllMocks()
})

describe('Shell + Routing Forensic Audit Tests', () => {
  // 1. Unauthenticated user visiting protected route redirects safely.
  it('redirects unauthenticated user to login', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div data-testid="login-page">Login Page</div>} />
            <Route
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<div>Dashboard</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )
    expect(screen.getByTestId('login-page')).toBeInTheDocument()
  })

  // 2. Login route renders without auth
  it('renders login route without authentication required', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div data-testid="login-page">Login Page</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )
    expect(screen.getByTestId('login-page')).toBeInTheDocument()
  })

  // 3. Sidebar contains all expected navigation links for superadmin
  it('sidebar contains all expected navigation links for superadmin', () => {
    sessionStorage.setItem(TOKEN_KEY, 'mock-token')
    sessionStorage.setItem(USER_KEY, JSON.stringify({ name: 'Jack Admin', email: 'jack@emm.local', role: 'superadmin' }))
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Sidebar isOpen={true} onClose={() => {}} />
        </AuthProvider>
      </MemoryRouter>
    )
    expect(screen.getByRole('link', { name: /dashboard/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /devices/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /users/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /agents/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /hierarchy/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /tokens/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /reports/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /settings/i })).toBeInTheDocument()
  })

  // 4. Sidebar route links match App.jsx route paths
  it('sidebar links point to the correct routing paths', () => {
    sessionStorage.setItem(TOKEN_KEY, 'mock-token')
    sessionStorage.setItem(USER_KEY, JSON.stringify({ name: 'Jack Admin', email: 'jack@emm.local', role: 'superadmin' }))
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Sidebar isOpen={true} onClose={() => {}} />
        </AuthProvider>
      </MemoryRouter>
    )
    expect(screen.getByRole('link', { name: /dashboard/i }).getAttribute('href')).toBe('/dashboard')
    expect(screen.getByRole('link', { name: /devices/i }).getAttribute('href')).toBe('/devices')
    expect(screen.getByRole('link', { name: /users/i }).getAttribute('href')).toBe('/users')
    expect(screen.getByRole('link', { name: /agents/i }).getAttribute('href')).toBe('/agents')
    expect(screen.getByRole('link', { name: /hierarchy/i }).getAttribute('href')).toBe('/hierarchy')
    expect(screen.getByRole('link', { name: /tokens/i }).getAttribute('href')).toBe('/tokens')
    expect(screen.getByRole('link', { name: /reports/i }).getAttribute('href')).toBe('/reports')
    expect(screen.getByRole('link', { name: /settings/i }).getAttribute('href')).toBe('/settings')
  })

  // 5. Topbar notification button opens and closes
  it('topbar notification dropdown toggles open and close', async () => {
    sessionStorage.setItem(TOKEN_KEY, 'mock-token')
    sessionStorage.setItem(USER_KEY, JSON.stringify({ name: 'Jack Admin', email: 'jack@emm.local', role: 'superadmin' }))
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Topbar onMenuClick={() => {}} />
        </AuthProvider>
      </MemoryRouter>
    )
    const bellBtn = screen.getByRole('button', { name: /open notifications/i })
    expect(screen.queryByText(/local console alerts will appear here/i)).not.toBeInTheDocument()

    fireEvent.click(bellBtn)
    expect(screen.getByText(/local console alerts will appear here/i)).toBeInTheDocument()

    fireEvent.click(bellBtn)
    expect(screen.queryByText(/local console alerts will appear here/i)).not.toBeInTheDocument()
  })

  // 6. Topbar profile button opens and includes logout control
  it('topbar profile dropdown opens and displays logout trigger', async () => {
    sessionStorage.setItem(TOKEN_KEY, 'mock-token')
    sessionStorage.setItem(USER_KEY, JSON.stringify({ name: 'Jack Admin', email: 'jack@emm.local', role: 'superadmin' }))

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Topbar onMenuClick={() => {}} />
        </AuthProvider>
      </MemoryRouter>
    )
    const profileBtn = screen.getByRole('button', { name: /open user menu/i })
    expect(screen.queryByText(/role privilege/i)).not.toBeInTheDocument()

    fireEvent.click(profileBtn)
    expect(screen.getByText(/role privilege/i)).toBeInTheDocument()
    
    const signOutBtns = screen.getAllByRole('button', { name: /sign out/i })
    expect(signOutBtns.length).toBeGreaterThan(0)
  })

  // 7. Logout clears session state and redirects
  it('logout button clears session state and redirects', async () => {
    sessionStorage.setItem(TOKEN_KEY, 'mock-token')
    sessionStorage.setItem(USER_KEY, JSON.stringify({ name: 'Jack Admin', email: 'jack@emm.local', role: 'superadmin' }))
    
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div data-testid="login-page">Login Page</div>} />
            <Route
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<div>Dashboard</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )
    
    const signOutBtn = screen.getAllByRole('button', { name: /sign out/i })[0]
    fireEvent.click(signOutBtn)

    await waitFor(() => {
      expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull()
      expect(screen.getByTestId('login-page')).toBeInTheDocument()
    })
  })

  // 8. PageHeader renders title, subtitle, breadcrumbs, and actions without crash
  it('pageheader renders all details safely', () => {
    render(
      <PageHeader
        title="Admin Devices"
        subtitle="List of terminals"
        breadcrumbs={['SecureLock', 'Devices']}
        actions={<button>Test Action</button>}
      />
    )
    expect(screen.getByText('Admin Devices')).toBeInTheDocument()
    expect(screen.getByText('List of terminals')).toBeInTheDocument()
    expect(screen.getByText('SecureLock')).toBeInTheDocument()
    expect(screen.getByText('Devices')).toBeInTheDocument()
    expect(screen.getByText('Test Action')).toBeInTheDocument()
  })

  // 9. Unknown route fallback does not crash
  it('unknown routes redirect to dashboard fallback without crashing', async () => {
    sessionStorage.setItem(TOKEN_KEY, 'mock-token')
    sessionStorage.setItem(USER_KEY, JSON.stringify({ name: 'Jack Admin', email: 'jack@emm.local', role: 'superadmin' }))
    render(
      <MemoryRouter initialEntries={['/unknown-path-leak']}>
        <AuthProvider>
          <Routes>
            <Route
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<div data-testid="dash-fallback">Dashboard Main</div>} />
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )
    await waitFor(() => {
      expect(screen.getByTestId('dash-fallback')).toBeInTheDocument()
    })
  })

  // 10. No old EMM label appears in active shell UI
  it('no EMM label appears in page headers or branding areas', () => {
    sessionStorage.setItem(TOKEN_KEY, 'mock-token')
    sessionStorage.setItem(USER_KEY, JSON.stringify({ name: 'Jack Admin', email: 'jack@emm.local', role: 'superadmin' }))
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Sidebar isOpen={true} onClose={() => {}} />
          <Topbar onMenuClick={() => {}} />
          <PageHeader title="Overview" breadcrumbs={['EMM', 'Dashboard']} />
        </AuthProvider>
      </MemoryRouter>
    )
    const textContent = document.body.textContent
    expect(textContent).not.toContain('SAHEB EMM V2')
    expect(textContent).not.toContain('Saheb EMM')
    expect(screen.getAllByText('SecureLock')[0]).toBeInTheDocument()
  })

  // 11. Sidebar hides restricted links for agent role (lower role)
  it('sidebar hides restricted links for agent role', () => {
    sessionStorage.setItem(TOKEN_KEY, 'mock-token')
    sessionStorage.setItem(USER_KEY, JSON.stringify({ name: 'Agent User', email: 'agent@test.com', role: 'agent' }))

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <Sidebar isOpen={true} onClose={() => {}} />
        </AuthProvider>
      </MemoryRouter>
    )

    // Agent can see: Dashboard, Devices, Settings
    expect(screen.getByRole('link', { name: /dashboard/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /devices/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /settings/i })).toBeInTheDocument()

    // Agent cannot see: Users, Agents, Hierarchy, Tokens, Reports
    expect(screen.queryByRole('link', { name: /users/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /agents/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /hierarchy/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /tokens/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /reports/i })).not.toBeInTheDocument()
  })

  // 12. ProtectedRoute redirects unauthorized user roles to dashboard
  it('ProtectedRoute redirects unauthorized roles to dashboard', () => {
    sessionStorage.setItem(TOKEN_KEY, 'mock-token')
    sessionStorage.setItem(USER_KEY, JSON.stringify({ name: 'Agent User', email: 'agent@test.com', role: 'agent' }))

    render(
      <MemoryRouter initialEntries={['/users']}>
        <AuthProvider>
          <Routes>
            <Route path="/dashboard" element={<div data-testid="dashboard-page">Dashboard</div>} />
            <Route
              path="/users"
              element={
                <ProtectedRoute>
                  <div data-testid="users-page">Users Page</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )

    // Since agent is not allowed on /users, they should redirect to /dashboard
    expect(screen.getByTestId('dashboard-page')).toBeInTheDocument()
    expect(screen.queryByTestId('users-page')).not.toBeInTheDocument()
  })

  // 13. Auth failure on 401 response clears sessionStorage
  it('auth failure on 401 response clears sessionStorage', async () => {
    vi.useFakeTimers()
    sessionStorage.setItem(TOKEN_KEY, 'mock-token')
    sessionStorage.setItem(USER_KEY, JSON.stringify({ name: 'Admin', role: 'superadmin' }))

    const originalLocation = window.location
    const mockLocation = { href: '' }
    Object.defineProperty(window, 'location', {
      value: mockLocation,
      writable: true,
      configurable: true
    })

    try {
      const interceptors = client.interceptors.response.handlers
      const handler = interceptors.find(h => h && h.rejected)
      if (handler) {
        handler.rejected({
          response: { status: 401, data: { message: 'Session expired' } }
        }).catch(() => {})
      }
    } catch {
      // Expected rejection
    }

    vi.advanceTimersByTime(400)

    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull()
    expect(sessionStorage.getItem(USER_KEY)).toBeNull()
    expect(mockLocation.href).toBe('/admin/login')

    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true
    })
    vi.useRealTimers()
  })
})

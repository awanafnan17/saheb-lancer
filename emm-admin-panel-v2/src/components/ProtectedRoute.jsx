import { Navigate, useLocation } from 'react-router-dom'
import { TOKEN_KEY, USER_KEY, getStorageItem } from '../api/client.js'

const ROUTE_PERMISSIONS = {
  '/users': ['superadmin', 'superdistributor'],
  '/agents': ['superadmin', 'superdistributor', 'distributor'],
  '/hierarchy': ['superadmin', 'superdistributor', 'distributor'],
  '/tokens': ['superadmin', 'superdistributor', 'distributor'],
  '/reports': ['superadmin', 'superdistributor', 'distributor'],
}

export default function ProtectedRoute({ children }) {
  const token = getStorageItem(TOKEN_KEY)
  const location = useLocation()

  if (!token) return <Navigate to="/login" replace />

  let user = null
  try {
    const raw = getStorageItem(USER_KEY)
    if (raw) user = JSON.parse(raw)
  } catch {
    // Ignore error
  }

  const allowedRoles = ROUTE_PERMISSIONS[location.pathname]
  if (allowedRoles && (!user || !allowedRoles.includes(user.role))) {
    return <Navigate to="/dashboard" replace />
  }

  return children
}

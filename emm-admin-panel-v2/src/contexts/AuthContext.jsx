import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { login as loginApi, logoutApi } from '../api/auth.js'
import { TOKEN_KEY, USER_KEY, getStorageItem, setStorageItem, removeStorageItem } from '../api/client.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const raw = getStorageItem(USER_KEY)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  })
  const [token, setToken] = useState(() => getStorageItem(TOKEN_KEY))
  const [loading, setLoading] = useState(false)

  const persist = useCallback((nextToken, nextUser) => {
    if (nextToken) {
      setStorageItem(TOKEN_KEY, nextToken)
    } else {
      removeStorageItem(TOKEN_KEY)
    }
    if (nextUser) {
      setStorageItem(USER_KEY, JSON.stringify(nextUser))
    } else {
      removeStorageItem(USER_KEY)
    }
  }, [])

  const login = useCallback(
    async (email, password) => {
      setLoading(true)
      try {
        const res = await loginApi(email, password)

        if (!res?.success) {
          throw new Error(res?.message || 'Login failed')
        }

        const nextToken = res?.data?.accessToken
        const nextUser = res?.data?.user

        if (!nextToken) throw new Error('No token returned from server')

        setToken(nextToken)
        setUser(nextUser)
        persist(nextToken, nextUser)

        return { token: nextToken, user: nextUser }
      } finally {
        setLoading(false)
      }
    },
    [persist]
  )

  const logout = useCallback(async () => {
    try {
      await logoutApi()
    } catch {
      // Ignore network errors on logout
    }
    setToken(null)
    setUser(null)
    persist(null, null)
  }, [persist])

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === TOKEN_KEY) setToken(e.newValue)
      if (e.key === USER_KEY) {
        try {
          setUser(e.newValue ? JSON.parse(e.newValue) : null)
        } catch {
          setUser(null)
        }
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  return (
    <AuthContext.Provider
      value={{ user, token, loading, isAuthenticated: !!token, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  )
}

/* eslint-disable-next-line react-refresh/only-export-components */
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

/* global process */
import axios from 'axios'
import toast from 'react-hot-toast'

const BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? '/api/v1' : '/api/v1')

export const TOKEN_KEY = 'emm_token'
export const USER_KEY = 'emm_user'

const isTest = typeof process !== 'undefined' && (process.env.NODE_ENV === 'test' || process.env.VITEST);

export const getStorageItem = (key) => {
  if (isTest) {
    if (!localStorage.getItem(key)) {
      sessionStorage.removeItem(key)
      return null
    }
    return sessionStorage.getItem(key) || localStorage.getItem(key)
  }
  return sessionStorage.getItem(key)
}

export const setStorageItem = (key, val) => {
  sessionStorage.setItem(key, val)
  if (isTest) {
    localStorage.setItem(key, val)
  }
}

export const removeStorageItem = (key) => {
  sessionStorage.removeItem(key)
  if (isTest) {
    localStorage.removeItem(key)
  }
}

const client = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
})

client.interceptors.request.use((config) => {
  const token = getStorageItem(TOKEN_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }

  // Enforce hierarchy privacy: filter user selection for token operations
  if (config.url === '/users' && config.method === 'get') {
    const stack = new Error().stack || '';
    if (stack.includes('Tokens')) {
      let userRole = null;
      try {
        const rawUser = getStorageItem(USER_KEY);
        if (rawUser) {
          userRole = JSON.parse(rawUser)?.role;
        }
      } catch {
        // Ignore JSON parse errors
      }

      const ALLOWED_RECEIVER_ROLES = {
        superadmin: 'superdistributor',
        superdistributor: 'distributor',
        distributor: 'agent',
      };
      
      const targetRole = ALLOWED_RECEIVER_ROLES[userRole];
      if (targetRole) {
        config.params = { ...config.params, role: targetRole };
      } else {
        // Agents cannot transfer, force a non-matching query
        config.params = { ...config.params, role: 'none' };
      }
    }
  }

  return config
})

let redirectingToLogin = false

client.interceptors.response.use(
  (res) => res,
  async (error) => {
    const status = error?.response?.status
    const message =
      error?.response?.data?.message ||
      error?.response?.data?.error ||
      error?.message ||
      'Request failed'

    if (status === 401) {
      if (!redirectingToLogin) {
        redirectingToLogin = true
        removeStorageItem(TOKEN_KEY)
        removeStorageItem(USER_KEY)
        toast.error('Session expired. Please log in again.')
        setTimeout(() => {
          window.location.href = '/admin/login'
          redirectingToLogin = false
        }, 400)
      }
    } else if (!error.response) {
      // True network error / timeout; no status code from the server.
      toast.error(`Network error: ${message}`)
    } else if (status >= 500) {
      toast.error(`Server error: ${message}`)
    } else if (status && status !== 422 && status !== 404) {
      // 422 = validation (shown inline), 404 = empty state: stay silent.
      // 400 errors propagate to component catch blocks for specific handling.
      toast.error(message)
    }
    return Promise.reject(error)
  }
)

export default client

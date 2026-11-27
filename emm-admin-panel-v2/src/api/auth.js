import client from './client.js'

export async function login(email, password) {
  const { data } = await client.post('/auth/login', { email, password })
  return data
}

export async function me() {
  const { data } = await client.get('/auth/me')
  return data
}

export async function logoutApi() {
  try {
    await client.post('/auth/logout')
  } catch {
    // Ignore; logout locally regardless
  }
}

import client from './client.js'

export async function listUsers(params = {}) {
  const { data } = await client.get('/users', { params })
  return data
}

export async function getUser(id) {
  const { data } = await client.get(`/users/${id}`)
  return data
}

export async function createUser(userData) {
  const { data } = await client.post('/users', userData)
  return data
}

export async function updateUser(id, userData) {
  const { data } = await client.patch(`/users/${id}`, userData)
  return data
}

export async function toggleUserStatus(id) {
  const { data } = await client.patch(`/users/${id}/toggle-status`, {})
  return data
}

export async function deleteUser(id) {
  const { data } = await client.delete(`/users/${id}`)
  return data
}

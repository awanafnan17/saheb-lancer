import client from './client.js'

export async function listDevices(params = {}) {
  const { data } = await client.get('/devices', { params })
  return data
}

export async function getDevice(id) {
  const { data } = await client.get(`/devices/${id}`)
  return data
}

export async function lockDevice(id, reason = 'Manual lock from admin') {
  const { data } = await client.post(`/devices/${id}/lock`, { reason })
  return data
}

export async function unlockDevice(id) {
  const { data } = await client.post(`/devices/${id}/unlock`, {})
  return data
}

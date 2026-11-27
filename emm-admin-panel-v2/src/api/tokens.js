import client from './client.js'

export async function getBalance() {
  const { data } = await client.get('/tokens/balance')
  return data
}

export async function transferTokens(payload) {
  const { data } = await client.post('/tokens/transfer', payload)
  return data
}

export async function listTransactions(params = {}) {
  const { data } = await client.get('/tokens/transactions', { params })
  return data
}

export async function mintTokens() {
  throw new Error('mintTokens is unsupported in the current frontend/backend contract.')
}

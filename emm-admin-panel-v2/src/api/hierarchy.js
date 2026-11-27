import client from './client.js'

export async function getHierarchy() {
  const { data } = await client.get('/hierarchy')
  return data
}

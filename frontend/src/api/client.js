import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 120000,
})

export async function runSimulation(payload) {
  const response = await api.post('/simulate', {
    space: payload.space,
    crowd: payload.crowd,
    simulation: { dt: 0.1, max_steps: 800 }
  })
  return response.data
}

export async function optimizeExits(payload) {
  const response = await api.post('/optimize', {
    space:      payload.space,
    crowd:      payload.crowd,
    simulation: { dt: 0.1, max_steps: 300 },
    iterations: payload.iterations ?? 20,
  })
  return response.data
}

export async function checkHealth() {
  const response = await api.get('/health')
  return response.data
}

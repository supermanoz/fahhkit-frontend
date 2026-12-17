// @vitest-environment jsdom
// The API client feeding utils/serverStatus: mocked 522 / 503 (HTML bodies,
// like Cloudflare sends), 4xx, and airplane mode.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../utils/googleSession', () => ({ googleSignOut: vi.fn() }))

const html = (status) => ({
  ok: false,
  status,
  // Cloudflare error pages are HTML: .json() rejects.
  json: async () => {
    throw new SyntaxError('Unexpected token <')
  },
})
const json = (status, data) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => ({ data }),
})

let client
let status
let handler

function setOnLine(v) {
  Object.defineProperty(navigator, 'onLine', { value: v, configurable: true })
}

beforeEach(async () => {
  vi.resetModules()
  vi.stubEnv('VITE_APP_SHELL', 'true')
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8080')
  vi.stubEnv('VITE_API_FALLBACK_URL', '')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
  localStorage.clear()
  sessionStorage.clear()
  setOnLine(true)
  handler = () => json(200, {})
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, opts) => handler(String(url), opts))
  )
  status = await import('../utils/serverStatus')
  client = await import('./client')
})
afterEach(() => {
  status.__resetForTests()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  setOnLine(true)
})

const call = (path) => client.getJson(path, { fresh: true }).catch((e) => e)

describe('API client -> server status', () => {
  it.each([522, 503])(
    'HTML %i answers mark the server down and keep the saved login',
    async (code) => {
      client.setToken('keep-this-token')
      client.setUser({ id: 1 })
      handler = () => html(code)
      for (let i = 0; i < 3; i++) {
        const err = await call(`/v1/thing${i}`)
        expect(err.status).toBe(code)
      }
      expect(status.getServerStatus().down).toBe(true)
      expect(client.getToken()).toBe('keep-this-token')
      expect(client.getUser()).toEqual({ id: 1 })
    }
  )

  it('network errors / timeouts while online count too', async () => {
    handler = () => {
      throw new TypeError('Failed to fetch')
    }
    for (let i = 0; i < 3; i++) await call(`/v1/a${i}`)
    expect(status.getServerStatus().down).toBe(true)
  })

  it('401 / 403 / 404 answers are never downtime', async () => {
    for (const code of [401, 403, 404, 401, 403, 404]) {
      handler = () => json(code, null)
      await call('/v1/x')
    }
    expect(status.getServerStatus().down).toBe(false)
  })

  it('airplane mode: failures never show the maintenance screen', async () => {
    setOnLine(false)
    handler = () => {
      throw new TypeError('Failed to fetch')
    }
    for (let i = 0; i < 5; i++) await call(`/v1/o${i}`)
    expect(status.getServerStatus().down).toBe(false)
  })

  it('recovers on its own when the health check answers', async () => {
    vi.useFakeTimers()
    try {
      handler = () => html(522)
      for (let i = 0; i < 3; i++) await call(`/v1/d${i}`)
      expect(status.getServerStatus().down).toBe(true)
      handler = () => json(200, {})
      await vi.advanceTimersByTimeAsync(status.RETRY_MAX_MS)
      expect(status.getServerStatus().down).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const STORJ = 'https://link.storjshare.io/raw/abc/bucket/'

describe('useFallbackUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('switches to the old host once the Storj image fails', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_FILE_BASE_URL', STORJ)
    const probes = []
    vi.stubGlobal(
      'Image',
      class {
        constructor() {
          probes.push(this)
        }
      }
    )
    const { useFallbackUrl } = await import('./useFallbackUrl')
    const url = `${STORJ}files/a.png`
    const { result } = renderHook(() => useFallbackUrl(url))
    expect(result.current).toBe(url)
    act(() => probes[0].onerror())
    expect(result.current).toBe('https://cafebizarre.com.np/files/a.png')
  })
})

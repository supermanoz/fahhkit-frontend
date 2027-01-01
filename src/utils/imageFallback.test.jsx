// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const STORJ = 'https://link.storjshare.io/raw/abc/bucket/'

async function load(base) {
  vi.resetModules()
  vi.stubEnv('VITE_FILE_BASE_URL', base)
  return import('./imageFallback')
}

describe('image fallback to the old file host', () => {
  let uninstall
  afterEach(() => {
    uninstall?.()
    cleanup()
    vi.unstubAllEnvs()
  })

  it('maps only addresses under the Storj base, with the same key', async () => {
    const { fallbackImageUrl } = await load(STORJ)
    expect(fallbackImageUrl(`${STORJ}upload/a.png`)).toBe(
      'https://cafebizarre.com.np/upload/a.png'
    )
    expect(fallbackImageUrl('https://cdn.example.com/a.png')).toBeNull()
    expect(
      fallbackImageUrl('https://cafebizarre.com.np/upload/a.png')
    ).toBeNull()
    expect(fallbackImageUrl(STORJ)).toBeNull()
  })

  it('does nothing when the base is not Storj', async () => {
    const base = 'https://cafebizarre.com.np/'
    const { fallbackImageUrl } = await load(base)
    expect(fallbackImageUrl(`${base}a.png`)).toBeNull()
  })

  it("retries once, then runs the image's own onError", async () => {
    const { installImageFallback } = await load(STORJ)
    uninstall = installImageFallback()
    const onError = vi.fn()
    const { getByAltText } = render(
      <img alt="poster" src={`${STORJ}upload/a.png`} onError={onError} />
    )
    const img = getByAltText('poster')
    fireEvent.error(img)
    expect(img.src).toBe('https://cafebizarre.com.np/upload/a.png')
    expect(onError).not.toHaveBeenCalled()
    fireEvent.error(img)
    expect(onError).toHaveBeenCalledTimes(1)
  })
})

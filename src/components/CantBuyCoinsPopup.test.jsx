import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'

vi.mock('../utils/gameSound', () => ({ playSfx: vi.fn() }))
vi.mock('../api/redeem', () => ({ claimRedeemCode: vi.fn() }))

import CantBuyCoinsPopup, { CANT_BUY_COPY } from './CantBuyCoinsPopup'

afterEach(cleanup)

describe('CantBuyCoinsPopup', () => {
  it('shows the exact copy with Redeem code and OK', () => {
    render(<CantBuyCoinsPopup open onClose={() => {}} />)
    expect(screen.getByText("Can't buy Fahhcoins")).toBeInTheDocument()
    expect(
      screen.getByText("Fahhcoin purchases aren't available in this app.")
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Redeem code' })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'OK' })).toBeInTheDocument()
  })

  it('mentions no price, website or shop, and has no link', () => {
    const { container } = render(<CantBuyCoinsPopup open onClose={() => {}} />)
    const text = (container.ownerDocument.body.textContent || '').toLowerCase()
    for (const bad of ['rs.', 'npr', 'website', 'shop', 'netlify', 'http']) {
      expect(text).not.toContain(bad)
    }
    expect(container.ownerDocument.querySelector('a')).toBeNull()
    expect(screen.queryByRole('button', { name: /^buy$/i })).toBeNull()
    expect(JSON.stringify(CANT_BUY_COPY).toLowerCase()).not.toContain('website')
  })

  it('Redeem code reveals the code field; OK closes', async () => {
    const onClose = vi.fn()
    render(<CantBuyCoinsPopup open onClose={onClose} />)
    expect(screen.queryByTestId('redeem-input')).toBeNull()
    await userEvent.click(screen.getByTestId('cant-buy-redeem'))
    expect(screen.getByTestId('redeem-input')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('cant-buy-ok'))
    expect(onClose).toHaveBeenCalled()
  })

  it('renders nothing while closed', () => {
    render(<CantBuyCoinsPopup open={false} onClose={() => {}} />)
    expect(screen.queryByText("Can't buy Fahhcoins")).toBeNull()
  })
})

describe('canBuyCoins', () => {
  beforeEach(() => vi.resetModules())
  it('is off on native iOS/Android builds and on for the web', async () => {
    vi.doMock('../utils/geo', () => ({ isNative: true }))
    expect((await import('../config/purchases')).canBuyCoins()).toBe(false)
    vi.resetModules()
    vi.doMock('../utils/geo', () => ({ isNative: false }))
    expect((await import('../config/purchases')).canBuyCoins()).toBe(true)
    vi.doUnmock('../utils/geo')
  })
})

// GamePage is far too big to mount in a unit test, so guard its wiring at the
// source level: every route to a purchase goes through openCoinShop, which is
// gated by canBuyCoins().
describe('GamePage purchase entry points', () => {
  const src = readFileSync('src/pages/GamePage.jsx', 'utf8')
  it('opens the coin shop from exactly one place', () => {
    expect(src.match(/setCoinShopOpen\(true\)/g)).toHaveLength(1)
    expect(src).toMatch(
      /function openCoinShop\(\) \{\s*setCoinShopOpen\(true\)\s*if \(canBuyCoins\(\)/
    )
  })
  it('every Get coins / + callback is openCoinShop', () => {
    expect(src).toMatch(/onClick=\{openCoinShop\}/) // HUD coin "+"
    expect(src).toMatch(/onGetCoins=\{openCoinShop\}/)
    expect(src).toMatch(/onGetMore=\{openCoinShop\}/)
    expect(
      (src.match(/openCoinShop\(\)/g) || []).length
    ).toBeGreaterThanOrEqual(3)
    // no other code starts a purchase / opens the web shop
    expect(src.match(/openShopPack\(/g)).toHaveLength(1)
    expect(src).toMatch(/!canBuyCoins\(\) \|\| !buyRedirectBundle/)
    expect(src).toMatch(/if \(!canBuyCoins\(\)\) return\s*setBuyRedirectError/)
  })
  it('the price list and Buy buttons render only when purchases are allowed', () => {
    expect(src).toMatch(/coinShopOpen && !buyRedirectBundle && canBuyCoins\(\)/)
    expect(src).toMatch(/open=\{coinShopOpen && !canBuyCoins\(\)\}/)
  })
  it('the native shell has no /shop or /payment-status route', () => {
    const app = readFileSync('src/App.jsx', 'utf8')
    expect(app).not.toMatch(/path="\/shop"|path="\/payment-status"/)
    expect(app).toMatch(/path="\*" element=\{<Navigate to="\/game"/)
  })
})

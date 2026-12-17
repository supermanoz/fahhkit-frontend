import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import RedeemFooter from './RedeemFooter'
import * as api from '../api/redeem'
import { getCoins } from '../state/coins'

vi.mock('../api/redeem')
vi.mock('../utils/gameSound', () => ({ playSfx: vi.fn() }))

const open = () => fireEvent.click(screen.getByTestId('redeem-open'))
const type = (v) =>
  fireEvent.change(screen.getByTestId('redeem-input'), { target: { value: v } })

describe('RedeemFooter', () => {
  beforeEach(() => vi.resetAllMocks())
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('is collapsed until Redeem is tapped; Apply disabled while empty', () => {
    render(<RedeemFooter />)
    expect(screen.queryByTestId('redeem-input')).toBeNull()
    open()
    expect(screen.getByTestId('redeem-submit').disabled).toBe(true)
    type(' ab-1 ')
    expect(screen.getByTestId('redeem-input').value).toBe('AB-1')
    expect(screen.getByTestId('redeem-submit').disabled).toBe(false)
  })

  it('shows the backend message, keeps it until the input is edited', async () => {
    api.claimRedeemCode.mockRejectedValue(new Error('Code already used'))
    render(<RedeemFooter />)
    open()
    type('abc')
    fireEvent.submit(screen.getByTestId('redeem-input').closest('form'))
    expect((await screen.findByTestId('redeem-error')).textContent).toBe(
      'Code already used'
    )
    type('abcd')
    expect(screen.queryByTestId('redeem-error')).toBeNull()
  })

  it('falls back to a friendly message', async () => {
    api.claimRedeemCode.mockRejectedValue(new Error(''))
    render(<RedeemFooter />)
    open()
    type('abc')
    fireEvent.click(screen.getByTestId('redeem-submit'))
    expect((await screen.findByTestId('redeem-error')).textContent).toContain(
      "That code didn't work"
    )
  })

  it('updates the balance, clears the input, hides success after ~4s', async () => {
    api.claimRedeemCode.mockResolvedValue({ coins: 500, balanceAfter: 900 })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<RedeemFooter />)
    open()
    type('abc')
    fireEvent.click(screen.getByTestId('redeem-submit'))
    const ok = await screen.findByTestId('redeem-success')
    expect(ok.textContent).toContain('Code applied: +500 Fahhcoin')
    expect(getCoins()).toBe(900)
    expect(screen.getByTestId('redeem-input').value).toBe('')
    await vi.advanceTimersByTimeAsync(4100)
    expect(screen.queryByTestId('redeem-success')).toBeNull()
  })
})

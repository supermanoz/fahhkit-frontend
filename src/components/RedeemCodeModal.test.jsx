import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react'
import RedeemCodeModal from './RedeemCodeModal'
import { cleanRedeemCode } from '../utils/redeemCode'
import * as api from '../api/redeem'
import { getCoins } from '../state/coins'

vi.mock('../api/redeem')
vi.mock('../utils/gameSound', () => ({ playSfx: vi.fn() }))

describe('cleanRedeemCode', () => {
  it('uppercases and keeps only A-Z 0-9 and dash', () => {
    expect(cleanRedeemCode(' ab c-12 !x ')).toBe('ABC-12X')
  })
})

describe('RedeemCodeModal', () => {
  beforeEach(() => vi.resetAllMocks())
  afterEach(cleanup)

  it('disables Redeem while empty', () => {
    render(<RedeemCodeModal open onClose={() => {}} />)
    expect(screen.getByTestId('redeem-submit').disabled).toBe(true)
    fireEvent.change(screen.getByTestId('redeem-input'), {
      target: { value: 'ab-1' },
    })
    expect(screen.getByTestId('redeem-input').value).toBe('AB-1')
    expect(screen.getByTestId('redeem-submit').disabled).toBe(false)
  })

  it('shows the backend message and keeps the code on failure', async () => {
    api.claimRedeemCode.mockRejectedValue(new Error('Code already used'))
    render(<RedeemCodeModal open onClose={() => {}} />)
    fireEvent.change(screen.getByTestId('redeem-input'), {
      target: { value: 'abc' },
    })
    fireEvent.click(screen.getByTestId('redeem-submit'))
    expect((await screen.findByTestId('redeem-error')).textContent).toBe(
      'Code already used'
    )
    expect(screen.getByTestId('redeem-input').value).toBe('ABC')
  })

  it('celebrates and updates the balance on success', async () => {
    api.claimRedeemCode.mockResolvedValue({ coins: 50, balanceAfter: 175 })
    render(<RedeemCodeModal open onClose={() => {}} />)
    fireEvent.change(screen.getByTestId('redeem-input'), {
      target: { value: 'abc' },
    })
    fireEvent.click(screen.getByTestId('redeem-submit'))
    await waitFor(() => screen.getByTestId('redeem-win'))
    expect(screen.getByTestId('redeem-win').textContent).toContain('+50')
    expect(getCoins()).toBe(175)
  })
})

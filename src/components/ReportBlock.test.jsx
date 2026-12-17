import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const ugc = vi.hoisted(() => ({
  reportContent: vi.fn(),
  blockUserOnServer: vi.fn(),
  unblockUserOnServer: vi.fn(),
}))
vi.mock('../api/ugc', async (orig) => ({ ...(await orig()), ...ugc }))

import { BlockDialog, ReportDialog } from './ReportBlock'
import {
  getBlockedMap,
  isBlocked,
  unblockLocally,
  withoutBlocked,
} from '../utils/blockedUsers'

beforeEach(() => {
  localStorage.clear()
  Object.values(ugc).forEach((f) => f.mockReset())
})
afterEach(cleanup)

const msgTarget = {
  type: 'CHAT_MESSAGE',
  id: 9,
  userId: 7,
  name: 'Ram',
  preview: 'hello',
}

describe('ReportDialog', () => {
  it('needs a reason, then sends the report', async () => {
    ugc.reportContent.mockResolvedValue({})
    render(<ReportDialog target={msgTarget} onClose={() => {}} />)
    const send = screen.getByRole('button', { name: /send report/i })
    expect(send).toBeDisabled()
    await userEvent.click(screen.getByLabelText('Harassment or bullying'))
    await userEvent.click(send)
    expect(ugc.reportContent).toHaveBeenCalledWith(
      expect.objectContaining({
        targetType: 'CHAT_MESSAGE',
        targetId: 9,
        reportedUserId: 7,
        reason: 'HARASSMENT',
      })
    )
    expect(await screen.findByTestId('report-sent')).toBeInTheDocument()
  })

  it('offers an email fallback when the report cannot be sent', async () => {
    ugc.reportContent.mockRejectedValue(new Error('404'))
    render(<ReportDialog target={msgTarget} onClose={() => {}} />)
    await userEvent.click(screen.getByLabelText('Spam or scam'))
    await userEvent.click(screen.getByRole('button', { name: /send report/i }))
    expect(
      await screen.findByRole('button', { name: /email us/i })
    ).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/could not send/i)
  })
})

describe('BlockDialog + block list', () => {
  it('blocks on this device even if the server call fails', async () => {
    ugc.blockUserOnServer.mockRejectedValue(new Error('404'))
    const onClose = vi.fn()
    render(
      <BlockDialog target={{ userId: 7, name: 'Ram' }} onClose={onClose} />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Block' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(isBlocked(7)).toBe(true)
    expect(getBlockedMap()['7'].name).toBe('Ram')
    expect(ugc.blockUserOnServer).toHaveBeenCalledWith(7)
  })

  it('hides a blocked sender and shows them again after unblock', () => {
    const msgs = [
      { id: 1, senderId: 7, content: 'a' },
      { id: 2, senderId: 8, content: 'b' },
    ]
    localStorage.setItem(
      'rc_blocked_anon',
      JSON.stringify({ 7: { name: 'Ram' } })
    )
    expect(withoutBlocked(msgs, getBlockedMap()).map((m) => m.id)).toEqual([2])
    unblockLocally(7)
    expect(withoutBlocked(msgs, getBlockedMap())).toHaveLength(2)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const ugc = vi.hoisted(() => ({
  reportContent: vi.fn().mockResolvedValue({}),
  blockUserOnServer: vi.fn().mockResolvedValue({}),
  unblockUserOnServer: vi.fn().mockResolvedValue({}),
}))
vi.mock('../api/ugc', async (orig) => ({ ...(await orig()), ...ugc }))
vi.mock('../avatarBorders', () => ({ AvatarWithBorder: () => null }))

import ClubChat from './ClubChat'

const chat = () => ({
  status: 'ready',
  userId: 1,
  attach: () => () => {},
  setAtBottom: () => {},
  sending: false,
  send: vi.fn(),
  remove: vi.fn(),
  messages: [
    {
      id: 10,
      senderId: 2,
      senderNickname: 'Sita',
      content: 'rude words',
      sentAt: new Date().toISOString(),
    },
    {
      id: 11,
      senderId: 1,
      senderNickname: 'Me',
      content: 'my own',
      sentAt: new Date().toISOString(),
    },
  ],
})

beforeEach(() => {
  localStorage.clear()
  Object.values(ugc).forEach((f) => f.mockClear())
  Element.prototype.scrollIntoView = () => {}
})
afterEach(cleanup)

describe('club chat report / block', () => {
  it('reports another player’s message', async () => {
    render(<ClubChat chat={chat()} myRole="MEMBER" />)
    await userEvent.click(screen.getByLabelText("Sita's message"))
    await userEvent.click(screen.getByRole('button', { name: 'Report' }))
    await userEvent.click(screen.getByLabelText('Hate or abusive language'))
    await userEvent.click(screen.getByRole('button', { name: /send report/i }))
    await waitFor(() =>
      expect(ugc.reportContent).toHaveBeenCalledWith(
        expect.objectContaining({
          targetType: 'CHAT_MESSAGE',
          targetId: 10,
          reportedUserId: 2,
          reason: 'HATE',
        })
      )
    )
  })

  it('blocking hides that player’s messages', async () => {
    render(<ClubChat chat={chat()} myRole="MEMBER" />)
    await userEvent.click(screen.getByLabelText("Sita's message"))
    await userEvent.click(screen.getByRole('button', { name: 'Block' }))
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Block' }).at(-1)
    )
    await waitFor(() =>
      expect(screen.queryByText('rude words')).not.toBeInTheDocument()
    )
    expect(screen.getByText('my own')).toBeInTheDocument()
  })

  it('offers no report / block on my own message', async () => {
    render(<ClubChat chat={chat()} myRole="MEMBER" />)
    await userEvent.click(screen.getByLabelText('Your message'))
    expect(screen.queryByRole('button', { name: 'Report' })).toBeNull()
  })
})

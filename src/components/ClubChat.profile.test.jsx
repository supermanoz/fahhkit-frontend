import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('../avatarBorders', () => ({ AvatarWithBorder: () => null }))

import ClubChat from './ClubChat'

const msg = (id, senderId, nick) => ({
  id,
  senderId,
  senderNickname: nick,
  senderProfilePictureUrl: '/p.png',
  content: `hi ${id}`,
  sentAt: new Date().toISOString(),
})
const chat = (messages) => ({
  status: 'ready',
  userId: 1,
  attach: () => () => {},
  setAtBottom: () => {},
  sending: false,
  send: vi.fn(),
  remove: vi.fn(),
  messages,
})

beforeEach(() => {
  localStorage.clear()
  Element.prototype.scrollIntoView = () => {}
})
afterEach(cleanup)

describe('club chat sender profile', () => {
  it('opens the sender profile from the avatar and from the name', async () => {
    const onViewProfile = vi.fn()
    render(
      <ClubChat
        chat={chat([msg(10, 2, 'Sita')])}
        myRole="MEMBER"
        onViewProfile={onViewProfile}
      />
    )
    await userEvent.click(screen.getByLabelText("View Sita's profile"))
    await userEvent.click(screen.getByRole('button', { name: 'Sita' }))
    expect(onViewProfile).toHaveBeenCalledTimes(2)
    expect(onViewProfile).toHaveBeenCalledWith({
      userId: 2,
      nickname: 'Sita',
      profilePictureUrl: '/p.png',
    })
  })

  it('own messages have no avatar / name to tap', () => {
    render(
      <ClubChat
        chat={chat([msg(11, 1, 'Me')])}
        myRole="MEMBER"
        onViewProfile={vi.fn()}
      />
    )
    expect(screen.queryByLabelText(/View .* profile/)).toBeNull()
  })

  it('a sender with no id is not tappable', () => {
    const onViewProfile = vi.fn()
    render(
      <ClubChat
        chat={chat([msg(12, null, 'Ghost')])}
        myRole="MEMBER"
        onViewProfile={onViewProfile}
      />
    )
    expect(screen.queryByLabelText(/View .* profile/)).toBeNull()
    expect(screen.getByText('Ghost')).toBeTruthy()
  })
})

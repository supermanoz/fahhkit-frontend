import { deleteJson, getJson, postJson } from './client'
import { dedupe, forgetMatching } from '../utils/requestCache'

// Club chat (ClubChatController in the FahhKit backend). The server works
// out the club from the caller's membership.
//   Message: { id, senderId, senderNickname, senderProfilePictureUrl,
//              content, sentAt }
// Live updates arrive over STOMP (see useGameSocket's onClubChat).

export const CLUB_CHAT_MAX_LENGTH = 500
export const CLUB_CHAT_PAGE_SIZE = 50

// The last 50 messages, oldest first.
export function getClubChatMessages() {
  return dedupe('clubchat:messages', () =>
    getJson('/v1/club-chat/messages', { fresh: true })
  )
}

// Resolves to the saved message.
export function sendClubChatMessage(content) {
  return postJson('/v1/club-chat/messages', { content }).finally(() =>
    forgetMatching('clubchat:')
  )
}

// Own messages, or any message for a leader / co-leader.
export function deleteClubChatMessage(id) {
  return deleteJson(`/v1/club-chat/messages/${id}`).finally(() =>
    forgetMatching('clubchat:')
  )
}

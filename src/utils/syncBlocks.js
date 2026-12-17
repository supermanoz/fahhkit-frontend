import {
  blockUserOnServer,
  getBlockedUsers,
  unblockUserOnServer,
} from '../api/ugc'
import {
  applyServerBlocks,
  markBlockSynced,
  unblockLocally,
} from './blockedUsers'

// Pull the server's block list into this device (so a reinstall / second phone
// has it) and re-send blocks the server never confirmed. Never throws: a
// failure just leaves the local list as it is.
export async function syncBlockedUsers() {
  try {
    const pending = applyServerBlocks(await getBlockedUsers())
    await Promise.all(
      pending.map((id) =>
        blockUserOnServer(id)
          .then(() => markBlockSynced(id))
          .catch(() => {})
      )
    )
    return true
  } catch {
    return false
  }
}

// Unblock is server-first so the next sync cannot bring the block back.
// 404 = the server never had it: fine. -> true when the player is unblocked.
export async function unblockPlayer(userId) {
  try {
    await unblockUserOnServer(userId)
  } catch (err) {
    if (err?.status !== 404) return false
  }
  unblockLocally(userId)
  return true
}

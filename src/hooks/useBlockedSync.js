import { useEffect } from 'react'
import { syncBlockedUsers } from '../utils/syncBlocks'

// Once the player is signed in and the game is ready: pull their block list.
export function useBlockedSync(userId, ready) {
  useEffect(() => {
    if (userId && ready) syncBlockedUsers()
  }, [userId, ready])
}

import { useEffect } from 'react'
import { searchClubsByName } from '../api/club'
import { clubEmblemFor, rememberClubEmblem } from '../state/clubEmblems'

// Some payloads (a player's profile) carry only the club's name, so no badge
// can draw its uploaded emblem unless another screen already saw it. Looks the
// club up by name, at most once per name per session.
const asked = new Set()

const sameName = (a, b) =>
  String(a ?? '')
    .trim()
    .toLowerCase() ===
  String(b ?? '')
    .trim()
    .toLowerCase()

export function useClubEmblemByName(name) {
  useEffect(() => {
    const key = name?.trim().toLowerCase()
    if (!key || asked.has(key) || clubEmblemFor({ name })) return
    asked.add(key)
    searchClubsByName(name.trim())
      .then((clubs) => {
        // The search is "name contains": only the club itself will do.
        const club = clubs?.find((c) => sameName(c.name, name))
        if (club?.emblemUrl)
          rememberClubEmblem({
            clubId: club.id,
            name: club.name,
            emblemUrl: club.emblemUrl,
          })
      })
      // Silent: the badge keeps the shield, and a later open asks again.
      .catch(() => asked.delete(key))
  }, [name])
}

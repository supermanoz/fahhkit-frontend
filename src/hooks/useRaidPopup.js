import { useCallback, useEffect, useRef, useState } from 'react'
import { RAID_ENABLED } from '../config/features'
import {
  hasSeenDefeat,
  markDefeatSeen,
  nextRaidPopup,
} from '../utils/raidPopup'

// Which boss-raid popup holds the screen: the defeat popup (once per raid and
// player), then the reward picker (while a choice is waiting). The popup queue
// (utils/popupQueue.js) puts both after rollout/welcome/tour and before the
// daily reward.
//
//   const raidPopup = useRaidPopup({ userId, raid, claim, blocked })
//   `raid`: the visible raid (open / 24 h grace) - nothing pops without it.
//   `claim`: an unclaimed reward of any age, opened only by a tap.
//   raidPopup.raid          the raid the popup is about
//   raidPopup.kind          'defeat' | 'picker' | null  (what to render)
//   raidPopup.holdsQueue    one is waiting or showing: the daily reward waits
//   raidPopup.openPicker()  from the raid screen (shows even over it)
export function useRaidPopup({ userId, raid, claim = null, blocked = false }) {
  const eventId = raid?.eventId ?? null
  // Session memory next to localStorage's, in case storage is unavailable.
  const [defeatDone, setDefeatDone] = useState(() => new Set())
  const [pickerDismissed, setPickerDismissed] = useState(() => new Set())
  const [manual, setManual] = useState(false)
  const shownRef = useRef(null)

  const next =
    RAID_ENABLED && userId && raid
      ? nextRaidPopup(raid, {
          // Marked seen the moment it shows: that mark must not take it off
          // the screen again on the next render.
          defeatSeen:
            defeatDone.has(eventId) ||
            (shownRef.current !== eventId && hasSeenDefeat(userId, eventId)),
          pickerDismissed: pickerDismissed.has(eventId),
        })
      : null

  const manualRaid = raid?.hasPendingRewardChoice ? raid : claim
  const tapped = manual && RAID_ENABLED && Boolean(manualRaid)
  const kind = tapped ? 'picker' : blocked ? null : next

  // Showing it is what counts as "seen": it never comes back, even if the app
  // is killed with it open.
  useEffect(() => {
    if (kind !== 'defeat' || shownRef.current === eventId) return
    shownRef.current = eventId
    markDefeatSeen(userId, eventId)
  }, [kind, userId, eventId])

  const closeDefeat = useCallback(() => {
    setDefeatDone((s) => new Set(s).add(eventId))
  }, [eventId])
  const pickerId = (tapped ? manualRaid : raid)?.eventId ?? null
  const closePicker = useCallback(() => {
    setManual(false)
    setPickerDismissed((s) => new Set(s).add(pickerId))
  }, [pickerId])
  const openPicker = useCallback(() => setManual(true), [])

  return {
    kind,
    raid: tapped ? manualRaid : raid,
    holdsQueue: next !== null,
    closeDefeat,
    closePicker,
    openPicker,
  }
}

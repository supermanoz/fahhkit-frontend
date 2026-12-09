/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useLayoutEffect, useRef, useState } from 'react'
import ClubBadge from './ClubBadge'
import './ProfileHeader.css'

// Profile header row: avatar (with its runner-label badge) at the left; the
// name (large) and, under it, the club shield + name as plain bold text.
// The close button sits at the right (the host screen's own).
//   avatar     a <ProfileAvatar/>
//   aside      small badges beside the name (streak)
//   onViewClub tap the club to open it (omit for plain text)
// How far the avatar's border art sticks out past its right edge, measured
// from the real geometry (it differs per border), so the name column can
// start after it instead of under it.
function useArtOverhang() {
  const ref = useRef(null)
  const [px, setPx] = useState(0)
  useLayoutEffect(() => {
    const slot = ref.current
    if (!slot) return undefined
    const measure = () => {
      const ab = slot.querySelector('.ab')
      if (!ab) return setPx(0)
      const box = ab.getBoundingClientRect()
      let right = box.right
      ab.querySelectorAll(':scope > .ab-art, :scope > .ab-static').forEach(
        (el) => {
          right = Math.max(right, el.getBoundingClientRect().right)
        }
      )
      setPx(Math.max(0, Math.ceil(right - box.right)))
    }
    measure()
    const mo =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(measure)
    mo?.observe(slot, { childList: true, subtree: true })
    const ro =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(slot)
    return () => {
      mo?.disconnect()
      ro?.disconnect()
    }
  }, [])
  return [ref, px]
}

export default function ProfileHeader({
  avatar,
  name,
  aside,
  clubName,
  onViewClub,
  loadingName = false, // name not known yet: grey bar
  loadingClub = false, // club not known yet: grey bar
}) {
  const [slotRef, overhang] = useArtOverhang()
  const club = clubName ? (
    <>
      <ClubBadge name={clubName} size={30} />
      <span className="phead-club-name">{clubName}</span>
    </>
  ) : null
  return (
    <header className="phead">
      {/* The slot reserves the border art's overhang on the right (>= the 12px
          gap), so the name never starts under it. The photo doesn't move. */}
      <div
        ref={slotRef}
        className="phead-avatar"
        style={{ marginRight: overhang }}
      >
        {avatar}
      </div>
      <div className="phead-text">
        {loadingName && !name ? (
          <span className="g-skeleton phead-sk phead-sk-name" />
        ) : name ? (
          <h2 className="phead-name">
            <span className="phead-name-text">{name}</span>
            {aside}
          </h2>
        ) : null}
        {loadingClub && !clubName ? (
          <span className="g-skeleton phead-sk phead-sk-club" />
        ) : null}
        {club &&
          (onViewClub ? (
            <button
              type="button"
              className="phead-club"
              aria-label={`View ${clubName}`}
              onClick={() => onViewClub(clubName)}
            >
              {club}
            </button>
          ) : (
            <div className="phead-club is-static">{club}</div>
          ))}
      </div>
    </header>
  )
}

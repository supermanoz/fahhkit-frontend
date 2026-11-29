/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import Avatar from '../game/ui/Avatar'
import { resolveFileUrl } from '../api/client'
import { useAppActive } from '../hooks/useAppActive'
import { useImageStatus } from '../hooks/useImageStatus'
import { installBorderStyles, useAnimationSlot } from './animation'
import { getMyUserId, useUserBorder } from './borderStore'
import { loadMyBorder } from './myBorder'
import {
  getBorderInfo,
  playerIdOf,
  rememberBorderFrom,
} from './getBorderFromPayload'
import {
  BORDER_BY_SLUG,
  DEFAULT_BORDER_SPEC,
  FIT,
  HOLE_FIT,
  OVERLAY_CLIP,
} from './manifest'
import { DEFAULT_BORDER, slugFromName, slugOrDefault } from './slug'
import './AvatarWithBorder.css'

installBorderStyles()

// The one avatar for the whole app: a player's picture (or initial) with an
// optional animated border around it.
//
//   size       avatar edge in px. The layout box is EXACTLY this; the border
//              art overflows it (no layout shift, nothing to reserve).
//   src, name  picture URL and the name whose initial is the fallback
//   border     a slug, a store item ({name, assetUrl, category...}) or
//              omitted. Wins over `player`.
//   player     a list row / profile / opponent. Its border comes through
//              getBorderFromPayload (+ the shared per-user cache), so no
//              screen reads the border field itself.
//   userId     just an id (when all a screen has is who they are);
//   mine       true = this is me (uses my equipped border)
//   animated   false = still frame (dense lists). Default true.
//   level      level number for the corner badge; `badge` = any node instead.
//   wrapClassName  class for the outer box (className goes to the face)
//
// Everything else (ring, fallbackColor, initials, holdUntilLoaded) goes to the
// face unchanged.

const isStoreItem = (o) =>
  o &&
  typeof o === 'object' &&
  (o.category === 'AVATAR_BORDER' ||
    (typeof o.name === 'string' &&
      (o.priceFahhcoin !== undefined || o.assetUrl !== undefined)))

function useResolvedBorder(border, player, userIdProp, mine) {
  const userId = border
    ? null
    : mine
      ? getMyUserId()
      : (userIdProp ?? playerIdOf(player))
  const cached = useUserBorder(userId)
  const info = !border && player ? getBorderInfo(player) : null

  useEffect(() => {
    if (!border && player) rememberBorderFrom(player)
  }, [border, player])

  const isMe = userId != null && userId === getMyUserId()
  useEffect(() => {
    // My own avatar: make sure my equipped border is known (deduped + cached).
    if (isMe) loadMyBorder()
  }, [isMe])

  if (border) {
    if (typeof border === 'string') {
      return { slug: slugOrDefault(border), staticUrl: null }
    }
    const item = border.storeItem || border
    if (isStoreItem(item)) {
      const slug = slugOrDefault(item.name)
      // The default item uses the bundled image; only other unknown
      // names fall back to the backend's static assetUrl.
      const url =
        slug === DEFAULT_BORDER && slugFromName(item.name) !== DEFAULT_BORDER
          ? resolveFileUrl(item.assetUrl)
          : null
      return { slug, staticUrl: url }
    }
    return { slug: DEFAULT_BORDER, staticUrl: null }
  }
  // My own rows always use my equipped border; others use what the row says,
  // then what we already learned about them.
  if (isMe && cached) return { slug: cached, staticUrl: null }
  if (info?.known) return { slug: info.slug, staticUrl: null }
  return { slug: cached || DEFAULT_BORDER, staticUrl: null }
}

// One IntersectionObserver for every avatar on the page.
let sharedObserver
const watchers = new WeakMap()
function observe(el, cb) {
  if (typeof IntersectionObserver === 'undefined') {
    cb(true)
    return () => {}
  }
  sharedObserver ||= new IntersectionObserver(
    (entries) => {
      for (const e of entries) watchers.get(e.target)?.(e.isIntersecting)
    },
    { rootMargin: '160px' }
  )
  watchers.set(el, cb)
  sharedObserver.observe(el)
  return () => {
    watchers.delete(el)
    sharedObserver.unobserve(el)
  }
}

function useNearViewport(ref) {
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = ref.current
    return el ? observe(el, setNear) : undefined
  }, [ref])
  return near
}

let idSeq = 0

export default function AvatarWithBorder({
  size = 48,
  border,
  player,
  userId,
  mine = false,
  animated = true,
  level,
  badge,
  className = '',
  wrapClassName = '',
  ...faceProps
}) {
  const { slug, staticUrl } = useResolvedBorder(border, player, userId, mine)
  // The default border is a bundled still image (no sheet, nothing to animate).
  const spec =
    BORDER_BY_SLUG.get(slug) ||
    (slug === DEFAULT_BORDER && !staticUrl ? DEFAULT_BORDER_SPEC : null)

  const rootRef = useRef(null)
  const near = useNearViewport(rootRef)
  const appActive = useAppActive()
  const reduced = useReducedMotion()
  const [slotId] = useState(() => `ab${++idSeq}`)

  // Images load only once the avatar is (nearly) on screen.
  const stillStatus = useImageStatus(spec && near ? spec.still : null)
  const wantsMotion = Boolean(
    spec?.file &&
    near &&
    animated &&
    !reduced &&
    appActive &&
    stillStatus !== 'error'
  )
  const hasSlot = useAnimationSlot(slotId, wantsMotion)
  const sheetStatus = useImageStatus(hasSlot ? spec.file : null)

  let art = null
  if (spec && near && stillStatus !== 'error') {
    art = (
      <ArtBox spec={spec}>
        <span className={`ab-spr ab-still ab-still-${slug}`} />
        {hasSlot && sheetStatus === 'loaded' && (
          <span className={`ab-spr ab-sheet ab-sheet-${slug}`} />
        )}
      </ArtBox>
    )
  } else if (staticUrl && near) {
    art = (
      <span className="ab-static" aria-hidden="true">
        <img src={staticUrl} alt="" decoding="async" loading="lazy" />
      </span>
    )
  }

  return (
    <span
      ref={rootRef}
      className={`ab g-avatar-wrap ${wrapClassName}`}
      style={{ '--ab-size': `${size}px` }}
      data-border={slug}
    >
      <Avatar size={size} className={`ab-face ${className}`} {...faceProps} />
      {art}
      {(level != null || badge) && (
        <span className="g-avatar-level ab-badge">
          {badge || <span className="g-badge g-badge-level">{level}</span>}
        </span>
      )}
    </span>
  )
}

// Positions the art so the ring's centre lands on the avatar's centre. All in
// percent of the avatar box, so it follows any size (and CSS-driven resizes).
function ArtBox({ spec, children }) {
  // Rings: the frame's hole is scaled to the avatar. Overlays (no hole): the
  // outer radius is scaled instead.
  const half = spec.frameSize / 2
  const k = spec.overlay
    ? (FIT * half) / spec.outerRadius
    : (HOLE_FIT * half) / spec.holeRadius
  if (spec.overlay) {
    // No ring: clip to a circle slightly larger than the avatar.
    const inner = k / OVERLAY_CLIP
    return (
      <span
        className="ab-art ab-art-clip"
        aria-hidden="true"
        style={{
          width: `${OVERLAY_CLIP * 100}%`,
          height: `${OVERLAY_CLIP * 100}%`,
          left: `${(0.5 - OVERLAY_CLIP / 2) * 100}%`,
          top: `${(0.5 - OVERLAY_CLIP / 2) * 100}%`,
        }}
      >
        <span
          className="ab-art ab-art-inner"
          style={{
            width: `${inner * 100}%`,
            height: `${inner * 100}%`,
            left: `${(0.5 - (spec.centerX / spec.frameSize) * inner) * 100}%`,
            top: `${(0.5 - (spec.centerY / spec.frameSize) * inner) * 100}%`,
          }}
        >
          {children}
        </span>
      </span>
    )
  }
  return (
    <span
      className="ab-art"
      aria-hidden="true"
      style={{
        width: `${k * 100}%`,
        height: `${k * 100}%`,
        left: `${(0.5 - (spec.centerX / spec.frameSize) * k) * 100}%`,
        top: `${(0.5 - (spec.centerY / spec.frameSize) * k) * 100}%`,
      }}
    >
      {children}
    </span>
  )
}

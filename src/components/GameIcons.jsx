/* eslint-disable react/prop-types -- no prop-types dependency in this project */
// The game's UI icon set, drawn to Apple's HIG / SF Symbols conventions
// instead of mixing Font Awesome, Bootstrap and game-icons.net glyphs:
// one 24x24 grid, one 2.25px stroke weight everywhere, round caps and joins,
// no gradients or shading. Color is always currentColor, so an icon takes
// the tint of whatever badge/button it sits in (and adapts with it); the
// main shape gets an optional second tone - the same tint at low opacity,
// like SF Symbols' "hierarchical" rendering - rather than a second color.
// Drop-in for react-icons: sized 1em, className passes through.

const TINT = { fill: 'currentColor', fillOpacity: 0.3 }
const SOLID = { fill: 'currentColor', stroke: 'none' }

function GameIcon({ className, children, ...props }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className ? `game-icon ${className}` : 'game-icon'}
      {...props}
    >
      {children}
    </svg>
  )
}

export function IconTrophy(props) {
  return (
    <GameIcon {...props}>
      <path d="M7 4h10v5a5 5 0 0 1-10 0z" {...TINT} />
      <path d="M7 5.5H4.5v1a3.5 3.5 0 0 0 3 3.5M17 5.5h2.5v1a3.5 3.5 0 0 1-3 3.5" />
      <path d="M12 14v6M8 20h8" />
    </GameIcon>
  )
}

// #1 podium spot on the leaderboard (see LeaderboardPodium.jsx).
export function IconCrown(props) {
  return (
    <GameIcon {...props}>
      <path d="M3 18L5 9L9 12L12 6L15 12L19 9L21 18Z" {...TINT} />
      <path d="M3 18L5 9L9 12L12 6L15 12L19 9L21 18Z" />
      <path d="M4.5 20.5h15" />
    </GameIcon>
  )
}

export function IconUser(props) {
  return (
    <GameIcon {...props}>
      <circle cx="12" cy="8" r="4" {...TINT} />
      <path d="M4 20.5a8 8 0 0 1 16 0z" {...TINT} />
    </GameIcon>
  )
}

export function IconUsers(props) {
  return (
    <GameIcon {...props}>
      <circle cx="9" cy="8" r="3.5" {...TINT} />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0z" {...TINT} />
      <path d="M15.5 4.6a3.5 3.5 0 0 1 0 6.8M17.5 13.8a6.5 6.5 0 0 1 4 6.2" />
    </GameIcon>
  )
}

export function IconStore(props) {
  return (
    <GameIcon {...props}>
      <path d="M5 12v8h14v-8" />
      <path
        d="M3 9 4.5 4h15L21 9a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"
        {...TINT}
      />
      <path d="M10 20v-4.5h4V20" />
    </GameIcon>
  )
}

export function IconPlay(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M8 5.8v12.4a1.2 1.2 0 0 0 1.8 1l9.9-6.2a1.2 1.2 0 0 0 0-2L9.8 4.8a1.2 1.2 0 0 0-1.8 1z"
        {...TINT}
      />
    </GameIcon>
  )
}

export function IconPause(props) {
  return (
    <GameIcon {...props}>
      <rect x="7" y="5" width="4" height="14" rx="1.2" {...TINT} />
      <rect x="13" y="5" width="4" height="14" rx="1.2" {...TINT} />
    </GameIcon>
  )
}

// Race (PvP) - two crossed blades, each with a crossguard and grip.
export function IconSwords(props) {
  return (
    <GameIcon {...props}>
      <path d="M20 4v3L10 17l-3-3L17 4z" {...TINT} />
      <path d="M4 4v3l10 10 3-3L7 4z" {...TINT} />
      <path d="M6 13l5 5M8.5 15.5 5 19M18 13l-5 5M15.5 15.5 19 19" />
    </GameIcon>
  )
}

// Chat - a speech bubble with a tail.
export function IconChat(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M5 4.5h14a2.5 2.5 0 0 1 2.5 2.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 3.5V17.5H5A2.5 2.5 0 0 1 2.5 15V7A2.5 2.5 0 0 1 5 4.5z"
        {...TINT}
      />
      <path d="M7.5 10h9M7.5 13h5" />
    </GameIcon>
  )
}

// Club Wars - two flag poles crossing in an X, flags waving outward.
export function IconCrossedFlags(props) {
  return (
    <GameIcon {...props}>
      <path d="M6 21 17 3M18 21 7 3" />
      <path
        d="M17 3.5c2 1.2 3.4-.4 4.5.6l-1.2 3.4c-1-.9-2.6.6-4.4-.5z"
        {...TINT}
      />
      <path
        d="M7 3.5c-2 1.2-3.4-.4-4.5.6l1.2 3.4c1-.9 2.6.6 4.4-.5z"
        {...TINT}
      />
    </GameIcon>
  )
}

// Solid stroke only, no TINT fill - a 30%-opacity body (like every other
// icon's "hierarchical" fill here) read as nearly invisible wherever this
// sits in a pale badge. The Mail header badge, the section-switcher's Mail
// row and the News tab now use the real mail_icon.png/.webp asset instead
// (see MAIL_ICON_SRC in GamePage.jsx/MailPanel.jsx) - this stays in use
// for the radial FAB menu's Mail icon and the inbox list's per-item
// envelope glyphs, neither asked to change here.
export function IconEnvelope(props) {
  return (
    <GameIcon {...props}>
      <rect x="2.5" y="5" width="19" height="14" rx="3" />
      <polyline points="4.5,7 12,13.5 19.5,18" />
      <polyline points="19.5,7 12,13.5 4.5,18" />
    </GameIcon>
  )
}

export function IconEnvelopeOpen(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M3 10l9-6.5 9 6.5v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18.5z"
        {...TINT}
      />
      <path d="m3.5 10.5 8.5 5.5 8.5-5.5" />
    </GameIcon>
  )
}

export function IconGift(props) {
  return (
    <GameIcon {...props}>
      <rect x="4.5" y="11" width="15" height="9.5" rx="1.5" {...TINT} />
      <rect x="3" y="7.5" width="18" height="3.5" rx="1" />
      <path d="M12 7.5v13" />
      <path d="M12 7.5S10.5 3.5 8 4.2C6 4.8 7 7.5 9 7.5zM12 7.5s1.5-4 4-3.3c2 .6 1 3.3-1 3.3z" />
    </GameIcon>
  )
}

export function IconTicket(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M3 8.5a1.5 1.5 0 0 1 1.5-1.5h15A1.5 1.5 0 0 1 21 8.5v2a1.8 1.8 0 0 0 0 3.5v2a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16v-2a1.8 1.8 0 0 0 0-3.5z"
        {...TINT}
      />
      <path d="M14.5 7v10" strokeDasharray="1.6 2" />
    </GameIcon>
  )
}

export function IconMegaphone(props) {
  return (
    <GameIcon {...props}>
      <path d="M3 10v4a1 1 0 0 0 1 1h3l9 5V4L7 9H4a1 1 0 0 0-1 1z" {...TINT} />
      <path d="m7 15 1.5 5M19.5 9.5a3.5 3.5 0 0 1 0 5" />
    </GameIcon>
  )
}

// Heroes - a Spartan helmet in profile (facing left, like the original):
// domed shell with neck guard, eye slot, cheek-guard line and plume crest.
export function IconHelmet(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M6 12a7 7 0 0 1 14 0v6a2.5 2.5 0 0 1-2.5 2.5h-9L6 18z"
        {...TINT}
      />
      <path d="M6 14h4.5M13.5 20.5c0-2.5 1.3-4.5 3.5-5.5" />
      <path d="M7.5 7.5C8.5 4 11.5 2.5 15 3c3 .5 5.5 2.5 6.5 5.5" />
    </GameIcon>
  )
}

export function IconVolumeUp(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M3.5 9.5v5a1 1 0 0 0 1 1h3l4.5 4v-15l-4.5 4h-3a1 1 0 0 0-1 1z"
        {...TINT}
      />
      <path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" />
    </GameIcon>
  )
}

export function IconVolumeLow(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M3.5 9.5v5a1 1 0 0 0 1 1h3l4.5 4v-15l-4.5 4h-3a1 1 0 0 0-1 1z"
        {...TINT}
      />
      <path d="M15.5 9a4 4 0 0 1 0 6" />
    </GameIcon>
  )
}

export function IconVolumeMute(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M3.5 9.5v5a1 1 0 0 0 1 1h3l4.5 4v-15l-4.5 4h-3a1 1 0 0 0-1 1z"
        {...TINT}
      />
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
    </GameIcon>
  )
}

// Shade icon (Shop's Territory tab): a paint palette.
export function IconShade(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M12 3.5c-4.7 0-8.5 3.5-8.5 8s3.8 8.5 8.5 8.5c1.4 0 2-.9 2-1.7 0-1.3-1.1-1.7-1.1-2.8 0-.9.7-1.5 1.6-1.5H17c2 0 3.5-1.4 3.5-3.4 0-4-3.7-7.1-8.5-7.1z"
        {...TINT}
      />
      <circle cx="7.8" cy="11.5" r="1" {...SOLID} />
      <circle cx="10.5" cy="7.8" r="1" {...SOLID} />
      <circle cx="15" cy="8" r="1" {...SOLID} />
    </GameIcon>
  )
}

export function IconFlag(props) {
  return (
    <GameIcon {...props}>
      <path d="M5.5 4.5h12l-2.5 4 2.5 4h-12z" {...TINT} />
      <path d="M5.5 21V3.5" />
    </GameIcon>
  )
}

// Fixed-colour flag icon for the Leaderboard's District/Country tabs (see
// GamePage.jsx, and src/assets/ui/globe-scope.png for the matching Global
// tab's globe, a provided raster asset rather than a hand-drawn SVG) -
// unlike every other icon in this file, this deliberately doesn't use
// currentColor/GameIcon: the brief wants it red on both the active
// (slate-filled) and inactive (light wood) tab, never tinted white or
// slate the way an icon riding the button's text colour would be.
export function IconFlagScope({ className, ...props }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
      className={className ? `game-icon ${className}` : 'game-icon'}
      {...props}
    >
      <path
        d="M6 3v18"
        stroke="#2B2420"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M6 4.5h12l-3 4 3 4H6z"
        fill="#D32F2F"
        stroke="#7A1512"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function IconFlagCheckered(props) {
  return (
    <GameIcon {...props}>
      <path d="M5.5 4.5h14v8h-14z" />
      <path
        d="M5.5 4.5h4.7v4H5.5zM14.8 4.5h4.7v4h-4.7zM10.2 8.5h4.6v4h-4.6z"
        {...SOLID}
      />
      <path d="M5.5 21V3.5" />
    </GameIcon>
  )
}

export function IconList(props) {
  return (
    <GameIcon {...props}>
      <circle cx="4.5" cy="6" r="1.5" {...SOLID} />
      <circle cx="4.5" cy="12" r="1.5" {...SOLID} />
      <circle cx="4.5" cy="18" r="1.5" {...SOLID} />
      <path d="M9 6h11M9 12h11M9 18h11" />
    </GameIcon>
  )
}

// One big bold ring ("O") instead of IconList's thin lines-and-dots, for
// the main radial-menu FAB (see GamePage.jsx's .game-menu-btn) - an
// outline, not a filled dot, so it reads as the same weight/style as the
// bold IconClose "X" it swaps with when the menu opens (GamePage.jsx
// passes a matching strokeWidth to both).
export function IconMenuOrb(props) {
  return (
    <GameIcon {...props}>
      <circle cx="12" cy="12" r="9" />
    </GameIcon>
  )
}

export function IconClose(props) {
  return (
    <GameIcon {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </GameIcon>
  )
}

export function IconCheck(props) {
  return (
    <GameIcon {...props}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </GameIcon>
  )
}

export function IconWarning(props) {
  return (
    <GameIcon {...props}>
      <path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17.2v.1" />
    </GameIcon>
  )
}

export function IconEdit(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M4 20l1-4.5L15.5 5a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19z"
        {...TINT}
      />
      <path d="M4 20l1-4.5L15.5 5a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19zM13.5 7l3.5 3.5" />
    </GameIcon>
  )
}

export function IconMusicNote(props) {
  return (
    <GameIcon {...props}>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6" cy="18" r="3" {...TINT} />
      <circle cx="17" cy="16" r="3" {...TINT} />
    </GameIcon>
  )
}

export function IconBell(props) {
  return (
    <GameIcon {...props}>
      <path d="M6 10a6 6 0 0 1 12 0c0 4 1.5 5.5 2 6H4c.5-.5 2-2 2-6Z" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </GameIcon>
  )
}

export function IconTrash(props) {
  return (
    <GameIcon {...props}>
      <path d="M5 7h14M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="M7 7l1 13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1l1-13" />
      <path d="M10 11v6M14 11v6" />
    </GameIcon>
  )
}

export function IconChevronDown(props) {
  return (
    <GameIcon {...props}>
      <path d="m6 9 6 6 6-6" />
    </GameIcon>
  )
}

export function IconChevronLeft(props) {
  return (
    <GameIcon {...props}>
      <path d="m15 6-6 6 6 6" />
    </GameIcon>
  )
}

export function IconChevronRight(props) {
  return (
    <GameIcon {...props}>
      <path d="m9 6 6 6-6 6" />
    </GameIcon>
  )
}

export function IconClock(props) {
  return (
    <GameIcon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </GameIcon>
  )
}

// Diagonal "maximize" glyph (two corner brackets pointing NE/SW) - the
// run-stats card's expand/collapse toggle, replacing IconChevronDown there.
export function IconExpand(props) {
  return (
    <GameIcon {...props}>
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </GameIcon>
  )
}

// Fahhcoin - a short stack behind one coin facing forward. (A tall even
// stack alone reads as SF Symbols' "cylinder" - a database - not money.)
export function IconCoins(props) {
  return (
    <GameIcon {...props}>
      <ellipse cx="9" cy="6" rx="6" ry="2.5" {...TINT} />
      <path d="M3 6v3.5C3 10.9 5.7 12 9 12M15 6v3M3 9.5V13c0 1.4 2.7 2.5 6 2.5" />
      <circle cx="15.5" cy="15.5" r="5.5" {...TINT} />
      <circle cx="15.5" cy="15.5" r="2.2" />
    </GameIcon>
  )
}

// A territory: a dashed parcel outline with a tinted fill (the "area" stat).
export function IconArea(props) {
  return (
    <GameIcon {...props}>
      <path d="M5 6.5 12 4l7 3.5-1.5 10L11 20 4.5 15.5z" {...TINT} />
      <path
        d="M5 6.5 12 4l7 3.5-1.5 10L11 20 4.5 15.5z"
        strokeDasharray="3 3"
      />
    </GameIcon>
  )
}

export function IconCrosshairs(props) {
  return (
    <GameIcon {...props}>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="1.5" {...SOLID} />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    </GameIcon>
  )
}

// A compass needle, Google Maps' own "compass mode" glyph - two triangles
// pinched at a shared center pivot, the top one tinted so it always reads
// as "this half points where you're told is north" even before it's
// rotated to match a real heading.
export function IconCompassNeedle(props) {
  return (
    <GameIcon {...props}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 4.5 15 12 12 10.5 9 12z" {...SOLID} />
      <path d="M12 19.5 9 12l3 1.5 3-1.5z" {...TINT} />
    </GameIcon>
  )
}

// Navigation arrow (Google Maps' "heading-up" glyph): points up, as the map
// does while it turns with the player.
export function IconNavArrow(props) {
  return (
    <GameIcon {...props}>
      <path d="M12 3 19 20 12 16 5 20z" {...SOLID} />
    </GameIcon>
  )
}

export function IconRunning(props) {
  return (
    <GameIcon {...props}>
      <circle cx="15" cy="4.5" r="2" {...SOLID} />
      <path d="M13.5 8 11.5 13M13.5 8 9.5 9.5 8 12M13.5 8l2.5 3 3 .5M11.5 13l3 3-1 4.5M11.5 13l-2 4-4 .5" />
    </GameIcon>
  )
}

export function IconBolt(props) {
  return (
    <GameIcon {...props}>
      <path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z" {...TINT} />
    </GameIcon>
  )
}

export function IconBook(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5z"
        {...TINT}
      />
      <path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5z" />
      <path d="M4 5.5v15M20 5.5v15" />
    </GameIcon>
  )
}

export function IconSparkle(props) {
  return (
    <GameIcon {...props}>
      <path d="M12 3.5 14 10l6.5 2-6.5 2-2 6.5-2-6.5-6.5-2 6.5-2z" {...TINT} />
    </GameIcon>
  )
}

export function IconLock(props) {
  return (
    <GameIcon {...props}>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" {...TINT} />
      <path d="M8 10.5v-3a4 4 0 0 1 8 0v3M12 14.5v2" />
    </GameIcon>
  )
}

export function IconApple(props) {
  return (
    <GameIcon {...props}>
      <path
        fill="currentColor"
        stroke="none"
        transform="translate(4.6 3) scale(0.0148)"
        d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-163.9-39.5c-76.7 0-104 39.5-166.5 39.5s-105.9-57-150.5-121.9C50.1 823.6 1.4 683.2 1.4 550.3c0-203.1 132-310.8 262.1-310.8 70.2 0 128.8 41.6 169.2 41.6 38.4 0 101.3-44.1 174.1-44.1 28.1 0 129.1 2.3 180.6 136.9zm-257-266.5c17.7-22.4 32.4-55.2 32.4-88.2 0-4.8-.4-9.6-1.3-13.6-26 1.1-56.4 17.4-78.6 41.4-20.3 22.4-37.8 54.7-37.8 87.7 0 5.1.9 10.1 1.3 11.6 2 .3 5.2.6 8.6.6 22.3 0 50.4-15.3 75.4-39.5z"
      />
    </GameIcon>
  )
}

export function IconCopy(props) {
  return (
    <GameIcon {...props}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" {...TINT} />
      <path d="M15.5 8.5v-1a2.5 2.5 0 0 0-2.5-2.5H7a2.5 2.5 0 0 0-2.5 2.5V13A2.5 2.5 0 0 0 7 15.5h1.5" />
    </GameIcon>
  )
}

export function IconInstagram(props) {
  return (
    <GameIcon {...props}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" {...TINT} />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.2 6.9h.01" />
    </GameIcon>
  )
}

export function IconLogout(props) {
  return (
    <GameIcon {...props}>
      <path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3" {...TINT} />
      <path d="M15 16l4-4-4-4M19 12H9" />
    </GameIcon>
  )
}

export function IconSearch(props) {
  return (
    <GameIcon {...props}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 4.5 4.5" />
    </GameIcon>
  )
}

export function IconDownload(props) {
  return (
    <GameIcon {...props}>
      <path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
    </GameIcon>
  )
}

// Settings - an eight-tooth gear around a hub.
export function IconSettings(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M19.1 13.2 21.3 14.3 20.2 17 17.9 16.1 16.1 17.9 17 20.2 14.3 21.3 13.2 19.1 10.8 19.1 9.7 21.3 7 20.2 7.9 17.9 6.1 16.1 3.8 17 2.7 14.3 4.9 13.2 4.9 10.8 2.7 9.7 3.8 7 6.1 7.9 7.9 6.1 7 3.8 9.7 2.7 10.8 4.9 13.2 4.9 14.3 2.7 17 3.8 16.1 6.1 17.9 7.9 20.2 7 21.3 9.7 19.1 10.8z"
        {...TINT}
      />
      <circle cx="12" cy="12" r="3" />
    </GameIcon>
  )
}

export function IconMap(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M3.5 6.5l5.5-2.5 6 2.5 5.5-2.5v13.5l-5.5 2.5-6-2.5-5.5 2.5z"
        {...TINT}
      />
      <path d="M9 4v13.5M15 6.5V20" />
    </GameIcon>
  )
}

export function IconEmote(props) {
  return (
    <GameIcon {...props}>
      <circle cx="12" cy="12" r="9.5" {...TINT} />
      <circle cx="12" cy="12" r="9.5" />
      <circle cx="9" cy="10" r="1" {...SOLID} />
      <circle cx="15" cy="10" r="1" {...SOLID} />
      <path d="M8 14.5c1 1.3 2.4 2 4 2s3-.7 4-2" />
    </GameIcon>
  )
}

// "i" in a circle - the small info row (tips, explanations).
export function IconInfo(props) {
  return (
    <GameIcon {...props}>
      <circle cx="12" cy="12" r="9" {...TINT} />
      <path d="M12 11v5.5M12 7.6v.1" />
    </GameIcon>
  )
}

export function IconPlus(props) {
  return (
    <GameIcon {...props}>
      <path d="M12 5v14M5 12h14" />
    </GameIcon>
  )
}

export function IconMinus(props) {
  return (
    <GameIcon {...props}>
      <path d="M5 12h14" />
    </GameIcon>
  )
}

export function IconShield(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M12 3l7 2.5v6c0 4.4-3 7.8-7 9.5-4-1.7-7-5.1-7-9.5v-6z"
        {...TINT}
      />
      <path d="M12 3l7 2.5v6c0 4.4-3 7.8-7 9.5-4-1.7-7-5.1-7-9.5v-6z" />
      <path d="M9 11.8l2.2 2.2 3.8-4" />
    </GameIcon>
  )
}

// Club crest: a plain shield with a star (IconShield carries a check mark).
export function IconCrest(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M12 3l7 2.5v6c0 4.4-3 7.8-7 9.5-4-1.7-7-5.1-7-9.5v-6z"
        {...TINT}
      />
      <path d="M12 3l7 2.5v6c0 4.4-3 7.8-7 9.5-4-1.7-7-5.1-7-9.5v-6z" />
      <path d="M12 8.2l1.2 2.5 2.7.3-2 1.8.6 2.7-2.5-1.4-2.5 1.4.6-2.7-2-1.8 2.7-.3z" />
    </GameIcon>
  )
}

// Shared route: a map pin over a short trail.
export function IconRoute(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M12 3a4.5 4.5 0 0 1 4.5 4.5c0 3.2-4.5 7-4.5 7s-4.5-3.8-4.5-7A4.5 4.5 0 0 1 12 3z"
        {...TINT}
      />
      <path d="M12 3a4.5 4.5 0 0 1 4.5 4.5c0 3.2-4.5 7-4.5 7s-4.5-3.8-4.5-7A4.5 4.5 0 0 1 12 3z" />
      <circle cx="12" cy="7.5" r="1.6" />
      <path d="M7 19.5c3-1.6 7-1.6 10 0" />
    </GameIcon>
  )
}

export function IconGlobe(props) {
  return (
    <GameIcon {...props}>
      <circle cx="12" cy="12" r="8.5" {...TINT} />
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.5 3.4 5.3 3.4 8.5s-1 6-3.4 8.5c-2.4-2.5-3.4-5.3-3.4-8.5s1-6 3.4-8.5z" />
    </GameIcon>
  )
}

export function IconBackpack(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M7 10a5 5 0 0 1 10 0v8a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 7 18z"
        {...TINT}
      />
      <path d="M7 10a5 5 0 0 1 10 0v8a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 7 18z" />
      <path d="M10 5.2V4.5a2 2 0 0 1 4 0v.7" />
      <path d="M9.5 14.5h5v3h-5z" />
    </GameIcon>
  )
}

// Boss Fight - a skull: cranium, eye sockets, nose and teeth.
export function IconSkull(props) {
  return (
    <GameIcon {...props}>
      <path
        d="M12 3.5c-4.4 0-7.5 3-7.5 7 0 2.4 1.1 4 2.5 5v3.5h10V15.5c1.4-1 2.5-2.6 2.5-5 0-4-3.1-7-7.5-7z"
        {...TINT}
      />
      <circle cx="9" cy="11" r="1.5" {...SOLID} />
      <circle cx="15" cy="11" r="1.5" {...SOLID} />
      <path d="M10 19v2M14 19v2M12 13.5v1.5" />
    </GameIcon>
  )
}

// Training - a stopwatch: dial, crown button and a hand.
export function IconStopwatch(props) {
  return (
    <GameIcon {...props}>
      <circle cx="12" cy="13.5" r="7.5" {...TINT} />
      <path d="M12 13.5V9.5M9.5 2.5h5M12 2.5v3.5M18.5 7l1.5-1.5" />
    </GameIcon>
  )
}

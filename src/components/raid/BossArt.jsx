/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useState } from 'react'
import { resolveFileUrl } from '../../api/client'

// The boss picture: the server's one portraitUrl, or - until real art exists,
// or if it will not load - a built-in horned placeholder. One <img> (or one
// small inline SVG), no canvas; the picture is shared by the chip, the raid
// screen and (later) the fight view, so the browser decodes it once.
export default function BossArt({ boss, className = '', alt = '' }) {
  const src = boss?.portraitUrl ? resolveFileUrl(boss.portraitUrl) : null
  // Remembers WHICH url failed, so a new boss gets tried again.
  const [failedSrc, setFailedSrc] = useState(null)
  if (!src || failedSrc === src) {
    return <BossPlaceholder className={className} label={alt} />
  }
  return (
    <img
      className={className}
      src={src}
      alt={alt}
      decoding="async"
      draggable={false}
      onError={() => setFailedSrc(src)}
    />
  )
}

export function BossPlaceholder({ className = '', label = '' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 200 200"
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : 'true'}
      focusable="false"
    >
      <g stroke="#2b2a24" strokeWidth="7" strokeLinejoin="round">
        <path d="M44 74 L36 18 L84 52 Z" fill="#e8f4ff" />
        <path d="M156 74 L164 18 L116 52 Z" fill="#e8f4ff" />
        <circle cx="100" cy="112" r="68" fill="#4aa8f0" />
      </g>
      <ellipse cx="100" cy="92" rx="40" ry="18" fill="#9bd4ff" opacity=".7" />
      <g stroke="#2b2a24" strokeWidth="5" strokeLinejoin="round">
        <path d="M58 102 L90 112 L90 98 L62 90 Z" fill="#fff" />
        <path d="M142 102 L110 112 L110 98 L138 90 Z" fill="#fff" />
      </g>
      <circle cx="76" cy="103" r="6" fill="#e8301f" />
      <circle cx="124" cy="103" r="6" fill="#e8301f" />
      <path
        d="M62 134 Q100 152 138 134 L130 146 L120 138 L110 150 L100 140 L90 150 L80 138 L70 146 Z"
        fill="#fff"
        stroke="#2b2a24"
        strokeWidth="5"
        strokeLinejoin="round"
      />
    </svg>
  )
}

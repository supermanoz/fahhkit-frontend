// Layout contracts of raid.css that a unit test can hold (jsdom has no layout):
// the in-run view sits under the HUD, the boss art is capped, and the raid
// screen stacks art / name / tagline instead of layering them.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./raid.css', import.meta.url), 'utf8')
const rule = (selector) => {
  const re = new RegExp(
    `(^|\\n)${selector.replace(/[.[\]]/g, '\\$&')}\\s*\\{([^}]*)\\}`
  )
  const m = css.match(re)
  if (!m) throw new Error(`no rule for ${selector}`)
  return m[2]
}

describe('in-run boss view', () => {
  it('starts under the HUD row, from the HUD token (safe area included)', () => {
    const top = rule('.raid-fight').match(/top:\s*([^;]+);/)[1]
    expect(top).toContain('--hud-bottom')
    expect(top).not.toMatch(/^\s*\d+px\s*$/)
  })
  it('"HP / total" is never wrapped or squeezed', () => {
    const r = rule('.rf-hp-num')
    expect(r).toContain('white-space: nowrap')
    expect(r).toContain('flex: 0 0 auto')
  })
  it('the boss art is about 270px wide, at most 38% of the screen height', () => {
    const w = rule('.rf-stage').match(/width:\s*([^;]+);/)[1]
    expect(w).toContain('270px')
    expect(w).toContain('38 *')
  })
  it('the art is contained and centered; opaque art gets rounded corners', () => {
    expect(rule('.rf-boss-img')).toContain('object-fit: contain')
    expect(rule('.rf-boss')).toContain('justify-content: center')
    expect(rule('img.rf-boss-img')).toContain('border-radius')
  })
  it('adds no heavy effect (no filter / blend / backdrop)', () => {
    const fight = css.slice(
      css.indexOf('.raid-fight {'),
      css.indexOf('/* ---- defeat popup')
    )
    expect(fight).not.toMatch(/filter:|mix-blend-mode|backdrop-filter/)
  })
})

describe('raid screen header', () => {
  it('stacks art, name and tagline: the art is not absolutely positioned', () => {
    const art = rule('.raid-hero-art')
    expect(art).not.toContain('position: absolute')
    expect(art).toContain('object-fit: contain')
    expect(art).toMatch(/max-height:\s*clamp\(/)
    expect(rule('.raid-hero')).not.toMatch(/\n\s*height:/)
  })
  it('opaque art is rounded', () => {
    expect(rule('img.raid-hero-art')).toContain('border-radius')
  })
})

describe('join terms box', () => {
  it('uses the raid card look, not the dark glass', () => {
    const r = rule('.raid-screen .terms-agreement')
    expect(r).toContain('#faf6ea')
    expect(r).toContain('var(--ink)')
  })
})

describe('cleaner restyle (small text plain, outline only on big titles)', () => {
  const optOut = css.slice(
    css.indexOf('/* ---- small text is plain'),
    css.indexOf('/* "Already fought"')
  )
  it.each([
    '.raid-hp-label',
    '.raid-time-pill',
    '.raid-hp-pct',
    '.raid-hp-sub',
    '.raid-tagline',
    '.raid-top-title',
    '.raid-fighter',
    '.raid-top-empty',
    '.raid-you',
    '.raid-note',
    '.raid-hint',
    '.raid-chip-title',
    '.raid-chip-sub',
  ])('%s has no stroke or shadow', (sel) => {
    expect(optOut).toContain(sel)
    expect(optOut).toContain('-webkit-text-stroke-width: 0')
    expect(optOut).toContain('text-shadow: none')
  })
  it('the boss name keeps its outline (a big title)', () => {
    expect(rule('.raid-name')).toContain('-webkit-text-stroke')
  })
  it('uses ink #2a2438 and secondary #6b6480', () => {
    expect(css).toContain('--raid-ink: #2a2438')
    expect(css).toContain('--raid-ink-2: #6b6480')
    expect(rule('.raid-hp-label,\n.raid-top-title')).toContain('--raid-ink-2')
  })
  it('section labels are small spaced caps', () => {
    const r = rule('.raid-hp-label,\n.raid-top-title')
    expect(r).toContain('text-transform: uppercase')
    expect(r).toMatch(/letter-spacing:\s*0\.1\d?em/)
  })
  it('gold tagline pill with ink text, white time pill', () => {
    expect(rule('.raid-tagline')).toContain('#ffd75e')
    expect(rule('.raid-tagline')).toContain('border-radius: 999px')
    expect(rule('.raid-time-pill')).toContain('background: #fff')
  })
  it('rank medals are gold / silver / bronze', () => {
    expect(rule('.raid-rank-1')).toContain('#ffd75e')
    expect(rule('.raid-rank-2')).toContain('#d9dde6')
    expect(rule('.raid-rank-3')).toContain('#e9a566')
  })
  it('the You row is tinted #ffe9d2', () => {
    expect(rule('.raid-you')).toContain('#ffe9d2')
    expect(rule('.raid-fighter.is-me')).toContain('#ffe9d2')
  })
  it('the chip portrait is contained with padding inside its circle', () => {
    const r = rule('.raid-chip-art')
    expect(r).toContain('object-fit: contain')
    expect(r).toContain('padding: 4px')
  })
  it('keeps prefers-reduced-motion', () => {
    expect(css).toContain('prefers-reduced-motion')
  })
})

describe('coming-soon chip design', () => {
  it('the lock is centered in the circle, about 40% wide, with no edge offsets', () => {
    const r = rule('.raid-soon-lock')
    expect(r).toContain('left: 50%')
    expect(r).toContain('top: 50%')
    expect(r).toContain('width: 40%')
    expect(r).toContain('translate(-50%, -50%)')
    expect(r).not.toMatch(/\b(right|bottom):/)
  })
  it('the lock is white with an ink outline layer', () => {
    expect(rule('.raid-soon-lock-white')).toContain('#fff')
    expect(rule('.raid-soon-lock-ink')).toContain('--raid-ink')
  })
  it('the empty bar is invisible but still takes its space', () => {
    const r = rule('.raid-chip.is-soon .raid-soon-spacer')
    expect(r).toContain('visibility: hidden')
    expect(r).not.toContain('display: none')
  })
})

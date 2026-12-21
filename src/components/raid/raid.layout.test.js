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

describe('text legibility', () => {
  const groups = (selectorList) =>
    css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('}')
      .map((b) => b.split('{'))
      .filter(
        ([sel, body]) =>
          body && sel.split(',').some((s) => s.trim() === selectorList)
      )
      .map(([, body]) => body)
      .join('\n')

  it('cream panels opt out of the global stroke and shadow, children included', () => {
    for (const sel of ['.rf-card', '.raid-result', '.raid-defeat-stat']) {
      const body = groups(sel)
      expect(body, sel).toContain('--game-text-stroke-width: 0px')
      expect(body, sel).toContain('--game-text-shadow: none')
    }
  })
  it('panel labels: Nunito 700, muted, no stroke', () => {
    for (const sel of ['.rf-stat-label', '.raid-defeat-label']) {
      const r = rule(sel)
      expect(r).toMatch(/font-family:\s*var\(--font-body/)
      expect(r).toContain('font-weight: 700')
      expect(r).toContain('color: #6b5f73')
      expect(r).not.toMatch(/stroke|text-shadow/)
    }
  })
  it('labels beat the game-wide display-font rule (more specific than 0,3,0)', () => {
    const sel = '.game-page .raid-fight .rf-stat .rf-stat-label'
    expect(css).toContain(sel)
    // 4 class selectors > `.game-page *:not(code):not(pre)` (3)
    expect(sel.match(/\./g).length).toBeGreaterThan(3)
    expect(css).toMatch(
      /\.rf-stat-label,[\s\S]*?\{\s*font-family:\s*var\(--font-body/
    )
  })
  it('panel values: Lilita, tabular digits, ink; damage red', () => {
    const v = rule('.rf-stat-value')
    expect(v).toContain('font-size: 22px')
    expect(v).toContain('color: #2b2233')
    expect(v).toContain('tabular-nums')
    expect(rule('.rf-stat-main .rf-stat-value')).toContain('color: #c8281e')
    expect(rule('.raid-result-rank')).toContain('color: #2b2233')
  })
  it('text over the map: white, no stroke, soft shadow only', () => {
    const head = rule('.rf-hp-head')
    expect(head).toContain('--game-text-stroke-width: 0px')
    expect(head).toContain('text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55)')
    expect(rule('.rf-hp-name')).toContain('font-size: 22px')
    const num = rule('.rf-hp-num')
    expect(num).toContain('font-size: 14px')
    expect(num).toContain('font-weight: 800')
  })
  it('only the floating damage number keeps a thin outline', () => {
    const d = rule('.rf-dmg')
    expect(d).toContain('-webkit-text-stroke: 2px')
    expect(d).toContain('paint-order: stroke fill')
  })
})

describe('raid screen scrolling', () => {
  it('one scroll container: touch scrolling, contained, dynamic height', () => {
    const r = rule('.raid-scroll')
    expect(r).toContain('overflow-y: auto')
    expect(r).toContain('-webkit-overflow-scrolling: touch')
    expect(r).toContain('overscroll-behavior: contain')
    expect(r).toContain('100dvh')
  })
  it('the body does not scroll on its own and keeps 24px + safe area below', () => {
    const r = rule('.raid-body')
    expect(r).not.toContain('overflow-y')
    expect(r).toMatch(/safe-bottom[^;]*\+ 24px/)
  })
  it('the fighters card grows (no row cap) and clips its corners', () => {
    expect(rule('.raid-top')).toContain('overflow: hidden')
    expect(rule('.raid-top-list')).not.toMatch(/max-height|overflow/)
    expect(rule('.raid-you')).toContain('border-radius')
  })
  it('the action card is pinned to the bottom above the safe area', () => {
    const r = rule('.raid-dock')
    expect(r).toContain('position: sticky')
    expect(r).toMatch(/bottom:[^;]*safe-bottom/)
  })
  it('Fight is orange and 52px; cards are 16px radius; hero ~34dvh', () => {
    expect(rule('.gbtn.raid-btn-main')).toContain('52px')
    expect(rule('.gbtn.raid-btn-fight')).toContain('--pvp-orange-500')
    expect(rule('.raid-card')).toContain('border-radius: 16px')
    expect(rule('.raid-hero')).toContain('min-height: 34dvh')
    expect(rule('.raid-name')).toContain('font-size: 30px')
  })
  it('small text in the cards has no outline', () => {
    expect(css).toMatch(/\.raid-lore-text,/)
    expect(css).toMatch(/\.raid-status,/)
  })
})

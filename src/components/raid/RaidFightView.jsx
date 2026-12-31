/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import BossPortrait from './BossPortrait'
import { perf } from '../../dev/perfLog'
import { getRaidSnapshot, subscribeRaid } from '../../state/raidStore'
import { getRaidHeroMults } from '../../utils/raidHero'
import { listPending, withPending } from '../../utils/raidPending'
import {
  DAMAGE_POOL_SIZE,
  DamagePool,
  HP_TICKS,
  createFightEngine,
  createHpTicker,
} from '../../utils/raidFightEngine'
import { formatDamage, isAttackedToday } from '../../utils/raidState'
import { getRaidDamageSlot } from '../../utils/raidDamageSlot'
import { visibleInterval } from '../../utils/visibleInterval'
import { createNumberRoller } from '../../utils/numberRoller'
import './raid.css'

// The in-run boss view: the boss chip under the level bar (round portrait, name,
// a slim HP bar with 3 faint ticks - no HP numbers) and the damage figure that
// lives in the run panel. Built to cost the run screen NOTHING:
//  - it is memoized and its props never change during a fight (an id, one
//    stable function), so GamePage re-rendering never re-renders it;
//  - it does not read the tracker's state. Once a second it LOOKS at the run
//    through `readSample` (plain refs), feeds the engine, and the engine's
//    answer is written straight into DOM nodes (the HP fill, the run panel's
//    damage figure) - React is told only when the PHASE changes (full / hurt /
//    critical), a handful of times a fight;
//  - no canvas, no second map. A hit shakes + flashes the portrait and floats
//    a "+20.0" from the Damage stat, all started with element.animate();
//  - prefers-reduced-motion: no shake or flash - a hit only fades its number.
const HIT_MS = 1200
const REDUCED_HIT_MS = 1400
const SHAKE_MS = 300
const BIG_SHAKE_MS = 420
const TICK_MS = 900
const TICK_NODES = 2

// Without a boss HP total there is no bar to draw (never an empty one).
const hasHp = (raid, eventId) =>
  raid?.eventId === eventId &&
  Number(raid.targetScore) > 0 &&
  raid.currentScore != null &&
  Number.isFinite(Number(raid.currentScore))

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Starts a Web Animation, replacing the one this slot is still playing.
function play(slot, key, el, keyframes, options) {
  if (!el || typeof el.animate !== 'function') return
  slot[key]?.cancel()
  slot[key] = el.animate(keyframes, options)
}

// Where the "+20.0" starts: over the run panel's Damage figure.
function placeOverDamage(node, root) {
  const target = getRaidDamageSlot()
  if (!target || !root) return
  const t = target.getBoundingClientRect()
  const r = root.getBoundingClientRect()
  node.style.left = `${t.left - r.left + t.width / 2}px`
  node.style.top = `${t.top - r.top}px`
}

// Earlier runs still pending count as dealt, as on the chip.
const pendingShown = (raid) =>
  withPending(raid, listPending(getRaidSnapshot().userId))

function RaidFightView({ eventId, readSample }) {
  perf.render('RaidFightView')
  const [engine] = useState(() => {
    const raid = getRaidSnapshot().raid
    const mine = raid && raid.eventId === eventId ? raid : null
    return createFightEngine({
      ...getRaidHeroMults(),
      targetScore: mine?.targetScore,
      serverScore: pendingShown(mine)?.currentScore,
      myRunCounted: isAttackedToday(mine),
    })
  })
  const [boss] = useState(() => {
    const raid = getRaidSnapshot().raid
    return raid && raid.eventId === eventId ? raid.boss : null
  })
  // The only React state this view reacts to.
  const phase = useSyncExternalStore(engine.subscribePhase, engine.getPhase)

  // Latched: a later read that lacks the raid keeps the last known bar.
  const knownRef = useRef(false)
  const known = useSyncExternalStore(
    subscribeRaid,
    () => (knownRef.current ||= hasHp(getRaidSnapshot().raid, eventId))
  )
  const rootRef = useRef(null)
  const labelRef = useRef(null)
  const tickRefs = useRef([])
  const fillRef = useRef(null)
  const faceRef = useRef(null)
  const flashRef = useRef(null)
  const dmgRefs = useRef([])
  const poolRef = useRef(null)
  if (!poolRef.current) poolRef.current = new DamagePool(DAMAGE_POOL_SIZE)
  const animRef = useRef({})

  // The server's HP (a push about every 5 min) and "my run is counted".
  useEffect(() => {
    let baseDamage = null
    const apply = () => {
      const raid = getRaidSnapshot().raid
      if (!hasHp(raid, eventId)) return
      // Damage from earlier days is not this run: only today's attack, or
      // damage that grew since the fight opened, means my hit is in.
      baseDamage ??= Number(raid.myDamage) || 0
      // Counted first: the other way round, the bar would flash the server
      // number plus my own estimate (a double count) and, never going back up,
      // keep it.
      engine.setMyRunCounted(
        isAttackedToday(raid) || Number(raid.myDamage) > baseDamage
      )
      engine.setServer(pendingShown(raid))
    }
    apply()
    return subscribeRaid(apply)
  }, [engine, eventId])

  // The engine's answer -> the DOM, only where it actually changed.
  useEffect(() => {
    const reduced = prefersReducedMotion()
    // The Damage figure of the run panel counts to each new value (~400 ms).
    const roller = createNumberRoller({
      instant: reduced,
      write: (text) => {
        const el = getRaidDamageSlot()
        if (el) el.textContent = text
        // The same figure as the run panel, beside the bar.
        if (labelRef.current) labelRef.current.textContent = text
      },
    })
    // The bar never moves backwards during a run.
    let shown = 1
    const hit = (event) => {
      const slot = animRef.current
      const i = poolRef.current.next()
      const node = dmgRefs.current[i]
      if (node) {
        node.textContent = `+${formatDamage(event.amount)}`
        node.dataset.kind = event.kind
        placeOverDamage(node, rootRef.current)
        play(
          slot,
          `n${i}`,
          node,
          reduced
            ? [
                { opacity: 0 },
                { opacity: 1, offset: 0.2 },
                { opacity: 1, offset: 0.8 },
                { opacity: 0 },
              ]
            : [
                { opacity: 0, transform: 'translate3d(-50%,8px,0) scale(0.8)' },
                {
                  opacity: 1,
                  transform: 'translate3d(-50%,-6px,0) scale(1.1)',
                  offset: 0.15,
                },
                {
                  opacity: 1,
                  transform: 'translate3d(-50%,-26px,0) scale(1)',
                  offset: 0.7,
                },
                { opacity: 0, transform: 'translate3d(-50%,-44px,0) scale(1)' },
              ],
          { duration: reduced ? REDUCED_HIT_MS : HIT_MS, easing: 'ease-out' }
        )
      }
    }
    const ticker = createHpTicker()
    let tickNo = 0
    // "-3" falls from the boss, and the portrait takes the blow.
    const tick = ({ amount, big }) => {
      const slot = animRef.current
      const i = tickNo++ % TICK_NODES
      const node = tickRefs.current[i]
      if (node) {
        node.textContent = `-${amount.toLocaleString()}`
        node.dataset.big = big
        play(
          slot,
          `t${i}`,
          node,
          reduced
            ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }]
            : [
                { opacity: 0, transform: 'translate3d(0,-4px,0) scale(0.8)' },
                {
                  opacity: 1,
                  transform: 'translate3d(2px,4px,0) scale(1.1)',
                  offset: 0.2,
                },
                { opacity: 0, transform: 'translate3d(8px,22px,0) scale(0.9)' },
              ],
          { duration: TICK_MS, easing: 'ease-out' }
        )
      }
      if (reduced) return
      const x = big ? 7 : 3
      const duration = big ? BIG_SHAKE_MS : SHAKE_MS
      play(
        slot,
        'shake',
        faceRef.current,
        [
          { transform: 'translate3d(0,0,0)' },
          { transform: `translate3d(${-x}px,0,0)`, offset: 0.15 },
          { transform: `translate3d(${x}px,0,0)`, offset: 0.35 },
          { transform: `translate3d(${-x * 0.75}px,0,0)`, offset: 0.55 },
          { transform: `translate3d(${x / 2}px,0,0)`, offset: 0.78 },
          { transform: 'translate3d(0,0,0)' },
        ],
        { duration, easing: 'ease-out' }
      )
      play(
        slot,
        'flash',
        flashRef.current,
        [
          { opacity: 0 },
          { opacity: big ? 1 : 0.6, offset: 0.2 },
          { opacity: 0 },
        ],
        { duration }
      )
    }
    const unsubscribe = engine.subscribe((v, events) => {
      shown = Math.min(shown, v.remaining)
      const drop = v.target > 0 && ticker(shown * v.target, Date.now())
      if (drop) tick(drop)
      if (fillRef.current) {
        fillRef.current.style.transform = `scaleX(${shown.toFixed(4)})`
      }
      roller.to(v.damage)
      for (const e of events) hit(e)
    })
    return () => {
      unsubscribe()
      roller.stop()
      Object.values(animRef.current).forEach((a) => a?.cancel())
      animRef.current = {}
    }
  }, [engine])

  // 1 Hz, off while the app is in the background.
  useEffect(() => {
    const tick = () => engine.sample(readSample(), Date.now())
    tick()
    return visibleInterval(tick, 1000, 'raid-fight')
  }, [engine, readSample])

  return (
    <section
      className="raid-fight"
      data-testid="raid-fight"
      data-phase={phase}
      ref={rootRef}
      aria-label={`Boss fight: ${boss?.name || 'the boss'}`}
    >
      <div className="raid-chip rf-chip">
        <span className="raid-chip-face rf-face" ref={faceRef}>
          <BossPortrait boss={boss} className="rf-portrait" />
          {phase === 'critical' && (
            <i className="rf-cracks" data-testid="rf-cracks" />
          )}
          <i className="rf-flash" ref={flashRef} />
        </span>
        <span className="raid-chip-body rf-body">
          <span className="rf-name">{boss?.name || 'Boss'}</span>
          <span className="rf-bar" role="presentation" hidden={!known}>
            <span className="rf-hp-fill" ref={fillRef} />
            {HP_TICKS.map((t) => (
              <i
                key={t}
                className="rf-hp-tick"
                data-testid="rf-tick"
                style={{ left: `${t * 100}%` }}
              />
            ))}
          </span>
          <span className="rf-estimate" hidden={!known}>
            Estimated damage <b ref={labelRef}>0.0</b>
          </span>
        </span>
        {Array.from({ length: TICK_NODES }, (_, i) => (
          <b
            key={i}
            className="rf-tick"
            data-testid="rf-hp-loss"
            aria-hidden="true"
            ref={(el) => {
              tickRefs.current[i] = el
            }}
          />
        ))}
      </div>
      {Array.from({ length: DAMAGE_POOL_SIZE }, (_, i) => (
        <b
          key={i}
          className="rf-dmg"
          data-testid="rf-dmg"
          ref={(el) => {
            dmgRefs.current[i] = el
          }}
        />
      ))}
    </section>
  )
}

export default memo(RaidFightView)

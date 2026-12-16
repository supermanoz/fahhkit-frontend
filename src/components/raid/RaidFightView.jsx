/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import BossArt from './BossArt'
import { perf } from '../../dev/perfLog'
import { getRaidSnapshot, subscribeRaid } from '../../state/raidStore'
import {
  DAMAGE_POOL_SIZE,
  DamagePool,
  HP_TICKS,
  createFightEngine,
} from '../../utils/raidFightEngine'
import { formatDamage } from '../../utils/raidState'
import { formatDuration, formatPace } from '../../utils/run'
import { getHero, hasHero } from '../../utils/heroManifest'
import { visibleInterval } from '../../utils/visibleInterval'
import './raid.css'

// The in-run boss view: boss in front, HP bar with 25/50/75% marks, damage
// numbers, a small stats card and the hero's slash. Built to cost the run
// screen NOTHING:
//  - it is memoized and its props never change during a fight (an id, a hero
//    name, one stable function), so GamePage re-rendering never re-renders it;
//  - it does not read the tracker's state. Once a second it LOOKS at the run
//    through `readSample` (plain refs), feeds the engine, and the engine's
//    answer is written straight into a few DOM nodes - React is told only when
//    the PHASE changes (full / hurt / critical), a handful of times a fight;
//  - one <img> for the boss, no canvas, no second map; the map stays mounted
//    underneath. Hit flash, recoil, damage numbers and the slash are compositor
//    animations (transform / opacity) started with element.animate();
//  - prefers-reduced-motion: no recoil, flash, slash or travel - a hit only
//    fades its number in and out.
const HIT_MS = 1100
const REDUCED_HIT_MS = 1400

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

function RaidFightView({ eventId, heroName = null, readSample }) {
  perf.render('RaidFightView')
  const [engine] = useState(() => {
    const raid = getRaidSnapshot().raid
    const mine = raid && raid.eventId === eventId ? raid : null
    return createFightEngine({
      targetScore: mine?.targetScore,
      serverScore: mine?.currentScore,
      myRunCounted: Number(mine?.myDamage) > 0,
    })
  })
  const [boss] = useState(() => {
    const raid = getRaidSnapshot().raid
    return raid && raid.eventId === eventId ? raid.boss : null
  })
  // The only React state this view reacts to.
  const phase = useSyncExternalStore(engine.subscribePhase, engine.getPhase)
  const strip = useMemo(
    () => (heroName && hasHero(heroName) ? getHero(heroName).map?.run : null),
    [heroName]
  )

  const fillRef = useRef(null)
  const bossRef = useRef(null)
  const flashRef = useRef(null)
  const heroRef = useRef(null)
  const dmgRefs = useRef([])
  const outRefs = useRef({})
  const poolRef = useRef(null)
  if (!poolRef.current) poolRef.current = new DamagePool(DAMAGE_POOL_SIZE)
  const animRef = useRef({})

  // The server's HP (a push about every 5 min) and "my run is counted".
  useEffect(() => {
    const apply = () => {
      const raid = getRaidSnapshot().raid
      if (!raid || raid.eventId !== eventId) return
      engine.setServer(raid)
      engine.setMyRunCounted(Number(raid.myDamage) > 0)
    }
    apply()
    return subscribeRaid(apply)
  }, [engine, eventId])

  // The engine's answer -> the DOM, only where the text actually changed.
  useEffect(() => {
    const reduced = prefersReducedMotion()
    const last = {}
    const put = (key, text) => {
      if (last[key] === text) return
      last[key] = text
      const el = outRefs.current[key]
      if (el) el.textContent = text
    }
    const hit = (event) => {
      const slot = animRef.current
      const i = poolRef.current.next()
      const node = dmgRefs.current[i]
      if (node) {
        node.textContent = `+${formatDamage(event.amount)}`
        node.dataset.kind = event.kind
        if (reduced) {
          play(
            slot,
            `n${i}`,
            node,
            [
              { opacity: 0 },
              { opacity: 1, offset: 0.2 },
              { opacity: 1, offset: 0.8 },
              { opacity: 0 },
            ],
            {
              duration: REDUCED_HIT_MS,
            }
          )
        } else {
          play(
            slot,
            `n${i}`,
            node,
            [
              { opacity: 0, transform: 'translate3d(0,10px,0) scale(0.7)' },
              {
                opacity: 1,
                transform: 'translate3d(0,-6px,0) scale(1.15)',
                offset: 0.18,
              },
              {
                opacity: 1,
                transform: 'translate3d(0,-30px,0) scale(1)',
                offset: 0.7,
              },
              { opacity: 0, transform: 'translate3d(0,-52px,0) scale(1)' },
            ],
            { duration: HIT_MS, easing: 'ease-out' }
          )
        }
      }
      if (reduced) return
      play(
        slot,
        'boss',
        bossRef.current,
        [
          { transform: 'translate3d(0,0,0) scale(1)' },
          { transform: 'translate3d(0,7px,0) scale(0.965)', offset: 0.25 },
          { transform: 'translate3d(0,0,0) scale(1)' },
        ],
        { duration: 340, easing: 'ease-out' }
      )
      play(
        slot,
        'flash',
        flashRef.current,
        [{ opacity: 0 }, { opacity: 0.55, offset: 0.2 }, { opacity: 0 }],
        { duration: 260 }
      )
      if (strip) {
        const w = strip.frameWidth
        play(
          slot,
          'hero',
          heroRef.current,
          [
            {
              opacity: 0,
              transform: 'translate3d(0,28px,0)',
              backgroundPosition: '0 0',
              offset: 0,
            },
            {
              opacity: 1,
              transform: 'translate3d(0,0,0)',
              backgroundPosition: '0 0',
              offset: 0.12,
            },
            {
              opacity: 1,
              transform: 'translate3d(0,-26px,0)',
              backgroundPosition: `${-w * strip.frames}px 0`,
              offset: 0.8,
            },
            {
              opacity: 0,
              transform: 'translate3d(0,-26px,0)',
              backgroundPosition: `${-w * strip.frames}px 0`,
            },
          ],
          { duration: 620, easing: `steps(${strip.frames}, end)` }
        )
      }
    }
    const unsubscribe = engine.subscribe((v, events) => {
      if (fillRef.current) {
        fillRef.current.style.transform = `scaleX(${v.remaining.toFixed(4)})`
      }
      put('damage', v.damageText)
      put(
        'hp',
        `${v.hpLeft.toLocaleString()} / ${v.target.toLocaleString()} HP`
      )
      put('lost', v.lostText)
      put('distance', `${(v.distance / 1000).toFixed(2)} km`)
      put('time', formatDuration(v.movingSeconds))
      put('pace', formatPace(v.avgPace))
      for (const e of events) hit(e)
    })
    return () => {
      unsubscribe()
      Object.values(animRef.current).forEach((a) => a?.cancel())
      animRef.current = {}
    }
  }, [engine, strip])

  // 1 Hz, off while the app is in the background.
  useEffect(() => {
    const tick = () => engine.sample(readSample(), Date.now())
    tick()
    return visibleInterval(tick, 1000, 'raid-fight')
  }, [engine, readSample])

  const out = (key) => (el) => {
    outRefs.current[key] = el
  }
  return (
    <section
      className="raid-fight"
      data-testid="raid-fight"
      data-phase={phase}
      aria-label={`Boss fight: ${boss?.name || 'the boss'}`}
    >
      <div className="rf-hp">
        <div className="rf-hp-head">
          <span className="rf-hp-name">{boss?.name || 'Boss'}</span>
          <span className="rf-hp-num" ref={out('hp')} />
        </div>
        <div className="rf-hp-bar" role="presentation">
          <span className="rf-hp-fill" ref={fillRef} />
          {HP_TICKS.map((t) => (
            <i
              key={t}
              className="rf-hp-tick"
              data-testid="rf-tick"
              style={{ left: `${t * 100}%` }}
            />
          ))}
        </div>
        <p className="rf-lost" ref={out('lost')} aria-live="off" />
      </div>

      <div className="rf-stage">
        <div className="rf-boss" ref={bossRef}>
          <BossArt boss={boss} className="rf-boss-img" alt="" />
          {phase === 'critical' && (
            <>
              <i className="rf-tint" data-testid="rf-tint" />
              <i className="rf-cracks" data-testid="rf-cracks" />
            </>
          )}
          <i className="rf-flash" ref={flashRef} />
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
        {strip && (
          <i
            className="rf-hero"
            data-testid="rf-hero"
            ref={heroRef}
            style={{
              width: strip.frameWidth,
              height: strip.frameHeight,
              backgroundImage: `url(${strip.src})`,
              backgroundSize: `${strip.frames * 100}% 100%`,
            }}
          />
        )}
      </div>

      <div className="rf-card">
        <div className="rf-stat rf-stat-main">
          <span className="rf-stat-label">Your damage</span>
          <span className="rf-stat-value" ref={out('damage')} />
        </div>
        <div className="rf-stat">
          <span className="rf-stat-label">Distance</span>
          <span className="rf-stat-value" ref={out('distance')} />
        </div>
        <div className="rf-stat">
          <span className="rf-stat-label">Time</span>
          <span className="rf-stat-value" ref={out('time')} />
        </div>
        <div className="rf-stat">
          <span className="rf-stat-label">Pace</span>
          <span className="rf-stat-value" ref={out('pace')} />
        </div>
      </div>
    </section>
  )
}

export default memo(RaidFightView)

/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, useAnimationControls, useReducedMotion } from 'framer-motion'
import GameButton from './ui/GameButton'
import Price from './Price'
import { tierTile } from './ShieldArt'
import ShieldIcon from './ShieldIcon'
import { Skeleton } from '../game/ui/Misc'
import { GameModal, GameActions } from '../game/ui/GameModal'
import { useNumberRollup } from '../game/ui/useNumberRollup'
import { IconShield } from './GameIcons'
import { afterCoinChange } from '../state/coins'
import { buzzLight } from '../utils/haptics'
import { formatCoins } from '../utils/format'
import { formatAreaCompact } from '../utils/formatArea'
import { buyShield, getShieldInventory, getShieldTiers } from '../api/shield'
import {
  buyErrorMessage,
  buyShieldsSequentially,
  shieldDisplayName,
  shieldDurationLabel,
  shieldPrice,
} from '../utils/shield'
import './ShieldHub.css'

// Last inventory read, so "My Shields" still shows counts when offline.
let cachedOwned = null // { [storeItemId]: quantity }

// The coin balance as text that counts up/down when the server value changes.
export function CoinRollup({ value }) {
  return <>{formatCoins(useNumberRollup(value))}</>
}

function Chip({ children }) {
  return <span className="sh-chip">{children}</span>
}

// "Up to 500 m²" (shown as "≤ 500 m²" on narrow phones, see CSS) + "24h".
function Chips({ item }) {
  return (
    <div className="sh-chips">
      <Chip>
        <span className="sh-up-full">Up to </span>
        <span className="sh-up-short">≤ </span>
        {formatAreaCompact(item.shieldMaxAreaSqMeters)}
      </Chip>
      <Chip>{shieldDurationLabel(item)}</Chip>
    </div>
  )
}

function StoreCard({
  item,
  index,
  pulse,
  balance,
  offline,
  busy,
  onBuy,
  onShort, // (missing) => toast + open the Get more screen
  onInfo, // (item, index) => open the shield info popup
}) {
  const reduced = useReducedMotion()
  const controls = useAnimationControls()
  const [shake, setShake] = useState(0)
  // Staggered entrance (skipped under reduced motion).
  useEffect(() => {
    if (!reduced)
      controls.start({
        opacity: 1,
        y: 0,
        transition: { delay: index * 0.06, duration: 0.28 },
      })
  }, [controls, reduced, index])
  // A purchase pulses the card (each new purchase replays it).
  useEffect(() => {
    if (pulse && !reduced)
      controls.start({ scale: [1, 1.04, 1], transition: { duration: 0.4 } })
  }, [pulse, reduced, controls])
  const price = shieldPrice(item)
  const known = balance != null
  const n = 1
  const total = price * n
  const missing = known ? Math.max(0, total - balance) : 0
  const poor = missing > 0
  return (
    <motion.li
      className={`sh-card sh-box sh-tier-${index}`}
      data-testid="shield-tier"
      initial={reduced ? false : { opacity: 0, y: 18 }}
      animate={controls}
      transition={{ delay: reduced ? 0 : index * 0.06, duration: 0.28 }}
      whileTap={reduced ? undefined : { scale: 0.985 }}
    >
      <button
        type="button"
        className="sh-top sh-info-btn"
        data-testid="shield-info"
        aria-label={`About ${shieldDisplayName(item)}`}
        aria-haspopup="dialog"
        onClick={() => onInfo?.(item, index)}
      >
        <span className="sh-frame">
          <span className="sh-window" style={{ background: tierTile(index) }}>
            <ShieldIcon item={item} tier={index} size={44 + index * 4} fill />
          </span>
          <span className="sh-info-i" aria-hidden="true">
            i
          </span>
        </span>
        <div className="sh-main">
          <strong className="sh-name">{shieldDisplayName(item)}</strong>
        </div>
      </button>
      <div className="sh-buy">
        <GameButton
          // Same label + layout either way. Short on coins: still tappable,
          // but muted with a dark-red price; a tap shakes it and sends the
          // player to Get more instead of buying.
          variant={poor ? 'neutral' : 'gold'}
          sound={!poor}
          fullWidth
          loading={busy}
          disabled={offline || busy}
          aria-label={`Buy ${n} for ${formatCoins(total)} Fahhcoin${poor ? ` (need ${formatCoins(missing)} more)` : ''}`}
          className={`sh-buy-btn${poor ? ' is-poor' : ''}${shake ? ` sh-shake-${shake % 2}` : ''}`}
          data-testid="shield-buy"
          data-poor={poor ? 'true' : 'false'}
          onClick={() => {
            if (!poor) return onBuy(item, n)
            setShake((k) => k + 1)
            onShort?.(missing)
          }}
        >
          <span className="sh-buy-label">
            <span className="sh-verb">Buy ·</span>
            <Price amount={total} />
          </span>
        </GameButton>
      </div>
    </motion.li>
  )
}

// Popup describing a shield: what it does, what it covers, how long it lasts.
function ShieldInfoModal({ info, onClose }) {
  const item = info?.item
  const index = info?.index ?? 0
  // Keep the last item while the exit animation plays.
  const last = useRef(null)
  if (item) last.current = { item, index }
  const shown = last.current
  return (
    <GameModal
      open={Boolean(item)}
      onClose={onClose}
      tone="info"
      title={shown ? shieldDisplayName(shown.item) : ''}
      className="sh-info-modal"
    >
      {shown && (
        <div className="sh-info" data-testid="shield-info-modal">
          <div
            className="sh-info-tile"
            style={{ background: tierTile(shown.index) }}
          >
            <ShieldIcon item={shown.item} tier={shown.index} size={72} />
          </div>
          <p className="sh-info-lead">
            Protects one of your territories from capture.
          </p>
          <div className="sh-info-stats">
            <div className="sh-info-stat">
              <span className="sh-info-label">Covers</span>
              <strong>
                {formatAreaCompact(shown.item.shieldMaxAreaSqMeters)}
              </strong>
            </div>
            <div className="sh-info-stat">
              <span className="sh-info-label">Lasts</span>
              <strong>{shieldDurationLabel(shown.item)}</strong>
            </div>
          </div>
          <GameActions>
            <GameButton variant="gold" sound fullWidth onClick={onClose}>
              Got it
            </GameButton>
          </GameActions>
        </div>
      )}
    </GameModal>
  )
}

// Same shape as a store card: tile + name/chips on top, stepper + buy below.
function Skeletons() {
  return (
    <ul className="sh-list" aria-hidden="true" data-testid="shield-skeleton">
      {[0, 1, 2].map((i) => (
        <li className="sh-card sh-skel" key={i}>
          <div className="sh-top">
            <Skeleton width={56} height={56} className="sh-skel-bar" />
            <div className="sh-main">
              <Skeleton width="55%" height={20} className="sh-skel-bar" />
              <Skeleton width="75%" height={18} className="sh-skel-bar" />
            </div>
          </div>
          <div className="sh-buy">
            <Skeleton width={96} height={40} className="sh-skel-bar" />
            <Skeleton height={40} className="sh-skel-bar" />
          </div>
        </li>
      ))}
    </ul>
  )
}

function MyRow({ item, index, qty, onUse, onInfo, blockedReason }) {
  return (
    <li
      className={`sh-card sh-row sh-tier-${index}`}
      data-testid="inventory-row"
    >
      <button
        type="button"
        className="sh-info-btn sh-info-row"
        data-testid="shield-info"
        aria-label={`About ${shieldDisplayName(item)}`}
        aria-haspopup="dialog"
        onClick={() => onInfo?.(item, index)}
      >
        <div
          className="sh-tile is-small"
          style={{ background: tierTile(index) }}
        >
          <ShieldIcon item={item} tier={index} size={44} />
        </div>
        <div className="sh-main">
          <strong className="sh-name">{shieldDisplayName(item)}</strong>
          <Chips item={item} />
        </div>
      </button>
      <div className="sh-use">
        <span className="sh-count" data-testid="inventory-qty">
          x{qty}
        </span>
        <GameButton
          size="sm"
          sound
          disabled={Boolean(blockedReason)}
          data-testid="shield-use"
          onClick={() => onUse(item)}
        >
          Use
        </GameButton>
      </div>
    </li>
  )
}

// The shield item store: "Store" (buy) and "My Shields" (owned, Use).
export default function ShieldHub({
  balance,
  offline,
  inventoryKey = 0,
  useBlockedReason = null, // string -> "Use" disabled (e.g. rollout-locked)
  onGetMore, // opens the same screen as the header's "+ Get more"
  onChanged, // after any purchase (GamePage refreshes the profile)
  onToast,
  onUse, // (storeItem) => start picking a parcel
}) {
  const [tab, setTab] = useState('store')
  const [tiers, setTiers] = useState(null)
  const [owned, setOwned] = useState(cachedOwned)
  const [error, setError] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [pulse, setPulse] = useState({}) // id -> counter
  const [buyError, setBuyError] = useState(null)
  const [info, setInfo] = useState(null) // { item, index }
  const openInfo = useCallback((item, index) => setInfo({ item, index }), [])
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const load = useCallback(() => {
    setError(false)
    Promise.all([getShieldTiers(), getShieldInventory()])
      .then(([t, inv]) => {
        if (!alive.current) return
        const map = {}
        for (const r of inv || []) {
          if (r.quantity > 0) map[r.storeItem.id] = r.quantity
        }
        cachedOwned = map
        setTiers(t)
        setOwned(map)
      })
      .catch(() => alive.current && setError(true))
  }, [])
  useEffect(load, [load, inventoryKey])

  // Cheapest first; the three boxes are the three backend SHIELD items.
  const storeTiers = useMemo(
    () =>
      [...(tiers || [])]
        .sort((a, b) => shieldPrice(a) - shieldPrice(b))
        .slice(0, 3),
    [tiers]
  )

  const totalOwned = useMemo(
    () => Object.values(owned || {}).reduce((a, b) => a + b, 0),
    [owned]
  )

  async function handleBuy(item, n) {
    setBusyId(item.id)
    setBuyError(null)
    // Optimistic: the count goes up now, rolled back for whatever fails.
    setOwned((o) => ({ ...o, [item.id]: (o?.[item.id] || 0) + n }))
    const { bought, error: err } = await buyShieldsSequentially(
      item,
      n,
      buyShield,
      // Coin store updated from the server after every success.
      (resp) => afterCoinChange(resp, 'shield-purchase').catch(() => {})
    )
    if (!alive.current) return
    setBusyId(null)
    if (bought < n) {
      setOwned((o) => ({
        ...o,
        [item.id]: Math.max(0, (o?.[item.id] || 0) - (n - bought)),
      }))
    }
    if (bought > 0) {
      setPulse((p) => ({ ...p, [item.id]: (p[item.id] || 0) + 1 }))
      buzzLight()
      onToast?.(bought > 1 ? `${bought} shields added` : 'Shield added')
      onChanged?.()
    }
    if (err) {
      setBuyError(
        `${bought > 0 ? `Bought ${bought} of ${n}. ` : ''}${buyErrorMessage(err)}`
      )
    }
    load() // reconcile with the server
  }

  const ownedRows = (tiers || [])
    .map((item, index) => ({ item, index, qty: owned?.[item.id] || 0 }))
    .filter((r) => r.qty > 0)

  return (
    <div
      className={`sh-hub${tab === 'mine' ? ' is-mine' : ''}`}
      data-testid="shield-hub"
    >
      <p className="sh-intro">
        Shields stop anyone capturing or splitting your territory.
      </p>
      <div className="sh-tabs" role="tablist">
        <GameButton
          variant="tab"
          size="sm"
          selected={tab === 'store'}
          role="tab"
          aria-selected={tab === 'store'}
          onClick={() => setTab('store')}
        >
          Store
        </GameButton>
        <GameButton
          variant="tab"
          size="sm"
          selected={tab === 'mine'}
          role="tab"
          aria-selected={tab === 'mine'}
          data-testid="shield-tab-mine"
          onClick={() => setTab('mine')}
        >
          My Shields
          {totalOwned > 0 && (
            <span className="sh-badge" data-testid="shield-total">
              {totalOwned}
            </span>
          )}
        </GameButton>
      </div>

      {offline && (
        <p className="sh-note">
          You’re offline. Showing your last known shields; buying needs
          internet.
        </p>
      )}

      {error && !tiers ? (
        <div className="sh-state" role="alert">
          <p>
            {offline
              ? 'Needs internet. Connect to Wi-Fi or mobile data.'
              : 'Couldn’t load shields.'}
          </p>
          <GameButton variant="neutral" sound onClick={load}>
            Try again
          </GameButton>
        </div>
      ) : !tiers ? (
        <Skeletons />
      ) : tab === 'store' ? (
        <>
          <ul className="sh-list sh-grid">
            {storeTiers.map((item, i) => (
              <StoreCard
                key={item.id}
                item={item}
                index={i}
                pulse={pulse[item.id] || 0}
                balance={balance}
                offline={offline}
                busy={busyId === item.id}
                onBuy={handleBuy}
                onInfo={openInfo}
                onShort={(missing) => {
                  onToast?.(
                    `You need ${formatCoins(missing)} more Fahhcoin`,
                    'info'
                  )
                  onGetMore?.()
                }}
              />
            ))}
          </ul>
          {buyError && (
            <p
              className="sh-note is-error"
              role="alert"
              data-testid="shield-result"
            >
              {buyError}
            </p>
          )}
        </>
      ) : ownedRows.length === 0 ? (
        <div className="sh-state" data-testid="shield-empty">
          <span className="sh-empty-icon" aria-hidden="true">
            <IconShield />
          </span>
          <p>
            No shields yet. Grab one in the Store and protect your territory.
          </p>
          <GameButton variant="gold" sound onClick={() => setTab('store')}>
            Go to Store
          </GameButton>
        </div>
      ) : (
        <ul className="sh-list">
          {ownedRows.map(({ item, index, qty }) => (
            <MyRow
              key={item.id}
              item={item}
              index={index}
              qty={qty}
              blockedReason={useBlockedReason}
              onUse={onUse}
              onInfo={openInfo}
            />
          ))}
          {useBlockedReason && <p className="sh-note">{useBlockedReason}</p>}
        </ul>
      )}
      <ShieldInfoModal info={info} onClose={() => setInfo(null)} />
    </div>
  )
}

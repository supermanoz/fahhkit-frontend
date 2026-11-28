/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { AvatarWithBorder } from '../../avatarBorders'
import GameButton from '../../game/ui/GameButton'
import { IconCheck, IconClose, IconCoins, IconLock } from '../GameIcons'
import StatChip from '../../game/ui/StatChip'
import Price from '../Price'
import { formatPrice } from '../../utils/price'
import { sortColorItems } from '../../utils/shopColors'
import { borderCardState } from '../../avatarBorders/shopState'
import '../ColorShelf.css'
import './AvatarBorderShelf.css'

// Shop > Avatar Borders. Each card shows the player's OWN avatar wearing the
// border (animated, within the shared 8-at-a-time budget), its name and one
// clear state. Tapping the card previews it larger (BorderItemSheet); the real
// Buy happens there. Prices, ownership and levels all come from the API.

const LIMITED_LINE = "Can't be bought. Earn it in events."

function statusText(state, price) {
  switch (state.kind) {
    case 'equipped':
      return 'equipped'
    case 'owned':
      return 'owned, tap to preview'
    case 'free':
      return 'free'
    case 'limited':
      return `limited. ${LIMITED_LINE}`
    case 'level-locked':
      return `unlocks at level ${state.level}`
    case 'short':
      return `${formatPrice(price)} Fahhcoin, you need ${formatPrice(state.needMore)} more`
    default:
      return `${formatPrice(price)} Fahhcoin`
  }
}

function CardFooter({ state, price, onEquip }) {
  switch (state.kind) {
    case 'equipped':
      return (
        <span className="cs-pill is-equipped">
          <IconCheck /> Equipped
        </span>
      )
    case 'owned':
      return (
        <GameButton
          size="sm"
          variant="success"
          onClick={(e) => {
            e.stopPropagation()
            onEquip()
          }}
        >
          Equip
        </GameButton>
      )
    case 'limited':
      return (
        <>
          <span className="cs-pill is-locked abs-limited">Limited</span>
          <span className="abs-note">{LIMITED_LINE}</span>
        </>
      )
    case 'level-locked':
      return (
        <span className="cs-pill is-locked">
          <IconLock /> Unlocks at level {state.level}
        </span>
      )
    case 'free':
      return <span className="cs-pill is-get">Get</span>
    case 'short':
      return (
        <>
          <span className="cs-pill is-price is-short">
            <Price amount={price} />
          </span>
          <span className="cs-need">
            Need {formatPrice(state.needMore)} more
          </span>
        </>
      )
    default:
      return (
        <span className="cs-pill is-price">
          <Price amount={price} />
        </span>
      )
  }
}

const BorderCard = memo(function BorderCard({
  item,
  ownedItems,
  balance,
  level,
  src,
  name,
  onSelect,
  onEquip,
}) {
  const state = useMemo(
    () => borderCardState({ item, ownedItems, balance, level }),
    [item, ownedItems, balance, level]
  )
  const price = Number(item.priceFahhcoin) || 0
  return (
    <div
      className={`cs-card abs-card is-${state.kind}`}
      role="button"
      tabIndex={0}
      onClick={() => onSelect(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect(item)
        }
      }}
      aria-label={`${item.name} - ${statusText(state, price)}`}
    >
      <span className="abs-window">
        <AvatarWithBorder
          size={64}
          border={item}
          src={src}
          name={name}
          holdUntilLoaded
        />
        {state.kind === 'equipped' && (
          <span className="cs-check" aria-hidden="true">
            <IconCheck />
          </span>
        )}
      </span>
      <span className="cs-name cs-display">{item.name}</span>
      <span className="cs-foot">
        <CardFooter
          state={state}
          price={price}
          onEquip={() => onEquip(item, false, { claim: false })}
        />
      </span>
    </div>
  )
})

function AvatarBorderShelf({
  items,
  ownedItems,
  balance = 0,
  level,
  src,
  name,
  onSelect,
  onEquip,
}) {
  const sorted = useMemo(
    () => sortColorItems(items, ownedItems),
    [items, ownedItems]
  )
  return (
    <section className="cs-shelf abs-shelf" aria-label="Avatar Borders">
      {items.length === 0 ? (
        <p className="game-menu-empty">No avatar borders in stock yet.</p>
      ) : (
        <div className="cs-grid">
          {sorted.map((item) => (
            <BorderCard
              key={item.id}
              item={item}
              ownedItems={ownedItems}
              balance={balance}
              level={level}
              src={src}
              name={name}
              onSelect={onSelect}
              onEquip={onEquip}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export default memo(AvatarBorderShelf)

// The larger preview: your avatar in the border (Fire Inferno plays its intro),
// what you can do with it. Buy / Equip go through GamePage's handlePurchase /
// handleEquip - this never talks to the API itself, and a Limited item never
// even renders a Buy.
export function BorderItemSheet({
  item,
  ownedItems,
  balance,
  level,
  src,
  name,
  purchasing = false,
  purchaseError = null,
  onBuy,
  onEquip,
  onGetCoins,
  onClose,
}) {
  const reduceMotion = useReducedMotion()
  const state = borderCardState({ item, ownedItems, balance, level })
  const price = Number(item.priceFahhcoin) || 0
  const [busy, setBusy] = useState(false)
  const loading = busy || purchasing

  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function run(fn) {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  let actions
  switch (state.kind) {
    case 'limited':
      actions = (
        <>
          <span className="cs-pill is-locked abs-limited">Limited</span>
          <p className="abs-note">{LIMITED_LINE}</p>
        </>
      )
      break
    case 'level-locked':
      actions = (
        <GameButton
          variant="secondary"
          size="lg"
          className="g-full-width"
          disabled
          icon={<IconLock />}
        >
          Unlocks at level {state.level}
        </GameButton>
      )
      break
    case 'short':
      actions = (
        <>
          <p className="cs-short" role="status">
            Not enough Fahhcoin. You have {formatPrice(balance)}, need{' '}
            {formatPrice(state.needMore)} more.
          </p>
          <GameButton
            variant="gold"
            size="lg"
            className="g-full-width"
            onClick={onGetCoins}
          >
            Get Fahhcoin
          </GameButton>
        </>
      )
      break
    case 'buy':
      actions = (
        <GameButton
          variant="success"
          size="lg"
          className="g-full-width"
          loading={loading}
          onClick={() => run(() => onBuy(item))}
        >
          Buy for <Price amount={price} />
        </GameButton>
      )
      break
    case 'free':
      actions = (
        <GameButton
          variant="success"
          size="lg"
          className="g-full-width"
          loading={loading}
          onClick={() => run(() => onBuy(item))}
        >
          Get it free
        </GameButton>
      )
      break
    case 'owned':
      actions = (
        <GameButton
          variant="success"
          size="lg"
          className="g-full-width"
          loading={loading}
          onClick={() => run(() => onEquip(item, false))}
        >
          Equip
        </GameButton>
      )
      break
    default:
      actions = (
        <>
          <div className="cs-equipped-state" role="status">
            <IconCheck /> Equipped
          </div>
          <GameButton
            variant="secondary"
            size="sm"
            className="cs-unequip"
            loading={loading}
            onClick={() => run(() => onEquip(item, true))}
          >
            Unequip
          </GameButton>
        </>
      )
  }

  return (
    <motion.div
      className="game-confirm-overlay cs-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className={`cs-sheet abs-sheet ${item.priceFahhcoin > 0 ? 'is-premium' : 'is-free'}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="abs-sheet-title"
        onClick={(e) => e.stopPropagation()}
        {...(reduceMotion
          ? {}
          : {
              initial: { opacity: 0, scale: 0.92, y: 10 },
              animate: { opacity: 1, scale: 1, y: 0 },
              exit: { opacity: 0, scale: 0.95 },
              transition: { type: 'spring', stiffness: 420, damping: 28 },
            })}
      >
        <button
          type="button"
          className="game-close-btn cs-close"
          aria-label="Close"
          onClick={onClose}
        >
          <IconClose />
        </button>
        <div className="abs-stage">
          <AvatarWithBorder
            size={132}
            border={item}
            src={src}
            name={name}
            intro
            holdUntilLoaded
          />
        </div>
        <h2 id="abs-sheet-title" className="cs-sheet-title cs-display">
          {item.name}
        </h2>
        <p className="cs-sheet-effect">Shows around your avatar everywhere.</p>
        <div className="cs-sheet-chips">
          <StatChip
            icon={<IconCoins />}
            label="Price"
            value={price > 0 ? formatPrice(price) : 'Free'}
            tone="gold"
          />
          <StatChip
            icon={<IconCoins />}
            label="Your coins"
            value={formatPrice(balance)}
            tone="gold"
          />
        </div>
        {purchaseError && (
          <p className="cs-error" role="alert">
            {purchaseError}
          </p>
        )}
        <div className="cs-sheet-actions">{actions}</div>
      </motion.div>
    </motion.div>
  )
}

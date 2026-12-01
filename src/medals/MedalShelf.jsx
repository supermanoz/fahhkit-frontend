/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useState } from 'react'
import { GameModal } from '../game/ui/GameModal'
import GameButton from '../game/ui/GameButton'
import MedalSprite from './MedalSprite'
import { getMedalArt } from './getMedalArt'
import './medals.css'

// The medal shelf under a profile header. `medals` = showcased items in
// order (up to 5). Renders nothing when there are none. `onManage` (mine
// only) adds the Manage medals button.
export default function MedalShelf({ medals, onManage, className = '' }) {
  const [open, setOpen] = useState(null)
  const list = Array.isArray(medals) ? medals.slice(0, 5) : []
  if (!list.length) return null
  const openArt = open ? getMedalArt(open) : null
  return (
    <div className={`medal-shelf ${className}`} data-testid="medal-shelf">
      <div className="medal-shelf-row">
        {list.map((m, i) => {
          const art = getMedalArt(m)
          return (
            <button
              key={m.id ?? m.storeItem?.id ?? i}
              type="button"
              className="medal-shelf-item"
              onClick={() => setOpen(m)}
              aria-label={`${art.name}, ${art.caption}`}
            >
              <MedalSprite medal={m} size={56} />
              <span className="medal-shelf-cap">
                <span>{art.caption.split(' · ')[0]}</span>
                <span>{art.caption.split(' · ')[1]}</span>
              </span>
            </button>
          )
        })}
      </div>
      {onManage && (
        <GameButton
          variant="secondary"
          className="medal-shelf-manage"
          onClick={onManage}
        >
          Manage medals
        </GameButton>
      )}
      <GameModal
        open={Boolean(open)}
        onClose={() => setOpen(null)}
        tone="warning"
        title="Medal"
      >
        {openArt && (
          <div className="medal-popup">
            <MedalSprite medal={open} size={160} />
            <p className="medal-popup-name">{openArt.name}</p>
            <p className="medal-popup-season">{openArt.caption}</p>
            <p className="medal-popup-how">{openArt.howEarned}</p>
            <GameButton
              variant="secondary"
              fullWidth
              onClick={() => setOpen(null)}
            >
              Close
            </GameButton>
          </div>
        )}
      </GameModal>
    </div>
  )
}

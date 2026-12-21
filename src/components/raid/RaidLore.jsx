/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useId, useState } from 'react'
import { IconChevronDown } from '../GameIcons'

// "About the boss": an accordion at the very bottom of the raid screen,
// collapsed by default. Opens to the boss lore, then the raid event's
// description (same plain style). Nothing renders when both are empty.
export default function RaidLore({ lore, description }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const l = String(lore ?? '').trim()
  const d = String(description ?? '').trim()
  if (!l && !d) return null
  return (
    <section className="raid-card raid-lore" aria-label="About the boss">
      <button
        type="button"
        className="raid-lore-head"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="raid-lore-title">About the boss</span>
        <IconChevronDown
          className={`raid-lore-chevron${open ? ' is-open' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div className="raid-lore-panel" id={id}>
          {l && (
            <p className="raid-lore-text" data-testid="raid-lore">
              {l}
            </p>
          )}
          {d && (
            <p className="raid-lore-text" data-testid="raid-description">
              {d}
            </p>
          )}
        </div>
      )}
    </section>
  )
}

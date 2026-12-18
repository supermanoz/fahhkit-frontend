/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useState } from 'react'

// "About the boss": the boss lore, then the raid event's description, as short
// muted paragraphs under the tagline. Four lines each, "Read more" opens the
// rest. Nothing renders when both are empty.
const LONG = 150

function Para({ text, testId }) {
  const [open, setOpen] = useState(false)
  const long = text.length > LONG || text.split('\n').length > 4
  return (
    <div className="raid-lore-item">
      <p
        className={`raid-lore-text${open ? ' is-open' : ''}`}
        data-testid={testId}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          className="raid-lore-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  )
}

export default function RaidLore({ lore, description }) {
  const l = String(lore ?? '').trim()
  const d = String(description ?? '').trim()
  if (!l && !d) return null
  return (
    <section className="raid-lore" aria-label="About the boss">
      {l && (
        <>
          <h2 className="raid-lore-title">About the boss</h2>
          <Para text={l} testId="raid-lore" />
        </>
      )}
      {d && <Para text={d} testId="raid-description" />}
    </section>
  )
}

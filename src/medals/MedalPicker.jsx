/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { useMemo, useState } from 'react'
import { GameModal } from '../game/ui/GameModal'
import GameButton from '../game/ui/GameButton'
import { isNetworkError } from '../api/client'
import MedalSprite from './MedalSprite'
import { getMedalArt, sortMedalsDefault } from './getMedalArt'
import { SHOWCASE_MAX, refreshMyMedals, saveMyShowcase } from './medalStore'
import './medals.css'

const idOf = (o) => o?.storeItem?.id ?? o?.id

const ERRORS = {
  SHOWCASE_LIMIT_EXCEEDED: `You can show up to ${SHOWCASE_MAX} medals.`,
  DUPLICATE_SHOWCASE_ITEM: 'A medal was picked twice. Please try again.',
  NOT_OWNED: "You don't own one of those medals. Your list was refreshed.",
  NOT_A_MEDAL: 'One of the picked items is not a medal.',
}

export function friendlyShowcaseError(err) {
  if (isNetworkError(err))
    return "No connection. Your showcase wasn't saved - try again when you're back online."
  return (
    ERRORS[err?.errorCode] ||
    "Couldn't save your showcase right now. Please try again."
  )
}

// Picker: every owned medal, tap to select/unselect (max 5), arrows to
// reorder the selected ones, Save / Cancel.
export default function MedalPicker({ owned, shown, onClose }) {
  const [ids, setIds] = useState(() => shown.map(idOf))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const rows = useMemo(() => {
    const byId = new Map(owned.map((o) => [idOf(o), o]))
    const selected = ids.map((id) => byId.get(id)).filter(Boolean)
    const rest = sortMedalsDefault(owned.filter((o) => !ids.includes(idOf(o))))
    return [...selected, ...rest]
  }, [owned, ids])

  const toggle = (id) => {
    setError(null)
    setIds((cur) =>
      cur.includes(id)
        ? cur.filter((x) => x !== id)
        : cur.length >= SHOWCASE_MAX
          ? (setError(ERRORS.SHOWCASE_LIMIT_EXCEEDED), cur)
          : [...cur, id]
    )
  }
  const move = (id, d) =>
    setIds((cur) => {
      const i = cur.indexOf(id)
      const j = i + d
      if (i < 0 || j < 0 || j >= cur.length) return cur
      const next = [...cur]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await saveMyShowcase(ids)
      onClose()
    } catch (err) {
      setError(friendlyShowcaseError(err))
      if (err?.errorCode === 'NOT_OWNED') refreshMyMedals()
    } finally {
      setBusy(false)
    }
  }

  return (
    <GameModal
      open
      onClose={busy ? undefined : onClose}
      tone="info"
      title="Manage medals"
    >
      <p className="medal-picker-count" data-testid="medal-count">
        {ids.length}/{SHOWCASE_MAX}
      </p>
      <ul className="medal-picker-list">
        {rows.map((m) => {
          const id = idOf(m)
          const art = getMedalArt(m)
          const at = ids.indexOf(id)
          const on = at >= 0
          return (
            <li
              key={id}
              className={`medal-picker-row${on ? ' is-selected' : ''}`}
            >
              <button
                type="button"
                className="medal-picker-toggle"
                aria-pressed={on}
                onClick={() => toggle(id)}
              >
                <MedalSprite medal={m} size={48} />
                <span className="medal-picker-text">
                  <span className="medal-picker-name">{art.name}</span>
                  <span className="medal-picker-sub">{art.caption}</span>
                </span>
              </button>
              {on && (
                <>
                  <span className="medal-picker-order">{at + 1}</span>
                  <span className="medal-picker-arrows">
                    <button
                      type="button"
                      aria-label="Move up"
                      disabled={at === 0}
                      onClick={() => move(id, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label="Move down"
                      disabled={at === ids.length - 1}
                      onClick={() => move(id, 1)}
                    >
                      ↓
                    </button>
                  </span>
                </>
              )}
            </li>
          )
        })}
      </ul>
      {error && (
        <p className="medal-picker-error" role="alert">
          {error}
        </p>
      )}
      <GameButton variant="primary" fullWidth disabled={busy} onClick={save}>
        {busy ? 'Saving…' : 'Save'}
      </GameButton>
      <GameButton
        variant="secondary"
        fullWidth
        disabled={busy}
        onClick={onClose}
      >
        Cancel
      </GameButton>
    </GameModal>
  )
}

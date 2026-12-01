/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import GameButton from './GameButton'
import Badge from '../../game/ui/Badge'
import './TabSwitcher.css'

// Reusable segmented switcher built from the shared GameButton (variant "tab":
// the selected tab is the filled/active look, the others the normal slab).
// `tabs`: [{ id, label, badge? }], controlled via `value` / `onChange`.
// `idPrefix` wires id / aria-controls (`${idPrefix}-tab-${id}`,
// `${idPrefix}-panel-${id}`) - give each panel the matching id + role
// "tabpanel". Arrow keys / Home / End move between tabs.
export default function TabSwitcher({
  tabs,
  value,
  onChange,
  ariaLabel,
  idPrefix,
  size = 'sm',
  className = '',
}) {
  const onKeyDown = (e) => {
    const keys = { ArrowRight: 1, ArrowLeft: -1, Home: 'first', End: 'last' }
    if (!(e.key in keys) || tabs.length === 0) return
    e.preventDefault()
    const at = tabs.findIndex((t) => t.id === value)
    const step = keys[e.key]
    const next =
      step === 'first'
        ? 0
        : step === 'last'
          ? tabs.length - 1
          : (at + step + tabs.length) % tabs.length
    onChange(tabs[next].id)
    e.currentTarget.querySelectorAll('[role="tab"]')[next]?.focus()
  }
  return (
    <div
      className={`ts ${className}`}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
    >
      {tabs.map((tab) => (
        <GameButton
          key={tab.id}
          variant="tab"
          size={size}
          selected={tab.id === value}
          id={idPrefix ? `${idPrefix}-tab-${tab.id}` : undefined}
          aria-controls={idPrefix ? `${idPrefix}-panel-${tab.id}` : undefined}
          tabIndex={tab.id === value ? 0 : -1}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
          {tab.badge != null && (
            <Badge kind="count" className="ts-badge">
              {tab.badge}
            </Badge>
          )}
        </GameButton>
      ))}
    </div>
  )
}

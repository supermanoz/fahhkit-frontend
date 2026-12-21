// The "Damage" stat of the run panel lives in GamePage; the boss view writes
// to it straight through the DOM (no React state, no re-render of the page).
// GamePage hands the node over with a ref callback; the boss view reads it
// lazily, so mount order never matters.
let node = null

export function setRaidDamageSlot(el) {
  node = el || null
  if (node && !node.textContent) node.textContent = '0.0'
}

export const getRaidDamageSlot = () => node

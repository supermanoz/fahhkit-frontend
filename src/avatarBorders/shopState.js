import { colorCardState } from '../utils/shopColors'

// One state per item. Limited borders can't be bought - the server refuses -
// so an unowned limited one never offers a Buy.
export function borderCardState({ item, ownedItems, balance = 0, level }) {
  const base = colorCardState({ item, ownedItems, balance, level })
  if (item?.limited && base.kind !== 'equipped' && base.kind !== 'owned') {
    return { kind: 'limited', needMore: 0 }
  }
  return base
}

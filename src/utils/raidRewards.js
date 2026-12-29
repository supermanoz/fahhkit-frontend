import { ApiError, isNetworkError } from '../api/client'
import { formatDamage, serverMs } from './raidState'

// Reward groups of a raid and the rules for choosing from them. Pure.
//   group  { groupId, label, maxPicks, claimDeadline, options:[option] }
//   option { id, rewardType:'XP'|'FAHHCOIN'|'STORE_ITEM'|'HERO', amount,
//            minContributionScore, isDefault, storeItemId, storeItemName,
//            heroId, heroName }

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const list = (v) => (Array.isArray(v) ? v : [])

// What an option looks like: an icon kind and the words.
export function describeReward(option) {
  const amount = num(option?.amount)
  switch (option?.rewardType) {
    case 'XP':
      return { icon: 'xp', name: `${amount.toLocaleString()} XP` }
    case 'FAHHCOIN':
      return { icon: 'coin', name: `${amount.toLocaleString()} Fahhcoins` }
    case 'STORE_ITEM':
      return {
        icon: 'item',
        name:
          (option.storeItemName || 'Shop item') +
          (amount > 1 ? ` ×${amount}` : ''),
      }
    case 'HERO':
      return { icon: 'hero', name: option.heroName || 'New hero' }
    default:
      return { icon: 'item', name: 'Reward' }
  }
}

// GET /raid-rewards answers { rewards: [...], choiceGroups: [...],
// claimWindowHours }:
//   rewards       paid automatically to every eligible participant
//   choiceGroups  pick-up-to-maxPicks sets (what my-choices narrows to me)
// Eligible = myDamage >= minContributionScore (a missing score is 0).
const rewardsOf = (resp) => list(resp?.rewards)
const choiceGroupsOf = (resp) => list(resp?.choiceGroups)

function lockInfo(option, myDamage) {
  const needed = num(option.minContributionScore)
  const locked = needed > num(myDamage)
  return {
    locked,
    needed,
    neededText: locked ? `${formatDamage(needed)} dmg needed` : null,
  }
}

// The picker's groups come from my-choices ONLY (a group with a choice waiting
// for me). /raid-rewards' choiceGroups just supply the options I have not
// earned, so they can be shown locked with the damage they need.
//   locked = not in my-choices' option list, or minContributionScore > myDamage
export function buildPickerGroups(choices, resp, myDamage = 0) {
  const full = new Map(choiceGroupsOf(resp).map((g) => [g.id ?? g.groupId, g]))
  return list(choices).map((g) => {
    const mineIds = new Set(list(g.options).map((o) => o.id))
    const source = full.get(g.groupId)
    const options = list(source?.options).length
      ? source.options
      : list(g.options)
    return {
      groupId: g.groupId,
      label: g.label || 'Choose your reward',
      maxPicks: Math.max(1, num(g.maxPicks) || 1),
      claimDeadline: g.claimDeadline ?? source?.claimDeadline ?? null,
      options: options.map((o) => {
        const lock = lockInfo(o, myDamage)
        return {
          ...o,
          ...describeReward(o),
          ...lock,
          locked: lock.locked || !mineIds.has(o.id),
        }
      }),
    }
  })
}

// 'open' | 'closed' and the time left; no deadline = open.
export function claimWindow(group, now = Date.now()) {
  const t = group?.claimDeadline ? serverMs(group.claimDeadline) : NaN
  if (!Number.isFinite(t)) return { state: 'open', msLeft: null }
  const msLeft = t - now
  return msLeft > 0 ? { state: 'open', msLeft } : { state: 'closed', msLeft: 0 }
}

// After the deadline the server gave the default reward by itself.
export const autoGrantedOptions = (group) =>
  list(group?.options).filter((o) => o.isDefault && !o.locked)

// Pick 1..maxPicks, only unlocked options of this group.
export function validPicks(group, picked) {
  const ids = list(picked)
  if (ids.length < 1 || ids.length > (group?.maxPicks ?? 1)) return false
  if (new Set(ids).size !== ids.length) return false
  return ids.every((id) =>
    list(group?.options).some((o) => o.id === id && !o.locked)
  )
}

// One pick = a plain choice (tapping another replaces it); several = a set
// that stops growing at maxPicks. Locked options never get in.
export function togglePick(group, picked, id) {
  const opt = list(group?.options).find((o) => o.id === id)
  if (!opt || opt.locked) return list(picked)
  const cur = list(picked)
  if (cur.includes(id)) return cur.filter((x) => x !== id)
  if (group.maxPicks <= 1) return [id]
  return cur.length >= group.maxPicks ? cur : [...cur, id]
}

// The automatic rewards: ONLY `rewards`, never derived from the choice groups.
// Every one is listed; the ones I have not earned are locked with the damage
// they need.
export function automaticRewards(resp, myDamage = 0) {
  return rewardsOf(resp).map((o) => ({
    id: o.id,
    ...describeReward(o),
    ...lockInfo(o, myDamage),
  }))
}

// What the choose request's failure says. `retry`: only a lost connection can
// be tried again - every other answer is the server's final word.
//   final: the group can not be claimed any more (resolved / window closed)
export function chooseErrorInfo(err) {
  if (isNetworkError(err)) {
    return {
      kind: 'network',
      text: 'No connection. Check your internet and try again.',
      retry: true,
      final: false,
    }
  }
  switch (err instanceof ApiError ? err.errorCode : null) {
    case 'RAID_CHOICE_ALREADY_RESOLVED':
      return {
        kind: 'resolved',
        text: 'You already claimed this reward.',
        retry: false,
        final: true,
      }
    case 'RAID_CHOICE_WINDOW_CLOSED':
      return {
        kind: 'closed',
        text: 'Time is up for this reward. The default reward was granted automatically.',
        retry: false,
        final: true,
      }
    case 'RAID_CHOICE_INVALID_PICKS':
      return {
        kind: 'invalid',
        text: "That pick isn't allowed. Choose again.",
        retry: false,
        final: false,
      }
    case 'RAID_CHOICE_NOT_FOUND':
      return {
        kind: 'missing',
        text: 'This reward choice is no longer available.',
        retry: false,
        final: true,
      }
    default:
      return {
        kind: 'other',
        text: "Couldn't claim the reward. Try again later.",
        retry: false,
        final: false,
      }
  }
}

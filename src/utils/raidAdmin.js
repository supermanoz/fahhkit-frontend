import { ApiError } from '../api/client'
import { ImageTooLargeError } from './alphaImage'

// Rules for the admin Raid Manager (pages/RaidManagerPage.jsx). Pure: no
// network, no React - so the checks that stop a bad raid from going out are
// unit-tested on their own. The backend stays the authority (it re-checks all
// of this); these only catch mistakes before the request and say them plainly.

// ---- targetScore (boss HP) guidance ------------------------------------------
// A player attacks once a day: a run does at most 40 damage, about 25 on
// average.
export const MAX_DAMAGE_PER_RUN = 40
export const AVG_DAMAGE_PER_RUN = 25
export const TARGET_SCORE_WARN_ABOVE = 20000

// fighters x 25: 200 fighters -> 5,000.
export const suggestTargetScore = (fighters) => {
  const n = Number(fighters)
  return Number.isFinite(n) && n > 0 ? Math.round(n * AVG_DAMAGE_PER_RUN) : null
}
// About how many fighters it takes at the average damage.
export const fightersNeeded = (targetScore) => {
  const t = Number(targetScore)
  return Number.isFinite(t) && t > 0 ? Math.ceil(t / AVG_DAMAGE_PER_RUN) : null
}
// null, or a warning to show under the field.
export function targetScoreWarning(targetScore) {
  const t = Number(targetScore)
  if (!Number.isFinite(t) || t <= TARGET_SCORE_WARN_ABOVE) return null
  return `${t.toLocaleString()} HP needs about ${fightersNeeded(t).toLocaleString()} fighters at the usual ~25 damage each (one attack a day each). Over ${TARGET_SCORE_WARN_ABOVE.toLocaleString()} the boss may never fall.`
}

// ---- rewards -------------------------------------------------------------------
export const REWARD_TYPES = Object.freeze([
  'XP',
  'FAHHCOIN',
  'STORE_ITEM',
  'HERO',
])
export const REWARD_TYPE_LABEL = Object.freeze({
  XP: 'XP',
  FAHHCOIN: 'Fahhcoins',
  STORE_ITEM: 'Store item',
  HERO: 'Hero',
})
// Contribution thresholds (damage needed) the backend accepts.
export const MIN_CONTRIBUTION_MAX = 45

export const blankReward = () => ({
  rewardType: 'XP',
  amount: '',
  storeItemId: '',
  heroId: '',
  minContributionScore: '0',
  isDefault: false,
})
export const blankGroup = () => ({
  label: '',
  maxPicks: '1',
  options: [blankReward(), blankReward()],
})
export const blankRewardsForm = () => ({
  rewards: [],
  choiceGroups: [],
  claimWindowHours: '',
})

const toNum = (v) => (v === '' || v == null ? NaN : Number(v))

function checkReward(r, path, errors) {
  if (!REWARD_TYPES.includes(r.rewardType)) {
    errors.push({ path, message: 'Pick a reward type.' })
    return
  }
  if (r.rewardType === 'XP' || r.rewardType === 'FAHHCOIN') {
    const amount = toNum(r.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      errors.push({
        path,
        message: `${REWARD_TYPE_LABEL[r.rewardType]} needs an amount above 0.`,
      })
    }
  }
  if (r.rewardType === 'STORE_ITEM' && !r.storeItemId) {
    errors.push({ path, message: 'Choose the store item.' })
  }
  if (r.rewardType === 'HERO' && !r.heroId) {
    errors.push({ path, message: 'Choose the hero.' })
  }
  const min = r.minContributionScore === '' ? 0 : toNum(r.minContributionScore)
  if (!Number.isFinite(min) || min < 0 || min > MIN_CONTRIBUTION_MAX) {
    errors.push({
      path,
      message: `Damage needed must be between 0 and ${MIN_CONTRIBUTION_MAX}.`,
    })
  }
}

// -> { ok, errors:[{ path, message }] }
//   rewards       paid automatically to every eligible fighter
//   choiceGroups  pick-up-to-maxPicks sets; every group needs >= 2 options
//   claimWindowHours  when set (> 0), every group needs 1..maxPicks DEFAULT
//                 options: what is granted if the player never chooses
export function validateRewards(form) {
  const errors = []
  const window = form.claimWindowHours
  const hasWindow = window !== '' && window != null
  if (hasWindow) {
    const h = toNum(window)
    if (!Number.isFinite(h) || h <= 0 || !Number.isInteger(h)) {
      errors.push({
        path: 'claimWindowHours',
        message: 'The claim window is a whole number of hours above 0.',
      })
    }
  }
  const windowOn = hasWindow && toNum(window) > 0

  form.rewards.forEach((r, i) => checkReward(r, `rewards.${i}`, errors))

  form.choiceGroups.forEach((g, gi) => {
    const base = `choiceGroups.${gi}`
    if (!String(g.label || '').trim()) {
      errors.push({ path: base, message: 'Give the group a label.' })
    }
    const picks = toNum(g.maxPicks)
    if (!Number.isInteger(picks) || picks < 1) {
      errors.push({ path: base, message: 'Max picks must be at least 1.' })
    }
    const options = g.options || []
    if (options.length < 2) {
      errors.push({
        path: base,
        message: 'A choice group needs at least 2 options.',
      })
    } else if (Number.isInteger(picks) && picks > options.length) {
      errors.push({
        path: base,
        message: 'Max picks cannot be more than the number of options.',
      })
    }
    options.forEach((o, oi) => checkReward(o, `${base}.options.${oi}`, errors))
    if (windowOn) {
      const defaults = options.filter((o) => o.isDefault).length
      if (defaults < 1 || (Number.isInteger(picks) && defaults > picks)) {
        errors.push({
          path: base,
          message: `With a claim window, "${g.label || 'this group'}" needs between 1 and ${
            Number.isInteger(picks) && picks >= 1 ? picks : 'max picks'
          } default option(s) - what a player gets if they never choose.`,
        })
      }
    }
  })
  return { ok: errors.length === 0, errors }
}

const cleanReward = (r) => {
  const out = {
    rewardType: r.rewardType,
    minContributionScore:
      r.minContributionScore === '' ? 0 : toNum(r.minContributionScore),
    isDefault: Boolean(r.isDefault),
  }
  if (r.rewardType === 'XP' || r.rewardType === 'FAHHCOIN') {
    out.amount = toNum(r.amount)
  }
  if (r.rewardType === 'STORE_ITEM') {
    out.storeItemId = r.storeItemId
    if (r.amount !== '' && toNum(r.amount) > 0) out.amount = toNum(r.amount)
  }
  if (r.rewardType === 'HERO') out.heroId = r.heroId
  return out
}

// The body of POST /v1/event/{id}/raid-rewards/set: only the fields each
// reward type uses, numbers as numbers. Automatic rewards are never "default"
// (that flag only means something inside a choice group).
export function buildRewardsPayload(form) {
  const body = {
    rewards: form.rewards.map((r) => ({ ...cleanReward(r), isDefault: false })),
    choiceGroups: form.choiceGroups.map((g) => ({
      label: String(g.label).trim(),
      maxPicks: toNum(g.maxPicks),
      options: g.options.map(cleanReward),
    })),
  }
  if (form.claimWindowHours !== '' && toNum(form.claimWindowHours) > 0) {
    body.claimWindowHours = toNum(form.claimWindowHours)
  }
  return body
}

// GET /v1/event/{id}/raid-rewards ({ rewards, choiceGroups, claimWindowHours })
// back into the editable form.
export function rewardsFormFrom(resp) {
  const str = (v) => (v == null ? '' : String(v))
  const reward = (o) => ({
    rewardType: o.rewardType || 'XP',
    amount: str(o.amount),
    storeItemId: str(o.storeItemId),
    heroId: str(o.heroId),
    minContributionScore: str(o.minContributionScore ?? 0),
    isDefault: Boolean(o.isDefault),
  })
  return {
    rewards: (resp?.rewards || []).map(reward),
    choiceGroups: (resp?.choiceGroups || []).map((g) => ({
      label: g.label || '',
      maxPicks: str(g.maxPicks ?? 1),
      options: (g.options || []).map(reward),
    })),
    claimWindowHours: str(resp?.claimWindowHours),
  }
}

export const hasRewards = (resp) =>
  Boolean(resp?.rewards?.length || resp?.choiceGroups?.length)

// ---- the raid event -------------------------------------------------------------
export const isRaidDefeated = (event) =>
  Boolean(event?.raidDefeatedAt || event?.defeated)
// Rewards cannot change once the boss is defeated (RAID_REWARDS_LOCKED).
export const rewardsLocked = (event) => isRaidDefeated(event)

// ---- cancel ----------------------------------------------------------------------
export const CANCEL_CONFIRM_TEXT =
  "Cancel this raid? It disappears for all players and can't be brought back. Runs already uploaded stay, no rewards are paid."
export const isRaidCancelled = (event) => event?.status === 'CANCELLED'
// Only a DRAFT or PUBLISHED raid that is not defeated can be cancelled.
export const canCancelRaid = (event) =>
  Boolean(event) &&
  (event.status === 'DRAFT' || event.status === 'PUBLISHED') &&
  !isRaidDefeated(event)
// A published raid people already fought in asks for the raid's name.
export const cancelNeedsTypedName = (event, hasFighters) =>
  event?.status === 'PUBLISHED' && Boolean(hasFighters)
export const typedNameMatches = (typed, name) =>
  String(typed ?? '').trim() !== '' &&
  String(typed).trim() === String(name ?? '').trim()

// What the player-facing components draw, from the form values.
export function previewRaid(form, boss, event = null) {
  const target = Number(form.targetScore)
  return {
    eventId: event?.id || 'preview',
    name: form.name || 'Boss raid',
    description: form.description || '',
    boss: {
      id: boss?.id || 'preview',
      name: boss?.name || 'Boss name',
      tagline: boss?.tagline || '',
      lore: boss?.lore || '',
      portraitUrl: boss?.portraitUrl || null,
    },
    targetScore: Number.isFinite(target) && target > 0 ? target : 5000,
    currentScore: Number(event?.currentScore) || 0,
    endsAt: form.date ? new Date(form.date).toISOString() : null,
    defeated: false,
    iAmRegistered: true,
    iHaveFought: false,
    myDamage: 0,
    hasPendingRewardChoice: false,
  }
}

// ---- publish checklist -----------------------------------------------------------
// Every item must be green before the raid can be published.
//   boss linked and active  |  date in the future  |  targetScore set  |
//   rewards set (saved on the server, at least one reward or group)
export function raidChecklist({ form, boss, rewards, now = Date.now() }) {
  const date = form?.date ? Date.parse(form.date) : NaN
  const target = Number(form?.targetScore)
  const items = [
    {
      key: 'boss',
      label: 'A boss is linked and active',
      ok: Boolean(form?.bossId) && Boolean(boss) && boss.active !== false,
      hint: !form?.bossId
        ? 'Pick a boss for this raid.'
        : boss?.active === false
          ? 'This boss is inactive. Activate it or pick another.'
          : 'Save the raid with a boss.',
    },
    {
      key: 'date',
      label: 'The date is in the future',
      ok: Number.isFinite(date) && date > now,
      hint: 'Set the end date to a time that has not passed yet.',
    },
    {
      key: 'target',
      label: 'The boss HP (targetScore) is set',
      ok: Number.isFinite(target) && target > 0,
      hint: 'Set targetScore above 0 (about fighters x 25).',
    },
    {
      key: 'rewards',
      label: 'Rewards are set',
      ok: hasRewards(rewards),
      hint: 'Save at least one reward or choice group.',
    },
  ]
  return { items, allGreen: items.every((i) => i.ok) }
}

// ---- boss portrait (upload) -------------------------------------------------------
export const PORTRAIT_MAX_BYTES = 3 * 1024 * 1024
export const PORTRAIT_TYPES = Object.freeze([
  'image/png',
  'image/webp',
  'image/jpeg',
])
// null when the file is fine, else the words to show. Same limits as the
// server (png / webp / jpg, 3 MB) so a bad pick fails before any upload.
export function validatePortraitFile(file) {
  if (!file) return 'Choose an image first.'
  if (!file.size) return 'That file is empty.'
  if (!PORTRAIT_TYPES.includes(file.type)) {
    return 'Use a PNG, WebP or JPG image.'
  }
  if (file.size > PORTRAIT_MAX_BYTES) {
    return 'That image is over 3 MB. Pick a smaller one.'
  }
  return null
}

// ---- backend errors ---------------------------------------------------------------
const MESSAGES = Object.freeze({
  RAID_TARGET_SCORE_REQUIRED:
    'A raid needs a targetScore (the boss HP) above 0.',
  RAID_REWARDS_LOCKED:
    'The boss is already defeated, so the rewards can no longer be changed.',
  RAID_CHOICE_GROUP_INVALID:
    'A choice group is not valid: each needs a label and at least 2 options, and max picks cannot be more than the options.',
  RAID_CHOICE_DEFAULT_INVALID:
    'With a claim window, every choice group needs between 1 and max picks default options.',
  RAID_REWARD_INVALID:
    'A reward is not valid: check the amount, the item or hero, and that the damage needed is between 0 and 45.',
  BOSS_ONLY_FOR_RAID: 'A boss can only be linked to an event of type RAID.',
  RAID_ALREADY_DEFEATED:
    'The boss is already defeated, so this raid can no longer be changed.',
  EVENT_ALREADY_CANCELLED: 'This raid is already cancelled.',
  EVENT_NON_EXISTENT: 'This raid no longer exists. Refresh the list.',
  FILE_TOO_LARGE: 'That image is over 3 MB. Pick a smaller one.',
  INVALID_FILE_TYPE: 'Use a PNG, WebP or JPG image.',
  EMPTY_FILE: 'That file is empty. Pick another image.',
})
export const RAID_ADMIN_ERROR_CODES = Object.freeze(Object.keys(MESSAGES))

// Plain words for whatever the backend answered. Never the raw code.
export function raidAdminErrorMessage(
  err,
  fallback = 'Something went wrong. Try again.'
) {
  // A portrait that cannot fit the upload limit: its own plain message.
  if (err instanceof ImageTooLargeError) return err.message
  if (err instanceof ApiError) {
    if (err.errorCode && Object.hasOwn(MESSAGES, err.errorCode)) {
      return MESSAGES[err.errorCode]
    }
    if (err.status === 0)
      return 'No connection. Check your internet and try again.'
    return err.message || fallback
  }
  return fallback
}

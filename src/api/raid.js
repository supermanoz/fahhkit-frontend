import { getJson, postJson } from './client'
import { noteRaidCall } from '../components/raid/raidDebug' // TEMP debug

// Boss raid (co-op boss fight). The server is the only authority on every
// number here (HP, who fought, rank, which rewards): these only fetch / POST.
// Joining uses the existing event calls (POST /v1/event/{id}/register, then
// initiate-payment for a paid raid) - nothing raid-specific.
//
// A run for the raid is a normal POST /v1/run carrying the raid's eventId and
// NO mode (utils/runPayload.js); there is no separate "fight" call.

// The raid worth showing: the live one, or the last one for 7 days after it
// was defeated / ended. null when there is none (the server answers with an
// empty body, which the client reads as null).
// -> { eventId, name, boss:{id,name,tagline,portraitUrl}, targetScore,
//      currentScore, endsAt, defeated, iAmRegistered, iHaveFought,
//      myDamage, hasPendingRewardChoice } | null
// `fresh`: the caller needs the answer of THIS moment (the Fight tap).
export function getLatestRaid({ fresh = false } = {}) {
  return getJson('/v1/raid/latest', { fresh }).then(
    (body) => {
      noteRaidCall({
        at: Date.now(),
        status: body == null ? 204 : 200,
        bodyNull: body == null,
        error: null,
        raw: body,
      })
      return body
    },
    (err) => {
      noteRaidCall({
        at: Date.now(),
        status: err?.status ?? 0,
        bodyNull: true,
        error: err?.message || 'failed',
      })
      throw err
    }
  )
}

// The raid's event: the entry fee lives here (not on /raid/latest).
// -> { id, name, entryFee, ... }
export function getEvent(eventId) {
  return getJson(`/v1/event/${encodeURIComponent(eventId)}`, { fresh: true })
}

export function getBoss(bossId) {
  return getJson(`/v1/boss/${encodeURIComponent(bossId)}`)
}

// Top fighters by damage. -> [{ rank, userId, name, damage, ... }]
export function getRaidTop(eventId, limit = 10) {
  return getJson(
    `/v1/event/${encodeURIComponent(eventId)}/leaderboard/top?limit=${limit}`
  )
}

// -> { rank, damage, shareOfTarget, totalParticipants }
export function getMyRaidRank(eventId) {
  return getJson(`/v1/event/${encodeURIComponent(eventId)}/leaderboard/me`, {
    fresh: true,
  })
}

// What the raid pays: { rewards: [option], choiceGroups: [group],
// claimWindowHours }.
//   rewards       paid automatically to every eligible participant
//                 (eligible = myDamage >= option.minContributionScore)
//   choiceGroups  [{ groupId, label, maxPicks, claimDeadline, options:[option] }]
//                 pick-up-to-maxPicks sets, including options I have not earned
//   option        { id, rewardType:'XP'|'FAHHCOIN'|'STORE_ITEM'|'HERO', amount,
//                   minContributionScore, isDefault, storeItemId, storeItemName,
//                   heroId, heroName }
export function getRaidRewards(eventId) {
  return getJson(`/v1/event/${encodeURIComponent(eventId)}/raid-rewards`)
}

// The same groups, but only the options I qualify for.
export function getMyRaidChoices(eventId) {
  return getJson(
    `/v1/event/${encodeURIComponent(eventId)}/raid-rewards/my-choices`,
    { fresh: true }
  )
}

// Rejections (ApiError.errorCode): RAID_CHOICE_NOT_FOUND,
// RAID_CHOICE_ALREADY_RESOLVED, RAID_CHOICE_WINDOW_CLOSED,
// RAID_CHOICE_INVALID_PICKS.
export function chooseRaidReward(eventId, { groupId, rewardIds }) {
  return postJson(
    `/v1/event/${encodeURIComponent(eventId)}/raid-rewards/choose`,
    { groupId, rewardIds }
  )
}

// Live HP: STOMP topic carrying { currentScore, targetScore, defeated,
// defeatedAt }. The server publishes it only about every 5 minutes.
export const raidTopic = (eventId) => `/all/raid/${eventId}`

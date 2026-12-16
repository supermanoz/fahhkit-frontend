import { beforeEach, describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({
  getJson: vi.fn(() => Promise.resolve({})),
  postJson: vi.fn(() => Promise.resolve({})),
}))
vi.mock('./client', () => client)

import {
  chooseRaidReward,
  getBoss,
  getLatestRaid,
  getMyRaidChoices,
  getMyRaidRank,
  getRaidRewards,
  getRaidTop,
  raidTopic,
} from './raid'

beforeEach(() => vi.clearAllMocks())

describe('raid api', () => {
  it('latest', async () => {
    await getLatestRaid()
    expect(client.getJson).toHaveBeenCalledWith('/v1/raid/latest', {
      fresh: false,
    })
    await getLatestRaid({ fresh: true })
    expect(client.getJson).toHaveBeenLastCalledWith('/v1/raid/latest', {
      fresh: true,
    })
  })
  it('boss and leaderboard', async () => {
    await getBoss('b 1')
    expect(client.getJson).toHaveBeenLastCalledWith('/v1/boss/b%201')
    await getRaidTop('e1')
    expect(client.getJson).toHaveBeenLastCalledWith(
      '/v1/event/e1/leaderboard/top?limit=10'
    )
    await getRaidTop('e1', 3)
    expect(client.getJson).toHaveBeenLastCalledWith(
      '/v1/event/e1/leaderboard/top?limit=3'
    )
    await getMyRaidRank('e1')
    expect(client.getJson).toHaveBeenLastCalledWith(
      '/v1/event/e1/leaderboard/me',
      { fresh: true }
    )
  })
  it('rewards: preview, my choices, choose', async () => {
    await getRaidRewards('e1')
    expect(client.getJson).toHaveBeenLastCalledWith('/v1/event/e1/raid-rewards')
    await getMyRaidChoices('e1')
    expect(client.getJson).toHaveBeenLastCalledWith(
      '/v1/event/e1/raid-rewards/my-choices',
      { fresh: true }
    )
    await chooseRaidReward('e1', { groupId: 'g1', rewardIds: ['r1'] })
    expect(client.postJson).toHaveBeenCalledWith(
      '/v1/event/e1/raid-rewards/choose',
      { groupId: 'g1', rewardIds: ['r1'] }
    )
  })
  it('live topic', () => {
    expect(raidTopic('e1')).toBe('/all/raid/e1')
  })
})

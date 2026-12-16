import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import {
  automaticRewards,
  autoGrantedOptions,
  buildPickerGroups,
  chooseErrorInfo,
  claimWindow,
  describeReward,
  togglePick,
  validPicks,
} from './raidRewards'

const opt = (id, over = {}) => ({
  id,
  rewardType: 'XP',
  amount: 100,
  minContributionScore: 0,
  isDefault: false,
  ...over,
})
const NOW = Date.parse('2026-12-17T10:00:00Z')
const apiErr = (status, errorCode) => new ApiError('x', status, errorCode)

describe('describeReward', () => {
  it.each([
    [
      { rewardType: 'XP', amount: 1500 },
      { icon: 'xp', name: '1,500 XP' },
    ],
    [
      { rewardType: 'FAHHCOIN', amount: 250 },
      { icon: 'coin', name: '250 Fahhcoins' },
    ],
    [
      { rewardType: 'STORE_ITEM', amount: 1, storeItemName: 'Frost Cape' },
      { icon: 'item', name: 'Frost Cape' },
    ],
    [
      { rewardType: 'STORE_ITEM', amount: 3, storeItemName: 'Boost' },
      { icon: 'item', name: 'Boost ×3' },
    ],
    [
      { rewardType: 'HERO', heroName: 'Nova' },
      { icon: 'hero', name: 'Nova' },
    ],
  ])('%j', (o, out) => expect(describeReward(o)).toEqual(out))
  it('missing names never show "undefined"', () => {
    expect(describeReward({ rewardType: 'STORE_ITEM' }).name).toBe('Shop item')
    expect(describeReward({ rewardType: 'HERO' }).name).toBe('New hero')
    expect(describeReward({ rewardType: 'WHAT' }).name).toBe('Reward')
    expect(describeReward(null).name).toBe('Reward')
  })
})

describe('buildPickerGroups: locked options', () => {
  // GET /raid-rewards: { rewards, choiceGroups, claimWindowHours }
  const resp = {
    rewards: [opt('auto', { amount: 50 })],
    claimWindowHours: 24,
    choiceGroups: [
      {
        groupId: 'g1',
        label: 'Pick one',
        maxPicks: 1,
        claimDeadline: '2026-12-18T10:00:00Z',
        options: [
          opt('a'),
          opt('b', { minContributionScore: 50 }),
          opt('c', {
            minContributionScore: 200,
            rewardType: 'HERO',
            heroName: 'Nova',
          }),
        ],
      },
    ],
  }
  const mine = [
    {
      groupId: 'g1',
      label: 'Pick one',
      maxPicks: 1,
      claimDeadline: '2026-12-18T10:00:00Z',
      options: [opt('a'), opt('b', { minContributionScore: 50 })],
    },
  ]
  it('an option I do not qualify for is locked and says how much damage it needs', () => {
    const [g] = buildPickerGroups(mine, resp, 60)
    expect(g.options.map((o) => [o.id, o.locked])).toEqual([
      ['a', false],
      ['b', false],
      ['c', true],
    ])
    expect(g.options[2].neededText).toBe('200.0 dmg needed')
  })
  it('compares minContributionScore with myDamage, even for an option my-choices lists', () => {
    const [g] = buildPickerGroups(mine, resp, 10)
    const b = g.options.find((o) => o.id === 'b')
    expect(b.locked).toBe(true)
    expect(b.neededText).toBe('50.0 dmg needed')
  })
  it('equal damage qualifies; a missing score counts as 0', () => {
    const [g] = buildPickerGroups(mine, resp, 50)
    expect(g.options.find((o) => o.id === 'b').locked).toBe(false)
    const noScore = { amount: 1, rewardType: 'XP', id: 'n' }
    const [h] = buildPickerGroups(
      [{ groupId: 'g', options: [noScore] }],
      { choiceGroups: [] },
      0
    )
    expect(h.options[0].locked).toBe(false)
  })
  it('without /raid-rewards it still shows the options I have', () => {
    const [g] = buildPickerGroups(mine, null, 60)
    expect(g.options).toHaveLength(2)
    expect(buildPickerGroups(mine, {}, 60)[0].options).toHaveLength(2)
  })
  it('groups come from my-choices ONLY, never from choiceGroups or rewards', () => {
    expect(buildPickerGroups([], resp, 60)).toEqual([])
    expect(buildPickerGroups(null, null, 0)).toEqual([])
    // A choice group I have no pending choice for is not a picker group.
    const ids = buildPickerGroups(mine, resp, 60).map((g) => g.groupId)
    expect(ids).toEqual(['g1'])
    const other = {
      ...resp,
      choiceGroups: [
        ...resp.choiceGroups,
        { groupId: 'g2', maxPicks: 1, options: [opt('z')] },
      ],
    }
    expect(buildPickerGroups(mine, other, 60)).toHaveLength(1)
  })
  it('keeps the group facts; maxPicks is at least 1', () => {
    const [g] = buildPickerGroups([{ groupId: 'x', options: [] }], {}, 0)
    expect(g).toMatchObject({
      groupId: 'x',
      maxPicks: 1,
      label: 'Choose your reward',
    })
  })
})

describe('claimWindow', () => {
  it('open with the time left, then closed at the deadline', () => {
    expect(claimWindow({ claimDeadline: '2026-12-17T10:30:00Z' }, NOW)).toEqual(
      { state: 'open', msLeft: 1800000 }
    )
    expect(claimWindow({ claimDeadline: '2026-12-17T10:00:00Z' }, NOW)).toEqual(
      { state: 'closed', msLeft: 0 }
    )
    expect(
      claimWindow({ claimDeadline: '2026-12-16T10:00:00Z' }, NOW).state
    ).toBe('closed')
  })
  it('no / invalid deadline is open without a countdown', () => {
    expect(claimWindow({}, NOW)).toEqual({ state: 'open', msLeft: null })
    expect(claimWindow({ claimDeadline: 'soon' }, NOW).state).toBe('open')
  })
})

describe('picks', () => {
  const group = {
    maxPicks: 2,
    options: [
      { id: 'a', locked: false },
      { id: 'b', locked: false },
      { id: 'c', locked: false },
      { id: 'z', locked: true },
    ],
  }
  it('1..maxPicks of unlocked options', () => {
    expect(validPicks(group, [])).toBe(false)
    expect(validPicks(group, ['a'])).toBe(true)
    expect(validPicks(group, ['a', 'b'])).toBe(true)
    expect(validPicks(group, ['a', 'b', 'c'])).toBe(false)
    expect(validPicks(group, ['z'])).toBe(false)
    expect(validPicks(group, ['nope'])).toBe(false)
    expect(validPicks(group, ['a', 'a'])).toBe(false)
  })
  it('toggling adds, removes, and stops at maxPicks', () => {
    let p = []
    p = togglePick(group, p, 'a')
    p = togglePick(group, p, 'b')
    expect(p).toEqual(['a', 'b'])
    expect(togglePick(group, p, 'c')).toEqual(['a', 'b'])
    expect(togglePick(group, p, 'a')).toEqual(['b'])
  })
  it('a locked or unknown option can never be picked', () => {
    expect(togglePick(group, [], 'z')).toEqual([])
    expect(togglePick(group, [], 'nope')).toEqual([])
  })
  it('with one pick, tapping another replaces it', () => {
    const one = { ...group, maxPicks: 1 }
    expect(togglePick(one, ['a'], 'b')).toEqual(['b'])
    expect(togglePick(one, ['a'], 'a')).toEqual([])
  })
})

describe('automatic rewards (the `rewards` list only)', () => {
  const resp = {
    rewards: [
      opt('x', { rewardType: 'FAHHCOIN', amount: 50 }),
      opt('y', { amount: 300, minContributionScore: 20 }),
      opt('h', {
        rewardType: 'HERO',
        heroName: 'Nova',
        minContributionScore: 99,
      }),
    ],
    // A group that LOOKS automatic (maxPicks 0, or as many picks as options)
    // must never leak into the automatic list.
    choiceGroups: [
      { groupId: 'zero', maxPicks: 0, options: [opt('g0')] },
      { groupId: 'all', maxPicks: 2, options: [opt('g1'), opt('g2')] },
    ],
  }
  it('lists every reward; eligible ones open, the rest locked with the damage needed', () => {
    const out = automaticRewards(resp, 30)
    expect(out.map((r) => [r.id, r.locked])).toEqual([
      ['x', false],
      ['y', false],
      ['h', true],
    ])
    expect(out[2].neededText).toBe('99.0 dmg needed')
    expect(out[0]).toMatchObject({ icon: 'coin', name: '50 Fahhcoins' })
  })
  it('eligible means myDamage >= minContributionScore (equal qualifies, missing = 0)', () => {
    expect(automaticRewards(resp, 20).find((r) => r.id === 'y').locked).toBe(
      false
    )
    expect(automaticRewards(resp, 19.9).find((r) => r.id === 'y').locked).toBe(
      true
    )
    expect(automaticRewards(resp, 0).find((r) => r.id === 'x').locked).toBe(
      false
    )
    expect(automaticRewards(resp, 99).find((r) => r.id === 'h').locked).toBe(
      false
    )
  })
  it('never derives anything from choiceGroups / maxPicks', () => {
    const ids = automaticRewards(resp, 1000).map((r) => r.id)
    expect(ids).toEqual(['x', 'y', 'h'])
    expect(automaticRewards({ choiceGroups: resp.choiceGroups }, 1000)).toEqual(
      []
    )
  })
  it('no / empty / old-shaped answers give nothing', () => {
    expect(automaticRewards(null, 10)).toEqual([])
    expect(automaticRewards({}, 10)).toEqual([])
    expect(
      automaticRewards([{ groupId: 'a', maxPicks: 0, options: [opt('q')] }], 10)
    ).toEqual([])
  })
})

describe('the auto-granted default after the deadline', () => {
  it('the default option is what the server granted', () => {
    const [g] = buildPickerGroups(
      [
        {
          groupId: 'g',
          maxPicks: 1,
          options: [opt('a'), opt('b', { isDefault: true })],
        },
      ],
      {},
      0
    )
    expect(autoGrantedOptions(g).map((o) => o.id)).toEqual(['b'])
  })
})

describe('chooseErrorInfo', () => {
  it('a lost connection is the ONLY retryable failure', () => {
    const net = chooseErrorInfo(apiErr(0, null))
    expect(net).toMatchObject({ kind: 'network', retry: true })
    for (const code of [
      'RAID_CHOICE_ALREADY_RESOLVED',
      'RAID_CHOICE_WINDOW_CLOSED',
      'RAID_CHOICE_INVALID_PICKS',
      'RAID_CHOICE_NOT_FOUND',
    ]) {
      expect(chooseErrorInfo(apiErr(400, code)).retry).toBe(false)
    }
    expect(chooseErrorInfo(apiErr(500, null)).retry).toBe(false)
    expect(chooseErrorInfo(new Error('x')).retry).toBe(false)
  })
  it.each([
    ['RAID_CHOICE_ALREADY_RESOLVED', 'resolved', true, /already claimed/i],
    [
      'RAID_CHOICE_WINDOW_CLOSED',
      'closed',
      true,
      /default reward was granted automatically/i,
    ],
    ['RAID_CHOICE_INVALID_PICKS', 'invalid', false, /choose again/i],
    ['RAID_CHOICE_NOT_FOUND', 'missing', true, /no longer available/i],
  ])('%s', (code, kind, final, text) => {
    const info = chooseErrorInfo(apiErr(409, code))
    expect(info.kind).toBe(kind)
    expect(info.final).toBe(final)
    expect(info.text).toMatch(text)
    expect(info.text).not.toContain(code)
  })
})

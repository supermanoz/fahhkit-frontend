import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import {
  RAID_ADMIN_ERROR_CODES,
  blankReward,
  blankRewardsForm,
  buildRewardsPayload,
  canCancelRaid,
  cancelNeedsTypedName,
  fightersNeeded,
  isRaidCancelled,
  typedNameMatches,
  raidAdminErrorMessage,
  raidChecklist,
  rewardsFormFrom,
  rewardsLocked,
  suggestTargetScore,
  targetScoreWarning,
  validatePortraitFile,
  validateRewards,
} from './raidAdmin'
import { resolveFileUrl } from '../api/client'

const xp = (o = {}) => ({
  ...blankReward(),
  rewardType: 'XP',
  amount: '100',
  ...o,
})
const group = (o = {}) => ({
  label: 'Pick one',
  maxPicks: '1',
  options: [
    xp({ isDefault: true }),
    xp({ rewardType: 'FAHHCOIN', amount: '5' }),
  ],
  ...o,
})
const form = (o = {}) => ({ ...blankRewardsForm(), ...o })

describe('targetScore guidance', () => {
  it('fighters x 25', () => {
    expect(suggestTargetScore(200)).toBe(5000)
    expect(suggestTargetScore('')).toBeNull()
    expect(fightersNeeded(5000)).toBe(200)
  })
  it('warns only above 20,000', () => {
    expect(targetScoreWarning(20000)).toBeNull()
    expect(targetScoreWarning(5000)).toBeNull()
    expect(targetScoreWarning('')).toBeNull()
    expect(targetScoreWarning(20001)).toMatch(/20,000/)
  })
})

describe('validateRewards', () => {
  it('an empty form is valid', () => {
    expect(validateRewards(form()).ok).toBe(true)
  })
  it('a choice group needs at least 2 options', () => {
    const g = group({ options: [xp({ isDefault: true })] })
    const r = validateRewards(form({ choiceGroups: [g] }))
    expect(r.ok).toBe(false)
    expect(r.errors[0].message).toMatch(/at least 2 options/)
  })
  it('a valid group passes', () => {
    expect(validateRewards(form({ choiceGroups: [group()] })).ok).toBe(true)
  })
  it('max picks cannot exceed the options', () => {
    const r = validateRewards(
      form({ choiceGroups: [group({ maxPicks: '3' })] })
    )
    expect(
      r.errors.some((e) => /more than the number of options/.test(e.message))
    ).toBe(true)
  })
  it('XP / FAHHCOIN need an amount above 0', () => {
    for (const rewardType of ['XP', 'FAHHCOIN']) {
      for (const amount of ['', '0', '-3']) {
        const r = validateRewards(
          form({ rewards: [xp({ rewardType, amount })] })
        )
        expect(r.ok).toBe(false)
        expect(r.errors[0].path).toBe('rewards.0')
      }
    }
  })
  it('STORE_ITEM needs an item, HERO needs a hero', () => {
    const noItem = { ...blankReward(), rewardType: 'STORE_ITEM' }
    const noHero = { ...blankReward(), rewardType: 'HERO' }
    expect(validateRewards(form({ rewards: [noItem] })).ok).toBe(false)
    expect(validateRewards(form({ rewards: [noHero] })).ok).toBe(false)
    expect(
      validateRewards(
        form({
          rewards: [
            { ...noItem, storeItemId: 's1' },
            { ...noHero, heroId: 'h1' },
          ],
        })
      ).ok
    ).toBe(true)
  })
  it('the damage threshold is 0-45', () => {
    const ok = (v) =>
      validateRewards(form({ rewards: [xp({ minContributionScore: v })] })).ok
    expect(ok('0')).toBe(true)
    expect(ok('45')).toBe(true)
    expect(ok('46')).toBe(false)
    expect(ok('-1')).toBe(false)
    expect(ok('abc')).toBe(false)
  })
  describe('with a claim window every group needs 1..maxPicks defaults', () => {
    const withWindow = (g) =>
      validateRewards(form({ claimWindowHours: '48', choiceGroups: [g] }))
    it('zero defaults fails', () => {
      const g = group({ options: [xp(), xp()] })
      const r = withWindow(g)
      expect(r.ok).toBe(false)
      expect(r.errors[0].message).toMatch(/default/)
    })
    it('one default with maxPicks 1 passes', () => {
      expect(withWindow(group()).ok).toBe(true)
    })
    it('more defaults than maxPicks fails', () => {
      const g = group({
        options: [xp({ isDefault: true }), xp({ isDefault: true })],
      })
      expect(withWindow(g).ok).toBe(false)
    })
    it('two defaults with maxPicks 2 passes', () => {
      const g = group({
        maxPicks: '2',
        options: [xp({ isDefault: true }), xp({ isDefault: true }), xp()],
      })
      expect(withWindow(g).ok).toBe(true)
    })
    it('without a window defaults are not required', () => {
      const g = group({ options: [xp(), xp()] })
      expect(validateRewards(form({ choiceGroups: [g] })).ok).toBe(true)
    })
  })
  it('a bad claim window is rejected', () => {
    expect(validateRewards(form({ claimWindowHours: '0' })).ok).toBe(false)
    expect(validateRewards(form({ claimWindowHours: '1.5' })).ok).toBe(false)
  })
  it('a group needs a label', () => {
    expect(
      validateRewards(form({ choiceGroups: [group({ label: ' ' })] })).ok
    ).toBe(false)
  })
})

describe('buildRewardsPayload / rewardsFormFrom', () => {
  it('sends numbers and only the fields each type uses', () => {
    const body = buildRewardsPayload(
      form({
        rewards: [
          xp({ amount: '250', minContributionScore: '10', isDefault: true }),
        ],
        choiceGroups: [group({ label: ' Pick ' })],
        claimWindowHours: '72',
      })
    )
    expect(body.rewards).toEqual([
      {
        rewardType: 'XP',
        amount: 250,
        minContributionScore: 10,
        isDefault: false,
      },
    ])
    expect(body.choiceGroups[0].label).toBe('Pick')
    expect(body.choiceGroups[0].maxPicks).toBe(1)
    expect(body.choiceGroups[0].options[0]).toEqual({
      rewardType: 'XP',
      amount: 100,
      minContributionScore: 0,
      isDefault: true,
    })
    expect(body.claimWindowHours).toBe(72)
  })
  it('omits the claim window when empty and sends hero / item ids', () => {
    const body = buildRewardsPayload(
      form({
        rewards: [
          { ...blankReward(), rewardType: 'HERO', heroId: 'h1' },
          { ...blankReward(), rewardType: 'STORE_ITEM', storeItemId: 's1' },
        ],
      })
    )
    expect('claimWindowHours' in body).toBe(false)
    expect(body.rewards[0]).toMatchObject({ rewardType: 'HERO', heroId: 'h1' })
    expect(body.rewards[1]).toMatchObject({
      rewardType: 'STORE_ITEM',
      storeItemId: 's1',
    })
  })
  it('round-trips what the server returned', () => {
    const resp = {
      rewards: [
        { rewardType: 'FAHHCOIN', amount: 20, minContributionScore: 5 },
      ],
      choiceGroups: [
        {
          label: 'G',
          maxPicks: 1,
          options: [
            { rewardType: 'XP', amount: 1, isDefault: true },
            { rewardType: 'XP', amount: 2 },
          ],
        },
      ],
      claimWindowHours: 24,
    }
    const f = rewardsFormFrom(resp)
    expect(validateRewards(f).ok).toBe(true)
    expect(buildRewardsPayload(f).claimWindowHours).toBe(24)
  })
})

describe('raidChecklist (publish switch)', () => {
  const NOW = Date.parse('2030-01-01T00:00:00')
  const good = {
    form: { bossId: 'b1', date: '2030-02-01T10:00', targetScore: '5000' },
    boss: { id: 'b1', active: true },
    rewards: { rewards: [{ rewardType: 'XP', amount: 5 }], choiceGroups: [] },
    now: NOW,
  }
  it('all green when everything is in place', () => {
    const c = raidChecklist(good)
    expect(c.allGreen).toBe(true)
    expect(c.items).toHaveLength(4)
  })
  it.each([
    [
      'no boss linked',
      { form: { ...good.form, bossId: '' }, boss: null },
      'boss',
    ],
    ['boss inactive', { boss: { id: 'b1', active: false } }, 'boss'],
    [
      'date in the past',
      { form: { ...good.form, date: '2029-12-31T10:00' } },
      'date',
    ],
    ['no date', { form: { ...good.form, date: '' } }, 'date'],
    ['no targetScore', { form: { ...good.form, targetScore: '' } }, 'target'],
    ['targetScore 0', { form: { ...good.form, targetScore: '0' } }, 'target'],
    ['no rewards', { rewards: { rewards: [], choiceGroups: [] } }, 'rewards'],
    ['rewards never loaded', { rewards: null }, 'rewards'],
  ])('%s blocks publishing', (_n, patch, key) => {
    const c = raidChecklist({ ...good, ...patch })
    expect(c.allGreen).toBe(false)
    expect(c.items.find((i) => i.key === key).ok).toBe(false)
  })
  it('a choice group alone counts as rewards', () => {
    const c = raidChecklist({
      ...good,
      rewards: { rewards: [], choiceGroups: [{}] },
    })
    expect(c.allGreen).toBe(true)
  })
})

describe('rewardsLocked', () => {
  it('locks once the boss is defeated', () => {
    expect(rewardsLocked({ raidDefeatedAt: '2030-01-01T00:00:00Z' })).toBe(true)
    expect(rewardsLocked({ raidDefeatedAt: null })).toBe(false)
    expect(rewardsLocked(null)).toBe(false)
  })
})

describe('raidAdminErrorMessage', () => {
  it.each(RAID_ADMIN_ERROR_CODES)(
    '%s has a plain message, not the raw code',
    (code) => {
      const m = raidAdminErrorMessage(new ApiError('boom', 400, code))
      expect(m).not.toContain(code)
      expect(m.length).toBeGreaterThan(20)
    }
  )
  it('covers every code the backend can send', () => {
    expect([...RAID_ADMIN_ERROR_CODES].sort()).toEqual(
      [
        'BOSS_ONLY_FOR_RAID',
        'EVENT_ALREADY_CANCELLED',
        'EVENT_NON_EXISTENT',
        'EMPTY_FILE',
        'FILE_TOO_LARGE',
        'INVALID_FILE_TYPE',
        'RAID_ALREADY_DEFEATED',
        'RAID_CHOICE_DEFAULT_INVALID',
        'RAID_CHOICE_GROUP_INVALID',
        'RAID_REWARDS_LOCKED',
        'RAID_REWARD_INVALID',
        'RAID_TARGET_SCORE_REQUIRED',
      ].sort()
    )
  })
  it('falls back to the server message, offline, or the default', () => {
    expect(raidAdminErrorMessage(new ApiError('Nope', 400, 'OTHER'))).toBe(
      'Nope'
    )
    expect(raidAdminErrorMessage(new ApiError('x', 0))).toMatch(/connection/i)
    expect(raidAdminErrorMessage(new Error('x'))).toMatch(/went wrong/)
  })
})

describe('validatePortraitFile', () => {
  const f = (type, size) => ({ type, size, name: 'a' })
  it('accepts png / webp / jpg up to 3 MB', () => {
    for (const t of ['image/png', 'image/webp', 'image/jpeg']) {
      expect(validatePortraitFile(f(t, 1000))).toBeNull()
    }
    expect(validatePortraitFile(f('image/png', 3 * 1024 * 1024))).toBeNull()
  })
  it('rejects other types, over 3 MB, empty and none', () => {
    expect(validatePortraitFile(f('image/gif', 10))).toMatch(/PNG, WebP or JPG/)
    expect(validatePortraitFile(f('application/pdf', 10))).toMatch(/PNG/)
    expect(validatePortraitFile(f('image/png', 3 * 1024 * 1024 + 1))).toMatch(
      /3 MB/
    )
    expect(validatePortraitFile(f('image/png', 0))).toMatch(/empty/)
    expect(validatePortraitFile(null)).toMatch(/Choose/)
  })
})

describe('portrait upload errors', () => {
  it.each(['FILE_TOO_LARGE', 'INVALID_FILE_TYPE', 'EMPTY_FILE'])(
    '%s',
    (code) => {
      const m = raidAdminErrorMessage(new ApiError('raw', 400, code))
      expect(m).not.toContain(code)
      expect(m).not.toBe('raw')
    }
  )
})

describe('resolveFileUrl shows a stored key and a full URL', () => {
  it('a stored key is placed under the file base', () => {
    const u = resolveFileUrl('upload/boss-1.png')
    expect(u).toMatch(/^https?:\/\/.+\/upload\/boss-1\.png$/)
    expect(resolveFileUrl('/upload/boss-1.png')).toBe(u)
  })
  it('a full URL is left alone', () => {
    expect(resolveFileUrl('https://cdn.example.com/b.webp')).toBe(
      'https://cdn.example.com/b.webp'
    )
  })
  it('nothing gives nothing', () => {
    expect(resolveFileUrl(null)).toBeNull()
    expect(resolveFileUrl('')).toBeNull()
  })
})

describe('cancel raid rules', () => {
  it('only a DRAFT or PUBLISHED raid that is not defeated can be cancelled', () => {
    expect(canCancelRaid({ status: 'DRAFT' })).toBe(true)
    expect(canCancelRaid({ status: 'PUBLISHED' })).toBe(true)
    expect(canCancelRaid({ status: 'CANCELLED' })).toBe(false)
    expect(canCancelRaid({ status: 'COMPLETED' })).toBe(false)
    expect(
      canCancelRaid({ status: 'PUBLISHED', raidDefeatedAt: '2030-01-01' })
    ).toBe(false)
    expect(canCancelRaid(null)).toBe(false)
  })
  it('knows a cancelled raid', () => {
    expect(isRaidCancelled({ status: 'CANCELLED' })).toBe(true)
    expect(isRaidCancelled({ status: 'DRAFT' })).toBe(false)
  })
  it('asks for the name only for a published raid with fighters', () => {
    expect(cancelNeedsTypedName({ status: 'PUBLISHED' }, true)).toBe(true)
    expect(cancelNeedsTypedName({ status: 'PUBLISHED' }, false)).toBe(false)
    expect(cancelNeedsTypedName({ status: 'DRAFT' }, true)).toBe(false)
  })
  it('the typed name must match, ignoring outer spaces', () => {
    expect(typedNameMatches(' Winter raid ', 'Winter raid')).toBe(true)
    expect(typedNameMatches('winter raid', 'Winter raid')).toBe(false)
    expect(typedNameMatches('', '')).toBe(false)
  })
})

describe('raidAdminErrorMessage: image too large', () => {
  it('shows the plain too-large message, not the generic fallback', async () => {
    const { ImageTooLargeError } = await import('./alphaImage')
    expect(raidAdminErrorMessage(new ImageTooLargeError())).toBe(
      'Image is too large, use a smaller or simpler image'
    )
  })
})

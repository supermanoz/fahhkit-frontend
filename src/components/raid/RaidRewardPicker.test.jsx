// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'

const api = vi.hoisted(() => ({
  getMyRaidChoices: vi.fn(),
  getRaidRewards: vi.fn(),
  chooseRaidReward: vi.fn(),
}))
vi.mock('../../api/raid', () => api)

import { ApiError } from '../../api/client'
import RaidRewardPicker from './RaidRewardPicker'

const opt = (id, o = {}) => ({
  id,
  rewardType: 'XP',
  amount: 100,
  minContributionScore: 0,
  isDefault: false,
  ...o,
})
const FUTURE = new Date(Date.now() + 3 * 3600_000).toISOString()
const PAST = new Date(Date.now() - 3600_000).toISOString()
const group = (o = {}) => ({
  groupId: 'g1',
  label: 'Pick one',
  maxPicks: 1,
  claimDeadline: FUTURE,
  options: [
    opt('a', { rewardType: 'XP', amount: 500 }),
    opt('b', { rewardType: 'FAHHCOIN', amount: 200 }),
  ],
  ...o,
})
const raid = { eventId: 'e1', myDamage: 30, boss: { name: 'Wyrm' } }
const apiErr = (status, code) => new ApiError('x', status, code)

// all: the choice groups /raid-rewards lists (it answers
// { rewards, choiceGroups, claimWindowHours }).
function show({ choices = [group()], all = choices, props = {} } = {}) {
  api.getMyRaidChoices.mockResolvedValue(choices)
  api.getRaidRewards.mockResolvedValue({
    rewards: [],
    choiceGroups: all,
    claimWindowHours: 24,
  })
  const onClaimed = vi.fn()
  const onClose = vi.fn()
  render(
    <RaidRewardPicker
      raid={raid}
      onClaimed={onClaimed}
      onClose={onClose}
      {...props}
    />
  )
  return { onClaimed, onClose }
}
const options = () => screen.findAllByTestId('raid-option')
const claim = () => screen.getByTestId('raid-claim')

beforeEach(() => {
  vi.clearAllMocks()
})
afterEach(cleanup)

describe('RaidRewardPicker: states', () => {
  it('loads both lists, shows the group with a deadline countdown', async () => {
    show()
    const opts = await options()
    expect(opts).toHaveLength(2)
    expect(screen.getByText('Pick one')).toBeTruthy()
    expect(screen.getByTestId('raid-group-timer').textContent).toMatch(/2h|3h/)
    expect(api.getMyRaidChoices).toHaveBeenCalledWith('e1')
    expect(api.getRaidRewards).toHaveBeenCalledWith('e1')
  })
  it('type icon + name for every reward type', async () => {
    show({
      choices: [
        group({
          maxPicks: 4,
          options: [
            opt('xp', { rewardType: 'XP', amount: 500 }),
            opt('c', { rewardType: 'FAHHCOIN', amount: 200 }),
            opt('s', {
              rewardType: 'STORE_ITEM',
              storeItemName: 'Frost Cape',
              amount: 1,
            }),
            opt('h', { rewardType: 'HERO', heroName: 'Nova' }),
          ],
        }),
      ],
    })
    const opts = await options()
    const text = opts.map((o) => o.textContent).join('|')
    expect(text).toContain('500 XP')
    expect(text).toContain('200 Fahhcoins')
    expect(text).toContain('Frost Cape')
    expect(text).toContain('Nova')
    expect(opts[0].querySelector('.is-xp')).not.toBeNull()
    expect(opts[1].querySelector('.is-coin')).not.toBeNull()
    expect(opts[2].querySelector('.is-item')).not.toBeNull()
    expect(opts[3].querySelector('.is-hero')).not.toBeNull()
  })
  it('a failed load can be tried again; nothing to choose says so', async () => {
    api.getMyRaidChoices.mockRejectedValueOnce(new Error('x'))
    api.getRaidRewards.mockResolvedValue({ rewards: [], choiceGroups: [] })
    render(<RaidRewardPicker raid={raid} onClose={() => {}} />)
    expect(await screen.findByTestId('raid-picker-error')).toBeTruthy()
    api.getMyRaidChoices.mockResolvedValue([])
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('raid-picker-empty')).toBeTruthy()
  })
  it('a failing /raid-rewards alone does not stop the picker', async () => {
    api.getMyRaidChoices.mockResolvedValue([group()])
    api.getRaidRewards.mockRejectedValue(new Error('x'))
    render(<RaidRewardPicker raid={raid} onClose={() => {}} />)
    expect(await options()).toHaveLength(2)
  })
  it('Close calls onClose', async () => {
    const { onClose } = show()
    await options()
    fireEvent.click(screen.getByTestId('raid-picker-close'))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('RaidRewardPicker: locked options', () => {
  const locked = group({
    options: [
      opt('a'),
      opt('vip', {
        rewardType: 'HERO',
        heroName: 'Nova',
        minContributionScore: 90,
      }),
    ],
  })
  it('shows "X dmg needed" and cannot be picked', async () => {
    show({
      choices: [{ ...locked, options: [locked.options[0]] }],
      all: [locked],
    })
    const opts = await options()
    const vip = opts.find((o) => o.textContent.includes('Nova'))
    expect(vip.disabled).toBe(true)
    expect(within(vip).getByTestId('raid-option-lock').textContent).toBe(
      '90.0 dmg needed'
    )
    fireEvent.click(vip)
    expect(claim().disabled).toBe(true)
  })
})

describe('RaidRewardPicker: picks', () => {
  it('Claim stays disabled until 1..maxPicks are chosen', async () => {
    show()
    const [a, b] = await options()
    expect(claim().disabled).toBe(true)
    fireEvent.click(a)
    expect(claim().disabled).toBe(false)
    fireEvent.click(a)
    expect(claim().disabled).toBe(true)
    fireEvent.click(a)
    fireEvent.click(b) // one pick: replaces
    expect(a.getAttribute('aria-pressed')).toBe('false')
    expect(b.getAttribute('aria-pressed')).toBe('true')
  })
  it('stops at maxPicks when several are allowed', async () => {
    show({
      choices: [
        group({ maxPicks: 2, options: [opt('a'), opt('b'), opt('c')] }),
      ],
    })
    const [a, b, c] = await options()
    fireEvent.click(a)
    fireEvent.click(b)
    fireEvent.click(c)
    expect(c.getAttribute('aria-pressed')).toBe('false')
    expect([a, b].every((o) => o.getAttribute('aria-pressed') === 'true')).toBe(
      true
    )
    expect(claim().disabled).toBe(false)
  })
})

describe('RaidRewardPicker: claiming', () => {
  async function pickAndClaim() {
    const [a] = await options()
    fireEvent.click(a)
    fireEvent.click(claim())
  }
  it('sends {groupId, rewardIds}, then shows it claimed and tells the page', async () => {
    api.chooseRaidReward.mockResolvedValue({})
    const { onClaimed } = show()
    await pickAndClaim()
    await screen.findByTestId('raid-group-done')
    expect(api.chooseRaidReward).toHaveBeenCalledWith('e1', {
      groupId: 'g1',
      rewardIds: ['a'],
    })
    expect(onClaimed).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('raid-claim')).toBeNull()
  })
  it('a second tap while claiming sends once', async () => {
    let done
    api.chooseRaidReward.mockReturnValue(new Promise((r) => (done = r)))
    show()
    await pickAndClaim()
    fireEvent.click(claim())
    fireEvent.click(claim())
    expect(api.chooseRaidReward).toHaveBeenCalledTimes(1)
    done({})
    await screen.findByTestId('raid-group-done')
  })
  it('RAID_CHOICE_ALREADY_RESOLVED: inline message, no retry, page refreshes', async () => {
    api.chooseRaidReward.mockRejectedValue(
      apiErr(409, 'RAID_CHOICE_ALREADY_RESOLVED')
    )
    const { onClaimed } = show()
    await pickAndClaim()
    expect((await screen.findByTestId('raid-group-done')).textContent).toMatch(
      /already claimed/i
    )
    expect(screen.queryByTestId('raid-claim')).toBeNull()
    expect(onClaimed).toHaveBeenCalled()
  })
  it('RAID_CHOICE_WINDOW_CLOSED: the default reward was granted automatically', async () => {
    api.chooseRaidReward.mockRejectedValue(
      apiErr(400, 'RAID_CHOICE_WINDOW_CLOSED')
    )
    show({
      choices: [
        group({
          options: [opt('a'), opt('b', { isDefault: true, amount: 25 })],
        }),
      ],
    })
    await pickAndClaim()
    const note = await screen.findByTestId('raid-group-auto')
    expect(note.textContent).toMatch(
      /default reward was granted automatically/i
    )
    expect(note.textContent).toContain('25 XP')
    expect(screen.queryByTestId('raid-claim')).toBeNull()
  })
  it('RAID_CHOICE_INVALID_PICKS: message, can choose again, no auto-retry', async () => {
    api.chooseRaidReward.mockRejectedValue(
      apiErr(400, 'RAID_CHOICE_INVALID_PICKS')
    )
    show()
    await pickAndClaim()
    expect((await screen.findByTestId('raid-group-error')).textContent).toMatch(
      /choose again/i
    )
    expect(claim().textContent).toBe('Claim') // not "Try again"
    expect(api.chooseRaidReward).toHaveBeenCalledTimes(1)
  })
  it('RAID_CHOICE_NOT_FOUND: message, claiming is over', async () => {
    api.chooseRaidReward.mockRejectedValue(apiErr(404, 'RAID_CHOICE_NOT_FOUND'))
    show()
    await pickAndClaim()
    expect((await screen.findByTestId('raid-group-error')).textContent).toMatch(
      /no longer available/i
    )
    expect(screen.queryByTestId('raid-claim')).toBeNull()
  })
  it('only a network error offers "Try again" - and it keeps the pick', async () => {
    api.chooseRaidReward
      .mockRejectedValueOnce(apiErr(0, null))
      .mockResolvedValue({})
    show()
    await pickAndClaim()
    expect((await screen.findByTestId('raid-group-error')).textContent).toMatch(
      /no connection/i
    )
    expect(claim().textContent).toBe('Try again')
    expect(claim().disabled).toBe(false)
    fireEvent.click(claim())
    await screen.findByTestId('raid-group-done')
    expect(api.chooseRaidReward).toHaveBeenCalledTimes(2)
    expect(api.chooseRaidReward.mock.calls[1][1].rewardIds).toEqual(['a'])
  })
  it('a server error is shown but not marked retryable', async () => {
    api.chooseRaidReward.mockRejectedValue(apiErr(500, null))
    show()
    await pickAndClaim()
    await screen.findByTestId('raid-group-error')
    expect(claim().textContent).toBe('Claim')
  })
})

describe('RaidRewardPicker: after the deadline', () => {
  it('shows "default reward was granted automatically" and nothing can be claimed', async () => {
    show({
      choices: [
        group({
          claimDeadline: PAST,
          options: [
            opt('a', { amount: 10 }),
            opt('b', { isDefault: true, rewardType: 'FAHHCOIN', amount: 75 }),
          ],
        }),
      ],
    })
    const note = await screen.findByTestId('raid-group-auto')
    expect(note.textContent).toMatch(
      /default reward was granted automatically/i
    )
    expect(note.textContent).toContain('75 Fahhcoins')
    expect(screen.queryByTestId('raid-claim')).toBeNull()
    expect(screen.queryByTestId('raid-group-timer')).toBeNull()
    const opts = await options()
    expect(opts.every((o) => o.disabled)).toBe(true)
    expect(api.chooseRaidReward).not.toHaveBeenCalled()
  })
  it('several groups are independent', async () => {
    show({
      choices: [
        group({ groupId: 'g1' }),
        group({ groupId: 'g2', label: 'Late', claimDeadline: PAST }),
      ],
    })
    await options()
    expect(screen.getAllByTestId('raid-group')).toHaveLength(2)
    expect(screen.getAllByTestId('raid-claim')).toHaveLength(1)
    expect(screen.getAllByTestId('raid-group-auto')).toHaveLength(1)
  })
})

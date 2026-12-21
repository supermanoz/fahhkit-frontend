// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const api = vi.hoisted(() => ({
  findBosses: vi.fn(),
  createBoss: vi.fn(),
  updateBoss: vi.fn(),
  uploadBossPortrait: vi.fn(),
  cancelRaidEvent: vi.fn(),
  findStaffEvents: vi.fn(),
  getEventDetail: vi.fn(),
  saveRaidEvent: vi.fn(),
  updateRaidEvent: vi.fn(),
  setEventStatus: vi.fn(),
  getRaidRewardsAdmin: vi.fn(),
  setRaidRewards: vi.fn(),
}))
vi.mock('../api/raidAdmin', () => api)
const raidApi = vi.hoisted(() => ({ getRaidTop: vi.fn() }))
vi.mock('../api/raid', () => raidApi)
vi.mock('../api/store', () => ({
  findHeroes: vi
    .fn()
    .mockResolvedValue({ content: [{ id: 'h1', name: 'Hero One' }] }),
  getStoreCatalog: vi
    .fn()
    .mockResolvedValue({ content: [{ id: 's1', name: 'Crown' }] }),
}))
const userState = vi.hoisted(() => ({
  user: { userType: 'ADMIN' },
  loading: false,
}))
vi.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => userState }))
vi.mock('../components/Navbar', () => ({ default: () => null }))
vi.mock('../components/Footer', () => ({ default: () => null }))

import RaidManagerPage from './RaidManagerPage'
import { ApiError } from '../api/client'

const future = '2099-01-01T10:00:00'
const raidEvent = (o = {}) => ({
  id: 'e1',
  name: 'Winter raid',
  type: 'RAID',
  status: 'DRAFT',
  date: future,
  targetScore: 5000,
  bossId: 'b1',
  entryFee: 0,
  ...o,
})
const rewards = {
  rewards: [{ rewardType: 'XP', amount: 50, minContributionScore: 0 }],
  choiceGroups: [],
}

async function open(
  event = raidEvent(),
  rw = rewards,
  boss = { id: 'b1', name: 'Frostfang', active: true }
) {
  api.findBosses.mockResolvedValue({
    content: [boss],
  })
  api.findStaffEvents.mockResolvedValue({
    content: [event, { id: 'x', type: 'ENDURANCE', name: 'Run' }],
  })
  api.getEventDetail.mockResolvedValue(event)
  api.getRaidRewardsAdmin.mockResolvedValue(rw)
  render(
    <MemoryRouter>
      <RaidManagerPage />
    </MemoryRouter>
  )
  const select = await screen.findByLabelText('Existing raids')
  await waitFor(() => expect(select.querySelectorAll('option').length).toBe(2))
  fireEvent.change(select, { target: { value: 'e1' } })
  await screen.findByTestId('check-boss')
  await waitFor(() =>
    expect(screen.getByLabelText('Boss')).toHaveProperty('value', 'b1')
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  raidApi.getRaidTop.mockResolvedValue([])
  userState.user = { userType: 'ADMIN' }
  userState.loading = false
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(cleanup)

const png = (size = 1000, type = 'image/png', name = 'boss.png') => {
  const f = new File([new Uint8Array(1)], name, { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}
async function openBosses(list = []) {
  api.findBosses.mockResolvedValue({ content: list })
  api.findStaffEvents.mockResolvedValue({ content: [] })
  render(
    <MemoryRouter>
      <RaidManagerPage />
    </MemoryRouter>
  )
  await screen.findByLabelText('Existing bosses')
  await waitFor(() => expect(api.findBosses).toHaveBeenCalled())
}
const pickFile = (f) =>
  fireEvent.change(screen.getByLabelText(/photo/i, { selector: 'input' }), {
    target: { files: [f] },
  })

describe('Boss photo upload', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
  })

  it('creates the boss without a portrait first, then uploads the photo to it', async () => {
    await openBosses()
    api.createBoss.mockResolvedValue({ id: 'nb1' })
    api.uploadBossPortrait.mockResolvedValue({
      id: 'nb1',
      portraitUrl: 'upload/x.png',
    })
    fireEvent.change(document.getElementById('boss-name'), {
      target: { value: 'Yeti' },
    })
    const file = png()
    pickFile(file)
    expect(
      (await screen.findByAltText('Boss portrait preview')).getAttribute('src')
    ).toBe('blob:preview')
    fireEvent.click(screen.getByRole('button', { name: 'Create boss' }))
    await waitFor(() =>
      expect(api.uploadBossPortrait).toHaveBeenCalledWith('nb1', file)
    )
    expect(api.createBoss.mock.calls[0][0].portraitUrl).toBeUndefined()
    expect(api.createBoss.mock.invocationCallOrder[0]).toBeLessThan(
      api.uploadBossPortrait.mock.invocationCallOrder[0]
    )
  })

  it('no photo picked: nothing is uploaded', async () => {
    await openBosses()
    api.createBoss.mockResolvedValue({ id: 'nb1' })
    fireEvent.change(document.getElementById('boss-name'), {
      target: { value: 'Yeti' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create boss' }))
    await waitFor(() => expect(api.createBoss).toHaveBeenCalled())
    expect(api.uploadBossPortrait).not.toHaveBeenCalled()
  })

  it('a wrong type or an over-3 MB file is refused before any request', async () => {
    await openBosses()
    pickFile(png(10, 'image/gif', 'a.gif'))
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /PNG, WebP or JPG/
    )
    pickFile(png(4 * 1024 * 1024))
    expect((await screen.findByRole('alert')).textContent).toMatch(/3 MB/)
    expect(screen.queryByText(/uploads when you save/)).toBeNull()
    expect(api.uploadBossPortrait).not.toHaveBeenCalled()
  })

  it('shows a disabled "Uploading photo..." state while it uploads', async () => {
    await openBosses()
    api.createBoss.mockResolvedValue({ id: 'nb1' })
    let done
    api.uploadBossPortrait.mockReturnValue(new Promise((r) => (done = r)))
    fireEvent.change(document.getElementById('boss-name'), {
      target: { value: 'Yeti' },
    })
    pickFile(png())
    fireEvent.click(screen.getByRole('button', { name: 'Create boss' }))
    const btn = await screen.findByRole('button', {
      name: 'Uploading photo...',
    })
    expect(btn.disabled).toBe(true)
    done({})
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Create boss' }).disabled).toBe(
        false
      )
    )
  })

  it.each([
    ['FILE_TOO_LARGE', /over 3 MB/],
    ['INVALID_FILE_TYPE', /PNG, WebP or JPG/],
    ['EMPTY_FILE', /empty/],
  ])(
    'the server saying %s reads clearly, and the saved boss stays selected',
    async (code, re) => {
      await openBosses()
      api.createBoss.mockResolvedValue({ id: 'nb1' })
      api.findBosses.mockResolvedValue({
        content: [{ id: 'nb1', name: 'Yeti', active: true }],
      })
      api.uploadBossPortrait.mockRejectedValue(new ApiError('raw', 400, code))
      fireEvent.change(document.getElementById('boss-name'), {
        target: { value: 'Yeti' },
      })
      pickFile(png())
      fireEvent.click(screen.getByRole('button', { name: 'Create boss' }))
      const msg = await screen.findByText(
        /boss was saved, but the photo did not upload/
      )
      expect(msg.textContent).toMatch(re)
      expect(msg.textContent).not.toContain(code)
      await waitFor(() =>
        expect(screen.getByLabelText('Existing bosses').value).toBe('nb1')
      )
    }
  )

  it('editing: "Change photo" re-uploads, and an unchanged URL is not re-sent', async () => {
    await openBosses([
      { id: 'b1', name: 'Frost', active: true, portraitUrl: 'upload/old.png' },
    ])
    api.updateBoss.mockResolvedValue({})
    api.uploadBossPortrait.mockResolvedValue({})
    fireEvent.change(screen.getByLabelText('Existing bosses'), {
      target: { value: 'b1' },
    })
    expect(screen.getByText('Change photo')).toBeTruthy()
    expect(
      screen.getByAltText('Boss portrait preview').getAttribute('src')
    ).toMatch(/upload\/old\.png$/)
    const file = png(2000, 'image/webp', 'n.webp')
    pickFile(file)
    fireEvent.click(screen.getByRole('button', { name: 'Save boss' }))
    await waitFor(() =>
      expect(api.uploadBossPortrait).toHaveBeenCalledWith('b1', file)
    )
    expect(api.updateBoss.mock.calls[0][0].portraitUrl).toBeUndefined()
  })

  it('the advanced URL field is collapsed, and a pasted URL is sent', async () => {
    await openBosses()
    expect(
      screen.getByText('Advanced: paste image URL').closest('details').open
    ).toBe(false)
    api.createBoss.mockResolvedValue({ id: 'nb1' })
    fireEvent.change(document.getElementById('boss-name'), {
      target: { value: 'Yeti' },
    })
    fireEvent.change(screen.getByLabelText('Portrait URL'), {
      target: { value: ' https://x.com/a.png ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create boss' }))
    await waitFor(() =>
      expect(api.createBoss.mock.calls[0][0].portraitUrl).toBe(
        'https://x.com/a.png'
      )
    )
  })

  it('a full URL portrait previews as is', async () => {
    await openBosses([
      { id: 'b1', name: 'Frost', portraitUrl: 'https://cdn.x.com/b.webp' },
    ])
    fireEvent.change(screen.getByLabelText('Existing bosses'), {
      target: { value: 'b1' },
    })
    expect(
      screen.getByAltText('Boss portrait preview').getAttribute('src')
    ).toBe('https://cdn.x.com/b.webp')
  })

  it('inactive bosses are listed with an Inactive badge and the Active checkbox', async () => {
    await openBosses([
      { id: 'b1', name: 'Frost', active: true },
      { id: 'b2', name: 'Old Ice', active: false },
    ])
    expect(screen.getByLabelText('Existing bosses').textContent).toContain(
      'Old Ice · Inactive'
    )
    expect(screen.queryByTestId('boss-inactive-badge')).toBeNull()
    fireEvent.change(screen.getByLabelText('Existing bosses'), {
      target: { value: 'b2' },
    })
    expect(screen.getByTestId('boss-inactive-badge').textContent).toBe(
      'Inactive'
    )
    expect(screen.getByLabelText('Active').checked).toBe(false)
  })
})

describe('RaidManagerPage', () => {
  it('only lists RAID events', async () => {
    await open()
    expect(screen.getByLabelText('Existing raids').textContent).toContain(
      'Winter raid'
    )
    expect(screen.getByLabelText('Existing raids').textContent).not.toContain(
      'Run'
    )
  })

  it('redirects anyone who is not admin or moderator', () => {
    userState.user = { userType: 'USER' }
    render(
      <MemoryRouter>
        <RaidManagerPage />
      </MemoryRouter>
    )
    expect(screen.queryByText('Raid Manager')).toBeNull()
    expect(api.findBosses).not.toHaveBeenCalled()
  })

  it('Publish is enabled when the checklist is green and confirms first', async () => {
    await open()
    const btn = screen.getByRole('button', { name: 'Publish' })
    expect(btn.disabled).toBe(false)
    api.setEventStatus.mockResolvedValue({})
    fireEvent.click(btn)
    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringMatching(/cannot change once the boss is defeated/)
    )
    await waitFor(() =>
      expect(api.setEventStatus).toHaveBeenCalledWith('e1', 'PUBLISHED')
    )
  })

  it('declining the confirm publishes nothing', async () => {
    await open()
    window.confirm.mockReturnValue(false)
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
    expect(api.setEventStatus).not.toHaveBeenCalled()
  })

  it('Publish stays disabled with no rewards, and the list says why', async () => {
    await open(raidEvent(), { rewards: [], choiceGroups: [] })
    expect(screen.getByRole('button', { name: 'Publish' }).disabled).toBe(true)
    expect(screen.getByTestId('check-rewards').textContent).toMatch(/✗/)
  })

  it('Publish stays disabled for a date in the past', async () => {
    await open(raidEvent({ date: '2001-01-01T10:00:00' }))
    expect(screen.getByRole('button', { name: 'Publish' }).disabled).toBe(true)
  })

  it('a published raid offers Unpublish and shows live numbers', async () => {
    await open(raidEvent({ status: 'PUBLISHED', currentScore: 1200 }))
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeTruthy()
    expect(screen.getByText('1,200')).toBeTruthy()
  })

  it('a defeated raid shows rewards read-only', async () => {
    await open(
      raidEvent({ status: 'PUBLISHED', raidDefeatedAt: '2030-01-01T00:00:00Z' })
    )
    expect(screen.getByText(/rewards are locked/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Save rewards' })).toBeNull()
    expect(screen.queryByRole('button', { name: '+ Reward' })).toBeNull()
  })

  it('saving invalid rewards shows the problems and sends nothing', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: '+ Choice group' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save rewards' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /label|amount/
    )
    expect(api.setRaidRewards).not.toHaveBeenCalled()
  })

  it('maps a backend rejection to a clear message', async () => {
    await open()
    api.setRaidRewards.mockRejectedValue(
      new ApiError('x', 400, 'RAID_REWARDS_LOCKED')
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save rewards' }))
    expect(await screen.findByText(/no longer be changed/)).toBeTruthy()
  })

  it('warns when targetScore is above 20,000', async () => {
    await open()
    fireEvent.change(screen.getByLabelText('Boss HP (targetScore)'), {
      target: { value: '25000' },
    })
    expect((await screen.findAllByRole('alert'))[0].textContent).toMatch(
      /20,000/
    )
  })

  it('renders the real chip in the preview', async () => {
    await open()
    expect(screen.getByTestId('raid-chip')).toBeTruthy()
  })
})

describe('Preview shows the lore', () => {
  it('lore, description and an unquoted tagline reach the screen preview', async () => {
    await open(raidEvent({ description: 'Ends Sunday.' }), rewards, {
      id: 'b1',
      name: 'Frostfang',
      active: true,
      tagline: '\u201CCold as ice\u201D',
      lore: 'Born in the pass.',
    })
    const prev = screen.getByTestId('rm-screen-preview')
    fireEvent.click(
      within(prev).getByRole('button', { name: /about the boss/i })
    )
    expect(prev.textContent).toContain('Born in the pass.')
    expect(prev.textContent).toContain('Ends Sunday.')
    expect(prev.querySelector('.raid-tagline').textContent).toBe(
      '\u201CCold as ice\u201D'
    )
  })
})

describe('Cancel raid', () => {
  const cancelBtn = () => screen.getByRole('button', { name: 'Cancel raid' })

  it('a DRAFT raid: confirm text, then POST delete and refresh the list', async () => {
    await open()
    api.cancelRaidEvent.mockResolvedValue({})
    const calls = api.findStaffEvents.mock.calls.length
    fireEvent.click(cancelBtn())
    const dialog = await screen.findByTestId('cancel-dialog')
    expect(dialog.textContent).toContain(
      "Cancel this raid? It disappears for all players and can't be brought back. Runs already uploaded stay, no rewards are paid."
    )
    expect(screen.queryByLabelText(/Type its name/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel raid' }))
    await waitFor(() => expect(api.cancelRaidEvent).toHaveBeenCalledWith('e1'))
    await waitFor(() =>
      expect(api.findStaffEvents.mock.calls.length).toBeGreaterThan(calls)
    )
  })

  it('"Keep raid" closes it and sends nothing', async () => {
    await open()
    fireEvent.click(cancelBtn())
    fireEvent.click(await screen.findByRole('button', { name: 'Keep raid' }))
    expect(screen.queryByTestId('cancel-dialog')).toBeNull()
    expect(api.cancelRaidEvent).not.toHaveBeenCalled()
  })

  it('published with damage: the raid name must be typed', async () => {
    await open(raidEvent({ status: 'PUBLISHED', currentScore: 300 }))
    api.cancelRaidEvent.mockResolvedValue({})
    fireEvent.click(cancelBtn())
    const yes = await screen.findByRole('button', { name: 'Yes, cancel raid' })
    expect(yes.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/Type its name/), {
      target: { value: 'winter' },
    })
    expect(yes.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/Type its name/), {
      target: { value: 'Winter raid' },
    })
    expect(yes.disabled).toBe(false)
    fireEvent.click(yes)
    await waitFor(() => expect(api.cancelRaidEvent).toHaveBeenCalledWith('e1'))
  })

  it('published, no damage but participants on the leaderboard: name required', async () => {
    raidApi.getRaidTop.mockResolvedValue([{ name: 'Sita', damage: 0 }])
    await open(raidEvent({ status: 'PUBLISHED', currentScore: 0 }))
    fireEvent.click(cancelBtn())
    expect(await screen.findByLabelText(/Type its name/)).toBeTruthy()
  })

  it('published with nobody fighting: plain confirm', async () => {
    await open(raidEvent({ status: 'PUBLISHED', currentScore: 0 }))
    fireEvent.click(cancelBtn())
    await screen.findByTestId('cancel-dialog')
    expect(screen.queryByLabelText(/Type its name/)).toBeNull()
  })

  it('a leaderboard that cannot be read plays safe: name required', async () => {
    raidApi.getRaidTop.mockRejectedValue(new Error('down'))
    await open(raidEvent({ status: 'PUBLISHED', currentScore: 0 }))
    fireEvent.click(cancelBtn())
    expect(await screen.findByLabelText(/Type its name/)).toBeTruthy()
  })

  it('with no raid picked the section still shows, saying what to do', async () => {
    api.findBosses.mockResolvedValue({ content: [] })
    api.findStaffEvents.mockResolvedValue({ content: [] })
    render(
      <MemoryRouter>
        <RaidManagerPage />
      </MemoryRouter>
    )
    expect((await screen.findByTestId('cancel-note')).textContent).toMatch(
      /Pick a raid/
    )
    expect(screen.queryByRole('button', { name: 'Cancel raid' })).toBeNull()
  })

  it('hidden for a cancelled raid, which shows a Cancelled badge', async () => {
    await open(raidEvent({ status: 'CANCELLED' }))
    expect(screen.queryByRole('button', { name: 'Cancel raid' })).toBeNull()
    expect(screen.getByTestId('raid-cancelled-badge').textContent).toBe(
      'Cancelled'
    )
    expect(screen.getByRole('button', { name: 'Publish' }).disabled).toBe(true)
  })

  it.each([
    ['completed', { status: 'COMPLETED' }],
    [
      'defeated',
      { status: 'PUBLISHED', raidDefeatedAt: '2030-01-01T00:00:00Z' },
    ],
  ])('hidden for a %s raid', async (_n, patch) => {
    await open(raidEvent(patch))
    expect(screen.queryByRole('button', { name: 'Cancel raid' })).toBeNull()
    expect(screen.getByTestId('cancel-note').textContent).toMatch(
      /can't be cancelled/
    )
  })

  it('maps backend errors to plain sentences', async () => {
    await open()
    api.cancelRaidEvent.mockRejectedValue(
      new ApiError('x', 400, 'EVENT_ALREADY_CANCELLED')
    )
    fireEvent.click(cancelBtn())
    fireEvent.click(
      await screen.findByRole('button', { name: 'Yes, cancel raid' })
    )
    expect(
      await screen.findByText('This raid is already cancelled.')
    ).toBeTruthy()
  })
})

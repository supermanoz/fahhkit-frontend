// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import RaidFightConfirm from './RaidFightConfirm'

afterEach(cleanup)
const raid = { eventId: 'e1', boss: { name: 'Frost Wyrm' } }

describe('RaidFightConfirm', () => {
  it('says "One attack per day. Ready?", names the boss and the consequence', async () => {
    render(
      <RaidFightConfirm raid={raid} onCancel={() => {}} onConfirm={() => {}} />
    )
    expect(await screen.findByText('One attack per day. Ready?')).toBeTruthy()
    const text = screen.getByTestId('raid-confirm-text').textContent
    expect(text).toMatch(/one attack per day/i)
    expect(text).toMatch(/Frost Wyrm/)
    expect(text).toMatch(/tomorrow/i)
    expect(document.body.textContent).not.toMatch(
      /one run only|can't fight again/i
    )
  })

  describe('the last attack of the raid', () => {
    const now = new Date(2026, 11, 16, 15, 0, 0).getTime()
    const midnight = new Date(2026, 11, 17, 0, 0, 0).getTime()
    const endsAt = (ms) => new Date(ms).toISOString()
    const show = (ms) =>
      render(
        <RaidFightConfirm
          raid={{ ...raid, endsAt: endsAt(ms) }}
          now={now}
          onCancel={() => {}}
          onConfirm={() => {}}
        />
      )
    it('ends before tomorrow: says it is the last attack, no "again tomorrow"', async () => {
      show(midnight - 1000)
      await screen.findByText('One attack per day. Ready?')
      const text = screen.getByTestId('raid-confirm-text').textContent
      expect(text).toMatch(/last attack/i)
      expect(text).not.toMatch(/again tomorrow/i)
    })
    it('the boundary: ends exactly at midnight is the last attack too', async () => {
      show(midnight)
      await screen.findByText('One attack per day. Ready?')
      expect(screen.getByTestId('raid-confirm-text').textContent).toMatch(
        /last attack/i
      )
    })
    it('still live at midnight: attack again tomorrow, not "last"', async () => {
      show(midnight + 1)
      await screen.findByText('One attack per day. Ready?')
      const text = screen.getByTestId('raid-confirm-text').textContent
      expect(text).toMatch(/again tomorrow/i)
      expect(text).not.toMatch(/last attack/i)
    })
  })

  it('Start Fight confirms, Not yet cancels', async () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(
      <RaidFightConfirm raid={raid} onCancel={onCancel} onConfirm={onConfirm} />
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Start Fight' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onCancel).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Not yet' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('Escape cancels it', async () => {
    const onCancel = vi.fn()
    render(
      <RaidFightConfirm raid={raid} onCancel={onCancel} onConfirm={() => {}} />
    )
    await screen.findByText('One attack per day. Ready?')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalled()
  })

  it('no raid: nothing shown', () => {
    render(
      <RaidFightConfirm raid={null} onCancel={() => {}} onConfirm={() => {}} />
    )
    expect(screen.queryByText('One attack per day. Ready?')).toBeNull()
  })

  it('busy: both buttons are held, so it cannot be confirmed twice', async () => {
    const onConfirm = vi.fn()
    render(
      <RaidFightConfirm
        raid={raid}
        busy
        onCancel={() => {}}
        onConfirm={onConfirm}
      />
    )
    const start = await screen.findByRole('button', { name: 'Start Fight' })
    fireEvent.click(start)
    expect(onConfirm).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Not yet' }).disabled).toBe(true)
  })
})

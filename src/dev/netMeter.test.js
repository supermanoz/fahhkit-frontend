// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'

describe('net meter', () => {
  let meter
  beforeAll(async () => {
    const calls = []
    window.fetch = vi.fn(async (url) => {
      calls.push(url)
      if (String(url).includes('/v1/club-chat/messages')) {
        return new Response('x'.repeat(500), { status: 503 })
      }
      return new Response('t'.repeat(2048), { status: 200 })
    })
    meter = await import('./netMeter.js')
    meter.clearHours()
    meter.installNetMeter()
  })

  it('counts bytes per group, persists hours, flags the switch', async () => {
    await window.fetch('https://tiles.openfreemap.org/planet/1/2/3.pbf')
    await window.fetch('https://api.example.com/v1/run/42/score-breakdown')
    await new Promise((r) => setTimeout(r, 20))
    const d = window.__net.dump()
    const tile = d.groups.find((g) => g.group === 'tiles:tiles.openfreemap.org')
    expect(tile.requests).toBe(1)
    expect(
      d.perMinute['tiles:tiles.openfreemap.org'][0].KB
    ).toBeGreaterThanOrEqual(2)
    expect(
      d.groups.some((g) => g.group === 'api:GET /v1/run/:id/score-breakdown')
    ).toBe(true)
    meter.flushHours()
    expect(localStorage.getItem('fahhkit_net_meter')).toBe('1')
    expect(
      JSON.parse(localStorage.getItem('fahhkit_net_hours')).hours
    ).toBeTruthy()
  })

  it('counts failures and retries, and puts everything in the report', async () => {
    await window.fetch('https://api.example.com/v1/club-chat/messages')
    await window.fetch('https://api.example.com/v1/club-chat/messages')
    await new Promise((r) => setTimeout(r, 20))
    meter.noteEvent('foreground')
    meter.noteEvent('background')
    const text = meter.buildReport()
    expect(text).toContain('Per hour')
    expect(text).toContain('tiles:tiles.openfreemap.org')
    expect(text).toContain('api:GET /v1/club-chat/messages')
    expect(text).toMatch(/2 failed\/1 retry/)
    expect(text).toMatch(/chat refetches 2/)
    expect(text).toMatch(/foreground 1, background 1/)
  })

  it('stops counting once switched off', async () => {
    meter.disable()
    const before = window.__net.dump().groups.length
    await window.fetch('https://cdn.example.com/a.png')
    await new Promise((r) => setTimeout(r, 20))
    expect(window.__net.dump().groups.length).toBe(before)
    expect(localStorage.getItem('fahhkit_net_meter')).toBeNull()
  })
})

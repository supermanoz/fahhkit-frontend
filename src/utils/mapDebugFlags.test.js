// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  debugFlagsOff,
  getDebugFlag,
  resetDebugFlags,
  setDebugFlag,
} from './mapDebugFlags'
import {
  describePreviousSession,
  updateSessionSnapshot,
} from './sessionSnapshot'

describe('map debug flags', () => {
  beforeEach(() => resetDebugFlags())

  it('is all on by default and remembers what is switched off', () => {
    expect(getDebugFlag('globe')).toBe(true)
    setDebugFlag('globe', false)
    setDebugFlag('autosave', false)
    expect(getDebugFlag('globe')).toBe(false)
    expect(debugFlagsOff()).toBe('autosave,globe')
    expect(JSON.parse(localStorage.getItem('fahhkit_debug_flags'))).toEqual(
      expect.arrayContaining(['globe', 'autosave'])
    )
  })

  it('the ambience switch sets the CSS hook', () => {
    setDebugFlag('ambience', false)
    expect(document.documentElement.dataset.dbgNoAmbience).toBe('1')
    resetDebugFlags()
    expect(document.documentElement.dataset.dbgNoAmbience).toBeUndefined()
  })

  it('the session snapshot records zoom, run state and switches', () => {
    setDebugFlag('globe', false)
    updateSessionSnapshot({ zoom: 4.63, run: 'tracking' })
    const text = describePreviousSession()
    expect(text).toContain('zoom=4.6')
    expect(text).toContain('run=tracking')
    expect(text).toContain('off=[globe]')
  })
})

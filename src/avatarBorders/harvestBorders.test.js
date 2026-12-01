import { describe, expect, it } from 'vitest'
import { getRememberedBorder } from './borderStore'
import { harvestBorders } from './harvestBorders'

describe('harvestBorders', () => {
  it('learns borders from rows and role-prefixed fields', () => {
    harvestBorders({
      rows: [
        { userId: 'u1', avatarBorder: { id: 1, name: 'Fire Inferno' } },
        { userId: 'u2', avatarBorder: null },
      ],
      opponentId: 'u3',
      opponentAvatarBorder: { id: 2, name: 'Fire Inferno' },
    })
    expect(getRememberedBorder('u1')).toBeTruthy()
    expect(getRememberedBorder('u3')).toBe(getRememberedBorder('u1'))
    expect(getRememberedBorder('u2')).toBeDefined()
  })
  it('never throws on junk', () => {
    expect(() => harvestBorders(null)).not.toThrow()
    expect(() => harvestBorders('x')).not.toThrow()
  })
})

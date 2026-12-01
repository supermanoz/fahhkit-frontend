import { describe, expect, it } from 'vitest'
import { canInviteToMyClub, canKickMember } from './clubPermissions'

describe('canKickMember', () => {
  const k = (viewerRole, targetRole, isSelf = false) =>
    canKickMember({ viewerRole, targetRole, isSelf })
  it('leader kicks officers and members, never the leader or self', () => {
    expect(k('LEADER', 'MEMBER')).toBe(true)
    expect(k('LEADER', 'CO_LEADER')).toBe(true)
    expect(k('LEADER', 'LEADER')).toBe(false)
    expect(k('LEADER', 'MEMBER', true)).toBe(false)
  })
  it('officer kicks plain members only, never an equal or higher role', () => {
    expect(k('CO_LEADER', 'MEMBER')).toBe(true)
    expect(k('CO_LEADER', 'CO_LEADER')).toBe(false)
    expect(k('CO_LEADER', 'LEADER')).toBe(false)
  })
  it('a plain member or no club kicks nobody', () => {
    expect(k('MEMBER', 'MEMBER')).toBe(false)
    expect(k(null, 'MEMBER')).toBe(false)
  })
})

describe('canInviteToMyClub', () => {
  it('officers invite non-members only', () => {
    expect(canInviteToMyClub({ viewerRole: 'LEADER' })).toBe(true)
    expect(canInviteToMyClub({ viewerRole: 'CO_LEADER' })).toBe(true)
    expect(canInviteToMyClub({ viewerRole: 'MEMBER' })).toBe(false)
    expect(canInviteToMyClub({ viewerRole: null })).toBe(false)
  })
  it('never self, never someone already in a club, never while unknown', () => {
    expect(canInviteToMyClub({ viewerRole: 'LEADER', isSelf: true })).toBe(
      false
    )
    expect(
      canInviteToMyClub({ viewerRole: 'LEADER', targetInAnyClub: true })
    ).toBe(false)
    expect(
      canInviteToMyClub({ viewerRole: 'LEADER', targetClubKnown: false })
    ).toBe(false)
  })
})

// Who may do what to whom inside a club. The backend enforces all of it; these
// only decide which buttons are worth showing. Roles are the backend's:
// LEADER (Captain) > CO_LEADER (Vice-Captain) > MEMBER.

export const isOfficer = (role) => role === 'LEADER' || role === 'CO_LEADER'

// Kick: never yourself, never the leader; a leader kicks anyone else, a
// co-leader only plain members (never an equal or higher role).
export function canKickMember({ viewerRole, targetRole, isSelf = false }) {
  if (isSelf || !isOfficer(viewerRole)) return false
  if (targetRole === 'LEADER') return false
  return viewerRole === 'LEADER' || targetRole === 'MEMBER'
}

// Invite: only an officer, only to someone who is not already in a club, never
// yourself, and never while their club membership is still unknown.
export function canInviteToMyClub({
  viewerRole,
  isSelf = false,
  targetClubKnown = true,
  targetInAnyClub = false,
}) {
  return isOfficer(viewerRole) && !isSelf && targetClubKnown && !targetInAnyClub
}

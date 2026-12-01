/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import heroIcon from '../assets/ui/hero_icon.png'
import { AvatarWithBorder } from '../avatarBorders'

// The 40px round icon every Club War member row shows next to a name - the
// live roster (ClubWarPanel.jsx's squadList, reused as-is at 28px by the
// pre-war matchup preview) and the past-war breakdown (ClubWarHistory.jsx).
// One flat icon for every member, not a per-hero portrait - no hero lookup,
// no broken-image fallback chain needed. The member's avatar border (from the
// participant row's avatarBorder) is drawn around it; no border = plain icon.
export default function ClubWarMemberAvatar({ player, size = 40 }) {
  return (
    <AvatarWithBorder
      player={player}
      src={heroIcon}
      name=""
      size={size}
      animated={false}
      className="club-war-member-face"
    />
  )
}

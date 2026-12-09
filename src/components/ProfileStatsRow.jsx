/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import AreaText from './AreaText'
import TotalKmText from './TotalKmText'
import { IconFlag, IconRunning } from './GameIcons'
import './ProfileHeader.css'

// One row under the profile header: flag + total area | runner + total km.
export default function ProfileStatsRow({
  areaSqMeters,
  totalKm,
  loading = false, // same-size grey bars while the profile loads
}) {
  if (loading) {
    return (
      <div className="pstats is-loading" data-testid="pstats-skeleton">
        <span className="g-skeleton pstats-sk pstats-sk-area" />
        <span className="pstats-divider" aria-hidden="true" />
        <span className="g-skeleton pstats-sk pstats-sk-km" />
      </div>
    )
  }
  return (
    <div className="pstats">
      <span className="pstats-item">
        <IconFlag className="pstats-icon" />
        <AreaText value={areaSqMeters} />
      </span>
      <span className="pstats-divider" aria-hidden="true" />
      <span className="pstats-item">
        <IconRunning className="pstats-icon" />
        <TotalKmText value={totalKm} bare className="pstats-km" />
      </span>
    </div>
  )
}

import PropTypes from 'prop-types'
import {
  bestSplitIndex,
  formatSplitLabel,
  formatSplitPace,
  formatSplitTime,
  splitsOf,
} from '../utils/runSplits'
import './RunSplits.css'

// Per-km splits table: km, pace (m:ss /km), moving time; the fastest full km
// is highlighted. Renders nothing for a run without splits.
export default function RunSplits({
  run,
  splits: given,
  partial: givenPartial,
}) {
  const found = given ? { splits: given, partial: givenPartial } : splitsOf(run)
  if (!found) return null
  const { splits, partial } = found
  const best = bestSplitIndex(splits)
  return (
    <section className="run-splits" data-testid="run-splits">
      <h4 className="run-splits-title">Splits</h4>
      {partial && (
        <p className="run-splits-note" data-testid="run-splits-partial">
          Partial splits: the app was restarted mid-run, so only the part after
          the restart is split by km.
        </p>
      )}
      <table className="run-splits-table">
        <thead>
          <tr>
            <th scope="col">Km</th>
            <th scope="col">Pace /km</th>
            <th scope="col">Time</th>
          </tr>
        </thead>
        <tbody>
          {splits.map((s, i) => (
            <tr
              key={s.index}
              className={i === best ? 'is-best' : undefined}
              data-testid={i === best ? 'run-split-best' : 'run-split'}
            >
              <th scope="row">{formatSplitLabel(s)}</th>
              <td>{formatSplitPace(s.paceMinPerKm)}</td>
              <td>{formatSplitTime(s.seconds)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {best !== -1 && (
        <p className="run-splits-best" data-testid="run-splits-best">
          Fastest km: {formatSplitPace(splits[best].paceMinPerKm)} /km (km{' '}
          {splits[best].index})
        </p>
      )}
    </section>
  )
}

const splitShape = PropTypes.shape({
  index: PropTypes.number,
  meters: PropTypes.number,
  seconds: PropTypes.number,
  paceMinPerKm: PropTypes.number,
  partial: PropTypes.bool,
})

RunSplits.propTypes = {
  // A run carrying `splits` / `splitsPartial`, or the two given directly.
  run: PropTypes.shape({
    splits: PropTypes.arrayOf(splitShape),
    splitsPartial: PropTypes.bool,
  }),
  splits: PropTypes.arrayOf(splitShape),
  partial: PropTypes.bool,
}

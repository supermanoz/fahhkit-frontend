/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { formatRunScore } from '../utils/territoryGame'

// A territory's run score (the parcel's backend `currentScore`), whole-number
// display; "—" when unknown, never 0. Used by the owner popup's "Run score"
// tile and the "Viewing territory" pill so both always match.
export default function ScoreText({ value, className, ...rest }) {
  return (
    <span className={className} {...rest}>
      {formatRunScore(value)}
    </span>
  )
}

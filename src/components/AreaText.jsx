/* eslint-disable react/prop-types -- no prop-types dependency in this project */
import { formatArea } from '../utils/formatArea'

// Every territory area in the UI renders through this. `value` is the backend
// number in square meters; formatArea converts it to km² (the only place that
// happens). `signed` is for deltas (captured / lost).
export default function AreaText({ value, signed, className, ...rest }) {
  return (
    <span className={className} data-area-sqm={value ?? 0} {...rest}>
      {formatArea(value, { signed })}
    </span>
  )
}

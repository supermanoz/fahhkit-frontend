import PropTypes from 'prop-types'
import { IconChevronLeft, IconChevronRight } from './GameIcons'

// Round arrow beside the territory card: steps to the owner's previous / next
// territory. Dimmed and disabled at the ends (no wrap).
export default function TerritoryStepButton({ dir, disabled, onClick }) {
  const prev = dir < 0
  return (
    <button
      type="button"
      className={`tf-step tf-step-${prev ? 'prev' : 'next'}`}
      aria-label={prev ? 'Previous territory' : 'Next territory'}
      data-testid={prev ? 'territory-step-prev' : 'territory-step-next'}
      disabled={disabled}
      onClick={onClick}
    >
      {prev ? <IconChevronLeft /> : <IconChevronRight />}
    </button>
  )
}

TerritoryStepButton.propTypes = {
  dir: PropTypes.number.isRequired,
  disabled: PropTypes.bool,
  onClick: PropTypes.func.isRequired,
}

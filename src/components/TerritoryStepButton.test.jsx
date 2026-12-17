import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import TerritoryStepButton from './TerritoryStepButton'

describe('TerritoryStepButton', () => {
  it('fires on click with the right label', () => {
    const onClick = vi.fn()
    render(<TerritoryStepButton dir={1} onClick={onClick} />)
    fireEvent.click(screen.getByLabelText('Next territory'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
  it('is disabled (no click) at an end', () => {
    const onClick = vi.fn()
    render(<TerritoryStepButton dir={-1} disabled onClick={onClick} />)
    const b = screen.getByLabelText('Previous territory')
    expect(b).toBeDisabled()
    fireEvent.click(b)
    expect(onClick).not.toHaveBeenCalled()
  })
})

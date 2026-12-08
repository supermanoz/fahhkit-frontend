// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import TotalKmText from './TotalKmText'

afterEach(cleanup)

describe('TotalKmText', () => {
  it('renders logged km', () => {
    render(<TotalKmText value={128.43} />)
    expect(screen.getByTestId('total-km').textContent).toBe('128.4 km logged')
  })
  it('renders 0 km when missing', () => {
    render(<TotalKmText />)
    expect(screen.getByTestId('total-km').textContent).toBe('0 km logged')
  })
})

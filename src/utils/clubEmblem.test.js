import { describe, expect, it } from 'vitest'
import { emblemErrorText, emblemFileProblem } from './clubEmblem'

const file = (type, size) => ({ type, size })

describe('emblemFileProblem', () => {
  it.each(['image/png', 'image/webp', 'image/jpeg'])('accepts %s', (t) => {
    expect(emblemFileProblem(file(t, 1000))).toBeNull()
  })
  it('accepts exactly 3 MB, rejects one byte more', () => {
    expect(emblemFileProblem(file('image/png', 3 * 1024 * 1024))).toBeNull()
    expect(emblemFileProblem(file('image/png', 3 * 1024 * 1024 + 1))).toMatch(
      /3 MB/
    )
  })
  it.each(['image/gif', 'application/pdf', ''])('rejects type %j', (t) => {
    expect(emblemFileProblem(file(t, 10))).toMatch(/PNG, WebP or JPG/)
  })
  it('asks for a file when there is none', () => {
    expect(emblemFileProblem(null)).toMatch(/Pick an image/)
  })
})

describe('emblemErrorText', () => {
  it('words NOT_AUTHORIZED_TO_EDIT_EMBLEM plainly', () => {
    expect(
      emblemErrorText({ errorCode: 'NOT_AUTHORIZED_TO_EDIT_EMBLEM' })
    ).toMatch(/captain or a vice-captain/)
  })
  it('otherwise uses the error message, then a generic line', () => {
    expect(emblemErrorText(new Error('Too big'))).toBe('Too big')
    expect(emblemErrorText(null)).toMatch(/Could not upload/)
  })
})

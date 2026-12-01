import { describe, expect, it } from 'vitest'
import { decodeLinkIdentifier } from './UpdatePasswordPage'

describe('decodeLinkIdentifier', () => {
  it('decodes a URL-encoded email', () => {
    expect(decodeLinkIdentifier('jo%40example.com')).toBe('jo@example.com')
  })
  it('decodes a double-encoded email', () => {
    expect(decodeLinkIdentifier('jo%2540example.com')).toBe('jo@example.com')
  })
  it('leaves a mobile number and a plain email alone', () => {
    expect(decodeLinkIdentifier('9800000000')).toBe('9800000000')
    expect(decodeLinkIdentifier('jo+x@example.com')).toBe('jo+x@example.com')
  })
  it('survives a malformed escape and empty input', () => {
    expect(decodeLinkIdentifier('bad%zz')).toBe('bad%zz')
    expect(decodeLinkIdentifier(undefined)).toBeUndefined()
  })
})

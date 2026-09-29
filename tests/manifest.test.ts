import { describe, expect, it } from 'vitest'
import { parseManifest, parseOwnerRef, parsePackRef } from '../src/manifest.ts'

describe('pack refs', () => {
  it('parses @owner/pack', () => {
    expect(parsePackRef('@demo/ts-jwt')).toEqual({ owner: 'demo', pack: 'ts-jwt' })
  })

  it('rejects bare names', () => {
    expect(() => parsePackRef('demo/ts-jwt')).toThrow(/Invalid pack reference/)
  })

  it('parses @owner for listing', () => {
    expect(parseOwnerRef('@demo')).toBe('demo')
    expect(() => parseOwnerRef('@demo/pack')).toThrow(/Invalid owner reference/)
    expect(() => parseOwnerRef('demo')).toThrow(/Invalid owner reference/)
  })
})

describe('manifest', () => {
  it('accepts a setup with variables and commands', () => {
    const m = parseManifest(
      { kind: 'setup', variables: { MY_BASE_CLASS: 'Base class' }, commands: ['git init'] },
      'test'
    )
    expect(m.kind).toBe('setup')
    expect(m.commands).toEqual(['git init'])
  })

  it('rejects commands on snippets', () => {
    expect(() => parseManifest({ kind: 'snippet', commands: ['rm -rf /'] }, 'test')).toThrow(/must not declare commands/)
  })

  it('accepts snippet update:false', () => {
    const m = parseManifest({ kind: 'snippet', variables: {}, update: false }, 'test')
    expect(m.update).toBe(false)
  })

  it('rejects non-object variables', () => {
    expect(() => parseManifest({ kind: 'setup', variables: 'nope' }, 'test')).toThrow(/must be an object/)
  })

  it('rejects unknown kinds', () => {
    expect(() => parseManifest({ kind: 'recipe' }, 'test')).toThrow(/must be "setup" or "snippet"/)
  })

  it('rejects any update flag on setups', () => {
    expect(() => parseManifest({ kind: 'setup', variables: {}, update: true }, 'test')).toThrow(
      /must not declare "update"/
    )
    expect(() => parseManifest({ kind: 'setup', variables: {}, update: false }, 'test')).toThrow(
      /must not declare "update"/
    )
  })
})

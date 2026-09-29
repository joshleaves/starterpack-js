import { describe, expect, it } from 'vitest'
import { applyVariables, renderFiles } from '../src/render.ts'

describe('lexical placeholders', () => {
  it('replaces arbitrary placeholder strings naively', () => {
    expect(applyVariables('class MY_BASE_CLASS {} // MY_BASE_CLASS', { MY_BASE_CLASS: 'Auth' })).toBe(
      'class Auth {} // Auth'
    )
  })

  it('supports placeholders that look nothing like template syntax', () => {
    expect(applyVariables('Hello __NAME__!', { __NAME__: 'Ada' })).toBe('Hello Ada!')
  })

  it('replaces longer placeholders first to avoid partial overlap', () => {
    expect(applyVariables('AB', { A: 'x', AB: 'yz' })).toBe('yz')
  })

  it('renders both paths and contents and sorts deterministically', () => {
    const plan = renderFiles(
      [
        { path: 'b/MY_BASE_CLASS.ts', content: 'x MY_BASE_CLASS' },
        { path: 'a.ts', content: 'plain' },
      ],
      { MY_BASE_CLASS: 'Q' },
      ['MY_BASE_CLASS']
    )
    expect(plan.files.map((f) => f.path)).toEqual(['a.ts', 'b/Q.ts'])
    expect(plan.files[1]?.content).toBe('x Q')
  })

  it('fails when a placeholder value is missing', () => {
    expect(() => renderFiles([{ path: 'a.ts', content: 'MY_BASE_CLASS' }], {}, ['MY_BASE_CLASS'])).toThrow(
      /Missing value/
    )
  })

  it('breaks same-length placeholder ties alphabetically, regardless of key order', () => {
    const vars = { BC: 'y', AB: 'x' }
    expect(applyVariables('ABC', vars)).toBe('xC')
    expect(applyVariables('ABC', { AB: 'x', BC: 'y' })).toBe('xC')
  })
})

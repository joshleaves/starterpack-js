import { describe, expect, it } from 'vitest'
import { emptyState, parseState } from '../src/state.ts'

describe('project state', () => {
  it('round-trips setup and snippets', () => {
    const s = emptyState()
    s.setup = { pack: '@demo/setup-cf', sha: 'abc', variables: { A: '1' } }
    s.snippets['@demo/ts-jwt'] = { pack: '@demo/ts-jwt', sha: 'def', variables: {}, update: true }
    expect(parseState(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })

  it('defaults snippet update to true', () => {
    const s = parseState({ version: 1, snippets: { '@a/b': { pack: '@a/b', sha: 'x', variables: {} } } })
    expect(s.snippets['@a/b']?.update).toBe(true)
  })

  it('rejects unknown versions', () => {
    expect(() => parseState({ version: 99, snippets: {} })).toThrow(/Unsupported/)
  })

  it('rejects non-JSON-object state', () => {
    expect(() => parseState([])).toThrow(/expected a JSON object/)
  })
})

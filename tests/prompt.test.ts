import { describe, expect, it } from 'vitest'
import { parseVarFlags, promptVariables } from '../src/prompt.ts'

describe('variable flags', () => {
  it('parses NAME=value pairs', () => {
    expect(parseVarFlags(['A=1', 'B=x=y'])).toEqual({ A: '1', B: 'x=y' })
  })

  it('rejects malformed flags with a formatted error', () => {
    expect(() => parseVarFlags(['NOEQUALS'])).toThrow(/Invalid --var/)
    try {
      parseVarFlags(['=novalue'])
      expect.unreachable()
    } catch (e) {
      expect(e).toMatchObject({ code: 'invalid-args' })
    }
  })

  it('reports missing non-interactive variables with a formatted error', async () => {
    await expect(promptVariables({ NEED_ME: 'desc' }, {})).rejects.toMatchObject({ code: 'variable-missing' })
  })
})

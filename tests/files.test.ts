import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyPlan } from '../src/files.ts'
import { loadState, saveState, emptyState } from '../src/state.ts'

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'sp-files-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('applyPlan', () => {
  it('reports partial writes loudly without advancing state', async () => {
    // A directory at an output path forces writeFile to fail partway through.
    await mkdir(join(dir, 'blocked'))
    const before = await loadState(dir)
    expect(before).toBeNull()
    const err = await applyPlan(
      dir,
      { files: [{ path: 'ok.ts', content: 'fine' }, { path: 'blocked', content: 'nope' }] }
    ).then(
      () => null,
      (e: unknown) => e as { code?: string; message?: string }
    )
    expect(err?.code).toBe('write-failed')
    expect(err?.message).toMatch(/after 1 of 2/)
    expect(err?.message).toMatch(/State was not updated/)
  })
})

describe('project state files', () => {
  it('round-trips through save/load', async () => {
    const s = emptyState()
    s.snippets['@a/b'] = { pack: '@a/b', sha: 'x', variables: { K: 'v' }, update: true }
    await saveState(dir, s)
    expect(await loadState(dir)).toEqual(s)
  })

  it('rejects a directory at the state path', async () => {
    await mkdir(join(dir, '.starterpack.json'))
    await expect(loadState(dir)).rejects.toMatchObject({ code: 'state-invalid' })
  })
})

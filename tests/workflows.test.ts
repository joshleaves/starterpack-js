import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runSetup } from '../src/setup.ts'
import { runAdd, runUpdate } from '../src/snippets.ts'
import { localSource } from '../src/source.ts'
import { loadState } from '../src/state.ts'

const FIXTURES = new URL('../fixtures/source', import.meta.url).pathname

let dir = ''
let source = localSource(FIXTURES)

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'starterpack-'))
  source = localSource(FIXTURES)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('setup workflow', () => {
  it('renders setup files, records provenance, refuses a second setup', async () => {
    await runSetup('@demo/setup-cf', { dir, source, varFlags: ['MY_PROJECT_NAME=Acme', 'MY_BASE_CLASS=Base'] })
    expect(await readFile(join(dir, 'README.md'), 'utf8')).toContain('Acme')
    expect(await readFile(join(dir, 'src/Base.ts'), 'utf8')).toContain('class Base')
    const state = await loadState(dir)
    expect(state?.setup?.pack).toBe('@demo/setup-cf')
    await expect(runSetup('@demo/setup-cf', { dir, source, varFlags: [] })).rejects.toMatchObject({
      code: 'already-initialized',
    })
  })

  it('rejects snippet packs for setup', async () => {
    await expect(runAdd('@demo/setup-cf', { dir, source, varFlags: [] })).rejects.toMatchObject({ code: 'wrong-kind' })
  })
})

describe('snippet lifecycle', () => {
  it('adds a snippet and refreshes changed contents without deleting removed files', async () => {
    await runAdd('@demo/evolving', { dir, source, varFlags: ['MY_WIDGET=W'] })
    expect(await readFile(join(dir, 'lib/keep.ts'), 'utf8')).toContain('W-v1')
    expect(await readFile(join(dir, 'lib/old.ts'), 'utf8')).toContain('W-old')
    // Simulate a new source revision: keep.ts changes, old.ts disappears.
    await writeFile(join(FIXTURES, 'demo/evolving/lib/keep.ts'), `export const keep = 'MY_WIDGET-v2'\n`)
    await rm(join(FIXTURES, 'demo/evolving/lib/old.ts'))
    try {
      await runUpdate('@demo/evolving', { dir, source })
      expect(await readFile(join(dir, 'lib/keep.ts'), 'utf8')).toContain('W-v2')
      // V0 policy: never delete files the new version no longer produces.
      expect(await readFile(join(dir, 'lib/old.ts'), 'utf8')).toContain('W-old')
    } finally {
      await writeFile(join(FIXTURES, 'demo/evolving/lib/keep.ts'), `export const keep = 'MY_WIDGET-v1'\n`)
      await writeFile(join(FIXTURES, 'demo/evolving/lib/old.ts'), `export const old = 'MY_WIDGET-old'\n`)
    }
  })

  it('honors update:false', async () => {
    await runAdd('@demo/pinned', { dir, source, varFlags: ['MY_TOKEN=abc'] })
    await expect(runUpdate('@demo/pinned', { dir, source })).rejects.toMatchObject({ code: 'update-detached' })
  })

  it('warns and overwrites on colliding outputs without merge semantics', async () => {
    await runAdd('@demo/collide-a', { dir, source })
    await runAdd('@demo/collide-b', { dir, source })
    expect(await readFile(join(dir, 'lib/shared.ts'), 'utf8')).toContain('from B')
  })

  it('surfaces malformed manifests', async () => {
    await expect(runAdd('@demo/broken', { dir, source })).rejects.toMatchObject({ code: 'manifest-invalid' })
  })
})

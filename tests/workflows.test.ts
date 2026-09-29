import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runSetup } from '../src/setup.ts'
import { runAdd, runUpdate } from '../src/snippets.ts'
import { localSource, type PackSource } from '../src/source.ts'
import { loadState } from '../src/state.ts'

const FIXTURES = new URL('../fixtures/source', import.meta.url).pathname

let dir = ''
let sourceRoot = ''
let source: PackSource

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'starterpack-'))
  // Work on a copy so tests never mutate the checked-in fixtures.
  sourceRoot = await mkdtemp(join(tmpdir(), 'sp-source-'))
  cpSync(FIXTURES, sourceRoot, { recursive: true })
  source = localSource(sourceRoot)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
  await rm(sourceRoot, { recursive: true, force: true })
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
    await writeFile(join(sourceRoot, 'demo/evolving/lib/keep.ts'), `export const keep = 'MY_WIDGET-v2'\n`)
    await rm(join(sourceRoot, 'demo/evolving/lib/old.ts'))
    await runUpdate('@demo/evolving', { dir, source })
    expect(await readFile(join(dir, 'lib/keep.ts'), 'utf8')).toContain('W-v2')
    // V0 policy: never delete files the new version no longer produces.
    expect(await readFile(join(dir, 'lib/old.ts'), 'utf8')).toContain('W-old')
  })

  it('honors update:false', async () => {
    await runAdd('@demo/pinned', { dir, source, varFlags: ['MY_TOKEN=abc'] })
    await expect(runUpdate('@demo/pinned', { dir, source })).rejects.toMatchObject({ code: 'update-detached' })
  })

  it('applies one final render when the source newly declares update:false, then detaches', async () => {
    await runAdd('@demo/evolving', { dir, source, varFlags: ['MY_WIDGET=W'] })
    const manifestPath = join(sourceRoot, 'demo/evolving/starterpack.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>
    manifest['update'] = false
    await writeFile(manifestPath, JSON.stringify(manifest))
    await runUpdate('@demo/evolving', { dir, source })
    const state = await loadState(dir)
    expect(state?.snippets['@demo/evolving']?.update).toBe(false)
    await expect(runUpdate('@demo/evolving', { dir, source })).rejects.toMatchObject({ code: 'update-detached' })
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

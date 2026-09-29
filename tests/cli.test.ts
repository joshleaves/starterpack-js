import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const FIXTURES = new URL('../fixtures/source', import.meta.url).pathname
const CLI = new URL('../src/cli.ts', import.meta.url).pathname

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'sp-e2e-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

function cli(args: string[], extraEnv: Record<string, string> = {}): { status: number; out: string } {
  const r = spawnSync('bun', ['run', CLI, ...args], {
    cwd: dir,
    env: { ...process.env, STARTERPACK_SOURCE_DIR: FIXTURES, ...extraEnv },
    encoding: 'utf8',
  })
  return { status: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` }
}

describe('CLI end to end', () => {
  it('setup -> add -> list(installed) -> update flow', () => {
    expect(cli(['setup', '@demo/setup-cf', '--var', 'MY_PROJECT_NAME=Acme', '--var', 'MY_BASE_CLASS=Base']).status).toBe(0)
    expect(cli(['add', '@demo/ts-jwt', '--var', 'MY_BASE_CLASS=Base']).status).toBe(0)
    const listed = cli(['list'])
    expect(listed.status).toBe(0)
    expect(listed.out).toContain('@demo/setup-cf')
    expect(listed.out).toContain('@demo/ts-jwt')
    const updated = cli(['update', '@demo/ts-jwt'])
    expect(updated.status).toBe(0)
  }, 60000)

  it('list @owner shows remote packs with kinds', () => {
    const r = cli(['list', '@demo'])
    expect(r.status).toBe(0)
    expect(r.out).toContain('@demo/setup-cf [setup]')
    expect(r.out).toContain('@demo/ts-jwt [snippet]')
  }, 60000)

  it('setup refuses when already initialized and exits non-zero', async () => {
    expect(cli(['setup', '@demo/setup-cf', '--var', 'MY_PROJECT_NAME=A', '--var', 'MY_BASE_CLASS=B']).status).toBe(0)
    const second = cli(['setup', '@demo/setup-cf', '--var', 'MY_PROJECT_NAME=A', '--var', 'MY_BASE_CLASS=B'])
    expect(second.status).not.toBe(0)
    expect(second.out).toMatch(/already ran setup/i)
  }, 60000)
})

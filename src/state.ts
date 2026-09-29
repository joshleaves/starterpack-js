import { StarterpackError } from './errors.ts'

export const STATE_FILENAME = '.starterpack.json'
export const MANIFEST_FILENAME = 'starterpack.json'
export const STATE_VERSION = 1

export interface SetupRecord {
  pack: string
  sha: string
  variables: Record<string, string>
}

export interface SnippetRecord {
  pack: string
  sha: string
  variables: Record<string, string>
  update: boolean
}

export interface ProjectState {
  version: number
  setup?: SetupRecord
  snippets: Record<string, SnippetRecord>
}

export function emptyState(): ProjectState {
  return { version: STATE_VERSION, snippets: {} }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function parseVars(v: unknown, where: string): Record<string, string> {
  if (v === undefined) return {}
  if (!isRecord(v)) throw new StarterpackError('state-invalid', `Invalid project state at ${where}: variables must be an object.`)
  const out: Record<string, string> = {}
  for (const [k, val] of Object.entries(v)) {
    if (typeof val !== 'string') {
      throw new StarterpackError('state-invalid', `Invalid project state at ${where}: variable "${k}" must be a string.`)
    }
    out[k] = val
  }
  return out
}

export function parseState(raw: unknown): ProjectState {
  if (!isRecord(raw)) throw new StarterpackError('state-invalid', `Invalid ${STATE_FILENAME}: expected a JSON object.`)
  if (raw['version'] !== STATE_VERSION) {
    throw new StarterpackError(
      'state-invalid',
      `Unsupported ${STATE_FILENAME} version. Expected version ${STATE_VERSION}.`,
      'This working copy was created by a different Starterpack version.'
    )
  }
  const snippets: Record<string, SnippetRecord> = {}
  const rawSnippets = raw['snippets'] ?? {}
  if (!isRecord(rawSnippets)) {
    throw new StarterpackError('state-invalid', `Invalid ${STATE_FILENAME}: "snippets" must be an object.`)
  }
  for (const [k, v] of Object.entries(rawSnippets)) {
    if (!isRecord(v)) throw new StarterpackError('state-invalid', `Invalid ${STATE_FILENAME}: snippet "${k}" must be an object.`)
    if (typeof v['pack'] !== 'string' || typeof v['sha'] !== 'string') {
      throw new StarterpackError('state-invalid', `Invalid ${STATE_FILENAME}: snippet "${k}" needs string "pack" and "sha".`)
    }
    snippets[k] = {
      pack: v['pack'],
      sha: v['sha'],
      variables: parseVars(v['variables'], `snippet "${k}"`),
      update: v['update'] === false ? false : true,
    }
  }
  const out: ProjectState = { version: STATE_VERSION, snippets }
  const rawSetup = raw['setup']
  if (rawSetup !== undefined) {
    if (!isRecord(rawSetup)) throw new StarterpackError('state-invalid', `Invalid ${STATE_FILENAME}: "setup" must be an object.`)
    if (typeof rawSetup['pack'] !== 'string' || typeof rawSetup['sha'] !== 'string') {
      throw new StarterpackError('state-invalid', `Invalid ${STATE_FILENAME}: "setup" needs string "pack" and "sha".`)
    }
    out.setup = {
      pack: rawSetup['pack'],
      sha: rawSetup['sha'],
      variables: parseVars(rawSetup['variables'], '"setup"'),
    }
  }
  return out
}

export async function loadState(dir: string): Promise<ProjectState | null> {
  const { readFile } = await import('node:fs/promises')
  let text: string
  try {
    text = await readFile(`${dir}/${STATE_FILENAME}`, 'utf8')
  } catch (e) {
    const err = e as { code?: string }
    if (err?.code === 'ENOENT') return null
    if (err?.code === 'EISDIR') {
      throw new StarterpackError('state-invalid', `Invalid ${STATE_FILENAME}: path is a directory, expected a JSON file.`)
    }
    throw e
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new StarterpackError('state-invalid', `Invalid ${STATE_FILENAME}: file is not valid JSON.`)
  }
  return parseState(raw)
}

export async function saveState(dir: string, state: ProjectState): Promise<void> {
  const { writeFile, rename } = await import('node:fs/promises')
  const path = `${dir}/${STATE_FILENAME}`
  const tmp = `${path}.${process.pid}.tmp`
  await writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  await rename(tmp, path)
}

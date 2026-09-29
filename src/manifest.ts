import { StarterpackError } from './errors.ts'

export type PackKind = 'setup' | 'snippet'

export interface PackManifest {
  kind: PackKind
  description?: string
  variables: Record<string, string>
  commands?: string[]
  update?: boolean
}

export function parsePackRef(ref: string): { owner: string; pack: string } {
  const m = /^@([^/\s]+)\/([^/\s]+)$/.exec(ref.trim())
  if (!m) {
    throw new StarterpackError(
      'invalid-pack-ref',
      `Invalid pack reference "${ref}". Expected @owner/pack.`,
      'Example: starterpack add @joshleaves/ts-hono-jwt'
    )
  }
  return { owner: m[1] as string, pack: m[2] as string }
}

export function packId(owner: string, pack: string): string {
  return `@${owner}/${pack}`
}

export function parseOwnerRef(ref: string): string {
  const m = /^@([^/\s]+)$/.exec(ref.trim())
  if (!m) {
    throw new StarterpackError(
      'invalid-pack-ref',
      `Invalid owner reference "${ref}". Expected @owner.`,
      'Example: starterpack list @joshleaves'
    )
  }
  return m[1] as string
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function parseManifest(raw: unknown, where: string): PackManifest {
  if (!isRecord(raw)) {
    throw new StarterpackError('manifest-invalid', `Invalid manifest at ${where}: expected a JSON object.`)
  }
  const kind = raw['kind']
  if (kind !== 'setup' && kind !== 'snippet') {
    throw new StarterpackError(
      'manifest-invalid',
      `Invalid manifest at ${where}: "kind" must be "setup" or "snippet".`
    )
  }
  const variables: Record<string, string> = {}
  if (raw['variables'] !== undefined) {
    if (!isRecord(raw['variables'])) {
      throw new StarterpackError(
        'manifest-invalid',
        `Invalid manifest at ${where}: "variables" must be an object mapping placeholder to description.`
      )
    }
    for (const [k, v] of Object.entries(raw['variables'])) {
      if (k.length === 0) {
        throw new StarterpackError('manifest-invalid', `Invalid manifest at ${where}: variable placeholder must be non-empty.`)
      }
      if (typeof v !== 'string') {
        throw new StarterpackError(
          'manifest-invalid',
          `Invalid manifest at ${where}: description for variable "${k}" must be a string.`
        )
      }
      variables[k] = v
    }
  }
  let commands: string[] | undefined
  if (raw['commands'] !== undefined) {
    if (!Array.isArray(raw['commands']) || !raw['commands'].every((c) => typeof c === 'string')) {
      throw new StarterpackError('manifest-invalid', `Invalid manifest at ${where}: "commands" must be a string array.`)
    }
    commands = raw['commands'] as string[]
    if (kind === 'snippet' && commands.length > 0) {
      throw new StarterpackError(
        'manifest-invalid',
        `Invalid manifest at ${where}: snippets must not declare commands in V0. Only setups may propose commands.`
      )
    }
  }
  let update: boolean | undefined
  if (raw['update'] !== undefined) {
    if (typeof raw['update'] !== 'boolean') {
      throw new StarterpackError('manifest-invalid', `Invalid manifest at ${where}: "update" must be a boolean.`)
    }
    update = raw['update']
    if (kind === 'setup') {
      throw new StarterpackError(
        'manifest-invalid',
        `Invalid manifest at ${where}: setups are always one-shot and must not declare "update".`
      )
    }
  }
  const out: PackManifest = { kind, variables }
  const desc = raw['description']
  if (typeof desc === 'string') out.description = desc
  if (commands !== undefined) out.commands = commands
  if (update !== undefined) out.update = update
  return out
}

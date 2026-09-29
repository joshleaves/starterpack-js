import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { StarterpackError } from './errors.ts'

export function parseVarFlags(flags: string[] | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of flags ?? []) {
    const eq = f.indexOf('=')
    if (eq <= 0) {
      throw new StarterpackError('invalid-args', `Invalid --var "${f}". Expected --var NAME=value.`)
    }
    out[f.slice(0, eq)] = f.slice(eq + 1)
  }
  return out
}

export function isInteractive(): boolean {
  return Boolean(stdin.isTTY && stdout.isTTY)
}

/** Always prompt (per V0 decision); flag values and stored values only prefill the default. */
export async function promptVariables(
  placeholders: Record<string, string>,
  prefill: Record<string, string>
): Promise<Record<string, string>> {
  const keys = Object.keys(placeholders).sort()
  if (keys.length === 0) return {}
  if (!isInteractive()) {
    const missing = keys.filter((k) => prefill[k] === undefined)
    if (missing.length > 0) {
      throw new StarterpackError(
        'variable-missing',
        `Missing required variables ${missing.map((m) => `"${m}"`).join(', ')}. Pass them with --var NAME=value or run interactively.`
      )
    }
    return Object.fromEntries(keys.map((k) => [k, prefill[k] as string]))
  }
  const rl = createInterface({ input: stdin, output: stdout })
  try {
    const out: Record<string, string> = {}
    for (const k of keys) {
      const desc = placeholders[k] as string
      const def = prefill[k]
      const suffix = def !== undefined ? ` [${def}]` : ''
      const answer = (await rl.question(`${k} (${desc})${suffix}: `)).trim()
      out[k] = answer.length > 0 ? answer : (def ?? '')
    }
    return out
  } finally {
    rl.close()
  }
}

export async function confirmCommand(cmd: string): Promise<boolean> {
  if (!isInteractive()) {
    console.log(`Skipping command (non-interactive, nothing executed): ${cmd}`)
    return false
  }
  const rl = createInterface({ input: stdin, output: stdout })
  try {
    const answer = (await rl.question(`Run "${cmd}"? [y/N] `)).trim().toLowerCase()
    return answer === 'y' || answer === 'yes'
  } finally {
    rl.close()
  }
}

import { spawn } from 'node:child_process'
import { StarterpackError } from './errors.ts'
import { parsePackRef, packId } from './manifest.ts'
import { loadState, saveState, emptyState } from './state.ts'
import { renderFiles, validateNoEmptyPaths } from './render.ts'
import { applyPlan } from './files.ts'
import { parseVarFlags, promptVariables, confirmCommand } from './prompt.ts'
import type { PackSource } from './source.ts'
import { defaultSource } from './source.ts'

export interface SetupOptions {
  dir: string
  varFlags?: string[] | undefined
  source?: PackSource | undefined
}

function runCommand(cmd: string, cwd: string): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(cmd, { shell: true, cwd, stdio: 'inherit' })
    child.on('close', (code) => resolve(code ?? 1))
    child.on('error', () => resolve(1))
  })
}

export async function runSetup(ref: string, opts: SetupOptions): Promise<void> {
  const { owner, pack } = parsePackRef(ref)
  const id = packId(owner, pack)
  const dir = opts.dir
  const source = opts.source ?? defaultSource()
  const existing = await loadState(dir)
  if (existing?.setup) {
    throw new StarterpackError(
      'already-initialized',
      `This project already ran setup with "${existing.setup.pack}".`,
      'Setups are one-shot and never updatable. Use `starterpack add` for snippets.'
    )
  }
  const snap = await source.fetchPack(owner, pack)
  if (snap.manifest.kind !== 'setup') {
    throw new StarterpackError('wrong-kind', `Pack "${id}" is a snippet, not a setup.`, 'Use `starterpack add @owner/pack` for snippets.')
  }
  const prefill: Record<string, string> = { ...parseVarFlags(opts.varFlags) }
  const placeholders = snap.manifest.variables
  for (const [k, v] of Object.entries(existing?.snippets[id]?.variables ?? {})) {
    if (prefill[k] === undefined) prefill[k] = v
  }
  const variables = await promptVariables(placeholders, prefill)
  const missing = Object.keys(placeholders).filter((k) => (variables[k] ?? '').length === 0)
  if (missing.length > 0) {
    throw new StarterpackError('variable-missing', `Missing values for ${missing.map((m) => `"${m}"`).join(', ')}.`)
  }
  const plan = renderFiles(snap.files, variables, Object.keys(placeholders))
  validateNoEmptyPaths(plan)
  console.log(`Setup ${id} (commit ${snap.sha}):`)
  for (const f of plan.files) console.log(`  write ${f.path}`)
  const summary = await applyPlan(dir, plan)
  // Only commit state after all writes succeed.
  const state = existing ?? emptyState()
  state.setup = { pack: id, sha: snap.sha, variables }
  state.version = 1
  await saveState(dir, state)
  console.log(`Wrote ${summary.written.length} new, overwrote ${summary.overwritten.length}. Provenance recorded in .starterpack.json.`)
  const commands = snap.manifest.commands ?? []
  for (const cmd of commands) {
    console.log(`Proposed command: ${cmd}`)
    const approved = await confirmCommand(cmd)
    if (!approved) {
      console.log(`Skipped: ${cmd}`)
      continue
    }
    const code = await runCommand(cmd, dir)
    if (code !== 0) console.warn(`Command exited with code ${code}: ${cmd}`)
  }
}

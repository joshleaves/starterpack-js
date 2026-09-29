import { StarterpackError } from './errors.ts'
import { parsePackRef, packId } from './manifest.ts'
import { loadState, saveState, emptyState, type SnippetRecord } from './state.ts'
import { renderFiles, validateNoEmptyPaths } from './render.ts'
import { applyPlan } from './files.ts'
import { parseVarFlags, promptVariables } from './prompt.ts'
import type { PackSource } from './source.ts'
import { defaultSource } from './source.ts'

export interface SnippetOptions {
  dir: string
  varFlags?: string[] | undefined
  source?: PackSource | undefined
}

export async function runAdd(ref: string, opts: SnippetOptions): Promise<void> {
  const { owner, pack } = parsePackRef(ref)
  const id = packId(owner, pack)
  const dir = opts.dir
  const source = opts.source ?? defaultSource()
  const snap = await source.fetchPack(owner, pack)
  if (snap.manifest.kind !== 'snippet') {
    throw new StarterpackError('wrong-kind', `Pack "${id}" is a setup, not a snippet.`, 'Use `starterpack setup @owner/pack` once per project for setups.')
  }
  const state = (await loadState(dir)) ?? emptyState()
  if (state.snippets[id] !== undefined) {
    throw new StarterpackError(
      'already-initialized',
      `Snippet "${id}" is already added.`,
      'Use `starterpack update @owner/pack` to refresh it.'
    )
  }
  const prefill: Record<string, string> = { ...parseVarFlags(opts.varFlags) }
  const placeholders = snap.manifest.variables
  const variables = await promptVariables(placeholders, prefill)
  const missing = Object.keys(placeholders).filter((k) => (variables[k] ?? '').length === 0)
  if (missing.length > 0) {
    throw new StarterpackError('variable-missing', `Missing values for ${missing.map((m) => `"${m}"`).join(', ')}.`)
  }
  const plan = renderFiles(snap.files, variables, Object.keys(placeholders))
  validateNoEmptyPaths(plan)
  console.log(`Add ${id} (commit ${snap.sha}):`)
  for (const f of plan.files) console.log(`  write ${f.path}`)
  const summary = await applyPlan(dir, plan)
  state.snippets[id] = {
    pack: id,
    sha: snap.sha,
    variables,
    update: snap.manifest.update === false ? false : true,
  }
  await saveState(dir, state)
  if (snap.manifest.update === false) {
    console.log(`Wrote ${summary.written.length} new, overwrote ${summary.overwritten.length}. Marked update:false (detached; future updates refused).`)
  } else {
    console.log(`Wrote ${summary.written.length} new, overwrote ${summary.overwritten.length}. Review changes with git diff.`)
  }
}

export async function runUpdate(ref: string, opts: SnippetOptions): Promise<void> {
  const { owner, pack } = parsePackRef(ref)
  const id = packId(owner, pack)
  const dir = opts.dir
  const source = opts.source ?? defaultSource()
  const state = await loadState(dir)
  if (!state) {
    throw new StarterpackError('not-initialized', `Snippet "${id}" is not added to this project.`, 'Use `starterpack add @owner/pack` first.')
  }
  const record: SnippetRecord | undefined = state.snippets[id]
  if (record === undefined) {
    throw new StarterpackError('not-initialized', `Snippet "${id}" is not added to this project.`, 'Use `starterpack add @owner/pack` first.')
  }
  if (record.update === false) {
    throw new StarterpackError('update-detached', `Snippet "${id}" is marked update:false and is detached from refreshes.`)
  }
  const snap = await source.fetchPack(owner, pack)
  if (snap.manifest.kind !== 'snippet') {
    throw new StarterpackError('wrong-kind', `Pack "${id}" is a setup, not a snippet. Setups are never updatable.`)
  }
  if (snap.manifest.update === false) {
    // Source now declares detached; record it but still apply this final render.
    console.warn(`Note: source for "${id}" now declares update:false. This refresh applies once and detaches the snippet.`)
  }
  const prefill: Record<string, string> = { ...record.variables, ...parseVarFlags(opts.varFlags) }
  const placeholders = snap.manifest.variables
  const variables = await promptVariables(placeholders, prefill)
  const plan = renderFiles(snap.files, variables, Object.keys(placeholders))
  validateNoEmptyPaths(plan)
  if (snap.sha === record.sha) {
    console.log(`Snippet ${id} is already at ${snap.sha}; re-rendering with current inputs.`)
  } else {
    console.log(`Update ${id}: ${record.sha} -> ${snap.sha}`)
  }
  for (const f of plan.files) console.log(`  write ${f.path}`)
  // V0 policy: never delete files that the new version no longer produces.
  const summary = await applyPlan(dir, plan)
  state.snippets[id] = {
    pack: record.pack,
    sha: snap.sha,
    variables,
    update: snap.manifest.update === false ? false : record.update,
  }
  await saveState(dir, state)
  console.log(`Wrote ${summary.written.length} new, overwrote ${summary.overwritten.length}. Files not produced anymore were left in place. Review with git diff.`)
}

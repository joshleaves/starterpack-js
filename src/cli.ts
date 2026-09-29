#!/usr/bin/env bun
import { Command } from 'commander'
import { runSetup } from './setup.ts'
import { runAdd, runUpdate } from './snippets.ts'
import { loadState } from './state.ts'
import { parsePackRef } from './manifest.ts'
import { StarterpackError } from './errors.ts'
import { defaultSource } from './source.ts'

const program = new Command()
program
  .name('starterpack')
  .description('Apply reusable project setups and vendored snippets from GitHub starterpacks repos.')
  .version('0.1.0')

program
  .command('setup <pack>')
  .description('Apply a one-shot setup pack (never updatable).')
  .option('--var <kv...>', 'Variable values as NAME=value (used as prompt defaults; you will still be prompted).')
  .action(async (pack: string, opts: { var?: string[] }) => {
    await runSetup(pack, { dir: process.cwd(), varFlags: opts.var })
  })

program
  .command('add <pack>')
  .description('Vendor a snippet pack into the current project.')
  .option('--var <kv...>', 'Variable values as NAME=value (used as prompt defaults; you will still be prompted).')
  .action(async (pack: string, opts: { var?: string[] }) => {
    await runAdd(pack, { dir: process.cwd(), varFlags: opts.var })
  })

program
  .command('update <pack>')
  .description('Refresh a snippet pack (re-renders; never deletes; leaves tree dirty for git review).')
  .option('--var <kv...>', 'Override stored variable values (you will still be prompted).')
  .action(async (pack: string, opts: { var?: string[] }) => {
    await runUpdate(pack, { dir: process.cwd(), varFlags: opts.var })
  })

program
  .command('list [owner]')
  .description('List remote packs for @owner, or locally installed setup/snippets when omitted.')
  .action(async (owner?: string) => {
    if (owner === undefined) {
      const state = await loadState(process.cwd())
      if (!state || (!state.setup && Object.keys(state.snippets).length === 0)) {
        console.log('No setup or snippets installed in this project.')
        return
      }
      if (state.setup) console.log(`setup: ${state.setup.pack} (${state.setup.sha})`)
      for (const [id, s] of Object.entries(state.snippets)) {
        console.log(`snippet: ${id} (${s.sha})${s.update === false ? ' [update:false]' : ''}`)
      }
      return
    }
    const at = owner.startsWith('@') ? owner : `@${owner}`
    const { owner: o } = parsePackRef(`${at}/_`)
    const source = defaultSource()
    const packs = await source.listPacks(o)
    if (packs.length === 0) {
      console.log(`No packs found for @${o}.`)
      return
    }
    for (const p of packs) {
      const kind = p.manifest.kind
      const desc = p.manifest.description !== undefined ? ` - ${p.manifest.description}` : ''
      console.log(`@${o}/${p.pack} [${kind}]${desc}`)
    }
  })

async function main(): Promise<void> {
  try {
    await program.parseAsync(process.argv)
  } catch (e) {
    if (e instanceof StarterpackError) {
      console.error(`Error: ${e.toDisplay()}`)
      process.exit(1)
    }
    throw e
  }
}

// Commander calls process.exit on --help/--version by itself; only wrap action errors.
program.exitOverride()
try {
  await main()
} catch (e) {
  if (e instanceof StarterpackError) {
    console.error(`Error: ${e.toDisplay()}`)
    process.exit(1)
  }
  const err = e as { code?: string; message?: string }
  if (typeof err?.code === 'string' && err.code.startsWith('commander.')) process.exit(0)
  console.error(`Error: ${err?.message ?? String(e)}`)
  process.exit(1)
}

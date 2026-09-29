import { mkdir, writeFile, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { RenderPlan } from './render.ts'

export interface ApplySummary {
  written: string[]
  overwritten: string[]
}

export async function fileExists(path: string): Promise<boolean> {
  try {
    await Bun.file(path).text()
    return true
  } catch {
    const f = Bun.file(path)
    return await f.exists()
  }
}

export async function readIfExists(path: string): Promise<string | null> {
  const f = Bun.file(path)
  if (!(await f.exists())) return null
  return await f.text()
}

/**
 * V0 file policy: no ownership tracking, never delete. Render the plan first,
 * warn about paths that already exist with different contents, then write.
 * State is only updated by the caller after this resolves.
 */
export async function applyPlan(dir: string, plan: RenderPlan): Promise<ApplySummary> {
  const written: string[] = []
  const overwritten: string[] = []
  const pending: { abs: string; rel: string; content: string; existed: boolean; changed: boolean }[] = []
  for (const f of plan.files) {
    const abs = join(dir, f.path)
    const prev = await readIfExists(abs)
    pending.push({ abs, rel: f.path, content: f.content, existed: prev !== null, changed: prev !== null && prev !== f.content })
  }
  const collisions = pending.filter((p) => p.existed && p.changed)
  for (const c of collisions) {
    console.warn(`Warning: overwriting existing file with different contents: ${c.rel} (review with git diff)`)
  }
  for (const p of pending) {
    await mkdir(dirname(p.abs), { recursive: true })
    await writeFile(p.abs, p.content, 'utf8')
    if (p.existed) overwritten.push(p.rel)
    else written.push(p.rel)
  }
  return { written, overwritten }
}

export async function removeEmptyDirs(): Promise<void> {
  // Intentionally unimplemented in V0: without ownership tracking we never delete.
  await Promise.resolve()
  void rm
}

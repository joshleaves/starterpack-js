import { StarterpackError } from './errors.ts'

export interface RenderPlan {
  files: { path: string; content: string }[]
}

/** Naive lexical placeholder substitution. Any non-empty string may be a placeholder. */
export function applyVariables(input: string, variables: Record<string, string>): string {
  const keys = Object.keys(variables).sort((a, b) => b.length - a.length || (a < b ? -1 : a > b ? 1 : 0))
  let out = input
  for (const k of keys) {
    const v = variables[k] as string
    if (k.length === 0) continue
    if (out.includes(k)) out = out.split(k).join(v)
  }
  return out
}

export function checkPlaceholdersResolved(path: string, content: string, placeholders: string[]): void {
  const missing = placeholders.filter((p) => content.includes(p) || path.includes(p))
  if (missing.length > 0) {
    throw new StarterpackError(
      'variable-missing',
      `Missing value for variable placeholder(s) ${missing.map((m) => `"${m}"`).join(', ')} while rendering ${path}.`
    )
  }
}

/** Render template files deterministically. `files` are sorted by path for stable output. */
export function renderFiles(
  files: { path: string; content: string }[],
  variables: Record<string, string>,
  placeholders: string[]
): RenderPlan {
  const rendered = files.map((f) => ({
    path: applyVariables(f.path, variables),
    content: applyVariables(f.content, variables),
  }))
  for (const f of rendered) checkPlaceholdersResolved(f.path, f.content, placeholders)
  rendered.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  return { files: rendered }
}

export function validateNoEmptyPaths(plan: RenderPlan): void {
  for (const f of plan.files) {
    if (f.path.length === 0 || f.path.includes('\0')) {
      throw new StarterpackError('manifest-invalid', `Rendered an invalid output path: "${f.path}".`)
    }
    if (f.path.split('/').some((seg) => seg === '..')) {
      throw new StarterpackError('manifest-invalid', `Rendered path escapes the project directory: "${f.path}".`)
    }
  }
}

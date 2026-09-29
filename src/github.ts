import { StarterpackError } from './errors.ts'
import { MANIFEST_FILENAME } from './state.ts'
import { parseManifest, type PackManifest } from './manifest.ts'

export interface GithubRefs {
  defaultBranch: string
  sha: string
}

type FetchFn = typeof fetch

function apiBase(): string {
  return process.env['STARTERPACK_GITHUB_API'] ?? 'https://api.github.com'
}

function authHeaders(): Record<string, string> {
  const h: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'starterpack',
  }
  const token = process.env['GITHUB_TOKEN'] ?? process.env['GH_TOKEN']
  if (token !== undefined && token.length > 0) h['Authorization'] = `Bearer ${token}`
  return h
}

async function readGithubError(res: Response): Promise<string> {
  try {
    const j = (await res.json()) as { message?: string }
    if (typeof j.message === 'string') return j.message
  } catch {
    // fall through
  }
  return `HTTP ${res.status}`
}

function toStarterpackError(res: Response, bodyMsg: string, what: string): StarterpackError {
  if (res.status === 401 || res.status === 403) {
    if (/rate limit/i.test(bodyMsg)) {
      return new StarterpackError('rate-limited', `GitHub rate limit hit while ${what}: ${bodyMsg}`, 'Set GITHUB_TOKEN to raise the limit and retry.')
    }
    return new StarterpackError('auth', `GitHub authentication failed while ${what}: ${bodyMsg}`, 'Check GITHUB_TOKEN has Contents and Metadata access for the repo.')
  }
  if (res.status === 404) {
    return new StarterpackError('repo-not-found', `GitHub repository not found while ${what}.`, 'Check the owner name and that the repo is visible to you/token.')
  }
  return new StarterpackError('network', `GitHub request failed while ${what}: ${bodyMsg}`)
}

export async function getDefaultBranch(owner: string, fetchFn: FetchFn = fetch): Promise<string> {
  const url = `${apiBase()}/repos/${owner}/starterpacks`
  let res: Response
  try {
    res = await fetchFn(url, { headers: authHeaders() })
  } catch (e) {
    throw new StarterpackError('network', `Network failure fetching repository metadata: ${String(e)}`)
  }
  if (!res.ok) throw toStarterpackError(res, await readGithubError(res), 'resolving default branch')
  const j = (await res.json()) as { default_branch?: unknown }
  if (typeof j.default_branch !== 'string' || j.default_branch.length === 0) {
    throw new StarterpackError('network', `GitHub did not return a default branch for ${owner}/starterpacks.`)
  }
  return j.default_branch
}

export async function resolveBranchSha(owner: string, branch: string, fetchFn: FetchFn = fetch): Promise<string> {
  const url = `${apiBase()}/repos/${owner}/starterpacks/branches/${encodeURIComponent(branch)}`
  let res: Response
  try {
    res = await fetchFn(url, { headers: authHeaders() })
  } catch (e) {
    throw new StarterpackError('network', `Network failure resolving branch ${branch}: ${String(e)}`)
  }
  if (!res.ok) {
    if (res.status === 404) {
      throw new StarterpackError('ref-not-found', `Branch "${branch}" not found in ${owner}/starterpacks.`)
    }
    throw toStarterpackError(res, await readGithubError(res), `resolving branch ${branch}`)
  }
  const j = (await res.json()) as { commit?: { sha?: unknown } }
  const sha = j.commit?.sha
  if (typeof sha !== 'string' || sha.length === 0) {
    throw new StarterpackError('network', `GitHub did not return a commit SHA for branch ${branch}.`)
  }
  return sha
}

export async function resolveDefaultRefs(owner: string, fetchFn: FetchFn = fetch): Promise<GithubRefs> {
  const defaultBranch = await getDefaultBranch(owner, fetchFn)
  const sha = await resolveBranchSha(owner, defaultBranch, fetchFn)
  return { defaultBranch, sha }
}

export interface RemotePackListing {
  pack: string
  manifest: PackManifest
}

interface TreeItem {
  path?: unknown
  type?: unknown
  sha?: unknown
}

/** List packs by scanning the git tree for `<pack>/starterpack.json` blobs. No persistent clone. */
export async function listRemotePacks(owner: string, fetchFn: FetchFn = fetch): Promise<RemotePackListing[]> {
  const { sha } = await resolveDefaultRefs(owner, fetchFn)
  const url = `${apiBase()}/repos/${owner}/starterpacks/git/trees/${sha}?recursive=1`
  let res: Response
  try {
    res = await fetchFn(url, { headers: authHeaders() })
  } catch (e) {
    throw new StarterpackError('network', `Network failure listing packs: ${String(e)}`)
  }
  if (!res.ok) {
    if (res.status === 404) {
      throw new StarterpackError(
        'ref-not-found',
        `Resolved commit ${sha} not found in ${owner}/starterpacks while listing packs.`,
        'The source may have changed; retry the operation.'
      )
    }
    throw toStarterpackError(res, await readGithubError(res), 'listing packs')
  }
  const j = (await res.json()) as { tree?: unknown; truncated?: boolean }
  if (j.truncated === true) {
    throw new StarterpackError(
      'network',
      `GitHub truncated the file tree while listing packs for @${owner}.`,
      'The repository is too large to list reliably; narrow the repo or retry.'
    )
  }
  if (!Array.isArray(j.tree)) throw new StarterpackError('network', 'GitHub did not return a file tree while listing packs.')
  const manifests = (j.tree as TreeItem[]).filter(
    (t) => t.type === 'blob' && typeof t.path === 'string' && (t.path as string).endsWith(`/${MANIFEST_FILENAME}`)
  )
  const out: RemotePackListing[] = []
  for (const m of manifests) {
    const path = m.path as string
    const segs = path.split('/')
    if (segs.length !== 2) continue
    const pack = segs[0] as string
    if (typeof m.sha !== 'string') {
      throw new StarterpackError('network', `GitHub returned a malformed tree entry for pack "${pack}".`)
    }
    const blob = await fetchBlobForRepo(owner, m.sha, fetchFn)
    let manifest: PackManifest
    try {
      manifest = parseManifest(JSON.parse(blob), `${pack}/${MANIFEST_FILENAME}`)
    } catch (e) {
      if (e instanceof StarterpackError) throw e
      throw new StarterpackError('manifest-invalid', `Invalid manifest in pack "${pack}": not valid JSON.`)
    }
    out.push({ pack, manifest })
  }
  out.sort((a, b) => (a.pack < b.pack ? -1 : 1))
  return out
}

export async function fetchBlobForRepo(owner: string, sha: string, fetchFn: FetchFn = fetch): Promise<string> {
  const url = `${apiBase()}/repos/${owner}/starterpacks/git/blobs/${sha}`
  let res: Response
  try {
    res = await fetchFn(url, { headers: authHeaders() })
  } catch (e) {
    throw new StarterpackError('network', `Network failure fetching manifest blob: ${String(e)}`)
  }
  if (!res.ok) {
    if (res.status === 404) {
      throw new StarterpackError(
        'ref-not-found',
        `GitHub object ${sha} not found in ${owner}/starterpacks while fetching pack content.`,
        'The source may have changed; retry the operation.'
      )
    }
    throw toStarterpackError(res, await readGithubError(res), 'fetching manifest')
  }
  const j = (await res.json()) as { content?: unknown; encoding?: unknown }
  if (typeof j.content !== 'string') throw new StarterpackError('network', 'GitHub blob response had no content.')
  if (j.encoding === 'base64') {
    return Buffer.from(j.content.replace(/\n/g, ''), 'base64').toString('utf8')
  }
  return j.content
}

export interface PackSnapshot {
  sha: string
  defaultBranch: string
  manifest: PackManifest
  files: { path: string; content: string }[]
}

export async function fetchPackSnapshot(owner: string, pack: string, fetchFn: FetchFn = fetch): Promise<PackSnapshot> {
  const { sha, defaultBranch } = await resolveDefaultRefs(owner, fetchFn)
  const treeUrl = `${apiBase()}/repos/${owner}/starterpacks/git/trees/${sha}?recursive=1`
  let treeRes: Response
  try {
    treeRes = await fetchFn(treeUrl, { headers: authHeaders() })
  } catch (e) {
    throw new StarterpackError('network', `Network failure fetching pack snapshot: ${String(e)}`)
  }
  if (!treeRes.ok) {
    const msg = await readGithubError(treeRes)
    if (treeRes.status === 404) throw new StarterpackError('pack-not-found', `Pack "@${owner}/${pack}" not found.`, 'Check the pack name with `starterpack list @owner`.')
    throw toStarterpackError(treeRes, msg, 'fetching pack snapshot')
  }
  const tree = (await treeRes.json()) as { tree?: TreeItem[]; truncated?: boolean }
  if (tree.truncated === true) {
    throw new StarterpackError(
      'network',
      `GitHub truncated the file tree while fetching "@${owner}/${pack}".`,
      'The repository is too large to snapshot reliably; narrow the repo or retry.'
    )
  }
  if (!Array.isArray(tree.tree)) throw new StarterpackError('network', 'GitHub did not return a file tree for the pack snapshot.')
  const prefix = `${pack}/`
  const blobs = (tree.tree as TreeItem[]).filter(
    (t) => t.type === 'blob' && typeof t.path === 'string' && (t.path as string).startsWith(prefix)
  )
  if (blobs.length === 0) {
    throw new StarterpackError('pack-not-found', `Pack "@${owner}/${pack}" not found.`, 'Check the pack name with `starterpack list @owner`.')
  }
  const manifestItem = blobs.find((t) => t.path === `${pack}/${MANIFEST_FILENAME}`)
  if (!manifestItem || typeof manifestItem.sha !== 'string') {
    throw new StarterpackError('manifest-missing', `Pack "@${owner}/${pack}" has no ${MANIFEST_FILENAME}.`)
  }
  const manifestText = await fetchBlobForRepo(owner, manifestItem.sha, fetchFn)
  let manifest: PackManifest
  try {
    manifest = parseManifest(JSON.parse(manifestText), `@${owner}/${pack}/${MANIFEST_FILENAME}`)
  } catch (e) {
    if (e instanceof StarterpackError) throw e
    throw new StarterpackError('manifest-invalid', `Pack "@${owner}/${pack}" has an invalid manifest: not valid JSON.`)
  }
  const files: { path: string; content: string }[] = []
  for (const b of blobs) {
    const fullPath = b.path as string
    if (fullPath === `${pack}/${MANIFEST_FILENAME}`) continue
    if (typeof b.sha !== 'string') {
      throw new StarterpackError('network', `GitHub returned a malformed tree entry for "${fullPath}".`)
    }
    const rel = fullPath.slice(prefix.length)
    if (rel.length === 0) continue
    const content = await fetchBlobForRepo(owner, b.sha, fetchFn)
    files.push({ path: rel, content })
  }
  files.sort((a, b) => (a.path < b.path ? -1 : 1))
  return { sha, defaultBranch, manifest, files }
}

import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { StarterpackError } from './errors.ts'
import { MANIFEST_FILENAME } from './state.ts'
import { parseManifest, type PackManifest } from './manifest.ts'
import { fetchPackSnapshot, listRemotePacks, type PackSnapshot, type RemotePackListing } from './github.ts'

export interface PackSource {
  listPacks(owner: string): Promise<RemotePackListing[]>
  fetchPack(owner: string, pack: string): Promise<PackSnapshot>
}

/** Local filesystem source used for fixtures/tests: <root>/<owner>/<pack>/starterpack.json */
export function localSource(root: string): PackSource {
  async function readPack(owner: string, pack: string): Promise<PackSnapshot> {
    const dir = join(root, owner, pack)
    let entries: string[]
    try {
      entries = await readdir(dir)
    } catch {
      throw new StarterpackError('pack-not-found', `Pack "@${owner}/${pack}" not found in local source ${root}.`)
    }
    if (!entries.includes(MANIFEST_FILENAME)) {
      throw new StarterpackError('manifest-missing', `Pack "@${owner}/${pack}" has no ${MANIFEST_FILENAME}.`)
    }
    const manifestText = await readFile(join(dir, MANIFEST_FILENAME), 'utf8')
    let manifest: PackManifest
    try {
      manifest = parseManifest(JSON.parse(manifestText), `@${owner}/${pack}/${MANIFEST_FILENAME}`)
    } catch (e) {
      if (e instanceof StarterpackError) throw e
      throw new StarterpackError('manifest-invalid', `Pack "@${owner}/${pack}" has an invalid manifest: not valid JSON.`)
    }
    const files: { path: string; content: string }[] = []
    async function walk(rel: string): Promise<void> {
      const abs = join(dir, rel)
      const st = await stat(abs)
      if (st.isDirectory()) {
        for (const e of await readdir(abs)) await walk(rel.length === 0 ? e : `${rel}/${e}`)
        return
      }
      if (rel === MANIFEST_FILENAME) return
      files.push({ path: rel, content: await readFile(abs, 'utf8') })
    }
    await walk('')
    files.sort((a, b) => (a.path < b.path ? -1 : 1))
    // Local sources have no git SHA; use a stable pseudo-sha so state stays well-formed.
    const sha = `local-${owner}-${pack}`
    return { sha, defaultBranch: 'local', manifest, files }
  }

  return {
    async listPacks(owner: string): Promise<RemotePackListing[]> {
      const ownerDir = join(root, owner)
      let entries: string[]
      try {
        entries = await readdir(ownerDir)
      } catch {
        throw new StarterpackError('repo-not-found', `No local packs found for owner "@${owner}" in ${root}.`)
      }
      const out: RemotePackListing[] = []
      for (const e of entries) {
        try {
          const snap = await readPack(owner, e)
          out.push({ pack: e, manifest: snap.manifest })
        } catch (err) {
          if (err instanceof StarterpackError && (err.code === 'manifest-missing' || err.code === 'manifest-invalid')) continue
          throw err
        }
      }
      out.sort((a, b) => (a.pack < b.pack ? -1 : 1))
      return out
    },
    fetchPack: readPack,
  }
}

export function githubSource(): PackSource {
  return {
    listPacks: (owner) => listRemotePacks(owner),
    fetchPack: (owner, pack) => fetchPackSnapshot(owner, pack),
  }
}

/** In tests/e2e, STARTERPACK_SOURCE_DIR points at a local fixture root to avoid network. */
export function defaultSource(): PackSource {
  const root = process.env['STARTERPACK_SOURCE_DIR']
  if (root !== undefined && root.length > 0) return localSource(root)
  return githubSource()
}

import { describe, expect, it, vi } from 'vitest'
import { getDefaultBranch, listRemotePacks, fetchPackSnapshot, resolveDefaultRefs } from '../src/github.ts'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

describe('github source', () => {
  it('uses the real default_branch instead of assuming main/master', async () => {
    const fetchFn = vi.fn(async (url: unknown) => {
      if (String(url).endsWith('/repos/acme/starterpacks')) return jsonResponse({ default_branch: 'trunk' })
      throw new Error(`unexpected ${String(url)}`)
    })
    await expect(getDefaultBranch('acme', fetchFn as unknown as typeof fetch)).resolves.toBe('trunk')
  })

  it('resolves default branch then SHA as distinct steps', async () => {
    const fetchFn = vi.fn(async (url: unknown) => {
      const u = String(url)
      if (u.endsWith('/repos/acme/starterpacks')) return jsonResponse({ default_branch: 'develop' })
      if (u.includes('/branches/develop')) return jsonResponse({ commit: { sha: 'sha123' } })
      throw new Error(`unexpected ${u}`)
    })
    await expect(resolveDefaultRefs('acme', fetchFn as unknown as typeof fetch)).resolves.toEqual({
      defaultBranch: 'develop',
      sha: 'sha123',
    })
  })

  it('maps 404 repos to repo-not-found', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 }))
    await expect(getDefaultBranch('nope', fetchFn as unknown as typeof fetch)).rejects.toMatchObject({ code: 'repo-not-found' })
  })

  it('lists packs from the git tree and parses manifests', async () => {
    const manifestB64 = Buffer.from(JSON.stringify({ kind: 'snippet', variables: {} })).toString('base64')
    const fetchFn = vi.fn(async (url: unknown) => {
      const u = String(url)
      if (u.endsWith('/repos/acme/starterpacks')) return jsonResponse({ default_branch: 'main' })
      if (u.includes('/branches/main')) return jsonResponse({ commit: { sha: 's1' } })
      if (u.includes('/git/trees/')) {
        return jsonResponse({ tree: [{ path: 'jwt/starterpack.json', type: 'blob', sha: 'b1' }] })
      }
      if (u.includes('/git/blobs/b1')) return jsonResponse({ content: manifestB64, encoding: 'base64' })
      throw new Error(`unexpected ${u}`)
    })
    const packs = await listRemotePacks('acme', fetchFn as unknown as typeof fetch)
    expect(packs).toHaveLength(1)
    expect(packs[0]?.pack).toBe('jwt')
  })

  it('fetches a pack snapshot at the resolved SHA with provenance', async () => {
    const manifestB64 = Buffer.from(JSON.stringify({ kind: 'snippet', variables: { X: 'desc' } })).toString('base64')
    const fileB64 = Buffer.from('hello X').toString('base64')
    const fetchFn = vi.fn(async (url: unknown) => {
      const u = String(url)
      if (u.endsWith('/repos/acme/starterpacks')) return jsonResponse({ default_branch: 'main' })
      if (u.includes('/branches/main')) return jsonResponse({ commit: { sha: 's9' } })
      if (u.includes('/git/trees/')) {
        return jsonResponse({
          tree: [
            { path: 'jwt/starterpack.json', type: 'blob', sha: 'm1' },
            { path: 'jwt/lib/a.ts', type: 'blob', sha: 'f1' },
          ],
        })
      }
      if (u.includes('/git/blobs/m1')) return jsonResponse({ content: manifestB64, encoding: 'base64' })
      if (u.includes('/git/blobs/f1')) return jsonResponse({ content: fileB64, encoding: 'base64' })
      throw new Error(`unexpected ${u}`)
    })
    const snap = await fetchPackSnapshot('acme', 'jwt', fetchFn as unknown as typeof fetch)
    expect(snap.sha).toBe('s9')
    expect(snap.files).toEqual([{ path: 'lib/a.ts', content: 'hello X' }])
  })

  it('reports missing packs cleanly', async () => {
    const fetchFn = vi.fn(async (url: unknown) => {
      const u = String(url)
      if (u.endsWith('/repos/acme/starterpacks')) return jsonResponse({ default_branch: 'main' })
      if (u.includes('/branches/main')) return jsonResponse({ commit: { sha: 's1' } })
      if (u.includes('/git/trees/')) return jsonResponse({ tree: [] })
      throw new Error(`unexpected ${u}`)
    })
    await expect(fetchPackSnapshot('acme', 'missing', fetchFn as unknown as typeof fetch)).rejects.toMatchObject({
      code: 'pack-not-found',
    })
  })

  it('fails loudly on truncated trees instead of silently missing packs', async () => {
    const fetchFn = vi.fn(async (url: unknown) => {
      const u = String(url)
      if (u.endsWith('/repos/acme/starterpacks')) return jsonResponse({ default_branch: 'main' })
      if (u.includes('/branches/main')) return jsonResponse({ commit: { sha: 's1' } })
      if (u.includes('/git/trees/')) return jsonResponse({ tree: [], truncated: true })
      throw new Error(`unexpected ${u}`)
    })
    const f = fetchFn as unknown as typeof fetch
    await expect(listRemotePacks('acme', f)).rejects.toMatchObject({ code: 'network' })
    await expect(fetchPackSnapshot('acme', 'jwt', f)).rejects.toThrow(/truncated/)
  })

  it('maps a vanished tree SHA to ref-not-found, not repo-not-found', async () => {
    const fetchFn = vi.fn(async (url: unknown) => {
      const u = String(url)
      if (u.endsWith('/repos/acme/starterpacks')) return jsonResponse({ default_branch: 'main' })
      if (u.includes('/branches/main')) return jsonResponse({ commit: { sha: 's1' } })
      if (u.includes('/git/trees/')) return new Response('nope', { status: 404 })
      throw new Error(`unexpected ${u}`)
    })
    await expect(listRemotePacks('acme', fetchFn as unknown as typeof fetch)).rejects.toMatchObject({
      code: 'ref-not-found',
    })
  })

  it('maps a missing blob to ref-not-found, not repo-not-found', async () => {
    const fetchFn = vi.fn(async (url: unknown) => {
      const u = String(url)
      if (u.endsWith('/repos/acme/starterpacks')) return jsonResponse({ default_branch: 'main' })
      if (u.includes('/branches/main')) return jsonResponse({ commit: { sha: 's1' } })
      if (u.includes('/git/trees/')) {
        return jsonResponse({ tree: [{ path: 'jwt/starterpack.json', type: 'blob', sha: 'm1' }] })
      }
      if (u.includes('/git/blobs/m1')) return new Response('gone', { status: 404 })
      throw new Error(`unexpected ${u}`)
    })
    await expect(fetchPackSnapshot('acme', 'jwt', fetchFn as unknown as typeof fetch)).rejects.toMatchObject({
      code: 'ref-not-found',
    })
  })

  it('fails loudly on malformed tree entries instead of dropping files', async () => {
    const manifestB64 = Buffer.from(JSON.stringify({ kind: 'snippet', variables: {} })).toString('base64')
    const fetchFn = vi.fn(async (url: unknown) => {
      const u = String(url)
      if (u.endsWith('/repos/acme/starterpacks')) return jsonResponse({ default_branch: 'main' })
      if (u.includes('/branches/main')) return jsonResponse({ commit: { sha: 's1' } })
      if (u.includes('/git/trees/')) {
        return jsonResponse({
          tree: [
            { path: 'jwt/starterpack.json', type: 'blob', sha: 'm1' },
            { path: 'jwt/lib/a.ts', type: 'blob', sha: 42 },
          ],
        })
      }
      if (u.includes('/git/blobs/m1')) return jsonResponse({ content: manifestB64, encoding: 'base64' })
      throw new Error(`unexpected ${u}`)
    })
    await expect(fetchPackSnapshot('acme', 'jwt', fetchFn as unknown as typeof fetch)).rejects.toThrow(/malformed tree entry/)
  })
})

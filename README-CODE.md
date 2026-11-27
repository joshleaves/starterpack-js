# starterpack

> [!CAUTION]
> This project is not (and will never be) supported. The [README](/README.md) is clear about the why.

GitHub-backed setups and refreshable vendored code snippets with explicit provenance.

```bash
bun install
starterpack setup @owner/setup-pack
starterpack add @owner/snippet
starterpack update @owner/snippet
starterpack list @owner
starterpack list
```

- Packs live in `github.com/<owner>/starterpacks`, addressed as `@owner/pack`.
- Pack manifests are `starterpack.json`; project state is versioned `.starterpack.json`.
- Placeholders are plain strings mapped in the manifest; values are prompted and stored.
- Updates re-render and overwrite, never delete; review with `git diff`.
- Setup commands require per-command approval and never run silently.

Docs: `docs/v0-contract.md` (spec), `docs/authoring.md` (pack authoring).
Fixtures: `fixtures/source/demo/*`. Tests: `bunx vitest run`. Lint: `bunx oxlint`.

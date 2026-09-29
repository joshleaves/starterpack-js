# Starterpack V0 contract

Source of truth for DRE-66. Implements the product model plus DRE-65 research lessons,
as tightened by the implementation Q&A.

## Source model

- Each GitHub owner exposes packs from `github.com/<owner>/starterpacks`.
- Pack identity is `@owner/pack`.
- GitHub is the implicit registry. There is no persistent local clone.
- Resolution is two steps: read the repository's real `default_branch` from GitHub,
  then resolve that branch to an exact commit SHA. Never assume `main`/`master`.
- Provenance records the exact SHA actually rendered. No invented package versions.
- Auth is ephemeral process config (`GITHUB_TOKEN`/`GH_TOKEN` env). Tokens are never
  persisted in pack manifests or project state.
- `STARTERPACK_GITHUB_API` overrides the API base (tests and GitHub Enterprise-style
  setups); the token is sent only to that configured base.
- Snapshots are fetched with one git-tree call plus one blob call per file in V0
  (simple, but chatty for large packs — see backlog tarball work).
- Errors distinguish: repo not found, pack not found, manifest missing/invalid,
  ref not found, auth failure, rate limit, network failure.

## Pack manifest: `starterpack.json`

Lives at `<pack>/starterpack.json` inside the `starterpacks` repo. JSON only.

```json
{
  "kind": "setup | snippet",
  "description": "optional human text",
  "variables": { "<PLACEHOLDER>": "<prompt shown to the user>" },
  "commands": ["git init"],
  "update": true
}
```

- `kind` (required): `setup` scaffolds once and is never updatable; `snippet` vendors
  code and is refreshable unless detached.
- `variables` (optional, default `{}`): maps an arbitrary non-empty placeholder string
  to its prompt description. Placeholders are lexical, not template syntax: any string
  (for example `MY_BASE_CLASS`) may be used so pack code never turns into template goo.
- `commands` (setup only): proposed shell commands. Snippets must not declare commands
  in V0; a manifest that does is invalid.
- `update` (snippet only): `false` detaches the snippet. Setups are always one-shot.

All files in the pack directory except `starterpack.json` are template files, including
nested paths. Rendering applies naive global replacement of every placeholder in both
file paths and file contents (longer placeholders first), sorts outputs by path, and
fails on any unreplaced placeholder or on paths escaping the project (`..`, empty, NUL).

## Project state: `.starterpack.json`

Versioned, human-readable, machine-owned. Humans modify it through the CLI, not by hand.

```json
{
  "version": 1,
  "setup": { "pack": "@owner/setup", "sha": "<commit>", "variables": {} },
  "snippets": {
    "@owner/snippet": { "pack": "@owner/snippet", "sha": "<commit>", "variables": {}, "update": true }
  }
}
```

- `setup` is set once and never updated by any command.
- Each snippet records pack identity, exact source SHA, render variables, and update policy.
- There is deliberately no per-file ownership list in V0 (see file policy).

## Variables

- Values come from project configuration (stored in `.starterpack.json`), never from ENV.
- CLI accepts `--var NAME=value` repeats as prompt defaults, but V0 always prompts
  interactively with stored/flag values as defaults. Non-interactive runs require all
  values via `--var` (or reuse stored values on update).
- Missing or empty values for declared placeholders are hard errors.

## File policy (V0)

- Plan first (fetch, validate, render fully), mutate second. State advances only after
  all writes succeed; a failed refresh never advances the stored SHA. If writes fail
  partway, the error reports how many files were written so the tree can be reviewed
  before retrying.
- Updates re-render and overwrite the files produced by the new snapshot. They never
  delete files the new version no longer produces.
- Snippets do not own generated files. Local edits are expected; refresh overwrites and
  intentionally leaves the tree dirty. The user reviews with `git diff` / `git add -p`.
- Overwriting an existing file with different contents prints a warning naming the path.
- No merge, conflict markers, patch reconciliation, inject-into-file, migrations, tag
  ordering, per-path skip lists, or snippet shell hooks in V0.

## Setup commands

- Display each exact command and require explicit per-command approval (`y/N`).
- No blanket yes-to-all in V0. Rejecting skips that command and continues.
- Non-interactive runs skip command execution and print what would have run.
- Approved commands run in the foreground until they exit; interrupt a hung command
  with Ctrl-C like any other terminal process. V0 sets no timeout so long installs work.
- Starterpack never depends on the target being a git repo.

## CLI

```
starterpack setup @owner/pack [--var K=V ...]
starterpack add @owner/pack [--var K=V ...]
starterpack update @owner/pack [--var K=V ...]
starterpack list [@owner]
```

- `setup` refuses when `.starterpack.json` already has a setup; wrong kinds are rejected
  with guidance toward the correct subcommand.
- `add` refuses duplicates; `update` refuses unknown or `update:false` snippets.
  If the source newly declares `update:false`, one final refresh applies and the
  snippet detaches; later updates are refused.
- Bare `list` shows installed setup/snippets; `list @owner` shows remote packs with kinds.
- Exit code `0` on success, non-zero on usage, validation, source, or render errors.

# Authoring packs

Create a `starterpacks` repo under your GitHub user or org: `github.com/<owner>/starterpacks`.
Each top-level directory is one pack. `starterpack list @owner` discovers them.

## Minimal setup

```
starterpacks/
  my-setup/
    starterpack.json
    README.md
    src/MY_BASE_CLASS.ts
```

`my-setup/starterpack.json`:

```json
{
  "kind": "setup",
  "description": "My starter",
  "variables": {
    "MY_PROJECT_NAME": "Your project name",
    "MY_BASE_CLASS": "Your base class name"
  },
  "commands": ["git init", "bun install"]
}
```

Template files use the placeholder strings verbatim (`MY_BASE_CLASS`, not `{{...}}`).
Pick placeholders unlikely to collide with real code. On `setup`, the user is prompted
for each variable; values are stored in the project's `.starterpack.json` and every
occurrence in paths and contents is replaced.

## Minimal snippet

```json
{
  "kind": "snippet",
  "description": "JWT helpers",
  "variables": {
    "MY_BASE_CLASS": "Your base class name"
  }
}
```

Add with `starterpack add @owner/pack`, refresh with `starterpack update @owner/pack`.
Refresh re-renders current source at the latest commit and overwrites outputs. Files the
new version stops producing are left in place; local edits are overwritten and left dirty
for `git diff` review. Set `"update": false` to hand ownership to the user permanently.
If you add `"update": false` to an already-tracked snippet, users get one final refresh
that detaches them; afterwards `starterpack update` refuses that snippet.

## Rules

- `starterpack.json` is required and must be valid JSON with `kind: setup | snippet`.
- Only setups may declare `commands`. Snippet commands are rejected.
- Only snippets may use `"update": false`.
- Every file next to the manifest is rendered (except the manifest itself). Keep packs small.
- Placeholders are plain strings; rendering is global find-and-replace, longest first.
- Do not rely on `main`/`master`: resolution uses your repo's actual default branch and
  pins the exact commit SHA as provenance.
- Never ask users for secrets in variables and never read ENV; values live in project state.

## Non-goals (V0)

No merging, conflict markers, partial-file injection, migrations, version ordering,
per-file skips, snippet hooks, or multi-provider sources. Overwrite plus git review is
the whole update story.

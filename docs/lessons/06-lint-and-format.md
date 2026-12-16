# Lesson 06: Linting, formatting and line endings

**Date:** 2026-12-16
**Roadmap step:** oxlint + Prettier, first commit, push to GitHub (end of Phase 0)
**Files:** [`.gitattributes`](../../.gitattributes) · [`.oxlintrc.json`](../../apps/api/.oxlintrc.json) · [`.prettierrc`](../../apps/api/.prettierrc) · [`.prettierignore`](../../apps/api/.prettierignore) · [`package.json`](../../apps/api/package.json) scripts
**Docs:** https://oxc.rs/docs/guide/usage/linter · https://prettier.io/docs/rationale · https://git-scm.com/docs/gitattributes#_eol

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Linter** | A tool that reads code and reports *likely bugs and bad patterns* (a promise you forgot to `await`, an unused variable). It doesn't change how the code looks. | `ng lint` (angular-eslint), `next lint` (ESLint) |
| **Formatter** | A tool that rewrites code so it *looks* the same everywhere: quotes, commas, indentation, line endings. It doesn't care what the code does. | Prettier, same tool |
| **oxlint** | A linter written in Rust (part of the Oxc project). It implements ESLint's main rules and runs 50–100× faster. Nest 12's default (ADR-009). | Faster ESLint |
| **Type-aware linting** | Rules that need TypeScript's type information, e.g. "this expression is a `Promise` that nobody awaits". Turned on with `--type-aware`. | `@typescript-eslint` with `parserOptions.project` |
| **Rule severity** | `"off"`, `"warn"` or `"error"`. An error makes `npm run lint` fail, which also fails CI later. | Same in ESLint |
| **CRLF / LF** | How a line ends. Windows: `\r\n` (CRLF, "carriage return + line feed"). Linux/macOS: `\n` (LF). Invisible in the editor, but a different byte in the file. | Same everywhere |
| **`core.autocrlf`** | A Git setting. Git for Windows sets it to `true` by default: store LF in the repo, but convert to CRLF on checkout. | (none) |
| **`.gitattributes`** | A committed file with per-path Git rules. `eol=lf` overrides each developer's `autocrlf`, so the rule lives in the repo and not on one person's machine. | (none) |
| **Normalise** | Rewrite files so they match the line-ending rules. | (none) |

## 2. Linter vs formatter: why two tools

```
            ┌──────────────── your .ts file ────────────────┐
            │                                               │
   oxlint ──┤  "Is this code probably WRONG?"               │──► report (you fix it)
            │   e.g. prisma.$connect() without await        │
            │                                               │
 Prettier ──┤  "Does this code LOOK like the house style?"  │──► rewrites the file
            │   e.g. "double" → 'single' quotes             │
            └───────────────────────────────────────────────┘
```

They used to overlap: old ESLint configs had style rules (`quotes`, `indent`) that fought with Prettier. Today the split is clear. The linter handles correctness and the formatter handles looks, so neither tool has rules that fight the other.

Why bother with a formatter at all? So nobody argues about style in a pull request, and diffs only show real changes. Prettier offers very few options on purpose (see "rationale" in the docs).

## 3. Our config files

### [`.oxlintrc.json`](../../apps/api/.oxlintrc.json)

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "ignorePatterns": ["src/generated/**"],
  "rules": {
    "typescript/no-explicit-any": "off",
    "typescript/no-floating-promises": "error"
  },
  "env": { "node": true }
}
```

| Line | Why |
|---|---|
| `$schema` | Gives VS Code autocomplete and red squiggles for typos in this file. |
| `ignorePatterns: src/generated/**` | The Prisma client is generated code (Lesson 04). We don't lint code we don't write. |
| `no-explicit-any: off` | Nest's default. Allows `any`. We still avoid it by habit; we may turn this to `"warn"` later. |
| `no-floating-promises: error` | **The important one.** A "floating" promise is one that nobody `await`s or `.catch()`es. If it fails, the error is lost or crashes the process. Example: `this.prisma.$connect();` without `await` in `onModuleInit`. This rule needs type info, which is why the script uses `--type-aware`. |
| `env.node` | Tells oxlint that Node globals (`process`, `Buffer`) exist. |

On top of these, oxlint runs its default `correctness` category: rules for code that is almost certainly a bug (e.g. comparing with `NaN`, unreachable code).

### [`.prettierrc`](../../apps/api/.prettierrc)

```json
{ "singleQuote": true, "trailingComma": "all" }
```

Everything else is Prettier's default: 2-space indent, 80-column lines, semicolons, **`endOfLine: "lf"`**. That last default is why Prettier complained about our CRLF files.

`trailingComma: "all"` puts a comma after the last item in multi-line lists. Then adding an item changes one line in the diff instead of two.

### [`.prettierignore`](../../apps/api/.prettierignore)

`src/generated/`, for the same reason as the lint ignore.

### Scripts in [`package.json`](../../apps/api/package.json)

| Script | Does | Changes files? |
|---|---|---|
| `npm run lint` | `oxlint --type-aware src/ test/` | No (oxlint has `--fix`, we don't use it by default) |
| `npm run format` | `prettier --write ...` | **Yes**: rewrites files |
| `npm run format:check` | `prettier --check ...` (**new**) | No: only reports, and fails if anything is unformatted |

`format:check` exists for CI (Phase 7). A CI job should *check* and fail. It should never rewrite code on the server.

## 4. The line-ending bug, step by step

What we saw: `prettier --check` failed on `app.controller.ts`, `app.controller.spec.ts`, `app.service.ts`. The code was fine. The line endings were wrong.

`git ls-files --eol` shows the line endings of every file, in the repo (`i/`) and on disk (`w/`):

```
i/lf    w/crlf  attr/                 	HANDOFF.md
i/lf    w/crlf  attr/text=auto eol=lf 	apps/api/src/app.service.ts
```

So the **repo** had LF (good), but **the working copy** had CRLF in 15 files. Why?

1. Git for Windows sets `core.autocrlf=true` system-wide, which means "convert to CRLF on checkout".
2. Some files were checked out before any `.gitattributes` existed, so they got CRLF.
3. Nest had generated an `apps/api/.gitattributes`, but that one only applies inside `apps/api/`. Root files (`HANDOFF.md`, `.gitignore`, `docs/`) still followed `autocrlf`.

The fix:

```gitattributes
# .gitattributes (repo root)
* text=auto eol=lf
*.bat text eol=crlf
*.png binary
*.pdf binary
...
```

| Rule | Meaning |
|---|---|
| `* text=auto` | For every file, Git guesses whether it's text or binary. |
| `eol=lf` | Text files: LF in the repo **and** LF on checkout, whatever `autocrlf` says. |
| `*.bat text eol=crlf` | Windows batch scripts break with LF, so they keep CRLF. |
| `*.pdf binary` | Never touch the bytes and never show a text diff. Needed later for uploaded lab reports; changing bytes in a PDF corrupts it. |

We deleted `apps/api/.gitattributes`, so one file at the root is the single source of truth.

A new `.gitattributes` **does not rewrite files already on disk**, so we re-checked-out the 15 files:

```bash
git ls-files --eol | grep w/crlf     # list them
rm <file> && git checkout -- <file>  # Git writes it again, now with LF
git ls-files --eol | grep -c w/crlf  # 0
```

This was safe because the working tree was clean (nothing uncommitted in those files). Only line endings changed; `git diff` showed nothing for them.

> **Alternative you'll see online:** `git add --renormalize .`. That fixes line endings **in the repo** (the `i/` column). Ours were already LF there; only the disk copies were wrong, so we needed a fresh checkout instead.

> **Why LF and not CRLF?** Our code runs in Linux containers (Docker, Phase 7) and on Linux CI. Shell scripts with CRLF fail there (`/bin/sh^M: bad interpreter`). VS Code, Node, Git and Prettier all handle LF fine on Windows.

## 5. What we verified

| Check | Result |
|---|---|
| `git ls-files --eol \| grep -c w/crlf` | 0 ✅ |
| `npm run lint` | no problems ✅ |
| `npm run format:check` | "All matched files use Prettier code style!" ✅ |
| `npm run test` | 14/14 ✅ |
| `npm run test:e2e` | 2/2 ✅ (real Postgres) |
| `npm run build` | ✅ |

## Gotchas

- **New files from VS Code may still be CRLF on disk.** Git converts them to LF when you commit (thanks to `.gitattributes`), but Prettier may flag them before that. Fix: click `CRLF` in the VS Code status bar and pick `LF`, or set `"files.eol": "\n"` in your VS Code settings.
- **`npm run format` rewrites files.** Run it before committing, not halfway through a review.
- **Lint passing doesn't mean the code is correct.** It only means none of the rules matched. Tests check behaviour.
- **Don't format generated code.** If you ever see thousands of Prettier changes in `src/generated/`, the ignore file is missing.

## Exercise

1. **Break the lint.** In `prisma.service.ts`, remove the `await` before `this.$connect()`. Run `npm run lint`. Read the message, then put the `await` back.
2. **Break the format.** Change some `'single'` quotes to `"double"` in `app.service.ts`. Run `npm run format:check` (fails), then `npm run format` (fixes it). Look at `git diff`.
3. **See line endings.** Run `git ls-files --eol | head`. Explain the `i/`, `w/` and `attr/` columns in your own words.
4. **Format on save.** Install the Prettier VS Code extension and turn on "Format On Save" for this workspace. Make a messy edit and save.

## Check yourself

1. What's the difference between a linter and a formatter? Give one example problem for each.
2. What is a floating promise, and why is it dangerous in `onModuleInit`?
3. Why does `no-floating-promises` need `--type-aware`?
4. What's the difference between CRLF and LF, and why did Prettier flag our files?
5. What does `core.autocrlf=true` do, and why is `.gitattributes` better than asking everyone to change it?
6. Why did adding `.gitattributes` not fix the files already on disk?
7. `npm run format` vs `npm run format:check`: which one belongs in CI, and why?
8. Why mark `*.pdf` as `binary`?

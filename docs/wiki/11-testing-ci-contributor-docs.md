# 11 — Testing, CI & Contributor Docs

## Unit tests

- Runner: Node's built-in test runner — `npm test` → `node --test tests/**/*.test.ts`, using
  `node:test` and `node:assert/strict`. No bundler, no Jest/Vitest.
- Because tests import TypeScript directly, engine modules under `src/lib/**` that tests import must
  use **relative imports with `.ts` extensions** (e.g. `../../types/index.ts`), not `@/...`
  (`allowImportingTsExtensions` is enabled in `tsconfig.json`). `tsconfig.json` excludes `tests/`.
- Tests target the pure engines, not React components or Supabase.

| Suite (`tests/`) | Covers |
|---|---|
| `admin-portal.test.ts` | provisioning, suspension rules, policy validation, departments/terms |
| `auth-engine.test.ts` | domain checks, password/email helpers, account merge |
| `class-lifecycle.test.ts` | class deletion guards, enrolment summaries |
| `cross-module-sync.test.ts` | Scenario A/B, discrepancy detection |
| `curved-tab-sidebar.test.ts` | sidebar engine geometry/motion/nav items |
| `data-cache.test.ts` | TTL, tags, in-flight dedup |
| `drop-and-accounts.test.ts` | drop engine and account linking |
| `grade-and-account-fixes.test.ts` | grade edge cases and account fixes |
| `gradebook-engine.test.ts` | blank vs zero, weights, PH scale |
| `landing-rail-features.test.ts` | landing camera rail specification |
| `list-filter.test.ts` | `filterAndSortStudents` |
| `notifications.test.ts` | notification formatters |
| `roll-call-engine.test.ts` | roll-call state machine & hotkeys |
| `roster-engine.test.ts` | TSV parsing, alphabetical sorting, validation |
| `routing-engine.test.ts` | `parsePortalPathname`, `isAuthorizedForRoute`, redirects |
| `schedule-calendar.test.ts` | timetable engine |
| `session-and-excuse-engine.test.ts` | date generation, FDA exemptions, excuse approval |
| `smart-matching.test.ts` | join-request matching |
| `stagger-transition.test.ts` | stagger timings & reduced motion |
| `student-portal.test.ts` | personal summary, excuse validation, merged timetable |
| `types-and-roles.test.ts` | role/permission helpers |

> Test counts quoted in repo docs differ (`AGENTS.md` says 67, `HANDOFF.md` says 128); run
> `npm test` for the current number.

## Other checks

```bash
npm run lint        # ESLint 9 with eslint-config-next (core-web-vitals + typescript)
npx tsc --noEmit    # type-check src/
npm run build       # prebuild node-pin check → next build → postbuild .next/version.json
```

## CI (`.github/workflows/ci.yml`)

Workflow `CI`, job **"Lint, test, build"** on `ubuntu-latest`, triggered by pushes to `main`, all
pull requests and `workflow_dispatch`. Steps: checkout → `setup-node` with `node-version-file: .nvmrc`
and npm cache → `npm ci` → `npm run lint` → `npm test` → `npm run build`. Concurrency group
`ci-${{ github.ref }}` cancels superseded runs; permissions are `contents: read`; CI never deploys.

`.github/workflows/relock.yml` (manual) regenerates `package-lock.json` on Linux
(`npm install --package-lock-only`), verifies `npm ci`, and commits the lock — needed because
Windows npm omits Linux/WASM optional packages. After any dependency change:

```bash
gh workflow run relock.yml
git pull
gh workflow run ci.yml
```

## Deploy

- Vercel Git integration deploys `main` (`vercel.json`: `framework: "nextjs"`). **A push to `main`
  is a production deploy.**
- `scripts/preflight-deploy.mjs --live https://koalify.joshuaturtoga.dev` — pre-deploy gate (checks
  the `CI` workflow is green on the exact commit via `gh`, plus other mechanical checks; supports
  `--first-deploy`, `--no-ci`, `--require`, `--path`).
- `scripts/write-version.mjs` writes `.next/version.json` (`{ commit, builtAt }`) so the live
  `version.json` identifies the deployed commit.
- Rollback: Vercel instant rollback.

## Contributor workflow (from `AGENTS.md` / `HANDOFF.md`)

1. **Check first** — write a failing test (or browser check for UI) before the change.
2. **Code structure** — one canonical implementation per operation; rules in actions, mechanics in
   `src/lib` services.
3. **Clarity pass** on changed code only.
4. **Scan** — gitleaks, semgrep, osv-scanner on the diff; any secret is blocking.
5. **Review loop** — fix blocking/major findings from a fresh-context review.
6. **Commit locally**; pushing to `main` deploys, so push only when the owner approves.

House rules to respect in every change: admin academic isolation, `P/L/E/A` only, null ≠ 0 scores,
configurable tardy ratio/FDA threshold, design tokens only. Before using any dependency, read its
real source (`opensrc path <package>` or `node_modules/`), and for Next.js read
`node_modules/next/dist/docs/`.

## Related repo documents

- `README.md` — quick start.
- `AGENTS.md` — agent/contributor rules, stack, build loop, deploy gate.
- `DOCUMENTATION.md` — full product specification (design system, roles, portal specs).
- `HANDOFF.md` — project snapshot, codebase map, backlog.
- `Changes-for-Koalify.md`, `UPDATE2.md`, `Implement System Updates from File.md` and the
  "Continue …" files — historical change specifications/backlogs.

# 01 — Getting Started

## Prerequisites

- **Node.js `24.18.1`** — pinned in `.nvmrc`. `npm run build` runs `prebuild` →
  `scripts/check-node-pin.mjs`, which fails if any package in `package-lock.json` declares an
  `engines.node` range the pin does not satisfy.
- npm (the repo is ESM: `"type": "module"` in `package.json`).
- A Supabase project (Auth, Postgres, Storage, Realtime).

## Install and run

```bash
npm install
cp .env.example .env.local   # then fill in values
npm run dev                  # http://localhost:3000
```

## Environment variables (`.env.example`)

| Variable | Scope | Used by |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | `src/lib/supabase/env.ts` (`SUPABASE_URL`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | `src/lib/supabase/env.ts` (`SUPABASE_ANON_KEY`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | `src/lib/supabase/admin-client.ts` → `POST /api/admin/provision-instructor` |
| `NEXT_PUBLIC_SITE_URL` | public | production host URL |

`isSupabaseConfigured()` returns `true` only when both public variables are non-empty. When it is
false there are **no placeholder fallbacks**: `createClient()` (browser and server) returns `null`,
`src/proxy.ts` no-ops, and `src/components/auth-portal.tsx` renders `SupabaseSetupNotice`.

## Database setup

Run the SQL files in `supabase/migrations/` in order in the Supabase SQL editor (or
`supabase db push`):

1. `001_initial_schema.sql` — enums, tables, helper functions, RLS, storage buckets, triggers
2. `002_excuse_management.sql` — students can edit/cancel pending excuse slips
3. `003_comprehensive_notifications.sql` — notification triggers + `excuse-documents` bucket
4. `004_academic_terms_and_class_notes.sql` — `system_policies.academic_terms`, `class_notes`
5. `005_grades_assessments_and_account_dedup.sql` — grade RPCs + student account merge
6. `006_system_policies_defaults.sql` — seeds the `system_policies` row (`id = 1`)
7. `007_koalify_updates.sql` — roster drop fields, `profiles.ub_id_url`, `profile-avatars` bucket

One-off scripts:

- `supabase/create_admin_account.sql` — create/promote a System Administrator (edit email/password first).
- `supabase/fix_faculty_provisioning.sql` — adds `must_reset_password`, patches `handle_new_user()` to preserve instructor roles, fixes instructors previously provisioned as students.

See [Data Platform Layer](./09-data-platform-layer.md) for schema details.

## npm scripts (`package.json`)

| Script | Command | Notes |
|---|---|---|
| `dev` | `next dev` | Turbopack dev server |
| `build` | `next build` | `prebuild`: `check-node-pin.mjs`; `postbuild`: `write-version.mjs .next` writes `.next/version.json` (`{commit, builtAt}`) |
| `start` | `next start` | |
| `lint` | `eslint` | `eslint.config.mjs` extends `eslint-config-next` core-web-vitals + typescript |
| `test` | `node --test tests/**/*.test.ts` | Node's built-in runner, no bundler |

Type-check with `npx tsc --noEmit` (note `tsconfig.json` excludes `tests/`).

## Next.js configuration (`next.config.ts`)

- `images.remotePatterns`: `https://*.supabase.co/storage/v1/object/public/**`
- `cacheComponents: true`, `partialPrefetching: true`
- `experimental.agentUpgrade: "security"`
- Turbopack rule loading `*.css` through `@tailwindcss/turbopack`

> `AGENTS.md`: this Next.js version has breaking changes; read `node_modules/next/dist/docs/`
> before writing framework-level code.

## First login

1. Create an admin with `supabase/create_admin_account.sql`.
2. Sign in at `/login`; you land on `/admin/overview`.
3. Provision instructors from **User Directory** (they must change their temporary password on
   first login — see [Authentication](./04-authentication.md)).
4. Students self-register at `/register` with an `@universityofbohol.edu.ph` address.

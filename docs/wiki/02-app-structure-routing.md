# 02 — App Structure & Routing

## Repository layout

| Path | Role |
|---|---|
| `src/app/` | App Router pages/layouts, `globals.css`, metadata images, API route |
| `src/proxy.ts` | Next.js 16 Proxy (formerly middleware) — refreshes Supabase auth cookies |
| `src/features/auth/auth-context.tsx` | `AuthProvider` / `useAuth()` |
| `src/components/` | Presentation layer (hubs, workspace tabs, overlays, modals, landing) |
| `src/components/shared/` | `Footer.tsx`, `student-list-controls.tsx` |
| `src/lib/<domain>/` | Pure engines: `admin`, `attendance`, `auth`, `cache`, `classes`, `export`, `grades`, `roster`, `routing`, `schedule`, `sidebar`, `student`, `sync`, `transitions` |
| `src/lib/data/` | Supabase data-access modules |
| `src/lib/supabase/` | `client.ts`, `server.ts`, `admin-client.ts`, `env.ts` |
| `src/types/index.ts` | Canonical domain types |
| `supabase/` | SQL migrations and one-off scripts |
| `tests/` | 21 `*.test.ts` suites (`node:test`) |
| `scripts/` | `check-node-pin.mjs`, `write-version.mjs`, `preflight-deploy.mjs` |

Conventions (`AGENTS.md`): files `kebab-case`, components `PascalCase`, functions `camelCase`;
server-only code (`admin-client.ts`) is never imported by client components.

## Route map

Every page under `src/app` is a client component (`"use client"`).

| URL | File | Renders |
|---|---|---|
| `/` | `src/app/page.tsx` | `SplashScreen` + `LandingPage`; authenticated users are redirected to `getLastActivePath(activeView) ?? getRoleDefaultRoute(activeView)` |
| `/login` | `src/app/(auth)/login/page.tsx` | `AuthLoginScreen` (inside `Suspense`) |
| `/register` | `src/app/(auth)/register/page.tsx` | `AuthRegisterScreen` |
| `/forgot-password` | `src/app/(auth)/forgot-password/page.tsx` | `AuthOtpResetScreen` |
| `/admin` | `(portal)/admin/page.tsx` | redirects to `/admin/overview` |
| `/admin/{overview,users,classes,policies}` | `(portal)/admin/*/page.tsx` | `<AdminHub activeTab=... />` |
| `/instructor` | `(portal)/instructor/page.tsx` | redirects to `/instructor/today` |
| `/instructor/today` | `(portal)/instructor/today/page.tsx` | `<InstructorHub activeTab="today" />` |
| `/instructor/schedule` | `(portal)/instructor/schedule/page.tsx` | `<InstructorHub activeTab="calendar" />` |
| `/instructor/classes` | `(portal)/instructor/classes/page.tsx` | `<InstructorHub activeTab="classes" />` |
| `/instructor/classes/[classId]` | `.../[classId]/page.tsx` | redirects to `.../roster` |
| `/instructor/classes/[classId]/[tab]` | `.../[classId]/[tab]/page.tsx` | `ClassWorkspace` (tab ∈ `roster`, `accounts`, `attendance`, `grades`, `notes`; anything else → `roster`). Query `?rollCall=true` / `?gradingToday=true` auto-launch overlays |
| `/student` | `(portal)/student/page.tsx` | redirects to `/student/today` |
| `/student/{today,classes,timetable,requests}` | `(portal)/student/*/page.tsx` | `<StudentHub activeTab=... />` |
| `POST /api/admin/provision-instructor` | `src/app/api/admin/provision-instructor/route.ts` | Admin-only faculty provisioning |

The auth pages all follow the same pattern: when `!isLoading && isAuthenticated` they
`router.replace(getRoleDefaultRoute(activeView))` and render nothing.

## Layouts

- `src/app/layout.tsx` — loads Geist, Geist Mono, Poppins and Righteous via `next/font/google`,
  sets site metadata (`metadataBase: https://koalify.joshuaturtoga.dev`, OpenGraph/Twitter banner),
  and wraps everything in `<AuthProvider>`.
- `src/app/(portal)/layout.tsx` — wraps children in `<Suspense fallback={<PortalSkeletonShell />}>`
  and `<PortalShell>` (see [Portal Shell & Navigation](./05-portal-shell-navigation.md)).

## Routing engine (`src/lib/routing/routes.ts`)

| Export | Behavior |
|---|---|
| `ROUTES` | Constant registry of all auth/instructor/admin/student paths; `ROUTES.instructor.classWorkspace(classId, tab = "roster")` |
| `WorkspaceTab` | `"roster" \| "accounts" \| "attendance" \| "grades" \| "notes"` |
| `getRoleDefaultRoute(role)` | `instructor → /instructor/today`, `admin → /admin/overview`, `student → /student/today` |
| `parsePortalPathname(pathname)` | Returns `{ role, tab, classId, workspaceTab, isWorkspace }`; detects `/instructor/classes/:id/:tab` workspaces and defaults invalid tabs to `roster` |
| `isAuthorizedForRoute(role, pathname)` | Public routes (`/`, `/login`, `/register`, `/forgot-password`) always allowed; otherwise the first path segment must equal `role` |
| `resolvePostLoginRedirect(redirectTo, role)` | Honors `redirectTo` only when authorized and not an auth page |
| `getLastActivePath(role)` / `setLastActivePath(role, path)` | Persist last portal path per role in `localStorage` under `academiatrack_last_active_path_<role>` |

`src/lib/auth/permissions.ts` has a second, roles-array-based check, `canAccessRoute(roles, pathname)`,
plus `getAvailableViews()` and `switchActiveView()` for multi-role profiles.

## Proxy (`src/proxy.ts`)

`proxy(request)` creates a `createServerClient` from `@supabase/ssr` bound to request/response
cookies and calls `supabase.auth.getUser()` — this triggers token refresh and cookie rotation. The
`config.matcher` excludes `_next/static`, `_next/image`, `favicon.ico` and image extensions. It does
**not** perform role authorization; that happens in `PortalShell` and in RLS.

## Supabase clients (`src/lib/supabase/`)

| File | Function | Notes |
|---|---|---|
| `client.ts` | `createClient()` | Memoized `createBrowserClient`; `null` if unconfigured |
| `server.ts` | `async createClient()` | `createServerClient` over `next/headers` `cookies()`; `setAll` swallows errors in Server Components |
| `admin-client.ts` | `createAdminClient()` | Service-role client, `autoRefreshToken/persistSession: false`; **server only**, bypasses RLS |
| `env.ts` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `isSupabaseConfigured()` | |

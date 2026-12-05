# 00 — Koalify Overview

Koalify (repository `attendance-system`, originally scaffolded as *AcademiaTrack*) is a multi-role
**Digital Class Record & Attendance Management System** for the **University of Bohol**. It
digitizes class rosters, rapid daily roll-call, categorized gradebooks with cross-module
attendance sync, excuse-slip resolution, join-request smart matching and real-time academic
standing.

- Production: <https://koalify.joshuaturtoga.dev/> (Vercel, Git integration on `main`)
- Stack: Next.js App Router (`next` `^16.5.0` in `package.json`; the Proxy file `src/proxy.ts` is the Next.js 16 replacement for `middleware.ts`), React `19.3.0`, TypeScript (strict), Tailwind CSS 4, Supabase (Auth, Postgres + RLS, Storage, Realtime), `three` for landing visuals, `lucide-react` icons.
- Node pin: `24.18.1` (`.nvmrc`, enforced by `scripts/check-node-pin.mjs` on `prebuild`).

> Note: `README.md` and `AGENTS.md` describe the stack as "Next.js 15" and mention Framer Motion.
> The installed code uses Next.js 16 (`package.json`) and has **no** Framer Motion dependency;
> motion is implemented with CSS transitions plus `src/lib/transitions/stagger-transition.ts`
> and `src/lib/sidebar/sidebar-engine.ts`.

## Roles (RBAC)

Defined in `src/types/index.ts` as `type Role = "admin" | "instructor" | "student"` and mirrored by
the Postgres enum `public.user_role` (`supabase/migrations/001_initial_schema.sql`).

| Role | How the account is created | Default landing route | Can mutate grades/attendance? |
|---|---|---|---|
| `student` | Self-registration at `/register`, restricted to `@universityofbohol.edu.ph` (`isUniversityEmail` in `src/lib/auth/auth-engine.ts` + `handle_new_user()` trigger) | `/student/today` | No (can submit/edit/cancel own excuse slips only) |
| `instructor` | Provisioned by an admin via `POST /api/admin/provision-instructor` (`must_reset_password: true`) | `/instructor/today` | Yes, only for classes where `classes.instructor_id = auth.uid()` and the account is not suspended (`is_class_instructor()`) |
| `admin` | Promoted manually with `supabase/create_admin_account.sql` | `/admin/overview` | **Never** — strict academic data isolation |

Role defaults come from `ROLE_DEFAULT_ROUTES` / `getRoleDefaultRoute()` in
`src/lib/routing/routes.ts`. `canUserModifyAcademicRecords(role)` in `src/lib/auth/permissions.ts`
returns `true` only for `"instructor"`, and `assertAcademicMutationPermitted()` in
`src/lib/admin/admin-portal-engine.ts` throws for suspended actors and for `activeView === "admin"`.

## Architecture: role routing and the RBAC boundary

```mermaid
flowchart TD
    Browser[Browser request] --> Proxy["src/proxy.ts<br/>proxy(): refresh Supabase session cookies"]
    Proxy --> Root["src/app/layout.tsx<br/>AuthProvider (src/features/auth/auth-context.tsx)"]
    Root --> Landing["/ (src/app/page.tsx)<br/>SplashScreen + LandingPage"]
    Root --> AuthGroup["(auth) group<br/>/login /register /forgot-password"]
    Root --> PortalGroup["(portal) group layout<br/>PortalShell (src/components/portal-shell.tsx)"]

    Landing -- "authenticated" --> Redirect["getLastActivePath() or getRoleDefaultRoute()"]
    AuthGroup -- "authenticated" --> Redirect

    PortalGroup --> Guard{"Session guard<br/>isAuthenticated?<br/>isAuthorizedForRoute(activeView, path)?"}
    Guard -- "no session" --> Login["/login?redirectTo=..."]
    Guard -- "wrong role" --> Redirect
    Guard -- "admin" --> AdminHub["/admin/* → AdminHub"]
    Guard -- "instructor" --> InstructorHub["/instructor/* → InstructorHub / ClassWorkspace"]
    Guard -- "student" --> StudentHub["/student/* → StudentHub"]

    AdminHub -. "read-only academic data" .-> RLS
    InstructorHub -- "academic mutations" --> RLS
    StudentHub -- "own rows + excuse slips" --> RLS
    RLS[("Supabase Postgres<br/>Row-Level Security<br/>is_admin() / is_class_instructor() / is_own_roster_row()")]
```

The client-side guard (in `PortalShell`) is a UX convenience; the real boundary is Supabase RLS.
For example, `attendance_write`, `grade_items_write` and `student_grades_write` only allow
`public.is_class_instructor(class_id)` — admins are intentionally **not** granted write access.

## Architecture: data flow

```mermaid
flowchart LR
    subgraph UI["src/components (render only)"]
      Hubs["InstructorHub / StudentHub / AdminHub"]
      WS["ClassWorkspace<br/>roster · accounts · attendance · grades · notes"]
      Overlays["RapidRollCallOverlay / RapidGradingOverlay"]
    end
    subgraph Ctx["Contexts"]
      Auth["AuthProvider / useAuth()"]
      Portal["PortalShell / usePortal()"]
    end
    subgraph Engines["src/lib/* pure engines (unit-tested)"]
      E1["attendance/*  grades/*  sync/*"]
      E2["roster/*  schedule/*  student/*  admin/*"]
    end
    subgraph Data["src/lib/data/* (Supabase access)"]
      D["classes · roster · attendance · grades<br/>notes · notifications · profiles · admin"]
    end
    Cache["src/lib/cache/data-cache.ts<br/>appCache (TTL + tags + in-flight dedup)"]
    SB[("Supabase<br/>Postgres + RLS · RPCs · triggers<br/>Storage · Realtime")]
    API["src/app/api/admin/provision-instructor<br/>(service-role, server only)"]

    Hubs --> Portal --> Auth
    WS --> Engines
    Overlays --> Engines
    WS --> Data
    Hubs --> Data
    Data --> Cache
    Data --> SB
    Auth --> SB
    Hubs -- "admin provisioning" --> API --> SB
    SB -- "Realtime notifications channel" --> Hubs
```

Layering rule (`AGENTS.md`): *components render, hooks orchestrate, lib does the work*. Pure
business rules live in `src/lib/<domain>/*-engine.ts` (imported by tests with relative `.ts`
paths), Supabase I/O lives in `src/lib/data/*.ts`, and domain types live in `src/types/index.ts`.

## Non-negotiable domain rules

1. Admins cannot create/edit/delete grades or attendance (UI, API and RLS).
2. Attendance statuses are exactly `P`, `L`, `E`, `A` (`AttendanceStatus`, enum `attendance_status`).
3. `score === null` (blank/missing) is **not** `0`; blanks are excluded from denominators
   (`calculateCategoryScore` in `src/lib/grades/gradebook-engine.ts`).
4. Tardy ratio (default 3 lates = 1 absence) and FDA threshold (default 4) are configurable via
   `class_policies` / `system_policies` (see [Instructor Workspace](./06-instructor-workspace.md)
   for current gaps).
5. Design tokens "Alabaster & Academic Garnet" (`#7C1D26`) in `src/app/globals.css`.

## Wiki pages

| # | Page | Covers |
|---|---|---|
| 01 | [Getting Started](./01-getting-started.md) | Install, env vars, Supabase setup, scripts |
| 02 | [App Structure & Routing](./02-app-structure-routing.md) | `src/` layout, route groups, routing engine, proxy |
| 03 | [Domain Concepts & Types](./03-domain-concepts-types.md) | `src/types/index.ts`, statuses, sessions, grading |
| 04 | [Authentication](./04-authentication.md) | Auth UI, `AuthProvider`, provisioning, suspension |
| 05 | [Portal Shell & Navigation](./05-portal-shell-navigation.md) | `PortalShell`, curved sidebar, design system |
| 06 | [Instructor Workspace](./06-instructor-workspace.md) | Hub, attendance + FDA, roll-call, sessions, excuses, gradebook, roster, notes |
| 07 | [Student Portal](./07-student-portal.md) | Today, classes, timetable, requests, notifications |
| 08 | [Admin Portal](./08-admin-portal.md) | Oversight, user directory, class oversight, policies |
| 09 | [Data Platform Layer](./09-data-platform-layer.md) | Schema/migrations, RLS, data modules, cache, sync, export |
| 10 | [Landing Page](./10-landing-page.md) | Landing layout, curtain footer, Three.js visuals |
| 11 | [Testing, CI & Contributor Docs](./11-testing-ci-contributor-docs.md) | `node:test`, CI, deploy gate, build loop |
| 12 | [Glossary](./12-glossary.md) | Terms used across the codebase |

# 05 — Portal Shell & Navigation

## `PortalShell` (`src/components/portal-shell.tsx`)

Mounted by `src/app/(portal)/layout.tsx` for every `/admin`, `/instructor` and `/student` page.
Responsibilities:

1. **Session guard** — when not loading: unauthenticated users are sent to
   `/login?redirectTo=<path>`; if `!isAuthorizedForRoute(activeView, pathname)` they are sent to
   `getRoleDefaultRoute(activeView)`; otherwise `setLastActivePath(activeView, pathname)`.
2. **Instructor class state** — `loadClasses()` reads `appCache.get("visible_classes")` first, then
   `listVisibleClasses(supabase)`; it runs when `activeView === "instructor"`.
3. **Portal context** — `usePortal()` returns `PortalContextValue`:
   `classes`, `isLoadingClasses`, `classesError`, `loadClasses`, `createClass`, `deleteClass`,
   `selectedClass`, `openClass(cls, { tab, rollCall, gradingToday })`, `closeClass()`.
   `openClass` pushes `/instructor/classes/:id/:tab` with optional `?rollCall=true&gradingToday=true`.
4. **Navigation** — builds sidebar items (role tabs, or the five workspace tabs while a class is
   open) and a workspace header (`← All Classes`, course code • section, course title).
5. **Account notices** — `SuspensionNoticeBanner` when `currentUser.isSuspended`;
   `FirstTimePasswordModal` when `mustResetPassword`.
6. **Transitions** — content is keyed by `transitionKey` (`<view>-<classId>-<tab>`) and wrapped in
   `StaggeredView`.

Workspace tabs (`WORKSPACE_TABS`): `roster` "Class Roster", `accounts` "Koalify Accounts",
`attendance` "Attendance System", `grades` "Grades", `notes` "Class Notes".

## Role navigation (`src/lib/sidebar/sidebar-engine.ts`)

`getRoleNavigationItems(role)`:

| Role | Items |
|---|---|
| instructor | Today's Hub (`/instructor/today`), Weekly Timetable (`/instructor/schedule`, id `calendar`), All Classes (`/instructor/classes`) |
| admin | System Oversight, User Directory, Class Oversight, Policy & Terms |
| student | Today's Hub, My Enrolled Classes, Weekly Timetable, Join Requests & Appeals |

`handleTabChange` in `PortalShell` maps tab ids back to URLs (`calendar → /instructor/schedule`).

## Curved sidebar (`src/components/sidebar.tsx`)

`Sidebar` (re-exported as `Navbar` from `navbar.tsx`) renders an "inverted curved tab" whose active
pill slides between items. Geometry and motion come from `sidebar-engine.ts`:

- `CURVED_TAB_DURATION_MS = 587`, `CURVED_TAB_EASING`, `CURVED_TAB_CORNER_RADIUS_PX = 14`
- `CURVED_TAB_TOP_GRADIENT` / `CURVED_TAB_BOTTOM_GRADIENT` draw the concave corners
- `computeTabTransform`, `findActiveTabIndex` (clamped), `getSidebarAriaAttributes`
- `resolveSidebarMotionTransition(prefersReducedMotion)` returns `"none"` for reduced motion

CSS variables for the sidebar live in `src/app/globals.css` (`--sidebar-bg: #EAEAEF`,
`--panel-color`, `--item-height: 48px`, …).

## Page transitions ("BrewedOps motion")

`src/components/staggered-view.tsx` (`StaggeredView`, phases `idle | leaving | arriving`) staggers
child blocks using `src/lib/transitions/stagger-transition.ts`:

- Standard: `STAGGER_PER_BLOCK_DELAY_MS = 70`, `STAGGER_MAX_DELAY_MS = 350`,
  leave `250 ms ease-in`, arrive `450 ms cubic-bezier(0.32, 0.72, 0, 1)`,
  offset `translateY(10px) scale(0.94)`.
- Notch (synced with the sidebar): `NOTCH_SIDEBAR_DURATION_MS = 587`, leave 190 ms, arrive 340 ms,
  35 ms/block up to 120 ms.
- `resolveStaggerTransitionConfig` honors reduced motion; `extractMaxBlockIndex` reads block indices.

## Shared UI primitives

| Component | Purpose |
|---|---|
| `BrandLogo` | Koalify logo (light/dark variants, sizes) |
| `ClientPortal` | Portals modals to `document.body`, optional scroll lock |
| `EmptyState` | Production "clean slate" empty states (no mock data) |
| `DepartmentLabel` / `DepartmentBadge` | Full name on wide screens, code on compact |
| `shared/student-list-controls.tsx` | Search / sort / filter bar backed by `filterAndSortStudents` |
| `shared/Footer.tsx` | Portal and landing footer |
| `SplashScreen` | Intro splash on `/` |

## Design system ("Minimalist Academic Glass")

Tokens are declared as CSS variables in `src/app/globals.css` (source: `DOCUMENTATION.md` §2B):

| Token | Value |
|---|---|
| `--canvas-bg` | `#FAFAFA` |
| `--surface-card` | `#FFFFFF` |
| `--primary-garnet` | `#7C1D26` |
| `--garnet-hover` | `#5E141B` |
| `--garnet-tint` | `#FDF2F3` |
| `--ink-primary` / `--ink-secondary` | `#09090B` / `#71717A` |
| `--border-subtle` | `#E4E4E7` |
| `--pill-p-*` (Present) | text `#047857`, bg `#ECFDF5`, border `#A7F3D0` |
| `--pill-l-*` (Late) | text `#B45309`, bg `#FFFBEB`, border `#FDE68A` |
| `--pill-e-*` (Excused) | text `#1D4ED8`, bg `#EFF6FF`, border `#BFDBFE` |
| `--pill-a-*` (Absent) | text `#BE123C`, bg `#FFF1F2`, border `#FECDD3` |

Glass surfaces use `bg-white/75` + `backdrop-blur`. Fonts loaded in `src/app/layout.tsx`: Geist,
Geist Mono, Poppins, Righteous. House rule: never hardcode colors outside these tokens.

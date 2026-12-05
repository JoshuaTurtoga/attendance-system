# Project Handoff: Koalify (`attendance-system`)

> **Purpose:** Complete context, architecture, rules, backlog, and development workflow to seamlessly hand off this project to GPT (or any coding agent).
> **Last Verified State:** Commit `8e14ecf` on `main` (`origin/main` synced), **128/128** unit tests passing (`npm test`), untracked backlog file [`Changes-for-Koalify.md`](file:///c:/Users/joshu/Documents/GitHub/attendance-system/Changes-for-Koalify.md) in the repo root.

---

## 1. Project Snapshot

- **Product Name:** **Koalify** *(originally scaffolded as AcademiaTrack)*
- **Description:** Multi-role university Digital Class Record & Attendance Management System (`admin`, `instructor`, `student`) built for the **University of Bohol** (`@universityofbohol.edu.ph`). Digitizes class rosters, rapid daily attendance roll-call, categorized gradebooks with cross-module attendance sync, excuse slip resolution, join-request smart matching, and real-time academic standing notifications.
- **Repository:** `https://github.com/JoshuaTurtoga/attendance-system.git`
- **Production URL:** `https://koalify.joshuaturtoga.dev/`
- **Hosting / Deploy:** Vercel (Next.js App Router, Git integration auto-deploys on push to `main`).
- **Owner / Developer:** Joshua (Timezone: `UTC+8`, plain explanations, concise answers unless detail is requested).

---

## 2. Tech Stack & Environment

- **Framework:** Next.js `16.4.1` (App Router, Turbopack, `src/proxy.ts` Next.js 16 Proxy replacing legacy `middleware.ts`)
  - *Important:* Read `node_modules/next/dist/docs/` before making framework-level Next.js changes (`AGENTS.md` Next.js 16 notice).
- **UI & Styling:** React `19.3.0`, TypeScript `^5` (`strict: true`), Tailwind CSS `^4`, `lucide-react` `^1.57.0`, `three` `^0.187.0`
- **Backend & Auth:** Supabase (`@supabase/supabase-js` `^2.118.0`, `@supabase/ssr` `^0.12.7`) — Auth, PostgreSQL + Row-Level Security (RLS) + RPCs + triggers, Storage (`excuse-documents` etc.), Realtime.
- **Node.js Pin:** `24.18.1` via `.nvmrc` (enforced on `prebuild` by `scripts/check-node-pin.mjs`).
- **Module System:** ESM (`"type": "module"` in `package.json`).

### Environment Variables (`.env.example`)
- `NEXT_PUBLIC_SUPABASE_URL` — Public Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Public Supabase anon/publishable key
- `SUPABASE_SERVICE_ROLE_KEY` — **Server-only** (used in `src/app/api/admin/provision-instructor/route.ts` via `src/lib/supabase/admin-client.ts`; never expose to browser)
- `NEXT_PUBLIC_SITE_URL` — Production host URL

> **Security Note:** `.env.example` previously had Supabase credentials in commit `14201f8`. It was sanitized in commits `4c0e244` and `8e14ecf`; if keys have not yet been rotated in the Supabase Dashboard, remind Joshua to rotate them.

---

## 3. Codebase Map

| Path | Role |
|---|---|
| `src/app/` | App Router pages & layouts: `/` (landing + splash), `/login`, `/register`, `/forgot-password`, `/admin/{overview,users,classes,policies}`, `/instructor/{today,schedule,classes,classes/[classId]/[tab]}`, `/student/{today,classes,timetable,requests}`, and `/api/admin/provision-instructor`. |
| `src/proxy.ts` | Next.js 16 Proxy refreshing Supabase auth cookies on navigation. |
| `src/features/auth/` | `auth-context.tsx` — client auth provider, session & profile state. |
| `src/components/` | Presentation layer (render only; business logic belongs in `src/lib/`): `class-workspace.tsx`, `class-roster-table.tsx`, `class-attendance-sheet.tsx`, `class-grades-matrix.tsx`, `rapid-roll-call-overlay.tsx`, `rapid-grading-overlay.tsx`, `join-request-queue.tsx`, `excuse-slip-resolution-modal.tsx`, `instructor-hub.tsx`, `student-hub.tsx`, `admin-hub.tsx`, `sidebar.tsx`, `landing-page.tsx`, etc. |
| `src/lib/admin/` | `admin-portal-engine.ts` (account provisioning helpers, suspension rules, department/term/policy config) |
| `src/lib/attendance/` | `attendance-engine.ts`, `roll-call-engine.ts`, `session-engine.ts` (roll-call state, P/L/E/A hotkeys, session date generation, FDA standing, excuse resolution) |
| `src/lib/auth/` | `auth-engine.ts`, `permissions.ts` (`@universityofbohol.edu.ph` validation, 11 UB departments, email/ID helpers) |
| `src/lib/cache/` | `data-cache.ts` (in-memory TTL + tag invalidation cache) |
| `src/lib/classes/` | `class-lifecycle-engine.ts` (class deletion guards & enrolment summaries) |
| `src/lib/data/` | Supabase data-access layer: `admin.ts`, `attendance.ts`, `classes.ts`, `grades.ts`, `notes.ts`, `notifications.ts`, `profiles.ts`, `roster.ts` |
| `src/lib/export/` | `excel-export.ts` (multi-sheet SpreadsheetML `.xls`/Excel workbook export) |
| `src/lib/grades/` | `gradebook-engine.ts` (categorized weights, blank/null vs `0` handling, PH grading scale, eligible student checks) |
| `src/lib/roster/` | `roster-engine.ts`, `smart-matching-engine.ts` (TSV clipboard roster parsing, alphabetical sorting, join-request matching by ID/name) |
| `src/lib/routing/` | `routes.ts` (route constants, role-boundary checks, post-login redirects) |
| `src/lib/schedule/` | `timetable-engine.ts` (schedule parsing, conflict detection, 12-hour formatting) |
| `src/lib/sidebar/` | `sidebar-engine.ts` (curved inverted-tab sidebar geometry & motion config) |
| `src/lib/student/` | `student-portal-engine.ts` (personal summary, excuse validation, merged timetable, request formatters) |
| `src/lib/supabase/` | `client.ts`, `server.ts`, `admin-client.ts`, `env.ts` |
| `src/lib/sync/` | `cross-module-sync.ts` (Scenario A skip absent / Scenario B auto-attendance from grades / discrepancy detection) |
| `src/lib/transitions/` | `stagger-transition.ts` (page stagger timings & reduced-motion handling) |
| `src/types/index.ts` | Canonical domain types (`Role`, `AttendanceStatus`, `ClassType`, `AcademicClass`, `RosterStudent`, `ClassSession`, `AttendanceRecord`, `ExcuseRequest`, `JoinRequest`, `GradeItem`, `StudentGrade`, etc.) |
| `supabase/migrations/` | Non-destructive SQL migrations `001_initial_schema.sql` through `006_system_policies_defaults.sql` (plus `create_admin_account.sql`, `fix_faculty_provisioning.sql`). |
| `tests/` | 19 unit test suites (`*.test.ts`) using Node's native `node:test` + `node:assert/strict`. |
| `scripts/` | `check-node-pin.mjs`, `write-version.mjs`, `preflight-deploy.mjs`. |

### Architecture Rules
- **Layering:** Components render, hooks orchestrate, `src/lib/` does the work. Keep API/data logic out of components and server-only code (`admin-client.ts`, `SUPABASE_SERVICE_ROLE_KEY`) out of client components.
- **Naming:** Files `kebab-case`, React components `PascalCase`, functions `camelCase`.
- **Node Test Imports:** `npm test` executes `node --test tests/**/*.test.ts` directly without a bundler, so `src/lib/**` modules imported by tests must use **relative imports** (not `@/...`) and `.ts` extensions where imported by tests (`allowImportingTsExtensions: true` is enabled in `tsconfig.json`). Note that `tsconfig.json` excludes `tests/`.

---

## 4. Non-Negotiable Domain & Design Rules

1. **Strict Academic Data Isolation:** Admins **cannot** create, edit, or delete grades or attendance records—only the verified instructor assigned to a class may mutate academic state (enforced in UI, API, and Supabase RLS).
2. **Role & Registration Boundaries:**
   - Roles: `"admin" | "instructor" | "student"`.
   - Students self-register **only** with `@universityofbohol.edu.ph`. Personal email domains must be blocked.
   - Instructors **cannot** self-register; they are strictly provisioned by Admins via `/api/admin/provision-instructor` (`must_reset_password: true` until changed).
3. **Attendance Statuses:** Strictly `"P" | "L" | "E" | "A"` (Present, Late, Excused, Absent). No other status codes.
4. **Zero vs Missing Grades:** `score === null` / `is_missing = true` means ungraded/missed. `score === 0` means the student took the assessment and scored `0`. **Never conflate `null` with `0`.**
5. **Configurable Academic Policies:** Tardy Ratio (default `3` Lates = `1` Absence) and FDA thresholds (default `4`) must read from per-class or `system_policies`, never hardcoded.
6. **Production Clean Slate:** No hardcoded mock/demo arrays in app UI—render clean empty states when Supabase returns no rows.
7. **Design System ("Minimalist Academic Glass"):**
   - Canvas: `#FAFAFA` (`bg-zinc-50`), Elevated Cards: `#FFFFFF`, Frosted Glass: `rgba(255, 255, 255, 0.75)` + `backdrop-blur-md`, Borders: `1px` `#E4E4E7` (`border-zinc-200/80`).
   - Primary Brand Accent: Academic Garnet `#7C1D26` (hover `#5E141B`, soft tint `#FDF2F3`).
   - Status Tokens: Emerald (`P`), Amber (`L`), Blue (`E`), Rose (`A`).
   - Never hardcode arbitrary off-token colors.

---

## 5. The Workflow We Are Using (BrewedOps Agentic Framework)

This project follows `AGENTS.md`, Joshua's global rules (`~/.gemini/GEMINI.md`), and the **BrewedOps Agentic Framework**. Follow this workflow for every task:

### A. Collaboration & Planning Discipline
1. **Small Steps:** Build **one small piece at a time**—do not batch giant changes across the whole app in one pass.
2. **Plan First:** For anything bigger than a small change, write a short plan first covering: **Goal**, **What "done" looks like**, **Which files change**, and **How it will be checked**. Ask Joshua before guessing on anything ambiguous or high-effort.
3. **Real Package Code (`opensrc` / Local Source):** Before writing code that uses any third-party package, inspect its actual source/types (`opensrc path <package>` or read directly in `node_modules/`—for Next.js, also check `node_modules/next/dist/docs/`). Cite the file read; never guess method names or options.
4. **Honesty & Verification:** Never invent facts, symbols, or outputs. Mark unconfirmed items `[CONFIRM: X]`. Only an actual command execution after the final edit earns the word `"verified"`.

### B. The 6-Step Build Loop (Per Small Change)
- **Step 0 — Check First (TDD):**
  Before writing implementation code, write a failing unit test in `tests/` (or a browser check for UI) that proves the feature/fix is missing. Implement until it passes. Never declare "done" if tests, lint, or build fail.
- **Step 1 — Code Structure (`code-structure`):**
  Keep **one** canonical version of each operational step. Extract repeated operational logic into `src/lib/` services. Actions/handlers own the rules; services own the mechanics.
- **Step 2 — Clarity Pass:**
  Review *only* the code you changed: achieve the same behavior in fewer lines, eliminate nested ternaries and clever one-liners, and do not refactor untouched code.
- **Step 3 — Security & Static Scan (`scanloop`):**
  Scan the diff for secrets (`gitleaks`), SAST issues (`semgrep --metrics=off`), and dependency CVEs (`osv-scanner`) before code review. Any secret found is blocking.
- **Step 4 — Fresh-Context Review Loop (`greploop`):**
  Review the diff across three orthogonal lenses (**Correctness**, **Security & Contracts**, **Quality Gates**, scored 1–5) from a fresh context (subagent or clean review pass). Fix every **blocking** and **major** finding and re-review until clean. Keep diffs small so reviews converge.
- **Step 5 — Commit Locally Only:**
  Commit locally with a clear conventional commit message (`feat(...)`, `fix(...)`, `refactor(...)`, `test(...)`, `chore(...)`).
  **NEVER `git push` automatically.** Ask Joshua first—`main` is connected to Vercel and pushing triggers a live deployment. Local commit = `"done"`, not `"live"`.

### C. CI, Dependency Relock & Production Deploy (`ship`)
- **CI (`.github/workflows/ci.yml`):** Runs on every push to `main` and every PR on `ubuntu-latest` with Node `24.18.1`:
  `npm ci` → `npm run lint` → `npm test` → `npm run build`.
- **Dependency Changes on Windows:** Because Windows `npm` omits Linux/WASM optional packages from `package-lock.json`, after **any** `package.json` dependency change run:
  ```bash
  gh workflow run relock.yml
  git pull
  gh workflow run ci.yml
  ```
- **Deploy Gate:**
  - **Only deploy when Joshua explicitly says `"deploy"` for the specific change** (a push to `main` counts as a deploy).
  - Run `node scripts/preflight-deploy.mjs --live https://koalify.joshuaturtoga.dev` and confirm it passes.
  - Prepare rollback before deploying (Vercel instant rollback), list every commit going live, and back up/confirm DB migrations if SQL changed.
  - After deploy, verify `https://koalify.joshuaturtoga.dev/version.json` matches the deployed commit and verify the changed feature on the live site.

### D. Long-Term Memory (Notes)
- Project notes live at `C:/Users/joshu/agent-notes/10 - Projects/attendance-system/` (`overview.md` + dated logs).
- Check those notes before searching the web when touching past decisions.
- When Joshua says `"save progress"`, write/update a dated Markdown note there (what changed, what went wrong, what to remember), then commit locally (ask before pushing).

---

## 6. Essential Commands

```bash
npm run dev          # Local Next.js dev server (Turbopack)
npm test             # Run all 128 unit tests (node --test tests/**/*.test.ts)
npm run lint         # Run ESLint 9
npm run build        # Node pin check + next build + writes .next/version.json
npx tsc --noEmit     # Type-check src/ (note: tsconfig.json excludes tests/)

# Pre-deploy verification
node scripts/preflight-deploy.mjs --live https://koalify.joshuaturtoga.dev
```

---

## 7. Next Up: Pending Backlog (`Changes-for-Koalify.md`)

There is an untracked specification file in the repo root: [`Changes-for-Koalify.md`](file:///c:/Users/joshu/Documents/GitHub/attendance-system/Changes-for-Koalify.md). Break these into small, testable vertical slices following the Build Loop above:

1. **General List & Rapid-Workflow UX:**
   - Sorting, filtering, and searching on attendance, grades, and other relevant lists.
   - Auto-center active student card in Rapid Roll Call & Rapid Grading; show `current / total` fraction + optional progress bar.
   - Rapid Roll Call & Rapid Grading name search (explicit search box + type-to-search when no input is focused), highlighting matches and jump-to-match navigation.
   - Confirmation prompt before saving attendance or grade changes; exit confirmation listing ungraded/unmarked students (`Continue Recording`, `Save & Exit`, `Exit Without Saving`).
2. **New Tab & Account Linking (`Koalify Accounts`):**
   - New instructor workspace tab `Koalify Accounts` (separate from `Class Roster`) to manage joined accounts, approve join requests, and link a Koalify account to a roster student (also optionally available from `Class Roster`).
3. **Dropping Students & Drop-Eligibility Warnings:**
   - Instructor can drop a student from the Class Roster with a mandatory reason; dropped students remain in the class list shaded red, excluded from Rapid Roll Call / Rapid Grading, and locked from new grades/attendance; linked Koalify account receives a notification with the reason.
   - Automatic flagging/highlighting of drop-eligible students (e.g., consecutive absences) with click action to either **Drop** or **Send Warning Notification**.
4. **Per-Student Inspector:**
   - Select a student in Class Roster to view and edit their individual grades and attendance.
5. **Attendance Sheet & Roll-Call Updates:**
   - `"Generate Dates"` button when an attendance sheet has no dates.
   - Explicit `"Edit Mode"` toggle before table cells become editable (confirm save/discard + optional change summary on exit/tab switch).
   - Prompt `"For what date?"` before Rapid Roll Call starts (default `"Today"` only if class meets today) + clear active-date indicator during roll call.
   - `"Mark All Blank Cells as Absent"` button for a selected day.
6. **Grades & Rapid Grading Updates + Bugfix:**
   - Rename `"Categorized Grades"` → `"Grades"`, and `"Maximum Score (Points)"` → `"Total Possible Score (TPS)"`.
   - Polish Rapid Grading card UI and button redundancies.
   - Add `"Search and Grade"` mode (alongside renamed `"Alphabetical Order"` mode) for unsorted paper stacks: search dropdown (arrow/Enter selection, already-graded students sorted last with `"Already Graded"` badge + overwrite confirmation) → input score → Enter to save & loop.
   - Add `"Mark as Absent"` button in Rapid Grading (syncing to attendance) and show `"Marked as Absent in Attendance"` indicator if already marked absent on that date (while still allowing grading).
   - **Bugfix:** Auto-commit/save the score currently typed in the Rapid Grading input field when the input or student card loses focus so cards marked as graded never save blank scores on exit.
7. **Student POV Enhancements:**
   - Polish grades & attendance view UI.
   - Allow students to upload a **UB ID picture** (visible to instructors in `Koalify Accounts` and linked `Class Roster` rows) and a **Profile Picture**.

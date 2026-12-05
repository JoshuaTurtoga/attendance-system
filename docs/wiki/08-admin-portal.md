# 08 — Admin Portal

Routes `/admin/{overview,users,classes,policies}` render
`<AdminHub activeTab=... />` (`src/components/admin-hub.tsx`, `AdminTab =
"overview" | "users" | "classes" | "policies"`). Rules live in
`src/lib/admin/admin-portal-engine.ts`; persistence in `src/lib/data/admin.ts` and
`src/lib/data/profiles.ts`.

**Strict academic data isolation:** admins see users, classes and enrolment counts, but are
blocked from creating or editing grades and attendance. RLS write policies for
`attendance_records`, `grade_items`, `student_grades`, `class_sessions` and `roster_students` only
allow `is_class_instructor(class_id)`; admins get read access via `is_admin()` where needed.
`assertAcademicMutationPermitted()` throws a "Strict Academic Privacy Violation" when
`actor.activeView === "admin"`.

## Data loading

`AdminHub` loads `listProfiles()`, `listVisibleClasses()` (admins are class members via
`is_class_member` → `is_admin()`), `listRosterCounts()` and `fetchSystemPolicy()`, caching in
`appCache`.

## Tabs

| Tab | Sidebar label | Features |
|---|---|---|
| `overview` | System Oversight | Institution-wide counts (users by role, classes, enrolment) |
| `users` | User Directory | Search/role filter (`filterUsers`), provision instructors (`AdminProvisionModal`), suspend/reactivate (`canSuspendUser`, `toggleUserSuspension`, `setSuspension`), department management (`AdminDepartmentModal`) |
| `classes` | Class Oversight | Read-only list of all classes with instructor, schedule (`formatTime12Hour`), enrolment count and a term filter |
| `policies` | Policy & Terms | Active term, academic terms, mini-term cycles, late-to-absent ratio, FDA threshold, departments (`AdminTermConfigModal`) |

## Instructor provisioning

`AdminProvisionModal` validates input with `provisionInstructorAccount()` (required names, email,
department; duplicate-email check), generates a temporary password with
`generateTemporaryPassword()` (`Temp-<4 letters><4 digits>!`), and posts to
`/api/admin/provision-instructor`. The full server flow is documented in
[Authentication](./04-authentication.md#instructor-provisioning).

## Suspension

- `canSuspendUser(target, currentUserId)` — cannot suspend yourself or any admin account.
- `toggleUserSuspension()` flips `isSuspended` or throws the reason.
- DB trigger `prevent_admin_suspension()` enforces the same rules server-side.
- Effects: see [Authentication → Suspension](./04-authentication.md#suspension).

## System policy

`SystemPolicyConfig`: `activeTerm`, `academicTerms?`, `miniTerm?`, `lateToAbsentRatio`,
`maxAbsenceThreshold`, `departments`. Stored as the single row `system_policies.id = 1`
(seeded by `006_system_policies_defaults.sql`).

- `fetchSystemPolicy()` — selects the row; if the `academic_terms` column is missing it falls back
  to a reduced select; missing values fall back to `DEFAULT_SYSTEM_POLICY`.
- `saveSystemPolicy()` — persists the config (RLS `system_policies_write` is admin-only).
- `validateSystemPolicyConfig()` — active term required; ratio 1–5; FDA threshold 2–10; at least
  one department; active term must be in `academicTerms`.
- `parseMiniTermCycles()` splits strings like `"Prelim, Midterm, Semi-Final, Final"` or
  `"Prelim - Midterm - Finals"`.
- Term helpers: `addAcademicTerm`, `removeAcademicTerm`, `setActiveAcademicTerm`.

## Departments

Departments are `"Name: CODE"` strings (`formatDepartmentEntry` derives an uppercase code if
missing). `addDepartment`, `updateDepartment`, `deleteDepartment` return a
`DepartmentMutationResult`; `isUserInDepartment`, `countUsersInDepartment`, `getUsersInDepartment`
support the "users in department" view. Renames and deletions cascade to profiles via
`cascadeDepartmentRename()` / `cascadeDepartmentDelete()` in `src/lib/data/admin.ts`.

# 09 — Data Platform Layer

Supabase is the only backend: Postgres (with RLS, RPCs and triggers), Auth, Storage and Realtime.
The app talks to it from the browser with the anon key (RLS-scoped) through `src/lib/data/*`, and
from one server route with the service-role key.

## Schema (`supabase/migrations/001_initial_schema.sql`)

Enums: `user_role`, `attendance_status`, `class_type`, `grade_category`, `session_type`,
`request_status` (see [Domain Concepts](./03-domain-concepts-types.md)).

| Table | Purpose |
|---|---|
| `profiles` | One row per `auth.users` row: names, `roles user_role[]`, `active_view`, department, student number, avatar, `is_suspended`, `must_reset_password`; later `ub_id_url` (007) |
| `classes` | Course code/title, section, type, units, term, mini-term, `instructor_id`, `join_code` |
| `class_policies` | Per-class `late_to_absent_ratio`, `max_absence_threshold`, `fda_enabled` |
| `class_schedules` | Weekly `ScheduleBlock` rows |
| `class_sessions` | Dated sessions with `session_type` |
| `roster_students` | Pre-populated roster rows; `user_id` links a student account; drop fields (007) |
| `join_requests` | Student applications to join a class |
| `attendance_records` | `(class_id, student_id, date) → status`, note, document URL |
| `excuse_requests` | Excuse slips (`submitted_by`, reason, document, status) |
| `grade_items` | Gradebook columns (category, title, max score, weight, date) |
| `student_grades` | `score numeric null` per item/student |
| `notifications` | In-app notifications (`recipient_id`, `kind`, `title`, `body`, `is_read`) |
| `system_policies` | Single row (`id = 1`) with institutional defaults |
| `class_notes` | Class notes/announcements (migration 004) |

Indexes cover the hot foreign keys (`classes_instructor_idx`, `roster_class_idx`,
`attendance_class_date_idx`, …) and `idx_profiles_lower_email`.

### Helper functions (all `security definer`)

| Function | Returns true when |
|---|---|
| `current_roles()` | (returns caller's roles array) |
| `is_admin()` | caller has `admin` |
| `is_class_instructor(class_id)` | caller is `classes.instructor_id` **and** not suspended |
| `is_class_member(class_id)` | admin, the instructor, or a linked roster student |
| `is_own_roster_row(student_id)` | roster row's `user_id = auth.uid()` |
| `is_instructor_for_student(...)` | (007) caller teaches a class where the profile is linked/applying |
| `lookup_class_by_join_code(...)` | resolves a class from its join code for enrolment |
| `check_email_exists(email)` | email already in `profiles` (granted to `anon`) |

### RLS summary

| Table | Read | Write |
|---|---|---|
| `profiles` | self or admin (007 adds instructors of the student) | self or admin |
| `classes` | members or owner | owner instructor, not suspended (insert requires instructor/admin role) |
| `class_policies`, `class_schedules`, `class_sessions`, `roster_students`, `grade_items` | `is_class_member` | `is_class_instructor` |
| `attendance_records` | admin, instructor, own row | `is_class_instructor` only (no admin) |
| `student_grades` | admin, own row, instructor of the item's class | instructor only (no admin) |
| `join_requests` | instructor or requester | insert by requester; update by instructor |
| `excuse_requests` | instructor or submitter | insert by own roster row; update by instructor; students edit/delete own pending (002) |
| `notifications` | recipient | update by recipient; insert by authenticated (003) |
| `system_policies` | everyone authenticated | admin |
| `class_notes` | members, class owner or admin | class owner instructor or admin; inserts require `author_id = auth.uid()` (004) |

### Triggers

- `on_auth_user_created` → `handle_new_user()` (domain check, profile upsert) — see
  [Authentication](./04-authentication.md#database-enforcement).
- `check_admin_suspension` → `prevent_admin_suspension()`.
- `*_touch` → `touch_updated_at()` on profiles, classes, class policies.
- Notification triggers (rewritten in 003): `attendance_notify`, `student_grades_notify`,
  `join_requests_notify`, `excuse_requests_notify`, `class_delete_notify`; plus
  `class_note_notify` (004).
- `on_verified_student_dedup` → `auto_deduplicate_student_account()` (005).

### Storage buckets

| Bucket | Created in | Public | Used for |
|---|---|---|---|
| `student-ids` | 001 | no | Student ID photos |
| `excuse-documents` | 001 (made public in 003) | yes | Excuse slip attachments |
| `profile-avatars` | 007 | yes | Profile pictures |

### Migration history

| File | Change |
|---|---|
| `001_initial_schema.sql` | Enums, tables, helpers, RLS, buckets, realtime, domain trigger |
| `002_excuse_management.sql` | `excuse_delete`, `excuse_update_student`, `excuse_docs_delete` policies |
| `003_comprehensive_notifications.sql` | Notification triggers for all events, `notifications_insert`, `excuse-documents` policies |
| `004_academic_terms_and_class_notes.sql` | `system_policies.academic_terms`, `class_notes` + RLS + `notify_class_note` |
| `005_grades_assessments_and_account_dedup.sql` | RPCs `create_assessment_column`, `bulk_upsert_student_grades`, `normalize_student_id_sql`, `merge_student_accounts`, `auto_deduplicate_student_account` |
| `006_system_policies_defaults.sql` | Seeds row `id = 1` with terms, mini-terms, policy defaults, 11 departments |
| `007_koalify_updates.sql` | `roster_students.is_dropped/drop_reason/dropped_at`, `profiles.ub_id_url`, `is_instructor_for_student`, `profile-avatars` bucket |

Migrations are written to be non-destructive / re-runnable (`create ... if not exists`,
`drop policy if exists`, `do $$ ... exception when duplicate_object`).

## Data modules (`src/lib/data/`)

Each module defines a `*Row` interface (snake_case DB shape), a `*_COLUMNS` select list and a
`map*Row()` mapper to the camelCase domain type, then async functions taking a `SupabaseClient`.

| Module | Main functions |
|---|---|
| `classes.ts` | `listVisibleClasses`, `createClass`, `findClassByJoinCode` (RPC `lookup_class_by_join_code`), `deleteClass`, `getClassStudentStats`, `getClassPolicy` |
| `roster.ts` | `listRoster`, `importRosterStudents`, `listJoinRequests`, `listMyJoinRequests`, `listMyRosterEntries`, `listRosterCounts`, `submitJoinRequest`, `approveJoinRequest`, `declineJoinRequest`, `deleteRosterStudent`, `linkAccountToRosterStudent`, `unlinkAccountFromRosterStudent`, `dropRosterStudent`, `restoreDroppedStudent`, `sendDropWarningNotification` |
| `attendance.ts` | `listSessions`, `upsertSession`, `deleteSession`, `listAttendance`, `listAttendanceForClasses`, `saveAttendance`, `listExcuses`, `listExcusesForClasses`, `submitExcuse`, `approveExcuse`, `declineExcuse`, `updateExcuse`, `cancelExcuse`, `extractStoragePath`, `deleteStorageFile` |
| `grades.ts` | `listGradeItems(ForClasses)`, `createGradeItem` (RPC `create_assessment_column`), `listStudentGrades(ForClasses)`, `saveGrades` (RPC `bulk_upsert_student_grades`), `deleteGradeItem` |
| `notes.ts` | `listClassNotes`, `createClassNote`, `updateClassNote`, `deleteClassNote` |
| `notifications.ts` | `listNotifications`, `markNotificationRead`, `createNotification`, `format*Notification` helpers, `subscribeToNotifications` (Realtime `postgres_changes` INSERT filtered by `recipient_id`) |
| `profiles.ts` | `fetchProfile`, `listProfiles`, `listProfilesByIds`, `setActiveView`, `setSuspension`, `checkEmailRegistered` (RPC `check_email_exists`, cached; `clearEmailCheckCache`), `mergeStudentAccounts` (RPC `merge_student_accounts`), `updateProfileMedia` |
| `admin.ts` | `fetchSystemPolicy`, `saveSystemPolicy`, `cascadeDepartmentRename`, `cascadeDepartmentDelete` |

Mutating functions invalidate cache tags (e.g. `approveJoinRequest` invalidates
`class-<id>`, `roster`, `admin`).

## Caching (`src/lib/cache/data-cache.ts`)

`DataCache` (singleton `appCache`):

- `get(key)` / `set(key, value, ttlMs = 60_000, tags = [])` / `delete(key)` / `clear()`
- `invalidateTag(tag)` drops every key registered under a tag
- `fetchWithCache(key, fetcher, { ttlMs, tags, forceRefresh })` with **in-flight de-duplication**
  (concurrent callers share one promise)

Profile fast-boot helpers `getCachedUserProfile`, `setCachedUserProfile`, `clearCachedUserProfile`
persist the profile in `sessionStorage` (`academiatrack_cached_profile`). `PortalShell` reads
`visible_classes` from the cache before refetching.

## Cross-module sync

`src/lib/sync/cross-module-sync.ts` keeps grades and attendance consistent (Scenario A skip absent,
Scenario B auto-attendance from grades, discrepancy detection). Details in
[Instructor Workspace](./06-instructor-workspace.md#cross-module-sync-srclibsynccross-module-syncts).

## Excel export (`src/lib/export/excel-export.ts`)

`generateMultiSheetExcelXml(data: ExcelWorkbookData)` builds a SpreadsheetML 2003 XML workbook with
three worksheets — **Master Roster**, **Attendance Matrix**, **Categorized Grades** — from
`courseTitle`, `courseCode`, `section`, `term`, `instructorName`, `students`, `sessions`,
`attendanceRecords`, `gradeItems`, `studentGrades`. `downloadExcelWorkbook(data, filename?)` triggers
a browser download. Used by `ClassWorkspace`.

# 06 — Instructor Workspace

The instructor experience has two levels: the **hub** (`/instructor/today|schedule|classes`) and
the per-class **workspace** (`/instructor/classes/[classId]/[tab]`).

## Instructor hub (`src/components/instructor-hub.tsx`)

`InstructorHub` receives `activeTab: InstructorViewTab` (`"today" | "calendar" | "classes"`) and
class data/callbacks from `usePortal()`.

| Tab | Behavior |
|---|---|
| `today` | Today's classes in chronological order (uses `formatTime12Hour`). Each card has quick actions that call `openClass(cls, { tab: "attendance", rollCall: true })` ("Record Attendance Today") or `openClass(cls, { tab: "grades", gradingToday: true })` ("Record Grades Today") |
| `calendar` | `ClassScheduleCalendar` weekly timetable (`src/lib/schedule/timetable-engine.ts`: `WEEKDAYS`, `parseTimeToMinutes`, `filterClassesForDay`, `detectScheduleConflict`); clicking a block opens the workspace |
| `classes` | All classes grid, `CreateClassModal`, `DeleteClassModal` |

**Create class** — `CreateClassModal` loads terms via `fetchSystemPolicy()` and collects course
code/title, section, `classType`, units, term, mini-term, and either a single schedule (days + time
+ room, default `TBA`) or per-day "different rooms and schedules" blocks. The join code comes from
`generateClassCode()` and can be regenerated. `PortalShell.handleCreateClass` →
`createClass()` in `src/lib/data/classes.ts`.

**Delete class** — `DeleteClassModal` loads `getClassStudentStats()` and uses
`canDeleteClass()` / `summarizeClassEnrolment()` / `validateClassDeletionConfirmation()`
(`src/lib/classes/class-lifecycle-engine.ts`); the instructor must type the course code. Deletion
fires the `notify_class_deletion` trigger for enrolled students.

## Class workspace (`src/components/class-workspace.tsx`)

`ClassWorkspace({ academicClass, activeTab, autoLaunchRollCall, autoLaunchGradingToday, onDeleteClass })`
loads, in parallel: `listRoster`, `listJoinRequests`, `listAttendance`, `listSessions`,
`listExcuses`, `listGradeItems`, `listStudentGrades`, `getClassPolicy` and (on the notes tab)
`listClassNotes`. It also:

- runs `detectCrossModuleDiscrepancies()` for today (`SCORE_WHILE_ABSENT`,
  `MISSING_GRADE_WHILE_PRESENT`) and surfaces warnings;
- exports the class to Excel via `downloadExcelWorkbook()`;
- caches via `appCache`.

| Tab | Component |
|---|---|
| `roster` | `ClassRosterTable` (+ `JoinRequestQueue`, `StudentRecordInspectorModal`) |
| `accounts` | `KoalifyAccountsTab` |
| `attendance` | `ClassAttendanceSheet` (+ `RapidRollCallOverlay`, `GenerateSessionsModal`, `ExcuseSlipResolutionModal`) |
| `grades` | `ClassGradesMatrix` (+ `CreateGradeItemModal`, `SelectAssessmentModal`, `RapidGradingOverlay`) |
| `notes` | Inline notes UI + `DeleteClassNoteModal` |

All academic writes are additionally enforced by RLS (`is_class_instructor(class_id)`).

## Attendance sheet (`src/components/class-attendance-sheet.tsx`)

Master grid: rows = students (sorted / filtered by `filterAndSortStudents`), columns = class
sessions. Key handlers:

| Handler | Behavior |
|---|---|
| `handleToggleEditMode` | Cells are **read-only** until "Edit Mode" is enabled; leaving with pending edits prompts save/discard (and a `beforeunload` warning) |
| `handleCellToggle` | Stages a status change for a cell (Edit Mode only; dropped students locked) |
| `handleCommitPendingEdits` / `handleDiscardPendingEdits` | Persist via `saveAttendance()` or drop staged edits |
| `handleMarkAllBlankAsAbsent` | Confirm modal "Mark All Blank Cells as Absent?" for a chosen date |
| `handleSetSessionType` | Marks a date `regular`, `makeup`, `holiday`, `suspended`, `instructor_absence` via `upsertSession()` |
| `handleAddCustomDate` | Adds a make-up/custom date |
| `handleGenerateSessions` | Bulk-creates session dates from `GenerateSessionsModal` ("Generate Dates" button, also shown in the empty state) |
| `handleOpenRollCallPrompt` | Opens the "For what date?" prompt before roll-call (defaults to today only when the class meets today) |
| `handleSaveRollCall` | Saves records returned by the overlay |

### FDA policy

Per-student metrics are computed with `calculateEffectiveAbsencesWithSessions()` from
`src/lib/attendance/session-engine.ts`, using only recorded, non-exempt sessions
(`holiday`/`suspended`/`instructor_absence` are skipped by `isSessionExemptFromFDA`). Badges:
Safe, Warning (one below threshold), FDA (≥ threshold).

Policy values are stored per class in `class_policies` (`late_to_absent_ratio`,
`max_absence_threshold`, `fda_enabled`) and read by `getClassPolicy()` (defaults 3 / 4 / true), with
institution defaults in `system_policies`.

> **Known gap (as of this writing):** the house rule says the tardy ratio and FDA threshold must be
> configurable per class, but `ClassAttendanceSheet` calls
> `calculateEffectiveAbsencesWithSessions(validRecordsForFDA, 4)` with a literal threshold, and both
> `calculateEffectiveAbsencesWithSessions` and `calculateAttendanceMetrics` hardcode
> `Math.floor(late / 3)`. `evaluateDropEligibility()` (roster) and `getClassPolicy()` already honor
> the configured values.

### Sessions and excuse slips

- `generateScheduleDates(schedule, start, end)` returns `YYYY-MM-DD` dates that fall on the class's
  scheduled weekdays. `validateAndComputeScheduleDates()` reports errors (missing dates, inverted
  range, no weekly schedule, no matching days). `computePresetDateRange("18weeks" | "9weeks" | "4weeks")`
  backs the modal's presets.
- `ExcuseSlipResolutionModal` lists pending requests. **Approve** → `approveExcuse()`
  (`src/lib/data/attendance.ts`): sets the attendance cell to `E`, attaches `documentUrl` and a note
  (mirrors `resolveExcuseSlipApproval()`). **Decline** → `declineExcuse()` with a reason
  (mirrors `resolveExcuseSlipDecline()`; the existing status is kept). Triggers in migration 003
  notify the student.

## Rapid Roll-Call overlay (`src/components/rapid-roll-call-overlay.tsx`)

Glass "spotlight" overlay driven by the pure state machine in
`src/lib/attendance/roll-call-engine.ts`:

- `createRollCallSession(students, classId, date)` — excludes dropped students, sorts by last then
  first name, starts at index 0.
- `handleRollCallHotkey(state, key)` — `P`/`L`/`E`/`A` (case-insensitive) marks the current student
  and advances; the last student marks the session complete.
- `advanceRollCallIndex`, `jumpToRollCallIndex`, `updateStudentNote`, `recordStudentStatus`.
- `computeRollCallSummary` (`marked / total`, percentage, per-status counts) drives the progress
  fraction; `finalizeRollCallSession` returns `AttendanceRecord[]` for marked students.

Keyboard (`handleKeyDown`): `Enter`/`ArrowDown` next, `ArrowUp` previous, `Escape` exit (with
confirmation), type-to-search with `Enter` jumping between matches and `Backspace` editing the
query. `handleSaveAndCommit` hands records back to the sheet.

## Gradebook (`src/components/class-grades-matrix.tsx`)

- Columns grouped by category (quiz / exam / performance task) from `GradeItem`s; per-student
  standing from `calculateStudentStanding()` and marks from `convertPercentageToMark()`
  (see [Domain Concepts](./03-domain-concepts-types.md)).
- **Edit Mode** gates inline cell editing; `handleRequestCellSave` → confirm →
  `handleConfirmCellSave` → `saveGrades()` (RPC `bulk_upsert_student_grades`). Dropped students are
  read-only.
- `CreateGradeItemModal` — category, title, "Total Possible Score (TPS)", date with a "Today"
  shortcut; `createGradeItem()` (RPC `create_assessment_column`). "Save & start grading" launches
  rapid grading.
- `handleMarkStudentAbsentFromGrading` writes an `A` via `saveAttendance()` / `upsertSession()`.

### Rapid Grading overlay (`src/components/rapid-grading-overlay.tsx`)

Two modes:

1. **Alphabetical Order** — spotlight stack over `filterActiveRosterForWorkflows(roster)`, auto-centers
   and focuses the score input, type-to-search with match jumping.
2. **Search and Grade** — search dropdown (arrow keys + Enter); already-graded students sort last
   with an "Already Graded" badge and an overwrite confirmation (`handleConfirmSagOverwrite`).

Scores are validated with `validateScoreInput()` (blank ≠ 0). "Mark as Absent" syncs to attendance.
`handleFinalCommit(autoGenAttendance)` saves grades and optionally auto-generates attendance.

### Cross-module sync (`src/lib/sync/cross-module-sync.ts`)

- **Scenario A** — `executeScenarioASkip()`: if attendance exists for the date, students marked `A`
  are skipped during grading (also `determineEligibleStudentsForGrading()` in the gradebook engine).
- **Scenario B** — `executeScenarioBSync()`: if no attendance exists, finds/creates the session and
  marks every scored student (including score `0`) `P` and every unscored student `A`, returning
  `SCENARIO_B_EXPLICIT_NOTICE` (Late/Excused must be adjusted manually).
- `detectCrossModuleDiscrepancies()` flags absent-with-score and present-without-score.

## Roster (`src/components/class-roster-table.tsx`)

- Alphabetical, sequenced roster (`sortRosterAlphabetically` → `SequencedStudent`) with search/sort/filter
  (`filterAndSortStudents`: `name-asc|name-desc|id-asc|program-asc`, filters
  `all|active|dropped|linked|unlinked`).
- Manual inline add (`handleAddInlineSubmit`, `validateStudentRow`) and **clipboard bulk import**:
  `parseClipboardRosterData()` accepts 5-column (`#`, Student Number, Name, Program, Level) or
  4-column TSV from Excel/Sheets; preview → `importRosterStudents()`.
- **Drop** with mandatory reason (`dropRosterStudent()`), **restore** (`restoreDroppedStudent()`).
  Dropped rows stay visible shaded red, are excluded from roll-call/grading and locked
  (`canModifyStudentAcademicData`).
- **Drop eligibility** — `evaluateDropEligibility()` flags students with ≥ 3 consecutive absences
  (`computeConsecutiveAbsences`) or effective absences ≥ the class threshold (uses
  `classPolicy.lateToAbsentRatio`/`maxAbsenceThreshold`); actions: Drop or
  `sendDropWarningNotification()`.
- Quick-link a Koalify account (`linkAccountToRosterStudent`) and open
  `StudentRecordInspectorModal` to view/edit one student's attendance and grades
  (`calculateAttendanceMetrics`, `calculateStudentStanding`, `saveAttendance`, `saveGrades`).

### Join requests and smart matching

`JoinRequestQueue` shows pending requests with the applicant's ID photo. `matchJoinRequestToRoster()`
(`src/lib/roster/smart-matching-engine.ts`): normalized exact student-number match (`EXACT_ID`,
confidence 1.0) → last name + first-name containment (`NAME_MATCH`, 0.85) → `NONE`. Approve
(`approveJoinRequest()` in `src/lib/data/roster.ts`) marks the request approved, sends a
`join_approved` notification, then looks up a roster row with the same `student_number`: if found it
sets `user_id` and `avatar_url` (the ID photo); otherwise it inserts a new roster row from the
request (name parsed with `parseStudentName`). Decline (`declineJoinRequest()`) takes an optional
reason.

### Koalify Accounts tab (`src/components/koalify-accounts-tab.tsx`)

Lists linked accounts and applicants (profiles via `listProfilesByIds`, including UB ID pictures),
lets the instructor link/unlink an account to a roster student (`linkAccountToRosterStudent`,
`unlinkAccountFromRosterStudent`).

## Class notes

The `notes` tab uses `listClassNotes`, `createClassNote`, `updateClassNote`, `deleteClassNote`
(`src/lib/data/notes.ts`). Notes have title, content and `isPinned` (pin/unpin toggles sort to top).
The `notify_class_note` trigger (migration 004) notifies enrolled students; students read notes in
`StudentClassDetailModal`.

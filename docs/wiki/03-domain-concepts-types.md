# 03 — Domain Concepts & Types

All canonical domain types live in `src/types/index.ts`. Engines under `src/lib/**` import them with
relative paths (`../../types/index.ts`) so `node --test` can run without a bundler; components use
the `@/types` alias. Postgres enums in `supabase/migrations/001_initial_schema.sql` mirror the unions.

## Union types

| TS type | Values | Postgres enum |
|---|---|---|
| `Role` | `"admin" \| "instructor" \| "student"` | `public.user_role` |
| `AttendanceStatus` | `"P" \| "L" \| "E" \| "A"` | `public.attendance_status` |
| `ClassType` | `"Lecture" \| "Laboratory"` | `public.class_type` |
| `GradeCategory` | `"quiz" \| "exam" \| "performance_task"` | `public.grade_category` |
| `SessionType` | `"regular" \| "makeup" \| "holiday" \| "suspended" \| "instructor_absence"` | `public.session_type` |
| request status | `"pending" \| "approved" \| "declined"` | `public.request_status` |

## Entities

| Interface | Key fields | Notes |
|---|---|---|
| `UserProfile` | `id`, `email`, `firstName`, `middleName?`, `lastName`, `roles: Role[]`, `activeView: Role`, `department?`, `studentNumber?`, `avatarUrl?`, `ubIdUrl?`, `isSuspended?`, `mustResetPassword?` | Mapped from `profiles` by `mapProfileRow` (`src/lib/data/profiles.ts`) |
| `ScheduleBlock` | `dayOfWeek`, `startTime` (`"09:00"`), `endTime`, `room` (`"TBA"` default) | Stored in `class_schedules` |
| `AcademicClass` | `courseCode`, `courseTitle`, `section`, `classType`, `units`, `term`, `miniTerm?`, `instructorId`, `joinCode` (6 chars), `schedule: ScheduleBlock[]` | `mapClassRow` in `src/lib/data/classes.ts` |
| `RosterStudent` | `classId`, `studentNumber`, `lastName`, `firstName`, `middleInitial?`, `program`, `academicLevel`, `userId?` (linked account), `avatarUrl?`, `isDropped?`, `dropReason?`, `droppedAt?` | A roster row exists before a student account is linked |
| `ClassSession` | `classId`, `date` (`YYYY-MM-DD`), `type: SessionType`, `title?`, `notes?`, `exemptFromFDA?` | Attendance-sheet date columns |
| `AttendanceRecord` | `classId`, `studentId` (roster row id), `date`, `status`, `note?`, `documentUrl?` | One per student per date |
| `ExcuseRequest` | `classId`, `studentId`, `studentName`, `studentNumber`, `date`, `reason`, `documentUrl?`, `status`, `rejectionReason?`, `submittedAt`, `resolvedAt?` | |
| `GradeItem` | `classId`, `category`, `title`, `maxScore` (TPS), `weightPercentage`, `date` | A gradebook column |
| `StudentGrade` | `gradeItemId`, `studentId`, `score: number \| null`, `feedback?` | `null` = unrecorded/blank, distinct from `0` |
| `JoinRequest` | `classId`, `requesterId?`, `studentNumber`, `studentName`, `program`, `academicLevel`, `photoIdUrl`, `status`, `rejectionReason?` | |
| `Notification` | `recipientId`, `classId?`, `kind`, `title`, `body?`, `isRead` | |
| `ClassNote` | `classId`, `authorId`, `title`, `content`, `isPinned` | |

`WorkspaceTab` (`src/lib/routing/routes.ts`) is `"roster" | "accounts" | "attendance" | "grades" | "notes"`.

## Attendance semantics

- **P** Present, **L** Late, **E** Excused, **A** Absent — no other values (house rule).
- **Effective absences** = `floor(lates / ratio) + absences`. Excused does not count.
- **Warning** when `effective >= max(1, threshold - 1)` and `< threshold`; **FDA** (Failure Due to
  Absences) when `effective >= threshold`. See `calculateAttendanceMetrics`
  (`src/lib/attendance/attendance-engine.ts`) and `calculateEffectiveAbsencesWithSessions`
  (`src/lib/attendance/session-engine.ts`).
- Sessions of type `holiday`, `suspended` and `instructor_absence` are exempt from FDA
  (`isSessionExemptFromFDA`).

## Grading semantics (`src/lib/grades/gradebook-engine.ts`)

- `DEFAULT_CATEGORY_WEIGHTS`: quiz `0.25`, exam `0.30`, performance_task `0.45`.
- `calculateCategoryScore` sums only items with a non-null score — blanks are excluded from the
  denominator ("Strict Blank vs Zero").
- `calculateStudentStanding` re-normalizes weights over categories that have at least one score,
  rounds to one decimal, and maps via `convertPercentageToMark`:

| % | Mark |
|---|---|
| ≥ 97 | 1.00 |
| ≥ 94 | 1.25 |
| ≥ 91 | 1.50 |
| ≥ 88 | 1.75 |
| ≥ 85 | 2.00 |
| ≥ 82 | 2.25 |
| ≥ 79 | 2.50 |
| ≥ 76 | 2.75 |
| ≥ 75 | 3.00 (passing) |
| < 75 | 5.00 (failed) |

- `validateScoreInput` treats `""`, `"missing"`, `"blank"`, `"--"`, `null` as `score: null`; rejects
  negatives, non-numbers and values above `maxScore`.

## Other domain constants

- University email domain: `UNIVERSITY_EMAIL_DOMAIN = "universityofbohol.edu.ph"`
  (`src/lib/auth/auth-engine.ts`).
- 11 departments in `UNIVERSITY_DEPARTMENTS` (GS, COL, CBA, CETAFA, CASE, CCJ, CHMTN, CAHS, CPTOT,
  COP, VDTALC), stored as `"Name: CODE"` strings and parsed by `parseDepartment()` /
  formatted by `formatDepartment()`.
- Join codes: `generateClassCode()` produces 6 characters from
  `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no `0`, `O`, `1`, `I`).
- Default system policy (`DEFAULT_SYSTEM_POLICY` in `src/lib/admin/admin-portal-engine.ts`): active
  term `1st Semester 2026-2027`, mini-terms `Prelim, Midterm, Semi-Final, Final`,
  `lateToAbsentRatio: 3`, `maxAbsenceThreshold: 4`.

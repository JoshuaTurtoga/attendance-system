# 07 — Student Portal

Routes `/student/{today,classes,timetable,requests}` each render
`<StudentHub activeTab=... />` (`src/components/student-hub.tsx`, `StudentTab =
"today" | "classes" | "timetable" | "requests"`). Pure logic lives in
`src/lib/student/student-portal-engine.ts`.

## Data loading

`StudentHub` reads the signed-in student's data through RLS-scoped queries:

- `listMyRosterEntries()` / `listMyJoinRequests()` (`src/lib/data/roster.ts`)
- `listVisibleClasses()` (`src/lib/data/classes.ts`) — only classes where the student is a member
  (`is_class_member`)
- attendance, sessions and excuses for those classes (`listAttendanceForClasses`,
  `listExcusesForClasses` in `src/lib/data/attendance.ts`)
- grade items and grades (`listGradeItemsForClasses`, `listStudentGradesForClasses`)
- notifications (`listNotifications`, `markNotificationRead`, `subscribeToNotifications`)

Results are cached in `appCache`. RLS guarantees a student only sees their own attendance/grade rows
(`is_own_roster_row(student_id)`).

## Tabs

| Tab | Content |
|---|---|
| `today` | Today's enrolled classes with today's attendance status and any grades recorded today; cards open `StudentClassDetailModal` |
| `classes` | Enrolled classes grid; `StudentJoinClassModal` to join a class |
| `timetable` | Unified weekly timetable of enrolled classes + manual external subjects |
| `requests` | Join requests (pending/declined with instructor remarks) and excuse slips |

## Personal class record (`src/components/student-class-detail-modal.tsx`)

Shows the student's own attendance history, cut warnings, scores per category and class notes
(`listClassNotes`). Computation uses `computeStudentPersonalSummary()` (attendance counts, effective
absences, FDA/warning flags with `maxAbsenceThreshold` default 4, and category/final grades).

### Excuse slips

Students file excuse slips for a session with a reason and a document upload (Storage bucket
`excuse-documents`). `validateExcuseSubmission()` rejects:

- dates before the current date,
- sessions already marked Present (`P`),
- reasons shorter than 5 characters,
- missing documents when `requireDocument` is set.

`submitExcuse()` inserts the row (RLS `excuse_insert`: the roster row must belong to
`auth.uid()`). Pending slips can be edited (`updateExcuse`) or cancelled (`cancelExcuse`, via
`CancelExcuseModal`, which also deletes the uploaded file with `deleteStorageFile`) — enabled by
migration `002_excuse_management.sql`. `isPdfUrlOrFile()` decides between PDF and image previews.
`formatExcuseRequestSummary()` formats the requests list.

## Joining a class (`src/components/student-join-class-modal.tsx`)

1. Student enters the course code and the 6-character class (join) code.
2. `findClassByJoinCode()` calls RPC `lookup_class_by_join_code` (security definer, so students can
   resolve a class they are not yet a member of).
3. `submitJoinRequest()` inserts into `join_requests` with the student's number, name, program,
   level and ID photo.
4. The instructor resolves the request in the roster tab (see
   [Instructor Workspace](./06-instructor-workspace.md#join-requests-and-smart-matching));
   `notify_join_request` informs the student. `formatJoinRequestSummary()` renders status text.

## Unified timetable

`mergeStudentTimetable(enrolledClasses, externalSubjects)` merges each class `ScheduleBlock` with
`ExternalSubject` entries (`title`, `dayOfWeek`, `startTime`, `endTime`, `room`, `color?`) into
`MergedTimetableItem[]` (`isExternal` flag). External subjects are added through
`StudentExternalClassModal` and held in `StudentHub` component state (`externalSubjects`); they are
not persisted to Supabase. Clicking an enrolled block opens that class's detail view.

## Profile media (`src/components/student-profile-media-modal.tsx`)

Students upload a **profile picture** (bucket `profile-avatars`) and a **UB ID picture**
(`profiles.ub_id_url`, bucket `student-ids`) via `updateProfileMedia()`
(`src/lib/data/profiles.ts`). Instructors can see the UB ID picture for linked/applicant students
thanks to `is_instructor_for_student()` and the updated `profiles_select` policy in migration 007.

## Real-time notifications

`subscribeToNotifications(client, userId, onInsert)` opens a Realtime channel
`notifications:<userId>` listening for `INSERT` on `public.notifications` filtered by
`recipient_id`. Rows are produced by database triggers (attendance, grades, join requests, excuse
slips, class notes, class deletion) and by app-side helpers such as `formatDropNotification` and
`formatDropWarningNotification`. Notification kinds include `join_approved`, `join_declined`,
`excuse_approved`, `excuse_declined` and others defined in `src/lib/data/notifications.ts`.

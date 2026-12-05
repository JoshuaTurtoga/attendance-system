# 12 — Glossary

| Term | Meaning | Where in code |
|---|---|---|
| **Koalify** | Product name (formerly *AcademiaTrack*; legacy storage keys still use `academiatrack_*`) | `src/app/layout.tsx` metadata |
| **Role** | `admin`, `instructor` or `student` | `Role` in `src/types/index.ts` |
| **Active view** | The role a profile is currently using (`profiles.active_view`) | `useAuth().activeView`, `switchView()` |
| **Portal Shell** | Authenticated layout with session guard, sidebar and portal context | `src/components/portal-shell.tsx` |
| **Class Workspace** | Per-class area with Roster, Koalify Accounts, Attendance, Grades, Notes tabs | `src/components/class-workspace.tsx` |
| **Join code / Class code** | 6-char code (no `0/O/1/I`) students use to request to join | `generateClassCode()`, RPC `lookup_class_by_join_code` |
| **Roster student** | A pre-populated class-list row, optionally linked to an account (`user_id`) | `RosterStudent`, `roster_students` |
| **Koalify Accounts** | Workspace tab for linking accounts to roster rows | `koalify-accounts-tab.tsx` |
| **Smart Matching** | Matching a join request to a roster row by normalized ID, then name | `matchJoinRequestToRoster()` |
| **P / L / E / A** | Present / Late / Excused / Absent — the only attendance statuses | `AttendanceStatus` |
| **Tardy ratio** | Lates that equal one absence (default 3) | `late_to_absent_ratio` |
| **Effective absences** | `floor(lates / ratio) + absences` | `calculateEffectiveAbsencesWithSessions()` |
| **FDA** | Failure Due to Absences — effective absences ≥ threshold (default 4) | `isFDA`, `max_absence_threshold` |
| **FDA-exempt session** | `holiday`, `suspended`, `instructor_absence` sessions | `isSessionExemptFromFDA()` |
| **Make-up class** | Extra session of type `makeup` | `SessionType` |
| **Excuse slip** | Student request to excuse an absence with an attached document; approval sets `E` | `ExcuseRequest`, `approveExcuse()` |
| **Rapid Roll-Call** | Glass spotlight overlay for keyboard attendance (P/L/E/A hotkeys) | `rapid-roll-call-overlay.tsx`, `roll-call-engine.ts` |
| **Rapid Grading** | Spotlight overlay for entering scores; modes Alphabetical Order / Search and Grade | `rapid-grading-overlay.tsx` |
| **Edit Mode** | Explicit toggle before attendance/grade cells become editable | `class-attendance-sheet.tsx`, `class-grades-matrix.tsx` |
| **TPS** | Total Possible Score — a grade item's `maxScore` | `GradeItem.maxScore` |
| **Strict Blank vs Zero** | `score = null` (unrecorded) is excluded; `0` is a real score | `calculateCategoryScore()` |
| **Grading categories** | Quizzes 25%, Exams 30%, Performance Tasks 45% (defaults) | `DEFAULT_CATEGORY_WEIGHTS` |
| **Institutional mark** | PH scale 1.00–3.00 passing, 5.00 failed | `convertPercentageToMark()` |
| **Scenario A** | Skip students marked absent when grading a day with attendance | `executeScenarioASkip()` |
| **Scenario B** | Auto-generate attendance (scored → P, missing → A) when none exists | `executeScenarioBSync()` |
| **Cross-module discrepancy** | Absent with a score, or present without one | `detectCrossModuleDiscrepancies()` |
| **Drop / drop-eligible** | Removing a student with a reason; flagged at 3 consecutive absences or FDA | `drop-engine.ts`, `dropRosterStudent()` |
| **Record inspector** | Per-student attendance/grade editor | `student-record-inspector-modal.tsx` |
| **Unified timetable** | Enrolled classes + student-added external subjects | `mergeStudentTimetable()` |
| **External subject** | Non-platform subject a student plots on their timetable | `ExternalSubject` |
| **UB ID picture** | Student's University of Bohol ID photo (`profiles.ub_id_url`) | `updateProfileMedia()` |
| **University domain** | `@universityofbohol.edu.ph`, mandatory for students | `UNIVERSITY_EMAIL_DOMAIN`, `handle_new_user()` |
| **Provisioning** | Admin-only creation of instructor accounts with temporary passwords | `/api/admin/provision-instructor` |
| **Must reset password** | Flag forcing provisioned users to change password on first login | `must_reset_password`, `FirstTimePasswordModal` |
| **Suspension** | Admin lock that blocks academic writes (admins cannot be suspended) | `is_suspended`, `canSuspendUser()` |
| **System policy** | Institution defaults: terms, mini-terms, ratio, threshold, departments | `system_policies`, `SystemPolicyConfig` |
| **Mini-term** | Sub-cycles like Prelim, Midterm, Semi-Final, Final | `parseMiniTermCycles()` |
| **Alabaster & Academic Garnet** | Design palette, primary `#7C1D26` | `src/app/globals.css` |
| **Minimalist Academic Glass** | Visual language: white surfaces + frosted glass | `DOCUMENTATION.md` §2 |
| **Curved tab sidebar** | Sidebar with inverted-curve active pill (587 ms) | `sidebar.tsx`, `sidebar-engine.ts` |
| **BrewedOps motion / stagger** | Staggered leave/arrive page transitions | `stagger-transition.ts`, `staggered-view.tsx` |
| **BrewedOps Agentic Framework** | The contributor build loop used for this repo | `AGENTS.md` |
| **Curtain-reveal footer** | Landing content lifts to reveal a fixed footer | `landing-page.tsx` |
| **Catmull-Rom rail** | Three.js camera path for the landing feature showcase | `landing-camera-rail.tsx` |
| **Proxy** | Next.js 16 replacement for middleware; refreshes Supabase cookies | `src/proxy.ts` |
| **RLS** | Postgres Row-Level Security enforcing role/class isolation | `supabase/migrations/*.sql` |
| **appCache** | In-memory TTL + tag cache with in-flight dedup | `src/lib/cache/data-cache.ts` |

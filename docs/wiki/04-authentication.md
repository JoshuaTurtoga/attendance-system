# 04 — Authentication

Authentication is Supabase Auth, wrapped by a client-side React context. The relevant files:

| Layer | File |
|---|---|
| Context / state | `src/features/auth/auth-context.tsx` (`AuthProvider`, `useAuth`) |
| Pure rules | `src/lib/auth/auth-engine.ts`, `src/lib/auth/permissions.ts` |
| Screens | `src/components/auth-shell.tsx`, `auth-login-screen.tsx`, `auth-register-screen.tsx`, `auth-otp-reset-screen.tsx`, `auth-portal.tsx` |
| Profile data | `src/lib/data/profiles.ts` |
| Provisioning API | `src/app/api/admin/provision-instructor/route.ts` |
| First-login / suspension UI | `src/components/first-time-password-modal.tsx`, `src/components/suspension-notice-banner.tsx` |
| DB | `handle_new_user()`, `prevent_admin_suspension()`, `check_email_exists()` in `supabase/migrations/001_initial_schema.sql` |

## Auth UI

- `AuthShell` provides the split-screen frame plus reusable `AuthField` and `AuthErrorBanner`.
- `AuthLoginScreen` — email/password and a "keep me signed in" option, calls `signIn()`.
- `AuthRegisterScreen` — student self-registration (first/middle/last name, student number,
  university email, password, department). Uses `checkEmailAvailability()` (RPC
  `check_email_exists`) and validates with `isUniversityEmail`, `validatePassword`.
- `AuthOtpResetScreen` — three steps (`type Step = "request" | "sent" | "password"`): request a
  6-digit OTP (`OTP_LENGTH = 6`), verify it, set a new password.
- `AuthPortal` renders `SupabaseSetupNotice` when Supabase env vars are missing.

## `AuthProvider` (auth-context)

Exposed via `useAuth()`:

| Member | Behavior |
|---|---|
| `supabase`, `isConfigured`, `isLoading` | Browser client from `createClient()` |
| `currentUser`, `activeView`, `availableViews`, `isAuthenticated` | `availableViews = getAvailableViews(currentUser.roles)` |
| `switchView(view)` | Validates with `switchActiveView()` and persists via `setActiveView` in `src/lib/data/profiles.ts` |
| `signIn(email, password, keepSignedIn = true)` | `supabase.auth.signInWithPassword`; stores `acad_keep_signed_in`, `acad_keep_email` in `localStorage` and `acad_session_active` in `sessionStorage` |
| `signOut()` | Signs out, clears session flags and cached profile, `router.push("/login")` |
| `registerStudent(input)` | Validates domain/password then `supabase.auth.signUp` with `options.data` metadata (role `student`, names, `student_number`, `department`) |
| `requestPasswordReset(email)` | `supabase.auth.resetPasswordForEmail` |
| `verifyPasswordResetOtp(email, code)` | `supabase.auth.verifyOtp({ type: "recovery" })` |
| `resetPassword(email, code, newPassword)` / `completePasswordReset(newPassword)` | `supabase.auth.updateUser({ password })`; `completePasswordReset` also clears `must_reset_password` |
| `authScreen`, `goToScreen()`, `authNotice`, `clearNotice()` | Auth screen navigation (`AuthScreen = "landing" \| "login" \| "register" \| "forgot"`) |

Profile hydration (`hydrateProfile`) calls `fetchProfile()` up to 3 times with a 400 ms delay,
because the `profiles` row is created asynchronously by the `on_auth_user_created` trigger. It then
overlays `user_metadata.must_reset_password`. Hydrated profiles are cached with
`setCachedUserProfile()` (`src/lib/cache/data-cache.ts`, `sessionStorage` key
`academiatrack_cached_profile`) for fast boot. If "keep me signed in" was off and the browser was
closed (no `acad_session_active` in `sessionStorage`), the session is signed out on next load.
State changes are tracked with `supabase.auth.onAuthStateChange`.

## Auth engine (`src/lib/auth/auth-engine.ts`)

- `normalizeEmail`, `validateEmail`, `isUniversityEmail`, `universityEmailErrorMessage`
- `validatePassword` — ≥ 8 chars, must contain letters and numbers
- `validateStudentNumber` — any non-empty string
- `maskEmail` — `"elena.vance@u.edu" → "el*********@u.edu"`
- `friendlyAuthError` — maps Supabase errors (invalid credentials, unconfirmed email, duplicate
  email / `profiles_email_key`, "database error saving new user") to user-facing copy
- `UNIVERSITY_DEPARTMENTS`, `DEPARTMENTS`, `parseDepartment`, `formatDepartment`
- Account de-duplication helpers: `normalizeStudentId`, `shouldPrioritizeVerifiedAccount`,
  `findAccountMergeCandidate`, `mergeAccountProfiles` (verified `@universityofbohol.edu.ph`
  profiles absorb missing data from unverified duplicates; mirrored in SQL by
  `merge_student_accounts` / `auto_deduplicate_student_account` in migration 005)

## Database enforcement

`handle_new_user()` (trigger `on_auth_user_created` on `auth.users`):

1. Reads `role` from `raw_user_meta_data` (default `student`).
2. Rejects student sign-ups whose email does not end with `@universityofbohol.edu.ph`
   (`check_violation`).
3. Rejects emails already claimed by another profile (`unique_violation`).
4. Inserts/upserts `public.profiles` with `roles = array[role]`, `active_view = role`, names,
   department, student number and `must_reset_password`.

## Instructor provisioning

Instructors cannot self-register. `POST /api/admin/provision-instructor`:

1. `createClient()` (server) → `auth.getUser()`; `401` if unauthenticated.
2. Reads caller `profiles.roles`; `403` unless it contains `admin`.
3. Requires `firstName`, `lastName`, `email`, `department`, `password` (`400` otherwise).
4. `createAdminClient()` (service role; `503` if `SUPABASE_SERVICE_ROLE_KEY` missing) →
   `auth.admin.createUser({ email_confirm: true, user_metadata: { role: "instructor", ..., must_reset_password: true } })`.
5. If the email already exists, finds the profile and `updateUserById` with the new temporary password.
6. Upserts `profiles` with `roles: ["instructor"]`, `active_view: "instructor"`,
   `must_reset_password: true`, `is_suspended: false`, then returns `{ user: UserProfile }`.

The admin UI (`AdminProvisionModal`) generates temporary passwords with
`generateTemporaryPassword()` (`Temp-XXXX9999!`) and validates with `provisionInstructorAccount()`.

On first login, `PortalShell` shows `FirstTimePasswordModal` while `currentUser.mustResetPassword`
is true; it calls `completePasswordReset()` (or `signOut()`).

## Suspension

- Admins toggle `profiles.is_suspended` from the User Directory via `setSuspension()`
  (`src/lib/data/profiles.ts`), guarded by `canSuspendUser()` / `toggleUserSuspension()`: admin
  accounts and the caller's own account cannot be suspended. The DB trigger
  `prevent_admin_suspension()` enforces the same rules.
- Suspended instructors fail `is_class_instructor()` (it checks `coalesce(p.is_suspended, false) = false`),
  so RLS blocks all academic writes; `classes_insert/update/delete` policies also require
  non-suspended profiles.
- In the UI, `PortalShell` renders `SuspensionNoticeBanner` (persistent "Account Suspended" bar and
  a one-time modal) and `handleCreateClass` / `handleDeleteClass` throw
  `"Restricted Account: ..."` errors. `assertAcademicMutationPermitted()` throws for suspended actors.

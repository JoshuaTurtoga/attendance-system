-- ============================================================================
-- 007_koalify_updates.sql
-- Non-destructive schema updates for:
--   1. Dropping students (roster_students.is_dropped, drop_reason, dropped_at)
--   2. Student UB ID picture (profiles.ub_id_url)
--   3. Instructor read access to linked/applicant student profiles in their classes
--   4. Profile avatars storage bucket & update/delete policies
-- ============================================================================

-- 1. Roster student dropping fields
alter table public.roster_students
  add column if not exists is_dropped boolean not null default false,
  add column if not exists drop_reason text,
  add column if not exists dropped_at timestamptz;

-- 2. Student profile UB ID URL
alter table public.profiles
  add column if not exists ub_id_url text;

-- 3. Allow instructors to view profiles of students who applied to or are enrolled in their classes
create or replace function public.is_instructor_for_student(p_student_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.classes c
    where c.instructor_id = auth.uid()
      and (
        exists (
          select 1 from public.roster_students rs
          where rs.class_id = c.id and rs.user_id = p_student_user_id
        )
        or exists (
          select 1 from public.join_requests jr
          where jr.class_id = c.id and jr.requester_id = p_student_user_id
        )
      )
  );
$$;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (
    id = auth.uid()
    or public.is_admin()
    or public.is_instructor_for_student(id)
  );

-- 4. Storage buckets and policies for profile avatars & student UB IDs
insert into storage.buckets (id, name, public)
values ('profile-avatars', 'profile-avatars', true)
on conflict (id) do nothing;

drop policy if exists profile_avatars_read on storage.objects;
create policy profile_avatars_read on storage.objects
  for select using (bucket_id = 'profile-avatars');

drop policy if exists profile_avatars_write on storage.objects;
create policy profile_avatars_write on storage.objects
  for insert with check (bucket_id = 'profile-avatars' and auth.uid() is not null);

drop policy if exists profile_avatars_update on storage.objects;
create policy profile_avatars_update on storage.objects
  for update using (bucket_id = 'profile-avatars' and auth.uid() is not null);

drop policy if exists student_ids_update on storage.objects;
create policy student_ids_update on storage.objects
  for update using (bucket_id = 'student-ids' and auth.uid() is not null);

drop policy if exists student_ids_delete on storage.objects;
create policy student_ids_delete on storage.objects
  for delete using (bucket_id = 'student-ids' and auth.uid() is not null);

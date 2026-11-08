-- ============================================================================
-- 004_academic_terms_and_class_notes.sql
-- Safe, non-destructive migration adding:
-- 1. Multi-term management to system_policies
-- 2. Class notes and announcements with student notifications
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Add academic_terms array to system_policies
-- ----------------------------------------------------------------------------
alter table public.system_policies
  add column if not exists academic_terms text[] not null default array['1st Semester 2026-2027'];

-- Ensure the current active_term is inside academic_terms if missing
update public.system_policies
set academic_terms = case
  when active_term = any(academic_terms) then academic_terms
  else array_append(academic_terms, active_term)
end
where id = 1;

-- ----------------------------------------------------------------------------
-- 2. Create class_notes table
-- ----------------------------------------------------------------------------
create table if not exists public.class_notes (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid not null references public.classes (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  title       text not null,
  content     text not null,
  is_pinned   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Indexes
create index if not exists idx_class_notes_class_created
  on public.class_notes (class_id, created_at desc);

create index if not exists idx_class_notes_author
  on public.class_notes (author_id);

-- Enable RLS
alter table public.class_notes enable row level security;

-- Policies
drop policy if exists class_notes_select on public.class_notes;
create policy class_notes_select on public.class_notes
  for select using (
    public.is_class_member(class_id)
    or exists (select 1 from public.classes c where c.id = class_id and c.instructor_id = auth.uid())
    or public.is_admin()
  );

drop policy if exists class_notes_insert on public.class_notes;
create policy class_notes_insert on public.class_notes
  for insert with check (
    (exists (select 1 from public.classes c where c.id = class_id and c.instructor_id = auth.uid()) or public.is_admin())
    and author_id = auth.uid()
  );

drop policy if exists class_notes_update on public.class_notes;
create policy class_notes_update on public.class_notes
  for update using (
    (exists (select 1 from public.classes c where c.id = class_id and c.instructor_id = auth.uid()) or public.is_admin())
  );

drop policy if exists class_notes_delete on public.class_notes;
create policy class_notes_delete on public.class_notes
  for delete using (
    (exists (select 1 from public.classes c where c.id = class_id and c.instructor_id = auth.uid()) or public.is_admin())
  );

-- ----------------------------------------------------------------------------
-- 3. Realtime Notification for new class notes
-- ----------------------------------------------------------------------------
create or replace function public.notify_class_note()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_course_code text;
begin
  select course_code into v_course_code
  from public.classes
  where id = new.class_id;

  begin
    insert into public.notifications (recipient_id, class_id, kind, title, body)
    select
      rs.user_id,
      new.class_id,
      'class_note',
      'New Class Note: ' || coalesce(v_course_code, 'Announcement'),
      'Your instructor posted a new note: "' || new.title || '" in ' || coalesce(v_course_code, 'your class') || '.'
    from public.roster_students rs
    where rs.class_id = new.class_id and rs.user_id is not null;
  exception when others then
    null;
  end;

  return new;
end $$;

drop trigger if exists class_note_notify on public.class_notes;
create trigger class_note_notify
  after insert on public.class_notes
  for each row execute function public.notify_class_note();


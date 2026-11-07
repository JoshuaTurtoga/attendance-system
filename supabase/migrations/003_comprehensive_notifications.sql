-- ============================================================================
-- 003_comprehensive_notifications.sql
-- Realtime notification triggers for attendance, grades, join requests,
-- excuse slips, and class removals + Storage Bucket Configuration.
-- ============================================================================

-- 1. Ensure authenticated users can insert notifications (e.g. application fallbacks)
drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications
  for insert with check (auth.uid() is not null);

-- ----------------------------------------------------------------------------
-- 2. Attendance Status Notifications (Insert or Update of status)
-- ----------------------------------------------------------------------------
create or replace function public.notify_attendance()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_user_id     uuid;
  v_class_code  text;
  v_status_name text;
begin
  select rs.user_id, c.course_code
  into v_user_id, v_class_code
  from public.roster_students rs
  join public.classes c on c.id = new.class_id
  where rs.id = new.student_id;

  if v_user_id is null then
    return new;
  end if;

  -- Safely compare text representations to avoid enum type mismatch in CASE branches
  v_status_name := case (new.status::text)
    when 'P' then 'Present'
    when 'L' then 'Late'
    when 'A' then 'Absent'
    when 'E' then 'Excused'
    else (new.status::text)
  end;

  -- Non-blocking insert: notification errors should never fail attendance saving
  begin
    insert into public.notifications (recipient_id, class_id, kind, title, body)
    values (
      v_user_id,
      new.class_id,
      'attendance',
      'Attendance: ' || v_status_name || coalesce(' in ' || v_class_code, ''),
      'You were marked ' || v_status_name || coalesce(' for ' || v_class_code, '') ||
      ' on ' || to_char(new.date::date, 'Mon DD, YYYY') || '.'
    );
  exception when others then
    null;
  end;

  return new;
end $$;

drop trigger if exists attendance_notify on public.attendance_records;
create trigger attendance_notify
  after insert or update of status on public.attendance_records
  for each row execute function public.notify_attendance();

-- ----------------------------------------------------------------------------
-- 3. Student Grade Notifications (With Real Imputed Score & Percentage)
-- ----------------------------------------------------------------------------
create or replace function public.notify_student_grade()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_user_id    uuid;
  v_class_id   uuid;
  v_class_code text;
  v_title      text;
  v_max_score  numeric;
  v_pct        numeric;
  v_body       text;
begin
  if new.score is null then
    return new;
  end if;

  select rs.user_id, rs.class_id, c.course_code, gi.title, gi.max_score
  into v_user_id, v_class_id, v_class_code, v_title, v_max_score
  from public.roster_students rs
  join public.grade_items gi on gi.id = new.grade_item_id
  join public.classes c on c.id = gi.class_id
  where rs.id = new.student_id;

  if v_user_id is null then
    return new;
  end if;

  if v_max_score > 0 then
    v_pct := round((new.score::numeric / v_max_score::numeric) * 100, 1);
    v_body := 'Score recorded: ' || new.score || '/' || v_max_score || ' (' || v_pct || '%) for "' || coalesce(v_title, 'Grade Item') || '".';
  else
    v_body := 'Score recorded: ' || new.score || ' for "' || coalesce(v_title, 'Grade Item') || '".';
  end if;

  if new.feedback is not null and length(trim(new.feedback)) > 0 then
    v_body := v_body || ' Feedback: "' || new.feedback || '"';
  end if;

  begin
    insert into public.notifications (recipient_id, class_id, kind, title, body)
    values (
      v_user_id,
      v_class_id,
      'grade',
      'Grade: ' || coalesce(v_class_code, 'Class Item'),
      v_body
    );
  exception when others then
    null;
  end;

  return new;
end $$;

drop trigger if exists student_grades_notify on public.student_grades;
create trigger student_grades_notify
  after insert or update of score on public.student_grades
  for each row execute function public.notify_student_grade();

-- ----------------------------------------------------------------------------
-- 4. Join Request Approved / Declined Notifications
-- ----------------------------------------------------------------------------
create or replace function public.notify_join_request()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_class_code text;
  v_class_name text;
begin
  if old.status = new.status or new.status not in ('approved', 'declined') then
    return new;
  end if;

  select c.course_code, c.course_title into v_class_code, v_class_name
  from public.classes c where c.id = new.class_id;

  begin
    if new.status = 'approved' then
      insert into public.notifications (recipient_id, class_id, kind, title, body)
      values (
        new.requester_id,
        new.class_id,
        'join_approved',
        'Join Request Approved: ' || coalesce(v_class_code, 'Class'),
        'Your request to join ' || coalesce(v_class_code, '') || coalesce(' (' || v_class_name || ')', '') || ' has been approved.'
      );
    elsif new.status = 'declined' then
      insert into public.notifications (recipient_id, class_id, kind, title, body)
      values (
        new.requester_id,
        new.class_id,
        'join_declined',
        'Join Request Declined: ' || coalesce(v_class_code, 'Class'),
        'Your request to join ' || coalesce(v_class_code, 'the class') || ' was declined.' ||
        case when new.rejection_reason is not null and length(trim(new.rejection_reason)) > 0
          then ' Reason: ' || new.rejection_reason
          else ''
        end
      );
    end if;
  exception when others then
    null;
  end;

  return new;
end $$;

drop trigger if exists join_requests_notify on public.join_requests;
create trigger join_requests_notify
  after update of status on public.join_requests
  for each row execute function public.notify_join_request();

-- ----------------------------------------------------------------------------
-- 5. Excuse Request Approved / Declined Notifications
-- ----------------------------------------------------------------------------
create or replace function public.notify_excuse_request()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_user_id    uuid;
  v_class_code text;
begin
  if old.status = new.status or new.status not in ('approved', 'declined') then
    return new;
  end if;

  select rs.user_id, c.course_code
  into v_user_id, v_class_code
  from public.roster_students rs
  join public.classes c on c.id = new.class_id
  where rs.id = new.student_id;

  if v_user_id is null then
    return new;
  end if;

  begin
    if new.status = 'approved' then
      insert into public.notifications (recipient_id, class_id, kind, title, body)
      values (
        v_user_id,
        new.class_id,
        'excuse_approved',
        'Excuse Slip Approved: ' || coalesce(v_class_code, 'Class'),
        'Your excuse slip for ' || to_char(new.date::date, 'Mon DD, YYYY') ||
        coalesce(' in ' || v_class_code, '') || ' has been approved.'
      );
    elsif new.status = 'declined' then
      insert into public.notifications (recipient_id, class_id, kind, title, body)
      values (
        v_user_id,
        new.class_id,
        'excuse_declined',
        'Excuse Slip Declined: ' || coalesce(v_class_code, 'Class'),
        'Your excuse slip for ' || to_char(new.date::date, 'Mon DD, YYYY') ||
        coalesce(' in ' || v_class_code, '') || ' was declined.' ||
        case when new.rejection_reason is not null and length(trim(new.rejection_reason)) > 0
          then ' Reason: ' || new.rejection_reason
          else ''
        end
      );
    end if;
  exception when others then
    null;
  end;

  return new;
end $$;

drop trigger if exists excuse_requests_notify on public.excuse_requests;
create trigger excuse_requests_notify
  after update of status on public.excuse_requests
  for each row execute function public.notify_excuse_request();

-- ----------------------------------------------------------------------------
-- 6. Class Deletion Notification for Enrolled Students
-- ----------------------------------------------------------------------------
create or replace function public.notify_class_deletion()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into public.notifications (recipient_id, class_id, kind, title, body)
    select
      rs.user_id,
      null,
      'class_removed',
      'Class Removed: ' || old.course_code,
      'The class "' || old.course_code || ' - ' || old.course_title || '" has been removed by the instructor.'
    from public.roster_students rs
    where rs.class_id = old.id and rs.user_id is not null;
  exception when others then
    null;
  end;

  return old;
end $$;

drop trigger if exists class_delete_notify on public.classes;
create trigger class_delete_notify
  before delete on public.classes
  for each row execute function public.notify_class_deletion();

-- ----------------------------------------------------------------------------
-- 7. Ensure Storage Bucket "excuse-documents" is Public and Accessible
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('excuse-documents', 'excuse-documents', true)
on conflict (id) do update set public = true;

drop policy if exists excuse_docs_select on storage.objects;
create policy excuse_docs_select on storage.objects
  for select using (bucket_id = 'excuse-documents');

drop policy if exists excuse_docs_insert on storage.objects;
create policy excuse_docs_insert on storage.objects
  for insert with check (bucket_id = 'excuse-documents' and auth.uid() is not null);

drop policy if exists excuse_docs_update on storage.objects;
create policy excuse_docs_update on storage.objects
  for update using (bucket_id = 'excuse-documents' and auth.uid() is not null);

drop policy if exists excuse_docs_delete on storage.objects;
create policy excuse_docs_delete on storage.objects
  for delete using (bucket_id = 'excuse-documents' and auth.uid() is not null);

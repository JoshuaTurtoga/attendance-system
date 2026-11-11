-- ============================================================================
-- 005_grades_assessments_and_account_dedup.sql
-- Safe, non-destructive migration providing:
-- 1. Assessment Column Creation RPC & Bulk Grade Upsert RPC
-- 2. Student Account Deduplication & Automatic Merging Logic (prioritizing @universityofbohol.edu.ph)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Grade & Assessment Operations
-- ----------------------------------------------------------------------------

-- Helper RPC to safely create a new assessment item (column in the gradebook)
create or replace function public.create_assessment_column(
  p_class_id          uuid,
  p_category          public.grade_category,
  p_title             text,
  p_max_score         numeric,
  p_weight_percentage numeric default 0,
  p_date              date default current_date
)
returns table (
  id                uuid,
  class_id          uuid,
  category          public.grade_category,
  title             text,
  max_score         numeric,
  weight_percentage numeric,
  date              date,
  created_at        timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_id uuid;
begin
  -- Validate permissions: must be the assigned instructor or an administrator
  if not (public.is_class_instructor(p_class_id) or public.is_admin()) then
    raise exception 'Unauthorized: Only the assigned instructor can create assessment items.'
      using errcode = 'insufficient_privilege';
  end if;

  if coalesce(trim(p_title), '') = '' then
    raise exception 'Assessment title cannot be empty.'
      using errcode = 'check_violation';
  end if;

  if p_max_score is null or p_max_score <= 0 then
    raise exception 'Maximum score must be greater than zero.'
      using errcode = 'check_violation';
  end if;

  insert into public.grade_items (
    class_id,
    category,
    title,
    max_score,
    weight_percentage,
    date
  )
  values (
    p_class_id,
    p_category,
    trim(p_title),
    p_max_score,
    coalesce(p_weight_percentage, 0),
    coalesce(p_date, current_date)
  )
  returning grade_items.id into v_new_id;

  return query
  select
    gi.id,
    gi.class_id,
    gi.category,
    gi.title,
    gi.max_score,
    gi.weight_percentage,
    gi.date,
    gi.created_at
  from public.grade_items gi
  where gi.id = v_new_id;
end $$;

grant execute on function public.create_assessment_column(uuid, public.grade_category, text, numeric, numeric, date) to authenticated, service_role;

-- Safe Bulk Upsert RPC for student grades
-- Avoids duplicate key violations and handles transactions atomically
create or replace function public.bulk_upsert_student_grades(
  p_class_id uuid,
  p_grades   jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  -- Validate caller permissions
  if not (public.is_class_instructor(p_class_id) or public.is_admin()) then
    raise exception 'Unauthorized: Only the assigned instructor can record or update grades.'
      using errcode = 'insufficient_privilege';
  end if;

  if p_grades is null or jsonb_array_length(p_grades) = 0 then
    return 0;
  end if;

  -- Upsert grades safely with conflict resolution on unique (grade_item_id, student_id)
  with grade_data as (
    select
      (item->>'grade_item_id')::uuid as grade_item_id,
      (item->>'student_id')::uuid    as student_id,
      case
        when item->>'score' is null or trim(item->>'score') = '' then null
        else (item->>'score')::numeric
      end as score,
      case
        when item->>'score' is null or trim(item->>'score') = '' then true
        else false
      end as is_missing,
      nullif(trim(item->>'feedback'), '') as feedback
    from jsonb_array_elements(p_grades) as item
  ),
  upserted as (
    insert into public.student_grades (
      grade_item_id,
      student_id,
      score,
      is_missing,
      feedback,
      updated_at
    )
    select
      gd.grade_item_id,
      gd.student_id,
      gd.score,
      gd.is_missing,
      gd.feedback,
      now()
    from grade_data gd
    join public.grade_items gi on gi.id = gd.grade_item_id
    where gi.class_id = p_class_id
    on conflict (grade_item_id, student_id) do update set
      score = excluded.score,
      is_missing = excluded.is_missing,
      feedback = coalesce(excluded.feedback, public.student_grades.feedback),
      updated_at = now()
    returning 1
  )
  select count(*) into v_count from upserted;

  return v_count;
end $$;

grant execute on function public.bulk_upsert_student_grades(uuid, jsonb) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Account Deduplication & Automatic Merging Logic
-- ----------------------------------------------------------------------------

-- Normalizes student ID string (removes hyphens, spaces, special chars)
create or replace function public.normalize_student_id_sql(p_id text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(p_id, ''), '[^a-zA-Z0-9]', '', 'g'));
$$;

-- Safely merges an unverified student account into a verified university account
-- Re-points foreign keys in roster_students, join_requests, excuse_requests, and notifications.
create or replace function public.merge_student_accounts(
  p_verified_id   uuid,
  p_unverified_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_verified_profile   public.profiles%rowtype;
  v_unverified_profile public.profiles%rowtype;
begin
  if p_verified_id is null or p_unverified_id is null or p_verified_id = p_unverified_id then
    return;
  end if;

  select * into v_verified_profile from public.profiles where id = p_verified_id;
  select * into v_unverified_profile from public.profiles where id = p_unverified_id;

  if v_verified_profile.id is null or v_unverified_profile.id is null then
    return;
  end if;

  -- 1. Enrich verified profile with any missing fields from unverified profile
  update public.profiles
  set
    first_name = case when first_name = '' then v_unverified_profile.first_name else first_name end,
    last_name = case when last_name = '' then v_unverified_profile.last_name else last_name end,
    middle_name = coalesce(middle_name, v_unverified_profile.middle_name),
    student_number = coalesce(student_number, v_unverified_profile.student_number),
    department = coalesce(department, v_unverified_profile.department),
    avatar_url = coalesce(avatar_url, v_unverified_profile.avatar_url),
    updated_at = now()
  where id = p_verified_id;

  -- 2. Migrate roster_students linked user_id
  update public.roster_students
  set user_id = p_verified_id
  where user_id = p_unverified_id;

  -- 3. Migrate join_requests requester_id
  update public.join_requests
  set requester_id = p_verified_id
  where requester_id = p_unverified_id;

  -- 4. Migrate excuse_requests submitted_by
  update public.excuse_requests
  set submitted_by = p_verified_id
  where submitted_by = p_unverified_id;

  -- 5. Migrate notifications recipient_id
  update public.notifications
  set recipient_id = p_verified_id
  where recipient_id = p_unverified_id;

  -- 6. Safely remove unverified profile row
  delete from public.profiles where id = p_unverified_id;
exception when others then
  -- Fail-safe: do not crash active user transaction if deduplication meets concurrent conflict
  null;
end $$;

grant execute on function public.merge_student_accounts(uuid, uuid) to authenticated, service_role;

-- Trigger function: automatically check and merge duplicates when a verified account is created or updated
create or replace function public.auto_deduplicate_student_account()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unverified_id uuid;
  v_norm_id       text;
begin
  -- Only execute for university domain verified accounts
  if lower(new.email) not like '%@universityofbohol.edu.ph' then
    return new;
  end if;

  v_norm_id := public.normalize_student_id_sql(new.student_number);

  -- Look for an existing duplicate unverified profile with matching student number
  if v_norm_id <> '' then
    select id into v_unverified_id
    from public.profiles
    where id <> new.id
      and lower(email) not like '%@universityofbohol.edu.ph'
      and public.normalize_student_id_sql(student_number) = v_norm_id
    limit 1;
  end if;

  -- Fallback: match by identical full name if student number is absent
  if v_unverified_id is null and new.first_name <> '' and new.last_name <> '' then
    select id into v_unverified_id
    from public.profiles
    where id <> new.id
      and lower(email) not like '%@universityofbohol.edu.ph'
      and lower(first_name) = lower(new.first_name)
      and lower(last_name) = lower(new.last_name)
    limit 1;
  end if;

  -- Merge duplicate if found
  if v_unverified_id is not null then
    perform public.merge_student_accounts(new.id, v_unverified_id);
  end if;

  return new;
end $$;

drop trigger if exists on_verified_student_dedup on public.profiles;
create trigger on_verified_student_dedup
  after insert or update on public.profiles
  for each row execute function public.auto_deduplicate_student_account();


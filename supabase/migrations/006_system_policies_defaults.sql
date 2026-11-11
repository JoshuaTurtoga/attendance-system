-- ============================================================================
-- 006_system_policies_defaults.sql
-- Non-destructive update ensuring system_policies row (id=1) contains
-- full institutional default configuration (active term, terms list,
-- mini-term sub-cycles, attendance rules, and all 11 university departments).
-- ============================================================================

-- 1. Ensure academic_terms column exists
alter table public.system_policies
  add column if not exists academic_terms text[] not null default array[
    '1st Semester 2026-2027',
    '2nd Semester 2026-2027',
    'Summer Term 2026-2027'
  ];

-- 2. Ensure mini_term column exists with institutional default sub-cycles
alter table public.system_policies
  add column if not exists mini_term text default 'Prelim, Midterm, Semi-Final, Final';

-- 3. Upsert id=1 with complete institutional defaults if missing or null
insert into public.system_policies (
  id,
  active_term,
  academic_terms,
  mini_term,
  late_to_absent_ratio,
  max_absence_threshold,
  departments
)
values (
  1,
  '1st Semester 2026-2027',
  array[
    '1st Semester 2026-2027',
    '2nd Semester 2026-2027',
    'Summer Term 2026-2027'
  ],
  'Prelim, Midterm, Semi-Final, Final',
  3,
  4,
  array[
    'Graduate School: GS',
    'College of Law: COL',
    'College of Business and Accountancy: CBA',
    'College of Engineering, Technology, Architecture, and Fine Arts: CETAFA',
    'College of Arts, Sciences, and Education: CASE',
    'College of Criminal Justice: CCJ',
    'College of Hospitality Management, Tourism, and Nutrition: CHMTN',
    'College of Allied Health Sciences: CAHS',
    'College of Physical Therapy and Occupational Therapy: CPTOT',
    'College of Pharmacy: COP',
    'Victoriano D. Tirol Advanced Learning Center: VDTALC'
  ]
)
on conflict (id) do update
set
  active_term = coalesce(nullif(public.system_policies.active_term, ''), excluded.active_term),
  academic_terms = case
    when public.system_policies.academic_terms is null 
      or array_length(public.system_policies.academic_terms, 1) is null 
      or array_length(public.system_policies.academic_terms, 1) = 0
    then excluded.academic_terms
    else public.system_policies.academic_terms
  end,
  mini_term = coalesce(nullif(public.system_policies.mini_term, ''), excluded.mini_term),
  late_to_absent_ratio = case 
    when public.system_policies.late_to_absent_ratio is null or public.system_policies.late_to_absent_ratio = 0
    then excluded.late_to_absent_ratio
    else public.system_policies.late_to_absent_ratio
  end,
  max_absence_threshold = case 
    when public.system_policies.max_absence_threshold is null or public.system_policies.max_absence_threshold = 0
    then excluded.max_absence_threshold
    else public.system_policies.max_absence_threshold
  end,
  departments = case
    when public.system_policies.departments is null 
      or array_length(public.system_policies.departments, 1) is null 
      or array_length(public.system_policies.departments, 1) = 0
    then excluded.departments
    else public.system_policies.departments
  end;


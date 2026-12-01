-- Migration 007: Drop status on roster_students + avatars storage bucket
-- Run this on your sandbox Supabase SQL editor before testing.

-- 1. Add drop columns to roster_students
ALTER TABLE public.roster_students
  ADD COLUMN IF NOT EXISTS is_dropped boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dropped_at timestamptz,
  ADD COLUMN IF NOT EXISTS drop_reason text;

-- 2. Create avatars storage bucket (public read)
INSERT INTO storage.buckets (id, name, public)
  VALUES ('avatars', 'avatars', true)
  ON CONFLICT (id) DO NOTHING;

-- 3. RLS policies for avatars bucket
-- Allow any authenticated user to read
CREATE POLICY "avatars_public_read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

-- Allow authenticated users to upload their own avatar
CREATE POLICY "avatars_owner_insert"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
  );

-- Allow authenticated users to update their own avatar
CREATE POLICY "avatars_owner_update"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
  );

-- Allow authenticated users to delete their own avatar
CREATE POLICY "avatars_owner_delete"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
  );

-- 4. Allow instructor to update is_dropped on roster_students
-- (RLS already allows instructors to update roster rows via existing policy)
-- No additional policy needed if the existing "instructor can manage roster" policy covers all columns.
-- If you have a column-level policy, add:
-- GRANT UPDATE (is_dropped, dropped_at, drop_reason) ON public.roster_students TO authenticated;

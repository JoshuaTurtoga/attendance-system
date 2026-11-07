-- ============================================================================
-- 002_excuse_management.sql: Student cancellation and editing of pending excuse slips
-- ============================================================================

-- Allow students to delete their own pending excuse requests (cancel)
drop policy if exists excuse_delete on public.excuse_requests;
create policy excuse_delete on public.excuse_requests
  for delete using (submitted_by = auth.uid() and status = 'pending');

-- Allow students to edit their own pending excuse requests
drop policy if exists excuse_update_student on public.excuse_requests;
create policy excuse_update_student on public.excuse_requests
  for update using (submitted_by = auth.uid() and status = 'pending')
  with check (submitted_by = auth.uid() and status = 'pending');

-- Allow authenticated users to delete files from excuse-documents storage bucket
drop policy if exists excuse_docs_delete on storage.objects;
create policy excuse_docs_delete on storage.objects
  for delete using (bucket_id = 'excuse-documents' and auth.uid() is not null);


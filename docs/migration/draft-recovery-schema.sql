-- DRAFT ONLY. The locked staging table and private bucket were created in
-- 20261221174231_create_locked_ag_studio_migration_staging.sql.
-- Activate these student policies only after owner-verified Auth and
-- application import transport are implemented, with two-user access tests.
begin;
grant select, insert on public.ag_studio_migration_receipts to authenticated;
-- User receipts are client assertions of readback; the reconciliation job
-- independently verifies bytes and checks ownership before cutover.
create policy ag_import_receipt_read on public.ag_studio_migration_receipts
  for select to authenticated using ((select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false');
create policy ag_import_receipt_create on public.ag_studio_migration_receipts
  for insert to authenticated with check ((select auth.uid()) = user_id
    and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false'
    and source_kind <> 'admin-draft');
create policy ag_import_archive_read on storage.objects for select to authenticated
  using (bucket_id = 'ag-studio-migration-archive'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false');
create policy ag_import_archive_create on storage.objects for insert to authenticated
  with check (bucket_id = 'ag-studio-migration-archive'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] in ('profile','gpa','theme',
      'editor-word','editor-powerpoint','editor-excel','editor-canva')
    and name ~ '^[0-9a-f-]{36}/[a-z-]+/[0-9a-f]{64}\.json$'
    and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false');
-- Admin draft recovery must use the existing verified email allowlist and
-- a separate privileged, version-aware flow, not these student policies.
commit;

-- DRAFT ONLY: do not apply until target schema, auth configuration,
-- existing policies and storage limits have been inspected. This is a
-- recovery-import staging area, not the final learner data model.
begin;
create table public.ag_studio_migration_receipts (
  user_id uuid not null references auth.users(id),
  source_kind text not null check (source_kind in ('profile','gpa','theme','admin-draft',
      'editor-word','editor-powerpoint','editor-excel','editor-canva')),
  checksum text not null check (checksum ~ '^[0-9a-f]{64}$'),
  object_path text not null,
  byte_count bigint not null check (byte_count > 0),
  received_at timestamptz not null default now(),
  primary key (user_id, source_kind, checksum),
  check (object_path = user_id::text || '/' || source_kind || '/' || checksum || '.json')
);
alter table public.ag_studio_migration_receipts enable row level security;
revoke all on public.ag_studio_migration_receipts from public, anon, authenticated;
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
-- Provision private bucket ag-studio-migration-archive via Storage API after
-- checking it does not exist. Do not write storage.objects metadata directly.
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

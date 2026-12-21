-- Add a private, initially locked recovery staging area. No existing application data is changed.
create table public.ag_studio_migration_receipts (
  user_id uuid not null references auth.users(id),
  source_kind text not null check (source_kind in ('profile','gpa','theme','admin-draft','editor-word','editor-powerpoint','editor-excel','editor-canva')),
  checksum text not null check (checksum ~ '^[0-9a-f]{64}$'),
  object_path text not null,
  byte_count bigint not null check (byte_count > 0),
  received_at timestamptz not null default now(),
  primary key (user_id, source_kind, checksum),
  check (object_path = user_id::text || '/' || source_kind || '/' || checksum || '.json')
);
alter table public.ag_studio_migration_receipts enable row level security;
revoke all on public.ag_studio_migration_receipts from public, anon, authenticated;
grant select, insert on public.ag_studio_migration_receipts to service_role;
-- No client policies or grants until verified authentication, import and access tests exist.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ag-studio-migration-archive','ag-studio-migration-archive',false,10485760,array['application/json']);

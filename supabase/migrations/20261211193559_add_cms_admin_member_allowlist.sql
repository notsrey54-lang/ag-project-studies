create table if not exists public.cms_admin_members (
  email text primary key,
  constraint cms_admin_members_email_normalized check (email = lower(btrim(email)) and position('@' in email) > 1)
);
alter table public.cms_admin_members enable row level security;
revoke all on table public.cms_admin_members from public, anon, authenticated;
grant select on table public.cms_admin_members to service_role;

-- Device records contain only encrypted data. The device secret never enters Postgres.
-- Account scopes are derived by the Edge Function from verified Supabase Auth sessions.
create table public.studio_learner_items (
  owner_key text not null,
  user_id uuid references auth.users(id) on delete restrict,
  kind text not null check (kind in ('profile','gpa','theme','editor-word','editor-powerpoint','editor-excel','editor-canva')),
  revision bigint not null check (revision > 0),
  payload text,
  object_path text,
  previous_path text,
  import_path text,
  checksum text not null check (checksum ~ '^[a-f0-9]{64}$'),
  byte_count integer not null check (byte_count between 1 and 25165824),
  updated_at timestamptz not null default now(),
  primary key(owner_key,kind),
  check ((user_id is null and owner_key ~ '^device-[a-f0-9]{64}$')
      or (user_id is not null and owner_key = 'user-' || user_id::text)),
  check ((kind like 'editor-%' and payload is null and object_path is not null)
      or (kind not like 'editor-%' and payload is not null and object_path is null)),
  check (object_path is null or starts_with(object_path,owner_key || '/' || kind || '/')),
  check (previous_path is null or starts_with(previous_path,owner_key || '/' || kind || '/'))
);
create index studio_learner_user_id_idx on public.studio_learner_items(user_id) where user_id is not null;
alter table public.studio_learner_items enable row level security;
revoke all on public.studio_learner_items from public,anon,authenticated;
grant select,insert,update,delete on public.studio_learner_items to service_role;
create policy studio_items_edge_only on public.studio_learner_items for all to anon,authenticated using (false) with check (false);

-- Bound public guest uploads, including failed retries. No addresses or secrets are recorded.
create table public.studio_save_limits (
  scope text primary key, started timestamptz not null, requests int not null, bytes bigint not null
);
alter table public.studio_save_limits enable row level security;
revoke all on public.studio_save_limits from public,anon,authenticated;
grant select,insert,update,delete on public.studio_save_limits to service_role;
create policy studio_limits_edge_only on public.studio_save_limits for all to anon,authenticated using(false) with check(false);
create function public.studio_reserve_write(p_scope text, p_bytes integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  counter public.studio_save_limits%rowtype;
  period interval := case when p_scope = 'guest-total' then interval '1 day' else interval '5 minutes' end;
begin
  if p_bytes is null or p_bytes < 1 or p_bytes > 25165824 then return false; end if;
  insert into public.studio_save_limits as prior(scope,started,requests,bytes)
    values(p_scope,now(),1,p_bytes)
    on conflict(scope) do update set
      started=case when prior.started + period < now() then now() else prior.started end,
      requests=case when prior.started + period < now() then 1 else prior.requests+1 end,
      bytes=case when prior.started + period < now() then p_bytes else prior.bytes+p_bytes end
    returning * into counter;
  if p_scope='guest-total' then return counter.requests <= 30000 and counter.bytes <= 268435456; end if;
  return counter.requests <= 360 and counter.bytes <= 104857600;
end;
$$;
revoke all on function public.studio_reserve_write(text,integer) from public,anon,authenticated;
grant execute on function public.studio_reserve_write(text,integer) to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
('studio-learner-files','studio-learner-files',false,25165824,array['application/octet-stream']),
('studio-course-files','studio-course-files',false,6291456,array['text/html','application/octet-stream']);

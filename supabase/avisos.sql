-- Recados do administrador, entregues pelo mascote e por notificação push. Pode correr mais de uma vez.
create table if not exists public.app_messages (
  id bigint generated always as identity primary key, created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  kind text not null default 'aviso' check (kind in ('aviso','manutencao','novidade','elogio')),
  title text not null check (char_length(title) between 1 and 80), body text not null default '' check (char_length(body) <= 400),
  target_user uuid references auth.users(id) on delete cascade, target_team uuid references public.teams(id) on delete cascade,
  starts_at timestamptz, ends_at timestamptz, cancelled boolean not null default false,
  check (kind <> 'manutencao' or (starts_at is not null and ends_at > starts_at))
);
create table if not exists public.app_message_reads (
  message_id bigint not null references public.app_messages(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(), primary key (message_id, user_id)
);
create table if not exists public.push_subs (
  endpoint text primary key check (endpoint like 'https://%' and char_length(endpoint) < 1000), user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) < 200), auth text not null check (char_length(auth) < 100), device text, created_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs(user_id);
create table if not exists public.push_keys (id int primary key default 1 check (id = 1), public_key text not null, private_key text not null);
alter table public.app_messages enable row level security; alter table public.app_message_reads enable row level security;
alter table public.push_subs enable row level security; alter table public.push_keys enable row level security;
revoke all on public.app_messages, public.app_message_reads, public.push_subs, public.push_keys from anon, authenticated;

create or replace function public.message_for(m public.app_messages, u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when m.target_user is not null then m.target_user = u
    when m.target_team is not null then exists (select 1 from public.team_members t where t.team_id = m.target_team and t.user_id = u) else true end;
$$;
create or replace function public.my_messages() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'at', m.created_at, 'kind', m.kind, 'title', m.title, 'body', m.body, 'starts', m.starts_at, 'ends', m.ends_at, 'read', r.user_id is not null) order by m.id), '[]'::jsonb)
  from public.app_messages m left join public.app_message_reads r on r.message_id = m.id and r.user_id = auth.uid()
  where auth.uid() is not null and not m.cancelled and m.created_at > now() - interval '14 days' and public.message_for(m, auth.uid())
    and (m.ends_at is null or m.ends_at > now()) and (r.user_id is null or m.kind = 'manutencao');
$$;
create or replace function public.read_message(p_id bigint) returns void
language sql security definer set search_path = public as $$
  insert into public.app_message_reads(message_id, user_id) select m.id, auth.uid() from public.app_messages m where m.id = p_id and auth.uid() is not null and public.message_for(m, auth.uid()) on conflict do nothing;
$$;
create or replace function public.push_key() returns text language sql stable security definer set search_path = public as $$ select public_key from public.push_keys where id = 1; $$;
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_device text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sem_sessao'; end if;
  insert into public.push_subs(endpoint, user_id, p256dh, auth, device) values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_device, 60))
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device;
  delete from public.push_subs where user_id = auth.uid() and endpoint not in (select endpoint from public.push_subs where user_id = auth.uid() order by created_at desc limit 8);
end $$;
create or replace function public.push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = public as $$ delete from public.push_subs where endpoint = p_endpoint and user_id = auth.uid(); $$;

create or replace function public.admin_send_message(p_kind text, p_title text, p_body text, p_user uuid default null, p_team uuid default null, p_starts timestamptz default null, p_ends timestamptz default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  insert into public.app_messages(created_by, kind, title, body, target_user, target_team, starts_at, ends_at)
    values (auth.uid(), p_kind, trim(p_title), trim(coalesce(p_body, '')), p_user, p_team, p_starts, p_ends) returning id into v;
  return v;
end $$;
create or replace function public.admin_messages() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  return jsonb_build_object(
    'push_users', coalesce((select jsonb_agg(distinct s.user_id) from public.push_subs s), '[]'::jsonb),
    'list', coalesce((select jsonb_agg(x order by (x->>'id')::bigint desc) from (
      select jsonb_build_object('id', m.id, 'at', m.created_at, 'kind', m.kind, 'title', m.title, 'body', m.body, 'starts', m.starts_at, 'ends', m.ends_at, 'cancelled', m.cancelled,
        'user', m.target_user, 'team', m.target_team,
        'reads', coalesce((select jsonb_agg(jsonb_build_object('user', r.user_id, 'at', r.read_at)) from public.app_message_reads r where r.message_id = m.id), '[]'::jsonb),
        'to', coalesce((select jsonb_agg(u.id) from auth.users u where public.message_for(m, u.id)), '[]'::jsonb)) x
      from public.app_messages m order by m.id desc limit 40) q), '[]'::jsonb));
end $$;
create or replace function public.admin_cancel_message(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin if not public.is_app_admin() then raise exception 'sem_permissao'; end if; update public.app_messages set cancelled = true where id = p_id; end $$;
create or replace function public.admin_init_push(p_public text, p_private text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  insert into public.push_keys(id, public_key, private_key) values (1, p_public, p_private) on conflict (id) do nothing;
  return (select public_key from public.push_keys where id = 1);
end $$;
create or replace function public.admin_push_targets(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m public.app_messages;
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  select * into m from public.app_messages where id = p_id and not cancelled; if m.id is null then raise exception 'recado não encontrado'; end if;
  return jsonb_build_object('kind', m.kind, 'title', m.title, 'body', m.body, 'starts', m.starts_at, 'ends', m.ends_at,
    'pub', (select public_key from public.push_keys), 'priv', (select private_key from public.push_keys),
    'subs', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'user', s.user_id)) from public.push_subs s where public.message_for(m, s.user_id)), '[]'::jsonb));
end $$;
create or replace function public.admin_push_drop(p_endpoints text[]) returns void
language plpgsql security definer set search_path = public as $$
begin if not public.is_app_admin() then raise exception 'sem_permissao'; end if; delete from public.push_subs where endpoint = any(p_endpoints); end $$;

do $$ declare f text; begin
  foreach f in array array['message_for(public.app_messages, uuid)','my_messages()','read_message(bigint)','push_key()','push_subscribe(text,text,text,text)','push_unsubscribe(text)','admin_send_message(text,text,text,uuid,uuid,timestamptz,timestamptz)','admin_messages()','admin_cancel_message(bigint)','admin_init_push(text,text)','admin_push_targets(bigint)','admin_push_drop(text[])'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    if f not like 'message_for%' then execute 'grant execute on function public.' || f || ' to authenticated'; end if;
  end loop; end $$;
notify pgrst, 'reload schema';
select 'recados prontos' as ok;

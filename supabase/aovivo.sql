-- "Ao vivo": o administrador convida, a pessoa decide. Sem aceite nada é recebido; ao parar, a posição é apagada. Pode correr mais de uma vez.
create table if not exists public.live_share (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'convidada' check (status in ('convidada','ativa','recusada','parada')),
  invited_at timestamptz not null default now(), decided_at timestamptz, expires_at timestamptz,
  seen_at timestamptz, pos jsonb, route jsonb
);
create table if not exists public.live_events (
  id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(), kind text not null check (char_length(kind) <= 20), info jsonb not null default '{}'::jsonb
);
create index if not exists live_events_user on public.live_events(user_id, id desc);
alter table public.live_share enable row level security; alter table public.live_events enable row level security;
revoke all on public.live_share, public.live_events from anon, authenticated;

-- autorização vencida (fim do dia de trabalho): apaga posição e rota. Mudanças ficam 7 dias.
create or replace function public.live_clean() returns void language sql security definer set search_path = public as $$
  update public.live_share set status = 'parada', pos = null, route = null, expires_at = null where status = 'ativa' and expires_at < now();
  delete from public.live_events where at < now() - interval '7 days';
$$;

create or replace function public.live_mine() returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.live_share;
begin
  if auth.uid() is null then return null; end if;
  perform public.live_clean();
  select * into s from public.live_share where user_id = auth.uid(); if not found then return null; end if;
  return jsonb_build_object('status', s.status, 'expires', s.expires_at);
end $$;
-- só responde a um convite aberto: a resposta não pode criar um convite
create or replace function public.live_answer(p_yes boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  update public.live_share set status = case when p_yes then 'ativa' else 'recusada' end, decided_at = now(), expires_at = case when p_yes then now() + interval '12 hours' end, pos = null, route = null, seen_at = null
    where user_id = auth.uid() and status = 'convidada';
  if not found then raise exception 'sem_convite'; end if;
  insert into public.live_events(user_id, kind) values (auth.uid(), case when p_yes then 'aceitou' else 'recusou' end);
  return public.live_mine();
end $$;
create or replace function public.live_stop() returns void language plpgsql security definer set search_path = public as $$
begin
  update public.live_share set status = 'parada', pos = null, route = null, expires_at = null, decided_at = now() where user_id = auth.uid() and status = 'ativa';
  if found then insert into public.live_events(user_id, kind) values (auth.uid(), 'parou'); end if;
end $$;
-- devolve false quando já não há autorização: o app para na hora
create or replace function public.live_push(p_pos jsonb, p_route jsonb default null, p_events jsonb default null) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if pg_column_size(p_pos) > 2000 or pg_column_size(p_route) > 60000 or pg_column_size(p_events) > 40000 then raise exception 'grande_demais'; end if;
  update public.live_share set seen_at = now(), pos = coalesce(p_pos, pos), route = coalesce(p_route, route) where user_id = auth.uid() and status = 'ativa' and expires_at > now();
  if not found then return false; end if;
  if jsonb_typeof(p_events) = 'array' then
    insert into public.live_events(user_id, at, kind, info)
      select auth.uid(), least(now(), greatest(now() - interval '6 hours', coalesce((e->>'at')::timestamptz, now()))), left(coalesce(e->>'kind', '?'), 20), coalesce(e->'info', '{}'::jsonb)
      from jsonb_array_elements(p_events) with ordinality x(e, n) where n <= 60 order by n;
    delete from public.live_events where user_id = auth.uid() and id < (select min(id) from (select id from public.live_events where user_id = auth.uid() order by id desc limit 2000) q);
  end if;
  return true;
end $$;

create or replace function public.admin_live_invite(p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  insert into public.live_share(user_id) values (p_user)
    on conflict (user_id) do update set status = 'convidada', invited_at = now(), decided_at = null, expires_at = null, pos = null, route = null, seen_at = null where live_share.status <> 'ativa';
end $$;
create or replace function public.admin_live_end(p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  update public.live_share set status = 'parada', pos = null, route = null, expires_at = null where user_id = p_user and status in ('ativa', 'convidada');
end $$;
create or replace function public.admin_live() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  perform public.live_clean();
  return jsonb_build_object('now', now(), 'list', coalesce((select jsonb_agg(jsonb_build_object('id', s.user_id, 'status', s.status, 'invited', s.invited_at, 'decided', s.decided_at, 'expires', s.expires_at, 'seen', s.seen_at, 'pos', s.pos, 'route', s.route)) from public.live_share s), '[]'::jsonb));
end $$;
create or replace function public.admin_live_events(p_user uuid, p_after bigint default 0) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'at', q.at, 'kind', q.kind, 'info', q.info) order by q.id desc) from (select * from public.live_events where user_id = p_user and id > p_after order by id desc limit 200) q), '[]'::jsonb);
end $$;

do $$ declare f text; begin
  foreach f in array array['live_clean()','live_mine()','live_answer(boolean)','live_stop()','live_push(jsonb,jsonb,jsonb)','admin_live_invite(uuid)','admin_live_end(uuid)','admin_live()','admin_live_events(uuid,bigint)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    if f <> 'live_clean()' then execute 'grant execute on function public.' || f || ' to authenticated'; end if;
  end loop;
end $$;
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('b2-aovivo-limpa', '*/15 * * * *', 'select public.live_clean()'); end if; end $$;

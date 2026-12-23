-- Notificações automáticas das festas (Natal, Ano Novo…). Precisa do avisos.sql. Pode correr mais de uma vez.
create extension if not exists pg_cron; create extension if not exists pg_net;
create table if not exists public.push_cron (id int primary key default 1 check (id = 1), token text not null);
insert into public.push_cron(id, token) values (1, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict do nothing; -- senha interna: nasce aqui e não sai do servidor
create table if not exists public.push_sent (key text not null, endpoint text not null references public.push_subs(endpoint) on delete cascade, at timestamptz not null default now(), primary key (key, endpoint));
alter table public.push_cron enable row level security; alter table public.push_sent enable row level security;
revoke all on public.push_cron, public.push_sent from anon, authenticated;
create or replace function public.festa_ok(t text) returns void language plpgsql stable security definer set search_path = public as $$
begin if t is null or not exists (select 1 from public.push_cron where token = t) then raise exception 'sem_permissao'; end if; end $$;
create or replace function public.festa_init(t text, p_public text default null, p_private text default null) returns boolean language plpgsql security definer set search_path = public as $$
begin perform public.festa_ok(t);
  if p_public is not null and p_private is not null then insert into public.push_keys(id, public_key, private_key) values (1, p_public, p_private) on conflict (id) do nothing; end if;
  return exists (select 1 from public.push_keys); end $$;
create or replace function public.festa_claim(t text, p_key text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin perform public.festa_ok(t);
  with novo as (insert into public.push_sent(key, endpoint) select p_key, s.endpoint from public.push_subs s where not exists (select 1 from public.app_blocked b where b.user_id = s.user_id) on conflict do nothing returning endpoint)
  select jsonb_build_object('pub', (select public_key from public.push_keys), 'priv', (select private_key from public.push_keys),
    'subs', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'user', s.user_id, 'name', (select m.display_name from public.team_members m where m.user_id = s.user_id limit 1))) from public.push_subs s join novo n on n.endpoint = s.endpoint), '[]'::jsonb)) into r;
  return r; end $$;
create or replace function public.festa_drop(t text, p_endpoints text[]) returns void language plpgsql security definer set search_path = public as $$
begin perform public.festa_ok(t); delete from public.push_subs where endpoint = any(p_endpoints); end $$;
create or replace function public.festa_tick() returns bigint language sql security definer set search_path = public as $$
  select net.http_post(url := 'https://b2-rota.vercel.app/api/push', body := '{"festa":true}'::jsonb, headers := jsonb_build_object('content-type', 'application/json', 'x-b2-token', (select token from public.push_cron where id = 1)), timeout_milliseconds := 20000);
$$;
revoke all on function public.festa_ok(text), public.festa_init(text, text, text), public.festa_claim(text, text), public.festa_drop(text, text[]), public.festa_tick() from public, anon, authenticated;
grant execute on function public.festa_init(text, text, text), public.festa_claim(text, text), public.festa_drop(text, text[]) to anon;
-- 9h, 13h e 17h em Três Lagoas: quem ativar as notificações mais tarde ainda recebe no mesmo dia, e ninguém recebe duas vezes
select cron.schedule('b2-festas', '0 13,17,21 * * *', 'select public.festa_tick()');
notify pgrst, 'reload schema';
select 'festas prontas' as ok;

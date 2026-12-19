-- B2 Rota: tudo de uma vez (relatórios de rota + painel de administrador). Cole no SQL Editor do Supabase e carregue em Run.
-- Relatórios de rota enviados pelo app (botão "Reportar problema" + telemetria automática anónima).
-- Qualquer um pode INSERIR (inclusive quem usa sem conta); ninguém lê pela API pública.
create table if not exists public.route_reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('manual','auto')),
  app_version text, device text,
  n_stops int, app_km numeric, app_min numeric, ext_km numeric, ext_min numeric,
  problems text[] default '{}', comment text,
  payload jsonb
);
alter table public.route_reports enable row level security;
drop policy if exists "inserir relatorios" on public.route_reports;
create policy "inserir relatorios" on public.route_reports for insert to anon, authenticated with check (true);
grant insert on public.route_reports to anon, authenticated;

-- Painel de administrador do B2 Rota.
-- Só quem estiver na tabela app_admins (por e-mail da conta) consegue chamar estas funções.


create table if not exists public.app_admins (email text primary key);
alter table public.app_admins enable row level security; -- ninguém lê pela API

create or replace function public.is_app_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins a where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
grant execute on function public.is_app_admin() to authenticated;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  select jsonb_build_object(
    'users', (select count(*) from auth.users),
    'users_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'active_7d', (select count(distinct created_by) from public.records where server_updated_at > now() - interval '7 days'),
    'teams', (select count(*) from public.teams),
    'deliveries_7d', (select count(*) from public.records where kind = 'delivery' and not deleted and (data->>'date') >= to_char(now() - interval '7 days', 'YYYY-MM-DD')),
    'delivered_7d', (select count(*) from public.records where kind = 'delivery' and not deleted and data->>'status' = 'entregue' and (data->>'date') >= to_char(now() - interval '7 days', 'YYYY-MM-DD')),
    'team_list', coalesce((select jsonb_agg(t order by t->>'last' desc nulls last) from (
        select jsonb_build_object(
          'name', tm.name, 'created', tm.created_at,
          'members', (select jsonb_agg(m.display_name) from public.team_members m where m.team_id = tm.id),
          'deliveries', (select count(*) from public.records x where x.team_id = tm.id and x.kind = 'delivery' and not x.deleted),
          'last', (select max(server_updated_at) from public.records x where x.team_id = tm.id)) as t
        from public.teams tm) q), '[]'::jsonb),
    'user_list', coalesce((select jsonb_agg(jsonb_build_object('email', u.email, 'created', u.created_at, 'last_login', u.last_sign_in_at, 'confirmed', u.email_confirmed_at is not null,
        'name', (select m.display_name from public.team_members m where m.user_id = u.id limit 1),
        'team', (select t.name from public.team_members m join public.teams t on t.id = m.team_id where m.user_id = u.id limit 1)) order by u.created_at desc)
      from auth.users u), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'kind', kind, 'v', app_version, 'device', device, 'n', n_stops,
        'app_km', app_km, 'app_min', app_min, 'ext_km', ext_km, 'ext_min', ext_min, 'problems', problems, 'comment', comment) order by created_at desc)
      from (select * from public.route_reports order by created_at desc limit 50) z), '[]'::jsonb)
  ) into r;
  return r;
end $$;
grant execute on function public.admin_overview() to authenticated;

insert into public.app_admins(email) values ('shervensquyas@gmail.com') on conflict do nothing;

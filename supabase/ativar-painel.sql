-- B2 Rota: ativa relatórios de rota, problemas e sugestões e o painel de administrador.
-- Cole tudo no SQL Editor do Supabase e carregue em Run. Pode correr mais de uma vez.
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

-- Problemas e sugestões enviados pelo app (Perfil → Problemas e sugestões).
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  email text, name text, team text,
  kind text not null check (kind in ('problema','sugestao','duvida')),
  area text, message text not null,
  app_version text, device text, screen text,
  image text,               -- print comprimido (data:image/jpeg;base64,…), opcional
  status text not null default 'novo' check (status in ('novo','analise','resolvido','arquivado')),
  admin_note text,
  updated_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
drop policy if exists "enviar feedback" on public.feedback;
create policy "enviar feedback" on public.feedback for insert to anon, authenticated with check (true);
drop policy if exists "ver os meus" on public.feedback;
create policy "ver os meus" on public.feedback for select to authenticated using (user_id = auth.uid());
grant insert on public.feedback to anon, authenticated;
grant select on public.feedback to authenticated;

create or replace function public.admin_feedback() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  return coalesce((select jsonb_agg(to_jsonb(f) order by f.status = 'novo' desc, f.created_at desc) from (select * from public.feedback order by created_at desc limit 300) f), '[]'::jsonb);
end $$;
grant execute on function public.admin_feedback() to authenticated;

create or replace function public.admin_set_feedback(p_id bigint, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  update public.feedback set status = p_status, admin_note = coalesce(p_note, admin_note), updated_at = now() where id = p_id;
end $$;
grant execute on function public.admin_set_feedback(bigint, text, text) to authenticated;

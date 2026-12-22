-- Painel de administrador completo: bloquear, apagar, renomear, mover de equipe, exportar dados.
create table if not exists public.app_blocked (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text, at timestamptz not null default now()
);
alter table public.app_blocked enable row level security;

-- conta bloqueada perde o acesso aos dados da equipe (o servidor recusa)
create or replace function public.is_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_members where team_id = t and user_id = auth.uid())
     and not exists (select 1 from public.app_blocked where user_id = auth.uid());
$$;

create or replace function public.am_i_blocked() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_blocked where user_id = auth.uid());
$$;
grant execute on function public.am_i_blocked() to authenticated;

-- ações sobre uma pessoa: block | unblock | rename | remove_team | move_team | delete
create or replace function public.admin_user_action(p_user uuid, p_action text, p_value text default null) returns text
language plpgsql security definer set search_path = public, auth as $$
declare v_email text;
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  select email into v_email from auth.users where id = p_user;
  if v_email is null then raise exception 'pessoa não encontrada'; end if;
  if lower(v_email) in (select lower(email) from public.app_admins) and p_action in ('block','delete') then raise exception 'não pode bloquear ou apagar um administrador'; end if;
  if p_action = 'block' then insert into public.app_blocked(user_id, reason) values (p_user, p_value) on conflict (user_id) do update set reason = excluded.reason, at = now();
  elsif p_action = 'unblock' then delete from public.app_blocked where user_id = p_user;
  elsif p_action = 'rename' then update public.team_members set display_name = coalesce(nullif(trim(p_value), ''), display_name) where user_id = p_user;
  elsif p_action = 'remove_team' then delete from public.team_members where user_id = p_user;
  elsif p_action = 'move_team' then
    delete from public.team_members where user_id = p_user;
    insert into public.team_members(team_id, user_id, display_name)
      values (p_value::uuid, p_user, coalesce((select raw_user_meta_data->>'name' from auth.users where id = p_user), split_part(v_email, '@', 1)));
  elsif p_action = 'delete' then delete from auth.users where id = p_user;
  else raise exception 'ação desconhecida';
  end if;
  return 'ok';
end $$;
grant execute on function public.admin_user_action(uuid, text, text) to authenticated;

-- ações sobre uma equipe: rename | delete (apaga a equipe e os registos dela)
create or replace function public.admin_team_action(p_team uuid, p_action text, p_value text default null) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  if p_action = 'rename' then update public.teams set name = coalesce(nullif(trim(p_value), ''), name) where id = p_team;
  elsif p_action = 'delete' then delete from public.teams where id = p_team;
  else raise exception 'ação desconhecida';
  end if;
  return 'ok';
end $$;
grant execute on function public.admin_team_action(uuid, text, text) to authenticated;

-- tudo o que o painel mostra, numa chamada
create or replace function public.admin_full() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare r jsonb;
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  select jsonb_build_object(
    'users', coalesce((select jsonb_agg(jsonb_build_object(
        'id', u.id, 'email', u.email, 'created', u.created_at, 'last_login', u.last_sign_in_at, 'confirmed', u.email_confirmed_at is not null,
        'name', m.display_name, 'team', t.name, 'team_id', t.id,
        'blocked', exists (select 1 from public.app_blocked b where b.user_id = u.id),
        'admin', lower(u.email) in (select lower(email) from public.app_admins),
        'records', (select count(*) from public.records x where x.created_by = u.id),
        'last_sync', (select max(server_updated_at) from public.records x where x.created_by = u.id),
        'errors', (select count(*) from public.client_errors e where lower(e.email) = lower(u.email)),
        'build', u.raw_user_meta_data->>'app_build', 'build_at', u.raw_user_meta_data->>'app_build_at'
      ) order by u.created_at desc)
      from auth.users u left join public.team_members m on m.user_id = u.id left join public.teams t on t.id = m.team_id), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(jsonb_build_object(
        'id', tm.id, 'name', tm.name, 'code', tm.invite_code, 'created', tm.created_at,
        'members', (select jsonb_agg(m.display_name) from public.team_members m where m.team_id = tm.id),
        'deliveries', (select count(*) from public.records x where x.team_id = tm.id and x.kind = 'delivery' and not x.deleted),
        'delivered', (select count(*) from public.records x where x.team_id = tm.id and x.kind = 'delivery' and not x.deleted and x.data->>'status' = 'entregue'),
        'failed', (select count(*) from public.records x where x.team_id = tm.id and x.kind = 'delivery' and not x.deleted and x.data->>'status' = 'falhou'),
        'records', (select count(*) from public.records x where x.team_id = tm.id),
        'last', (select max(server_updated_at) from public.records x where x.team_id = tm.id)
      ) order by tm.created_at desc) from public.teams tm), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', d, 'n', n, 'ok', ok) order by d) from (
        select x.data->>'date' d, count(*) n, count(*) filter (where x.data->>'status' = 'entregue') ok
        from public.records x where x.kind = 'delivery' and not x.deleted and x.data->>'date' >= to_char(now() - interval '30 days', 'YYYY-MM-DD')
        group by 1) q), '[]'::jsonb),
    'totals', jsonb_build_object(
        'deliveries', (select count(*) from public.records where kind = 'delivery' and not deleted),
        'delivered', (select count(*) from public.records where kind = 'delivery' and not deleted and data->>'status' = 'entregue'),
        'failed', (select count(*) from public.records where kind = 'delivery' and not deleted and data->>'status' = 'falhou'),
        'records', (select count(*) from public.records),
        'feedback_open', (select count(*) from public.feedback where status in ('novo','analise')),
        'errors_7d', (select count(*) from public.client_errors where created_at > now() - interval '7 days'),
        'reports', (select count(*) from public.route_reports)),
    'reports', coalesce((select jsonb_agg(to_jsonb(z) order by z.created_at desc) from (select id, created_at, kind, app_version, device, n_stops, app_km, app_min, ext_km, ext_min, problems, comment from public.route_reports order by created_at desc limit 200) z), '[]'::jsonb)
  ) into r;
  return r;
end $$;
grant execute on function public.admin_full() to authenticated;

-- exportar entregas (para relatório/CSV)
create or replace function public.admin_export_deliveries(p_from text, p_to text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'equipe', t.name, 'data', x.data->>'date', 'estado', x.data->>'status', 'rua', x.data->>'street', 'numero', x.data->>'number',
      'bairro', x.data->>'district', 'cliente', x.data->>'customer', 'rastreio', x.data->>'tracking', 'feita_por', x.data->>'doneBy', 'hora', x.data->>'doneAt'
    ) order by x.data->>'date', t.name)
    from public.records x join public.teams t on t.id = x.team_id
    where x.kind = 'delivery' and not x.deleted and x.data->>'date' between p_from and p_to), '[]'::jsonb);
end $$;
grant execute on function public.admin_export_deliveries(text, text) to authenticated;

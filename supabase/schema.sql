-- B2 Rota — esquema Supabase
-- Uma equipa (Bárbara + Beatriz) partilha todos os registos.
-- Cada registo do app (entrega, despesa, conta, turno…) é uma linha em `records`,
-- com os campos em `data` (jsonb). Sincronização offline-first por server_updated_at.



create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default '',
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index if not exists team_members_user_idx on public.team_members(user_id);

create table if not exists public.records (
  id text primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  kind text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  server_updated_at timestamptz not null default now()
);
create index if not exists records_team_sync_idx on public.records(team_id, server_updated_at);
create index if not exists records_team_kind_idx on public.records(team_id, kind);

-- carimbo do servidor + "última escrita vence" pelo relógio do cliente
create or replace function public.records_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.updated_at < old.updated_at then
      return old; -- versão mais antiga chegou atrasada: ignora
    end if;
    new.team_id := old.team_id; -- registo não muda de equipa
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
for each row execute function public.records_touch();

create or replace function public.is_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_members where team_id = t and user_id = auth.uid());
$$;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.records enable row level security;

drop policy if exists teams_read on public.teams;
create policy teams_read on public.teams for select to authenticated using (public.is_member(id));

drop policy if exists members_read on public.team_members;
create policy members_read on public.team_members for select to authenticated using (public.is_member(team_id));

drop policy if exists records_read on public.records;
create policy records_read on public.records for select to authenticated using (public.is_member(team_id));
drop policy if exists records_insert on public.records;
create policy records_insert on public.records for insert to authenticated with check (public.is_member(team_id));
drop policy if exists records_update on public.records;
create policy records_update on public.records for update to authenticated using (public.is_member(team_id)) with check (public.is_member(team_id));

-- equipa: criar / entrar com código / ver a minha
create or replace function public.create_team(p_name text, p_display text) returns public.teams
language plpgsql security definer set search_path = public as $$
declare t public.teams; code text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  loop
    code := upper(substr(translate(encode(extensions.gen_random_bytes(6), 'base64'), '+/=0O1Il', ''), 1, 6));
    exit when length(code) = 6 and not exists (select 1 from public.teams where invite_code = code);
  end loop;
  insert into public.teams(name, invite_code) values (coalesce(nullif(trim(p_name), ''), 'Equipe B2'), code) returning * into t;
  insert into public.team_members(team_id, user_id, display_name) values (t.id, auth.uid(), coalesce(p_display, ''));
  return t;
end $$;

create or replace function public.join_team(p_code text, p_display text) returns public.teams
language plpgsql security definer set search_path = public as $$
declare t public.teams;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into t from public.teams where invite_code = upper(trim(p_code));
  if not found then raise exception 'invalid_code'; end if;
  insert into public.team_members(team_id, user_id, display_name) values (t.id, auth.uid(), coalesce(p_display, ''))
  on conflict (team_id, user_id) do update set display_name = excluded.display_name;
  return t;
end $$;

create or replace function public.my_team() returns table(team_id uuid, name text, invite_code text, display_name text)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.invite_code, m.display_name
  from public.team_members m join public.teams t on t.id = m.team_id
  where m.user_id = auth.uid()
  order by m.joined_at limit 1;
$$;

revoke all on function public.create_team(text, text) from public, anon;
revoke all on function public.join_team(text, text) from public, anon;
revoke all on function public.my_team() from public, anon;
grant execute on function public.create_team(text, text) to authenticated;
grant execute on function public.join_team(text, text) to authenticated;
grant execute on function public.my_team() to authenticated;
revoke all on function public.is_member(uuid) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;

-- tempo real
do $$ begin
  alter publication supabase_realtime add table public.records;
exception when duplicate_object then null; end $$;

-- fotos de prova de entrega (privadas, por equipa: <team_id>/<id>.jpg)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('provas', 'provas', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists provas_read on storage.objects;
create policy provas_read on storage.objects for select to authenticated
  using (bucket_id = 'provas' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists provas_write on storage.objects;
create policy provas_write on storage.objects for insert to authenticated
  with check (bucket_id = 'provas' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists provas_update on storage.objects;
create policy provas_update on storage.objects for update to authenticated
  using (bucket_id = 'provas' and public.is_member(((storage.foldername(name))[1])::uuid));

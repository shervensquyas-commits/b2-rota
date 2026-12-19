-- Erros que o app encontra nos telemóveis (sincronização, fotos…), para o administrador ver.
create table if not exists public.client_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  where_ text, message text, detail text, email text, name text, team_id text, ua text
);
alter table public.client_errors enable row level security;
drop policy if exists "enviar erro" on public.client_errors;
create policy "enviar erro" on public.client_errors for insert to anon, authenticated with check (true);
grant insert on public.client_errors to anon, authenticated;

create or replace function public.admin_errors() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'sem_permissao'; end if;
  return coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from (select * from public.client_errors order by created_at desc limit 100) e), '[]'::jsonb);
end $$;
grant execute on function public.admin_errors() to authenticated;

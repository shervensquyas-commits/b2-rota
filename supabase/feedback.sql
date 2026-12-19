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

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

-- 25/12/2026: remove o diagnóstico antigo (substituído pelo "Ao vivo"). Cópia das definições em b2_arquivo.removidos.
begin;
create schema if not exists b2_arquivo;
revoke all on schema b2_arquivo from public, anon, authenticated;
create table if not exists b2_arquivo.removidos (id bigint generated always as identity primary key, em timestamptz not null default now(), tipo text not null, nome text not null, def text);
alter table b2_arquivo.removidos enable row level security;
revoke all on b2_arquivo.removidos from public, anon, authenticated;
insert into b2_arquivo.removidos (tipo, nome, def)
  select 'funcao', p.oid::regprocedure::text, pg_get_functiondef(p.oid) || E';\n-- acl: ' || coalesce(p.proacl::text, '') from pg_proc p where p.prokind = 'f' and (p.pronamespace = 'route_diag_private'::regnamespace or (p.pronamespace = 'public'::regnamespace and p.proname::text ~ '^diag_'))
  union all select 'coluna', a.attrelid::regclass::text || '.' || a.attname::text, a.attnum::text || ' ' || format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' not null' else '' end || coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), '') from pg_attribute a join pg_class c on c.oid = a.attrelid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where c.relnamespace = 'route_diag_private'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
  union all select 'restricao', conrelid::regclass::text || '.' || conname::text, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'route_diag_private'::regnamespace
  union all select 'indice', indexname::text, indexdef from pg_indexes where schemaname::text = 'route_diag_private'
  union all select 'politica', tablename::text || '.' || policyname::text, cmd || ' using ' || coalesce(qual, '') || ' check ' || coalesce(with_check, '') from pg_policies where schemaname::text = 'route_diag_private'
  union all select 'cron', jobname::text, schedule || ' ' || command from cron.job where jobname::text = 'b2_diag_purge_expired_v1'
  union all select 'linhas', t.n, query_to_xml('select * from route_diag_private.' || t.n, false, true, '')::text from (values ('active_shifts'), ('canary_allowlist'), ('external_reviewer_grants'), ('feature_gate')) t(n);
do $$
declare antes bigint; f int;
begin
  select count(*) into antes from public.records;
  select count(*) into f from b2_arquivo.removidos where tipo = 'funcao';
  if f < 18 then raise exception 'copia incompleta: % funcoes', f; end if;
  if exists (select 1 from route_diag_private.sessions) then raise exception 'ha sessoes'; end if;
  if exists (select 1 from pg_policies where schemaname::text <> 'route_diag_private' and (coalesce(qual, '') || coalesce(with_check, '')) ~ 'diag') then raise exception 'politica depende do diagnostico'; end if;
  perform cron.unschedule('b2_diag_purge_expired_v1');
  drop function public.diag_can_review(), public.diag_control(uuid,uuid,text), public.diag_eligible(), public.diag_owner_pending(), public.diag_read(uuid), public.diag_record(uuid,uuid,bigint,text,boolean,boolean,text,text,text,text), public.diag_start(uuid,uuid,boolean,text);
  drop schema route_diag_private cascade;
  if (select count(*) from public.records) < antes then raise exception 'registros mudaram'; end if;
end $$;
commit;

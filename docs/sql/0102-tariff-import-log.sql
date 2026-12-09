-- ADR 0102 — Histórico de importaciones de tarifas ("qué se importó, cuándo y qué cambió").
-- Una fila por importación: cabecera (marca, tipo, fecha, fichero, nº de referencias) y el
-- resumen completo en `summary` (jsonb): nuevas, estables, desaparecidas, subidas/bajadas, etc.
-- Tabla SOLO DE AÑADIR (select + insert; sin update ni delete), con RLS por lista blanca
-- `allowed_emails` — mismo modelo de seguridad que `pricing_rules_log` (ver 0092).
--
-- Notas (ver memoria neon_direct_db_access):
--  * Este proyecto Neon usa el rol `authenticated` (no existe `anon`).
--  * El ACL por defecto concede DML completo a `authenticated` en tablas nuevas: se revoca
--    todo y se vuelve a conceder solo select + insert.
--  * Tras crear la tabla hay que refrescar la caché del Data API:
--      npx neon@latest data-api refresh-schema --project-id silent-field-02039340

create table if not exists public.tariff_import_log (
  id                bigint generated always as identity primary key,
  imported_at       timestamptz not null default now(),
  brand_id          text        not null,
  kind              text        not null default 'factura',   -- 'factura' | 'neto_neto' | 'triple_neto'
  tariff_date       date,                                      -- fecha de la tarifa (la de la importación si no se indicó otra)
  file_name         text,
  profile_id        text,                                      -- perfil de lectura que reconoció el fichero
  rows_total        integer,                                   -- referencias leídas (o actualizadas, en triple-neto)
  imported_by_email text,
  reconstructed     boolean     not null default false,        -- true = reconstruido a posteriori (sin comparación)
  summary           jsonb       not null default '{}'::jsonb   -- resumen completo, ver js/core/import-check.js
);

create index if not exists tariff_import_log_brand_idx on public.tariff_import_log (brand_id, tariff_date desc, imported_at desc);
create index if not exists tariff_import_log_date_idx  on public.tariff_import_log (tariff_date desc, imported_at desc);

alter table public.tariff_import_log enable row level security;

revoke all on public.tariff_import_log from public;
revoke all on public.tariff_import_log from authenticated;
grant select, insert on public.tariff_import_log to authenticated;

drop policy if exists allowlisted_users_select on public.tariff_import_log;
create policy allowlisted_users_select on public.tariff_import_log
  for select to authenticated
  using (((current_setting('request.jwt.claims'::text, true))::json ->> 'email'::text) in (select email from public.allowed_emails));

drop policy if exists allowlisted_users_insert on public.tariff_import_log;
create policy allowlisted_users_insert on public.tariff_import_log
  for insert to authenticated
  with check (((current_setting('request.jwt.claims'::text, true))::json ->> 'email'::text) in (select email from public.allowed_emails));

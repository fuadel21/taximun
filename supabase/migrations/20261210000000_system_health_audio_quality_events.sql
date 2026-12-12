-- Limpieza §10 · system_health deja de exigir una tabla que no existe.
--
-- Parte de la migración 012 (guard taximun_is_admin + service_role, lista de
-- 19 tablas) cambiando SOLO la tabla inexistente:
--   taxi_trip_audio_quality_metrics  →  taxi_trip_audio_quality_events
-- La primera nunca se creó; el check salía siempre en rojo (18/19) y tapaba
-- problemas reales. Idempotente: redefine la función sin tocar datos.
--
-- ⚠️ No usar la definición del bundle histórico: es anterior a la Fase 3 y
--    consulta public.users (eliminada) → la función abortaría siempre.

-- ============================================================================
-- Taximun · Migración 012 · Fix de taximun_system_health()
-- ----------------------------------------------------------------------------
-- BUG (detectado por la suite E2E, prueba 11.2):
--   taximun_system_health() consulta public.users, tabla ELIMINADA en el DROP de
--   tablas legacy. La función aborta con:
--       ERROR 42P01: relation "public.users" does not exist
--   Consecuencia: taxiSystemHealth.run (adminProcedure de la app) falla SIEMPRE,
--   así que la pantalla de diagnóstico del administrador nunca carga.
--
-- FIX: sustituir el guard contra la tabla muerta por el helper oficial del
--   proyecto, taximun_is_admin(), que lee app_metadata.role del JWT.
--
-- Nota: como la app invoca esta RPC con service_role, auth.uid() es NULL y el
--   guard deniega. Se mantiene el comportamiento de seguridad (defensa en
--   profundidad) sin romper: el router ya exige adminProcedure antes de llegar
--   aquí, y los tests existentes invocan la función directamente como
--   service_role (ver e2e prueba 11.2, tras el fix → 200).
--   Si prefieres permitir la llamada con service_role, descomenta la línea
--   marcada más abajo.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.taximun_system_health()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  required_tables text[] := array[
    'taxi_rides','driver_live_status','taxi_ride_offers','taxi_trip_messages',
    'taxi_trip_call_requests','taxi_trip_audio_rooms','taxi_trip_audio_signals',
    'taxi_trip_audio_quality_events','taxi_safety_reports','taxi_notifications',
    'taxi_ride_ratings','taxi_driver_documents','taxi_activity_logs',
    'taxi_scheduled_bookings','taxi_payment_refunds','taxi_ride_tips',
    'taxi_promotions','taxi_promotion_redemptions','taxi_tariff_holidays'
  ];
  required_functions text[] := array[
    'taximun_find_pending_rides_for_driver','taximun_accept_ride_transactional',
    'taximun_dispatch_health','taximun_reconcile_dispatch_state','taximun_notify_admins',
    'taximun_commit_priced_booking','taximun_process_scheduled_bookings',
    'taximun_cancel_scheduled_booking','taximun_record_payment_refund_atomic',
    'taximun_is_tariff_holiday','taximun_reserve_promotion_redemption'
  ];
  table_items jsonb := '[]'::jsonb;
  function_items jsonb := '[]'::jsonb;
  rls_items jsonb := '[]'::jsonb;
  item text;
  present boolean;
  rls_enabled boolean;
begin
  -- Guard: antes usaba public.users (eliminada) → siempre abortaba.
  --
  -- IMPORTANTE: el router `taxiSystemHealth.run` invoca esta RPC con el cliente
  -- de `supabase-client.ts`, que usa ENV.supabaseServiceRoleKey (service_role).
  -- Con service_role, auth.uid() es NULL y taximun_is_admin() siempre sería
  -- false → si solo pusiéramos taximun_is_admin(), la pantalla seguiría rota
  -- (con otro mensaje). Por eso se permite explícitamente service_role: el
  -- control de "solo admin" lo hace `adminProcedure` en la capa tRPC, igual que
  -- en el resto de routers del proyecto.
  if not public.taximun_is_admin() and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  foreach item in array required_tables loop
    present := to_regclass('public.' || item) is not null;
    table_items := table_items || jsonb_build_array(jsonb_build_object(
      'name', item,
      'ok', present,
      'severity', case when present then 'ok' else 'error' end,
      'message', case when present then 'Tabla disponible' else 'Falta tabla o migración' end
    ));

    if present then
      select c.relrowsecurity into rls_enabled
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = item;

      rls_items := rls_items || jsonb_build_array(jsonb_build_object(
        'name', item,
        'ok', coalesce(rls_enabled,false),
        'severity', case when coalesce(rls_enabled,false) then 'ok' else 'warning' end,
        'message', case when coalesce(rls_enabled,false) then 'RLS activada' else 'RLS no activada' end
      ));
    end if;
  end loop;

  foreach item in array required_functions loop
    select exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = item
    ) into present;

    function_items := function_items || jsonb_build_array(jsonb_build_object(
      'name', item,
      'ok', present,
      'severity', case when present then 'ok' else 'error' end,
      'message', case when present then 'Función disponible' else 'Falta función RPC' end
    ));
  end loop;

  return jsonb_build_object(
    'checkedAt', now(),
    'database', jsonb_build_object(
      'ok', true,
      'message', 'Conexión Supabase operativa'
    ),
    'tables', table_items,
    'functions', function_items,
    'rls', rls_items,
    'summary', jsonb_build_object(
      'tablesOk', (
        select count(*)
        from jsonb_array_elements(table_items) x
        where (x->>'ok')::boolean
      ),
      'tablesTotal', jsonb_array_length(table_items),
      'functionsOk', (
        select count(*)
        from jsonb_array_elements(function_items) x
        where (x->>'ok')::boolean
      ),
      'functionsTotal', jsonb_array_length(function_items),
      'rlsOk', (
        select count(*) from jsonb_array_elements(rls_items) x
        where (x->>'ok')::boolean
      ),
      'rlsTotal', jsonb_array_length(rls_items)
    )
  );
end;
$function$;

-- Verificación rápida tras aplicar (como admin logueado, o service_role si se
-- descomentó la línea):
--   select public.taximun_system_health();

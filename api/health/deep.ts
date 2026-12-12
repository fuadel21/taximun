/**
 * Health check profundo para monitorización externa (MEJORAS-PROPUESTAS.md §8).
 *
 * A diferencia de /api/health (que solo confirma que la función responde),
 * este endpoint consulta taximun_dispatch_health() y devuelve 503 si hay
 * viajes colgados u ofertas sin reconciliar. Es el que debe vigilar
 * UptimeRobot / Better Stack cada 5 minutos, para enterarte del fallo antes
 * que el pasajero.
 *
 * Respuestas:
 *   200 → ok: true  (todo sano, o avisos menores)
 *   503 → ok: false (hay que mirar el panel de despacho)
 */
const SUPABASE_URL = process.env.SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

type DispatchHealth = {
  pendingRides?: number;
  pendingOffers?: number;
  availableDrivers?: number;
  stalePendingRides?: number;
  offersForStaleDrivers?: number;
  expiredButPendingOffers?: number;
  offersForUnavailableRides?: number;
  checkedAt?: string;
};

export default async function handler(_req: any, res: any) {
  const started = Date.now();
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");

  const send = (status: number, body: Record<string, unknown>) => {
    res.statusCode = status;
    res.end(JSON.stringify({ service: "taximun-api", checkedAt: new Date().toISOString(), ms: Date.now() - started, ...body }));
  };

  if (!SUPABASE_URL || !SERVICE_KEY) {
    // El mismo fallo silencioso que ataja la mejora §6: sin configuración, la
    // app existe pero no depende de la BD real. Para un monitor, esto es caído.
    return send(503, { ok: false, checks: [{ name: "config", status: "fail", detail: "faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY" }] });
  }

  let health: DispatchHealth | null = null;
  try {
    const response = await fetch(`${SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/rpc/taximun_dispatch_health`, {
      method: "POST",
      headers: {
        apikey: SERVICE_KEY,
        authorization: `Bearer ${SERVICE_KEY}`,
        "content-type": "application/json",
        "cache-control": "no-store",
      },
      body: "{}",
    });
    if (!response.ok) {
      const text = await response.text();
      return send(503, {
        ok: false,
        checks: [{ name: "dispatch_health", status: "fail", detail: `RPC ${response.status}: ${text.slice(0, 200)}` }],
      });
    }
    health = (await response.json()) as DispatchHealth;
  } catch (error) {
    return send(503, {
      ok: false,
      checks: [{ name: "dispatch_health", status: "fail", detail: `error de red: ${(error as Error).message}` }],
    });
  }

  const stale = Number(health.stalePendingRides ?? 0);
  const expired = Number(health.expiredButPendingOffers ?? 0);
  const orphanOffers = Number(health.offersForStaleDrivers ?? 0) + Number(health.offersForUnavailableRides ?? 0);

  const checks = [
    { name: "database", status: "ok" as const },
    { name: "stale_pending_rides", status: stale > 0 ? ("fail" as const) : ("ok" as const), value: stale },
    { name: "expired_pending_offers", status: expired > 0 ? ("fail" as const) : ("ok" as const), value: expired },
    { name: "orphan_offers", status: orphanOffers > 0 ? ("warn" as const) : ("ok" as const), value: orphanOffers },
  ];
  const failing = checks.some((check) => check.status === "fail");

  return send(failing ? 503 : 200, {
    ok: !failing,
    dispatch: health,
    checks,
  });
}

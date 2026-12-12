/**
 * §8 /api/health/deep: el monitor de UptimeRobot decide con este endpoint.
 * Se prueba el handler real con fetch simulado.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const loadHandler = async (env: Record<string, string | undefined>) => {
  vi.resetModules();
  vi.stubEnv("SUPABASE_URL", env.SUPABASE_URL);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", env.SUPABASE_SERVICE_ROLE_KEY);
  const mod = await import("../api/health/deep");
  return mod.default as (req: any, res: any) => Promise<void>;
};

const fakeRes = () => {
  const res: any = { statusCode: 0, headers: {}, body: null };
  res.setHeader = (k: string, v: string) => (res.headers[k] = v);
  res.end = (chunk: string) => (res.body = JSON.parse(chunk));
  return res;
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("§8 /api/health/deep", () => {
  it("sin configuración responde 503 (no puede estar sano sin BD)", async () => {
    const handler = await loadHandler({});
    const res = fakeRes();
    await handler({}, res);
    expect(res.statusCode).toBe(503);
    expect(res.body.ok).toBe(false);
    expect(res.body.checks[0].name).toBe("config");
  });

  it("con despacho sano responde 200", async () => {
    const handler = await loadHandler({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ pendingRides: 0, stalePendingRides: 0, expiredButPendingOffers: 0, offersForStaleDrivers: 0, offersForUnavailableRides: 0 }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const res = fakeRes();
    await handler({}, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("con viajes colgados responde 503 y los señala", async () => {
    const handler = await loadHandler({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ pendingRides: 4, stalePendingRides: 2, expiredButPendingOffers: 1, offersForStaleDrivers: 0, offersForUnavailableRides: 0 }),
    }));
    const res = fakeRes();
    await handler({}, res);
    expect(res.statusCode).toBe(503);
    const failing = res.body.checks.filter((check: any) => check.status === "fail").map((check: any) => check.name);
    expect(failing).toEqual(expect.arrayContaining(["stale_pending_rides", "expired_pending_offers"]));
  });

  it("una oferta huérfana es aviso (200), no caída", async () => {
    const handler = await loadHandler({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ stalePendingRides: 0, expiredButPendingOffers: 0, offersForStaleDrivers: 3, offersForUnavailableRides: 0 }),
    }));
    const res = fakeRes();
    await handler({}, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.checks.find((check: any) => check.name === "orphan_offers").status).toBe("warn");
  });

  it("si la RPC falla (502) responde 503 con el detalle", async () => {
    const handler = await loadHandler({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 502, text: async () => "bad gateway" }));
    const res = fakeRes();
    await handler({}, res);
    expect(res.statusCode).toBe(503);
    expect(res.body.checks[0].detail).toContain("502");
  });
});

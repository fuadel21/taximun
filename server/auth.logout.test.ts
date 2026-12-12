/**
 * auth.logout — adaptado en la limpieza §10.
 *
 * El test anterior (pre-Fase 5) esperaba la cookie `app_session_id` del login
 * legacy de Manus y un `maxAge: -1`, pero el router actual:
 *  · limpia la cookie `auth-token` de Supabase y
 *  · en modo demo borra además `taximun_dev_session` con un header Set-Cookie.
 * El mock antiguo tampoco implementaba `res.setHeader`, por lo que fallaba
 * también en modo producción normal. Ahora cubre los dos modos.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const createContext = (): { ctx: TrpcContext; cleared: Array<{ name: string; options: Record<string, unknown> }>; headers: Record<string, string> } => {
  const cleared: Array<{ name: string; options: Record<string, unknown> }> = [];
  const headers: Record<string, string> = {};
  const ctx: TrpcContext = {
    user: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {
      clearCookie: (name: string, options: Record<string, unknown>) => cleared.push({ name, options }),
      setHeader: (name: string, value: string) => (headers[name] = value),
    } as unknown as TrpcContext["res"],
  };
  return { ctx, cleared, headers };
};

const loadRouter = async () => {
  vi.resetModules();
  const mod = await import("./routers");
  return mod.appRouter;
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("auth.logout", () => {
  it("en producción limpia la cookie auth-token y responde ok", async () => {
    vi.stubEnv("SUPABASE_URL", "https://ejemplo.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-test");
    const appRouter = await loadRouter();
    const { ctx, cleared, headers } = createContext();

    const result = await appRouter.createCaller(ctx).auth.logout();

    expect(result).toEqual({ success: true });
    expect(cleared).toHaveLength(1);
    expect(cleared[0]).toMatchObject({
      name: "auth-token",
      options: { httpOnly: true, secure: true, sameSite: "none", path: "/" },
    });
    // Fuera del modo demo no debe tocar la cookie de desarrollo.
    expect(headers["Set-Cookie"]).toBeUndefined();
  });

  it("en modo demo borra además la sesión de desarrollo", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    const appRouter = await loadRouter();
    const { ctx, cleared, headers } = createContext();

    const result = await appRouter.createCaller(ctx).auth.logout();

    expect(result).toEqual({ success: true });
    expect(cleared[0].name).toBe("auth-token");
    expect(headers["Set-Cookie"]).toContain("taximun_dev_session=;");
    expect(headers["Set-Cookie"]).toContain("Max-Age=0");
  });
});

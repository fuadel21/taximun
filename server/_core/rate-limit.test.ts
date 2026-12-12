import { afterEach, describe, expect, it } from "vitest";
import { RATE_LIMITS, clientKey, hit, limitForPath, resetRateLimits } from "./rate-limit";

afterEach(() => resetRateLimits());

describe("§4 rate limiting", () => {
  it("permite hasta el máximo y luego bloquea en la misma ventana", () => {
    const opts = { max: 3, windowMs: 1_000 };
    const t = 1_000_000;
    expect(hit("k", opts, t).allowed).toBe(true);
    expect(hit("k", opts, t).allowed).toBe(true);
    expect(hit("k", opts, t).allowed).toBe(true);
    const blocked = hit("k", opts, t);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBe(1_000);
  });

  it("la ventana se renueva al expirar", () => {
    const opts = { max: 1, windowMs: 1_000 };
    expect(hit("k", opts, 0).allowed).toBe(true);
    expect(hit("k", opts, 500).allowed).toBe(false);
    expect(hit("k", opts, 1_001).allowed).toBe(true);
  });

  it("claves distintas no se afectan", () => {
    const opts = { max: 1, windowMs: 1_000 };
    expect(hit("ip-a:quote", opts, 0).allowed).toBe(true);
    expect(hit("ip-b:quote", opts, 0).allowed).toBe(true);
  });

  it("quote tiene el límite más estricto que el global", () => {
    expect(RATE_LIMITS.quote.max).toBeLessThan(RATE_LIMITS.global.max);
    expect(limitForPath("system.taxiPassengerBooking.quote").name).toBe("quote");
    expect(limitForPath("system.auth.me").name).toBe("auth");
    expect(limitForPath("auth.login").name).toBe("auth");
    expect(limitForPath("system.taxiOps.getRideHistory").name).toBe("global");
  });

  it("clientKey usa la primera IP de x-forwarded-for", () => {
    expect(clientKey({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }, "auth.login")).toBe("1.2.3.4:auth");
    expect(clientKey({}, "auth.login")).toBe("sin-ip:auth");
  });

  it("el barrido de claves caducadas no crece sin límite", () => {
    const opts = { max: 1, windowMs: 10 };
    for (let i = 0; i < 1_000; i++) hit(`k${i}`, opts, 0);
    // Una petición posterior, con el reloj avanzado, purga las 1.000 anteriores.
    hit("otra", opts, 1_000);
    expect(hit("otra", { max: 2, windowMs: 10 }, 1_000).allowed).toBe(true);
  });
});

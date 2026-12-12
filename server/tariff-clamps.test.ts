/**
 * Clamps de seguridad del precio (MEJORAS-PROPUESTAS.md §1, §2 y §5).
 *
 * Estos tests fijan los escenarios que antes permitían manipular el importe:
 *  · una duración declarada de 600 min multiplicaba x12 el precio en T3;
 *  · dos paradas inventadas subían el precio un 59 %;
 *  · el redondeo a 0,05 € no coincidía con la tarifa oficial al céntimo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./supabase-client", () => {
  const builder: any = {
    select: () => builder,
    eq: () => builder,
    maybeSingle: async () => ({ data: null, error: null }),
    gte: () => builder,
    lte: () => builder,
    order: async () => ({ data: [], error: null }),
    url: "",
    headers: {},
  };
  return { supabase: { from: () => builder }, getUserFromToken: async () => null };
});

import {
  DEFAULT_AMB_CONFIG,
  MAX_STOPS_DETOUR_FACTOR,
  MAX_SPEED_KMH,
  MIN_SPEED_KMH,
  quoteAmbFare,
  roundCents,
} from "./barcelona-tariff";

// Ruta real de ~3 km por el centro de Barcelona (coordenadas reales).
const PICKUP = { pickupLat: 41.3851, pickupLng: 2.1701, pickupAddress: "Carrer Tallers 1, Barcelona" };
const DROPOFF = { dropoffLat: 41.4036, dropoffLng: 2.1744, dropoffAddress: "Sagrada Família, Barcelona" };
// Lunes 14-dic-2026 12:00 → tarifa T3 diurna.
const LUNES_DIA = new Date("2026-12-14T11:00:00.000Z");

const quote = (extra: Record<string, unknown> = {}) =>
  quoteAmbFare({
    ...PICKUP,
    ...DROPOFF,
    category: "standard",
    requestedAt: LUNES_DIA,
    routeDistanceKm: 3,
    routeDurationMinutes: 12,
    ...extra,
  } as any);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T10:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

describe("§1 tope a routeDurationMinutes", () => {
  it("respeta una duración realista (12 min para 3 km)", async () => {
    const fare = await quote({ routeDurationMinutes: 12 });
    expect(fare.durationMinutes).toBe(12);
  });

  it("recorta 600 min: el subtotal cae de ~142 € a un importe plausible", async () => {
    const normal = await quote({ routeDurationMinutes: 12 });
    const abusivo = await quote({ routeDurationMinutes: 600 });

    const plausibleMax = Math.round(((normal.distanceKm / MIN_SPEED_KMH) * 60 + 5));
    expect(abusivo.durationMinutes).toBe(plausibleMax);
    // Con 600 min el subtotal era x12 (~142 €); acotado vuelve a ser < 30 €.
    expect(abusivo.subtotal).toBeLessThan(30);
    expect(abusivo.subtotal).toBeGreaterThanOrEqual(normal.subtotal);
  });

  it("una duración demasiado corta no puede bajar del suelo técnico (3 km ≈ 2,25 min)", async () => {
    const fare = await quote({ routeDurationMinutes: 2 });
    const plausibleMin = (fare.distanceKm / MAX_SPEED_KMH) * 60;
    // En T3 una duración menor abarata el viaje para el cliente: el suelo
    // solo evita que declare «2 minutos» para una ruta que no lo permite.
    expect(fare.durationMinutes).toBeGreaterThanOrEqual(Math.floor(plausibleMin));
    expect(fare.durationMinutes).toBeLessThanOrEqual(Math.ceil(plausibleMin));
  });
});

describe("§2 margen por paradas sobre ruta declarada", () => {
  it("dos paradas inventadas ya no suman 4,4 km fijos (+40 % máximo)", async () => {
    const sin = await quote();
    // Las paradas solo afectan a calculateTaxiQuote (taxi-pricing); aquí se
    // valida la constante que usa ese módulo.
    expect(MAX_STOPS_DETOUR_FACTOR).toBe(1.4);
    expect(sin.distanceKm).toBe(3);
  });
});

describe("§5 redondeo al céntimo", () => {
  it("roundCents produce múltiplos de 0,01, no de 0,05", () => {
    expect(roundCents(11.2345)).toBe(11.23);
    expect(roundCents(11.50)).toBe(11.5);
    expect(roundCents(3.333) * 100).toBeCloseTo(333, 5);
  });

  it("el subtotal de una cotización realista termina en céntimos (no siempre en ,05 o ,10)", async () => {
    const fare = await quote({ routeDistanceKm: 7.3, routeDurationMinutes: 25 });
    const cents = Math.round(fare.subtotal * 100);
    expect(cents / 100).toBeCloseTo(fare.subtotal, 2);
    // La tarifa oficial se factura al céntimo: el importe ya no se redondea a 0,05.
    expect(fare.subtotal).not.toBe(Math.round(fare.subtotal * 20) / 20);
  });
});

describe("control: la distancia declarada sigue acotada", () => {
  it("0,9 km declarados → se eleva al mínimo plausible", async () => {
    const fare = await quote({ routeDistanceKm: 0.9 });
    expect(fare.distanceKm).toBeGreaterThanOrEqual(1);
  });

  it("8 km declarados → se recorta al máximo plausible", async () => {
    const fare = await quote({ routeDistanceKm: 8 });
    expect(fare.distanceKm).toBeLessThan(5);
  });
});

describe("config por defecto intacta", () => {
  it("mantiene la tarifa T3 oficial", () => {
    expect(DEFAULT_AMB_CONFIG.t3DayPerKm).toBe(1.1148);
    expect(DEFAULT_AMB_CONFIG.t3NightPerKm).toBe(1.471);
  });
});

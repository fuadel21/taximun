/**
 * Margen por paradas intermedias a nivel de cotización completa
 * (MEJORAS-PROPUESTAS.md §2). Antes: 0 → 11,05 € y 2 paradas inventadas →
 * 17,52 € (+59 %) porque cada parada sumaba 2,2 km fijos sin verificar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./supabase-client", () => {
  const builder: any = {
    select: () => builder,
    eq: () => builder,
    or: () => builder,
    maybeSingle: async () => ({ data: null, error: null }),
    gte: () => builder,
    lte: () => builder,
    order: async () => ({ data: [], error: null }),
  };
  return { supabase: { from: () => builder }, getUserFromToken: async () => null };
});

import { calculateTaxiQuote } from "./taxi-pricing";

const BASE = {
  passengerId: "00000000-0000-0000-0000-000000000001",
  pickupAddress: "Carrer Tallers 1, Barcelona",
  dropoffAddress: "Sagrada Família, Barcelona",
  pickupLat: 41.3851,
  pickupLng: 2.1701,
  dropoffLat: 41.4036,
  dropoffLng: 2.1744,
  routeDistanceKm: 3,
  routeDurationMinutes: 12,
  category: "standard" as const,
  requirements: {},
  requestedAt: new Date("2026-12-14T11:00:00.000Z"), // lunes 12:00 → T3 diurno
};

const stops = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ address: `Parada ${i + 1} declarada por el cliente` }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T10:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

describe("§2 paradas sin coordenadas sobre una ruta declarada", () => {
  it("dos paradas inventadas no pasan de un +40 % de distancia (antes 3 → 7,4 km)", async () => {
    const sin = await calculateTaxiQuote({ ...BASE, intermediateStops: [] });
    const con = await calculateTaxiQuote({ ...BASE, intermediateStops: stops(2) });

    expect(sin.distanceKm).toBe(3);
    expect(con.distanceKm).toBeLessThanOrEqual(3 * 1.4 + 0.01);
    // El incremento de precio es acotado y proporcional, no un +59 %.
    expect(con.subtotal).toBeLessThan(sin.subtotal * 1.5);
  });

  it("una sola parada tampoco se escapa del margen", async () => {
    const con = await calculateTaxiQuote({ ...BASE, intermediateStops: stops(1) });
    expect(con.distanceKm).toBeLessThanOrEqual(3 * 1.4 + 0.01);
  });
});

describe("§2 paradas con coordenadas reales", () => {
  it("el servidor recalcula la distancia encadenada por Haversine", async () => {
    const baseline = await calculateTaxiQuote({ ...BASE, intermediateStops: [] });
    const con = await calculateTaxiQuote({
      ...BASE,
      intermediateStops: [{ address: "Arc de Triomf", lat: 41.3911, lng: 2.1804 }],
    });
    // El desvío real por el Arc de Triomf existe, pero es pequeño y verificable.
    expect(con.distanceKm).toBeGreaterThanOrEqual(baseline.distanceKm);
    expect(con.distanceKm).toBeLessThan(baseline.distanceKm * 1.6);
    expect(con.breakdown.stops).toBe(1);
  });

  it("una parada con coordenadas absurdas lejanas se nota como tal (no se inventa km)", async () => {
    // Parada en Madrid: Haversine encadenado lo refleja, pero el test fija que
    // la distancia usada es la geográfica calculada, no un valor decorativo.
    const con = await calculateTaxiQuote({
      ...BASE,
      intermediateStops: [{ address: "Madrid", lat: 40.4168, lng: -3.7038 }],
    });
    expect(con.distanceKm).toBeGreaterThan(100);
  });
});

describe("control", () => {
  it("sin paradas el precio no cambia respecto a hoy", async () => {
    const q = await calculateTaxiQuote({ ...BASE, intermediateStops: [] });
    expect(q.distanceKm).toBe(3);
    expect(q.subtotal).toBeGreaterThan(8); // mínimo de servicio por app
    expect(q.subtotal).toBeLessThan(15);
  });
});

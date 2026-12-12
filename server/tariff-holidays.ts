import { supabase } from "./supabase-client";
import { BARCELONA_HOLIDAYS_2027_SET } from "./tariff-holidays-barcelona-2027";

/** Fallback si la BD no responde: festivos oficiales Barcelona 2026. */
const FALLBACK_2026 = new Set([
  "2026-01-01", "2026-01-06", "2026-04-03", "2026-04-06",
  "2026-05-01", "2026-05-25", "2026-06-24", "2026-08-15",
  "2026-09-11", "2026-09-24", "2026-10-12", "2026-12-08",
  "2026-12-25", "2026-12-26",
]);

type Cache = { year: number; municipality: string; days: Set<string>; at: number };
let cache: Cache | null = null;
const CACHE_MS = 10 * 60 * 1000; // 10 min

function ymdMadrid(date: Date, timeZone = "Europe/Madrid"): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

async function loadHolidays(year: number, municipality: string): Promise<Set<string>> {
  if (cache && cache.year === year && cache.municipality === municipality && Date.now() - cache.at < CACHE_MS) {
    return cache.days;
  }
  try {
    const { data, error } = await supabase
      .from("taxi_tariff_holidays")
      .select("holiday_date")
      .eq("municipality", municipality)
      .eq("is_active", true)
      .gte("holiday_date", `${year}-01-01`)
      .lte("holiday_date", `${year}-12-31`);
    if (error) throw new Error(error.message);
    const days = new Set<string>((data || []).map((r: any) => String(r.holiday_date)));
    if (days.size === 0) throw new Error("sin festivos");
    cache = { year, municipality, days, at: Date.now() };
    return days;
  } catch {
    // Fallback si la BD no responde (solo Barcelona):
    //  · 2026 → lista embebida.
    //  · 2027 → lista oficial (Ordre EMT/52/2026 + locales de Barcelona).
    // Cualquier otro año devuelve vacío: toda la semana se cobraría como
    // laborable, por eso existe el script scripts/seed-holidays-2027.mjs.
    if (municipality === "barcelona") {
      if (year === 2026) return FALLBACK_2026;
      if (year === 2027) return BARCELONA_HOLIDAYS_2027_SET;
    }
    return new Set();
  }
}

/**
 * ¿La fecha es festivo en el municipio indicado?
 * Los festivos aplican tarifa T2 durante todo el día (normativa AMB).
 */
export async function isTariffHoliday(date: Date, municipality = "barcelona"): Promise<boolean> {
  const year = Number(ymdMadrid(date).slice(0, 4));
  const days = await loadHolidays(year, municipality);
  return days.has(ymdMadrid(date));
}

/** Invalida la caché (llamar al editar festivos desde el panel admin). */
export function invalidateHolidayCache() {
  cache = null;
}

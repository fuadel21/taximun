/**
 * Rate limiting en memoria (MEJORAS-PROPUESTAS.md §4).
 *
 * No había ninguno: `auth.devLogin`, `auth.me` y sobre todo
 * `taxiPassengerBooking.quote` (geocodifica y consulta la BD en cada llamada)
 * se podían machacar sin límite.
 *
 * LÍMITE CONOCIDO Y ACEPTADO: el contador vive en la memoria de cada instancia
 * serverless. Vercel puede escalar a varias instancias y "enfriarlas", así que
 * el límite real es «por instancia». Frena fuerza bruta y bucles de un mismo
 * cliente (el caso esperado), pero no un ataque distribuido. Para multi-instancia
 * real: Upstash Redis / Vercel Firewall (ver el informe). Esta versión es
 * deliberadamente sin dependencias nuevas para poder desplegarse hoy.
 */

export type Bucket = { count: number; resetAt: number };

/** key → ventana actual */
const buckets = new Map<string, Bucket>();
const MAX_KEYS = 50_000; // techo de memoria: si se supera, se purga lo caducado

export type RateLimitOptions = {
  /** Máximo de peticiones por ventana. */
  max: number;
  /** Duración de la ventana en ms. */
  windowMs: number;
};

export const RATE_LIMITS = {
  /** Cotizaciones: geocodifican y consultan BD en cada llamada (30/min). */
  quote: { max: 30, windowMs: 60_000 },
  /** Login / devLogin: fuerza bruta (10/min). */
  auth: { max: 10, windowMs: 60_000 },
  /** Resto de la API (120/min). */
  global: { max: 120, windowMs: 60_000 },
} as const satisfies Record<string, RateLimitOptions>;

function purgeExpired(now: number) {
  buckets.forEach((bucket, key) => {
    if (bucket.resetAt <= now) buckets.delete(key);
  });
}

/**
 * Registra una petición y dice si se permite.
 * `@internal` exportado para los tests.
 */
export function hit(key: string, options: RateLimitOptions, now = Date.now()): { allowed: boolean; remaining: number; retryAfterMs: number } {
  if (buckets.size > MAX_KEYS) purgeExpired(now);
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + options.windowMs });
    return { allowed: true, remaining: options.max - 1, retryAfterMs: 0 };
  }
  if (current.count >= options.max) {
    return { allowed: false, remaining: 0, retryAfterMs: current.resetAt - now };
  }
  current.count += 1;
  return { allowed: true, remaining: options.max - current.count, retryAfterMs: 0 };
}

/** Clasifica la ruta tRPC en un límite. */
export function limitForPath(path: string): { name: keyof typeof RATE_LIMITS; options: RateLimitOptions } {
  if (path.endsWith("taxiPassengerBooking.quote")) return { name: "quote", options: RATE_LIMITS.quote };
  if (path.includes("auth.") || path.startsWith("auth")) return { name: "auth", options: RATE_LIMITS.auth };
  return { name: "global", options: RATE_LIMITS.global };
}

/** IP del cliente en Vercel (x-forwarded-for) o fallback. */
export function clientKey(headers: Record<string, string | string[] | undefined>, path: string): string {
  const forwarded = headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip = (raw ?? "").split(",")[0].trim() || "sin-ip";
  return `${ip}:${limitForPath(path).name}`;
}

/** Solo para tests: vacía el estado. */
export function resetRateLimits() {
  buckets.clear();
}

/**
 * Validación de la configuración al arrancar (MEJORAS-PROPUESTAS.md §6).
 *
 * Hoy, si falta `SUPABASE_URL` en producción, la app **arranca igualmente en
 * modo demo con datos en memoria**: todo parece funcionar (login, viajes,
 * precios) pero no escribe en la base de datos real. Este módulo convierte ese
 * fallo silencioso en un error de arranque explícito.
 *
 * Se ejecuta desde server/_core/env.ts (importado por todo el backend) y desde
 * la función serverless, así que tanto `pnpm start` como `/api/trpc` en Vercel
 * fallan en el primer request si falta configuración crítica.
 */

export type EnvIssue = { level: "error" | "warn"; variable: string; message: string };

/**
 * Variables sin las que el backend NO puede funcionar en producción.
 * Ojo: Vercel solo expone al runtime las variables del proyecto, así que las
 * `VITE_*` no se exigen aquí (se validan como recomendadas en el build).
 */
const REQUIRED_IN_PRODUCTION = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "JWT_SECRET",
] as const;

/** Variables recomendadas: si faltan, no se aborta pero se avisa. */
const RECOMMENDED_IN_PRODUCTION = [
  ["ADMIN_EMAILS", "sin ADMIN_EMAILS solo hay admins por app_metadata.role"],
  // El cliente Vite se compila aparte: si falta la URL pública, el navegador
  // arranca en modo demo aunque el backend esté bien configurado.
  ["VITE_SUPABASE_URL", "el cliente arrancaría en modo demo (datos en memoria en el navegador)"],
  ["VITE_SUPABASE_ANON_KEY", "el cliente no podría autenticar contra Supabase"],
] as const;

export function collectEnvIssues(env: NodeJS.ProcessEnv = process.env): EnvIssue[] {
  const issues: EnvIssue[] = [];
  if (env.NODE_ENV !== "production") return issues;

  for (const name of REQUIRED_IN_PRODUCTION) {
    if (!(env[name] ?? "").trim()) {
      issues.push({ level: "error", variable: name, message: `falta ${name}` });
    }
  }
  for (const [name, why] of RECOMMENDED_IN_PRODUCTION) {
    if (!(env[name] ?? "").trim()) {
      issues.push({ level: "warn", variable: name, message: `falta ${name}: ${why}` });
    }
  }
  // Guarda específica del fallo silencioso: sin SUPABASE_URL se activa el modo
  // demo en memoria (server/local-mode). En producción eso nunca es válido.
  if (!(env.SUPABASE_URL ?? "").trim()) {
    issues.push({
      level: "error",
      variable: "SUPABASE_URL",
      message:
        "sin SUPABASE_URL el backend arrancaría en MODO DEMO con datos en memoria " +
        "y la app parecería funcionar sin escribir en la base de datos",
    });
  }
  return issues;
}

/**
 * Aborta el arranque si hay errores. En tests (`VITEST=true`, `NODE_ENV=test`)
 * nunca aborta: los tests montan el entorno que necesitan.
 */
export function assertProductionEnv(env: NodeJS.ProcessEnv = process.env): void {
  if (env.VITEST || env.NODE_ENV === "test") return;
  const issues = collectEnvIssues(env);
  const errors = issues.filter((issue) => issue.level === "error");
  for (const issue of issues) {
    const log = issue.level === "error" ? console.error : console.warn;
    log(`[env] ${issue.level === "error" ? "ERROR" : "aviso"}: ${issue.message}`);
  }
  if (errors.length > 0) {
    throw new Error(
      `Configuración inválida en producción (${errors.length} error${errors.length === 1 ? "" : "es"}): ` +
        errors.map((issue) => issue.variable).join(", ") +
        ". Revisa las Environment Variables del proyecto antes de desplegar.",
    );
  }
}

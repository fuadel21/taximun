import { describe, expect, it } from "vitest";
import { assertProductionEnv, collectEnvIssues } from "./validate-env";

const prod = (extra: Record<string, string | undefined> = {}) => ({
  VITE_SUPABASE_URL: "https://ejemplo.supabase.co",
  VITE_SUPABASE_ANON_KEY: "anon",
  NODE_ENV: "production",
  SUPABASE_URL: "https://ejemplo.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  JWT_SECRET: "secreto",
  ADMIN_EMAILS: "admin@example.com",
  ...extra,
});

describe("§6 validación de entorno", () => {
  it("en desarrollo no valida nada", () => {
    expect(collectEnvIssues({ NODE_ENV: "development" })).toEqual([]);
  });

  it("con todo definido en producción no hay errores", () => {
    const issues = collectEnvIssues(prod() as any);
    expect(issues.filter((issue) => issue.level === "error")).toEqual([]);
  });

  it("sin SUPABASE_URL señala el riesgo de modo demo en memoria", () => {
    const issues = collectEnvIssues(prod({ SUPABASE_URL: "" }) as any);
    const messages = issues.map((issue) => issue.message).join(" ");
    expect(messages).toContain("MODO DEMO");
  });

  it("una sola variable crítica ausente aborta el arranque", () => {
    expect(() => assertProductionEnv(prod({ SUPABASE_SERVICE_ROLE_KEY: " " }) as any)).toThrow(
      /SUPABASE_SERVICE_ROLE_KEY/,
    );
  });

  it("con todo presente no aborta", () => {
    expect(() => assertProductionEnv(prod() as any)).not.toThrow();
  });

  it("en tests nunca aborta aunque falte todo", () => {
    expect(() => assertProductionEnv({ NODE_ENV: "production", VITEST: "true" } as any)).not.toThrow();
  });

  it("ADMIN_EMAILS ausente solo genera aviso, no error", () => {
    const issues = collectEnvIssues(prod({ ADMIN_EMAILS: "" }) as any);
    expect(issues.some((issue) => issue.variable === "ADMIN_EMAILS" && issue.level === "warn")).toBe(true);
  });
});

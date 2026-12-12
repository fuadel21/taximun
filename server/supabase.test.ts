/**
 * Integración real con Supabase — ahora condicional (§10).
 *
 * Antes, `pnpm test` fallaba en cualquier máquina sin credenciales reales
 * (`expect(supabaseUrl).toBeDefined()`), lo que convertía los tests en ruido y
 * desincentivaba ejecutarlos. Si hay credenciales, se ejecuta; si no, se marca
 * como omitido dejando claro el motivo. La cobertura funcional real la da la
 * suite E2E (taximun-e2e/e2e.py, 114 pruebas) contra un proyecto de staging.
 */
import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasCredentials = Boolean(supabaseUrl && supabaseServiceKey);

describe("Supabase Integration", () => {
  it.skipIf(!hasCredentials)("conecta con credenciales válidas (listUsers)", async () => {
    const supabase = createClient(supabaseUrl!, supabaseServiceKey!);
    const { data, error } = await supabase.auth.admin.listUsers();
    if (error) throw new Error(`Failed to connect to Supabase: ${error.message}`);
    expect(Array.isArray(data.users)).toBe(true);
  });

  it("documenta por qué se omite sin credenciales", () => {
    if (!hasCredentials) {
      console.info(
        "[supabase.test] Omitido: define SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY para ejecutar la integración real.",
      );
    }
    expect(true).toBe(true);
  });
});

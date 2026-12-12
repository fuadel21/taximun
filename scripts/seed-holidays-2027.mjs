#!/usr/bin/env node
/**
 * Siembra los festivos de 2027 en `taxi_tariff_holidays` (Supabase).
 *
 * Uso:
 *   SUPABASE_URL=https://xxx.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=eyJ... \
 *   node scripts/seed-holidays-2027.mjs [--dry-run]
 *
 * · Idempotente: compara con lo que ya hay y solo inserta/actualiza lo que
 *   falta o difiere (no depende de constraints únicas en la tabla).
 * · La app lee los festivos sola (caché 10 min), sin redeploy.
 * · `--dry-run` imprime las filas y no escribe.
 *
 * Fuente: Ordre EMT/52/2026 (DOGC 9637) + locales de Barcelona (Decret
 * ANY2026-15675). La lista vive en server/tariff-holidays-barcelona-2027.ts
 * para que el fallback del código y la BD no se desincronicen.
 */
import { readFileSync } from "node:fs";

const dryRun = process.argv.includes("--dry-run");
const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const headers = { apikey: KEY, authorization: `Bearer ${KEY}`, "content-type": "application/json" };

// La lista se extrae del módulo TS para no duplicarla (simple parseo del array).
function loadRows() {
  const source = readFileSync(new URL("../server/tariff-holidays-barcelona-2027.ts", import.meta.url), "utf8");
  const barcelona = [...source.matchAll(/\{ date: "(2027-\d\d-\d\d)", name: "([^"]+)", scope: "(national|regional|local)" \}/g)]
    .map(([, date, name, scope]) => ({ holiday_date: date, municipality: "barcelona", name, scope, is_active: true }));
  const metro = [...source.matchAll(/\{ municipality: "([a-z]+)", date: "(2027-\d\d-\d\d)", name: "([^"]+)", scope: "local" \}/g)]
    .map(([, municipality, date, name]) => ({ holiday_date: date, municipality, name, scope: "local", is_active: true }));
  return [...barcelona, ...metro];
}

async function main() {
  const rows = loadRows();
  const barcelonaCount = rows.filter((row) => row.municipality === "barcelona").length;
  console.log(`Festivos a sembrar: ${rows.length} (${barcelonaCount} de Barcelona)`);
  if (barcelonaCount !== 14) {
    throw new Error("La lista de Barcelona debería tener 14 festivos; revisa el módulo TS antes de sembrar.");
  }
  if (dryRun) {
    console.table(rows.map((row) => ({ fecha: row.holiday_date, municipio: row.municipality, nombre: row.name })));
    console.log("--dry-run: no se ha escrito nada.");
    return;
  }
  if (!SUPABASE_URL || !KEY) {
    throw new Error("Faltan SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY en el entorno.");
  }

  const existingResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/taxi_tariff_holidays?select=id,holiday_date,municipality,name,scope&holiday_date=gte.2027-01-01&holiday_date=lte.2027-12-31`,
    { headers },
  );
  if (!existingResponse.ok) throw new Error(`GET ${existingResponse.status}: ${(await existingResponse.text()).slice(0, 300)}`);
  const existing = await existingResponse.json();
  const byKey = new Map(existing.map((row) => [`${row.holiday_date}|${row.municipality}`, row]));

  const toInsert = [];
  const toUpdate = [];
  for (const row of rows) {
    const current = byKey.get(`${row.holiday_date}|${row.municipality}`);
    if (!current) toInsert.push(row);
    else if (current.name !== row.name || current.scope !== row.scope) toUpdate.push({ id: current.id, row });
  }

  if (toInsert.length > 0) {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/taxi_tariff_holidays`, {
      method: "POST",
      headers: { ...headers, prefer: "return=representation" },
      body: JSON.stringify(toInsert),
    });
    if (!response.ok) throw new Error(`POST ${response.status}: ${(await response.text()).slice(0, 400)}`);
    console.log(`✅ ${toInsert.length} filas insertadas.`);
  }
  for (const { id, row } of toUpdate) {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/taxi_tariff_holidays?id=eq.${id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ name: row.name, scope: row.scope, is_active: true }),
    });
    if (!response.ok) throw new Error(`PATCH ${id} ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }
  if (toUpdate.length > 0) console.log(`✅ ${toUpdate.length} filas actualizadas.`);
  if (toInsert.length === 0 && toUpdate.length === 0) console.log("Nada que hacer: la BD ya estaba al día.");

  const check = await fetch(
    `${SUPABASE_URL}/rest/v1/taxi_tariff_holidays?select=holiday_date&municipality=eq.barcelona&holiday_date=gte.2027-01-01&holiday_date=lte.2027-12-31`,
    { headers },
  );
  const verified = await check.json();
  console.log(`Verificación: ${verified.length} festivos de Barcelona 2027 en la BD ${verified.length === 14 ? "✅" : "❌"}`);
  if (verified.length !== 14) process.exitCode = 1;
}

main().catch((error) => {
  console.error("❌", error.message);
  process.exit(1);
});

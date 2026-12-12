/**
 * Festivos 2027: el fallback del helper ya no deja 2027 en blanco y la lista
 * coincide con la orden oficial (Ordre EMT/52/2026 + locales de Barcelona).
 */
import { describe, expect, it } from "vitest";
import { BARCELONA_HOLIDAYS_2027, BARCELONA_HOLIDAYS_2027_SET, holidayRows2027 } from "./tariff-holidays-barcelona-2027";

describe("festivos oficiales de Barcelona 2027", () => {
  it("son 14 (12 de Cataluña + 2 locales)", () => {
    expect(BARCELONA_HOLIDAYS_2027).toHaveLength(14);
    expect(BARCELONA_HOLIDAYS_2027_SET.size).toBe(14);
  });

  it("incluye los locales de 2027 y no incluye Sant Esteve", () => {
    expect(BARCELONA_HOLIDAYS_2027_SET.has("2027-05-17")).toBe(true);
    expect(BARCELONA_HOLIDAYS_2027_SET.has("2027-09-24")).toBe(true);
    expect(BARCELONA_HOLIDAYS_2027_SET.has("2027-12-26")).toBe(false); // domingo, no festivo
  });

  it("Semana Santa 2027: Divendres Sant 26-mar sí, Dilluns de Pasqua 29-mar sí", () => {
    expect(BARCELONA_HOLIDAYS_2027_SET.has("2027-03-26")).toBe(true);
    expect(BARCELONA_HOLIDAYS_2027_SET.has("2027-03-29")).toBe(true);
    expect(BARCELONA_HOLIDAYS_2027_SET.has("2027-03-25")).toBe(false);
  });

  it("las fechas son válidas y están en 2027", () => {
    for (const { date } of BARCELONA_HOLIDAYS_2027) {
      expect(date.startsWith("2027-")).toBe(true);
      expect(Number.isNaN(Date.parse(date))).toBe(false);
    }
  });

  it("las filas para la BD cubren las 4 localidades del área metropolitana", () => {
    const rows = holidayRows2027();
    const municipalities = new Set(rows.map((row) => row.municipality));
    expect(municipalities).toEqual(new Set(["barcelona", "badalona", "hospitalet", "sabadell"]));
    expect(rows.every((row) => row.is_active)).toBe(true);
  });
});

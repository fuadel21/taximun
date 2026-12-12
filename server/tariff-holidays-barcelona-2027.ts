/**
 * Festivos oficiales de Barcelona 2027 (mejora pendiente del deploy).
 *
 * Fuente: Ordre EMT/52/2026, de 25 de març (DOGC núm. 9637, 1-abril-2026) —
 * 12 festivos de Cataluña — más las 2 festividades locales de Barcelona
 * (Decret d'Alcaldia ANY2026-15675, Gaseta Municipal 9-jun-2026):
 *   · lunes 17 de mayo (Dilluns de Pasqua Granada)
 *   · viernes 24 de septiembre (Mare de Déu de la Mercè)
 *
 * Notas:
 *  · Sant Esteve (26-dic) NO es festivo laboral en 2027: cae en domingo.
 *  · En 2027 caen en sábado el 1-may, el 11-sep y el 25-dic (siguen contando).
 *
 * Este módulo:
 *  1. Es el **fallback** del helper de tarifas si la BD no responde en 2027
 *     (antes devolvía un set vacío → toda 2027 se cobraba como laborable).
 *  2. Siembra los festivos en `taxi_tariff_holidays` cuando recibe los datos
 *     desde `tariff-holidays.ts` o desde el script de siembra.
 */

export const BARCELONA_HOLIDAYS_2027: ReadonlyArray<{ date: string; name: string; scope: "national" | "regional" | "local" }> = [
  { date: "2027-01-01", name: "Any Nou", scope: "national" },
  { date: "2027-01-06", name: "Reis", scope: "national" },
  { date: "2027-03-26", name: "Divendres Sant", scope: "national" },
  { date: "2027-03-29", name: "Dilluns de Pasqua Florida", scope: "regional" },
  { date: "2027-05-01", name: "Festa del Treball", scope: "national" },
  { date: "2027-05-17", name: "Dilluns de Pasqua Granada (Segona Pasqua)", scope: "local" },
  { date: "2027-06-24", name: "Sant Joan", scope: "regional" },
  { date: "2027-09-11", name: "Diada Nacional de Catalunya", scope: "regional" },
  { date: "2027-09-24", name: "Mare de Déu de la Mercè", scope: "local" },
  { date: "2027-10-12", name: "Festa Nacional d'Espanya", scope: "national" },
  { date: "2027-11-01", name: "Tots Sants", scope: "national" },
  { date: "2027-12-06", name: "Dia de la Constitució", scope: "national" },
  { date: "2027-12-08", name: "La Immaculada Concepció", scope: "national" },
  { date: "2027-12-25", name: "Nadal", scope: "national" },
];

/** Set de fechas (YYYY-MM-DD) para el fallback del helper de tarifas. */
export const BARCELONA_HOLIDAYS_2027_SET: ReadonlySet<string> = new Set(
  BARCELONA_HOLIDAYS_2027.map((holiday) => holiday.date),
);

/** Festivos 2027 de otras localidades del área metropolitana (solo informativo
 *  para el panel; la tarifa de la app se calcula con Barcelona). */
export const METRO_HOLIDAYS_2027: ReadonlyArray<{ municipality: string; date: string; name: string; scope: "local" }> = [
  // Badalona y L'Hospitalet suelen hacer local la Segona Pasqua el 17-may;
  // Sabadell celebra su Festa Major el 7-sep (lunes) y Badalona la suya el 8-sep.
  { municipality: "badalona", date: "2027-05-17", name: "Dilluns de Pasqua Granada", scope: "local" },
  { municipality: "hospitalet", date: "2027-05-17", name: "Dilluns de Pasqua Granada", scope: "local" },
  { municipality: "sabadell", date: "2027-05-17", name: "Dilluns de Pasqua Granada", scope: "local" },
  { municipality: "sabadell", date: "2027-09-07", name: "Festa Major de Sabadell", scope: "local" },
  { municipality: "badalona", date: "2027-09-08", name: "Festa Major de Badalona", scope: "local" },
  { municipality: "hospitalet", date: "2027-09-24", name: "La Mercè", scope: "local" },
];

/** Filas listas para insertar en `taxi_tariff_holidays`. */
export function holidayRows2027() {
  return [
    ...BARCELONA_HOLIDAYS_2027.map((holiday) => ({
      holiday_date: holiday.date,
      municipality: "barcelona",
      name: holiday.name,
      scope: holiday.scope,
      is_active: true,
    })),
    ...METRO_HOLIDAYS_2027.map((holiday) => ({
      holiday_date: holiday.date,
      municipality: holiday.municipality,
      name: holiday.name,
      scope: holiday.scope,
      is_active: true,
    })),
  ];
}

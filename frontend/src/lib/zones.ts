/** Zonas de la clasificación (frontend/DESIGN.md §1: sus colores son una de
 * las excepciones al verde/rojo). Es el reparto habitual de cada liga: las
 * plazas europeas pueden cambiar en una temporada concreta (copas, plazas
 * extra de la UEFA), así que se leen como orientación, no como dato oficial. */

import { t } from "../i18n";

export type ZoneKey = "ucl" | "uel" | "uecl" | "rel" | "up" | "po";

/** Un tramo: del puesto `from` al `to` (ambos incluidos). `fromBottom`: los
 * últimos N (el descenso depende de cuántos equipos tenga la liga). */
type Span = { key: ZoneKey; from: number; to: number } | { key: ZoneKey; fromBottom: number };

const TOP_FIVE: Span[] = [
  { key: "ucl", from: 1, to: 4 },
  { key: "uel", from: 5, to: 5 },
  { key: "uecl", from: 6, to: 6 },
];

const LEAGUE_ZONES: Record<string, Span[]> = {
  "ESP-La Liga": [...TOP_FIVE, { key: "rel", fromBottom: 3 }],
  "ENG-Premier League": [...TOP_FIVE, { key: "rel", fromBottom: 3 }],
  "ITA-Serie A": [...TOP_FIVE, { key: "rel", fromBottom: 3 }],
  "GER-Bundesliga": [...TOP_FIVE, { key: "rel", fromBottom: 2 }],
  "FRA-Ligue 1": [...TOP_FIVE, { key: "rel", fromBottom: 2 }],
  "ESP-La Liga 2": [
    { key: "up", from: 1, to: 2 },
    { key: "po", from: 3, to: 6 },
    { key: "rel", fromBottom: 4 },
  ],
};

/** Las zonas de una liga con sus puestos, en orden (vacío si no tiene). */
export function leagueZones(league: string, teams: number): { key: ZoneKey; from: number; to: number }[] {
  return (LEAGUE_ZONES[league] ?? []).map((s) =>
    "fromBottom" in s ? { key: s.key, from: teams - s.fromBottom + 1, to: teams } : { key: s.key, from: s.from, to: s.to },
  );
}

/** La zona de un puesto (1 = primero), o null. */
export function zoneOf(league: string, position: number, teams: number): ZoneKey | null {
  return leagueZones(league, teams).find((z) => position >= z.from && position <= z.to)?.key ?? null;
}

export function zoneLabel(key: ZoneKey): string {
  return t(`common:zone.${key}`);
}

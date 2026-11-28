import { getMatchPicks } from "../api/client";
import type { Match, MatchPick, MatchPickKind, MatchPickSeason, MatchPicksResponse } from "../api/types";
import { t } from "../i18n";
import { formatLine, formatSignedPoints as pts, withPercent } from "./format";
import { wilsonLower, wilsonUpper, type PicksSummary } from "./patterns";

const percent = (x: number) => withPercent(String(Math.round(x * 100)));
import { useApi } from "./useApi";

/** Texto fijo del protocolo (docs/PICK_DEL_PARTIDO_PROTOCOLO.md). */
export function matchPickNote(): string {
  return t("picks:matchPick.note");
}

/** Clave de cada familia del backend (app/picks/match_pick.py) en picks:matchPick. */
const FAMILY_KEYS: Record<string, string> = {
  "goles-equipo": "teamGoals",
  "goles-rival": "concededGoals",
  goles: "matchGoals",
  "ambos-marcan": "btts",
  resultado: "result",
  corners: "matchCorners",
  "corners-equipo": "teamCorners",
  tarjetas: "matchCards",
  "tarjetas-equipo": "teamCards",
  faltas: "matchFouls",
  "faltas-equipo": "teamFouls",
  tiros: "matchShots",
  "tiros-equipo": "teamShots",
  "tiros-puerta": "matchShotsOnTarget",
  "tiros-puerta-equipo": "teamShotsOnTarget",
};

/** Opciones sueltas del tipo de pick (lo que no es "over"/"under"). */
const KIND_DETAIL: Record<string, string> = {
  over: "over",
  under: "under",
  si: "yes",
  no: "no",
  gana: "win",
  empata: "draw",
  pierde: "lose",
  "no-pierde": "winOrDraw",
};

/** El texto del pick a partir de sus codigos (family, side, option), como lo
 * escribia el backend: "Getafe saca más de 4.5 córners", "Más de 2.5 goles en
 * el partido", "Elche no marca". */
export function matchPickText(pick: Pick<MatchPick, "family" | "side" | "option">, home: string, away: string): string {
  const team = pick.side === "home" ? home : away;
  const key = FAMILY_KEYS[pick.family];
  const line = pick.option.match(/^(over|under)-(\d+(?:\.\d+)?)$/);
  if (!key) return pick.option;
  if (pick.family === "resultado" || pick.family === "ambos-marcan") {
    return t(`picks:matchPick.text.${key}.${KIND_DETAIL[pick.option] ?? pick.option}`, { team });
  }
  if (!line) return pick.option;
  const [, dir, value] = line;
  if ((pick.family === "goles-equipo" || pick.family === "goles-rival") && Number(value) === 0.5) {
    return t(`picks:matchPick.text.${key}.${dir === "over" ? "yes" : "no"}`, { team });
  }
  return t(`picks:matchPick.text.${key}.${dir}`, { team, line: formatLine(Number(value)) });
}

/** "Córners del equipo · más de": el tipo de pick ("familia|sentido"). */
export function matchPickKindLabel(kind: string): string {
  const [family, rest] = kind.split("|");
  const familyLabel = FAMILY_KEYS[family] ? t(`picks:matchPick.kind.${FAMILY_KEYS[family]}`) : family;
  const detail = KIND_DETAIL[rest] ? t(`picks:matchPick.kindDetail.${KIND_DETAIL[rest]}`) : rest;
  return t("picks:matchPick.kindLabel", { family: familyLabel, detail });
}

/** Cómo acertó ese tipo de pick en las temporadas de prueba. */
export function kindSentence(key: string, kind: MatchPickKind | undefined): string | null {
  if (!kind) return null;
  return t("picks:matchPick.kindSentence", {
    kind: matchPickKindLabel(key),
    hitRate: percent(kind.hit_rate),
    base: percent(kind.base),
    edge: pts(kind.edge),
    low: pts(kind.low),
    high: pts(kind.high),
    count: kind.n,
  });
}

/** Los picks del partido de una lista de partidos, en una sola peticion. `undefined` mientras se piden (la tarjeta
 * guarda su hueco); `null` si no hay o falla. */
export function useMatchPicks(matches: Match[] | null): MatchPicksResponse | null | undefined {
  const ids = (matches ?? []).map((m) => m.id);
  const { data, loading } = useApi(() => (ids.length ? getMatchPicks(ids) : Promise.resolve(null)), [ids.join(",")]);
  return matches === null || loading ? undefined : data;
}

/** Una temporada (o varias juntas) del pick del partido con las cifras del
 * resumen de los picks: aciertos, intervalo y lo habitual en la liga. */
export function matchPickTotals(seasons: MatchPickSeason[]): PicksSummary {
  const total = seasons.reduce((n, s) => n + s.decided, 0);
  const hits = seasons.reduce((n, s) => n + s.hits, 0);
  const base = seasons.reduce((sum, s) => sum + (s.base ?? 0) * s.decided, 0);
  const withPick = seasons.reduce((n, s) => n + s.with_pick, 0);
  return {
    total,
    hits,
    undecided: withPick - total,
    rate: total ? hits / total : null,
    low: total ? wilsonLower(hits, total) : null,
    high: total ? wilsonUpper(hits, total) : null,
    expected: total ? base / total : null,
  };
}

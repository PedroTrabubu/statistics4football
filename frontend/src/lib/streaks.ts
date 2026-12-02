/** Rachas activas: partidos seguidos, desde el mas reciente hacia atras, en los
 * que un equipo (o un arbitro) cumple una opcion de las paginas de Mercados.
 * Los tipos de racha salen del registro de markets.ts (un mercado nuevo entra
 * solo) y se cuentan con su `streak`. Funciones puras. */

import type { MatchResult, UpcomingMatch } from "../api/types";
import { currentLocale, t } from "../i18n";
import { formatLocaleNumber, parseApiDate } from "./format";
import { CHAMPIONS_LEAGUE_CODE } from "./leagues";
import {
  MARKETS,
  hitRate,
  streak,
  viewFrom,
  type HitRate,
  type MarketDef,
  type MarketOption,
  type TeamMatchView,
} from "./markets";
import { teamViews } from "./patterns";

// --- Umbrales -------------------------------------------------------------

/** Solo rachas que por puro azar (frecuencia de la liga ^ longitud) saldrian
 * como mucho el 5 % de las veces. */
export const MAX_CHANCE = 0.05;
/** Longitud minima; si con ella la tabla queda corta, se baja a la de reserva. */
export const MIN_LENGTH = 5;
export const FALLBACK_MIN_LENGTH = 4;
/** "Corta": menos filas que esto. */
export const SHORT_TABLE = 10;
/** Rachas por equipo (o arbitro) y dia, las mas raras. */
export const MAX_PER_ENTITY = 3;
/** Partidos sin dato (ej. sin córners) dentro de la racha: no la cortan, como
 * en Mercados, pero con mas de estos ya no se puede decir "sus últimos N". */
export const MAX_SKIPPED = 2;
/** Frecuencia de la liga con menos partidos que esto: poco fiable, sin racha. */
export const MIN_BASE_SAMPLE = 40;
/** Hoy y los 6 dias siguientes. */
export const DAYS_AHEAD = 7;

// --- Tipos de racha (del registro de Mercados) ---------------------------------

export type StreakContext = "all" | "home" | "away";
type Venue = "home" | "away" | "all";

export interface StreakType {
  index: number;
  market: MarketDef;
  option: MarketOption;
  category: string;
}

/** Condiciones que piden las rachas y no estan como boton en Mercados. */
const EXTRA_OPTIONS: Record<string, MarketOption[]> = {
  resultado: [
    {
      key: "sin-ganar",
      get label() {
        return t("markets:market.result.option.noWin");
      },
      hit: (v) => v.goalsFor <= v.goalsAgainst,
    },
  ],
};

/** Chip de cada mercado: el de su familia (Goles, Córners...) o el suyo. La
 * categoria es una clave (la familia o el slug); su texto, categoryLabel. */
const CATEGORY_ALIAS: Record<string, string> = { "ambos-marcan-resultado": "ambos-marcan" };

export function categoryOf(market: MarketDef): string {
  return CATEGORY_ALIAS[market.slug] ?? market.family?.key ?? market.slug;
}

/** Mercados sin rachas (aún sin frases propias): expulsiones y penaltis,
 * pensados para la página de Árbitros. */
const WITHOUT_STREAKS = new Set(["expulsiones", "penaltis"]);

export const STREAK_TYPES: StreakType[] = MARKETS.filter((market) => !WITHOUT_STREAKS.has(market.slug)).flatMap((market) =>
  [...market.options, ...(EXTRA_OPTIONS[market.slug] ?? [])].map((option) => ({
    market,
    option,
    category: categoryOf(market),
  })),
).map((type, index) => ({ ...type, index }));

/** Por arbitro, los mercados de partido: los mismos que la pagina de Árbitros. */
const REFEREE_TYPES = STREAK_TYPES.filter((t) => t.market.matchLevel);

export const REFEREE_CHIP = "arbitros";
export const BAD_RUN_CHIP = "mala-racha";
/** Primera fila del estudio "¿Se prolongan?": todas las categorias juntas. */
export const ALL_CATEGORIES = "todas";
const BAD_RUN_OPTIONS = new Set(["resultado|pierde", "resultado|sin-ganar"]);
const FIRST_CATEGORIES = ["resultado", "goles", "ambos-marcan", "goles-por-parte", "descanso-final", "porteria-a-cero"];

/** Chips de mercado, en el orden de la seccion y luego el del registro. */
export const CATEGORIES: string[] = [
  ...new Set([
    ...FIRST_CATEGORIES.filter((c) => STREAK_TYPES.some((type) => type.category === c)),
    ...STREAK_TYPES.map((type) => type.category),
  ]),
];

/** Texto de una categoria (o de los chips "Árbitros", "Mala racha" y de la
 * fila "Todas"): el de su familia o su mercado. */
export function categoryLabel(category: string): string {
  if (category === REFEREE_CHIP) return t("streaks:chip.referees");
  if (category === BAD_RUN_CHIP) return t("streaks:chip.badRun");
  if (category === ALL_CATEGORIES) return t("streaks:chip.all");
  const market = MARKETS.find((m) => categoryOf(m) === category);
  return market ? (market.family?.label ?? market.label) : category;
}

// --- Textos ---------------------------------------------------------------------
// Cada frase dice de quien es la cifra (del equipo, de su rival o de los dos
// sumados) y, en las de linea, que se cumplio en cada partido, no en la suma.

// Las frases son plantillas de streaks:text con sus partes ya traducidas:
// {{last}} ("los últimos 6 partidos de liga de X"), {{own}} ("sus últimos 6
// partidos de liga") y {{amount}} ("más de 8,5 córners").

function lineOf(option: MarketOption): { dir: "over" | "under"; line: number } | null {
  const m = option.key.match(/^(over|under)-(\d+(?:\.\d+)?)$/);
  return m ? { dir: m[1] as "over" | "under", line: Number(m[2]) } : null;
}

/** Clave de la estadistica de cada familia en streaks:amount y streaks:text. */
const STAT_KEYS: Record<string, string> = {
  goles: "goals",
  corners: "corners",
  tarjetas: "cards",
  "puntos-tarjeta": "bookingPoints",
  tiros: "shots",
  "tiros-puerta": "shotsOnTarget",
  faltas: "fouls",
};

/** "más de 8,5 córners" (null si la opcion no es de linea o de otra familia). */
function lineText(market: MarketDef, option: MarketOption): string | null {
  const info = lineOf(option);
  const stat = STAT_KEYS[market.family?.key ?? ""];
  return info && stat ? t(`streaks:amount.${stat}.${info.dir}`, { line: formatLocaleNumber(info.line) }) : null;
}

type Variant = "match" | "team" | "rival" | "each" | "handicap" | null;

function variantOf(market: MarketDef): Variant {
  const key = market.family?.key;
  if (!key) return null;
  if (market.slug === key) return "match";
  const suffix = market.slug.slice(key.length + 1);
  return ({ equipo: "team", rival: "rival", "cada-equipo": "each", handicap: "handicap" } as const)[suffix] ?? null;
}

/** Claves de streaks:text.goalsByHalf, resultado y descanso/final. */
const HALF_TEXT: Record<string, string> = {
  "gol-1p": "goalFirstHalf",
  "over-1.5-1p": "over15FirstHalf",
  "gol-2p": "goalSecondHalf",
  "over-1.5-2p": "over15SecondHalf",
  "mas-2p": "moreInSecondHalf",
};
const RESULT_TEXT: Record<string, string> = {
  gana: "win",
  empata: "draw",
  pierde: "lose",
  "no-pierde": "winOrDraw",
  "sin-ganar": "noWin",
};
const OUTCOME_TEXT: Record<string, string> = { g: "win", e: "draw", p: "lose" };

/** Hándicap: "al menos 2 córners más que su rival", "como mucho 1 córner menos...". */
function handicapKey(line: number): { key: string; count: number } {
  if (line < 0) {
    const k = -line + 0.5;
    return k === 1 ? { key: "more", count: k } : { key: "atLeastMore", count: k };
  }
  const k = line - 0.5;
  return k === 0 ? { key: "asMany", count: k } : { key: "atMostFewer", count: k };
}

export interface StreakSubject {
  kind: "team" | "referee";
  name: string;
}

/** Contexto de la frase: liga (o Champions), en casa o fuera. */
function contextKey(context: StreakContext, leagueCode: string): string {
  if (context === "home" || context === "away") return context;
  return leagueCode === CHAMPIONS_LEAGUE_CODE ? "champions" : "league";
}

/** La frase de una racha de `n` partidos, en un contexto (todos los partidos
 * de la liga, o solo en casa o fuera). */
export function streakText(
  who: StreakSubject,
  type: StreakType,
  n: number,
  context: StreakContext,
  leagueCode: string,
): string {
  const { market, option } = type;
  const key = option.key;
  const name = who.name;
  const ctx = contextKey(context, leagueCode);
  const params = {
    name,
    // "los últimos 6 partidos de liga de Barcelona" / "... del árbitro X"
    last: t(`streaks:last.${who.kind}.${ctx}`, { n, name }),
    own: t(`streaks:own.${ctx}`, { n }),
    lastPlain: t(`streaks:lastPlain.${ctx}`, { n }),
    amount: lineText(market, option) ?? "",
    market: market.title,
    option: option.label,
  };
  const text = (path: string, extra?: Record<string, unknown>) => t(`streaks:text.${path}`, { ...params, ...extra });
  const familyKey = market.family?.key ?? "";
  const stat = STAT_KEYS[familyKey];
  const info = lineOf(option);
  const amount = params.amount !== "";
  const variant = variantOf(market);

  // Lo que pasa en el partido: vale para equipos y arbitros.
  if (market.slug === "ambos-marcan") return text(key === "si" ? "btts.yes" : "btts.no");
  if (market.slug === "goles-por-parte" && HALF_TEXT[key]) return text(`goalsByHalf.${HALF_TEXT[key]}`);
  if (who.kind === "referee" && variant === "match" && familyKey === "tarjetas" && amount) return text("refereeCards");
  if (variant === "match" && amount) return text("match");
  if (variant === "each" && amount) return text(`each.${stat}`);
  if (who.kind === "referee") return text("refereeOther");

  // Lo que hace el equipo (o su rival).
  switch (market.slug) {
    case "ambos-marcan-resultado":
      if (RESULT_TEXT[key]) return text(`bttsResult.${RESULT_TEXT[key]}`);
      break;
    case "goles-por-parte":
      if (key === "marca-ambas") return text("scoresBothHalves");
      break;
    case "resultado":
      if (RESULT_TEXT[key]) return text(`result.${RESULT_TEXT[key]}`);
      break;
    case "descanso-final":
      if (OUTCOME_TEXT[key[0]] && OUTCOME_TEXT[key[1]]) {
        return text(`htFt.${OUTCOME_TEXT[key[0]]}.${OUTCOME_TEXT[key[1]]}`);
      }
      break;
    case "porteria-a-cero":
      return text(key === "si" ? "cleanSheet.yes" : "cleanSheet.no");
  }
  if (variant === "team" && info && amount) {
    if (familyKey === "goles" && info.line === 0.5) return text(`teamScored.${info.dir}`);
    return text(`team.${stat}`);
  }
  if (variant === "rival" && info && amount) {
    if (familyKey === "goles" && info.line === 0.5) return text(`teamConceded.${info.dir}`);
    return text(`rival.${stat}`);
  }
  if (variant === "handicap" && /^h-?\d/.test(key) && stat === "corners") {
    const handicap = handicapKey(Number(key.slice(1)));
    return text(`handicap.${stat}.${handicap.key}`, { count: handicap.count });
  }
  return text("fallback");
}

// --- Rachas activas -----------------------------------------------------------

export interface StreakRow {
  id: string;
  kind: "team" | "referee";
  leagueCode: string;
  match: UpcomingMatch;
  /** Dia local del partido, "2026-10-17". */
  day: string;
  /** Campo del equipo en el proximo partido; null en las de arbitro. */
  side: "home" | "away" | null;
  entityKey: string;
  entity: string;
  type: StreakType;
  context: StreakContext;
  length: number;
  /** Frecuencia del suceso en la liga, en ese contexto, y con cuantos casos. */
  baseRate: number;
  baseSample: number;
  /** baseRate ^ length: probabilidad por azar si los partidos fueran independientes. */
  chance: number;
  /** Partidos sin dato dentro de la racha (no la cortan). */
  skipped: number;
  /** Fecha del partido mas antiguo de la racha. */
  since: string;
  text: string;
}

const toTime = (iso: string) => parseApiDate(iso).getTime();

/** "2026-10-17" en hora local. */
export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Los dias de las pestañas: hoy y los siguientes. */
export function upcomingDays(now = new Date()): string[] {
  return Array.from({ length: DAYS_AHEAD }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    return dayKey(d);
  });
}

/** Rotulo de la pestaña `index` de upcomingDays (0 = hoy, -1 = ayer): "Ayer", "Hoy", "Mañana" y luego el
 * dia de la semana ("Sáb"), con la fecha ("24 oct"). */
export function dayLabel(key: string, index: number): { name: string; date: string } {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const locale = currentLocale();
  const weekday = date.toLocaleDateString(locale, { weekday: "short" }).replace(".", "");
  return {
    name:
      index === -1
        ? t("common:yesterday")
        : index === 0
          ? t("common:today")
          : index === 1
            ? t("common:tomorrow")
            : weekday.charAt(0).toLocaleUpperCase(locale) + weekday.slice(1),
    date: date.toLocaleDateString(locale, { day: "numeric", month: "short" }),
  };
}

/** El número del día y el mes abreviado ("1", "dic") de una clave "2026-12-01". */
export function dayParts(key: string): { day: number; month: string } {
  const [y, m, d] = key.split("-").map(Number);
  return { day: d, month: new Date(y, m - 1, d).toLocaleDateString(currentLocale(), { month: "short" }).replace(".", "") };
}

/** Frecuencia de cada tipo en la liga, por campo (con cache). */
function baseRates(history: MatchResult[]) {
  const home = history.map((m) => viewFrom(m, "home")).filter((v): v is TeamMatchView => v !== null);
  const away = history.map((m) => viewFrom(m, "away")).filter((v): v is TeamMatchView => v !== null);
  const views: Record<Venue, TeamMatchView[]> = { home, away, all: [...home, ...away] };
  const cache = new Map<string, HitRate>();
  return (type: StreakType, venue: Venue): HitRate => {
    const key = `${type.index}|${venue}`;
    let rate = cache.get(key);
    if (!rate) {
      rate = hitRate(views[venue], type.option);
      cache.set(key, rate);
    }
    return rate;
  };
}

/** Partidos sin dato y el mas antiguo de una racha de `n` (la cuenta es la de `streak`). */
function streakSpan(views: TeamMatchView[], hit: MarketOption["hit"], n: number) {
  let counted = 0;
  let skipped = 0;
  let oldest: TeamMatchView | null = null;
  for (const view of views) {
    if (counted === n) break;
    const result = hit(view);
    if (result === null) {
      skipped += 1;
      continue;
    }
    counted += 1;
    oldest = view;
  }
  return { skipped, oldest };
}

/** Rachas activas de los equipos (y arbitros designados) de los proximos
 * partidos de una liga, con su partido siguiente. `played`: los partidos
 * jugados de la temporada y la anterior (la racha sigue hacia atras). Solo las
 * de `FALLBACK_MIN_LENGTH` partidos o mas y poco probables por azar. */
export function activeStreaks(leagueCode: string, played: MatchResult[], upcoming: UpcomingMatch[]): StreakRow[] {
  const history = played.filter((m) => m.status === "historical").sort((a, b) => toTime(b.date) - toTime(a.date));
  const rates = baseRates(history);
  const rows: StreakRow[] = [];
  const seen = new Set<string>();

  const add = (
    base: Omit<StreakRow, "id" | "type" | "context" | "length" | "baseRate" | "baseSample" | "chance" | "skipped" | "since" | "text">,
    views: TeamMatchView[],
    type: StreakType,
    context: StreakContext,
    text: (n: number) => string,
  ) => {
    const length = streak(views, type.option.hit);
    if (length < FALLBACK_MIN_LENGTH) return;
    const rate = rates(type, base.kind === "referee" ? "home" : context);
    if (rate.pct === null || rate.total < MIN_BASE_SAMPLE) return;
    const chance = rate.pct ** length;
    if (chance > MAX_CHANCE) return;
    const { skipped, oldest } = streakSpan(views, type.option.hit, length);
    if (skipped > MAX_SKIPPED || !oldest) return;
    rows.push({
      ...base,
      id: `${base.entityKey}|${base.match.id}|${type.index}|${context}`,
      type,
      context,
      length,
      baseRate: rate.pct,
      baseSample: rate.total,
      chance,
      skipped,
      since: oldest.match.date,
      get text() {
        return text(length);
      },
    });
  };

  for (const match of [...upcoming].sort((a, b) => toTime(a.date) - toTime(b.date))) {
    const day = dayKey(parseApiDate(match.date));
    // La frase, en el idioma actual cada vez que se lee.
    const phrase = (who: StreakSubject, type: StreakType, context: StreakContext) => (n: number) =>
      streakText(who, type, n, context, leagueCode);
    // Cada equipo, con su proximo partido de la liga.
    for (const side of ["home", "away"] as const) {
      const teamId = side === "home" ? match.home_team_id : match.away_team_id;
      const team = side === "home" ? match.home_team : match.away_team;
      if (seen.has(`t${teamId}`)) continue;
      seen.add(`t${teamId}`);
      const views = teamViews(history, teamId);
      const atVenue = views.filter((v) => v.venue === side);
      const base = { kind: "team" as const, leagueCode, match, day, side, entityKey: `t${teamId}`, entity: team };
      const who: StreakSubject = { kind: "team", name: team };
      for (const type of STREAK_TYPES) {
        add(base, views, type, "all", phrase(who, type, "all"));
        add(base, atVenue, type, side, phrase(who, type, side));
      }
    }
    // El arbitro, solo si ya esta designado en nuestros datos.
    const referee = match.referee;
    if (referee && !seen.has(`r${referee}`)) {
      seen.add(`r${referee}`);
      const views = history
        .filter((m) => m.referee === referee)
        .map((m) => viewFrom(m, "home"))
        .filter((v): v is TeamMatchView => v !== null);
      const base = { kind: "referee" as const, leagueCode, match, day, side: null, entityKey: `r${referee}`, entity: referee };
      const who: StreakSubject = { kind: "referee", name: referee };
      for (const type of REFEREE_TYPES) {
        add(base, views, type, "all", phrase(who, type, "all"));
      }
    }
  }
  return rows;
}

// --- Seleccion: sin rachas triviales ni repetidas ------------------------------

export type StreakSort = "rarity" | "length";

const byRarity = (a: StreakRow, b: StreakRow) =>
  a.chance - b.chance ||
  // El mismo suceso con dos nombres (portería a cero = no encaja): primero el
  // mercado suelto, que es el mas concreto.
  Number(a.type.market.family !== undefined) - Number(b.type.market.family !== undefined) ||
  a.type.index - b.type.index;

const byLength = (a: StreakRow, b: StreakRow) => b.length - a.length || byRarity(a, b);

function select(pool: StreakRow[], minLength: number): StreakRow[] {
  const sameEvent = new Set<string>();
  const perMarket = new Set<string>();
  const perEntity = new Map<string, number>();
  const out: StreakRow[] = [];
  for (const row of pool.filter((r) => r.length >= minLength).sort(byRarity)) {
    const who = `${row.entityKey}|${row.match.id}`;
    const event = `${who}|${row.context}|${row.length}|${row.baseRate.toFixed(6)}|${row.since}`;
    // Mismo equipo y mercado: solo la mas rara, que es la de la linea mas
    // exigente que se cumple en toda la racha.
    const market = `${who}|${row.type.market.slug}`;
    const entity = `${row.entityKey}|${row.day}`;
    if (sameEvent.has(event) || perMarket.has(market)) continue;
    if ((perEntity.get(entity) ?? 0) >= MAX_PER_ENTITY) continue;
    sameEvent.add(event);
    perMarket.add(market);
    perEntity.set(entity, (perEntity.get(entity) ?? 0) + 1);
    out.push(row);
  }
  return out;
}

/** Las filas de la tabla: longitud minima (o la de reserva si queda corta),
 * una por equipo y mercado, como mucho MAX_PER_ENTITY por equipo y dia. */
export function selectStreaks(pool: StreakRow[], sort: StreakSort = "rarity"): { rows: StreakRow[]; minLength: number } {
  let minLength = MIN_LENGTH;
  let rows = select(pool, minLength);
  if (rows.length < SHORT_TABLE) {
    minLength = FALLBACK_MIN_LENGTH;
    rows = select(pool, minLength);
  }
  return { rows: rows.sort(sort === "length" ? byLength : byRarity), minLength };
}

export function isBadRun(row: StreakRow): boolean {
  return row.kind === "team" && BAD_RUN_OPTIONS.has(`${row.type.market.slug}|${row.type.option.key}`);
}

/** Chip de una fila: su mercado, "Árbitros" o "Mala racha". */
export function matchesChip(row: StreakRow, chip: string): boolean {
  if (chip === REFEREE_CHIP) return row.kind === "referee";
  if (chip === BAD_RUN_CHIP) return isBadRun(row);
  return row.type.category === chip;
}

/** "Populares": las categorias con mas rachas raras activas (las 3 primeras). */
export function popularCategories(pool: StreakRow[], top = 3): string[] {
  const counts = new Map<string, number>();
  for (const row of selectStreaks(pool).rows) counts.set(row.type.category, (counts.get(row.type.category) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
    .map(([category]) => category);
}

// --- ¿Se prolongan? -------------------------------------------------------------

export interface StudyEvent {
  category: string;
  length: number;
  hit: boolean;
  /** Frecuencia de la liga antes de ese partido. */
  base: number;
  /** Frecuencia propia del equipo (o del árbitro) antes de ese partido, en el
   * contexto de la racha e incluidos sus partidos; null con menos de
   * MIN_OWN_SAMPLE partidos. */
  own: number | null;
  match: number;
  /** Para listarla: el partido, de quién es, su suceso, contexto y rareza. */
  result: MatchResult;
  kind: "team" | "referee";
  entity: string;
  teamId: number | null;
  type: StreakType;
  context: StreakContext;
  chance: number;
}

/** Menos partidos propios que esto: sin frecuencia propia. */
export const MIN_OWN_SAMPLE = 10;

/** Aciertos y casos propios de un equipo o árbitro, con el mismo índice que su racha. */
interface Own {
  hits: Float64Array;
  decided: Float64Array;
}

const newOwn = (size: number): Own => ({ hits: new Float64Array(size), decided: new Float64Array(size) });
const ownRate = (own: Own | undefined, i: number): number | null =>
  own && own.decided[i] >= MIN_OWN_SAMPLE ? own.hits[i] / own.decided[i] : null;

function count(own: Own, i: number, hit: boolean | null) {
  if (hit === null) return;
  own.decided[i] += 1;
  if (hit) own.hits[i] += 1;
}

interface Run {
  len: Int32Array;
  skip: Int32Array;
}

function newRun(size: number): Run {
  return { len: new Int32Array(size), skip: new Int32Array(size) };
}

function advance(run: Run, i: number, hit: boolean | null) {
  if (hit === null) {
    if (run.len[i] > 0) run.skip[i] += 1;
  } else if (hit) {
    run.len[i] += 1;
  } else {
    run.len[i] = 0;
    run.skip[i] = 0;
  }
}

/** Cada racha que habria salido en la tabla antes de un partido jugado (con
 * MIN_LENGTH, solo con partidos anteriores) y si siguio en ese partido. Los
 * partidos, en orden; la frecuencia de la liga, tambien solo con los
 * anteriores. Un paso por partido, para calcularlo por trozos. */
export function* studyEventsSteps(played: MatchResult[]): Generator<StudyEvent[]> {
  const matches = played.filter((m) => m.status === "historical").sort((a, b) => toTime(a.date) - toTime(b.date));
  const T = STREAK_TYPES.length;
  // Liga: aciertos y casos por tipo y campo (0 local, 1 visitante).
  const hits = new Float64Array(T * 2);
  const decided = new Float64Array(T * 2);
  // Equipo: racha por tipo y contexto (0 todos, 1 en casa, 2 fuera), y su
  // frecuencia propia con el mismo índice.
  const teams = new Map<number, Run>();
  const referees = new Map<string, Run>();
  const teamOwn = new Map<number, Own>();
  const refereeOwn = new Map<string, Own>();

  const rate = (t: number, venue: Venue): number | null => {
    const h = venue === "away" ? hits[t * 2 + 1] : venue === "home" ? hits[t * 2] : hits[t * 2] + hits[t * 2 + 1];
    const d =
      venue === "away" ? decided[t * 2 + 1] : venue === "home" ? decided[t * 2] : decided[t * 2] + decided[t * 2 + 1];
    return d >= MIN_BASE_SAMPLE ? h / d : null;
  };

  type Best = { type: StreakType; len: number; p: number; chance: number; i: number; context: StreakContext };
  /** La mas rara por mercado de las que pasan los umbrales. */
  const consider = (
    best: Map<string, Best>,
    type: StreakType,
    run: Run,
    i: number,
    venue: Venue,
    context: StreakContext,
  ) => {
    const len = run.len[i];
    if (len < MIN_LENGTH || run.skip[i] > MAX_SKIPPED) return;
    const p = rate(type.index, venue);
    if (p === null) return;
    const chance = p ** len;
    if (chance > MAX_CHANCE) return;
    const now = best.get(type.market.slug);
    if (!now || chance < now.chance) best.set(type.market.slug, { type, len, p, chance, i, context });
  };

  for (const match of matches) {
    const home = viewFrom(match, "home");
    const away = viewFrom(match, "away");
    if (!home || !away) continue;
    const sides = [
      { id: match.home_team_id, name: match.home_team, view: home, ctx: 1, venue: "home" as const },
      { id: match.away_team_id, name: match.away_team, view: away, ctx: 2, venue: "away" as const },
    ];
    const events: StudyEvent[] = [];
    const common = (b: Best, hit: boolean) => ({
      category: b.type.category,
      length: b.len,
      hit,
      base: b.p,
      match: match.id,
      result: match,
      type: b.type,
      context: b.context,
      chance: b.chance,
    });

    // 1) Rachas antes del partido y si siguieron.
    for (const side of sides) {
      const run = teams.get(side.id);
      if (!run) continue;
      const best = new Map<string, Best>();
      for (const type of STREAK_TYPES) {
        consider(best, type, run, type.index * 3, "all", "all");
        consider(best, type, run, type.index * 3 + side.ctx, side.venue, side.venue);
      }
      for (const b of best.values()) {
        const hit = b.type.option.hit(side.view);
        if (hit === null) continue;
        events.push({
          ...common(b, hit),
          own: ownRate(teamOwn.get(side.id), b.i),
          kind: "team",
          entity: side.name,
          teamId: side.id,
        });
      }
    }
    const referee = match.referee;
    const refRun = referee ? referees.get(referee) : undefined;
    if (referee && refRun) {
      const best = new Map<string, Best>();
      for (const type of REFEREE_TYPES) consider(best, type, refRun, type.index, "home", "all");
      for (const b of best.values()) {
        const hit = b.type.option.hit(home);
        if (hit === null) continue;
        events.push({
          ...common(b, hit),
          category: REFEREE_CHIP,
          own: ownRate(refereeOwn.get(referee), b.i),
          kind: "referee",
          entity: referee,
          teamId: null,
        });
      }
    }

    // 2) El partido entra en las rachas, en la frecuencia de la liga y en la propia.
    for (const side of sides) {
      let run = teams.get(side.id);
      if (!run) teams.set(side.id, (run = newRun(T * 3)));
      let own = teamOwn.get(side.id);
      if (!own) teamOwn.set(side.id, (own = newOwn(T * 3)));
      const v = side.venue === "home" ? 0 : 1;
      for (const type of STREAK_TYPES) {
        const hit = type.option.hit(side.view);
        advance(run, type.index * 3, hit);
        advance(run, type.index * 3 + side.ctx, hit);
        count(own, type.index * 3, hit);
        count(own, type.index * 3 + side.ctx, hit);
        if (hit !== null) {
          decided[type.index * 2 + v] += 1;
          if (hit) hits[type.index * 2 + v] += 1;
        }
      }
    }
    if (referee) {
      let run = referees.get(referee);
      if (!run) referees.set(referee, (run = newRun(T)));
      let own = refereeOwn.get(referee);
      if (!own) refereeOwn.set(referee, (own = newOwn(T)));
      for (const type of REFEREE_TYPES) {
        const hit = type.option.hit(home);
        advance(run, type.index, hit);
        count(own, type.index, hit);
      }
    }
    yield events;
  }
}

export function studyEvents(played: MatchResult[]): StudyEvent[] {
  return [...studyEventsSteps(played)].flat();
}

export type LengthBucket = "5" | "6" | "7+";
export const LENGTH_BUCKETS: LengthBucket[] = ["5", "6", "7+"];
const bucketOf = (length: number): LengthBucket => (length >= 7 ? "7+" : length === 6 ? "6" : "5");

export interface StudyCell {
  events: number;
  matches: number;
  /** Veces que la racha siguio en el partido siguiente. */
  rate: number;
  /** Lo habitual en la liga para esos mismos sucesos. */
  expected: number;
  diff: number;
  /** Intervalo del 95 % de `diff`, remuestreando partidos. */
  low: number;
  high: number;
}

/** Menos casos que esto: la celda no se muestra. */
export const MIN_CELL_EVENTS = 30;
export const BOOTSTRAP_SAMPLES = 500;
export const BOOTSTRAP_SEED = 20261014;

/** Generador pseudoaleatorio con semilla (mulberry32): mismo resultado siempre. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `baseOf`: con qué se compara cada racha (por defecto, lo habitual en la liga). */
function cell(
  events: StudyEvent[],
  random: () => number,
  baseOf: (e: StudyEvent) => number = (e) => e.base,
): StudyCell | null {
  if (events.length < MIN_CELL_EVENTS) return null;
  // Remuestreo por partidos: las rachas de un mismo partido no son independientes.
  const byMatch = new Map<number, { hits: number; base: number; n: number }>();
  for (const e of events) {
    const g = byMatch.get(e.match) ?? { hits: 0, base: 0, n: 0 };
    g.hits += e.hit ? 1 : 0;
    g.base += baseOf(e);
    g.n += 1;
    byMatch.set(e.match, g);
  }
  const groups = [...byMatch.values()];
  const total = groups.reduce((acc, g) => ({ hits: acc.hits + g.hits, base: acc.base + g.base, n: acc.n + g.n }), {
    hits: 0,
    base: 0,
    n: 0,
  });
  const diffs: number[] = [];
  for (let s = 0; s < BOOTSTRAP_SAMPLES; s++) {
    let h = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < groups.length; i++) {
      const g = groups[Math.floor(random() * groups.length)];
      h += g.hits;
      b += g.base;
      n += g.n;
    }
    diffs.push((h - b) / n);
  }
  diffs.sort((x, y) => x - y);
  return {
    events: total.n,
    matches: groups.length,
    rate: total.hits / total.n,
    expected: total.base / total.n,
    diff: (total.hits - total.base) / total.n,
    low: diffs[Math.floor(0.025 * (BOOTSTRAP_SAMPLES - 1))],
    high: diffs[Math.ceil(0.975 * (BOOTSTRAP_SAMPLES - 1))],
  };
}

export interface StudyRow {
  category: string;
  cells: Record<LengthBucket, StudyCell | null>;
  /** Todas las longitudes juntas, frente a lo habitual en la liga y frente a
   * lo habitual del propio equipo (o árbitro). */
  league: StudyCell | null;
  own: StudyCell | null;
}

/** Por mercado y longitud: cuantas veces siguio la racha frente a lo habitual,
 * con su intervalo. La primera fila, todas juntas. Un paso por celda. */
export function* summarizeStudySteps(events: StudyEvent[]): Generator<void, StudyRow[]> {
  const random = seeded(BOOTSTRAP_SEED);
  // Otra semilla para lo de todas las longitudes: las celdas por longitud no cambian.
  const overall = seeded(BOOTSTRAP_SEED + 1);
  const rows: StudyRow[] = [];
  for (const category of [ALL_CATEGORIES, ...CATEGORIES, REFEREE_CHIP]) {
    const own = category === ALL_CATEGORIES ? events : events.filter((e) => e.category === category);
    const cells = {} as Record<LengthBucket, StudyCell | null>;
    for (const bucket of LENGTH_BUCKETS) {
      cells[bucket] = cell(
        own.filter((e) => bucketOf(e.length) === bucket),
        random,
      );
      yield;
    }
    const league = cell(own, overall);
    const vsOwn = cell(
      own.filter((e) => e.own !== null),
      overall,
      (e) => e.own!,
    );
    yield;
    if (LENGTH_BUCKETS.some((b) => cells[b] !== null) || league) rows.push({ category, cells, league, own: vsOwn });
  }
  return rows;
}

/** Continuación de las rachas de un equipo. */
export interface StudyTeam {
  teamId: number;
  team: string;
  league: string;
  events: number;
  hits: number;
  rate: number;
  /** Lo habitual en la liga y lo habitual del propio equipo para esas mismas rachas. */
  expected: number;
  own: number | null;
}

/** Por equipo (sin árbitros): cuántas de sus rachas siguieron, frente a lo
 * habitual en la liga y en el propio equipo. */
export function summarizeStudyTeams(events: StudyEvent[]): StudyTeam[] {
  const byTeam = new Map<number, StudyEvent[]>();
  for (const e of events) {
    if (e.teamId === null) continue;
    const list = byTeam.get(e.teamId) ?? [];
    list.push(e);
    byTeam.set(e.teamId, list);
  }
  return [...byTeam.entries()].map(([teamId, list]) => {
    const hits = list.filter((e) => e.hit).length;
    const owned = list.filter((e) => e.own !== null);
    return {
      teamId,
      team: list[0].entity,
      league: list[0].result.league_code,
      events: list.length,
      hits,
      rate: hits / list.length,
      expected: list.reduce((s, e) => s + e.base, 0) / list.length,
      own: owned.length ? owned.reduce((s, e) => s + e.own!, 0) / owned.length : null,
    };
  });
}

export function summarizeStudy(events: StudyEvent[]): StudyRow[] {
  const steps = summarizeStudySteps(events);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** Diferencia clara: el intervalo no incluye el cero. */
export function isClear(c: StudyCell): boolean {
  return c.low > 0 || c.high < 0;
}

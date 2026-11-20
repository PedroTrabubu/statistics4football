import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { getLeagueResults, getLeagueSeasons, getLeagueUpcoming, getLeagues } from "../api/client";
import type { League, MatchResult, UpcomingMatch } from "../api/types";
import { LeagueSwitch } from "../components/LeagueSwitch";
import { PageHero } from "../components/PageHero";
import { Corner } from "../components/s4f/Corner";
import { Crest } from "../components/s4f/Crest";
import { EmptyView, ErrorView, LoadingView } from "../components/StatusView";
import { currentLocale, t } from "../i18n";
import { formatKickoff, formatLocaleNumber, formatMatchDate, formatSeason, joinParts, parseApiDate, withPercent } from "../lib/format";
import { leagueName, leagueParam, orderLeagues, parseLeagueParam, useSelectedLeagueCode } from "../lib/leagues";
import { leagueLogo } from "../lib/logos";
import { QUERY, ROUTES, matchPath } from "../lib/routes";
import {
  ALL_CATEGORIES,
  BAD_RUN_CHIP,
  BOOTSTRAP_SAMPLES,
  CATEGORIES,
  DAYS_AHEAD,
  FALLBACK_MIN_LENGTH,
  LENGTH_BUCKETS,
  MAX_CHANCE,
  MAX_PER_ENTITY,
  MIN_CELL_EVENTS,
  MIN_LENGTH,
  MIN_OWN_SAMPLE,
  REFEREE_CHIP,
  activeStreaks,
  categoryLabel,
  dayKey,
  dayLabel,
  isClear,
  matchesChip,
  popularCategories,
  selectStreaks,
  streakText,
  studyEventsSteps,
  summarizeStudySteps,
  summarizeStudyTeams,
  upcomingDays,
  type StreakContext,
  type StreakRow,
  type StreakSort,
  type StudyCell,
  type StudyEvent,
  type StudyRow,
  type StudyTeam,
} from "../lib/streaks";
import { matchesSearch } from "../lib/teamSearch";
import { useApi } from "../lib/useApi";
import "../styles/s4f-rachas.css";

// --- Datos: precalculados por liga y guardados para la sesion ----------------

interface LeagueStreaks {
  league: League;
  seasons: string[];
  played: MatchResult[];
  upcoming: UpcomingMatch[];
  rows: StreakRow[];
}

/** Las rachas de una liga se recalculan como mucho cada 10 minutos. */
const CACHE_MS = 10 * 60_000;
const cache = new Map<number, { at: number; data: Promise<LeagueStreaks> }>();

function loadLeague(league: League): Promise<LeagueStreaks> {
  const hit = cache.get(league.id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const data = (async () => {
    const seasons = (await getLeagueSeasons(league.id)).slice(0, 2);
    const [current, before, upcoming] = await Promise.all([
      seasons[0] ? getLeagueResults(league.id, seasons[0]) : Promise.resolve([] as MatchResult[]),
      seasons[1] ? getLeagueResults(league.id, seasons[1]) : Promise.resolve([] as MatchResult[]),
      getLeagueUpcoming(league.id, DAYS_AHEAD),
    ]);
    const played = [...current, ...before];
    return { league, seasons, played, upcoming, rows: activeStreaks(league.code, played, upcoming) };
  })();
  data.catch(() => cache.delete(league.id));
  cache.set(league.id, { at: Date.now(), data });
  return data;
}

// --- Filtros -----------------------------------------------------------------

/** Mercados: claves; su texto, chipLabel. */
const ALL_CHIP = ALL_CATEGORIES;
const POPULAR_CHIP = "populares";
const CHIPS = [ALL_CHIP, POPULAR_CHIP, ...CATEGORIES, REFEREE_CHIP, BAD_RUN_CHIP];

function chipLabel(chip: string): string {
  return chip === POPULAR_CHIP ? t("streaks:chip.popular") : categoryLabel(chip);
}

type ContextFilter = "any" | StreakContext;
const CONTEXT_OPTIONS: ContextFilter[] = ["any", "all", "home", "away"];

/** Filas visibles de golpe; el resto, con "Ver más". */
const PAGE_SIZE = 60;

/** Pestañas, como en Picks probables: las de ahora y, con el estudio de
 * "¿Se prolongan?", las jugadas, su resumen y por equipo. */
type View = "next" | "played" | "summary" | "teams";
const VIEWS: View[] = ["next", "played", "summary", "teams"];
/** Por debajo de estas rachas, un equipo tiene pocos datos. */
const LOW_TEAM_EVENTS = 20;

const pct = (x: number) => withPercent(String(Math.round(x * 100)));

/** Rareza en dos partes: "1 de cada" y "1500" (redondeado a dos cifras). */
function chanceParts(x: number): { pre: string; n: string } {
  const n = 1 / x;
  const key = n >= 10_000 ? "streaks:chance.lessThan" : "streaks:chance.oneIn";
  const value = formatLocaleNumber(n >= 10_000 ? 10_000 : Number(n.toPrecision(2)));
  return { pre: t(key, { n: "" }).trim(), n: value };
}

const chanceText = (x: number) => {
  const { pre, n } = chanceParts(x);
  return `${pre} ${n}`;
};

/** Ancho de la barra de rareza: escala logarítmica de 1 de cada 20 a 1 de cada 10.000. */
function rarityWidth(chance: number): number {
  const lr = Math.log10(1 / chance);
  return Math.max(4, Math.min(100, ((lr - Math.log10(20)) / (4 - Math.log10(20))) * 100));
}

function Chev() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

// --- Pagina ------------------------------------------------------------------

/** Rachas (frontend/DESIGN.md §5): rachas activas de los equipos que juegan
 * en los próximos días y, con el estudio de «¿Se prolongan?», las de los
 * partidos jugados, su resumen y por equipo. */
export function StreaksPage() {
  const { t } = useTranslation();
  const [storedCode, setStoredCode] = useSelectedLeagueCode();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: leagues } = useApi(() => getLeagues(), []);

  // ?league= como en Partidos: la URL manda y refleja siempre la liga que se ve.
  const param = searchParams.get(QUERY.league);
  const fromUrl = leagues ? parseLeagueParam(param, leagues) : undefined;
  const leagueCode = fromUrl !== undefined ? fromUrl : storedCode;
  const league = leagues?.find((l) => l.code === leagueCode);

  const writeParam = (value: string) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(QUERY.league, value);
        return next;
      },
      { replace: true },
    );

  useEffect(() => {
    if (!leagues) return;
    if (leagueCode !== storedCode) setStoredCode(leagueCode);
    const wanted = leagueCode === null ? leagueParam(null) : league ? leagueParam(league) : null;
    if (wanted !== null && param !== wanted) writeParam(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leagues, leagueCode, storedCode, league, param]);

  const changeLeague = (code: string | null) => {
    setStoredCode(code);
    const next = code === null ? null : leagues?.find((l) => l.code === code);
    if (next !== undefined) writeParam(leagueParam(next));
  };

  const selected = useMemo(
    () => (leagues ? (leagueCode === null ? orderLeagues(leagues) : leagues.filter((l) => l.code === leagueCode)) : null),
    [leagues, leagueCode],
  );
  const { data, loading, error } = useApi(
    () => (selected ? Promise.all(selected.map(loadLeague)) : Promise.resolve(null)),
    [selected?.map((l) => l.id).join()],
  );

  const [tab, setTab] = useState<View>("next");
  const [day, setDay] = useState<string>("all");
  const [chip, setChip] = useState(ALL_CHIP);
  const [context, setContext] = useState<ContextFilter>("any");
  const [sort, setSort] = useState<StreakSort>("rarity");
  const [shown, setShown] = useState(PAGE_SIZE);
  const [rarity, setRarity] = useState(false);
  // Equipo o árbitro buscado; el mismo en todas las pestañas.
  const [query, setQuery] = useState("");

  const days = useMemo(() => upcomingDays(), []);
  // Las de los próximos días, sin filtros: la cabecera.
  const upcomingPool = useMemo(() => (data ?? []).flatMap((d) => d.rows).filter((r) => days.includes(r.day)), [data, days]);
  const pool = useMemo(
    () => upcomingPool.filter((r) => (context === "any" || r.context === context) && matchesSearch(r.entity, query)),
    [upcomingPool, context, query],
  );
  const dayPool = useMemo(() => (day === "all" ? pool : pool.filter((r) => r.day === day)), [pool, day]);
  const popular = useMemo(() => popularCategories(dayPool), [dayPool]);
  const chipTest = useCallback(
    (c: string) => (r: StreakRow) => (c === ALL_CHIP ? true : c === POPULAR_CHIP ? popular.includes(r.type.category) : matchesChip(r, c)),
    [popular],
  );

  const view = useMemo(() => selectStreaks(dayPool.filter(chipTest(chip)), sort), [dayPool, chip, sort, chipTest]);
  const chipCounts = useMemo(
    () => Object.fromEntries(CHIPS.map((c) => [c, selectStreaks(dayPool.filter(chipTest(c))).rows.length])),
    [dayPool, chipTest],
  );
  const dayCounts = useMemo(
    () => Object.fromEntries(days.map((d) => [d, selectStreaks(pool.filter((r) => r.day === d && chipTest(chip)(r))).rows.length])),
    [pool, days, chip, chipTest],
  );
  const matchDays = useMemo(() => new Set((data ?? []).flatMap((d) => d.upcoming.map((m) => dayKey(parseApiDate(m.date))))), [data]);
  useEffect(() => setShown(PAGE_SIZE), [day, chip, context, sort, leagueCode, query]);

  // El estudio de «¿Se prolongan?» (por trozos, en segundo plano): la cabecera y tres pestañas.
  const study = useStudy(data ?? [], data !== null);
  const headline = useMemo(() => selectStreaks(upcomingPool), [upcomingPool]);

  // Al cambiar de vista con la página bajada, se vuelve al principio del contenido.
  const anchor = useRef<HTMLDivElement>(null);
  const changeTab = (next: View) => {
    setTab(next);
    if (!anchor.current) return;
    const top = anchor.current.getBoundingClientRect().top + window.scrollY;
    if (window.scrollY > top) window.scrollTo({ top });
  };

  const rows = view.rows.slice(0, shown);
  const season = data?.[0]?.seasons[0];

  return (
    <div>
      <PageHero
        eyebrow={
          season
            ? t("streaks:page.kicker", {
                league: leagueCode === null ? t("streaks:page.allLeagues") : leagueName(leagueCode),
                season: formatSeason(season),
              })
            : leagueCode === null
              ? t("streaks:page.allLeagues")
              : leagueName(leagueCode)
        }
        title={t("nav:streaks")}
        lead={t("streaks:page.leadShort")}
        bare
        aside={data ? <HeroFigures rows={headline.rows} total={study.result?.rows.find((r) => r.category === ALL_CATEGORIES)?.league ?? null} /> : undefined}
      />

      <LeagueSwitch leagues={leagues} value={leagueCode} onChange={changeLeague} allowAll />

      <div ref={anchor} aria-hidden="true" style={{ height: 20 }} />
      <div className="vbar">
        <div className="vtabs" role="tablist" aria-label={t("streaks:tabs.label")}>
          {VIEWS.map((v) => (
            <button key={v} type="button" role="tab" aria-selected={tab === v} className={tab === v ? "vtab on" : "vtab"} onClick={() => changeTab(v)}>
              {t(`streaks:tabs.${v}.label`)}
            </button>
          ))}
        </div>
      </div>

      {tab !== "next" &&
        (error ? (
          <ErrorView message={t("common:error.api", { error })} />
        ) : data ? (
          <StudyViews view={tab} data={data} study={study} query={query} onQuery={setQuery} />
        ) : (
          <LoadingView label={t("streaks:page.loading")} />
        ))}

      {tab === "next" && (
        <>
          <div className="vhead">
            <h2 className="cond">{t("streaks:page.activeTitle")}</h2>
            {data && (
              <span className="f-note">
                {view.minLength < MIN_LENGTH
                  ? t("streaks:page.totalFallback", { count: view.rows.length, min: view.minLength, normal: MIN_LENGTH })
                  : t("streaks:page.count", { count: view.rows.length })}
              </span>
            )}
          </div>
          <div className="ctl">
            <span className="ctl-l">{t("common:dayTabs.label")}</span>
            <div className="dseg" role="group" aria-label={t("common:dayTabs.label")}>
              <button type="button" className={day === "all" ? "on" : undefined} aria-pressed={day === "all"} onClick={() => setDay("all")}>
                <b>{t("common:dayTabs.all")}</b>
                <span>{t("streaks:page.allDays", { count: DAYS_AHEAD })}</span>
              </button>
              {days.map((key, i) => {
                const label = dayLabel(key, i);
                const off = data !== null && !matchDays.has(key);
                return (
                  <button
                    key={key}
                    type="button"
                    className={day === key ? "on" : off ? "off" : undefined}
                    aria-pressed={day === key}
                    aria-disabled={off}
                    title={off ? t("common:dayTabs.noMatches") : t("streaks:page.count", { count: dayCounts[key] ?? 0 })}
                    onClick={() => !off && setDay(key)}
                  >
                    <b>{label.name}</b>
                    <span>{label.date}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="ctl" style={{ alignItems: "flex-start" }}>
            <span className="ctl-l" style={{ paddingTop: 9 }}>
              {t("streaks:page.marketLabel")}
            </span>
            <div className="cf" role="group" aria-label={t("streaks:page.marketLabel")} style={{ flex: "1 1 600px" }}>
              {CHIPS.map((c) => {
                const off = data !== null && c !== ALL_CHIP && !chipCounts[c];
                return (
                  <button
                    key={c}
                    type="button"
                    className={chip === c ? "on" : off ? "off" : undefined}
                    aria-pressed={chip === c}
                    aria-disabled={off}
                    title={c === POPULAR_CHIP && popular.length ? t("streaks:page.popularTitle", { categories: popular.map(categoryLabel).join(", ") }) : undefined}
                    onClick={() => !off && setChip(c)}
                  >
                    {chipLabel(c)}
                    {data && <span>{chipCounts[c] ?? 0}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="ctl">
            <StreakSearch value={query} onChange={setQuery} />
            <span className="ctl-l">{t("streaks:page.contextLabel")}</span>
            <div className="dseg" role="group" aria-label={t("streaks:page.contextLabel")}>
              {CONTEXT_OPTIONS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={context === value ? "on" : undefined}
                  aria-pressed={context === value}
                  onClick={() => setContext(value)}
                  style={{ minHeight: 40, flexDirection: "row" }}
                >
                  {t(`streaks:page.contextShort.${value}`)}
                </button>
              ))}
            </div>
            <span className="ctl-l">{t("streaks:page.sortLabel")}</span>
            <div className="dseg" role="group" aria-label={t("streaks:page.sortLabel")}>
              {(["rarity", "length"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={sort === value ? "on" : undefined}
                  aria-pressed={sort === value}
                  onClick={() => setSort(value)}
                  style={{ minHeight: 40, flexDirection: "row" }}
                >
                  {t(`streaks:page.sort.${value}`)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <button className="fx" type="button" aria-expanded={rarity} onClick={() => setRarity((v) => !v)}>
              {t("streaks:rarity.title")}
              <Chev />
            </button>
            {rarity && <RarityHelp />}
          </div>

          {error && <ErrorView message={t("common:error.api", { error })} />}
          {!error && (loading || !data) && <LoadingView label={t("streaks:page.loading")} />}
          {!error && !loading && data && view.rows.length === 0 && (
            <p className="pm-empty" style={{ marginTop: 18 }}>
              {query.trim() ? t("streaks:search.empty", { query: query.trim() }) : t("streaks:page.empty")}
            </p>
          )}

          {!loading && data && view.rows.length > 0 && (
            <>
              <div className="sk" role="table" aria-label={t("streaks:page.activeTitle")}>
                <div className="sk-r sk-h" role="row">
                  <span role="columnheader">{t("streaks:page.column.league")}</span>
                  <span role="columnheader">{t("streaks:page.column.streak")}</span>
                  <span role="columnheader">{t("streaks:page.column.inRow")}</span>
                  <span role="columnheader">{t("streaks:page.column.rarity")}</span>
                  <span role="columnheader">{t("streaks:page.column.nextMatch")}</span>
                  <span role="columnheader" style={{ textAlign: "right" }}>
                    {t("streaks:page.column.date")}
                  </span>
                </div>
                {rows.map((row) => (
                  <StreakLine key={row.id} row={row} />
                ))}
              </div>
              {view.rows.length > shown && (
                <button className="more" type="button" onClick={() => setShown((n) => n + PAGE_SIZE)}>
                  {t("streaks:page.more", { n: view.rows.length - shown })}
                </button>
              )}
              <p className="rf-leg">
                <i style={{ width: 18, height: 5 }} />
                {t("streaks:page.rarityLegend")}
              </p>
            </>
          )}

          <div className="notes">
            <p>
              <Trans i18nKey="streaks:notes.describe" components={{ bold: <b /> }} />
            </p>
            <p>
              {t("streaks:notes.which", {
                min: MIN_LENGTH,
                fallback: FALLBACK_MIN_LENGTH,
                chance: Math.round(1 / MAX_CHANCE),
                perEntity: MAX_PER_ENTITY,
              })}
            </p>
            <p>{t("streaks:notes.cards")}</p>
          </div>
        </>
      )}
    </div>
  );
}

/** Cifras de la cabecera: rachas poco probables por azar en los próximos días
 * (con sus cuadritos) y cuántas siguieron, del estudio. */
function HeroFigures({ rows, total }: { rows: StreakRow[]; total: StudyCell | null }) {
  const { t } = useTranslation();
  const matches = new Set(rows.map((r) => r.match.id)).size;
  return (
    <div className="hn-f">
      <div className="hn-i" title={t("streaks:hero.countTitle", { min: MIN_LENGTH })}>
        <span className="hn-v">
          <b className="cond num">{rows.length}</b>
          <span className="hn-sq" aria-hidden="true">
            {Array.from({ length: MIN_LENGTH }, (_, i) => (
              <i key={i} style={{ animationDelay: `${(0.2 + i * 0.06).toFixed(2)}s` }} />
            ))}
            <small>{t("streaks:hero.squares", { min: MIN_LENGTH })}</small>
          </span>
          <span className="hn-l">{t("streaks:hero.count")}</span>
          <span className="hn-s">{t("streaks:hero.countSub", { count: matches, days: DAYS_AHEAD })}</span>
        </span>
      </div>
      {total && (
        <div className="hn-i">
          <Corner pct={total.rate * 100} size={34} />
          <span className="hn-v">
            <b className="cond num">
              {Math.round(total.rate * 100)}
              <small>{withPercent("")}</small>
            </b>
            <span className="hn-l">{t("streaks:hero.cont")}</span>
            <span className="hn-s">{t("streaks:hero.contSub", { pct: pct(total.expected) })}</span>
          </span>
        </div>
      )}
    </div>
  );
}

/** Qué es la rareza: con ejemplos y lo que no dice. */
function RarityHelp() {
  const { t } = useTranslation();
  return (
    <div className="rx">
      <p>
        <Trans i18nKey="streaks:rarity.what" components={{ bold: <b /> }} />
      </p>
      <ul>
        {["example1", "example2", "example3"].map((k) => (
          <li key={k}>
            <Trans i18nKey={`streaks:rarity.${k}`} components={{ sup: <sup /> }} />
          </li>
        ))}
      </ul>
      <p>{t("streaks:rarity.order")}</p>
      <p>
        <Trans
          i18nKey="streaks:rarity.notSay"
          components={{ bold: <b />, anchor: <Link to={ROUTES.glossary} style={{ color: "var(--ink)", fontWeight: 700 }} /> }}
        />
      </p>
    </div>
  );
}

/** Buscador de equipo o árbitro (solo equipo en la tabla de equipos). */
function StreakSearch({ value, onChange, teamsOnly = false }: { value: string; onChange: (v: string) => void; teamsOnly?: boolean }) {
  const { t } = useTranslation();
  return (
    <input
      type="search"
      className="srch"
      aria-label={teamsOnly ? t("streaks:search.teamLabel") : t("streaks:search.label")}
      placeholder={teamsOnly ? t("streaks:search.teamPlaceholder") : t("streaks:search.placeholder")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Una racha activa: liga, frase con lo normal en la liga, la rareza y desde
 * cuándo; los partidos seguidos en cuadritos, la barra de rareza y el
 * próximo partido. */
function StreakLine({ row }: { row: StreakRow }) {
  const { t } = useTranslation();
  const where = row.kind === "referee" ? "all" : row.context;
  const logo = leagueLogo(row.leagueCode);
  const { pre, n } = chanceParts(row.chance);
  const chanceTitle = t("streaks:row.chanceTitle", { pct: pct(row.baseRate), n: row.length });
  const inRow = t("streaks:row.inRow", { count: row.length });
  const m = row.match;
  const rival = row.side === "home" ? m.away_team : m.home_team;
  return (
    <div className="sk-r" role="row">
      <span className="plate" role="cell" title={leagueName(row.leagueCode)} style={{ width: 26, height: 26, padding: 3 }}>
        {logo && <img src={logo} alt={leagueName(row.leagueCode)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />}
      </span>
      <span className="sk-t" role="cell" style={{ display: "grid", gridTemplateColumns: "26px minmax(0, 1fr)", gap: "4px 12px", alignItems: "start" }}>
        {row.kind === "team" ? <Crest team={row.entity} league={row.leagueCode} size={26} /> : <span />}
        <span>
          <b>{row.text}</b>
          <span>
            {t(`streaks:row.normal.${where}`, { league: leagueName(row.leagueCode), pct: pct(row.baseRate) })} ·{" "}
            <span title={chanceTitle} style={{ textDecoration: "underline dotted", textUnderlineOffset: 2 }}>
              {t(row.kind === "referee" ? "streaks:row.chanceReferee" : "streaks:row.chance", { chance: chanceText(row.chance) })}
            </span>{" "}
            · {t("streaks:row.since", { date: formatMatchDate(row.since) })}
            {row.skipped > 0 && ` · ${t("streaks:row.skipped", { count: row.skipped })}`}
          </span>
        </span>
      </span>
      <span className="skq" role="cell" title={inRow} aria-label={inRow}>
        {Array.from({ length: Math.min(row.length, 15) }, (_, k) => (
          <i key={k} style={{ animationDelay: `${(k * 0.025).toFixed(3)}s` }} />
        ))}
        <b>{row.length}</b>
      </span>
      <span className="rr" role="cell" title={chanceTitle}>
        <b className="num">
          <small>{pre}</small> {n}
        </b>
        <span className="mbar" aria-hidden="true">
          <span style={{ width: `${rarityWidth(row.chance)}%` }} />
        </span>
      </span>
      {row.kind === "referee" ? (
        <Link className="nm" role="cell" to={matchPath(m.id)} title={t("streaks:row.referee", { name: row.entity })}>
          <Crest team={m.home_team} league={row.leagueCode} size={22} />
          <span className="f-ell">{m.home_team}</span>
          <span className="f-note">vs</span>
          <Crest team={m.away_team} league={row.leagueCode} size={22} />
          <span className="f-ell">{m.away_team}</span>
        </Link>
      ) : (
        <Link className="nm" role="cell" to={matchPath(m.id)}>
          <i>{row.side === "home" ? t("streaks:row.home") : t("streaks:row.away")}</i>
          <span className="f-note">vs</span>
          <Crest team={rival} league={row.leagueCode} size={22} />
          <span className="f-ell">{rival}</span>
        </Link>
      )}
      <span className="sk-d num" role="cell">
        {formatKickoff(m.date)}
      </span>
    </div>
  );
}

// --- ¿Se prolongan? -------------------------------------------------------------

/** Trozos de trabajo de este tiempo como mucho, para no congelar la pagina. */
const SLICE_MS = 16;
interface StudyResult {
  events: StudyEvent[];
  rows: StudyRow[];
  teams: StudyTeam[];
}
interface StudyState {
  result: StudyResult | null;
  progress: number;
}

const studyCache = new Map<string, StudyResult>();

/** El estudio de las ligas cargadas, por trozos y guardado para la sesion:
 * cada racha que habria salido antes de un partido jugado y si siguio, con su
 * resumen y por equipo. */
function useStudy(data: LeagueStreaks[], enabled: boolean): StudyState {
  const key = data.map((d) => `${d.league.id}:${d.played.length}`).join("|");
  const [state, setState] = useState<{ key: string; progress: number }>({ key: "", progress: 0 });

  useEffect(() => {
    if (!enabled || studyCache.has(key)) return;
    let cancelled = false;
    let timer = 0;
    const total = data.length + 1;
    const events: StudyEvent[] = [];
    let league = 0;
    let steps: Generator<StudyEvent[]> | null = null;
    let summary: Generator<void, StudyRow[]> | null = null;
    const work = () => {
      if (cancelled) return;
      const start = performance.now();
      while (performance.now() - start < SLICE_MS) {
        if (league < data.length) {
          steps ??= studyEventsSteps(data[league].played);
          const step = steps.next();
          if (step.done) {
            steps = null;
            league += 1;
          } else {
            events.push(...step.value);
          }
          continue;
        }
        summary ??= summarizeStudySteps(events);
        const step = summary.next();
        if (step.done) {
          studyCache.set(key, { events, rows: step.value, teams: summarizeStudyTeams(events) });
          setState({ key, progress: 1 });
          return;
        }
      }
      setState({ key, progress: league / total });
      timer = window.setTimeout(work, 0);
    };
    timer = window.setTimeout(work, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, enabled, data]);

  const cached = studyCache.get(key);
  if (cached) return { result: cached, progress: 1 };
  return { result: null, progress: state.key === key ? state.progress : 0 };
}

/** Jornadas jugadas, resumen o por equipo: lo mismo que "¿Se prolongan?". */
function StudyViews({
  view,
  data,
  study,
  query,
  onQuery,
}: {
  view: Exclude<View, "next">;
  data: LeagueStreaks[];
  study: StudyState;
  query: string;
  onQuery: (v: string) => void;
}) {
  const { t } = useTranslation();
  const { result, progress } = study;
  if (!result) {
    return <LoadingView label={t("streaks:study.loading", { pct: withPercent(String(Math.round(progress * 100))) })} />;
  }
  if (view === "played") return <PlayedView events={result.events} data={data} query={query} onQuery={onQuery} />;
  if (view === "teams") return <TeamsView teams={result.teams} query={query} onQuery={onQuery} />;
  return <StudySummary rows={result.rows} data={data} />;
}

/** "Calculado con datos anteriores", junto a lo que lo es. */
function PriorDataTag() {
  const { t } = useTranslation();
  return <span className="tag">{t("streaks:played.tag")}</span>;
}

const Arrow = ({ back }: { back?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={back ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
  </svg>
);

const STEP_STYLE: CSSProperties = { minWidth: 44, background: "transparent", border: 0, color: "var(--ink)", cursor: "pointer" };

/** Las rachas que habría mostrado la tabla antes de cada partido de esta
 * temporada, por jornada y partido, y si siguieron o se cortaron. */
function PlayedView({
  events,
  data,
  query,
  onQuery,
}: {
  events: StudyEvent[];
  data: LeagueStreaks[];
  query: string;
  onQuery: (v: string) => void;
}) {
  const { t } = useTranslation();
  const current = useMemo(() => new Set(data.map((d) => d.seasons[0])), [data]);
  const several = data.length > 1;
  // Las de esta temporada por jornada: todas (la rejilla) y las del buscador.
  const seasonEvents = useMemo(() => events.filter((e) => current.has(e.result.season) && e.result.matchday != null), [events, current]);
  const byMatchday = useMemo(() => {
    const groups = new Map<number, StudyEvent[]>();
    for (const e of seasonEvents) {
      if (!matchesSearch(e.entity, query)) continue;
      const list = groups.get(e.result.matchday!) ?? [];
      list.push(e);
      groups.set(e.result.matchday!, list);
    }
    return groups;
  }, [seasonEvents, query]);
  const allMatchdays = useMemo(() => [...new Set(seasonEvents.map((e) => e.result.matchday!))].sort((a, b) => a - b), [seasonEvents]);
  const matchdays = [...byMatchday.keys()].sort((a, b) => b - a);
  const [chosen, setChosen] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [allOpen, setAllOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);
  const matchday = chosen !== null && byMatchday.has(chosen) ? chosen : (matchdays[0] ?? null);
  const searching = query.trim() !== "";
  const go = (n: number | undefined) => {
    if (n === undefined) return;
    setChosen(n);
    setMenu(false);
    setOpen({});
  };

  if (matchday === null && !searching) return <EmptyView message={t("streaks:played.empty")} />;
  const list = matchday === null ? [] : byMatchday.get(matchday)!;
  const hits = list.filter((e) => e.hit).length;
  const index = matchday === null ? -1 : matchdays.indexOf(matchday);
  // Por partido, del primero al último; dentro, de la más rara a la menos.
  const byMatch = new Map<number, StudyEvent[]>();
  for (const e of [...list].sort((a, b) => a.result.date.localeCompare(b.result.date) || a.result.id - b.result.id || a.chance - b.chance)) {
    const items = byMatch.get(e.result.id) ?? [];
    items.push(e);
    byMatch.set(e.result.id, items);
  }
  const matches = [...byMatch.values()];
  const firstId = matches[0]?.[0].result.id;
  const season = data[0]?.seasons[0];

  return (
    <>
      <p className="f-note" style={{ marginTop: 26, maxWidth: 900 }}>
        <PriorDataTag />
        {t("streaks:played.note", { min: MIN_LENGTH })}
      </p>
      <div className="ctl" style={{ marginTop: 18 }}>
        <StreakSearch value={query} onChange={onQuery} />
        {matchday !== null && (
          <>
            <div ref={menuRef} style={{ position: "relative", display: "inline-flex" }}>
              <div role="group" aria-label={t("streaks:played.matchdayLabel")} style={{ display: "inline-flex", alignItems: "stretch", border: "1px solid var(--line)", borderRadius: 4 }}>
                <button
                  className={index < matchdays.length - 1 ? "jnav" : "jnav off"}
                  type="button"
                  aria-label={t("matches:browser.previous")}
                  disabled={index >= matchdays.length - 1}
                  onClick={() => go(matchdays[index + 1])}
                  style={STEP_STYLE}
                >
                  <Arrow back />
                </button>
                <button className="jbtn" type="button" style={{ minWidth: 190 }} aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
                  <span className="cond num" style={{ fontSize: 26, lineHeight: 1 }}>
                    {t("streaks:played.matchday", { n: matchday })}
                  </span>
                  {season && <span style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)" }}>{formatSeason(season)}</span>}
                </button>
                <button
                  className={index > 0 ? "jnav" : "jnav off"}
                  type="button"
                  aria-label={t("matches:browser.next")}
                  disabled={index <= 0}
                  onClick={() => go(matchdays[index - 1])}
                  style={STEP_STYLE}
                >
                  <Arrow />
                </button>
              </div>
              {menu && (
                <div className="kmenu" role="dialog" aria-label={t("matches:browser.choose")} style={{ minWidth: 0, padding: 14 }}>
                  {season && (
                    <p style={{ paddingBottom: 10, fontSize: 13, fontWeight: 700, color: "var(--muted)" }}>
                      {t("streaks:played.menuHead", { season: formatSeason(season) })}
                    </p>
                  )}
                  <div className="jgrid" style={{ gridTemplateColumns: "repeat(6, 44px)" }}>
                    {allMatchdays.map((n) => {
                      const es = byMatchday.get(n) ?? [];
                      const h = es.filter((e) => e.hit).length;
                      const has = es.length > 0;
                      return (
                        <button
                          key={n}
                          className={`jc${n === matchday ? " on" : ""}${has ? "" : " pend"}`}
                          type="button"
                          aria-current={n === matchday}
                          title={has ? t("streaks:played.cellTitle", { n, hits: h, count: es.length }) : t("streaks:played.matchday", { n })}
                          onClick={() => has && go(n)}
                          style={{ "--w": es.length ? (h / es.length).toFixed(2) : 0 } as CSSProperties}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <span style={{ fontSize: 15 }}>
              <Trans i18nKey="streaks:played.summaryShort" values={{ hits, count: list.length }} components={{ bold: <b className="num" /> }} />{" "}
              <span className="f-note">({pct(hits / list.length)})</span>
            </span>
            <button
              className="fx"
              type="button"
              style={{ marginTop: 0 }}
              onClick={() => {
                setAllOpen((v) => !v);
                setOpen({});
              }}
            >
              {allOpen ? t("streaks:played.collapseAll") : t("streaks:played.expandAll")}
            </button>
          </>
        )}
      </div>
      {matchday === null ? (
        <p className="pm-empty" style={{ marginTop: 18 }}>
          {t("streaks:search.emptyPlayed", { query: query.trim() })}
        </p>
      ) : (
        <div style={{ marginTop: 16, borderTop: "1px solid var(--ink)" }}>
          {matches.map((items) => {
            const r = items[0].result;
            const isOpen = open[r.id] ?? (allOpen || r.id === firstId);
            const h = items.filter((e) => e.hit).length;
            return (
              <div key={r.id} className="pmx">
                <button className="pmx-h" type="button" aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [r.id]: !isOpen }))}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                  <span>
                    <span className="hr-m" style={{ maxWidth: 560 }}>
                      <span>
                        <span className="f-ell">{r.home_team}</span>
                        <Crest team={r.home_team} league={r.league_code} size={22} />
                      </span>
                      <span className="score cond num">
                        {r.home_goals ?? ""}
                        <i>–</i>
                        {r.away_goals ?? ""}
                      </span>
                      <span>
                        <Crest team={r.away_team} league={r.league_code} size={22} />
                        <span className="f-ell">{r.away_team}</span>
                      </span>
                    </span>
                    <span className="hr-d" style={{ maxWidth: 560 }}>
                      {joinParts(several ? leagueName(r.league_code) : null, formatMatchDate(r.date))}
                    </span>
                  </span>
                  <span className="pmx-s">
                    <span>
                      <Trans i18nKey="streaks:played.summaryShort" values={{ hits: h, count: items.length }} components={{ bold: <b className="num" /> }} />
                    </span>
                    <span className="f-qs" aria-hidden="true">
                      {items.map((e, i) => (
                        <span key={i} className={e.hit ? "f-q h" : "f-q m"} />
                      ))}
                    </span>
                  </span>
                </button>
                {isOpen && (
                  <>
                    <Link className="f-note" to={matchPath(r.id)} style={{ display: "block", padding: "0 6px 8px 40px", color: "var(--ink)", fontWeight: 600 }}>
                      {t("streaks:played.seeMatch")}
                    </Link>
                    {items.map((e, i) => {
                      const out = e.hit ? t("streaks:played.continuedShort") : t("streaks:played.brokeShort");
                      return (
                        <div key={`${e.entity}-${e.type.market.slug}-${i}`} className={e.hit ? "px is-y" : "px is-n"}>
                          <span className="pr-mk">
                            <span className={e.hit ? "mk ok" : "mk ko"} role="img" aria-label={out} />
                          </span>
                          {e.kind === "team" ? <Crest team={e.entity} league={e.result.league_code} size={22} /> : <span />}
                          <span>{streakText({ kind: e.kind, name: e.entity }, e.type, e.length, e.context, e.result.league_code)}</span>
                          <span>{out}</span>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

/** ¿Se prolongan? Por mercado, frente a la liga y frente al propio equipo, y
 * por longitud frente a la liga. */
function StudySummary({ rows, data }: { rows: StudyRow[]; data: LeagueStreaks[] }) {
  const { t } = useTranslation();
  const seasons = [...new Set(data.flatMap((d) => d.seasons))].sort().map(formatSeason).join(t("common:listAnd"));
  const leagues = data.map((d) => leagueName(d.league.code)).join(", ");

  const cells = rows.flatMap((r) => LENGTH_BUCKETS.map((b) => r.cells[b]).filter((c): c is StudyCell => c !== null));
  const above = cells.filter((c) => isClear(c) && c.diff > 0).length;
  const below = cells.filter((c) => isClear(c) && c.diff < 0).length;
  const rowClass = (row: StudyRow) => (row.category === ALL_CATEGORIES ? "st-r tot" : "st-r");

  return (
    <section className="vsec" style={{ marginTop: 30 }}>
      <div className="vsec-h">
        <h3 className="cond">{t("streaks:study.title")}</h3>
        <span className="f-note">{t("streaks:study.sub", { min: MIN_LENGTH })}</span>
      </div>
      <p className="f-note" style={{ marginTop: 12, maxWidth: 960 }}>
        <PriorDataTag />
        {t("streaks:study.method", { seasons, leagues, min: MIN_LENGTH, samples: BOOTSTRAP_SAMPLES, minEvents: MIN_CELL_EVENTS })}{" "}
        {t("streaks:study.ownNote", { min: MIN_OWN_SAMPLE })}
      </p>
      {rows.length === 0 ? (
        <EmptyView message={t("streaks:study.empty")} />
      ) : (
        <>
          <p className="lead2" style={{ fontWeight: 600 }}>
            {above === 0 && below === 0
              ? t("streaks:study.verdictNone")
              : below
                ? t("streaks:study.verdictAboveBelow", { above, cells: cells.length, below })
                : t("streaks:study.verdictAbove", { above, cells: cells.length })}
          </p>
          <h4 className="cond" style={{ marginTop: 26, fontSize: 26 }}>
            {t("streaks:study.byMarket")}
          </h4>
          <div className="stt" role="table" aria-label={t("streaks:study.byMarket")} style={{ "--nc": 2 } as CSSProperties}>
            <div className="st-r st-h" role="row">
              <span role="columnheader">{t("streaks:study.market")}</span>
              <span role="columnheader">{t("streaks:study.vsLeague")}</span>
              <span role="columnheader">{t("streaks:study.vsOwn")}</span>
            </div>
            {rows.map((row) => (
              <div key={row.category} className={rowClass(row)} role="row">
                <span role="rowheader">{categoryLabel(row.category)}</span>
                <StudyCellView cell={row.league} />
                <StudyCellView cell={row.own} />
              </div>
            ))}
          </div>
          <h4 className="cond" style={{ marginTop: 34, fontSize: 26 }}>
            {t("streaks:study.byLength")}
          </h4>
          <div className="stt" role="table" aria-label={t("streaks:study.byLength")} style={{ "--nc": 3 } as CSSProperties}>
            <div className="st-r st-h" role="row">
              <span role="columnheader">{t("streaks:study.market")}</span>
              {LENGTH_BUCKETS.map((b) => (
                <span key={b} role="columnheader">
                  {t("streaks:study.bucket", { n: b })}
                </span>
              ))}
            </div>
            {rows.map((row) => (
              <div key={row.category} className={rowClass(row)} role="row">
                <span role="rowheader">{categoryLabel(row.category)}</span>
                {LENGTH_BUCKETS.map((b) => (
                  <StudyCellView key={b} cell={row.cells[b]} />
                ))}
              </div>
            ))}
          </div>
          <p className="rf-leg">
            <i />
            {t("streaks:study.legend")}
          </p>
        </>
      )}
    </section>
  );
}

type TeamSort = "team" | "events" | "rate" | "own";

/** Por equipo: cuántas de sus rachas siguieron, frente a lo habitual en la
 * liga y en el propio equipo. En orden alfabético; equipo, rachas, siguieron
 * y lo habitual del equipo ordenan (otra vez, al revés). */
function TeamsView({ teams, query, onQuery }: { teams: StudyTeam[]; query: string; onQuery: (v: string) => void }) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<{ key: TeamSort; desc: boolean }>({ key: "team", desc: false });
  const byName = (a: StudyTeam, b: StudyTeam) => a.team.localeCompare(b.team, currentLocale());
  const value = (r: StudyTeam) => (sort.key === "events" ? r.events : sort.key === "rate" ? r.rate : (r.own ?? -1));
  const rows = teams
    .filter((r) => matchesSearch(r.team, query))
    .sort((a, b) => {
      const c = sort.key === "team" ? byName(a, b) : value(a) - value(b) || byName(a, b);
      return sort.desc ? -c : c;
    });
  // Lo numérico, de mayor a menor al pulsarlo por primera vez.
  const sortBy = (key: TeamSort) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "team" }));
  const header = (key: TeamSort, label: string) => (
    <span role="columnheader" aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button type="button" className={sort.key === key ? "ts on" : "ts"} aria-pressed={sort.key === key} onClick={() => sortBy(key)}>
        {label}
        {sort.key === key && (sort.desc ? " ▼" : " ▲")}
      </button>
    </span>
  );
  if (teams.length === 0) return <EmptyView message={t("streaks:teams.empty")} />;
  return (
    <>
      <p className="f-note" style={{ marginTop: 26, maxWidth: 900 }}>
        <PriorDataTag />
        {t("streaks:teams.note", { n: LOW_TEAM_EVENTS })}
      </p>
      <div className="ctl" style={{ marginTop: 18 }}>
        <StreakSearch value={query} onChange={onQuery} teamsOnly />
        <span className="f-note">{t("streaks:teams.count", { count: rows.length })}</span>
      </div>
      {rows.length === 0 ? (
        <p className="pm-empty" style={{ marginTop: 18 }}>
          {t("streaks:search.emptyTeams", { query: query.trim() })}
        </p>
      ) : (
        <>
          <div className="bk" role="table" aria-label={t("streaks:teams.caption")}>
            <div className="tt-r bk-h" role="row">
              {header("team", t("streaks:teams.column.team"))}
              {header("events", t("streaks:teams.column.events"))}
              {header("rate", t("streaks:teams.column.rate"))}
              <span role="columnheader">{t("streaks:teams.column.league")}</span>
              {header("own", t("streaks:teams.column.own"))}
            </div>
            {rows.map((r) => (
              <div key={r.teamId} className={r.events < LOW_TEAM_EVENTS ? "tt-r small" : "tt-r"} role="row">
                <span className="bk-l" role="rowheader">
                  <Crest team={r.team} league={r.league} size={24} />
                  <span className="f-ell">{r.team}</span>
                </span>
                <span className="num" role="cell">
                  {formatLocaleNumber(r.events)}
                  {r.events < LOW_TEAM_EVENTS && <span className="f-note"> · {t("streaks:teams.lowSample")}</span>}
                </span>
                <span className="tt-rate" role="cell">
                  <span className="mbar g" aria-hidden="true">
                    <span style={{ width: `${r.rate * 100}%` }} />
                    <i style={{ left: `${r.expected * 100}%` }} />
                  </span>
                  <span className="num">
                    <b>{pct(r.rate)}</b>{" "}
                    <span className="f-note">
                      ({r.hits}/{r.events})
                    </span>
                  </span>
                </span>
                <span className="num" role="cell">
                  {pct(r.expected)}
                </span>
                <span className="num" role="cell">
                  {r.own === null ? "—" : pct(r.own)}
                </span>
              </div>
            ))}
          </div>
          <p className="rf-leg">
            <i />
            {t("streaks:teams.legend", { n: LOW_TEAM_EVENTS })}
          </p>
        </>
      )}
    </>
  );
}

const pp = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}`;

/** Una casilla del estudio: cuántas siguieron frente a lo habitual, con su
 * barra, y la diferencia con su intervalo (en gris si no es clara). */
function StudyCellView({ cell }: { cell: StudyCell | null }) {
  const { t } = useTranslation();
  if (!cell) {
    return (
      <span className="stc" role="cell">
        <span className="f-note" style={{ textAlign: "left" }}>
          —
        </span>
      </span>
    );
  }
  const clear = isClear(cell);
  const diff = { diff: pp(cell.diff), low: pp(cell.low), high: pp(cell.high) };
  return (
    <span className="stc" role="cell">
      <b>{pct(cell.rate)}</b>
      <span>
        {t("streaks:study.versus", { expected: pct(cell.expected) })} · {t("streaks:page.count", { count: cell.events })}
      </span>
      <span className="mbar g" aria-hidden="true">
        <span style={{ width: `${cell.rate * 100}%` }} />
        <i style={{ left: `${cell.expected * 100}%` }} />
      </span>
      <span className={clear ? "dd" : "dd unc"}>{t(clear ? "streaks:study.diff" : "streaks:study.diffUnclear", diff)}</span>
    </span>
  );
}

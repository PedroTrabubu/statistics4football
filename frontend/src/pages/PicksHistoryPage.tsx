import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { useKeepInView } from "../lib/useKeepInView";
import {
  getLeagueCornerDuels,
  getLeagueMatchdays,
  getLeagueResults,
  getLeagueSeasons,
  getLeagueUpcoming,
  getLeagues,
  getMatches,
} from "../api/client";
import type { Match, MatchdayInfo, MatchPicksResponse, MatchResult } from "../api/types";
import { HitRateLink } from "../components/HitRateLink";
import { LeagueSwitch } from "../components/LeagueSwitch";
import { DayFilter, FilterBar, FilterGroup, ListRow } from "../components/s4f/Filters";
import { PageHero } from "../components/PageHero";
import { PickCard } from "../components/picks/PickCard";
import { Corner } from "../components/s4f/Corner";
import { EmptyView, ErrorView, LoadingView } from "../components/StatusView";
import type { DuelForecast } from "../lib/cornerDuel";
import { formatDateRange, formatSeason, joinParts, parseApiDate, withPercent } from "../lib/format";
import { defaultLeagueCode, leagueParam, parseLeagueParam, useSelectedLeagueCode } from "../lib/leagues";
import { useMatchPicks } from "../lib/matchPick";
import { nextPendingMatchday } from "../lib/matchdays";
import {
  agreesWithDuel,
  strengthKey,
  strengthLabel,
  summarizePicks,
  upcomingPicks,
  type MatchPicksResult,
  type PickResult,
  type PicksSummary,
  type ProbablePick,
  type Strength,
} from "../lib/patterns";
import { QUERY, STRENGTH_PARAMS, fromParam } from "../lib/routes";
import { DAYS_AHEAD, dayKey, upcomingDays } from "../lib/streaks";
import { useApi } from "../lib/useApi";
import { usePlayedPicks, type SeasonData } from "../lib/usePlayedPicks";
import "../styles/s4f-picks.css";

const STRENGTHS: Strength[] = ["alta", "media", "baja"];
const P = "picks:probablePage.";
const pct = (x: number | null) => (x === null ? "—" : withPercent(String(Math.round(x * 100))));

/** Sin pestañas: se recorren las jornadas como en Partidos. La próxima enseña
 * los picks por jugar; las anteriores, los jugados y si se cumplieron. El
 * resumen y la tabla por equipo están en Aciertos (05 Picks y 01 Equipos). */
type View = "proxima" | "jornadas";

/** Puntos del acierto sobre lo habitual en la liga, redondeados (null sin dato). */
function edgeOf(s: Pick<PicksSummary, "rate" | "expected">): number | null {
  return s.rate !== null && s.expected !== null ? Math.round((s.rate - s.expected) * 100) : null;
}

/** "+5", "−3" o "0". */
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

function Chev({ open }: { open: boolean }) {
  return (
    <svg className={open ? "chev up" : "chev"} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ alignSelf: "center", marginLeft: "auto" }}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

const Arrow = ({ back }: { back?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={back ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
  </svg>
);

/** Picks muy probables de una liga (frontend/DESIGN.md §5): los de la próxima
 * jornada (los mismos que en la ficha de cada partido) y, de las jornadas
 * jugadas, si se cumplieron; el resumen por temporada y la tabla por equipo.
 * Liga, temporada, vista, jornada, día y fuerza van en la URL. */
export function PicksHistoryPage() {
  const { t } = useTranslation();
  const { data: leagues } = useApi(() => getLeagues(), []);
  const [storedCode, setStoredCode] = useSelectedLeagueCode();
  const [params, setParams] = useSearchParams();
  const setParam = (changes: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );

  // Sin "todas las ligas": cada liga se comprueba con su propio historial. La
  // del enlace manda; si no hay, la elegida en el resto de la web (o la del
  // idioma si allí se eligieron todas).
  const fromUrl = leagues ? parseLeagueParam(params.get(QUERY.league), leagues) : undefined;
  const leagueCode = fromUrl ?? storedCode ?? defaultLeagueCode();
  const league = leagues?.find((l) => l.code === leagueCode);
  useEffect(() => {
    if (!league) return;
    if (storedCode !== league.code) setStoredCode(league.code);
    if (params.get(QUERY.league) !== leagueParam(league)) setParam({ [QUERY.league]: leagueParam(league) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [league, storedCode, params]);
  const changeLeague = (code: string | null) => {
    const next = leagues?.find((l) => l.code === code);
    if (!next) return;
    setStoredCode(next.code);
    setParam({ [QUERY.league]: leagueParam(next), [QUERY.season]: null, [QUERY.matchday]: null });
  };

  const { data: seasons } = useApi(() => (league ? getLeagueSeasons(league.id) : Promise.resolve(null)), [league?.id]);
  const seasonParam = params.get(QUERY.season);
  const season = seasons?.length ? (seasonParam && seasons.includes(seasonParam) ? seasonParam : seasons[0]) : null;
  const previous = seasons && season ? (seasons[seasons.indexOf(season) + 1] ?? null) : null;

  // Los patrones de cada partido salen de su temporada y la anterior, como en su ficha.
  const data = useApi<SeasonData | null>(
    () =>
      league && season
        ? Promise.all([
            getLeagueResults(league.id, season),
            previous ? getLeagueResults(league.id, previous) : Promise.resolve([] as MatchResult[]),
          ]).then(([played, before]) => ({
            key: `${league.id}|${season}`,
            played,
            history: [...played, ...before],
          }))
        : Promise.resolve(null),
    [league?.id, season, previous],
  );
  const current = data.data && league && data.data.key === `${league.id}|${season}` ? data.data : null;
  const check = usePlayedPicks(current);


  // Proxima jornada: la que Partidos abre por defecto, con sus partidos pendientes.
  const { data: nextInfo, loading: nextLoading } = useApi(() => (league ? getLeagueMatchdays(league.id) : Promise.resolve(null)), [league?.id]);
  const nextSeason = nextInfo?.season ?? null;
  const nextMatchday = useMemo(() => (nextInfo ? nextPendingMatchday(nextInfo) : null), [nextInfo]);
  const nextKey = league && nextSeason ? `${league.id}|${nextSeason}` : null;
  const nextMatches = useApi(
    () =>
      league && nextSeason && nextMatchday !== null
        ? getMatches({ league_id: league.id, season: nextSeason, matchday: nextMatchday, limit: 50 })
        : Promise.resolve(null),
    [league?.id, nextSeason, nextMatchday],
  );
  // Sus picks salen de la temporada de la jornada y la anterior, como en cada
  // ficha. Si es la temporada elegida abajo, se aprovecha lo ya cargado.
  const nextHistoryApi = useApi(() => {
    if (!league || !nextSeason || !nextKey || !seasons || !current || current.key === nextKey) {
      return Promise.resolve(null);
    }
    const i = seasons.indexOf(nextSeason);
    const prev = i >= 0 ? seasons[i + 1] : seasons[0];
    return Promise.all([
      i >= 0 ? getLeagueResults(league.id, nextSeason) : Promise.resolve([] as MatchResult[]),
      prev ? getLeagueResults(league.id, prev) : Promise.resolve([] as MatchResult[]),
    ]).then(([played, before]) => ({ key: nextKey, history: [...played, ...before] }));
  }, [nextKey, current?.key, seasons?.join()]);
  const nextHistory =
    current && current.key === nextKey ? current.history : nextHistoryApi.data?.key === nextKey ? nextHistoryApi.data.history : null;
  const jornadaList = nextMatches.data?.every((m) => m.league_id === league?.id) ? nextMatches.data : null;
  // Y los de los proximos dias, como en Rachas, aunque sean de la jornada
  // siguiente: asi cada dia tiene todos sus partidos. Solo los de la
  // temporada de la jornada, que es la del historial cargado. Si fallan, la
  // jornada sola.
  const week = useApi(() => (league ? getLeagueUpcoming(league.id, DAYS_AHEAD) : Promise.resolve(null)), [league?.id]);
  const weekList = useMemo(
    () =>
      week.data?.every((m) => m.league_id === league?.id) ? week.data.filter((m) => m.season === nextSeason) : week.error ? [] : null,
    [week.data, week.error, league?.id, nextSeason],
  );
  const nextList = useMemo(() => {
    if (!jornadaList || !weekList) return null;
    const byId = new Map<number, Match>();
    for (const m of [...jornadaList, ...weekList]) byId.set(m.id, m);
    return [...byId.values()];
  }, [jornadaList, weekList]);
  const upcoming = useMemo(() => (nextList && nextHistory ? upcomingPicks(nextList, nextHistory) : null), [nextList, nextHistory]);
  // El pick del partido de toda la jornada (por jugar y ya jugados) en una sola petición, en cuanto se saben sus
  // partidos: sin esperar al historial ni a calcular las tarjetas.
  const nextMatchPicks = useMatchPicks(nextList);
  // Los partidos de esa jornada que ya se han jugado, con sus picks comprobados:
  // van debajo de los pendientes (salen de la temporada cargada si es la de la jornada).
  const playedNext = useMemo(
    () =>
      check.results && current && current.key === nextKey && nextMatchday !== null
        ? check.results.filter((r) => r.match.matchday === nextMatchday)
        : null,
    [check.results, current, nextKey, nextMatchday],
  );
  // Duelo de córners de cada partido, ya guardado en el backend: el de la
  // temporada elegida (jornadas) y el de la de la próxima jornada.
  const seasonDuels = useApi(() => (league && season ? getLeagueCornerDuels(league.id, season) : Promise.resolve(null)), [league?.id, season]);
  const nextDuelsApi = useApi(
    () => (league && nextSeason && nextSeason !== season ? getLeagueCornerDuels(league.id, nextSeason) : Promise.resolve(null)),
    [league?.id, nextSeason, season],
  );
  const nextDuels = nextSeason === season ? seasonDuels.data : nextDuelsApi.data;

  const jornada = Number(params.get(QUERY.matchday)) || null;
  const fuerzaParam = fromParam(STRENGTH_PARAMS, params.get(QUERY.strength));
  const strength = STRENGTHS.includes(fuerzaParam as Strength) ? (fuerzaParam as Strength) : null;
  const onStrength = (level: Strength | null) => setParam({ [QUERY.strength]: level && STRENGTH_PARAMS[level] });
  // ?day=2026-10-24: uno de los proximos dias; cualquier otro, todos.
  const days = useMemo(() => upcomingDays(), []);
  const diaParam = params.get(QUERY.day);
  const day = diaParam && days.includes(diaParam) ? diaParam : null;

  // Jornadas: las jugadas de la temporada elegida y, si es la de la próxima
  // jornada, también esa (aunque aún no tenga nada jugado). La de la URL o, sin
  // ella, la próxima; si no hay próxima, la última jugada.
  const playedResults = current ? check.results : null;
  const withNext = nextMatchday !== null && season !== null && season === nextSeason;
  const matchdays = useMemo(() => {
    const set = new Set((playedResults ?? []).map((r) => r.match.matchday ?? 0));
    if (withNext && nextMatchday !== null) set.add(nextMatchday);
    return [...set].sort((a, b) => a - b);
  }, [playedResults, withNext, nextMatchday]);
  const matchday =
    jornada !== null && matchdays.includes(jornada) ? jornada : withNext ? nextMatchday : (matchdays[matchdays.length - 1] ?? null);
  const view: View = withNext && matchday === nextMatchday ? "proxima" : "jornadas";
  // Sin jornada en la URL, se espera a saber cuál es la próxima (no se salta de la última jugada a ella).
  const deciding = jornada === null && nextLoading;
  const nextRange = withNext ? (nextInfo?.matchdays.find((m) => m.matchday === nextMatchday) ?? null) : null;

  const history = view !== "proxima" && !deciding;
  const shown = check;
  const shownError = data.error;
  const showNext = !deciding && view === "proxima" && nextMatchday !== null;
  const showPlayed = history && !!shown.results && shown.results.length > 0 && !!season && view === "jornadas" && !!playedResults && matchday !== null;
  // La jornada (‹ › y su rejilla), al principio de la barra de cada vista.
  const nav =
    !deciding && matchday !== null && season ? (
      <JornadaNav
        results={playedResults}
        matchdays={matchdays}
        matchday={matchday}
        season={season}
        next={withNext && nextMatchday !== null && nextRange ? { matchday: nextMatchday, start: nextRange.start, end: nextRange.end } : null}
        onMatchday={(m) => setParam({ [QUERY.matchday]: m === nextMatchday && withNext ? null : String(m) })}
      />
    ) : null;
  // A la derecha de la fila de la lista: el acierto de la temporada → Aciertos.
  const hitLink = <HitRateLink section="probablePicks" league={leagueCode} season={season} />;

  return (
    <div>
      <PageHero title={t("nav:probablePicks")} bare />

      <LeagueSwitch
        leagues={leagues}
        value={leagueCode}
        onChange={changeLeague}
        aside={
          seasons && season ? (
            <select
              className="fld"
              aria-label={t(`${P}season`)}
              value={season}
              onChange={(e) => setParam({ [QUERY.season]: e.target.value === seasons[0] ? null : e.target.value, [QUERY.matchday]: null })}
            >
              {seasons.map((s) => (
                <option key={s} value={s}>
                  {formatSeason(s)}
                </option>
              ))}
            </select>
          ) : undefined
        }
      />

      <div aria-hidden="true" style={{ height: 20 }} />
      {/* Cada vista pinta la barra común con sus filtros (jornada, día, fuerza) y la fila de la lista con el enlace a
          Aciertos; mientras carga o sin datos, solo la jornada y el enlace. */}
      {!showNext && !showPlayed && (
        <>
          {nav && <FilterBar>{nav}</FilterBar>}
          <ListRow end={hitLink} />
        </>
      )}

      {deciding && <LoadingView label={t(`${P}searchingNext`)} />}
      {showNext && nextMatchday !== null && (
        <NextMatchday
          nav={nav}
          link={hitLink}
          matchday={nextMatchday}
          info={nextInfo?.matchdays.find((m) => m.matchday === nextMatchday) ?? null}
          upcoming={upcoming}
          played={playedNext}
          matchPickData={nextMatchPicks}
          duels={nextDuels}
          error={nextMatches.error ?? nextHistoryApi.error}
          history={nextHistory}
          strength={strength}
          onStrength={onStrength}
          days={days}
          day={day}
          onDay={(d) => setParam({ [QUERY.day]: d })}
        />
      )}

      {history && !previous && seasons && (
        <p className="f-note" style={{ marginTop: 22 }}>
          {t(`${P}firstSeason`)}
        </p>
      )}
      {history && shownError && <ErrorView message={t("common:error.api", { error: shownError })} />}
      {history && !shownError && !shown.results && (
        <LoadingView
          label={
            shown.total
              ? t(`${P}checking`, { done: shown.done, total: shown.total })
              : t("common:loading.matches")
          }
        />
      )}
      {history && shown.results && shown.results.length === 0 && <EmptyView message={t(`${P}noPlayed`)} />}
      {history && shown.results && shown.results.length > 0 && season && (
        <>
          {showPlayed && playedResults && matchday !== null && (
            <MatchdayResults
              key={current?.key}
              nav={nav}
              link={hitLink}
              results={playedResults}
              duels={seasonDuels.data}
              matchday={matchday}
              strength={strength}
              onStrength={onStrength}
            />
          )}
        </>
      )}

      <p className="f-note" style={{ marginTop: 48, maxWidth: 900 }}>
        {t("picks:probable.disclaimer")}
      </p>
    </div>
  );
}

function strengthCounts(picks: ProbablePick[]): Record<Strength, number> {
  return {
    alta: picks.filter((p) => p.strength === "alta").length,
    media: picks.filter((p) => p.strength === "media").length,
    baja: picks.filter((p) => p.strength === "baja").length,
  };
}

/** Fuerza: Todas · Alta · Media · Baja, con los picks de cada una. */
function StrengthSeg({
  counts,
  value,
  onChange,
}: {
  counts: Record<Strength, number>;
  value: Strength | null;
  onChange: (strength: Strength | null) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="dseg sseg" role="group" aria-label={t(`${P}strengthLabel`)}>
      {[null, ...STRENGTHS].map((level) => {
        const n = level === null ? counts.alta + counts.media + counts.baja : counts[level];
        const on = value === level;
        const off = level !== null && n === 0;
        return (
          <button
            key={level ?? "todas"}
            type="button"
            className={on ? "on" : off ? "off" : undefined}
            aria-pressed={on}
            aria-disabled={off}
            onClick={() => !off && onChange(level)}
          >
            {level && (
              <span className={`str-m ${level}`}>
                <span className="str-bars" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </span>
            )}
            {level === null ? t(`${P}strengthAll`) : strengthLabel(level, true)}
            <span className="num">{n}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Los partidos pendientes de la proxima jornada (y de los proximos dias)
 * con sus picks, todos o los de un dia. */
function NextMatchday({
  nav,
  link,
  matchday,
  info,
  upcoming,
  played,
  matchPickData,
  duels,
  error,
  history,
  strength,
  onStrength,
  days,
  day,
  onDay,
}: {
  /** La jornada, al principio de la barra. */
  nav: ReactNode;
  /** El enlace a Aciertos, a la derecha de la fila de la lista. */
  link: ReactNode;
  matchday: number;
  info: MatchdayInfo | null;
  upcoming: { match: Match; picks: ProbablePick[]; duelPicks: ProbablePick[] }[] | null;
  /** El pick del partido de la jornada, jugados incluidos (`undefined` mientras llega). */
  matchPickData: MatchPicksResponse | null | undefined;
  /** Los de la jornada ya jugados, con sus picks comprobados (null si no están cargados). */
  played: MatchPicksResult[] | null;
  /** El duelo de córners guardado de cada partido (null mientras carga). */
  duels: Map<number, DuelForecast> | null;
  error: string | null;
  history: MatchResult[] | null;
  /** Solo los picks de esa fuerza (null: todos). */
  strength: Strength | null;
  onStrength: (strength: Strength | null) => void;
  /** Días desde hoy (upcomingDays) y el elegido (null: todos). */
  days: string[];
  day: string | null;
  onDay: (day: string | null) => void;
}) {
  const { t } = useTranslation();
  const dayOf = (m: { date: string }) => dayKey(parseApiDate(m.date));
  const perDay = new Map<string, number>();
  for (const m of [...(upcoming ?? []).map((u) => u.match), ...(played ?? []).map((r) => r.match)]) {
    const key = dayOf(m);
    perDay.set(key, (perDay.get(key) ?? 0) + 1);
  }
  const ofDay = (upcoming ?? []).filter((u) => day === null || dayOf(u.match) === day);
  const picks = ofDay.flatMap((u) => u.picks);
  const counts = strengthCounts(picks);
  const visible = ofDay.filter((u) => strength === null || u.picks.some((p) => p.strength === strength));
  const hidden = ofDay.length - visible.length;
  // Los ya jugados, debajo: del día elegido y, con un filtro de fuerza, solo con esos picks (como en Jornadas jugadas).
  const keep = (r: PickResult) => strength === null || r.pick.strength === strength;
  const playedRows = (played ?? [])
    .filter((r) => day === null || dayOf(r.match) === day)
    .sort((a, b) => a.match.date.localeCompare(b.match.date))
    .map((r) => ({
      ...r,
      picks: r.picks.filter(keep),
      duelPicks: r.duelPicks.filter((d) => keep(d) && agreesWithDuel(d.pick, duels?.get(r.match.id))),
    }))
    .filter((r) => strength === null || r.picks.length > 0);
  const total = (upcoming?.length ?? 0) + (played?.length ?? 0);

  // Con los partidos de los proximos dias puede entrar la jornada siguiente.
  const matchdays = [...new Set((upcoming ?? []).map((u) => u.match.matchday ?? matchday))].sort((a, b) => a - b);
  const dates = (upcoming ?? []).map((u) => u.match.date).sort();
  const several = matchdays.length > 1;
  const matchCount = (n: number) => t(`${P}matchCount`, { count: n });
  const range = several && dates.length > 0 ? formatDateRange(dates[0], dates[dates.length - 1]) : info ? formatDateRange(info.start, info.end) : null;

  const ready = !error && upcoming !== null && upcoming.length > 0;
  const shownPicks = strength === null ? counts.alta + counts.media + counts.baja : counts[strength];

  return (
    <>
      {/* Barra común: jornada, día y fuerza (con cuántos picks hay de cada una). */}
      <FilterBar>
        {nav}
        <DayFilter
          days={days}
          value={day}
          onChange={onDay}
          counts={upcoming ? Object.fromEntries(perDay) : null}
          countLabel={matchCount}
          allTitle={upcoming ? matchCount(total) : undefined}
        />
        {ready && (
          <FilterGroup label={t(`${P}strengthLabel`)}>
            <StrengthSeg counts={counts} value={strength} onChange={onStrength} />
          </FilterGroup>
        )}
      </FilterBar>
      {/* Fila de la lista: qué jornadas entran, cuántos partidos y picks por jugar, y el enlace a Aciertos. */}
      <ListRow end={link}>
        {several && (
          <span>{joinParts(t(`${P}nextTitleSeveral`, { list: matchdays.slice(0, -1).join(", "), last: matchdays[matchdays.length - 1] }), range)}</span>
        )}
        {ready && (
          <span>
            <Trans
              i18nKey={`${P}listNext`}
              values={{ matches: matchCount(visible.length), picks: t(`${P}pickCount`, { count: shownPicks }) }}
              components={{ bold: <b /> }}
            />
          </span>
        )}
        {ready && strength !== null && hidden > 0 && <span>{t(`${P}hiddenNext.${strengthKey(strength)}`, { count: hidden })}</span>}
      </ListRow>

      {error ? (
        <ErrorView message={t("common:error.api", { error })} />
      ) : upcoming === null ? (
        <LoadingView label={t(`${P}calculatingNext`)} />
      ) : upcoming.length === 0 ? (
        <EmptyView message={t(`${P}noPendingMatches`)} />
      ) : (
        <>
          {ofDay.length === 0 ? (
            <p className="pm-empty">{t(`${P}noMatchesDay`)}</p>
          ) : (
            <div className="pm-grid">
              {visible.map(({ match, picks: matchPicks, duelPicks }) => (
                <PickCard
                  key={match.id}
                  match={match}
                  results={matchPicks.map((pick) => ({ pick }))}
                  duel={duels?.get(match.id) ?? null}
                  duelPicks={duelPicks.map((pick) => ({ pick }))}
                  history={history}
                  strength={strength}
                  matchPicks={matchPickData}
                />
              ))}
            </div>
          )}
        </>
      )}
      {upcoming !== null && playedRows.length > 0 && (
        <>
          <div className="pa-g" style={{ marginTop: 44 }}>
            <h3 className="cond">{t(`${P}playedTitle`)}</h3>
            <span className="f-note">{t(`${P}playedNote`, { count: playedRows.length })}</span>
          </div>
          <div className="pm-grid">
            {playedRows.map(({ match, picks: matchPicks, duelPicks }) => (
              <PickCard
                key={match.id}
                match={match}
                results={matchPicks}
                duel={duels?.get(match.id) ?? null}
                duelPicks={duelPicks}
                strength={strength}
                matchPicks={matchPickData}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** La jornada elegida, al principio de la barra: flechas y el botón que abre
 * todas las jornadas jugadas con su acierto (lo acertado de la elegida va en
 * la fila de la lista). */
function JornadaNav({
  results,
  matchdays,
  matchday,
  season,
  next,
  onMatchday,
}: {
  /** Los picks jugados de la temporada (null mientras se comprueban). */
  results: MatchPicksResult[] | null;
  matchdays: number[];
  matchday: number;
  season: string;
  /** La próxima jornada (por jugar), la última de la lista; null si no la hay en esta temporada. */
  next: { matchday: number; start: string; end: string } | null;
  onMatchday: (matchday: number) => void;
}) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const kmenu = useRef<HTMLDivElement>(null);
  useKeepInView(kmenu, menu);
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
  const index = matchdays.indexOf(matchday);
  const ofMatchday = (m: number) => (results ?? []).filter((r) => (r.match.matchday ?? 0) === m);
  const isNext = (m: number) => next !== null && m === next.matchday;
  const range = (m: number) => {
    if (next && isNext(m)) return formatDateRange(next.start, next.end);
    const ds = ofMatchday(m)
      .map((r) => r.match.date)
      .sort();
    return ds.length ? formatDateRange(ds[0], ds[ds.length - 1]) : "";
  };
  const go = (m: number | undefined) => {
    if (m === undefined) return;
    onMatchday(m);
    setMenu(false);
  };
  return (
    <div ref={menuRef} style={{ position: "relative", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px" }}>
      <div role="group" aria-label={t("matches:browser.matchday")} style={{ display: "inline-flex", alignItems: "stretch", border: "1px solid var(--line)", borderRadius: 4 }}>
        <button className={index > 0 ? "stp" : "stp dis"} type="button" aria-label={t("matches:browser.previous")} disabled={index <= 0} onClick={() => go(matchdays[index - 1])}>
          <Arrow back />
        </button>
        <button className="jbtn" type="button" style={{ minWidth: 210 }} aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
          <span className="cond num" style={{ fontSize: 26, lineHeight: 1 }}>
            {t("common:matchday", { n: matchday })}
          </span>
          <span style={{ fontSize: 14, fontWeight: 600, color: "var(--muted)" }}>{range(matchday)}</span>
          <Chev open={menu} />
        </button>
        <button
          className={index < matchdays.length - 1 ? "stp" : "stp dis"}
          type="button"
          aria-label={t("matches:browser.next")}
          disabled={index >= matchdays.length - 1}
          onClick={() => go(matchdays[index + 1])}
        >
          <Arrow />
        </button>
      </div>
      {menu && (
        <div ref={kmenu} className="kmenu" role="dialog" aria-label={t("matches:browser.choose")} style={{ minWidth: 0, right: 0, left: "auto", padding: 14 }}>
          <p style={{ paddingBottom: 10, fontSize: 13, fontWeight: 700, color: "var(--muted)" }}>{t(`${P}jornada.menuHead`, { season: formatSeason(season) })}</p>
          <div className="jgrid" style={{ gridTemplateColumns: "repeat(6, 44px)" }}>
            {matchdays.map((m) => {
              const s = summarizePicks(ofMatchday(m).flatMap((r) => r.picks));
              const where = joinParts(t("common:matchday", { n: m }), range(m));
              const label = isNext(m)
                ? t(`${P}jornada.cellPending`, { label: where })
                : t(`${P}jornada.cellLabel`, { label: where, hits: s.hits, total: s.total, pct: pct(s.rate ?? 0) });
              return (
                <button
                  key={m}
                  className={`jc ${isNext(m) ? "pend cur" : "done"}${m === matchday ? " on" : ""}`}
                  type="button"
                  aria-current={m === matchday}
                  aria-label={label}
                  title={label}
                  onClick={() => go(m)}
                  style={{ "--w": isNext(m) ? "0" : (s.rate ?? 0).toFixed(2) } as CSSProperties}
                >
                  {m}
                </button>
              );
            })}
          </div>
          <p style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", paddingTop: 12, fontSize: 12, color: "var(--muted)" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span aria-hidden="true" style={{ width: 16, height: 3, borderRadius: 2, background: "var(--ink)" }} />
              {t(`${P}jornada.menuLegend`)}
            </span>
            {next && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--hit)" }} />
                {t(`${P}jornada.menuNext`)}
              </span>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

/** Una jornada jugada: la fuerza, lo acertado y sus partidos con los picks y
 * si se cumplieron. */
function MatchdayResults({
  nav,
  link,
  results,
  duels,
  matchday,
  strength,
  onStrength,
}: {
  /** La jornada, al principio de la barra. */
  nav: ReactNode;
  /** El enlace a Aciertos, a la derecha de la fila de la lista. */
  link: ReactNode;
  results: MatchPicksResult[];
  /** El duelo de córners guardado de cada partido (null mientras carga). */
  duels: Map<number, DuelForecast> | null;
  matchday: number;
  /** Solo los picks de esa fuerza (null: todos). */
  strength: Strength | null;
  onStrength: (strength: Strength | null) => void;
}) {
  const { t } = useTranslation();
  const all = results.filter((r) => (r.match.matchday ?? 0) === matchday).sort((a, b) => a.match.date.localeCompare(b.match.date));
  // Con un filtro de fuerza, cada partido solo con esos picks; fuera los que no tienen ninguno.
  const keep = (r: PickResult) => strength === null || r.pick.strength === strength;
  const filtered = all.map((r) => ({
    ...r,
    picks: r.picks.filter(keep),
    // Del duelo, solo los que su modelo no contradice: los mismos que en la tarjeta.
    duelPicks: r.duelPicks.filter((d) => keep(d) && agreesWithDuel(d.pick, duels?.get(r.match.id))),
  }));
  const rows = strength === null ? filtered : filtered.filter((r) => r.picks.length > 0);
  const hidden = all.length - rows.length;
  const visibleIds = new Set(rows.map((r) => r.match.id));
  const pickOfMatch = useMatchPicks(all.map((r) => r.match));

  return (
    <>
      <FilterBar>
        {nav}
        <FilterGroup label={t(`${P}strengthLabel`)}>
          <StrengthSeg counts={strengthCounts(all.flatMap((r) => r.picks.map((p) => p.pick)))} value={strength} onChange={onStrength} />
        </FilterGroup>
      </FilterBar>
      {/* Fila de la lista: el aviso de la fuerza y el enlace a Aciertos (lo acertado va en el resumen de debajo). */}
      <ListRow end={link}>
        {strength !== null && hidden > 0 && <span>{t(`${P}hiddenMatchday.${strengthKey(strength)}`, { count: hidden })}</span>}
      </ListRow>
      <MatchdaySummary matchday={matchday} duels={duels} picks={rows.flatMap((r) => r.picks)} rows={rows} />
      <div className="pm-grid">
        {all
          .filter((r) => visibleIds.has(r.match.id))
          .map(({ match, picks, duelPicks }) => (
            <PickCard
              key={match.id}
              match={match}
              results={picks}
              duel={duels?.get(match.id) ?? null}
              duelPicks={duelPicks}
              strength={strength}
              matchPicks={pickOfMatch}
            />
          ))}
      </div>
    </>
  );
}

/** Lo que se acertó en la jornada: total (con su córner), por fuerza frente a
 * la liga, y el duelo de córners. */
function MatchdaySummary({
  matchday,
  duels: forecasts,
  picks,
  rows,
}: {
  matchday: number;
  duels: Map<number, DuelForecast> | null;
  picks: PickResult[];
  rows: MatchPicksResult[];
}) {
  const { t } = useTranslation();
  const total = summarizePicks(picks);
  // Duelo de córners: el resultado más probable del modelo y los picks del duelo.
  const duels = rows.flatMap(({ match }) => {
    const duel = forecasts?.get(match.id);
    const h = match.home_stats?.corners;
    const a = match.away_stats?.corners;
    if (!duel || h == null || a == null) return [];
    const best = duel.home >= duel.draw && duel.home >= duel.away ? 0 : duel.away >= duel.draw ? 2 : 1;
    return [best === (h > a ? 0 : h === a ? 1 : 2)];
  });
  const duelHits = duels.filter(Boolean).length;
  const duelPicks = summarizePicks(rows.flatMap((r) => r.duelPicks));
  if (total.total === 0 || total.rate === null) return null;
  const edge = edgeOf(total);
  const rate = Math.round(total.rate * 100);
  const levels = STRENGTHS.map((level) => [level, summarizePicks(picks.filter((r) => r.pick.strength === level))] as const).filter(
    ([, sum]) => sum.total > 0,
  );
  const b = <b className="num" />;
  return (
    <div className="js">
      <div className="js-big">
        <Corner pct={rate} size={76} />
        <span>
          <b className="cond num">
            {rate}
            <span style={{ fontSize: "0.5em" }}>{withPercent("")}</span>
          </b>
          <span style={{ display: "block", marginTop: 6, fontSize: 14 }}>
            <Trans i18nKey={`${P}matchdayHeadShort`} values={{ n: matchday, hits: total.hits, total: total.total }} components={{ bold: b }} />
          </span>
        </span>
      </div>
      <div className="js-lv">
        {levels.map(([level, sum]) => {
          const mark = sum.expected === null ? null : Math.round(sum.expected * 100);
          const e = edgeOf(sum);
          return (
            <span
              key={level}
              className="js-l"
              title={t(`${P}levelTitle`, { label: strengthLabel(level), hits: sum.hits, total: sum.total, pct: pct(sum.rate), league: pct(sum.expected) })}
            >
              <span>
                <span className={`str-m ${level}`}>
                  <span className="str-bars" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  {strengthLabel(level)}
                </span>
                <span className="f-note num">{t(`${P}hitsOf`, { hits: sum.hits, total: sum.total })}</span>
              </span>
              <b className="cond num">{pct(sum.rate)}</b>
              <span className="mbar g" aria-hidden="true">
                <span style={{ width: `${(sum.rate ?? 0) * 100}%` }} />
                {mark !== null && <i style={{ left: `${mark}%` }} />}
              </span>
              {mark !== null && e !== null && (
                <span className="f-note num">{t(`${P}levelLeague`, { pct: withPercent(String(mark)), edge: signed(e) })}</span>
              )}
            </span>
          );
        })}
      </div>
      <div className="js-foot">
        <span>
          <Trans i18nKey={`${P}leagueExpectedBold`} values={{ pct: pct(total.expected) }} components={{ bold: b }} />
          {edge === null ? "." : edge > 0 ? t(`${P}edgeMore`, { count: edge }) : edge < 0 ? t(`${P}edgeLess`, { count: -edge }) : t(`${P}edgeSame`)}
          {total.undecided > 0 && ` ${t(`${P}undecidedPending`, { count: total.undecided })}`}
        </span>
        {duels.length > 0 && (
          <span>
            <Trans
              i18nKey={duelPicks.total > 0 ? `${P}duelSummaryPicks` : `${P}duelSummary`}
              values={{
                hits: duelHits,
                count: duels.length,
                pct: pct(duelHits / duels.length),
                pickHits: duelPicks.hits,
                pickTotal: duelPicks.total,
                pickPct: pct(duelPicks.rate),
              }}
              components={{ bold: <b />, score: b, picks: b }}
            />
          </span>
        )}
      </div>
    </div>
  );
}

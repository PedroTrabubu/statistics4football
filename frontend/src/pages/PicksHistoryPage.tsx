import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import {
  getLeagueCornerDuels,
  getLeagueMatchdays,
  getLeagueResults,
  getLeagueSeasons,
  getLeagueUpcoming,
  getLeagues,
  getMatchPickSummary,
  getMatches,
} from "../api/client";
import type { Match, MatchdayInfo, MatchPickSummary, MatchResult } from "../api/types";
import { LeagueSwitch } from "../components/LeagueSwitch";
import { PageHero } from "../components/PageHero";
import { PickCard } from "../components/picks/PickCard";
import { MatchPickSeasons, PredictabilityPlot, SeasonSummary, TeamRanking } from "../components/picks/PicksSeason";
import { Corner } from "../components/s4f/Corner";
import { EmptyView, ErrorView, LoadingView } from "../components/StatusView";
import type { DuelForecast } from "../lib/cornerDuel";
import { formatDateRange, formatSeason, joinParts, parseApiDate, withPercent } from "../lib/format";
import { defaultLeagueCode, leagueName, leagueParam, parseLeagueParam, useSelectedLeagueCode } from "../lib/leagues";
import { matchPickTotals, useMatchPicks } from "../lib/matchPick";
import { nextPendingMatchday } from "../lib/matchdays";
import {
  agreesWithDuel,
  strengthKey,
  strengthLabel,
  summarizeByStrength,
  summarizePicks,
  upcomingPicks,
  type MatchPicksResult,
  type PickResult,
  type PicksSummary,
  type ProbablePick,
  type Strength,
} from "../lib/patterns";
import { ALL_PARAM, PROBABLE_PICKS_VIEW_PARAMS, QUERY, STRENGTH_PARAMS, fromParam } from "../lib/routes";
import { DAYS_AHEAD, dayKey, dayLabel, upcomingDays } from "../lib/streaks";
import { useApi } from "../lib/useApi";
import { usePlayedPicks, usePlayedPicksMany, type SeasonData } from "../lib/usePlayedPicks";
import "../styles/s4f-picks.css";

const STRENGTHS: Strength[] = ["alta", "media", "baja"];
const P = "picks:probablePage.";
const pct = (x: number | null) => (x === null ? "—" : withPercent(String(Math.round(x * 100))));

type View = "proxima" | "jornadas" | "resumen" | "equipos";

/** ?season=all: el resumen y la tabla por equipo de todas las temporadas. */
const ALL_SEASONS = ALL_PARAM;

/** Sus textos, en picks:probablePage.view.<clave>.label. */
const VIEWS: { key: View; text: string }[] = [
  { key: "proxima", text: "next" },
  { key: "jornadas", text: "played" },
  { key: "resumen", text: "summary" },
  { key: "equipos", text: "teams" },
];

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
  const wantsAll = seasonParam === ALL_SEASONS;
  // Con "todas", la temporada suelta es la actual (jornadas y proxima jornada).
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

  // Todas las temporadas: cada una con la anterior como historial, como en su
  // ficha, y cada una con su cache (las ya abiertas no se recalculan).
  const allData = useApi<SeasonData[] | null>(
    () =>
      league && seasons && wantsAll
        ? Promise.all(seasons.map((s) => getLeagueResults(league.id, s))).then((results) =>
            seasons.map((s, i) => ({
              key: `${league.id}|${s}`,
              played: results[i],
              history: [...results[i], ...(results[i + 1] ?? [])],
            })),
          )
        : Promise.resolve(null),
    [league?.id, seasons?.join(), wantsAll],
  );
  const allCheck = usePlayedPicksMany(allData.data && league && allData.data[0]?.key.startsWith(`${league.id}|`) ? allData.data : null);

  // Acierto del pick del partido por temporada: la cabecera y el resumen.
  const matchPickSummary = useApi<MatchPickSummary | null>(() => (league ? getMatchPickSummary(league.id) : Promise.resolve(null)), [league?.id]);

  // Proxima jornada: la que Partidos abre por defecto, con sus partidos pendientes.
  const { data: nextInfo } = useApi(() => (league ? getLeagueMatchdays(league.id) : Promise.resolve(null)), [league?.id]);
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

  // Vista: la de la URL; sin ella, la proxima jornada (o las jugadas si no hay).
  const viewParam = fromParam(PROBABLE_PICKS_VIEW_PARAMS, params.get(QUERY.view));
  const noNext = nextInfo !== null && nextMatchday === null;
  const asked: View = VIEWS.some((v) => v.key === viewParam) ? (viewParam as View) : "proxima";
  const view: View = asked === "proxima" && noNext ? "jornadas" : asked;
  const jornada = Number(params.get(QUERY.matchday)) || null;
  const fuerzaParam = fromParam(STRENGTH_PARAMS, params.get(QUERY.strength));
  const strength = STRENGTHS.includes(fuerzaParam as Strength) ? (fuerzaParam as Strength) : null;
  const onStrength = (level: Strength | null) => setParam({ [QUERY.strength]: level && STRENGTH_PARAMS[level] });
  // ?day=2026-10-24: uno de los proximos dias; cualquier otro, todos.
  const days = useMemo(() => upcomingDays(), []);
  const diaParam = params.get(QUERY.day);
  const day = diaParam && days.includes(diaParam) ? diaParam : null;

  // Jornadas jugadas: la de la URL o, sin ella (o si no existe), la ultima jugada.
  const playedResults = view === "jornadas" && current ? check.results : null;
  const matchdays = useMemo(
    () => (playedResults ? [...new Set(playedResults.map((r) => r.match.matchday ?? 0))].sort((a, b) => a - b) : []),
    [playedResults],
  );
  const matchday = jornada !== null && matchdays.includes(jornada) ? jornada : (matchdays[matchdays.length - 1] ?? null);

  // Al cambiar de vista con la pagina bajada, se vuelve al principio del
  // contenido (un marcador justo antes de la barra, que es fija).
  const anchor = useRef<HTMLDivElement>(null);
  const changeView = (next: View) => {
    setParam({ [QUERY.view]: PROBABLE_PICKS_VIEW_PARAMS[next] });
    if (!anchor.current) return;
    const top = anchor.current.getBoundingClientRect().top + window.scrollY;
    if (window.scrollY > top) window.scrollTo({ top });
  };

  const history = view !== "proxima";
  // Las jornadas jugadas son siempre de una temporada.
  const allSeasons = wantsAll && view !== "jornadas";
  const shown = allSeasons ? allCheck : check;
  const shownError = allSeasons ? allData.error : data.error;

  return (
    <div>
      <PageHero
        eyebrow={season ? t(`${P}kicker`, { league: leagueName(leagueCode), season: formatSeason(season) }) : leagueName(leagueCode)}
        title={t(`${P}title`)}
        lead={t(`${P}leadShort`)}
        bare
        aside={
          check.results && season ? (
            <HeroFigures results={check.results} matchPick={matchPickSummary.data} season={season} />
          ) : undefined
        }
      />

      <LeagueSwitch
        leagues={leagues}
        value={leagueCode}
        onChange={changeLeague}
        aside={
          history && seasons && season ? (
            <label style={{ display: "inline-flex", alignItems: "center", gap: 10, fontSize: 14, fontWeight: 600 }}>
              {t(`${P}season`)}
              <select
                className="fld"
                style={{ minHeight: 40 }}
                value={allSeasons ? ALL_SEASONS : season}
                onChange={(e) => setParam({ [QUERY.season]: e.target.value === seasons[0] ? null : e.target.value, [QUERY.matchday]: null })}
              >
                {view !== "jornadas" && <option value={ALL_SEASONS}>{t(`${P}allSeasons`)}</option>}
                {seasons.map((s, i) => (
                  <option key={s} value={s}>
                    {i === 0 ? t(`${P}seasonCurrent`, { season: formatSeason(s) }) : formatSeason(s)}
                  </option>
                ))}
              </select>
            </label>
          ) : undefined
        }
      />

      <div ref={anchor} aria-hidden="true" style={{ height: 20 }} />
      <div className="vbar">
        <div className="vtabs" role="tablist" aria-label={t(`${P}viewLabel`)}>
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              role="tab"
              aria-selected={view === v.key}
              disabled={v.key === "proxima" && noNext}
              title={v.key === "proxima" && noNext ? t(`${P}noPending`) : undefined}
              className={view === v.key ? "vtab on" : "vtab"}
              onClick={() => changeView(v.key)}
            >
              {t(`${P}view.${v.text}.label`)}
            </button>
          ))}
        </div>
        {view === "jornadas" && playedResults && matchday !== null && season && (
          <JornadaNav
            results={playedResults}
            matchdays={matchdays}
            matchday={matchday}
            season={season}
            strength={strength}
            onMatchday={(m) => setParam({ [QUERY.matchday]: String(m) })}
          />
        )}
      </div>

      {view === "proxima" && nextMatchday !== null && (
        <NextMatchday
          matchday={nextMatchday}
          info={nextInfo?.matchdays.find((m) => m.matchday === nextMatchday) ?? null}
          upcoming={upcoming}
          played={playedNext}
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
      {view === "proxima" && nextInfo === null && <LoadingView label={t(`${P}searchingNext`)} />}

      {history && !allSeasons && !previous && seasons && (
        <p className="f-note" style={{ marginTop: 22 }}>
          {t(`${P}firstSeason`)}
        </p>
      )}
      {history && shownError && <ErrorView message={t("common:error.api", { error: shownError })} />}
      {history && !shownError && !shown.results && (
        <LoadingView
          label={
            shown.total
              ? t(allSeasons ? `${P}checkingAll` : `${P}checking`, { done: shown.done, total: shown.total })
              : t("common:loading.matches")
          }
        />
      )}
      {history && shown.results && shown.results.length === 0 && <EmptyView message={t(`${P}noPlayed`)} />}
      {history && shown.results && shown.results.length > 0 && season && (
        <>
          {view === "jornadas" && playedResults && matchday !== null && (
            <MatchdayResults
              key={current?.key}
              results={playedResults}
              duels={seasonDuels.data}
              matchday={matchday}
              strength={strength}
              onStrength={onStrength}
            />
          )}
          {view === "resumen" && (
            <>
              <SeasonSummary
                results={shown.results}
                title={
                  allSeasons
                    ? t(`${P}allSeasonsTitle`, { from: formatSeason(seasons![seasons!.length - 1]), to: formatSeason(seasons![0]) })
                    : t(`${P}seasonTitle`, { season: formatSeason(season) })
                }
              />
              {league && <MatchPickSeasons summary={matchPickSummary} season={allSeasons ? null : season} />}
              <PredictabilityPlot league={leagueCode} />
            </>
          )}
          {view === "equipos" && <TeamRanking results={shown.results} league={leagueCode} />}
        </>
      )}

      <p className="f-note" style={{ marginTop: 48, maxWidth: 900 }}>
        {t("picks:probable.disclaimer")}
      </p>
    </div>
  );
}

/** Cifras de la cabecera: cómo van los picks de la temporada (todos y los de
 * fuerza alta) y el pick del partido. */
function HeroFigures({ results, matchPick, season }: { results: MatchPicksResult[]; matchPick: MatchPickSummary | null; season: string }) {
  const { t } = useTranslation();
  const by = summarizeByStrength(results);
  const unit = withPercent("");
  const mp = matchPick?.calibrated ? matchPickTotals(matchPick.seasons.filter((s) => s.season === season)) : null;
  const total = by.total;
  const high = by.alta;
  const highEdge = edgeOf(high);
  return (
    <div className="hn-f">
      {total.rate !== null && (
        <div className="hn-i">
          <Corner pct={total.rate * 100} size={34} />
          <span className="hn-v">
            <b className="cond num">
              {Math.round(total.rate * 100)}
              <small>{unit}</small>
            </b>
            <span className="hn-l">{t(`${P}hero.hitLabel`)}</span>
            <span className="hn-s">{t(`${P}hero.hitSub`, { hits: total.hits, total: total.total, league: pct(total.expected) })}</span>
          </span>
        </div>
      )}
      {high.rate !== null && (
        <div
          className="hn-i"
          title={t(`${P}hero.highTitle`, {
            hits: high.hits,
            total: high.total,
            pct: pct(high.rate),
            league: pct(high.expected),
            edge: highEdge === null ? "—" : signed(highEdge),
          })}
        >
          <span className="hn-v">
            <b className="cond num">
              {Math.round(high.rate * 100)}
              <small>{unit}</small>
            </b>
            <span className="hn-l">{t(`${P}hero.highLabel`)}</span>
            {highEdge !== null && <span className="hn-s">{t(`${P}hero.highSub`, { edge: signed(highEdge) })}</span>}
          </span>
        </div>
      )}
      {mp && mp.rate !== null && (
        <div className="hn-i">
          <span className="hn-v">
            <b className="cond num">
              {Math.round(mp.rate * 100)}
              <small>{unit}</small>
            </b>
            <span className="hn-l">{t(`${P}hero.matchPickLabel`)}</span>
            <span className="hn-s">{t(`${P}hero.matchPickSub`, { hits: mp.hits, total: mp.total, league: pct(mp.expected) })}</span>
          </span>
        </div>
      )}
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
  matchday,
  info,
  upcoming,
  played,
  duels,
  error,
  history,
  strength,
  onStrength,
  days,
  day,
  onDay,
}: {
  matchday: number;
  info: MatchdayInfo | null;
  upcoming: { match: Match; picks: ProbablePick[]; duelPicks: ProbablePick[] }[] | null;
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
  const pickOfMatch = useMatchPicks(upcoming?.map((u) => u.match) ?? null);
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
  const pickOfPlayed = useMatchPicks(played?.map((r) => r.match) ?? null);
  const total = (upcoming?.length ?? 0) + (played?.length ?? 0);

  // Con los partidos de los proximos dias puede entrar la jornada siguiente.
  const matchdays = [...new Set((upcoming ?? []).map((u) => u.match.matchday ?? matchday))].sort((a, b) => a - b);
  const dates = (upcoming ?? []).map((u) => u.match.date).sort();
  const several = matchdays.length > 1;
  const matchCount = (n: number) => t(`${P}matchCount`, { count: n });
  const range = several && dates.length > 0 ? formatDateRange(dates[0], dates[dates.length - 1]) : info ? formatDateRange(info.start, info.end) : null;

  return (
    <>
      <div className="vhead">
        <h2 className="cond">
          {several
            ? t(`${P}nextTitleSeveral`, { list: matchdays.slice(0, -1).join(", "), last: matchdays[matchdays.length - 1] })
            : t(`${P}nextTitle`, { n: matchday })}
        </h2>
        <span className="f-note">{joinParts(range, t(`${P}nextNote`))}</span>
      </div>
      <div className="ctl">
        <span className="ctl-l">{t(`${P}dayLabel`)}</span>
        <div className="dseg" role="group" aria-label={t("common:dayTabs.label")}>
          <button type="button" className={day === null ? "on" : undefined} aria-pressed={day === null} onClick={() => onDay(null)}>
            <b>{t("common:dayTabs.all")}</b>
            <span>{upcoming ? matchCount(total) : "…"}</span>
          </button>
          {days.map((key, i) => {
            const label = dayLabel(key, i);
            const off = upcoming !== null && !perDay.has(key);
            return (
              <button
                key={key}
                type="button"
                className={day === key ? "on" : off ? "off" : undefined}
                aria-pressed={day === key}
                aria-disabled={off}
                title={off ? t("common:dayTabs.noMatches") : matchCount(perDay.get(key) ?? 0)}
                onClick={() => !off && onDay(key)}
              >
                <b>{label.name}</b>
                <span>{label.date}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error ? (
        <ErrorView message={t("common:error.api", { error })} />
      ) : upcoming === null ? (
        <LoadingView label={t(`${P}calculatingNext`)} />
      ) : upcoming.length === 0 ? (
        <EmptyView message={t(`${P}noPendingMatches`)} />
      ) : (
        <>
          <div className="ctl">
            <span className="ctl-l">{t(`${P}strengthLabel`)}</span>
            <StrengthSeg counts={counts} value={strength} onChange={onStrength} />
            {ofDay.length > 0 && (
              <p style={{ fontSize: 15 }}>
                <Trans
                  i18nKey={day !== null ? `${P}nextSummaryDay` : `${P}nextSummary`}
                  count={ofDay.length}
                  values={{
                    picks: picks.length,
                    picksWord: t(`${P}picksWord`, { count: picks.length }),
                    high: counts.alta,
                    medium: counts.media,
                    low: counts.baja,
                  }}
                  components={{ bold: <span className="fw" /> }}
                />
              </p>
            )}
          </div>
          {strength !== null && hidden > 0 && (
            <p className="f-note" style={{ marginTop: 10 }}>
              {t(`${P}hiddenNext.${strengthKey(strength)}`, { count: hidden })}
            </p>
          )}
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
                  matchPicks={pickOfMatch}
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
                matchPicks={pickOfPlayed}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** La jornada elegida en la barra fija: lo acertado (con la fuerza elegida),
 * flechas y el botón que abre todas las jornadas jugadas con su acierto. */
function JornadaNav({
  results,
  matchdays,
  matchday,
  season,
  strength,
  onMatchday,
}: {
  results: MatchPicksResult[];
  matchdays: number[];
  matchday: number;
  season: string;
  strength: Strength | null;
  onMatchday: (matchday: number) => void;
}) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState(false);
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
  const index = matchdays.indexOf(matchday);
  const ofMatchday = (m: number) => results.filter((r) => (r.match.matchday ?? 0) === m);
  const range = (m: number) => {
    const ds = ofMatchday(m)
      .map((r) => r.match.date)
      .sort();
    return formatDateRange(ds[0], ds[ds.length - 1]);
  };
  const keep = (r: PickResult) => strength === null || r.pick.strength === strength;
  const head = summarizePicks(ofMatchday(matchday).flatMap((r) => r.picks.filter(keep)));
  const go = (m: number | undefined) => {
    if (m === undefined) return;
    onMatchday(m);
    setMenu(false);
  };
  return (
    <div ref={menuRef} style={{ position: "relative", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px" }}>
      <span className="num" style={{ fontSize: 14, fontWeight: 600, color: "var(--muted)" }}>
        {t(`${P}hitsOfPct`, { hits: head.hits, total: head.total, pct: pct(head.rate) })}
      </span>
      <div role="group" aria-label={t("matches:browser.matchday")} style={{ display: "inline-flex", alignItems: "stretch", border: "1px solid var(--line)", borderRadius: 4 }}>
        <button className={index > 0 ? "stp" : "stp dis"} type="button" aria-label={t("matches:browser.previous")} disabled={index <= 0} onClick={() => go(matchdays[index - 1])}>
          <Arrow back />
        </button>
        <button className="jbtn" type="button" style={{ minWidth: 250 }} aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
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
        <div className="kmenu" role="dialog" aria-label={t("matches:browser.choose")} style={{ minWidth: 0, right: 0, left: "auto", padding: 14 }}>
          <p style={{ paddingBottom: 10, fontSize: 13, fontWeight: 700, color: "var(--muted)" }}>{t(`${P}jornada.menuHead`, { season: formatSeason(season) })}</p>
          <div className="jgrid" style={{ gridTemplateColumns: "repeat(6, 44px)" }}>
            {matchdays.map((m) => {
              const s = summarizePicks(ofMatchday(m).flatMap((r) => r.picks));
              const label = t(`${P}jornada.cellLabel`, {
                label: joinParts(t("common:matchday", { n: m }), range(m)),
                hits: s.hits,
                total: s.total,
                pct: pct(s.rate ?? 0),
              });
              return (
                <button
                  key={m}
                  className={`jc done${m === matchday ? " on" : ""}`}
                  type="button"
                  aria-current={m === matchday}
                  aria-label={label}
                  title={label}
                  onClick={() => go(m)}
                  style={{ "--w": (s.rate ?? 0).toFixed(2) } as CSSProperties}
                >
                  {m}
                </button>
              );
            })}
          </div>
          <p style={{ display: "flex", alignItems: "center", gap: 6, paddingTop: 12, fontSize: 12, color: "var(--muted)" }}>
            <span aria-hidden="true" style={{ width: 16, height: 3, borderRadius: 2, background: "var(--ink)" }} />
            {t(`${P}jornada.menuLegend`)}
          </p>
        </div>
      )}
    </div>
  );
}

/** Una jornada jugada: la fuerza, lo acertado y sus partidos con los picks y
 * si se cumplieron. */
function MatchdayResults({
  results,
  duels,
  matchday,
  strength,
  onStrength,
}: {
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
      <div className="ctl" style={{ marginTop: 26 }}>
        <span className="ctl-l">{t(`${P}strengthLabel`)}</span>
        <StrengthSeg counts={strengthCounts(all.flatMap((r) => r.picks.map((p) => p.pick)))} value={strength} onChange={onStrength} />
      </div>
      {strength !== null && hidden > 0 && (
        <p className="f-note" style={{ marginTop: 10 }}>
          {t(`${P}hiddenMatchday.${strengthKey(strength)}`, { count: hidden })}
        </p>
      )}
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

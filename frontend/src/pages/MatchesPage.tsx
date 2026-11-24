import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { getLeagueMatchdays, getLeagues, getMatches } from "../api/client";
import type { League, Match } from "../api/types";
import { LeagueSwitch } from "../components/LeagueSwitch";
import { MatchdayBrowser, MatchesBar, MatchGroups, MetaRow, ModelNote, ProbLegend } from "../components/MatchdayBrowser";
import { PageHero } from "../components/PageHero";
import { ErrorView, LoadingView } from "../components/StatusView";
import { formatSeason, parseApiDate } from "../lib/format";
import { leagueName, leagueParam, orderLeagues, parseLeagueParam, useSelectedLeagueCode } from "../lib/leagues";
import { leagueLogo } from "../lib/logos";
import { useCardData } from "../lib/matchCards";
import { ALL_PARAM, QUERY } from "../lib/routes";
import { dayKey, dayLabel, upcomingDays } from "../lib/streaks";
import { useApi } from "../lib/useApi";

/** Los partidos de los próximos días (hoy incluido, también los ya jugados) de las ligas que se ven. */
interface WeekState {
  data: Match[] | null;
  loading: boolean;
  error: string | null;
}

/** Partidos (frontend/DESIGN.md §5): se abre con todas las ligas, un bloque por
 * liga con su logo; con una liga, la temporada va junto a las ligas y la barra
 * fija lleva la jornada y el día. Día: «Todos» enseña cada liga por jornada (la
 * próxima con partidos pendientes); un día, sus partidos. En cada lista, primero
 * los que faltan por jugar y luego los ya jugados; la leyenda arriba y el pie
 * del modelo abajo, una vez por página. */
export function MatchesPage() {
  const { t } = useTranslation();
  const [storedCode, setStoredCode] = useSelectedLeagueCode();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: leagues } = useApi(() => getLeagues(), []);

  // La URL manda; sin ?league=, todas las ligas (sin tocar la liga elegida en el resto de la web).
  const param = searchParams.get(QUERY.league);
  const fromUrl = leagues ? parseLeagueParam(param, leagues) : undefined;
  const leagueCode = fromUrl ?? null;
  const league = leagues?.find((l) => l.code === leagueCode);

  const writeParams = (changes: Record<string, string | null>) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      // Cambiar de liga o de día no deja una entrada nueva en el historial.
      { replace: true },
    );

  // Una liga del enlace pasa a ser la elegida en toda la web, y la URL la
  // escribe siempre igual (así se mantiene al recargar o abrir otra pestaña).
  useEffect(() => {
    if (!league) return;
    if (league.code !== storedCode) setStoredCode(league.code);
    if (param !== leagueParam(league)) writeParams({ [QUERY.league]: leagueParam(league) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [league, storedCode, param]);

  const changeLeague = (code: string | null) => {
    const next = code === null ? null : leagues?.find((l) => l.code === code);
    if (next === undefined) return;
    if (next) setStoredCode(next.code);
    // «Todas» es lo de partida: sin ?league=.
    writeParams({ [QUERY.league]: next ? leagueParam(next) : null });
  };
  const leagueSwitch = (aside?: ReactNode) => (
    <LeagueSwitch leagues={leagues} value={leagueCode} onChange={changeLeague} allowAll aside={aside} />
  );

  // Día: «Todos» (por jornada) o uno de los próximos días (?day=2026-11-22).
  // Sin ?day=, hoy si hay partidos (de las ligas que se ven); si no, todos.
  // «Todos» elegido a mano va en la URL (?day=all).
  const days = useMemo(() => upcomingDays(), []);
  const dayParam = searchParams.get(QUERY.day);
  const shown = useMemo(() => (leagues ? (league ? [league] : leagueCode === null ? orderLeagues(leagues) : []) : null), [leagues, league, leagueCode]);
  const week = useWeek(shown, days);
  const today = days[0];
  const todayHasMatches = !week.loading && (week.data ?? []).some((m) => dayOf(m) === today);
  const day = dayParam === ALL_PARAM ? null : dayParam && days.includes(dayParam) ? dayParam : todayHasMatches ? today : null;
  // Mientras no se sabe si hoy hay partidos, ni los de hoy ni la jornada.
  const deciding = dayParam === null && week.loading && (shown?.length ?? 0) > 0;
  const dayBar = <DayBar days={days} week={week} value={deciding ? undefined : day} onChange={(d) => writeParams({ [QUERY.day]: d ?? ALL_PARAM })} />;
  const dayView = deciding ? (
    <LoadingView label={t("common:loading.matches")} />
  ) : day !== null && shown ? (
    <DayMatches leagues={shown} week={week} day={day} showLeague={!league} />
  ) : null;

  // La key reinicia temporada y jornada al cambiar de liga.
  if (league) return <LeagueMatches key={league.id} league={league} leagueSwitch={leagueSwitch} dayBar={dayBar} dayView={dayView} />;
  return (
    <>
      <PageHero title={t("nav:matches")} />
      {leagueSwitch()}
      {/* Sin fijar: cada liga lleva debajo su barra fija de la jornada. */}
      <div className="pbar pday">{dayBar}</div>
      {dayView ?? (
        <>
          <MetaRow>
            <ProbLegend />
          </MetaRow>
          {shown && shown.map((l) => <LeagueBlock key={l.id} league={l} />)}
          <ModelNote />
        </>
      )}
    </>
  );
}

/** Los partidos de hoy y los días siguientes de cada liga, jugados o no (una petición por liga). */
function useWeek(leagues: League[] | null, days: string[]): WeekState {
  const ids = leagues?.map((l) => l.id).join(",") ?? "";
  const week = useApi(() => {
    if (!leagues || leagues.length === 0) return Promise.resolve(null);
    const [y, m, d] = days[0].split("-").map(Number);
    const from = new Date(y, m - 1, d).toISOString();
    const to = new Date(y, m - 1, d + days.length).toISOString();
    return Promise.all(leagues.map((l) => getMatches({ league_id: l.id, date_from: from, date_to: to, limit: 100 }))).then((lists) => lists.flat());
  }, [ids, days[0]]);
  return { data: week.data, loading: week.loading, error: week.error };
}

const dayOf = (m: Match) => dayKey(parseApiDate(m.date));

/** Día: «Todos» (cada liga por jornada) y los próximos días con cuántos partidos tiene cada uno. */
function DayBar({
  days,
  week,
  value,
  onChange,
}: {
  days: string[];
  week: WeekState;
  /** undefined: aún sin elegir (se está viendo si hoy hay partidos). */
  value: string | null | undefined;
  onChange: (day: string | null) => void;
}) {
  const { t } = useTranslation();
  const perDay = new Map<string, number>();
  for (const m of week.data ?? []) perDay.set(dayOf(m), (perDay.get(dayOf(m)) ?? 0) + 1);
  return (
    <div className="fl-g">
      <span className="fl-l">{t("common:dayTabs.label")}</span>
      <div className="dseg" role="group" aria-label={t("common:dayTabs.label")}>
        <button type="button" className={value === null ? "on" : undefined} aria-pressed={value === null} onClick={() => onChange(null)}>
          <b>{t("common:dayTabs.all")}</b>
          <span>{t("matches:day.allSub")}</span>
        </button>
        {days.map((key, i) => {
          const label = dayLabel(key, i);
          const off = week.data !== null && !perDay.has(key);
          return (
            <button
              key={key}
              type="button"
              className={value === key ? "on" : off ? "off" : undefined}
              aria-pressed={value === key}
              aria-disabled={off}
              title={off ? t("common:dayTabs.noMatches") : week.data ? t("matches:groups.count", { count: perDay.get(key) ?? 0 }) : undefined}
              onClick={() => !off && onChange(key)}
            >
              <b>{label.name}</b>
              <span>{label.date}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Nombre de una liga con su logo, encima de sus partidos en «Todas». */
function LeagueHead({ code, children }: { code: string; children?: ReactNode }) {
  const logo = leagueLogo(code);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px 16px", paddingBottom: 10 }}>
      <div className="lg-h">
        {logo && (
          <span className="plate" aria-hidden="true">
            <img src={logo} alt="" />
          </span>
        )}
        <h2 className="cond">{leagueName(code)}</h2>
      </div>
      {children}
    </div>
  );
}

/** Un día: los partidos de cada liga (con su nombre y logo si se ven todas), primero los que faltan por jugar. */
function DayMatches({ leagues, week, day, showLeague }: { leagues: League[]; week: WeekState; day: string; showLeague: boolean }) {
  const { t } = useTranslation();
  if (week.error) return <ErrorView message={t("common:error.api", { error: week.error })} />;
  if (!week.data) return <LoadingView label={t("common:loading.matches")} />;
  const ofDay = week.data.filter((m) => dayOf(m) === day);
  if (ofDay.length === 0) return <p className="pm-empty" style={{ marginTop: 22 }}>{t("common:dayTabs.noMatches")}</p>;
  return (
    <>
      <MetaRow>
        <ProbLegend />
      </MetaRow>
      {leagues.map((l) => {
        const matches = ofDay.filter((m) => m.league_id === l.id).sort((a, b) => a.date.localeCompare(b.date));
        return matches.length > 0 ? <LeagueDay key={l.id} league={l} matches={matches} showLeague={showLeague} /> : null;
      })}
      <ModelNote />
    </>
  );
}

function LeagueDay({ league, matches, showLeague }: { league: League; matches: Match[]; showLeague: boolean }) {
  const { probsById, positions } = useCardData(league, matches[0]?.season, matches);
  return (
    <section style={{ marginTop: showLeague ? 40 : 0 }} aria-label={showLeague ? leagueName(league.code) : undefined}>
      {showLeague && <LeagueHead code={league.code} />}
      <MatchGroups matches={matches} probsById={probsById} positions={positions} level={showLeague ? 3 : 2} />
    </section>
  );
}

/** Selector de temporada (en la fila de ligas o en la cabecera de un bloque). */
function SeasonSelect({ seasons, value, onChange }: { seasons: string[]; value: string; onChange: (season: string) => void }) {
  const { t } = useTranslation();
  return (
    <select className="fld fld-s" aria-label={t("matches:browser.season")} value={value} onChange={(e) => onChange(e.target.value)}>
      {seasons.map((s) => (
        <option key={s} value={s}>
          {t("matches:browser.seasonOption", { season: formatSeason(s) })}
        </option>
      ))}
    </select>
  );
}

/** Una liga: la temporada junto a las ligas; la barra fija con la jornada y el día (o solo el día y sus partidos). */
function LeagueMatches({
  league,
  leagueSwitch,
  dayBar,
  dayView,
}: {
  league: League;
  leagueSwitch: (aside?: ReactNode) => ReactNode;
  dayBar: ReactNode;
  dayView: ReactNode;
}) {
  const { t } = useTranslation();
  const [season, setSeason] = useState<string | undefined>(undefined);
  const calendar = useApi(() => getLeagueMatchdays(league.id, season), [league.id, season]);
  const info = calendar.data;
  return (
    <>
      <PageHero title={t("nav:matches")} />
      {leagueSwitch(info?.season ? <SeasonSelect seasons={info.seasons} value={info.season} onChange={setSeason} /> : undefined)}
      {dayView ? (
        <>
          <MatchesBar>{dayBar}</MatchesBar>
          {dayView}
        </>
      ) : (
        // La key vuelve a la próxima jornada al cambiar de temporada.
        <MatchdayBrowser key={info?.season ?? ""} league={league} calendar={calendar} dayBar={dayBar} single />
      )}
    </>
  );
}

/** «Todas»: un bloque por liga con su logo y nombre, su temporada y su jornada. */
function LeagueBlock({ league }: { league: League }) {
  const [season, setSeason] = useState<string | undefined>(undefined);
  const calendar = useApi(() => getLeagueMatchdays(league.id, season), [league.id, season]);
  const info = calendar.data;
  return (
    <section style={{ marginTop: 48 }} aria-label={leagueName(league.code)}>
      <LeagueHead code={league.code}>{info?.season && <SeasonSelect seasons={info.seasons} value={info.season} onChange={setSeason} />}</LeagueHead>
      <MatchdayBrowser key={info?.season ?? ""} league={league} calendar={calendar} level={3} />
    </section>
  );
}

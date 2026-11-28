import { Fragment, type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useParams } from "react-router-dom";
import { ROUTES, refereePath } from "../lib/routes";
import {
  getLeagueResultProbabilities,
  getLeagueResults,
  getMatch,
  getMatches,
  getMatchForecasts,
  getMatchHistory,
  getMatchPicks,
  getMatchRecent,
  getMatchResultProbabilities,
  getMatchStats,
  getTeamSeasonStatsOrNull,
} from "../api/client";
import type { Match, MatchResult } from "../api/types";
import { MatchStatsTable, StatsPredictor } from "../components/MatchStats";
import { ProbablePicks } from "../components/ProbablePicks";
import { HeadToHead, RecentMatches } from "../components/RecentMatches";
import { RefereePanel } from "../components/RefereePanel";
import { Crest } from "../components/s4f/Crest";
import { MatchCard } from "../components/s4f/MatchCard";
import { SeasonStatsSummary } from "../components/SeasonStatsSummary";
import { StandingsBefore } from "../components/StandingsBefore";
import { FichaSummary } from "../components/ficha/FichaSummary";
import { EmptyView, ErrorView, LoadingView } from "../components/StatusView";
import { StatsPanel } from "../components/StatsPanel";
import { WinProbability } from "../components/WinProbability";
import { formatCardTime, formatDateTime, formatFixed, formatMatchday, formatSeason, withPercent } from "../lib/format";
import { CHAMPIONS_LEAGUE_CODE, leagueName, useSelectedLeagueCode } from "../lib/leagues";
import { probablePicks } from "../lib/patterns";
import { headToHeadSummary, outcomeOf, teamRecent } from "../lib/recentMatches";
import { standingsBefore } from "../lib/standings";
import { useApi } from "../lib/useApi";
import "../styles/s4f-ficha.css";
import { TeamLabel } from "../components/s4f/TeamLabel";

/** Partidos de la forma que se cuentan (como la lista de Forma). */
const FORM_SHOWN = 10;

/** «Otros partidos» sale desplegada de inicio: invita a seguir navegando. */
const KEEP_OPEN = "otros-partidos";

type GroupKey = "model" | "context" | "more";

interface SectionDef {
  id: string;
  group: GroupKey;
  title: string;
  short: string;
  datum: string;
  body: ReactNode;
}

const pctText = (x: number | null | undefined) => (x == null ? "" : withPercent(String(Math.round(x * 100))));

/** Totales de una estadística del partido jugado (local + visitante). */
function playedTotal(m: MatchResult, key: "shots" | "shots_on_target" | "corners"): number | null {
  const h = m.home_stats?.[key];
  const a = m.away_stats?.[key];
  return h == null || a == null ? null : h + a;
}

export function MatchDetailPage() {
  const { t } = useTranslation();
  const { matchId } = useParams<{ matchId: string }>();
  const { hash } = useLocation();
  const [, setLeagueCode] = useSelectedLeagueCode();
  const id = Number(matchId);

  const { data: match, loading: loadingMatch, error: matchError } = useApi(() => getMatch(id), [id]);
  const { data: stats, loading: loadingStats, error: statsError } = useApi(() => getMatchStats(id), [id]);
  // Partidos de la liga anteriores a este: patrones de los equipos y lo
  // habitual en la liga (picks muy probables y hechos del arbitro).
  const history = useApi(() => getMatchHistory(id), [id]);
  // Duelo de córners y predictor de estadísticas, ya guardados en el backend.
  const forecasts = useApi(() => getMatchForecasts(id), [id]);
  // Los partidos de la forma y los enfrentamientos directos, uno a uno.
  const recent = useApi(() => getMatchRecent(id), [id]);
  // Para el resumen y el dato de cada sección plegada.
  const probs = useApi(() => getMatchResultProbabilities(id), [id]);
  const pick = useApi(() => getMatchPicks([id]), [id]);
  const { data: seasonStats, loading: loadingSeasonStats } = useApi(
    () =>
      match
        ? Promise.all([getTeamSeasonStatsOrNull(match.home_team_id), getTeamSeasonStatsOrNull(match.away_team_id)])
        : Promise.resolve(null),
    [match?.home_team_id, match?.away_team_id],
  );
  const champions = match?.league_code === CHAMPIONS_LEAGUE_CODE;
  const leagueResults = useApi(
    () => (match && !champions ? getLeagueResults(match.league_id, match.season) : Promise.resolve(null)),
    [match?.league_id, match?.season, champions],
  );
  const others = useApi(
    () =>
      match && match.matchday !== null
        ? getMatches({ league_id: match.league_id, season: match.season, matchday: match.matchday, limit: 50 })
        : Promise.resolve([] as Match[]),
    [match?.league_id, match?.season, match?.matchday],
  );
  const otherProbs = useApi(
    () => (match ? getLeagueResultProbabilities(match.league_id, match.season) : Promise.resolve(null)),
    [match?.league_id, match?.season],
  );

  // Los picks del partido (como en su sección): para el resumen y el dato de la fila.
  const picks = useMemo(
    () => (match && history.data ? probablePicks(match, history.data.matches, undefined, history.data.context ?? []) : null),
    [match, history.data],
  );

  // Secciones abiertas; de inicio, solo «Otros partidos». Un enlace #sección
  // (desde Picks, Alta…) abre la suya.
  const [open, setOpen] = useState<string[]>([KEEP_OPEN]);
  useEffect(() => {
    setOpen([KEEP_OPEN]);
    if (!window.location.hash) window.scrollTo({ top: 0, behavior: "instant" });
  }, [id]);
  useEffect(() => {
    const target = hash.slice(1);
    if (!target) return;
    setOpen((now) => (now.includes(target) ? now : [...now, target]));
    // Tras pintar la sección abierta (cuando ya ha llegado el partido).
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ block: "start" })));
  }, [hash, id, loadingMatch]);

  if (loadingMatch) return <LoadingView label={t("matches:detail.loading")} />;
  if (matchError || !match) return <ErrorView message={t("matches:detail.error", { error: matchError })} />;

  const played = match.status === "historical";
  // El predictor no se evaluó en la Champions (docs/PREDICTOR_ESTADISTICAS_PROTOCOLO.md):
  // allí, por jugar no hay nada que enseñar y, jugado, solo lo que pasó.
  const predictor = !champions;
  const showStats = played || predictor;
  // Clasificación solo con una tabla única y jornadas (no en la Champions).
  const showStandings = !champions && match.matchday !== null;
  const matchdayText = formatMatchday(match.matchday, match.league_code);

  // --- Dato de cada sección plegada ---
  const prediction = probs.data?.prediction;
  const datumProbs =
    prediction?.status === "ok"
      ? t("matches:detail.datum.probs", {
          home: match.home_team,
          away: match.away_team,
          ph: pctText(prediction.p_home),
          pd: pctText(prediction.p_draw),
          pa: pctText(prediction.p_away),
        })
      : "";
  const mp = pick.data?.matches[String(match.id)]?.pick ?? null;
  const datumPick = mp
    ? played && mp.hit !== null
      ? t("matches:detail.datum.pickPlayed", {
          text: mp.text,
          p: pctText(mp.p),
          outcome: mp.hit ? t("matches:detail.datum.hit") : t("matches:detail.datum.miss"),
        })
      : [t("matches:detail.datum.pick", { text: mp.text, p: pctText(mp.p) }), picks ? t("matches:detail.datum.picks", { count: picks.length }) : null]
          .filter(Boolean)
          .join(" · ")
    : pick.data
      ? t("matches:detail.datum.pickNone")
      : "";
  const statKeys = ["shots", "shots_on_target", "corners"] as const;
  const statList = (values: (number | null)[], digits: number) =>
    statKeys
      .map((k, i) => (values[i] == null ? null : t(`matches:detail.datum.stat.${k}`, { v: formatFixed(values[i]!, digits) })))
      .filter(Boolean)
      .join(" · ");
  const playedMatch = history.data?.played ?? null;
  const datumStats = played
    ? playedMatch
      ? t("matches:detail.datum.played", { list: statList(statKeys.map((k) => playedTotal(playedMatch, k)), 0) })
      : ""
    : forecasts.data?.stats
      ? t("matches:detail.datum.predicted", {
          list: statList(
            statKeys.map((k) => {
              const f = forecasts.data?.stats?.[k];
              return f ? f.home + f.away : null;
            }),
            1,
          ),
        })
      : "";
  const table = leagueResults.data ? standingsBefore(match, leagueResults.data) : null;
  const positions = new Map<number, number>();
  table?.forEach((row, i) => row.played > 0 && positions.set(row.id, i + 1));
  const homeRow = table?.find((r) => r.id === match.home_team_id);
  const awayRow = table?.find((r) => r.id === match.away_team_id);
  const datumStandings =
    homeRow && awayRow && positions.has(homeRow.id) && positions.has(awayRow.id)
      ? t("matches:detail.datum.standings", {
          hp: positions.get(homeRow.id),
          ap: positions.get(awayRow.id),
          home: match.home_team,
          away: match.away_team,
          gap:
            homeRow.points === awayRow.points
              ? t("matches:detail.datum.level")
              : t("matches:detail.datum.points", { count: Math.abs(homeRow.points - awayRow.points) }),
        })
      : "";
  const record = (views: ReturnType<typeof teamRecent>) => {
    const last = views.slice(0, FORM_SHOWN);
    const n = (o: "W" | "D" | "L") => last.filter((v) => outcomeOf(v) === o).length;
    return { text: t("matches:detail.datum.record", { w: n("W"), d: n("D"), l: n("L") }), count: last.length };
  };
  const homeForm = recent.data ? record(teamRecent(recent.data.home, match.home_team_id)) : null;
  const awayForm = recent.data ? record(teamRecent(recent.data.away, match.away_team_id)) : null;
  const datumForm =
    homeForm && awayForm
      ? t("matches:detail.datum.form", {
          home: match.home_team,
          away: match.away_team,
          hr: homeForm.text,
          ar: awayForm.text,
          n: Math.max(homeForm.count, awayForm.count),
        })
      : "";
  const h2h = recent.data ? headToHeadSummary(teamRecent(recent.data.h2h, match.home_team_id)) : null;
  const datumH2h = h2h
    ? h2h.matches === 0
      ? t("matches:detail.datum.h2hNone")
      : t("matches:detail.datum.h2h", {
          w: h2h.wins,
          d: h2h.draws,
          l: h2h.losses,
          home: match.home_team,
          away: match.away_team,
          count: h2h.matches,
        })
    : "";
  const ppg = (i: 0 | 1) => {
    const v = seasonStats?.[i]?.overall.points_per_game;
    return v == null ? "—" : formatFixed(v, 2);
  };
  const datumSeason = seasonStats ? t("matches:detail.datum.season", { home: ppg(0), away: ppg(1) }) : "";
  const otherMatches = (others.data ?? [])
    .filter((m) => m.id !== match.id && m.league_id === match.league_id && m.matchday === match.matchday)
    .sort((a, b) => a.date.localeCompare(b.date));
  const probsById = new Map((otherProbs.data?.predictions ?? []).map((p) => [p.match_id, p]));
  const otherTitle =
    champions && matchdayText
      ? t("matches:carousel.titleRound", { round: matchdayText })
      : t("matches:carousel.title", { n: match.matchday });

  const sections: SectionDef[] = [
    {
      id: "porcentajes",
      group: "model",
      title: t("matches:detail.section.probabilities.label"),
      short: t("matches:detail.section.probabilities.short"),
      datum: datumProbs,
      body: <WinProbability match={match} />,
    },
    {
      id: "picks",
      group: "model",
      title: t("matches:detail.section.picks.label"),
      short: t("matches:detail.section.picks.short"),
      datum: datumPick,
      body: (
        <ProbablePicks match={match} history={history.data} loading={history.loading} error={history.error} forecasts={forecasts.data} />
      ),
    },
    ...(showStats
      ? [
          {
            id: "estadisticas",
            group: "model" as const,
            title: played ? t("matches:detail.section.stats.label") : t("matches:detail.section.stats.labelPredicted"),
            short: t("matches:detail.section.stats.short"),
            datum: datumStats,
            body: !played ? (
              <StatsPredictor match={match} data={forecasts.data} loading={forecasts.loading} error={forecasts.error} />
            ) : history.data?.played ? (
              <MatchStatsTable
                match={match}
                played={history.data.played}
                estimates={predictor ? (forecasts.data?.stats ?? null) : null}
              />
            ) : history.error ? (
              <ErrorView message={t("matches:matchStats.error", { error: history.error })} />
            ) : (
              <LoadingView label={t("matches:matchStats.loading")} />
            ),
          },
        ]
      : []),
    ...(showStandings
      ? [
          {
            id: "clasificacion",
            group: "context" as const,
            title: t("matches:detail.section.standings.label"),
            short: t("matches:detail.section.standings.short"),
            datum: datumStandings,
            body: (
              <StandingsBefore match={match} results={leagueResults.data} loading={leagueResults.loading} error={leagueResults.error} />
            ),
          },
        ]
      : []),
    {
      id: "forma",
      group: "context",
      title: t("matches:detail.section.form.label"),
      short: t("matches:detail.section.form.short"),
      datum: datumForm,
      body: (
        <>
          {loadingStats && <LoadingView label={t("matches:detail.statsLoading")} />}
          {statsError && <ErrorView message={t("matches:detail.statsError", { error: statsError })} />}
          {stats && <StatsPanel features={stats} homeTeam={match.home_team} awayTeam={match.away_team} league={match.league_code} />}
          {recent.loading && <LoadingView label={t("matches:detail.recentLoading")} />}
          {recent.error && <ErrorView message={t("matches:detail.recentError", { error: recent.error })} />}
          {recent.data && <RecentMatches match={match} recent={recent.data} />}
        </>
      ),
    },
    {
      id: "h2h",
      group: "context",
      title: t("matches:detail.section.h2h.label"),
      short: t("matches:detail.section.h2h.short"),
      datum: datumH2h,
      body: (
        <>
          {recent.loading && <LoadingView label={t("matches:detail.h2hLoading")} />}
          {recent.error && <ErrorView message={t("matches:detail.h2hError", { error: recent.error })} />}
          {recent.data && <HeadToHead match={match} recent={recent.data} />}
        </>
      ),
    },
    {
      id: "temporada",
      group: "context",
      title: t("matches:detail.section.season.label"),
      short: t("matches:detail.section.season.short"),
      datum: datumSeason,
      body: (
        <>
          {loadingSeasonStats && <LoadingView label={t("matches:detail.seasonLoading")} />}
          {seasonStats && (
            <SeasonStatsSummary
              homeStats={seasonStats[0]}
              awayStats={seasonStats[1]}
              homeTeam={match.home_team}
              awayTeam={match.away_team}
              league={match.league_code}
            />
          )}
        </>
      ),
    },
    {
      id: "arbitro",
      group: "context",
      title: t("matches:detail.section.referee.label"),
      short: t("matches:detail.section.referee.short"),
      datum: match.referee ?? t("matches:detail.datum.refereeNone"),
      body: (
        <>
          {match.referee && (
            <p className="f-refline">
              {t("matches:detail.referee")}:{" "}
              <Link
                className="f-reflink"
                to={refereePath(match.referee)}
                onClick={() => setLeagueCode(match.league_code)}
                title={t("matches:detail.refereeLinkTitle")}
              >
                {match.referee} ↗
              </Link>
            </p>
          )}
          <RefereePanel match={match} history={history.data?.matches} />
        </>
      ),
    },
    ...(match.matchday !== null
      ? [
          {
            id: KEEP_OPEN,
            group: "more" as const,
            title: otherTitle,
            short: t("matches:detail.section.otherMatches.short"),
            datum: others.data ? t("matches:detail.datum.matches", { count: otherMatches.length }) : "",
            body: (
              <>
                {others.loading && <LoadingView label={t("matches:carousel.loading")} />}
                {others.error && <ErrorView message={t("matches:carousel.error", { error: others.error })} />}
                {others.data && otherMatches.length === 0 && <EmptyView message={t("matches:carousel.empty")} />}
                {otherMatches.length > 0 && (
                  <div className="pa">
                    {otherMatches.map((m) => (
                      <MatchCard key={m.id} match={m} probs={probsById.get(m.id)} positions={positions} />
                    ))}
                  </div>
                )}
              </>
            ),
          },
        ]
      : []),
  ];

  const number = (sid: string) => String(sections.findIndex((s) => s.id === sid) + 1).padStart(2, "0");
  const isOpen = (sid: string) => open.includes(sid);
  const anyOpen = sections.some((s) => s.id !== KEEP_OPEN && isOpen(s.id));
  const toggle = (sid: string) => setOpen((now) => (now.includes(sid) ? now.filter((x) => x !== sid) : [...now, sid]));
  const groups: { key: GroupKey; label: string }[] = [
    { key: "model", label: t("matches:detail.group.model") },
    { key: "context", label: t("matches:detail.group.context") },
    { key: "more", label: t("matches:detail.group.more") },
  ];
  const kicker = [leagueName(match.league_code), t("matches:detail.season", { season: formatSeason(match.season) }), matchdayText]
    .filter(Boolean)
    .join(" · ");

  return (
    <div>
      <Link to={ROUTES.matches} className="f-back">
        {matchdayText ? t("matches:detail.backTo", { matchday: matchdayText }) : t("matches:detail.back")}
      </Link>

      <div className="fh">
        <p className="fh-k">
          <span>{kicker}</span>
          <b className="num">{formatDateTime(match.date)}</b>
        </p>
        <h1 className="fh-m">
          <span className="fh-t h">
            <span className="cond"><TeamLabel name={match.home_team} /></span>
            <Crest team={match.home_team} league={match.league_code} size={64} />
          </span>
          <span className="fh-mid">
            {played ? (
              <span className="score cond num">
                {match.home_goals}
                <i>–</i>
                {match.away_goals}
              </span>
            ) : (
              <span className="kick cond num">{formatCardTime(match.date) ?? t("matches:card.tbd")}</span>
            )}
          </span>
          <span className="fh-t">
            <Crest team={match.away_team} league={match.league_code} size={64} />
            <span className="cond"><TeamLabel name={match.away_team} /></span>
          </span>
        </h1>
      </div>

      <FichaSummary
        match={match}
        prediction={prediction ?? null}
        matchPick={mp}
        picks={picks}
        history={history.data?.matches ?? null}
        played={playedMatch}
        forecasts={forecasts.data}
        table={table}
        recent={recent.data}
        number={(sid) => (sections.some((s) => s.id === sid) ? number(sid) : "")}
        onGo={(sid) => setOpen((now) => (now.includes(sid) ? now : [...now, sid]))}
      />

      <nav className="snav" aria-label={t("matches:detail.sectionsLabel")}>
        <span className="snav-links">
          {sections.map((s) => (
            <a key={s.id} href={`#${s.id}`} title={s.title} onClick={() => setOpen((now) => (now.includes(s.id) ? now : [...now, s.id]))}>
              <i>{number(s.id)}</i>
              {s.short}
            </a>
          ))}
        </span>
      </nav>

      {groups.map((g) => {
        const list = sections.filter((s) => s.group === g.key);
        if (list.length === 0) return null;
        // Desplegar/plegar todas va en el título del primer grupo, encima de las secciones (no en el menú fijo).
        const first = groups.find((x) => sections.some((s) => s.group === x.key)) === g;
        return (
          <Fragment key={g.key}>
            <p className="fold-group">
              {g.label}
              {first && (
                <button className="tlink fold-all" type="button" aria-expanded={anyOpen} onClick={() => setOpen(anyOpen ? [KEEP_OPEN] : sections.map((s) => s.id))}>
                  {anyOpen ? t("matches:detail.collapseAll") : t("matches:detail.expandAll")}
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={anyOpen ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
                  </svg>
                </button>
              )}
            </p>
            {list.map((s) => (
              <Fragment key={s.id}>
                <span className="anc" id={s.id} aria-hidden="true" />
                <section data-sec={s.id} className={isOpen(s.id) ? "f-sec fold open" : "f-sec fold"}>
                  <button className="fold-row" type="button" aria-expanded={isOpen(s.id)} onClick={() => toggle(s.id)}>
                    <span className="fold-n">{number(s.id)}</span>
                    <span className="fold-t">{s.title}</span>
                    <span className="fold-d">{s.datum}</span>
                    <svg className="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  {isOpen(s.id) && <div className="fold-body">{s.body}</div>}
                </section>
              </Fragment>
            ))}
          </Fragment>
        );
      })}
    </div>
  );
}

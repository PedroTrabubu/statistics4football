import { type CSSProperties, useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getLeagueResultProbabilities, getLeagueResults, getMatchResultProbabilities } from "../api/client";
import type { CalibrationBin, Match, Rate, ResultProbabilities, ResultSummary } from "../api/types";
import { formatFixed, formatPct, formatPercent, formatSeason } from "../lib/format";
import { leagueName } from "../lib/leagues";
import { wilsonLower, wilsonUpper } from "../lib/patterns";
import {
  bestDoubleChance,
  DOUBLE_CHANCES,
  doubleChanceHit,
  doubleChances,
  HIGH_CONFIDENCE,
  type HitCount,
  OUTCOMES,
  type Outcome,
  outcomeOf,
  roundTo100,
  type SeasonHits,
  teamHitTable,
} from "../lib/resultProbabilities";
import { useApi } from "../lib/useApi";
import { Crest } from "./s4f/Crest";
import { InfoCard } from "./s4f/InfoCard";
import { ErrorView, LoadingView } from "./StatusView";

/** Equipos con menos partidos en la tabla de aciertos: en gris, orientativos. */
const MIN_TEAM_MATCHES = 5;

const seasonsRange = (seasons: string[]) =>
  seasons.length > 1 ? `${formatSeason(seasons[0])}–${formatSeason(seasons[seasons.length - 1])}` : formatSeason(seasons[0] ?? "");
const approxPct = (rate: number | null) => (rate === null ? "—" : formatPct(Math.round(rate * 100), 0));

/** 01 · Resultado de la ficha (frontend/DESIGN.md §5): el 1X2 de la media de
 * Elo y Dixon-Coles calibrados (sin mercado) con su barra de local a
 * visitante y, debajo, la doble oportunidad, que es su suma, con la raya del
 * 80 % («alta confianza»). Verde y rojo solo para el acierto de un partido
 * jugado. Las cifras ya vienen guardadas: la API no calcula nada al pedirlas. */
export function WinProbability({ match }: { match: Match }) {
  const { t } = useTranslation();
  const { data, error } = useApi(() => getMatchResultProbabilities(match.id), [match.id]);
  const played = match.status === "historical" && match.home_goals !== null && match.away_goals !== null;
  const actual = played ? outcomeOf(match.home_goals!, match.away_goals!) : null;

  return (
    <>
      {/* La versión que se usó: Elo + Dixon-Coles, o solo Elo (la anterior, o sin Dixon-Coles en esa liga). */}
      <p className="f-src">
        {t(data?.prediction.version === "elo_calibrado_v1" ? "matches:winProb.sourceElo" : "matches:winProb.sourceEloDc")}
      </p>
      {error ? (
        <p className="f-note">{t("matches:winProb.error")}</p>
      ) : !data ? (
        <p className="f-note">{t("matches:winProb.loading")}</p>
      ) : data.prediction.status !== "ok" ? (
        <p className="f-note">{t(`matches:winProb.status.${data.prediction.status}`)}</p>
      ) : (
        <Probabilities match={match} prediction={data.prediction} summary={data.summary} actual={actual} />
      )}
      {data?.summary?.league && <ResultPanels match={match} summary={data.summary} />}
      <p className="f-note" style={{ marginTop: 18 }}>
        {t("matches:winProb.note")}
      </p>
    </>
  );
}

function Probabilities({
  match,
  prediction,
  summary,
  actual,
}: {
  match: Match;
  prediction: ResultProbabilities;
  summary: ResultSummary | null;
  actual: Outcome | null;
}) {
  const { t } = useTranslation();
  const probs = [prediction.p_home!, prediction.p_draw!, prediction.p_away!];
  const pct = roundTo100(probs);
  const top = probs.indexOf(Math.max(...probs));
  const dcPct = doubleChances(pct);
  const dcProb = doubleChances(probs);
  const best = bestDoubleChance(probs);
  const label = (o: Outcome) =>
    o === "draw" ? t("matches:winProb.draw") : t("matches:winProb.win", { team: o === "home" ? match.home_team : match.away_team });
  const mark = (hit: boolean) => (hit ? "mk ok" : "mk ko");

  return (
    <>
      <div
        className="pf f-1x2"
        role="img"
        aria-label={OUTCOMES.map((o, i) => `${label(o)}: ${formatPct(pct[i], 0)}`).join(", ")}
      >
        <span className="pf-nums" style={{ gridTemplateColumns: pct.map((v) => `${Math.max(v, 14)}fr`).join(" ") }}>
          {OUTCOMES.map((o, i) => (
            <span key={o} className="f-num">
              <span className={i === top ? "n fav f-big" : "n f-big"}>
                {pct[i]}
                <small> %</small>
              </span>
              <span className={i === top ? "f-nlab fav" : "f-nlab"}>
                {label(o)}
                {i === top && actual && <span className={mark(actual === o)} />}
                {actual === o && <span className="f-tagk">{t("matches:winProb.actual")}</span>}
              </span>
            </span>
          ))}
        </span>
        <span className="pf-bar" style={{ gridTemplateColumns: pct.map((v) => `${Math.max(v, 1)}fr`).join(" ") }}>
          <span className="sl" />
          <span className="sd" />
          <span className="sv" />
        </span>
      </div>

      <h3
        className="f-h3"
        style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: "6px 16px", marginTop: 30 }}
      >
        {t("matches:winProb.doubleTitle")}
        <span className="dc-leg">
          <i />
          {t("matches:winProb.highConfidenceLegend")}
        </span>
      </h3>
      <div style={{ marginTop: 8 }}>
        {DOUBLE_CHANCES.map((dc, i) => (
          <div key={dc} className={i === best ? "f-dc best" : "f-dc"}>
            <span className="f-dc-label">
              <b className="num">{dc}</b>
              <span>{t(`matches:winProb.dc${dc}`, { home: match.home_team, away: match.away_team })}</span>
              {i === best && actual && <span className={mark(doubleChanceHit(dc, actual))} />}
              {i === best && dcProb[i] >= HIGH_CONFIDENCE && <HighConfidence summary={summary} />}
            </span>
            <span className="dc-tw">
              <span className="f-track">
                <span className={i === best ? "f-fill ink" : "f-fill"} style={{ width: `${dcPct[i]}%` }} />
              </span>
              <i className="dc-thr" aria-hidden="true" />
            </span>
            <span className="num f-dc-pct">{formatPct(dcPct[i], 0)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** «Alta confianza» (solo doble oportunidad, ≥ 0,80), con lo que acertó ese nivel en el histórico. */
function HighConfidence({ summary }: { summary: ResultSummary | null }) {
  const { t } = useTranslation();
  const chip = <span className="dc-conf">{t("matches:winProb.highConfidence")}</span>;
  const dev = summary?.high_confidence_dev;
  if (!summary || !dev) return chip;
  const current = summary.high_confidence_current;
  const coverages = [dev.coverage, current?.coverage].filter((c): c is number => c != null);
  return (
    <InfoCard label={t("matches:winProb.highConfidenceLabel")} title={t("matches:winProb.highConfidence")} lead={chip}>
      <span className="tip-p">
        {t("matches:winProb.highConfidenceTip", {
          seasons: seasonsRange(summary.dev_seasons),
          low: approxPct(dev.bin_80_85.rate),
          high: approxPct(dev.bin_85.rate),
        })}
      </span>
      {current && summary.current_season && current.bin_85.n > 0 && (
        <span className="tip-p">
          {t("matches:winProb.highConfidenceCurrent", {
            season: formatSeason(summary.current_season),
            pct: approxPct(current.bin_85.rate),
          })}
        </span>
      )}
      {coverages.length > 0 && (
        <span className="tip-p">
          {t("matches:winProb.highConfidenceCoverage", {
            min: approxPct(Math.min(...coverages)),
            max: approxPct(Math.max(...coverages)),
          })}
        </span>
      )}
    </InfoCard>
  );
}

/** Aciertos de una temporada de la liga (por equipo, de la liga y la
 * referencia de siempre 1X). */
type LoadSeason = (season: string) => Promise<SeasonHits>;

type Panel = "history" | "table";

/** Dos botones bajo los porcentajes: el acierto histórico de la liga y la
 * tabla de aciertos por equipo. Cada uno abre su panel (y lo cierra al
 * pulsarlo otra vez). La tabla solo se pide la primera vez que se abre. */
function ResultPanels({ match, summary }: { match: Match; summary: ResultSummary }) {
  const { t } = useTranslation();
  const [panel, setPanel] = useState<Panel | null>(null);
  // Cada temporada se pide una vez: la comparten el acierto de la liga y la tabla.
  const cache = useRef(new Map<string, Promise<SeasonHits>>());
  const loadSeason = useCallback<LoadSeason>(
    (season) => {
      let promise = cache.current.get(season);
      if (!promise) {
        promise = Promise.all([
          getLeagueResultProbabilities(match.league_id, season),
          getLeagueResults(match.league_id, season),
        ]).then(([probabilities, results]) => teamHitTable(probabilities.predictions, results));
        promise.catch(() => cache.current.delete(season));
        cache.current.set(season, promise);
      }
      return promise;
    },
    [match.league_id],
  );
  const button = (key: Panel, text: string) => (
    <button
      type="button"
      className={panel === key ? "on" : undefined}
      aria-expanded={panel === key}
      onClick={() => setPanel((current) => (current === key ? null : key))}
    >
      {text}
    </button>
  );

  return (
    <>
      <div className="seg" role="group" aria-label={t("matches:winProb.panelsLabel")} style={{ marginTop: 26 }}>
        {button("history", t("matches:winProb.historyButton"))}
        {button("table", t("matches:winProb.tableButton"))}
      </div>
      {panel === "history" && <History match={match} summary={summary} loadSeason={loadSeason} />}
      {panel === "table" && <TeamHitsTable match={match} loadSeason={loadSeason} />}
    </>
  );
}

type SortKey = "double" | "top";

/** Aciertos por equipo en la temporada del partido: en cada partido jugado,
 * si se cumplió el resultado más probable y la mejor doble oportunidad. */
function TeamHitsTable({ match, loadSeason }: { match: Match; loadSeason: LoadSeason }) {
  const { t } = useTranslation();
  const [sortKey, setSortKey] = useState<SortKey>("double");
  const data = useApi(() => loadSeason(match.season), [loadSeason, match.season]);

  const ranked = useMemo(() => {
    if (!data.data) return [];
    const rate = (c: HitCount) => (c.n ? c.hits / c.n : 0);
    const other: SortKey = sortKey === "double" ? "top" : "double";
    return [...data.data.teams].sort(
      (a, b) => rate(b[sortKey]) - rate(a[sortKey]) || rate(b[other]) - rate(a[other]) || b[sortKey].n - a[sortKey].n,
    );
  }, [data.data, sortKey]);

  if (data.loading) return <LoadingView label={t("matches:winProb.table.loading")} />;
  if (data.error) return <ErrorView message={t("matches:winProb.table.error")} />;
  if (!data.data || ranked.length === 0) return <p className="f-note">{t("matches:winProb.table.empty")}</p>;

  const columns: SortKey[] = ["top", "double"];
  const title = t("matches:winProb.table.title", { league: leagueName(match.league_code), season: formatSeason(match.season) });

  return (
    <div className="f-panel">
      <h3 className="f-h3">{title}</h3>
      <p className="f-note" style={{ marginTop: 4 }}>
        {t("matches:winProb.table.note", { n: MIN_TEAM_MATCHES })}
      </p>
      <div className="gt" role="table" aria-label={title} style={{ "--cols": "36px minmax(0, 1fr) 150px 170px", marginTop: 12, maxWidth: 820 } as CSSProperties}>
        <div className="gr gh" role="row">
          <span className="r" role="columnheader">
            #
          </span>
          <span role="columnheader">{t("matches:winProb.table.team")}</span>
          {columns.map((key) => (
            <span key={key} className={sortKey === key ? "r sorted" : "r"} role="columnheader" aria-sort={sortKey === key ? "descending" : "none"}>
              <button className="f-sort" type="button" onClick={() => setSortKey(key)}>
                {t(`matches:winProb.table.${key}`)} <span aria-hidden="true">{sortKey === key ? "▼" : ""}</span>
              </button>
            </span>
          ))}
        </div>
        {ranked.map((team, i) => {
          const current = team.team === match.home_team || team.team === match.away_team;
          const small = team.double.n < MIN_TEAM_MATCHES;
          return (
            <div key={team.team} className={`gr${current ? " cur" : ""}${small ? " dim" : ""}`} role="row">
              <span className="r f-note" role="cell">
                {i + 1}
              </span>
              <span role="cell">
                <span className="f-team">
                  <Crest team={team.team} league={match.league_code} size={20} />
                  {team.team}
                </span>
              </span>
              {columns.map((key) => (
                <HitsCell key={key} count={team[key]} className={sortKey === key ? "r sorted" : "r"} />
              ))}
            </div>
          );
        })}
        <div className="gr foot" role="row">
          <span role="cell" />
          <span role="cell" style={{ fontWeight: 700 }}>
            {t("matches:winProb.table.league")}
          </span>
          {columns.map((key) => (
            <HitsCell key={key} count={data.data!.league[key]} className="r" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** "79 %" y debajo "11 de 14"; el intervalo de confianza, al pasar por encima. */
function HitsCell({ count, className }: { count: HitCount; className: string }) {
  const { t } = useTranslation();
  if (count.n === 0) {
    return (
      <span className={className} role="cell">
        —
      </span>
    );
  }
  const pct = (x: number) => formatPct(Math.round(x * 100), 0);
  return (
    <span
      className={className}
      role="cell"
      title={t("matches:winProb.table.interval", { low: pct(wilsonLower(count.hits, count.n)), high: pct(wilsonUpper(count.hits, count.n)) })}
    >
      <b>{pct(count.hits / count.n)}</b>
      <span className="f-sub">{t("matches:winProb.table.hitsOf", { hits: count.hits, n: count.n })}</span>
    </span>
  );
}

function rateRest(t: (k: string, o?: Record<string, unknown>) => string, rate: Rate) {
  return t("matches:winProb.historyRate", {
    count: rate.n,
    hits: formatFixed(rate.hits, 0),
    n: formatFixed(rate.n, 0),
    low: formatPercent(rate.low, 1),
    high: formatPercent(rate.high, 1),
  });
}

/** Aciertos contados en la web -> la misma forma que los del resumen de la API. */
function toRate({ hits, n }: HitCount): Rate {
  return n === 0
    ? { n, hits, rate: null, low: null, high: null }
    : { n, hits, rate: hits / n, low: wilsonLower(hits, n), high: wilsonUpper(hits, n) };
}

/** "Histórico" en el selector de temporada del acierto de la liga. */
const ALL_SEASONS = "all";

/** Acierto de la liga por temporada (de primeras, la del partido) o en todo
 * el histórico, y la calibración por tramos (las 6 ligas). Una temporada se
 * cuenta en la web con los partidos jugados y sus porcentajes; el histórico
 * es el del resumen de la API. */
function History({ match, summary, loadSeason }: { match: Match; summary: ResultSummary; loadSeason: LoadSeason }) {
  const { t } = useTranslation();
  const league = summary.league!;
  const seasons = [...new Set([match.season, ...league.seasons])].sort().reverse();
  const [season, setSeason] = useState(match.season);
  const all = season === ALL_SEASONS;
  const data = useApi(() => (all ? Promise.resolve(null) : loadSeason(season)), [loadSeason, season]);
  const rates = all
    ? { top: league.top, double: league.double, always1x: league.always_1x }
    : data.data && {
        top: toRate(data.data.league.top),
        double: toRate(data.data.league.double),
        always1x: toRate(data.data.always1x),
      };
  const seasonLabel = (s: string) =>
    s === summary.current_season
      ? t("matches:winProb.historySeasonCurrent", { season: formatSeason(s) })
      : t("matches:winProb.historySeason", { season: formatSeason(s) });

  return (
    <div className="f-panel">
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px 16px" }}>
        <h3 className="f-h3">
          {all
            ? t("matches:winProb.historyTitle", { league: leagueName(league.league), seasons: seasonsRange(league.seasons) })
            : t("matches:winProb.historySeasonTitle", { league: leagueName(league.league), season: formatSeason(season) })}
        </h3>
        <select className="fld fld-s" aria-label={t("matches:winProb.historySelect")} value={season} onChange={(e) => setSeason(e.target.value)}>
          {seasons.map((s) => (
            <option key={s} value={s}>
              {seasonLabel(s)}
            </option>
          ))}
          <option value={ALL_SEASONS}>{t("matches:winProb.historyAll", { seasons: seasonsRange(league.seasons) })}</option>
        </select>
      </div>

      {!all && data.error ? (
        <ErrorView message={t("matches:winProb.historyError")} />
      ) : !rates || (!all && data.loading) ? (
        <LoadingView label={t("matches:winProb.historyLoading")} />
      ) : rates.top.n === 0 ? (
        <p className="f-note">{t("matches:winProb.historyEmpty")}</p>
      ) : (
        <>
          <div className="f-rates">
            {[
              { dt: t("matches:winProb.historyTop"), rate: rates.top },
              { dt: t("matches:winProb.historyDouble"), rate: rates.double },
            ].map((r) => (
              <div key={r.dt}>
                <p className="f-note" style={{ fontWeight: 600 }}>
                  {r.dt}
                </p>
                <p style={{ marginTop: 4 }}>
                  <b className="cond num" style={{ fontSize: 30 }}>
                    {formatPercent(r.rate.rate, 1)}
                  </b>{" "}
                  <span className="f-note">{rateRest(t, r.rate)}</span>
                </p>
              </div>
            ))}
          </div>
          <p className="f-note" style={{ marginTop: 12 }}>
            {t("matches:winProb.historyRef", { pct: formatPercent(rates.always1x.rate, 1) })}
          </p>
        </>
      )}

      <details className="f-det" style={{ marginTop: 12 }}>
        <summary>{t("matches:winProb.calibrationTitle")}</summary>
        <p className="f-note" style={{ marginTop: 4 }}>
          {t("matches:winProb.calibrationIntro")}
        </p>
        <div className="f-cal">
          <CalibrationTable
            caption={t("matches:winProb.calibrationDev", { seasons: seasonsRange(summary.dev_seasons) })}
            bins={summary.calibration_dev}
            lowSample={summary.low_sample_bin}
          />
          {summary.current_season && summary.calibration_current.length > 0 && (
            <CalibrationTable
              caption={t("matches:winProb.calibrationCurrent", { season: formatSeason(summary.current_season) })}
              bins={summary.calibration_current}
              lowSample={summary.low_sample_bin}
            />
          )}
        </div>
      </details>
    </div>
  );
}

function CalibrationTable({ caption, bins, lowSample }: { caption: string; bins: CalibrationBin[]; lowSample: number }) {
  const { t } = useTranslation();
  const head = [
    t("matches:winProb.calibrationBin"),
    t("matches:winProb.calibrationAnnounced"),
    t("matches:winProb.calibrationObserved"),
    t("matches:winProb.calibrationN"),
  ];
  return (
    <div className="gt" role="table" aria-label={caption} style={{ "--cols": "96px 1fr 1.6fr 70px" } as CSSProperties}>
      <p className="gt-cap">{caption}</p>
      <div className="gr gh" role="row">
        {head.map((h, i) => (
          <span key={h} className={i ? "r" : undefined} role="columnheader">
            {h}
          </span>
        ))}
      </div>
      {bins.map((b) => (
        <div key={b.low} className="gr" role="row">
          <span role="rowheader" style={{ fontWeight: 600 }}>
            {formatPct(Math.round(b.low * 100), 0)}–{formatPct(Math.round(b.high * 100), 0)}
          </span>
          <span className="r" role="cell">
            {formatPercent(b.mean_p, 1)}
          </span>
          <span className="r" role="cell">
            {formatPercent(b.observed, 1)}{" "}
            <span className="f-note">
              [{formatPercent(b.ci_low, 1)}; {formatPercent(b.ci_high, 1)}]
            </span>
          </span>
          <span className="r" role="cell">
            {formatFixed(b.n, 0)}
            {b.n < lowSample && <span className="f-low">{t("matches:winProb.lowSample")}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

import { useMemo, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getMatchPicks } from "../api/client";
import type { Match, MatchHistory, MatchPick, MatchResult } from "../api/types";
import { t } from "../i18n";
import { formatFixed, formatSeason, withPercent } from "../lib/format";
import type { MatchForecasts } from "../lib/forecasts";
import { leagueName } from "../lib/leagues";
import { kindSentence, matchPickNote, matchPickText } from "../lib/matchPick";
import {
  agreesWithDuel,
  cornerDuelPicks,
  duelInlineText,
  evidenceText,
  MAX_PICKS,
  pickOutcome,
  probablePicks,
  RIVAL_STATE_LABEL,
  strengthLabel,
  summarizeByStrength,
  summarizeByTeam,
  type PicksSummary,
  type ProbablePick,
  type Strength,
  type TeamPicksRecord,
} from "../lib/patterns";
import { BAND_LABEL, isCalibratedLeague, predictabilityNote, type Band } from "../lib/predictability";
import { ROUTES } from "../lib/routes";
import { sampleLabel, sampleTier } from "../lib/sampleLevel";
import { useApi } from "../lib/useApi";
import { usePlayedPicks } from "../lib/usePlayedPicks";
import { useMatchPredictability } from "../lib/usePredictability";
import { predictabilityTitle } from "../lib/predictabilityText";

import { Corner } from "./s4f/Corner";
import { Crest } from "./s4f/Crest";
import { EmptyView, ErrorView, LoadingView } from "./StatusView";

/** Acierto de los picks ya jugados de la temporada, por nivel de fuerza. */
interface SeasonRecord {
  /** "LaLiga" y "26/27": el ambito de las cifras. */
  league: string;
  season: string;
  /** Partido ya jugado: las cifras son las de antes de este partido. */
  played: boolean;
  byStrength: Record<Strength | "total", PicksSummary> | null;
  /** Por equipo (los picks de su historial); null mientras se calcula. */
  byTeam: Map<number, TeamPicksRecord> | null;
}

const pct = (x: number | null) => (x === null ? "—" : withPercent(String(Math.round(x * 100))));
const OUTCOME_TEXT = { hit: "✓", miss: "✗", unknown: "—" } as const;

/** 02 · Picks de la ficha (frontend/DESIGN.md §5): predecibilidad, el pick del
 * partido en grande y los patrones de alta frecuencia de los dos equipos,
 * contrastados con el rival, como ranking con córner; luego el duelo de
 * córners. Frecuencia histórica: nunca una promesa. */
export function ProbablePicks({
  match,
  history,
  loading,
  error,
  forecasts,
}: {
  match: Match;
  history: MatchHistory | null;
  loading: boolean;
  error: string | null;
  /** Con el duelo de córners ya guardado en el backend (null mientras carga). */
  forecasts: MatchForecasts | null;
}) {
  const { t } = useTranslation();
  const picks = useMemo(() => (history ? probablePicks(match, history.matches, undefined, history.context ?? []) : []), [match, history]);
  const played = history?.played ?? null;
  const duel = forecasts?.duel ?? null;
  const duelPicks = useMemo(
    () =>
      history
        ? cornerDuelPicks(match, history.matches, history.context ?? [])
            .filter((pick) => agreesWithDuel(pick, duel))
            .map((pick) => ({ pick, hit: played ? pickOutcome(pick, played) : undefined }))
        : [],
    [match, history, played, duel],
  );

  const seasonData = useMemo(
    () =>
      history
        ? {
            key: `${match.league_id}|${match.season}`,
            played: history.matches.filter((m) => m.season === match.season),
            history: history.matches,
          }
        : null,
    [history, match.league_id, match.season],
  );
  const check = usePlayedPicks(seasonData);
  const byTeam = useMemo(
    () => (check.results ? new Map(summarizeByTeam(check.results).map((r) => [r.teamId, r])) : null),
    [check.results],
  );
  const record: SeasonRecord = {
    league: leagueName(match.league_code),
    season: formatSeason(match.season),
    played: played !== null,
    byStrength: check.results ? summarizeByStrength(check.results) : null,
    byTeam,
  };
  const outcomes = played ? picks.map((pick) => pickOutcome(pick, played)) : [];
  const decided = outcomes.filter((o) => o !== null);
  const hits = decided.filter(Boolean).length;
  const [open, setOpen] = useState<number[]>([0]);

  return (
    <>
      <p className="f-lead" style={{ marginTop: 10 }}>
        {played ? t("picks:probable.introPlayed") : t("picks:probable.intro", { max: MAX_PICKS })}
      </p>
      {history && <PredictabilityBlock match={match} picks={picks} history={history.matches} />}
      <MatchPickHero match={match} />

      {played && decided.length > 0 && (
        <p style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px", marginTop: 22, fontSize: 16 }}>
          <span>
            <Trans i18nKey="picks:probable.playedSummary" values={{ hits, decided: decided.length }} components={{ bold: <strong /> }} />
          </span>
          <span className="f-qs" aria-hidden="true">
            {decided.map((o, i) => (
              <span key={i} className={o ? "f-q h" : "f-q m"} style={{ width: 14, height: 14 }} />
            ))}
          </span>
        </p>
      )}

      {loading && !history && <LoadingView label={t("picks:probable.loading")} />}
      {history?.context && history.context.length > 0 && <p className="f-note">{t("picks:probable.championsNote")}</p>}
      {error && <ErrorView message={t("picks:probable.error", { error })} />}
      {history && picks.length === 0 && <EmptyView message={t("picks:probable.empty")} />}

      {picks.length > 0 && (
        <>
          <div className="pk-head" aria-hidden="true">
            <span>{t("picks:row.met")}</span>
            <span>{t("picks:row.pattern")}</span>
            <span>{t("picks:row.rival")}</span>
            <span>{t("picks:row.league")}</span>
            <span />
          </div>
          {picks.map((pick, i) => (
            <PickRow
              key={`${pick.side}-${pick.family}-${pick.option.key}`}
              pick={pick}
              index={i}
              league={match.league_code}
              played={played}
              record={record}
              open={open.includes(i)}
              onToggle={() => setOpen((now) => (now.includes(i) ? now.filter((x) => x !== i) : [...now, i]))}
            />
          ))}
        </>
      )}

      {history && forecasts && <DuelBlock match={match} forecast={duel} picks={duelPicks} played={played} />}

      <details className="f-det" style={{ marginTop: 18 }}>
        <summary>{t("picks:probable.method.title")}</summary>
        <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
          {(["pattern", "contexts", "lines", "rival", "strength"] as const).map((k) => (
            <li key={k} className="f-note" style={{ marginTop: 6, maxWidth: 900 }}>
              {t(`picks:probable.method.${k}`)}
            </li>
          ))}
        </ul>
      </details>
      <p className="f-note" style={{ marginTop: 14 }}>
        {t("picks:probable.disclaimer")}{" "}
        <Link className="f-link" to={ROUTES.probablePicks}>
          {t("picks:probable.historyLink")}
        </Link>
      </p>
    </>
  );
}

/** Predecibilidad del partido: índice 0-100 en tres bandas (en uno jugado, la
 * de antes del partido); al pasar por encima, cómo acertó esa banda. */
function PredictabilityBlock({ match, picks, history }: { match: Match; picks: ProbablePick[]; history: MatchResult[] }) {
  const { t } = useTranslation();
  const { data, value } = useMatchPredictability(match, picks, history);
  if (!isCalibratedLeague(match.league_code)) {
    return (
      <p className="f-note" style={{ marginTop: 14 }}>
        {t("picks:predictability.uncalibratedTitle")}
      </p>
    );
  }
  if (!data || value === null) return null;
  if (value === "sin-picks") {
    return (
      <p className="f-note" style={{ marginTop: 14 }}>
        {t("picks:predictability.chipNoPicks")}
      </p>
    );
  }
  const index = Math.round(value.index);
  const bands: Band[] = ["baja", "media", "alta"];
  return (
    <div className="pd" title={predictabilityTitle(data, value, match.status === "historical")}>
      <p className="f-kick" style={{ color: "var(--ink)" }}>
        {t("matches:detail.summary.predictability")}
      </p>
      <div className="pd-row">
        <span className="pd-val">
          <b className="cond num">{index}</b>
          <span className="f-note">/100</span>
          <b className="pd-lvl">{BAND_LABEL[value.band]}</b>
        </span>
        <span className="pd-scale" role="img" aria-label={t("picks:predictability.aria", { index, level: BAND_LABEL[value.band] })}>
          <span className="pd-bands">
            {bands.map((b, i) => (
              <span key={b} className={`pd-band b${i}${b === value.band ? " on" : ""}`}>
                <i />
                <span>{BAND_LABEL[b]}</span>
              </span>
            ))}
          </span>
          <span className="pd-mark" style={{ left: `${index}%` }} />
        </span>
      </div>
      <p className="f-note" style={{ marginTop: 8 }}>
        {predictabilityNote()}
      </p>
    </div>
  );
}

/** El pick del partido, en grande: su córner con la probabilidad del modelo,
 * el texto con el escudo de su equipo y las barras modelo / base de la liga. */
function MatchPickHero({ match }: { match: Match }) {
  const { t } = useTranslation();
  const { data, loading, error } = useApi(() => getMatchPicks([match.id]), [match.id]);
  const entry = data?.matches[String(match.id)];
  const isPlayed = match.status === "historical";
  if (loading && !data) return <LoadingView label={t("picks:matchPick.calculating")} />;
  if (error) return <p className="f-note">{t("picks:matchPick.error", { error })}</p>;
  if (entry?.status === "uncalibrated") return <p className="f-note" style={{ marginTop: 14 }}>{t("picks:matchPick.uncalibrated")}</p>;
  if (entry?.status !== "pick" || !entry.pick) return <p className="f-note" style={{ marginTop: 14 }}>{t("picks:matchPick.none")}</p>;
  const pick: MatchPick = entry.pick;
  const model = Math.round(pick.p * 100);
  const base = Math.round(pick.base * 100);
  const team = pick.side === "home" ? match.home_team : pick.side === "away" ? match.away_team : null;
  return (
    <div className="pk-hero">
      <div className="pk-hero-g">
        <Corner pct={model} size={132} delay="0.1s" />
        <span className="cond num" style={{ fontSize: 54, lineHeight: 0.9 }}>
          {model}
          <span style={{ fontSize: "0.5em" }}> %</span>
        </span>
        <span className="f-note" style={{ textAlign: "center" }}>
          {t("picks:matchPick.modelProbability")}
        </span>
      </div>
      <div style={{ minWidth: 0 }}>
        <p className="f-kick">
          {t("picks:matchPick.title")}
          {isPlayed && ` · ${t("picks:matchPick.beforeMatch")}`}
        </p>
        <p style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px", marginTop: 8 }}>
          <span className="f-team cond" style={{ fontSize: "clamp(30px, 3.4vw, 44px)", lineHeight: 1 }}>
            {team && <Crest team={team} league={match.league_code} size={40} />}
            {matchPickText(pick, match.home_team, match.away_team)}
          </span>
          {isPlayed && pick.hit !== null && (
            <span className={pick.hit ? "f-chip f-out ok" : "f-chip f-out ko"}>{pick.hit ? t("picks:matchPick.hit") : t("picks:matchPick.miss")}</span>
          )}
        </p>
        <div className="pk-two" style={{ marginTop: 16, maxWidth: 560 }}>
          <span className="lbl">
            <span>{t("picks:matchPick.model")}</span>
            <b className="num">{withPercent(String(model))}</b>
          </span>
          <span className="f-track" style={{ height: 10 }}>
            <span className="f-fill" style={{ width: `${model}%`, background: "var(--c4)" }} />
          </span>
          <span className="lbl" style={{ marginTop: 4 }}>
            <span>{t("picks:matchPick.base")}</span>
            <b className="num">{withPercent(String(base))}</b>
          </span>
          <span className="f-track" style={{ height: 10 }}>
            <span className="f-fill" style={{ width: `${base}%` }} />
          </span>
        </div>
        {kindSentence(pick.kind, data!.kinds[pick.kind]) && (
          <p className="f-note" style={{ marginTop: 14, maxWidth: 900 }}>
            {kindSentence(pick.kind, data!.kinds[pick.kind])}
          </p>
        )}
        <p className="f-note" style={{ marginTop: 6, maxWidth: 900 }}>
          {matchPickNote()}
        </p>
      </div>
    </div>
  );
}

/** Cuadritos de una muestra: los aciertos primero, en verde; luego los fallos. */
function Squares({ hits, total }: { hits: number; total: number }) {
  return (
    <span className="f-qs" aria-hidden="true" style={{ verticalAlign: "middle", marginLeft: 6 }}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i < hits ? "f-q h" : "f-q m"} />
      ))}
    </span>
  );
}

/** Un pick como fila de ranking: córner con su %, el patrón, el respaldo del
 * rival y la barra frente a la liga; al desplegarlo, la evidencia. */
function PickRow({
  pick,
  index,
  league,
  played,
  record,
  open,
  onToggle,
}: {
  pick: ProbablePick;
  index: number;
  league: string;
  played: MatchResult | null;
  record: SeasonRecord;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const { rate, rival } = pick;
  const p = rate.total ? Math.round((100 * rate.hits) / rate.total) : 0;
  const hit = played ? pickOutcome(pick, played) : undefined;
  const outcome = hit === undefined ? null : hit === null ? "unknown" : hit ? "hit" : "miss";
  const low = sampleTier(rate.total) === "low";
  const leaguePct = pick.leagueRate === null ? null : Math.round(pick.leagueRate * 100);
  const rivalRate = rival.rate && rival.rate.total > 0 ? rival.rate : null;
  const by = record.byStrength;
  const levels: Strength[] = pick.strength === "baja" ? ["alta", "media", "baja"] : ["alta", "media"];

  return (
    <div>
      <button className={`pk-row${outcome === "hit" ? " y" : outcome === "miss" ? " n" : ""}`} type="button" aria-expanded={open} onClick={onToggle}>
        <span className="pk-pct">
          <Corner pct={p} size={44} low={low} delay={`${(0.1 + index * 0.06).toFixed(2)}s`} />
          <span>
            <b className="cond num" style={{ fontSize: 30, lineHeight: 1 }}>
              {p}
              <span style={{ fontSize: "0.55em" }}> %</span>
            </b>
            <span className="f-note num" style={{ display: "block" }}>
              {rate.hits}/{rate.total}
            </span>
          </span>
        </span>
        <span style={{ minWidth: 0 }}>
          <span className="pk-st">{pick.text}</span>
          <span className="pk-meta">
            <span className="f-team" style={{ color: "var(--ink)", fontWeight: 600 }}>
              <Crest team={pick.team} league={league} size={20} />
              {pick.team}
            </span>
            <span className={`str-m ${pick.strength}`} title={t("picks:strength.hint")}>
              <span className="str-bars" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {strengthLabel(pick.strength)}
            </span>
            {low && (
              <span className="f-sample" style={{ margin: 0 }}>
                <span className="f-hatch" aria-hidden="true" />
                {sampleLabel(rate.total)} <span className="num f-note">n={rate.total}</span>
              </span>
            )}
            {outcome && (
              <span className={outcome === "hit" ? "f-chip f-out ok" : outcome === "miss" ? "f-chip f-out ko" : "f-chip f-out"}>
                {OUTCOME_TEXT[outcome]} {t(`picks:outcome.${outcome}`)}
              </span>
            )}
          </span>
        </span>
        <span className="pk-rival">
          <span className={rival.state === "backed" ? "pk-rst backed" : "pk-rst partial"}>{RIVAL_STATE_LABEL[rival.state]}</span>
          <span className="f-team" style={{ marginTop: 4 }}>
            <Crest team={rival.team} league={league} size={20} />
            <span>{rival.team}</span>
            {rivalRate && (
              <b className="num" style={{ marginLeft: 4 }}>
                {rivalRate.hits}/{rivalRate.total}
              </b>
            )}
          </span>
        </span>
        <span className="pk-two">
          <span className="lbl">
            <span>{pick.team}</span>
            <b className="num">{withPercent(String(p))}</b>
          </span>
          <span className="f-track" style={{ height: 6 }}>
            <span className="f-fill" style={{ width: `${p}%`, background: "var(--c4)" }} />
          </span>
          {leaguePct !== null && (
            <>
              <span className="lbl">
                <span>{t("picks:row.wholeLeague")}</span>
                <b className="num">{withPercent(String(leaguePct))}</b>
              </span>
              <span className="f-track" style={{ height: 6 }}>
                <span className="f-fill" style={{ width: `${leaguePct}%` }} />
              </span>
            </>
          )}
        </span>
        <svg className="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="pk-detail">
          <p>
            <b>{pick.team}:</b> {evidenceText(rate.hits, rate.total, pick.context)}. <Squares hits={rate.hits} total={rate.total} />
          </p>
          <p style={{ marginTop: 6 }}>
            <b>{rival.team}:</b> {rivalSentence(pick)}
            {rivalRate && <Squares hits={rivalRate.hits} total={rivalRate.total} />}
          </p>
          {pick.leagueRate !== null && <p style={{ marginTop: 6 }}>{t("picks:probable.leagueRate", { pct: pct(pick.leagueRate) })}</p>}
          <p className="f-note" style={{ marginTop: 8 }}>
            <TeamRecordText record={record} teamId={pick.teamId} />
          </p>
          <p className="f-note" style={{ marginTop: 4 }}>
            {t(record.played ? "picks:strengthInfo.titlePlayed" : "picks:strengthInfo.title", { league: record.league, season: record.season })}:{" "}
            {by === null
              ? t("picks:strengthInfo.calculating")
              : by.total.total === 0
                ? t("picks:strengthInfo.none")
                : levels.map((l) => (
                    <span key={l} className={l === pick.strength ? "fw" : undefined}>
                      {strengthLabel(l)} {pct(by[l].rate)} ({t("picks:strengthInfo.count", { hits: by[l].hits, total: by[l].total })}){" "}
                    </span>
                  ))}
          </p>
          <p className="f-note" style={{ marginTop: 4 }}>
            {t("picks:strength.hint")}
          </p>
        </div>
      )}
    </div>
  );
}

/** Acierto de los picks del equipo esta temporada, en fuerza alta y media,
 * siempre con cuantos picks hay detras. */
function TeamRecordText({ record, teamId }: { record: SeasonRecord; teamId: number }) {
  const { t } = useTranslation();
  if (record.byTeam === null) return <>{t("picks:teamRecord.calculating")}</>;
  const team = record.byTeam.get(teamId);
  const scope = { season: record.season };
  if (!team || team.top.total === 0) return <>{t(record.played ? "picks:teamRecord.nonePlayed" : "picks:teamRecord.none", scope)}</>;
  const level = (key: "high" | "medium", s: PicksSummary) =>
    s.total === 0 ? (
      <span>{t(`picks:teamRecord.${key}None`)}</span>
    ) : (
      <span>
        <Trans i18nKey={`picks:teamRecord.${key}`} values={{ pct: pct(s.rate), total: s.total }} components={{ bold: <strong /> }} />
      </span>
    );
  return (
    <>
      {t(record.played ? "picks:teamRecord.prefixPlayed" : "picks:teamRecord.prefix", scope)} {level("high", team.alta)} · {level("medium", team.media)}
    </>
  );
}

/** Lo que hizo el rival, con su muestra. */
function rivalSentence(pick: ProbablePick): string {
  const { rival } = pick;
  if (!rival.crossable) return t("picks:rivalSentence.notCrossable");
  if (!rival.rate || !rival.context || rival.rate.total === 0) return t("picks:rivalSentence.noMatches");
  const sentence = pick.matchLevel
    ? t("picks:rivalSentence.match", { evidence: evidenceText(rival.rate.hits, rival.rate.total, rival.context) })
    : t("picks:rivalSentence.team", {
        event: rival.text,
        evidence: evidenceText(rival.rate.hits, rival.rate.total, rival.context, true),
      });
  return rival.state === "none" ? `${sentence} ${t("picks:rivalSentence.fewMatches")}` : sentence;
}

interface DuelPick {
  pick: ProbablePick;
  /** Partido jugado: si se cumplió (null sin dato). */
  hit?: boolean | null;
}

/** Duelo de córners: quién saca más (modelo de lib/cornerDuel.ts), y si ya se
 * jugó, quién lo ganó; con el pick muy probable del duelo, si lo hay. */
function DuelBlock({
  match,
  forecast,
  picks,
  played,
}: {
  match: Match;
  forecast: MatchForecasts["duel"];
  picks: DuelPick[];
  played: MatchResult | null;
}) {
  const { t } = useTranslation();
  const home = played?.home_stats?.corners;
  const away = played?.away_stats?.corners;
  const result = home == null || away == null ? null : { home, away };
  const teams = { home: match.home_team, away: match.away_team };
  const probs = forecast ? [forecast.home, forecast.draw, forecast.away] : null;
  const fav = probs ? probs.indexOf(Math.max(...probs)) : -1;
  const labels = [t("picks:duel.teamMore", { team: match.home_team }), t("picks:duel.same"), t("picks:duel.teamMore", { team: match.away_team })];
  const actual = result ? (result.home > result.away ? 0 : result.home === result.away ? 1 : 2) : -1;
  const winner = actual === 0 ? match.home_team : actual === 2 ? match.away_team : null;
  return (
    <div className="f-duel">
      <h3 className="f-h3" style={{ fontSize: 20 }}>
        {t("picks:duel.title")}
      </h3>
      {!forecast || !probs ? (
        <p className="f-note" style={{ marginTop: 8 }}>
          {t("picks:duel.empty")}
        </p>
      ) : (
        <>
          <div
            className="pf-bar"
            aria-hidden="true"
            style={{ marginTop: 12, height: 10, gridTemplateColumns: probs.map((v) => `${Math.max(Math.round(v * 100), 1)}fr`).join(" ") }}
          >
            <span className="sl" />
            <span className="sd" />
            <span className="sv" />
          </div>
          <div className="f-duel-probs">
            {labels.map((label, i) => (
              <div key={label} className={i === fav ? "fav" : undefined}>
                <p>
                  {label}
                  {result && i === fav && <span className={actual === fav ? "mk ok" : "mk ko"} />}
                </p>
                <b className="cond num">{pct(probs[i])}</b>
                {result && i === actual && (
                  <span className="f-tagk" style={{ marginTop: 6 }}>
                    {t("matches:winProb.actual")}
                  </span>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {result && forecast && (
        <p className={actual === fav ? "f-chip f-out ok" : "f-chip f-out ko"} style={{ display: "block", marginTop: 12 }}>
          {t(actual === fav ? "picks:duel.verdictHit" : "picks:duel.verdictMiss", { label: labels[fav], pct: pct(probs![fav]) })}
        </p>
      )}
      {forecast && (
        <p className="f-duel-p">
          {t("picks:duel.summary", {
            ...teams,
            homePct: pct(forecast.homeNotLose),
            awayPct: pct(forecast.awayNotLose),
            homeExpected: formatFixed(forecast.homeExpected, 1),
            awayExpected: formatFixed(forecast.awayExpected, 1),
          })}
        </p>
      )}
      {result && (
        <p className="f-duel-p">
          {winner
            ? t("picks:duel.resultWinner", { ...teams, homeCorners: result.home, awayCorners: result.away, winner })
            : t("picks:duel.resultDraw", { ...teams, homeCorners: result.home, awayCorners: result.away })}
        </p>
      )}
      {picks.map(({ pick, hit }) => {
        const evidence = evidenceText(pick.rate.hits, pick.rate.total, pick.context);
        const state = RIVAL_STATE_LABEL[pick.rival.state];
        return (
          <p key={`${pick.side}-${pick.option.key}`} className="f-duel-p">
            <span className="f-tagk">{t("picks:duel.pickLabel")}</span>{" "}
            <Trans i18nKey="picks:duel.pickText" values={{ team: pick.team, text: duelInlineText(pick, false) }} components={{ bold: <strong /> }} />{" "}
            <span className={`str-m ${pick.strength}`}>
              <span className="str-bars" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {strengthLabel(pick.strength)}
            </span>
            {hit !== undefined && (
              <span className={hit === null ? "f-chip f-out" : hit ? "f-chip f-out ok" : "f-chip f-out ko"} style={{ marginLeft: 8 }}>
                {hit === null ? t("picks:duel.noData") : hit ? `✓ ${t("picks:outcome.hit")}` : `✗ ${t("picks:outcome.miss")}`}
              </span>
            )}
            <span className="f-note" style={{ display: "block", marginTop: 4 }}>
              {pick.rival.rate && pick.rival.rate.total > 0
                ? t("picks:duel.evidenceWithRival", {
                    evidence,
                    state,
                    team: pick.rival.team,
                    text: duelInlineText(pick, true),
                    hits: pick.rival.rate.hits,
                    count: pick.rival.rate.total,
                  })
                : t("picks:duel.evidenceNoRival", { evidence, state })}
            </span>
          </p>
        );
      })}
      <p className="f-note f-duel-p">
        {t("picks:duel.note")}
        {forecast && ` ${t("picks:duel.noteSample", { home: forecast.homeMatches, away: forecast.awayMatches })}`}
      </p>
    </div>
  );
}

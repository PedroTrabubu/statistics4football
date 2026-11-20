import { useMemo } from "react";
import { Trans, useTranslation } from "react-i18next";
import type { Match, MatchPick, MatchResult, ResultProbabilities } from "../../api/types";
import { formatFixed, withPercent } from "../../lib/format";
import type { MatchForecasts } from "../../lib/forecasts";
import { pickOutcome, priorMatches, type ProbablePick } from "../../lib/patterns";
import { BAND_EDGES, BAND_LABEL, isCalibratedLeague, upcomingPredictability, type PredictabilityValue } from "../../lib/predictability";
import { headToHeadSummary, outcomeOf, teamRecent } from "../../lib/recentMatches";
import {
  DOUBLE_CHANCES,
  HIGH_CONFIDENCE,
  OUTCOMES,
  bestDoubleChance,
  doubleChanceHit,
  doubleChances,
  outcomeOf as resultOf,
  roundTo100,
} from "../../lib/resultProbabilities";
import type { StandingRow } from "../../lib/standings";
import { usePredictability } from "../../lib/usePredictability";
import { Corner } from "../s4f/Corner";
import { Crest } from "../s4f/Crest";

const FORM_SHOWN = 10;
const pct = (x: number) => withPercent(String(Math.round(x * 100)));

/** Resumen de la ficha (frontend/DESIGN.md §5): dos filas de tres tarjetas,
 * cada una con lo esencial de su sección y enlace a ella. Las predicciones
 * mandan: Resultado, Picks, Estadísticas; luego el contexto: Clasificación,
 * Forma y Enfrentamientos. */
export function FichaSummary({
  match,
  prediction,
  matchPick,
  picks,
  history,
  played: playedMatch,
  forecasts,
  table,
  recent,
  number,
  onGo,
}: {
  match: Match;
  prediction: ResultProbabilities | null;
  matchPick: MatchPick | null;
  picks: ProbablePick[] | null;
  history: MatchResult[] | null;
  /** El propio partido, ya jugado, con sus estadísticas. */
  played: MatchResult | null;
  forecasts: MatchForecasts | null;
  table: StandingRow[] | null;
  recent: { home: MatchResult[]; away: MatchResult[]; h2h: MatchResult[] } | null;
  /** Número de cada sección («01»…); vacío si la sección no está. */
  number: (id: string) => string;
  onGo: (id: string) => void;
}) {
  const { t } = useTranslation();
  const isPlayed = match.status === "historical";
  const actual = isPlayed && match.home_goals !== null && match.away_goals !== null ? resultOf(match.home_goals, match.away_goals) : null;
  const card = (id: string, title: string) => ({
    href: `#${id}`,
    onClick: () => onGo(id),
    kicker: `${number(id)} · ${title}`,
  });

  // 01 · Resultado
  const probs =
    prediction?.status === "ok" && prediction.p_home !== null && prediction.p_draw !== null && prediction.p_away !== null
      ? [prediction.p_home, prediction.p_draw, prediction.p_away]
      : null;
  const pcts = probs ? roundTo100(probs) : null;
  const top = probs ? probs.indexOf(Math.max(...probs)) : -1;
  const best = probs ? bestDoubleChance(probs) : -1;
  const dcProb = probs ? doubleChances(probs) : null;
  const dcPct = pcts ? doubleChances(pcts) : null;
  const label = (i: number) =>
    i === 1 ? t("matches:winProb.draw") : t("matches:winProb.win", { team: i === 0 ? match.home_team : match.away_team });
  const mark = (hit: boolean) => (hit ? "mk ok" : "mk ko");

  // 02 · Picks (predecibilidad por jugar; aciertos si ya se jugó)
  const data = usePredictability();
  const predictability: PredictabilityValue | null = useMemo(() => {
    if (!data || !isCalibratedLeague(match.league_code)) return null;
    if (isPlayed) return data.matches?.[String(match.id)] ?? null;
    if (!picks || picks.length === 0 || !history || !data.model) return null;
    return upcomingPredictability(match, picks, priorMatches(match, history), data.model);
  }, [data, match, isPlayed, picks, history]);
  const outcomes = isPlayed && playedMatch && picks ? picks.map((p) => pickOutcome(p, playedMatch)) : [];
  const decided = outcomes.filter((o) => o !== null);
  const hits = decided.filter(Boolean).length;
  const band = predictability ? (predictability.index >= BAND_EDGES[1] ? 2 : predictability.index >= BAND_EDGES[0] ? 1 : 0) : -1;

  // 03 · Estadísticas
  const stats: { key: "shots" | "shots_on_target" | "corners" | "fouls" }[] = [
    { key: "shots" },
    { key: "shots_on_target" },
    { key: "corners" },
    { key: "fouls" },
  ];
  const tiles = stats
    .map(({ key }) => {
      const f = forecasts?.stats?.[key];
      const predicted = f ? f.home + f.away : null;
      if (isPlayed) {
        const h = playedMatch?.home_stats?.[key];
        const a = playedMatch?.away_stats?.[key];
        if (h == null || a == null) return null;
        return {
          v: String(h + a),
          l:
            predicted !== null
              ? t("matches:detail.summary.statPrev", { label: t(`matches:detail.summary.stat.${key}`), v: formatFixed(predicted, 1) })
              : t(`matches:detail.summary.stat.${key}`),
        };
      }
      return predicted === null ? null : { v: formatFixed(predicted, 1), l: t(`matches:detail.summary.stat.${key}`) };
    })
    .filter((x): x is { v: string; l: string } => x !== null);
  const duel = forecasts?.duel ?? null;
  const corners =
    isPlayed && playedMatch?.home_stats?.corners != null && playedMatch.away_stats?.corners != null
      ? [playedMatch.home_stats.corners, playedMatch.away_stats.corners]
      : null;
  const duelFav = duel ? (duel.home >= duel.away ? 0 : 1) : -1;
  const duelHit = duel && corners ? (duelFav === 0 ? corners[0] > corners[1] : corners[1] > corners[0]) : null;

  // 04 · Clasificación
  const pos = new Map<number, number>();
  table?.forEach((row, i) => row.played > 0 && pos.set(row.id, i + 1));
  const sides = [match.home_team_id, match.away_team_id].map((tid) => table?.find((r) => r.id === tid) ?? null);
  const standingsOk = sides.every((r) => r && pos.has(r.id));

  // 05 · Forma y 06 · Enfrentamientos
  const forms = recent
    ? [
        { name: match.home_team, views: teamRecent(recent.home, match.home_team_id).slice(0, FORM_SHOWN) },
        { name: match.away_team, views: teamRecent(recent.away, match.away_team_id).slice(0, FORM_SHOWN) },
      ]
    : null;
  const h2h = recent ? headToHeadSummary(teamRecent(recent.h2h, match.home_team_id)) : null;

  return (
    <div className="sum-wrap" aria-label={t("matches:detail.summary.label")}>
      <p className="sum-group">{t("matches:detail.group.model")}</p>
      <div className="sum">
        {(() => {
          const c = card("porcentajes", t("matches:detail.section.probabilities.label"));
          return (
            <a className="sum-t" href={c.href} onClick={c.onClick}>
              <span className="sum-k">
                <span>{c.kicker}</span>
              </span>
              {pcts && (
                <span className="pf" style={{ gap: 8 }}>
                  <span className="pf-nums" style={{ gridTemplateColumns: pcts.map((v) => `${Math.max(v, 14)}fr`).join(" ") }}>
                    {OUTCOMES.map((o, i) => (
                      <span key={o} className="f-num">
                        <span className={i === top ? "n fav f-mid" : "n f-mid"}>
                          {pcts[i]}
                          <small> %</small>
                        </span>
                        <span className="f-note" style={{ fontSize: 12 }}>
                          {label(i)}
                          {i === top && actual && <span className={mark(actual === o)} />}
                        </span>
                      </span>
                    ))}
                  </span>
                  <span className="pf-bar" style={{ gridTemplateColumns: pcts.map((v) => `${Math.max(v, 1)}fr`).join(" ") }}>
                    <span className="sl" />
                    <span className="sd" />
                    <span className="sv" />
                  </span>
                </span>
              )}
              {dcPct && dcProb && best >= 0 && (
                <span className="sum-line">
                  <span className="f-note">{t("matches:detail.summary.bestDc")}</span>
                  <span>
                    <b className="num">{DOUBLE_CHANCES[best]}</b>{" "}
                    {t(`matches:winProb.dc${DOUBLE_CHANCES[best]}`, { home: match.home_team, away: match.away_team })}{" "}
                    <b className="num">{withPercent(String(dcPct[best]))}</b>
                    {actual && <span className={mark(doubleChanceHit(DOUBLE_CHANCES[best], actual))} />}
                  </span>
                  {dcProb[best] >= HIGH_CONFIDENCE && <span className="dc-conf">{t("matches:winProb.highConfidence")}</span>}
                </span>
              )}
            </a>
          );
        })()}

        {(() => {
          const c = card("picks", t("matches:detail.section.picks.label"));
          return (
            <a className="sum-t" href={c.href} onClick={c.onClick}>
              <span className="sum-k">
                <span>{c.kicker}</span>
              </span>
              {matchPick ? (
                <span style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <Corner pct={Math.round(matchPick.p * 100)} size={58} />
                  <span style={{ minWidth: 0 }}>
                    <span className="sum-pl">{t("matches:detail.summary.pickOfMatch")}</span>
                    <span className="cond" style={{ display: "block", fontSize: 22, lineHeight: 1.05 }}>
                      {matchPick.text}
                    </span>
                    <span className="f-note" style={{ display: "block", marginTop: 4 }}>
                      <Trans
                        i18nKey="matches:detail.summary.modelLeague"
                        values={{ p: pct(matchPick.p), base: pct(matchPick.base) }}
                        components={{ bold: <b style={{ color: "var(--ink)" }} /> }}
                      />
                    </span>
                    {isPlayed && matchPick.hit !== null && (
                      <span className={matchPick.hit ? "f-chip f-out ok sum-out" : "f-chip f-out ko sum-out"}>
                        {matchPick.hit ? t("matches:detail.datum.hit") : t("matches:detail.datum.miss")}
                      </span>
                    )}
                  </span>
                </span>
              ) : (
                <span className="f-note">{t("matches:detail.datum.pickNone")}</span>
              )}
              {!isPlayed && predictability && (
                <span className="sum-line">
                  <span className="f-note">{t("matches:detail.summary.predictability")}</span>
                  <span className="pd-mini">
                    <b className="num">{Math.round(predictability.index)}</b>
                    <span className="f-note">/100</span> <b>{BAND_LABEL[predictability.band]}</b>
                    <span className="pd-scale" style={{ minWidth: 0 }}>
                      <span className="pd-bands">
                        {[0, 1, 2].map((b) => (
                          <span key={b} className={`pd-band b${b}${b === band ? " on" : ""}`}>
                            <i />
                          </span>
                        ))}
                      </span>
                      <span className="pd-mark" style={{ left: `${Math.round(predictability.index)}%`, height: 16 }} />
                    </span>
                  </span>
                </span>
              )}
              {isPlayed && decided.length > 0 && (
                <span className="sum-line">
                  <span style={{ fontSize: 14 }}>
                    <Trans i18nKey="picks:probable.playedSummary" values={{ hits, decided: decided.length }} components={{ bold: <strong /> }} />
                  </span>
                  <span className="f-qs" aria-hidden="true">
                    {decided.map((o, i) => (
                      <span key={i} className={o ? "f-q h" : "f-q m"} style={{ width: 16, height: 16 }} />
                    ))}
                  </span>
                </span>
              )}
            </a>
          );
        })()}

        {number("estadisticas") &&
          (() => {
            const c = card(
              "estadisticas",
              isPlayed ? t("matches:detail.section.stats.label") : t("matches:detail.section.stats.labelPredicted"),
            );
            return (
              <a className="sum-t" href={c.href} onClick={c.onClick}>
                <span className="sum-k">
                  <span>{c.kicker}</span>
                </span>
                {tiles.length > 0 && (
                  <span className="sum-st">
                    {tiles.map((x) => (
                      <span key={x.l}>
                        <b className="cond num">{x.v}</b>
                        <span className="f-note">{x.l}</span>
                      </span>
                    ))}
                  </span>
                )}
                {duel && (
                  <span className="sum-line">
                    <span className="f-note">{t("picks:duel.title")}</span>
                    <span
                      className="pf-bar"
                      aria-hidden="true"
                      style={{
                        height: 6,
                        gridTemplateColumns: [duel.home, duel.draw, duel.away].map((v) => `${Math.max(Math.round(v * 100), 1)}fr`).join(" "),
                      }}
                    >
                      <span className="sl" />
                      <span className="sd" />
                      <span className="sv" />
                    </span>
                    <span style={{ fontSize: 13 }}>
                      {t("matches:detail.summary.duel", {
                        home: match.home_team,
                        away: match.away_team,
                        hp: pct(duel.home),
                        ap: pct(duel.away),
                      })}
                    </span>
                    {duelHit !== null && (
                      <span className={duelHit ? "f-chip f-out ok" : "f-chip f-out ko"}>
                        {duelHit ? t("matches:detail.datum.hit") : t("matches:detail.datum.miss")}
                      </span>
                    )}
                  </span>
                )}
              </a>
            );
          })()}
      </div>

      <p className="sum-group">{t("matches:detail.summary.context")}</p>
      <div className="sum">
        {number("clasificacion") &&
          (() => {
            const c = card("clasificacion", t("matches:detail.section.standings.label"));
            return (
              <a className="sum-t" href={c.href} onClick={c.onClick}>
                <span className="sum-k">
                  <span>{c.kicker}</span>
                </span>
                {standingsOk && (
                  <>
                    <span className="sum-std">
                      {sides.map((r, i) => (
                        <span key={r!.id} className={i ? "sum-pos a" : "sum-pos"}>
                          <b className="cond num pos-b">
                            {pos.get(r!.id)}
                            <i>{t("matches:detail.summary.position")}</i>
                          </b>
                          <span>
                            <span className="f-team" style={{ fontWeight: 700 }}>
                              <Crest team={r!.team} league={match.league_code} size={20} />
                              {r!.team}
                            </span>
                            <span className="f-note" style={{ display: "block" }}>
                              {t("matches:detail.summary.pts", { count: r!.points })}
                            </span>
                          </span>
                        </span>
                      ))}
                    </span>
                    <span className="f-note">
                      {sides[0]!.points === sides[1]!.points
                        ? t("matches:detail.datum.level")
                        : t("matches:detail.datum.points", { count: Math.abs(sides[0]!.points - sides[1]!.points) })}{" "}
                      · {t("matches:detail.summary.places", { count: Math.abs(pos.get(sides[0]!.id)! - pos.get(sides[1]!.id)!) })}
                    </span>
                  </>
                )}
              </a>
            );
          })()}

        {(() => {
          const c = card("forma", t("matches:detail.section.form.label"));
          return (
            <a className="sum-t" href={c.href} onClick={c.onClick}>
              <span className="sum-k">
                <span>{c.kicker}</span>
              </span>
              {forms?.map((f) => {
                const n = (o: "W" | "D" | "L") => f.views.filter((v) => outcomeOf(v) === o).length;
                return (
                  <span key={f.name} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", gap: "4px 12px" }}>
                    <span className="f-team" style={{ fontWeight: 700 }}>
                      <Crest team={f.name} league={match.league_code} size={20} />
                      {f.name}
                    </span>
                    <b className="num" style={{ fontSize: 14 }}>
                      {t("matches:detail.datum.record", { w: n("W"), d: n("D"), l: n("L") })}
                    </b>
                    <span className="f-strip" style={{ gridColumn: "1 / -1" }} aria-hidden="true">
                      {[...f.views].reverse().map((v) => {
                        const o = outcomeOf(v);
                        return <span key={v.match.id} className={`f-sq ${o === "W" ? "w" : o === "L" ? "l" : "d"}`} style={{ width: 14, height: 14 }} />;
                      })}
                    </span>
                  </span>
                );
              })}
              {forms && <span className="f-note sum-dir">{t("matches:detail.summary.formDir", { n: FORM_SHOWN })}</span>}
            </a>
          );
        })()}

        {(() => {
          const c = card("h2h", t("matches:detail.section.h2h.label"));
          return (
            <a className="sum-t" href={c.href} onClick={c.onClick}>
              <span className="sum-k">
                <span>{c.kicker}</span>
              </span>
              {h2h && h2h.matches > 0 ? (
                <>
                  <span
                    className="pf-bar"
                    aria-hidden="true"
                    style={{ height: 8, gridTemplateColumns: [h2h.wins, h2h.draws, h2h.losses].map((v) => `${v}fr`).join(" ") }}
                  >
                    <span className="sl" />
                    <span className="sd" />
                    <span className="sv" />
                  </span>
                  <span style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                    {[
                      { v: h2h.wins, l: t("matches:h2h.tile.wins", { team: match.home_team }) },
                      { v: h2h.draws, l: t("matches:h2h.tile.draws") },
                      { v: h2h.losses, l: t("matches:h2h.tile.wins", { team: match.away_team }) },
                    ].map((x) => (
                      <span key={x.l}>
                        <b className="cond num" style={{ display: "block", fontSize: 28, lineHeight: 1 }}>
                          {x.v}
                        </b>
                        <span className="f-note" style={{ fontSize: 12 }}>
                          {x.l}
                        </span>
                      </span>
                    ))}
                  </span>
                  <span className="f-note">{t("matches:h2h.lead", { count: h2h.matches })}</span>
                </>
              ) : (
                h2h && <span className="f-note">{t("matches:detail.datum.h2hNone")}</span>
              )}
            </a>
          );
        })()}
      </div>
    </div>
  );
}

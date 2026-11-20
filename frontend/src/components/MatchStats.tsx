import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Match, MatchResult } from "../api/types";
import { currentLocale } from "../i18n";
import type { MatchForecasts } from "../lib/forecasts";
import { formatFixed, formatSeason, withPercent } from "../lib/format";
import { sampleTier } from "../lib/sampleLevel";
import {
  CARD_KEYS,
  EVALUATION,
  EVALUATION_MATCHES,
  EVALUATION_SEASONS,
  MODEL,
  STAT_KEYS,
  statValue,
  type CardKey,
  type Forecast,
  type StatKey,
} from "../lib/statsPredictor";
import { CmpHead, CmpRow } from "./ficha/Compare";
import { ErrorView, LoadingView } from "./StatusView";

/** Decimales de cada cifra: el xG, con dos; el resto de estimaciones, con una. */
const DIGITS: Record<StatKey, number> = {
  xg: 2,
  shots: 1,
  shots_on_target: 1,
  corners: 1,
  fouls: 1,
  yellow_cards: 1,
  red_cards: 2,
};

type Forecasts = Record<StatKey, Forecast | null>;

/** Totales del partido (los dos equipos sumados): lo que se mira para más/menos. Sin el xG ni las rojas. */
const isTotal = (key: StatKey) => key !== "xg" && key !== "red_cards";

/** Las estadísticas que da el predictor: las que pasaron su evaluación y tienen estimación. */
const predicted = (forecasts: Forecasts | null) => STAT_KEYS.filter((key) => EVALUATION[key].shown && forecasts?.[key]);

/** Chevron de los botones que despliegan. */
function Chev({ open }: { open: boolean }) {
  return (
    <svg className={open ? "chev up" : "chev"} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** Nombre de la estadística con el error medio del predictor en ella. */
function PredictedLabel({ statKey }: { statKey: StatKey }) {
  const { t } = useTranslation();
  return (
    <>
      {t(`matches:matchStats.stat.${statKey}`)}{" "}
      <span className="f-note num" title={t("matches:predictor.errorTitle")}>
        {t("matches:predictor.errorValue", { value: formatFixed(EVALUATION[statKey].mae, DIGITS[statKey]) })}
      </span>
    </>
  );
}

/** Un párrafo de nota del predictor, como en el mockup. */
function Note({ children }: { children: ReactNode }) {
  return (
    <p className="f-note" style={{ marginTop: 8, maxWidth: 900 }}>
      {children}
    </p>
  );
}

/** Lo que acompaña a las cifras del predictor: con cuántos partidos estima,
 * cuánto se equivoca en el histórico y qué no estima. */
function PredictorNotes({ match, forecasts }: { match: Match; forecasts: Forecasts }) {
  const { t } = useTranslation();
  const shown = predicted(forecasts);
  const excluded = STAT_KEYS.filter((key) => !EVALUATION[key].shown);
  // Las que se estiman con el árbitro: sin árbitro designado, sin cifra.
  const withReferee = STAT_KEYS.filter((key) => EVALUATION[key].shown && MODEL[key].referee);
  const refereeFactor = withReferee.map((key) => forecasts[key]?.referee).find(Boolean);
  // La muestra: los partidos de cada equipo (la de tiros, que casi siempre está).
  const sample = forecasts.shots ?? (shown.length > 0 ? forecasts[shown[0]] : null);
  const gains = shown.map((key) => EVALUATION[key].vsLeague);
  const pct = (x: number) => withPercent(formatFixed(x * 100, 0));
  const list = (keys: StatKey[]) =>
    new Intl.ListFormat(currentLocale(), { type: "conjunction" }).format(keys.map((k) => t(`matches:matchStats.statInline.${k}`)));

  return (
    <>
      {sample && (
        <Note>
          {t(sample.scope === "all" ? "matches:predictor.sampleAll" : "matches:predictor.sample", {
            homeTeam: match.home_team,
            home: sample.homeMatches,
            awayTeam: match.away_team,
            away: sample.awayMatches,
          })}
          {sampleTier(Math.min(sample.homeMatches, sample.awayMatches)) === "low" && ` ${t("matches:predictor.lowSample")}`}
        </Note>
      )}
      {withReferee.length > 0 && (
        <Note>
          {refereeFactor && match.referee
            ? t("matches:predictor.refereeBase", { name: match.referee, matches: refereeFactor.matches })
            : t("matches:predictor.needsReferee")}
        </Note>
      )}
      {gains.length > 0 && (
        <Note>
          {t("matches:predictor.errorNote", {
            from: formatSeason(EVALUATION_SEASONS[0]),
            to: formatSeason(EVALUATION_SEASONS[EVALUATION_SEASONS.length - 1]),
            matches: EVALUATION_MATCHES,
            min: pct(Math.min(...gains)),
            max: pct(Math.max(...gains)),
          })}
        </Note>
      )}
      {excluded.length > 0 && (
        <Note>
          {t("matches:predictor.excluded", { stats: list(excluded) })}
          {excluded.some((key) => CARD_KEYS.includes(key as CardKey)) && ` ${t("matches:predictor.excludedReferee")}`}
        </Note>
      )}
    </>
  );
}

/** 03 · Estadísticas de un partido ya jugado (frontend/DESIGN.md §5): los
 * totales del partido arriba y lo de cada equipo en espejo, solo con lo que
 * hay de los dos (el xG, solo en las cinco grandes ligas). `estimates`: lo que
 * estimaba el predictor antes del partido (guardado en el backend); el botón
 * lo pone junto a cada cifra y, en los totales, con la diferencia. null: sin
 * predictor (la Champions) o aún sin calcular. */
export function MatchStatsTable({ match, played, estimates }: { match: Match; played: MatchResult; estimates: Forecasts | null }) {
  const { t } = useTranslation();
  const [compare, setCompare] = useState(false);
  // Lo previsto, en los totales y por equipo, solo al abrir el botón.
  const forecasts = compare ? estimates : null;
  const rows = STAT_KEYS.map((key) => ({
    key,
    home: statValue(played.home_stats, key),
    away: statValue(played.away_stats, key),
    forecast: forecasts && EVALUATION[key].shown ? forecasts[key] : null,
  })).filter((r) => r.home !== null && r.away !== null);
  const show = (key: StatKey, value: number) => (key === "xg" ? formatFixed(value, 2) : String(value));
  const cell = (key: StatKey, value: number, estimate: number | undefined) => (
    <>
      {show(key, value)}
      {estimate !== undefined && (
        <small className="cmp-p">
          <span className="vh">{t("matches:matchStats.predictedLabel")} </span>
          {formatFixed(estimate, DIGITS[key])}
        </small>
      )}
    </>
  );
  const totals = rows.filter((r) => isTotal(r.key));
  const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${formatFixed(Math.abs(x), 1)}`;

  if (rows.length === 0) return <p className="f-note">{t("matches:matchStats.none")}</p>;
  return (
    <>
      {totals.length > 0 && (
        <div className="f-tiles" style={{ marginTop: 16 }}>
          {totals.map((r) => {
            const real = r.home! + r.away!;
            const f = r.forecast;
            return (
              <div key={r.key} className="f-tile">
                <b className="num">{real}</b>
                <span>{t("matches:matchStats.total", { stat: t(`matches:matchStats.stat.${r.key}`) })}</span>
                {f && (
                  <em>
                    {t("matches:matchStats.totalPredicted", {
                      value: formatFixed(f.home + f.away, DIGITS[r.key]),
                      diff: signed(real - (f.home + f.away)),
                    })}
                  </em>
                )}
              </div>
            );
          })}
        </div>
      )}
      <div role="group" aria-label={t("matches:matchStats.caption", { home: match.home_team, away: match.away_team })}>
        <CmpHead home={match.home_team} away={match.away_team} league={match.league_code} />
        {rows.map((r) => (
          <CmpRow
            key={r.key}
            label={r.forecast ? <PredictedLabel statKey={r.key} /> : t(`matches:matchStats.stat.${r.key}`)}
            home={cell(r.key, r.home!, r.forecast?.home)}
            away={cell(r.key, r.away!, r.forecast?.away)}
            values={[r.home, r.away]}
          />
        ))}
      </div>
      {estimates && (
        <>
          <button className="ghost" type="button" aria-expanded={compare} onClick={() => setCompare((v) => !v)} style={{ marginTop: 14 }}>
            {t("matches:matchStats.compareButton")}
            <Chev open={compare} />
          </button>
          {forecasts &&
            (predicted(forecasts).length === 0 ? (
              <Note>{t("matches:matchStats.noPrediction")}</Note>
            ) : (
              <>
                <Note>{t("matches:matchStats.compareIntro")}</Note>
                <PredictorNotes match={match} forecasts={forecasts} />
              </>
            ))}
        </>
      )}
      <p className="f-note" style={{ marginTop: 12 }}>
        {t("matches:matchStats.source")}
      </p>
    </>
  );
}

/** 03 · Estadísticas previstas de un partido por jugar: lo que estima el
 * predictor (guardado en el backend), solo con las estadísticas que pasaron
 * su evaluación y cada una con su error medio. */
export function StatsPredictor({
  match,
  data,
  loading,
  error,
}: {
  match: Match;
  data: MatchForecasts | null;
  loading: boolean;
  error: string | null;
}) {
  const { t } = useTranslation();
  const forecasts = data?.stats ?? null;
  const shown = predicted(forecasts);
  const totals = shown.filter(isTotal);

  return (
    <>
      {/* Que no se confunda con datos reales. */}
      <p style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 12px", marginTop: 10 }}>
        <span className="f-tagk">{t("matches:predictor.badge")}</span>
        <span className="f-lead">{t("matches:predictor.notReal")}</span>
      </p>
      {loading && !data && <LoadingView label={t("matches:predictor.loading")} />}
      {error && <ErrorView message={t("matches:predictor.loadError", { error })} />}
      {data && shown.length === 0 && (
        <p className="f-note" style={{ marginTop: 12 }}>
          {t(data.status === "not_generated" ? "matches:predictor.notGenerated" : "matches:predictor.noData")}
        </p>
      )}
      {forecasts && shown.length > 0 && (
        <>
          {totals.length > 0 && (
            <div className="f-tiles" style={{ marginTop: 16 }}>
              {totals.map((key) => {
                const f = forecasts[key]!;
                return (
                  <div key={key} className="f-tile">
                    <b className="num">{formatFixed(f.home + f.away, DIGITS[key])}</b>
                    <span>{t("matches:predictor.total", { stat: t(`matches:matchStats.stat.${key}`) })}</span>
                  </div>
                );
              })}
            </div>
          )}
          <div role="group" aria-label={t("matches:predictor.caption", { home: match.home_team, away: match.away_team })}>
            <CmpHead home={match.home_team} away={match.away_team} league={match.league_code} />
            {shown.map((key) => {
              const f = forecasts[key]!;
              return (
                <CmpRow
                  key={key}
                  label={<PredictedLabel statKey={key} />}
                  home={formatFixed(f.home, DIGITS[key])}
                  away={formatFixed(f.away, DIGITS[key])}
                  values={[f.home, f.away]}
                />
              );
            })}
          </div>
          <details className="f-det" style={{ marginTop: 14 }}>
            <summary>{t("matches:predictor.how")}</summary>
            <Note>{t("matches:predictor.intro")}</Note>
            <PredictorNotes match={match} forecasts={forecasts} />
          </details>
        </>
      )}
    </>
  );
}

import { type ReactNode, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import type { MatchPickSummary, PredictabilityBandStats } from "../../api/types";
import { formatFixed, formatSeason, formatSignedPoints, withPercent } from "../../lib/format";
import { leagueName } from "../../lib/leagues";
import { matchPickTotals } from "../../lib/matchPick";
import type { PicksSummary } from "../../lib/patterns";
import { BAND_LABEL, isCalibratedLeague, predictabilityNote, type Band } from "../../lib/predictability";
import { separationSentence, TEST_SEASON } from "../../lib/predictabilityText";
import { usePredictability } from "../../lib/usePredictability";
import { ErrorView, LoadingView } from "../StatusView";

const P = "picks:probablePage.";
const pct = (x: number | null) => (x === null ? "—" : withPercent(String(Math.round(x * 100))));

/** Puntos del acierto sobre lo habitual en la liga, redondeados (null sin dato). */
function edgeOf(s: Pick<PicksSummary, "rate" | "expected">): number | null {
  return s.rate !== null && s.expected !== null ? Math.round((s.rate - s.expected) * 100) : null;
}

/** "+5", "−3", "0" o "—". */
function signed(n: number | null): string {
  return n === null ? "—" : n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0";
}

/** ": 3 puntos más.", ": 2 puntos menos." o ": lo mismo." tras "pasan el 60 %". */
function EdgeText({ edge }: { edge: number | null }) {
  const { t } = useTranslation();
  if (edge === null) return <>.</>;
  if (edge > 0) return <>{t(`${P}edgeMore`, { count: edge })}</>;
  if (edge < 0) return <>{t(`${P}edgeLess`, { count: -edge })}</>;
  return <>{t(`${P}edgeSame`)}</>;
}

interface RateRow {
  key: string;
  label: ReactNode;
  summary: PicksSummary;
  total?: boolean;
}

/** Tabla de acierto (frontend/DESIGN.md §5): picks, aciertos, fallos, barra
 * del acierto con una raya en lo habitual en la liga, la liga y la ventaja. */
function RateTable({ first, rows }: { first: string; rows: RateRow[] }) {
  const { t } = useTranslation();
  const head = [
    first,
    t(`${P}column.picks`),
    t(`${P}column.hits`),
    t(`${P}column.misses`),
    t(`${P}column.hitRate`),
    t(`${P}column.league`),
    t(`${P}column.edge`),
  ];
  return (
    <div className="rt" role="table">
      <div className="rt-r rt-h" role="row">
        {head.map((h, i) => (
          <span key={i} role="columnheader" title={i === 5 ? t(`${P}column.leagueTitle`) : undefined}>
            {h}
          </span>
        ))}
      </div>
      {rows.map(({ key, label, summary: s, total }) => (
        <div key={key} className={total ? "rt-r tot" : "rt-r"} role="row">
          <span role="cell">{label}</span>
          <span className="num" role="cell">
            {s.total}
          </span>
          <span className="num hit-t" role="cell">
            {s.hits}
          </span>
          <span className="num miss-t" role="cell">
            {s.total - s.hits}
          </span>
          <span className="rt-rate" role="cell" title={s.low !== null ? t(`${P}interval`, { low: pct(s.low), high: pct(s.high) }) : undefined}>
            {s.rate === null ? (
              <span className="f-note">—</span>
            ) : (
              <>
                <span className="mbar g" aria-hidden="true">
                  <span style={{ width: `${s.rate * 100}%` }} />
                  {s.expected !== null && <i style={{ left: `${s.expected * 100}%` }} />}
                </span>
                <b className="num">{pct(s.rate)}</b>
              </>
            )}
          </span>
          <span className="num" role="cell">
            {pct(s.expected)}
          </span>
          <span className="num" role="cell" style={{ fontWeight: 700 }}>
            {edgeOf(s) === null ? "—" : t(`${P}points`, { edge: signed(edgeOf(s)) })}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Acierto del pick del partido (uno por partido, del modelo, aparte de los
 * picks de arriba) en la temporada elegida o, con todas, en cada una. */
export function MatchPickSeasons({
  summary,
  season,
}: {
  summary: { data: MatchPickSummary | null; loading: boolean; error: string | null };
  season: string | null;
}) {
  const { t } = useTranslation();
  const [method, setMethod] = useState(false);
  const { data, loading, error } = summary;
  const seasons = data?.seasons.filter((s) => season === null || s.season === season) ?? [];
  const all = matchPickTotals(seasons);
  const rows: RateRow[] = seasons.map((s) => ({ key: s.season, label: formatSeason(s.season), summary: matchPickTotals([s]) }));
  if (rows.length > 1) rows.push({ key: "total", label: t(`${P}matchPickSummary.total`), summary: all, total: true });
  const key = (k: string) => `${P}matchPickSummary.${k}`;
  return (
    <section className="vsec">
      <div className="vsec-h">
        <h3 className="cond">{t(key("title"))}</h3>
        <span className="f-note">{t(`${P}matchPickSub`)}</span>
      </div>
      <p className="f-note" style={{ marginTop: 10, maxWidth: 820 }}>
        {t(key("intro"))}
      </p>
      {loading && !data && <LoadingView label={t(key("loading"))} />}
      {error && <ErrorView message={t(key("error"), { error })} />}
      {data && !data.calibrated && <p className="lead2">{t(key("uncalibrated"))}</p>}
      {data?.calibrated && all.total === 0 && (
        <p className="lead2">
          {season !== null && season < data.first_season ? t(key("notYet"), { season: formatSeason(data.first_season) }) : t(key("none"))}
        </p>
      )}
      {data?.calibrated && all.total > 0 && (
        <>
          <p className="lead2">
            <Trans
              i18nKey={key("text")}
              values={{ hits: all.hits, total: all.total, pct: pct(all.rate), expected: pct(all.expected) }}
              components={{ bold: <span /> }}
            />
            <EdgeText edge={edgeOf(all)} />
          </p>
          <RateTable first={t(key("season"))} rows={rows} />
          {all.undecided > 0 && (
            <p className="f-note" style={{ marginTop: 8 }}>
              {t(`${P}undecided`, { count: all.undecided })}
            </p>
          )}
        </>
      )}
      <div style={{ marginTop: 18, borderTop: "1px solid var(--rule)" }}>
        <button
          className="fold-row"
          type="button"
          aria-expanded={method}
          onClick={() => setMethod((v) => !v)}
          style={{ gridTemplateColumns: "minmax(0, 1fr) auto" }}
        >
          <span className="fold-t" style={{ fontSize: 20 }}>
            {t(key("method.title"))}
          </span>
          <svg className={method ? "chev up" : "chev"} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {method && (
          <ol style={{ display: "grid", gap: 10, maxWidth: 860, margin: "4px 0 8px", paddingLeft: 22, fontSize: 15, lineHeight: 1.55, color: "var(--ink2)" }}>
            {["options", "model", "filter", "choice"].map((k) => (
              <li key={k}>{t(key(`method.${k}`))}</li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

const PLOT_BANDS: Band[] = ["alta", "media", "baja"];

/** Índice de predecibilidad: por temporada y ámbito (la liga y las seis), la
 * ventaja de cada banda sobre la liga con su intervalo, en un eje común. */
export function PredictabilityPlot({ league }: { league: string }) {
  const { t } = useTranslation();
  const data = usePredictability();
  const head = (
    <div className="vsec-h">
      <h3 className="cond">{t("picks:predictability.title")}</h3>
      <span className="f-note">{t(`${P}predictabilitySub`)}</span>
    </div>
  );
  if (!isCalibratedLeague(league)) {
    return (
      <section className="vsec">
        {head}
        <p className="f-note" style={{ marginTop: 10, maxWidth: 900 }}>
          {t("picks:predictability.tableUncalibrated")}
        </p>
      </section>
    );
  }
  if (!data?.bands) return null;
  const bands = data.bands;
  const seasons = Object.keys(bands).sort();
  const scopes = [
    { key: league, label: leagueName(league) },
    { key: "all", label: t("picks:predictability.sixLeagues") },
  ];
  const stats = (season: string, scope: string, band: Band): PredictabilityBandStats | null => bands[season]?.[scope]?.[band] ?? null;
  // Eje común: de −5 a +10 como poco, ampliado de 5 en 5 si algún intervalo se sale.
  const shown = seasons.flatMap((s) => scopes.flatMap((sc) => PLOT_BANDS.map((b) => stats(s, sc.key, b)))).filter((x): x is PredictabilityBandStats => !!x && !x.insufficient);
  const min = Math.min(-5, 5 * Math.floor(Math.min(...shown.map((x) => x.low * 100)) / 5));
  const max = Math.max(10, 5 * Math.ceil(Math.max(...shown.map((x) => x.high * 100)) / 5));
  const pos = (x: number) => (100 * (x - min)) / (max - min);
  const ticks: number[] = [];
  for (let v = min; v <= max; v += 5) ticks.push(v);
  return (
    <section className="vsec">
      {head}
      <p className="f-note" style={{ marginTop: 10, maxWidth: 900 }}>
        {t("picks:predictability.intro")} {separationSentence(data)}
      </p>
      <p style={{ marginTop: 10, maxWidth: 900, fontSize: 15, fontWeight: 700 }}>{predictabilityNote()}</p>
      <div className="fp">
        {seasons.map((season) => (
          <div key={season} className="fp-g">
            <p className="fp-gt">
              <span>
                {t(season === TEST_SEASON ? "picks:predictability.seasonTest" : "picks:predictability.seasonDev", { season: formatSeason(season) })}
              </span>
            </p>
            <p className="fp-scale" aria-hidden="true" style={{ paddingTop: 8 }}>
              <span>{t("picks:predictability.column.band")}</span>
              <span style={{ textAlign: "right" }}>{t("picks:predictability.column.matches")}</span>
              <span style={{ textAlign: "right" }}>{t("picks:predictability.column.hitRate")}</span>
              <span className="fp-tk">
                {ticks.map((v) => (
                  <span key={v} style={{ left: `${pos(v)}%` }}>
                    {signed(v)}
                  </span>
                ))}
              </span>
              <span style={{ textAlign: "right" }}>{t("picks:predictability.column.edge")}</span>
            </p>
            {scopes.map((scope) => (
              <div key={scope.key}>
                <p className="fp-sub">{scope.label}</p>
                {PLOT_BANDS.map((band) => {
                  const s = stats(season, scope.key, band);
                  return (
                    <div key={band} className="fp-r">
                      <span className={band === "alta" ? "fw" : undefined}>{BAND_LABEL[band]}</span>
                      <span className="num" style={{ textAlign: "right" }}>
                        {s ? s.matches : "—"}
                      </span>
                      {!s || s.insufficient ? (
                        <span className="fp-ins">
                          {s ? t(`${P}insufficientN`, { n: data.min_band ?? 30 }) : t("picks:predictability.noMatches")}
                        </span>
                      ) : (
                        <>
                          <span className="num" style={{ textAlign: "right" }}>
                            {withPercent(formatFixed(s.hit_rate * 100, 1))}
                            <span className="f-note" style={{ display: "block", fontSize: 11 }}>
                              {t(`${P}leagueShort`, { pct: withPercent(formatFixed(s.base * 100, 1)) })}
                            </span>
                          </span>
                          <span
                            className="fp-ax"
                            title={t(`${P}plotTitle`, {
                              band: BAND_LABEL[band],
                              scope: scope.label,
                              edge: formatSignedPoints(s.edge),
                              low: formatSignedPoints(s.low),
                              high: formatSignedPoints(s.high),
                            })}
                          >
                            <span className="fp-z" style={{ left: `${pos(0)}%` }} />
                            <span className="fp-ci" style={{ left: `${pos(s.low * 100)}%`, width: `${pos(s.high * 100) - pos(s.low * 100)}%` }} />
                            <span className="fp-pt" style={{ left: `${pos(s.edge * 100)}%` }} />
                          </span>
                          <span className="num" style={{ textAlign: "right", fontWeight: 700 }}>
                            {formatSignedPoints(s.edge)}
                          </span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="rf-leg">
        <i />
        {t(`${P}predictabilityLegend`)}
      </p>
      <p className="f-note" style={{ marginTop: 8, maxWidth: 900 }}>
        {t("picks:predictability.footnote", { n: data.min_band ?? 30 })}
      </p>
    </section>
  );
}


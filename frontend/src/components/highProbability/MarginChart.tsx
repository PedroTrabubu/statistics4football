import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getRecommendationHistory } from "../../api/client";
import type { League } from "../../api/types";
import { marginOf, pts, signed } from "../../lib/highProbability";
import { leagueName, orderLeagues } from "../../lib/leagues";
import { leagueLogo } from "../../lib/logos";
import { ROUTES } from "../../lib/routes";
import { useApi } from "../../lib/useApi";
import "../../styles/s4f-alta.css";

const R = "recommendations:";

/** Margen sobre el mercado en 22/23–24/25, liga a liga, con su intervalo al
 * 95 % (scripts/report_pattern_by_league.py): en Premier y LaLiga, la
 * validación cruzada de docs/MODELO_PATRONES.md; en Hypermotion y Serie A, el
 * modelo de la web, que no vio esas ligas (docs/LIGAS_NUEVAS.md). El de
 * 25/26–26/27 sale del histórico. */
const EARLIER_MARGIN: Record<string, { margin: number; low: number; high: number; n: number }> = {
  "ENG-Premier League": { margin: -2.4, low: -6.5, high: 1.8, n: 491 },
  "ESP-La Liga": { margin: 2.3, low: -1.5, high: 6.0, n: 518 },
  "ESP-La Liga 2": { margin: 1.7, low: -2.0, high: 5.5, n: 510 },
  "ITA-Serie A": { margin: -1.0, low: -6.5, high: 4.1, n: 272 },
};

/** Margen sobre el mercado liga a liga, como un gráfico de intervalos: cada
 * franja es el IC 95 % y el cuadro, el margen. Si la franja cruza el 0, ese
 * margen no se distingue del azar. Antes (22/23–24/25) y ahora (25/26–26/27). */
export function MarginChart({ leagues }: { leagues: League[] | null }) {
  const { t } = useTranslation();
  const { data } = useApi(() => getRecommendationHistory({ limit: 1 }), []);
  const recent = new Map((data?.by_league ?? []).map((b) => [b.key, b]));
  if (!leagues || leagues.length === 0) return null;

  const rows = orderLeagues(leagues).map((league) => {
    const before = EARLIER_MARGIN[league.code] ?? null;
    const now = recent.get(league.code);
    const nowMargin = now ? marginOf(now) : null;
    return {
      league,
      before,
      now: now && nowMargin !== null ? { margin: nowMargin, low: now.margin_ci_low, high: now.margin_ci_high, n: now.total } : null,
    };
  });
  // Escala común: de lo más bajo a lo más alto de todos los intervalos, con el 0 siempre dentro.
  const ends = rows.flatMap((r) => [r.before, r.now].flatMap((x) => (x ? [x.low ?? x.margin, x.high ?? x.margin] : [])));
  const min = Math.min(-4, ...ends) - 1;
  const max = Math.max(4, ...ends) + 1;
  const at = (v: number) => ((v - min) / (max - min)) * 100;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / 5) * 5; v <= max; v += 5) ticks.push(v);
  const before = t(`${R}callout.before`);
  const now = t(`${R}callout.recent`);

  return (
    <section className="vsec">
      <div className="vsec-h">
        <h3 className="cond">{t(`${R}callout.title`)}</h3>
        <span className="mc-lg">
          <span>
            <i style={{ border: "2px solid var(--muted)" }} />
            {before}
          </span>
          <span>
            <i style={{ background: "var(--ink)" }} />
            {now}
          </span>
        </span>
      </div>
      <p className="lead2">{t(`${R}callout.definition`)}</p>
      <div className="mc" role="table" aria-label={t(`${R}callout.title`)}>
        <div className="mc-r mc-h" role="row">
          <span role="columnheader">{t("common:league.label")}</span>
          <span className="mc-tk" aria-hidden="true">
            {ticks.map((v) => (
              <span key={v} style={{ left: `${at(v)}%` }}>
                {v === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v)}`}
              </span>
            ))}
          </span>
          <span role="columnheader" style={{ textAlign: "right" }}>
            {t(`${R}history.column.margin`)}
          </span>
        </div>
        {rows.map(({ league, before: b, now: n }) => (
          <div className="mc-r" role="row" key={league.code}>
            <span className="bk-l" role="rowheader">
              {leagueLogo(league.code) && (
                <span className="plate" style={{ width: 30, height: 30, padding: 4 }}>
                  <img src={leagueLogo(league.code)!} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                </span>
              )}
              {leagueName(league.code)}
            </span>
            <span className="mc-ax" aria-hidden="true">
              <span className="mc-z" style={{ left: `${at(0)}%` }} />
              {b && <MarginBand kind="bf" figure={b} at={at} />}
              {n && <MarginBand kind="nw" figure={n} at={at} />}
            </span>
            <span className="mc-v" role="cell">
              <MarginValue className="bf" label={before} figure={b} />
              <MarginValue label={now} figure={n} />
            </span>
          </div>
        ))}
      </div>
      <p className="rf-leg">
        <i />
        {t(`${R}marginLegend`)}
      </p>
      <p className="f-note" style={{ marginTop: 8 }}>
        <Trans
          i18nKey={`${R}callout.glossaryLink`}
          components={{ glossary: <Link to={`${ROUTES.glossary}#alta-probabilidad`} style={{ color: "var(--ink)", fontWeight: 700 }} /> }}
        />
      </p>
    </section>
  );
}

type MarginFigure = { margin: number; low: number | null; high: number | null; n: number };

function MarginBand({ kind, figure, at }: { kind: "bf" | "nw"; figure: MarginFigure; at: (v: number) => number }) {
  const low = figure.low ?? figure.margin;
  const high = figure.high ?? figure.margin;
  return (
    <span className={`mc-b ${kind}`}>
      <i style={{ left: `${at(low)}%`, width: `${at(high) - at(low)}%` }} />
      <b style={{ left: `${at(figure.margin)}%` }} />
    </span>
  );
}

function MarginValue({ label, figure, className }: { label: string; figure: MarginFigure | null; className?: string }) {
  const { t } = useTranslation();
  const title = !figure
    ? undefined
    : figure.low !== null && figure.high !== null
      ? t(`${R}callout.detail`, { low: signed(figure.low), high: signed(figure.high), n: figure.n })
      : t(`${R}callout.detailNoCi`, { n: figure.n });
  return (
    <span className={className} title={title}>
      {label}
      <b>{figure ? pts(figure.margin) : "—"}</b>
    </span>
  );
}

import { useTranslation } from "react-i18next";
import { currentLocale } from "../../i18n";
import { monthLabel, type MonthSplit } from "../../lib/betHistory/analysis";
import { LOW_SAMPLE, axisEuro, euro, toneClass } from "../../lib/betHistory/format";
import { niceTicks } from "../../lib/chartTicks";

/** Beneficio por mes (frontend/DESIGN.md §5): barras apiladas sin y con
 * promoción, una raya en el total del mes y su cifra encima. Cada mes es un
 * botón que filtra el resto de la página. */
export function MonthChart({
  months,
  selected,
  onSelect,
}: {
  months: MonthSplit[];
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  const { t } = useTranslation();
  let lo = 0;
  let hi = 0;
  for (const m of months) {
    const wo = m.withoutPromo.profit;
    const wi = m.withPromo.profit;
    lo = Math.min(lo, Math.min(0, wo) + Math.min(0, wi), m.total.profit);
    hi = Math.max(hi, Math.max(0, wo) + Math.max(0, wi), m.total.profit);
  }
  const ticks = niceTicks(lo, hi, 4);
  let top = Math.max(ticks[ticks.length - 1], hi);
  let bottom = Math.min(ticks[0], lo);
  const span = top - bottom || 1;
  top += span * 0.1;
  bottom -= span * 0.12;
  const y = (v: number) => (top === bottom ? 50 : ((top - v) / (top - bottom)) * 100);
  const seg = (base: number, v: number) => {
    const a = y(base);
    const b = y(base + v);
    return { top: `${Math.min(a, b)}%`, height: `${Math.abs(b - a)}%` };
  };
  const n = months.length || 1;
  return (
    <div>
      <div className="lg" aria-hidden="true">
        <span>
          <i style={{ background: "var(--ink)" }} />
          {t("mybets:chart.withoutPromo")}
        </span>
        <span>
          <i style={{ background: "color-mix(in srgb, var(--ink) 35%, var(--bg))" }} />
          {t("mybets:chart.withPromo")}
        </span>
        <span>
          <i style={{ height: 2, background: "#C98A0B" }} />
          {t("mybets:chart.monthTotal")}
        </span>
      </div>
      <div className="mch" role="group" aria-label={t("mybets:chart.monthlyLabel")}>
        {ticks.map((v) => (
          <span key={v} className={v === 0 ? "mch-y z" : "mch-y"} style={{ top: `${y(v)}%` }}>
            <span>{axisEuro(v)}</span>
          </span>
        ))}
        {months.map((m, i) => {
          const wo = m.withoutPromo.profit;
          const wi = m.withPromo.profit;
          const total = m.total.profit;
          // La cifra va fuera de la barra: encima de lo más alto si el mes gana, debajo de lo más bajo si pierde
          // (con la raya del total dentro de la barra, ahí quedaría encima del negro y no se leería).
          const labelTop = total >= 0 ? y(Math.max(0, wo) + Math.max(0, wi)) - 9 : y(Math.min(0, wo) + Math.min(0, wi)) + 2;
          const on = selected === m.key;
          const title = t("mybets:chart.monthBar", {
            month: monthLabel(m.key),
            total: euro(total, true),
            without: euro(wo, true),
            with: euro(wi, true),
            count: m.total.bets,
          });
          return (
            <button
              key={m.key}
              className={`mch-c${on ? " on" : ""}${m.total.bets < LOW_SAMPLE ? " lowr" : ""}`}
              type="button"
              aria-pressed={on}
              title={title}
              aria-label={title}
              onClick={() => onSelect(on ? null : m.key)}
              style={{ left: `${(i * 100) / n}%`, width: `${100 / n}%` }}
            >
              <span className="mch-s wo" style={seg(0, wo)} />
              <span className="mch-s wi" style={seg(wi >= 0 ? Math.max(0, wo) : Math.min(0, wo), wi)} />
              <span className="mch-t" style={{ top: `${y(total)}%` }} />
              <span className="mch-tl" style={{ top: `${labelTop}%` }}>
                {axisEuro(Math.round(total))}
              </span>
              <span className="mch-m">{monthLabel(m.key, "short")}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Un punto de la evolución: el beneficio acumulado tras una apuesta. */
export interface ProfitPoint {
  date: Date;
  profit: number;
}

/** Evolución del beneficio acumulado: línea con su área, la cifra final a la
 * derecha y, al pasar por encima, cada apuesta. */
export function ProfitEvolution({ points, title }: { points: ProfitPoint[]; title: string }) {
  const { t } = useTranslation();
  const values = [...points.map((p) => p.profit), 0];
  const ticks = niceTicks(Math.min(...values), Math.max(...values), 4);
  const lo = Math.min(ticks[0], ...values);
  const hi = Math.max(ticks[ticks.length - 1], ...values);
  const y = (v: number) => (hi === lo ? 120 : ((hi - v) / (hi - lo)) * 240);
  const n = points.length;
  const line = points.map((p, i) => `${i ? "L" : "M"}${(n > 1 ? (i / (n - 1)) * 1000 : 500).toFixed(1)},${y(p.profit).toFixed(1)}`).join(" ");
  const day = (d: Date) => d.toLocaleDateString(currentLocale(), { day: "numeric", month: "short", year: "2-digit" }).replace(".", "");
  const last = points[n - 1];
  return (
    <section className="vsec" id="evolucion">
      <div className="vsec-h">
        <h3 className="cond">{title}</h3>
        <span className="f-note">{t("mybets:chart.profitLabel", { profit: euro(last?.profit ?? 0, true), count: n })}</span>
      </div>
      <div className="ev">
        {ticks.map((v) => (
          <span key={v} className={v === 0 ? "mch-y z" : "mch-y"} style={{ top: `${(y(v) / 240) * 100}%` }}>
            <span>{axisEuro(v)}</span>
          </span>
        ))}
        <svg viewBox="0 0 1000 240" preserveAspectRatio="none" aria-hidden="true">
          <path className="ev-a" d={`${line} L1000,${y(0).toFixed(1)} L0,${y(0).toFixed(1)} Z`} />
          <path className="ev-l" d={line} />
        </svg>
        {last && (
          <span className={`ev-end ${toneClass(last.profit)}`} style={{ top: `${(y(last.profit) / 240) * 100}%` }}>
            {euro(last.profit, true)}
          </span>
        )}
        <div className="ev-hs">
          {points.map((p, i) => (
            <span
              key={i}
              className="ev-h"
              title={`${t("mybets:chart.profitTooltip", { n: i + 1, total: n, date: day(p.date) })}: ${euro(p.profit, true)}`}
            />
          ))}
        </div>
      </div>
      {last && (
        <div className="ev-x">
          <span>{day(points[0].date)}</span>
          <span>{day(last.date)}</span>
        </div>
      )}
    </section>
  );
}

import type { RecommendationHistoryBreakdown, RecommendationHistorySummary } from "../api/types";
import { t } from "../i18n";
import { formatFixed } from "./format";

/* Cifras de Alta probabilidad que se usan en su página y en Aciertos. */

/** Cifra con signo: "+3,2", "−1,5". */
export const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatFixed(Math.abs(value), 1)}`;

/** Diferencia en puntos (de porcentaje) con signo: "+3,2 pts". */
export const pts = (value: number) => t(`recommendations:points`, { value: signed(value) });

/** Acierto menos lo que esperaba el mercado, con las cifras ya redondeadas que se muestran. */
export function marginOf(b: RecommendationHistorySummary | RecommendationHistoryBreakdown): number | null {
  return b.hit_rate !== null && b.market_expected_hit_rate !== null ? b.hit_rate - b.market_expected_hit_rate : null;
}

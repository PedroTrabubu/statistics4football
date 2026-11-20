/** Textos del índice de predecibilidad que comparten la ficha y la página de
 * picks: cómo acertó cada banda, si las bandas se separan y lo que se lee al
 * pasar por encima del índice. */

import type { PredictabilityData } from "../api/types";
import { t } from "../i18n";
import { formatFixed, formatSeason, formatSignedPoints as pts, withPercent } from "./format";
import { BAND_LABEL, predictabilityNote, type Band, type PredictabilityValue } from "./predictability";

/** La temporada de prueba del protocolo: la que se cita junto al indice. */
export const TEST_SEASON = "2627";

const pct = (x: number) => withPercent(formatFixed(x * 100, 1));

export function bandSentence(data: PredictabilityData, band: Band): string {
  const season = data.bands?.[TEST_SEASON] ? TEST_SEASON : Object.keys(data.bands ?? {}).sort().pop();
  const stats = season ? data.bands?.[season]?.all?.[band] : null;
  if (!season || !stats) return "";
  const sentence = t("picks:predictability.bandSentence", {
    band: BAND_LABEL[band],
    season: formatSeason(season),
    hitRate: pct(stats.hit_rate),
    base: pct(stats.base),
    edge: pts(stats.edge),
    low: pts(stats.low),
    high: pts(stats.high),
    count: stats.matches,
  });
  return stats.insufficient ? `${sentence} ${t("picks:predictability.insufficientSentence")}` : sentence;
}

export function separationSentence(data: PredictabilityData): string {
  const s = data.summary?.[TEST_SEASON];
  if (!s) return "";
  const [point, low, high] = s.separation;
  const clear = low > 0 || high < 0;
  return t(clear ? "picks:predictability.separationClear" : "picks:predictability.separationUnclear", {
    season: formatSeason(TEST_SEASON),
    point: pts(point),
    low: pts(low),
    high: pts(high),
  });
}

/** Lo que se lee al pasar por encima: la estimación, cómo acertó esa banda y la nota. */
export function predictabilityTitle(data: PredictabilityData, value: PredictabilityValue, played: boolean): string {
  const index = Math.round(value.index);
  return [
    t(played ? "picks:predictability.estimatePlayed" : "picks:predictability.estimate", { index }),
    bandSentence(data, value.band),
    separationSentence(data),
    predictabilityNote(),
  ]
    .filter(Boolean)
    .join("\n");
}

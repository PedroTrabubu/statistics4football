import { useMemo } from "react";
import { getPredictability } from "../api/client";
import type { Match, MatchResult, PredictabilityData } from "../api/types";
import { priorMatches, type ProbablePick } from "./patterns";
import { isCalibratedLeague, upcomingPredictability, type PredictabilityValue } from "./predictability";
import { useApi } from "./useApi";

// Precalculado (backend/scripts/report_predictability.py): se pide una vez por sesion.
let cached: Promise<PredictabilityData> | null = null;

/** El indice de predecibilidad, o null mientras carga o si aun no se ha calculado. */
export function usePredictability(): PredictabilityData | null {
  const { data } = useApi(() => {
    cached ??= getPredictability().catch((err: unknown) => {
      cached = null;
      throw err;
    });
    return cached;
  }, []);
  return data?.available ? data : null;
}

/** Predecibilidad de un partido: en uno jugado, el valor con el que se puntuó
 * antes de jugarse; en uno por jugar, el modelo con todo lo anterior. null si
 * no hay dato; "sin-picks" si el partido no tiene picks que puntuar. */
export function useMatchPredictability(
  match: Match,
  /** Picks del partido (los de su ficha); solo hacen falta si aún no se ha jugado. */
  picks: ProbablePick[] | null,
  /** Partidos de su liga (se filtran los anteriores); solo si aún no se ha jugado. */
  history: MatchResult[] | null,
): { data: PredictabilityData | null; value: PredictabilityValue | "sin-picks" | null } {
  const data = usePredictability();
  const played = match.status === "historical";
  const value: PredictabilityValue | "sin-picks" | null = useMemo(() => {
    if (!data || !isCalibratedLeague(match.league_code)) return null;
    if (played) return data.matches?.[String(match.id)] ?? null;
    if (!picks || !history || !data.model) return null;
    if (picks.length === 0) return "sin-picks";
    return upcomingPredictability(match, picks, priorMatches(match, history), data.model);
  }, [data, match, played, picks, history]);
  return { data, value };
}

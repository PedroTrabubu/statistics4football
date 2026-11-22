import { useMemo } from "react";
import { getLeagueResultProbabilities, getLeagueResults } from "../api/client";
import type { League, Match } from "../api/types";
import { CHAMPIONS_LEAGUE_CODE } from "./leagues";
import { standingsBefore } from "./standings";
import { useApi } from "./useApi";

/** Lo que necesitan las tarjetas de una lista de partidos de una liga: el 1X2
 * del modelo de cada uno y el puesto de cada equipo antes del primero (no en
 * la Champions). `ordered`, por fecha. */
export function useCardData(league: League, season: string | null | undefined, ordered: Match[]) {
  const champions = league.code === CHAMPIONS_LEAGUE_CODE;
  const probs = useApi(() => (season ? getLeagueResultProbabilities(league.id, season) : Promise.resolve(null)), [league.id, season]);
  const results = useApi(
    () => (season && !champions ? getLeagueResults(league.id, season) : Promise.resolve(null)),
    [league.id, season, champions],
  );
  const probsById = useMemo(() => new Map((probs.data?.predictions ?? []).map((p) => [p.match_id, p])), [probs.data]);
  const positions = useMemo(() => {
    if (!results.data || ordered.length === 0) return undefined;
    const map = new Map<number, number>();
    standingsBefore(ordered[0], results.data).forEach((row, i) => row.played > 0 && map.set(row.id, i + 1));
    return map;
  }, [results.data, ordered]);
  return { probsById, positions };
}

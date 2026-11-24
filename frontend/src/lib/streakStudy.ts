import { useEffect, useState } from "react";
import { getLeagueResults, getLeagueSeasons, getLeagueUpcoming } from "../api/client";
import type { League, MatchResult, UpcomingMatch } from "../api/types";
import { withPercent } from "./format";
import {
  activeStreaks,
  DAYS_AHEAD,
  studyEventsSteps,
  summarizeStudySteps,
  summarizeStudyTeams,
  type StreakRow,
  type StudyEvent,
  type StudyRow,
  type StudyTeam,
} from "./streaks";

/* Datos de las rachas de cada liga (guardados para la sesión) y el estudio de
 * «¿Se prolongan?», calculado por trozos. Lo usan Rachas y Aciertos (07). */

export interface LeagueStreaks {
  league: League;
  seasons: string[];
  played: MatchResult[];
  upcoming: UpcomingMatch[];
  rows: StreakRow[];
}

/** Las rachas de una liga se recalculan como mucho cada 10 minutos. */
const CACHE_MS = 10 * 60_000;
const cache = new Map<number, { at: number; data: Promise<LeagueStreaks> }>();

export function loadLeague(league: League): Promise<LeagueStreaks> {
  const hit = cache.get(league.id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const data = (async () => {
    const seasons = (await getLeagueSeasons(league.id)).slice(0, 2);
    const [current, before, upcoming] = await Promise.all([
      seasons[0] ? getLeagueResults(league.id, seasons[0]) : Promise.resolve([] as MatchResult[]),
      seasons[1] ? getLeagueResults(league.id, seasons[1]) : Promise.resolve([] as MatchResult[]),
      getLeagueUpcoming(league.id, DAYS_AHEAD),
    ]);
    const played = [...current, ...before];
    return { league, seasons, played, upcoming, rows: activeStreaks(league.code, played, upcoming) };
  })();
  data.catch(() => cache.delete(league.id));
  cache.set(league.id, { at: Date.now(), data });
  return data;
}

export const pct = (x: number) => withPercent(String(Math.round(x * 100)));

/** Trozos de trabajo de este tiempo como mucho, para no congelar la pagina. */
const SLICE_MS = 16;
interface StudyResult {
  events: StudyEvent[];
  rows: StudyRow[];
  teams: StudyTeam[];
}
export interface StudyState {
  result: StudyResult | null;
  progress: number;
}

const studyCache = new Map<string, StudyResult>();

/** El estudio de las ligas cargadas, por trozos y guardado para la sesion:
 * cada racha que habria salido antes de un partido jugado y si siguio, con su
 * resumen y por equipo. */
export function useStudy(data: LeagueStreaks[], enabled: boolean): StudyState {
  const key = data.map((d) => `${d.league.id}:${d.played.length}`).join("|");
  const [state, setState] = useState<{ key: string; progress: number }>({ key: "", progress: 0 });

  useEffect(() => {
    if (!enabled || studyCache.has(key)) return;
    let cancelled = false;
    let timer = 0;
    const total = data.length + 1;
    const events: StudyEvent[] = [];
    let league = 0;
    let steps: Generator<StudyEvent[]> | null = null;
    let summary: Generator<void, StudyRow[]> | null = null;
    const work = () => {
      if (cancelled) return;
      const start = performance.now();
      while (performance.now() - start < SLICE_MS) {
        if (league < data.length) {
          steps ??= studyEventsSteps(data[league].played);
          const step = steps.next();
          if (step.done) {
            steps = null;
            league += 1;
          } else {
            events.push(...step.value);
          }
          continue;
        }
        summary ??= summarizeStudySteps(events);
        const step = summary.next();
        if (step.done) {
          studyCache.set(key, { events, rows: step.value, teams: summarizeStudyTeams(events) });
          setState({ key, progress: 1 });
          return;
        }
      }
      setState({ key, progress: league / total });
      timer = window.setTimeout(work, 0);
    };
    timer = window.setTimeout(work, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, enabled, data]);

  const cached = studyCache.get(key);
  if (cached) return { result: cached, progress: 1 };
  return { result: null, progress: state.key === key ? state.progress : 0 };
}

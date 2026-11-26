import type {
  League,
  LeagueMatchdays,
  Match,
  MatchFeatures,
  MatchHistory,
  MatchPickSummary,
  MatchPicksResponse,
  MatchRecent,
  MatchRefereeStats,
  MatchResult,
  HitRateIndex,
  HitRateSlice,
  HitRateTeam,
  LeagueDuelOut,
  LeagueResultProbabilities,
  MatchForecastsOut,
  MatchResultProbabilities,
  MatchStatus,
  PicksHistory,
  PicksUpcoming,
  PredictabilityData,
  Prediction,
  Recommendation,
  RecommendationHistoryResponse,
  RecommendationStrategy,
  RefereeScope,
  RiskLevel,
  Team,
  TeamSeasonStats,
  UpcomingMatch,
} from "./types";
import type { DuelForecast } from "../lib/cornerDuel";
import { toDuel, toMatchForecasts, type MatchForecasts } from "../lib/forecasts";
import { apiTeamName, withTeamNames } from "../lib/teamNames";

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, params?: Record<string, string | number | undefined>): Promise<T> {
  const url = new URL(path, BASE_URL);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const response = await fetch(url.toString());
  if (!response.ok) {
    throw new ApiError(response.status, `${response.status} ${response.statusText} — ${path}`);
  }
  // Cada equipo, con su nombre real («Ath Bilbao» -> «Athletic Club»): lib/teamNames.
  return withTeamNames((await response.json()) as T);
}

export function getLeagues(): Promise<League[]> {
  return request("/leagues");
}

export function getTeams(leagueId?: number): Promise<Team[]> {
  return request("/teams", { league_id: leagueId });
}

/** Jornadas de una temporada (por defecto, la del próximo partido) y cuál mostrar por defecto. */
export function getLeagueMatchdays(leagueId: number, season?: string): Promise<LeagueMatchdays> {
  return request(`/leagues/${leagueId}/matchdays`, { season });
}

export function getLeagueSeasons(leagueId: number): Promise<string[]> {
  return request(`/leagues/${leagueId}/seasons`);
}

/** Todos los partidos ya jugados de una temporada (sin paginar), mas
 * recientes primero. Sin `season`, la mas reciente con partidos jugados. */
export function getLeagueResults(leagueId: number, season?: string): Promise<MatchResult[]> {
  return request(`/leagues/${leagueId}/results`, { season });
}

/** Partidos por jugar de los próximos `days` días, con árbitro y cuota media. */
export function getLeagueUpcoming(leagueId: number, days = 7): Promise<UpcomingMatch[]> {
  return request(`/leagues/${leagueId}/upcoming`, { days });
}

/** Solo en la Champions: los partidos de sus equipos en sus ligas esa temporada. */
export function getLeagueContextResults(leagueId: number, season?: string): Promise<MatchResult[]> {
  return request(`/leagues/${leagueId}/context-results`, { season });
}

export function getLeagueSeasonStats(leagueId: number, season?: string): Promise<TeamSeasonStats[]> {
  return request(`/leagues/${leagueId}/season-stats`, { season });
}

export function getTeamSeasonStats(teamId: number, season?: string): Promise<TeamSeasonStats> {
  return request(`/teams/${teamId}/season-stats`, { season });
}

/** Como getTeamSeasonStats, pero null en vez de lanzar cuando el equipo
 * todavia no tiene partidos jugados (ej. recien ascendido): no es un error,
 * es un dato que simplemente no existe todavia. */
export async function getTeamSeasonStatsOrNull(
  teamId: number,
  season?: string,
): Promise<TeamSeasonStats | null> {
  try {
    return await getTeamSeasonStats(teamId, season);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export interface MatchFilters {
  league_id?: number;
  season?: string;
  status?: MatchStatus;
  team_id?: number;
  matchday?: number;
  /** ISO; los partidos desde esa fecha (incluida). */
  date_from?: string;
  /** ISO; los partidos hasta esa fecha (incluida). */
  date_to?: string;
  limit?: number;
  offset?: number;
}

export function getMatches(filters: MatchFilters = {}): Promise<Match[]> {
  return request("/matches", { ...filters });
}

/** Partidos por jugar, los más cercanos primero. Desde ahora: un partido
 * aplazado sigue como programado con su fecha antigua hasta que se juega. */
export function getUpcomingMatches(filters: Omit<MatchFilters, "status" | "date_from"> = {}): Promise<Match[]> {
  return getMatches({ ...filters, status: "scheduled", date_from: new Date().toISOString() });
}

export function getMatch(matchId: number): Promise<Match> {
  return request(`/matches/${matchId}`);
}

export function getMatchStats(matchId: number, numMatches = 5): Promise<MatchFeatures> {
  return request(`/matches/${matchId}/stats`, { num_matches: numMatches });
}

/** Partidos de la liga anteriores a este (su temporada y la anterior): de
 * aqui salen los patrones de los dos equipos y lo habitual en la liga. */
export function getMatchHistory(matchId: number): Promise<MatchHistory> {
  return request(`/matches/${matchId}/history`);
}

/** Enfrentamientos directos previos y ultimos partidos de cada equipo, uno a uno. */
export function getMatchRecent(matchId: number): Promise<MatchRecent> {
  return request(`/matches/${matchId}/recent`);
}

export function getMatchRefereeStats(matchId: number, refereeScope: RefereeScope): Promise<MatchRefereeStats> {
  return request(`/matches/${matchId}/referee-stats`, { referee_scope: refereeScope });
}

export function getMatchPredictions(matchId: number): Promise<Prediction[]> {
  return request(`/matches/${matchId}/predictions`);
}

/** Porcentajes de resultado ya guardados (solo lectura) y el acierto histórico de la liga. */
export function getMatchResultProbabilities(matchId: number): Promise<MatchResultProbabilities> {
  return request(`/matches/${matchId}/result-probabilities`);
}

/** Duelo de córners y predictor de estadísticas ya guardados del partido (solo lectura). */
export async function getMatchForecasts(matchId: number): Promise<MatchForecasts> {
  return toMatchForecasts(await request<MatchForecastsOut>(`/matches/${matchId}/forecasts`));
}

/** El duelo de córners guardado de cada partido de una temporada, por partido. */
export async function getLeagueCornerDuels(leagueId: number, season: string): Promise<Map<number, DuelForecast>> {
  const rows = await request<LeagueDuelOut[]>(`/leagues/${leagueId}/corner-duels`, { season });
  return new Map(rows.map((d) => [d.match_id, toDuel(d)]));
}

/** Porcentajes de resultado de cada partido de una liga y temporada (la última jugada si no se indica). */
export function getLeagueResultProbabilities(leagueId: number, season?: string): Promise<LeagueResultProbabilities> {
  return request(`/leagues/${leagueId}/result-probabilities`, { season });
}

export interface RecommendationFilters {
  league_id?: number;
  market?: string;
  risk_level?: RiskLevel;
  strategy?: RecommendationStrategy;
  limit?: number;
}

export function getRecommendations(filters: RecommendationFilters = {}): Promise<Recommendation[]> {
  return request("/recommendations", { ...filters });
}

export interface RecommendationHistoryFilters {
  league_id?: number;
  market?: string;
  strategy?: RecommendationStrategy;
  /** Solo los partidos de ese equipo (su nombre). */
  team?: string;
  limit?: number;
}

export function getRecommendationHistory(
  filters: RecommendationHistoryFilters = {},
): Promise<RecommendationHistoryResponse> {
  return request("/recommendations/history", { ...filters, team: filters.team && apiTeamName(filters.team) });
}

export function getPicks(league?: string): Promise<PicksUpcoming> {
  return request("/picks", { league });
}

export function getPicksHistory(filters: { league?: string; kind?: string; limit?: number } = {}): Promise<PicksHistory> {
  return request("/picks/history", { ...filters });
}

/** Indice de predecibilidad precalculado (modelo, indice de cada partido y bandas). */
export function getPredictability(): Promise<PredictabilityData> {
  return request("/picks/predictability");
}

/** Página Aciertos: ligas, temporadas y lo que solo está en los protocolos. */
export function getHitRateIndex(): Promise<HitRateIndex> {
  return request("/hit-rate");
}

/** Aciertos de cada modelo en una liga y temporada ("all": todas). */
export function getHitRateSlice(league: string, season: string): Promise<HitRateSlice> {
  return request("/hit-rate/slice", { league, season });
}

/** Los partidos de un equipo con lo que predijo cada modelo y si acertó. */
export function getHitRateTeam(name: string): Promise<HitRateTeam> {
  return request("/hit-rate/team", { name: apiTeamName(name) });
}

/** Pick del partido de varios partidos (el de un jugado, el calculado antes de jugarse). */
export function getMatchPicks(matchIds: number[]): Promise<MatchPicksResponse> {
  return request("/picks/match-pick", { match_ids: matchIds.join(",") });
}

/** Acierto del pick del partido de una liga, por temporada. */
export function getMatchPickSummary(leagueId: number): Promise<MatchPickSummary> {
  return request("/picks/match-pick/summary", { league_id: leagueId });
}

export { ApiError };

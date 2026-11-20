import type { Match, MatchResult, SplitStats } from "../api/types";

type StandingTotals = Pick<SplitStats, "points" | "goals_for" | "goals_against">;

/** Orden de clasificacion: puntos, diferencia de goles y goles a favor. */
export function compareStandings(a: StandingTotals, b: StandingTotals): number {
  return (
    b.points - a.points ||
    b.goals_for - b.goals_against - (a.goals_for - a.goals_against) ||
    b.goals_for - a.goals_for
  );
}

export interface StandingRow {
  id: number;
  team: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  goals_for: number;
  goals_against: number;
}

/** Clasificación antes del partido, de los resultados publicados de su
 * temporada: solo los de jornadas anteriores jugados antes que él (ni este
 * partido ni los posteriores). Se ordena como en la página de clasificación;
 * los equipos sin partidos aún, al final y sin puesto. */
export function standingsBefore(match: Match, results: MatchResult[]): StandingRow[] {
  const rows = new Map<number, StandingRow>();
  const rowOf = (id: number, team: string) => {
    let row = rows.get(id);
    if (!row) rows.set(id, (row = { id, team, played: 0, wins: 0, draws: 0, losses: 0, points: 0, goals_for: 0, goals_against: 0 }));
    return row;
  };
  const add = (row: StandingRow, scored: number, conceded: number) => {
    row.played += 1;
    row.goals_for += scored;
    row.goals_against += conceded;
    if (scored > conceded) row.wins += 1;
    else if (scored === conceded) row.draws += 1;
    else row.losses += 1;
    row.points += scored > conceded ? 3 : scored === conceded ? 1 : 0;
  };
  const kickoff = Date.parse(match.date);
  rowOf(match.home_team_id, match.home_team);
  rowOf(match.away_team_id, match.away_team);
  for (const r of results) {
    // Todos los equipos de la temporada, aunque aún no hayan jugado.
    const home = rowOf(r.home_team_id, r.home_team);
    const away = rowOf(r.away_team_id, r.away_team);
    if (r.home_goals === null || r.away_goals === null || r.matchday === null || match.matchday === null) continue;
    if (r.matchday >= match.matchday || Date.parse(r.date) >= kickoff) continue;
    add(home, r.home_goals, r.away_goals);
    add(away, r.away_goals, r.home_goals);
  }
  const byName = (a: StandingRow, b: StandingRow) => a.team.localeCompare(b.team);
  const all = [...rows.values()];
  return [
    ...all.filter((r) => r.played > 0).sort((a, b) => compareStandings(a, b) || byName(a, b)),
    ...all.filter((r) => r.played === 0).sort(byName),
  ];
}

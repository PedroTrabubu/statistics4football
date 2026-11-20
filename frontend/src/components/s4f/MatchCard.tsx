import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { Match, ResultProbabilities } from "../../api/types";
import { formatCardDay, formatCardTime, withPercent } from "../../lib/format";
import { matchPath } from "../../lib/routes";
import { Crest } from "./Crest";
import "../../styles/s4f-matchcard.css";

const pct = (p: number | null | undefined) => (p == null ? null : Math.round(p * 100));
const WIN: CSSProperties = { fontWeight: 700 };
const LOSE: CSSProperties = { fontWeight: 500, color: "var(--muted)" };
const EVEN: CSSProperties = { fontWeight: 600 };

/** Tarjeta de partido (frontend/DESIGN.md §4): Partidos y «Otros partidos» de
 * la Ficha. Día y hora (o «Final»); los dos equipos con su puesto y su % en
 * su línea; la barra 1X2 fina con el empate al lado. Jugado: el marcador junto
 * a cada equipo y la barra con los tres % y el ✓/✗ del favorito. */
export function MatchCard({
  match,
  probs,
  positions,
}: {
  match: Match;
  probs?: ResultProbabilities | null;
  /** Puesto de cada equipo antes del partido, por id. */
  positions?: Map<number, number>;
}) {
  const { t } = useTranslation();
  const played = match.status === "historical" && match.home_goals !== null && match.away_goals !== null;
  const p = probs && probs.status === "ok" ? [pct(probs.p_home), pct(probs.p_draw), pct(probs.p_away)] : null;
  const ok = p && p.every((v) => v !== null) ? (p as number[]) : null;
  const fav = ok ? ok.indexOf(Math.max(...ok)) : -1;
  const outcome = played ? (match.home_goals! > match.away_goals! ? 0 : match.home_goals === match.away_goals ? 1 : 2) : -1;
  const mark = (i: number) => (played && i === fav ? (outcome === fav ? "mk ok" : "mk ko") : undefined);
  const homeWon = played && outcome === 0;
  const awayWon = played && outcome === 2;
  const pos = (id: number) => {
    const n = positions?.get(id);
    return n ? t("matches:card.position", { n }) : "";
  };
  const teams = [
    { name: match.home_team, id: match.home_team_id, goals: match.home_goals, prob: ok?.[0], fav: played ? homeWon || outcome === 1 : fav === 0, st: played ? (homeWon ? WIN : awayWon ? LOSE : EVEN) : EVEN },
    { name: match.away_team, id: match.away_team_id, goals: match.away_goals, prob: ok?.[2], fav: played ? awayWon || outcome === 1 : fav === 2, st: played ? (awayWon ? WIN : homeWon ? LOSE : EVEN) : EVEN },
  ];
  const cols = ok ? ok.map((v) => `${Math.max(v, 1)}fr`).join(" ") : "1fr 1fr 1fr";
  const ncols = ok ? ok.map((v) => `${Math.max(v, 21)}fr`).join(" ") : cols;
  const aria = t("matches:card.aria", { home: match.home_team, away: match.away_team });

  return (
    <Link className="pa-c" to={matchPath(match.id)} aria-label={aria}>
      <span className="pa-d">
        <span>{formatCardDay(match.date)}</span>
        <b className="num">{played ? t("matches:card.final") : formatCardTime(match.date) ?? t("matches:card.tbd")}</b>
      </span>
      {teams.map((team) => (
        <span key={team.id} className="pa-t">
          <Crest team={team.name} league={match.league_code} size={24} />
          <span className="pa-n">
            <span style={team.st}>{team.name}</span>
            <span className="pa-pos">{pos(team.id)}</span>
          </span>
          <b className={team.fav ? "pa-v fav" : "pa-v"}>
            {played ? team.goals : team.prob ?? "—"}
            {!played && team.prob != null && <small> %</small>}
          </b>
        </span>
      ))}
      {ok && !played && (
        <span className="pa-b" role="img" aria-label={t("matches:card.probs", { home: withPercent(String(ok[0])), draw: withPercent(String(ok[1])), away: withPercent(String(ok[2])) })}>
          <span className="pf-bar" style={{ gridTemplateColumns: cols }}>
            <span className="sl" />
            <span className="sd" />
            <span className="sv" />
          </span>
          <span className="pa-x">
            {t("matches:card.draw")} <b className={fav === 1 ? "fav" : undefined}>{withPercent(String(ok[1]))}</b>
          </span>
        </span>
      )}
      {ok && played && (
        <span className="pf" role="img" aria-label={t("matches:card.probs", { home: withPercent(String(ok[0])), draw: withPercent(String(ok[1])), away: withPercent(String(ok[2])) })}>
          <span className="pf-nums" style={{ gridTemplateColumns: ncols }}>
            {ok.map((v, i) => (
              <span key={i} className={i === fav ? "n fav" : "n"}>
                {withPercent(String(v))}
                {mark(i) && <span className={mark(i)} />}
              </span>
            ))}
          </span>
          <span className="pf-bar" style={{ gridTemplateColumns: cols }}>
            <span className="sl" />
            <span className="sd" />
            <span className="sv" />
          </span>
        </span>
      )}
    </Link>
  );
}

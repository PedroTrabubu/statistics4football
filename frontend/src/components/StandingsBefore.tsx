import { type CSSProperties, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { Match, MatchResult } from "../api/types";
import { leagueName, leagueParam } from "../lib/leagues";
import { QUERY, ROUTES, withQuery } from "../lib/routes";
import { type StandingRow, standingsBefore } from "../lib/standings";
import { leagueZones, zoneLabel, zoneOf } from "../lib/zones";
import { Crest } from "./s4f/Crest";
import { ErrorView, LoadingView } from "./StatusView";
import { TeamLabel } from "./s4f/TeamLabel";

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** 04 · Clasificación de la ficha (frontend/DESIGN.md §5): la liga antes del
 * partido como escalera de puntos de todos los equipos, con las zonas y los
 * dos del partido marcados; debajo, el duelo de puestos y la tabla completa
 * al desplegar. Solo en competiciones con una tabla única (la ficha la oculta
 * en las demás). `results`: los resultados de la temporada (los pide la ficha). */
export function StandingsBefore({
  match,
  results,
  loading,
  error,
}: {
  match: Match;
  results: MatchResult[] | null;
  loading: boolean;
  error: string | null;
}) {
  const { t } = useTranslation();
  const [full, setFull] = useState(false);
  const rows = results ? standingsBefore(match, results) : null;
  const ranked = rows?.filter((r) => r.played > 0).length ?? 0;
  const previous = (match.matchday ?? 1) - 1;

  return (
    <>
      {previous > 0 && (
        <p className="f-note" style={{ marginTop: 8 }}>
          {t("matches:standings.note", { n: previous })}
        </p>
      )}
      {loading && !results && <LoadingView label={t("matches:standings.loading")} />}
      {error && <ErrorView message={t("matches:standings.error", { error })} />}
      {rows && ranked === 0 && <p className="f-note">{t("matches:standings.noneYet")}</p>}
      {rows && ranked > 0 && <Ladder match={match} rows={rows} full={full} onToggle={() => setFull((v) => !v)} previous={previous} />}
      <p style={{ marginTop: 12 }}>
        <Link className="f-link" to={withQuery(ROUTES.standings, { [QUERY.league]: leagueParam({ code: match.league_code }) })}>
          {t("matches:standings.full")}
        </Link>
      </p>
    </>
  );
}

function Ladder({
  match,
  rows,
  full,
  onToggle,
  previous,
}: {
  match: Match;
  rows: StandingRow[];
  full: boolean;
  onToggle: () => void;
  previous: number;
}) {
  const { t } = useTranslation();
  const league = match.league_code;
  const teams = rows.length;
  const maxPts = rows[0]?.points || 1;
  const side = (r: StandingRow) => (r.id === match.home_team_id ? "h" : r.id === match.away_team_id ? "a" : "");
  const pos = (i: number) => (rows[i].played > 0 ? i + 1 : null);
  const zone = (i: number) => (pos(i) === null ? null : zoneOf(league, i + 1, teams));
  const zones = leagueZones(league, teams);
  const grid = { "--teams": teams } as CSSProperties;
  const iHome = rows.findIndex((r) => r.id === match.home_team_id);
  const iAway = rows.findIndex((r) => r.id === match.away_team_id);
  const home = rows[iHome];
  const away = rows[iAway];
  const dg = (r: StandingRow) => r.goals_for - r.goals_against;
  const title = (r: StandingRow, i: number) => {
    const z = zone(i);
    return [
      `${pos(i) ?? "—"}.º ${r.team}`,
      t("matches:detail.summary.pts", { count: r.points }),
      `${r.played} ${t("standings:column.played.label")}`,
      `${t("standings:column.goalDifference.label")} ${signed(dg(r))}`,
      z ? zoneLabel(z) : "",
    ]
      .filter(Boolean)
      .join(" · ");
  };

  return (
    <>
      <div
        className="lad"
        style={grid}
        role="img"
        aria-label={t("matches:standings.ladderAria", {
          count: teams,
          homePos: iHome + 1,
          home: home?.team,
          homePts: home?.points,
          awayPos: iAway + 1,
          away: away?.team,
          awayPts: away?.points,
        })}
      >
        {rows.map((r, i) => {
          const s = side(r);
          return (
            <div key={r.id} className="lad-col" title={title(r, i)}>
              <span className={s ? `lad-bar ${s}` : "lad-bar"} style={{ height: `${Math.max(3, Math.round((100 * r.points) / maxPts))}%` }}>
                {s ? (
                  <span className="lad-tag on">
                    <Crest team={r.team} league={league} size={20} />
                    <span>{pos(i) ?? "—"}.º</span>
                    <span className="f-note" style={{ fontWeight: 600 }}>
                      {t("matches:detail.summary.pts", { count: r.points })}
                    </span>
                  </span>
                ) : (
                  <span className="lad-tag">
                    <Crest team={r.team} league={league} size={20} />
                    <span>{r.points}</span>
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>
      <div className="lad-axis" style={grid} aria-hidden="true">
        {rows.map((r, i) => {
          const z = zone(i);
          return (
            <span key={r.id} className={`lad-pos${z ? ` z-${z}` : ""}${side(r) ? " on" : ""}`}>
              {pos(i) ?? "—"}
            </span>
          );
        })}
      </div>
      <div className="lad-zones" style={grid} aria-hidden="true">
        {rows.map((r, i) => {
          const z = zone(i);
          return <span key={r.id} className={z ? `lad-z z-${z}` : "lad-z"} />;
        })}
      </div>
      {zones.length > 0 && (
        <p className="lad-legend">
          {zones.map((z) => (
            <span key={z.key}>
              <span className={`lad-sw z-${z.key}`} />
              {zoneLabel(z.key)}
            </span>
          ))}
        </p>
      )}

      {home && away && (
        <div className="f-sduel">
          {[
            { r: home, i: iHome },
            { r: away, i: iAway },
          ].map(({ r, i }, k) => {
            const z = zone(i);
            return (
              <div key={r.id} className={`f-sd ${side(r)}${k ? " right" : ""}`}>
                <span className="cond num pos pos-b">
                  {pos(i) ?? "—"}
                  <i>{t("matches:detail.summary.position")}</i>
                </span>
                <span>
                  <span className="f-team" style={{ fontSize: 17, fontWeight: 700 }}>
                    <Crest team={r.team} league={league} size={26} />
                    {r.team}
                  </span>
                  <span className="f-note" style={{ display: "block", marginTop: 4 }}>
                    {t("matches:standings.duelLine", {
                      pts: t("matches:detail.summary.pts", { count: r.points }),
                      played: r.played,
                      w: r.wins,
                      d: r.draws,
                      l: r.losses,
                      dg: signed(dg(r)),
                    })}
                  </span>
                  {z && <span className={`lad-ztag z-${z}`}>{zoneLabel(z)}</span>}
                </span>
              </div>
            );
          })}
          <p className="f-sgap">
            <b className="cond num">
              {home.points === away.points
                ? t("matches:detail.datum.level")
                : t("matches:detail.datum.points", { count: Math.abs(home.points - away.points) })}
            </b>
            <span>{t("matches:detail.summary.places", { count: Math.abs(iHome - iAway) })}</span>
          </p>
        </div>
      )}

      <button className="ghost" type="button" aria-expanded={full} onClick={onToggle} style={{ marginTop: 14 }}>
        {t(full ? "matches:standings.fullHide" : "matches:standings.fullShow", { count: teams })}
        <svg className={full ? "chev up" : "chev"} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {full && (
        <div className="f-std2">
          {[rows.slice(0, Math.ceil(teams / 2)), rows.slice(Math.ceil(teams / 2))].map((half, h) => (
            <div
              key={h}
              className="gt"
              role="table"
              aria-label={t("matches:standings.caption", { league: leagueName(league), n: previous })}
              style={{ "--cols": "30px minmax(0, 1fr) 34px 40px 40px 90px" } as CSSProperties}
            >
              <div className="gr gh tight" role="row">
                <span className="r" role="columnheader">
                  #
                </span>
                <span role="columnheader">{t("standings:team")}</span>
                {(["played", "goalDifference", "points"] as const).map((key) => (
                  <span key={key} className="r" role="columnheader" title={t(`standings:column.${key}.title`)}>
                    {t(`standings:column.${key}.label`)}
                  </span>
                ))}
                <span role="columnheader">
                  <span className="vh">{t("matches:standings.barLabel")}</span>
                </span>
              </div>
              {half.map((r) => {
                const i = rows.indexOf(r);
                const z = zone(i);
                const s = side(r);
                return (
                  <div key={r.id} className={`gr tight${s ? " cur" : ""}${z ? ` zr z-${z}` : ""}`} role="row" title={z ? zoneLabel(z) : undefined}>
                    <span className="r" role="cell">
                      {pos(i) ?? "—"}
                    </span>
                    <span role="cell">
                      <span className="f-team">
                        <Crest team={r.team} league={league} size={20} />
                        <span className="f-ell"><TeamLabel name={r.team} /></span>
                      </span>
                    </span>
                    <span className="r" role="cell">
                      {r.played}
                    </span>
                    <span className="r" role="cell">
                      {signed(dg(r))}
                    </span>
                    <span className="r" role="cell">
                      <b>{r.points}</b>
                    </span>
                    <span role="cell">
                      <span className="f-pbar">
                        <span className={`f-pfill${s ? ` ${s}` : ""}`} style={{ width: `${Math.round((100 * r.points) / maxPts)}%` }} />
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

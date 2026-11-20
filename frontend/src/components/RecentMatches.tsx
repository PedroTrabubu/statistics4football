import { type CSSProperties, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { matchPath } from "../lib/routes";
import type { Match, MatchRecent } from "../api/types";
import { formatMatchDate, formatNumber, formatPercent, formatSeason, formatShortDate } from "../lib/format";
import { leagueName } from "../lib/leagues";
import { cards, type TeamMatchView } from "../lib/markets";
import {
  headToHeadSummary,
  OUTCOME_LABEL,
  OUTCOME_LETTER,
  outcomeOf,
  RECENT_SHOWN,
  teamRecent,
  type Venue,
} from "../lib/recentMatches";
import { LeagueLogo } from "./LeagueLogo";
import { Crest } from "./s4f/Crest";
import { TeamName } from "./TeamCrest";

type Scope = "all" | "venue";

/** "6-3"; "—" si falta alguna de las dos cifras. */
function pair(a: number | null | undefined, b: number | null | undefined): string {
  return a == null || b == null ? "—" : `${a}-${b}`;
}

function ScopeTabs({
  scope,
  onChange,
  venueLabel,
  label,
}: {
  scope: Scope;
  onChange: (scope: Scope) => void;
  venueLabel: string;
  label: string;
}) {
  const { t } = useTranslation();
  const tab = (value: Scope, text: string) => (
    <button
      type="button"
      className={scope === value ? "tab-button tab-button-active" : "tab-button"}
      aria-pressed={scope === value}
      onClick={() => onChange(value)}
    >
      {text}
    </button>
  );
  return (
    <div className="tab-group" role="group" aria-label={label}>
      {tab("all", t("matches:recent.scopeAll"))}
      {tab("venue", venueLabel)}
    </div>
  );
}

/** La competición, solo si no es la de la ficha (un recién ascendido, o la
 * liga de cada equipo en la Champions). */
function OtherLeague({ code, current }: { code: string; current: string }) {
  if (code === current) return null;
  return (
    <span className="recent-league" title={leagueName(code)}>
      <LeagueLogo code={code} />
      <span className="recent-league-name">{leagueName(code)}</span>
    </span>
  );
}

/** Botones Todos / en casa-fuera (o «En casa de…») como el seg del rediseño. */
function ScopeSeg({ scope, onChange, venueLabel, label }: { scope: Scope; onChange: (scope: Scope) => void; venueLabel: string; label: string }) {
  const { t } = useTranslation();
  const tab = (value: Scope, text: string) => (
    <button type="button" className={scope === value ? "on" : undefined} aria-pressed={scope === value} onClick={() => onChange(value)}>
      {text}
    </button>
  );
  return (
    <div className="seg" role="group" aria-label={label}>
      {tab("all", t("matches:recent.scopeAll"))}
      {tab("venue", venueLabel)}
    </div>
  );
}

const RES_CLASS = { W: "f-res w", D: "f-res d", L: "f-res l" } as const;
const SQ_CLASS = { W: "f-sq w", D: "f-sq d", L: "f-sq l" } as const;

function TeamRecentList({
  team,
  views,
  league,
  venue,
}: {
  team: string;
  views: TeamMatchView[];
  league: string;
  venue: Venue | null;
}) {
  const { t } = useTranslation();
  const record = { W: 0, D: 0, L: 0 };
  for (const v of views) record[outcomeOf(v)] += 1;
  const place = venue ?? "all";

  return (
    <div style={{ flex: "1 1 480px", minWidth: 0 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px 12px", paddingBottom: 10 }}>
        <span className="f-team" style={{ fontSize: 18, fontWeight: 700 }}>
          <Crest team={team} league={league} size={30} />
          {team}
        </span>
        {views.length > 0 && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10, fontSize: 13, color: "var(--muted)" }}>
            <span>
              <Trans
                i18nKey={`matches:recent.record.${place}`}
                count={views.length}
                values={{ win: record.W, draw: record.D, loss: record.L }}
                components={{ num: <b className="num" style={{ color: "var(--ink)" }} /> }}
              />
            </span>
            {/* Racha: del partido más antiguo al más reciente. */}
            <span className="f-strip" aria-hidden="true">
              {[...views].reverse().map((v, i) => (
                <span key={v.match.id} className={SQ_CLASS[outcomeOf(v)]} style={{ animationDelay: `${0.2 + i * 0.05}s` }} />
              ))}
            </span>
          </span>
        )}
      </div>
      {views.length === 0 ? (
        <p className="f-note">{t(`matches:recent.none.${place}`)}</p>
      ) : (
        <div
          className="gt"
          role="table"
          aria-label={t("matches:recent.tableLabel", { team })}
          style={{ "--cols": "22px 84px minmax(0, 1fr) 48px 66px 46px" } as CSSProperties}
        >
          <div className="gr gh" role="row">
            <span role="columnheader">
              <span className="vh">{t("matches:recent.column.result")}</span>
            </span>
            <span role="columnheader">{t("matches:recent.column.date")}</span>
            <span role="columnheader">{t("matches:recent.column.rival")}</span>
            <span className="r" role="columnheader">
              {t("matches:recent.column.goals")}
            </span>
            <span className="r" role="columnheader">
              {t("matches:recent.column.corners")}
            </span>
            <span className="r" role="columnheader">
              {t("matches:recent.column.cards")}
            </span>
          </div>
          {views.map((v) => {
            const outcome = outcomeOf(v);
            const { match } = v;
            const rival = v.venue === "home" ? match.away_team : match.home_team;
            return (
              <div key={match.id} className="gr" role="row">
                <span role="cell">
                  <span className={RES_CLASS[outcome]} title={OUTCOME_LABEL[outcome]}>
                    {OUTCOME_LETTER[outcome]}
                  </span>
                </span>
                <span className="num f-note" role="cell" style={{ whiteSpace: "nowrap" }}>
                  {formatMatchDate(match.date)}
                </span>
                <span role="cell">
                  <span className="f-team">
                    <span className="f-venue" title={t(`matches:recent.venue.${v.venue}.title`)} aria-label={t(`matches:recent.venue.${v.venue}.label`)}>
                      {t(`matches:recent.venue.${v.venue}.letter`)}
                    </span>
                    <Crest team={rival} league={match.league_code} size={20} />
                    <span className="f-ell">{rival}</span>
                    <OtherLeague code={match.league_code} current={league} />
                  </span>
                </span>
                <span className="r" role="cell">
                  <Link className="f-score" to={matchPath(match.id)} title={t("matches:recent.seeMatch")}>
                    {pair(v.goalsFor, v.goalsAgainst)}
                  </Link>
                </span>
                <span className="r" role="cell">
                  {pair(v.statsFor?.corners, v.statsAgainst?.corners)}
                </span>
                <span className="r" role="cell">
                  {pair(cards(v.statsFor), cards(v.statsAgainst))}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** 05 · Forma, segunda parte: los últimos partidos de cada equipo, uno a uno,
 * con los córners y las tarjetas de cada uno; «Local en casa, visitante
 * fuera» los filtra. */
export function RecentMatches({ match, recent }: { match: Match; recent: MatchRecent }) {
  const { t } = useTranslation();
  const [scope, setScope] = useState<Scope>("all");
  const venue = scope === "venue";
  const list = (matches: MatchRecent["home"], teamId: number, side: Venue) =>
    teamRecent(matches, teamId, venue ? side : null).slice(0, RECENT_SHOWN);

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px 16px", marginTop: 40 }}>
        <h3 className="f-h3" style={{ fontSize: 22 }}>
          {t("matches:recent.titleN", { count: RECENT_SHOWN })}
        </h3>
        <ScopeSeg scope={scope} onChange={setScope} venueLabel={t("matches:recent.scopeVenue")} label={t("matches:recent.scopeLabel")} />
      </div>
      <p className="f-note" style={{ marginTop: 6 }}>
        {t("matches:recent.legend")} {t("matches:recent.stripOrder")}
      </p>
      <div className="f-cols">
        <TeamRecentList
          team={match.home_team}
          league={match.league_code}
          views={list(recent.home, match.home_team_id, "home")}
          venue={venue ? "home" : null}
        />
        <TeamRecentList
          team={match.away_team}
          league={match.league_code}
          views={list(recent.away, match.away_team_id, "away")}
          venue={venue ? "away" : null}
        />
      </div>
    </>
  );
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="stat-tile">
      <span className="stat-tile-value">{value}</span>
      <span className="stat-tile-label">{label}</span>
    </div>
  );
}

/** Enfrentamientos directos previos, de todas las temporadas: el balance, lo
 * habitual en goles, corners y tarjetas, y cada partido. "En casa": solo los
 * jugados en el campo de este. */
export function HeadToHead({ match, recent }: { match: Match; recent: MatchRecent }) {
  const { t } = useTranslation();
  const [scope, setScope] = useState<Scope>("all");
  const all = teamRecent(recent.h2h, match.home_team_id);
  const views = scope === "venue" ? all.filter((v) => v.venue === "home") : all;
  const summary = headToHeadSummary(views);

  if (all.length === 0) {
    return <p className="muted">{t("matches:h2h.none")}</p>;
  }

  return (
    <div className="head-to-head">
      <div className="recent-toolbar">
        <p className="muted head-to-head-lead">{t("matches:h2h.lead", { count: all.length })}</p>
        <ScopeTabs
          scope={scope}
          onChange={setScope}
          venueLabel={t("matches:h2h.scopeVenue", { team: match.home_team })}
          label={t("matches:h2h.scopeLabel")}
        />
      </div>

      {views.length === 0 ? (
        <p className="muted">{t("matches:h2h.noneAtHome", { team: match.home_team })}</p>
      ) : (
        <>
          {/* Balance: victorias del local, empates y del visitante. */}
          <div className="h2h-balance" aria-hidden="true">
            {summary.wins > 0 && <span className="is-home" style={{ flexGrow: summary.wins }} />}
            {summary.draws > 0 && <span className="is-draw" style={{ flexGrow: summary.draws }} />}
            {summary.losses > 0 && <span className="is-away" style={{ flexGrow: summary.losses }} />}
          </div>
          <div className="stat-tiles head-to-head-tiles">
            <Tile value={String(summary.wins)} label={t("matches:h2h.tile.wins", { team: match.home_team })} />
            <Tile value={String(summary.draws)} label={t("matches:h2h.tile.draws")} />
            <Tile value={String(summary.losses)} label={t("matches:h2h.tile.wins", { team: match.away_team })} />
            <Tile value={formatNumber(summary.goalsPerMatch, 1)} label={t("matches:h2h.tile.goalsPerMatch")} />
            <Tile value={formatPercent(summary.over25, 0)} label={t("matches:h2h.tile.over25")} />
            <Tile value={formatPercent(summary.btts, 0)} label={t("matches:h2h.tile.btts")} />
            <Tile value={formatNumber(summary.cornersPerMatch, 1)} label={t("matches:h2h.tile.cornersPerMatch")} />
            <Tile value={formatNumber(summary.cardsPerMatch, 1)} label={t("matches:h2h.tile.cardsPerMatch")} />
          </div>

          <table className="recent-table head-to-head-table">
            <thead>
              <tr>
                <th>{t("matches:recent.column.date")}</th>
                <th className="recent-home">
                  <span className="recent-team-head">{t("matches:h2h.column.home")}</span>
                </th>
                <th className="recent-num">
                  <span className="visually-hidden">{t("matches:recent.column.result")}</span>
                </th>
                <th className="recent-away">
                  <span className="recent-team-head">{t("matches:h2h.column.away")}</span>
                </th>
                <th className="recent-num">{t("matches:recent.column.corners")}</th>
                <th className="recent-num">{t("matches:recent.column.cards")}</th>
              </tr>
            </thead>
            <tbody>
              {views.map((v) => {
                const m = v.match;
                const winner = m.home_goals! > m.away_goals! ? "home" : m.home_goals! < m.away_goals! ? "away" : null;
                const ht = m.home_ht_goals !== null && m.away_ht_goals !== null;
                return (
                  <tr key={m.id}>
                    <td className="recent-date">
                      {formatShortDate(m.date)}
                      <span className="recent-season">
                        {m.league_code === match.league_code ? formatSeason(m.season) : leagueName(m.league_code)}
                      </span>
                    </td>
                    <td className={winner === "home" ? "recent-home recent-winner" : "recent-home"}>
                      <TeamName team={m.home_team} league={m.league_code} reverse />
                    </td>
                    <td className="recent-num recent-score">
                      <Link to={matchPath(m.id)} title={t("matches:recent.seeMatch")}>
                        {m.home_goals}-{m.away_goals}
                      </Link>
                      {ht && (
                        <span className="recent-ht" title={t("matches:h2h.halfTime")}>
                          ({m.home_ht_goals}-{m.away_ht_goals})
                        </span>
                      )}
                    </td>
                    <td className={winner === "away" ? "recent-away recent-winner" : "recent-away"}>
                      <TeamName team={m.away_team} league={m.league_code} />
                    </td>
                    <td className="recent-num">{pair(m.home_stats?.corners, m.away_stats?.corners)}</td>
                    <td className="recent-num">{pair(cards(m.home_stats), cards(m.away_stats))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="small muted">{t("matches:h2h.legend")}</p>
        </>
      )}
    </div>
  );
}

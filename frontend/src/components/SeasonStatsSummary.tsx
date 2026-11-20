import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { TeamSeasonStats } from "../api/types";
import { formatFixed, formatPct, formatSeason } from "../lib/format";
import { leagueParam } from "../lib/leagues";
import { QUERY, ROUTES, withQuery } from "../lib/routes";
import { Crest } from "./s4f/Crest";

/** Una cifra de temporada de los dos equipos: valor y barra de cada uno
 * (local en negro, visitante en gris), sobre `max` (100 en porcentajes). */
function Tile({
  label,
  home,
  away,
  values,
  max,
}: {
  label: string;
  home: string;
  away: string;
  values: [number | null | undefined, number | null | undefined];
  max: number;
}) {
  const width = (v: number | null | undefined) => (v == null || max <= 0 ? 0 : Math.min(100, (v / max) * 100));
  return (
    <div className="f-tile">
      <p style={{ fontSize: 14, fontWeight: 700 }}>{label}</p>
      {[home, away].map((text, i) => (
        <span key={i} className="f-srow">
          <b className="num">{text}</b>
          <span className="f-track" aria-hidden="true">
            <span className={i ? "f-fill k-a" : "f-fill ink"} style={{ width: `${width(values[i])}%` }} />
          </span>
        </span>
      ))}
    </div>
  );
}

/** 07 · Temporada de la ficha (frontend/DESIGN.md §5): las cifras de la
 * temporada de los dos equipos, con su barra (local en tinta, visitante en
 * gris oscuro). */
export function SeasonStatsSummary({
  homeStats,
  awayStats,
  homeTeam,
  awayTeam,
  league,
}: {
  homeStats: TeamSeasonStats | null;
  awayStats: TeamSeasonStats | null;
  homeTeam: string;
  awayTeam: string;
  league: string;
}) {
  const { t } = useTranslation();
  if (homeStats === null && awayStats === null) {
    return <p className="f-note">{t("matches:seasonSummary.noData")}</p>;
  }

  const season = homeStats?.season ?? awayStats?.season;
  const home = homeStats?.overall;
  const away = awayStats?.overall;

  return (
    <>
      <p className="f-note" style={{ marginTop: 8 }}>
        {t("matches:seasonSummary.season", { season: season ? formatSeason(season) : "" })}
      </p>
      <p style={{ display: "flex", flexWrap: "wrap", gap: "8px 20px", marginTop: 12, fontSize: 14, fontWeight: 600 }}>
        {[
          [homeTeam, "sl"],
          [awayTeam, "sv"],
        ].map(([team, cls]) => (
          <span key={cls} className="f-team">
            <span className={`sw ${cls}`} style={{ width: 18, height: 6 }} />
            <Crest team={team} league={league} size={20} />
            {team}
          </span>
        ))}
      </p>
      <div className="f-tiles" style={{ marginTop: 12, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
        <Tile
          label={t("matches:seasonSummary.played")}
          home={home ? String(home.matches_played) : "—"}
          away={away ? String(away.matches_played) : "—"}
          values={[home?.matches_played, away?.matches_played]}
          max={Math.max(home?.matches_played ?? 0, away?.matches_played ?? 0)}
        />
        <Tile
          label={t("matches:seasonSummary.pointsPerGame")}
          home={home?.points_per_game != null ? formatFixed(home.points_per_game, 2) : "—"}
          away={away?.points_per_game != null ? formatFixed(away.points_per_game, 2) : "—"}
          values={[home?.points_per_game, away?.points_per_game]}
          max={3}
        />
        <Tile label={t("matches:seasonSummary.over15")} home={formatPct(home?.over_1_5_pct ?? null)} away={formatPct(away?.over_1_5_pct ?? null)} values={[home?.over_1_5_pct, away?.over_1_5_pct]} max={100} />
        <Tile label={t("matches:seasonSummary.over25")} home={formatPct(home?.over_2_5_pct ?? null)} away={formatPct(away?.over_2_5_pct ?? null)} values={[home?.over_2_5_pct, away?.over_2_5_pct]} max={100} />
        <Tile label={t("matches:seasonSummary.btts")} home={formatPct(home?.btts_pct ?? null)} away={formatPct(away?.btts_pct ?? null)} values={[home?.btts_pct, away?.btts_pct]} max={100} />
        <Tile label={t("matches:seasonSummary.cleanSheet")} home={formatPct(home?.clean_sheet_pct ?? null)} away={formatPct(away?.clean_sheet_pct ?? null)} values={[home?.clean_sheet_pct, away?.clean_sheet_pct]} max={100} />
      </div>
      <p style={{ marginTop: 12 }}>
        <Link className="f-link" to={withQuery(ROUTES.standings, { [QUERY.league]: leagueParam({ code: league }) })}>
          {t("matches:seasonSummary.fullTable")}
        </Link>
      </p>
    </>
  );
}

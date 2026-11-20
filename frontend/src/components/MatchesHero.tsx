import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getHitRateSlice, getMatchResultProbabilities, getUpcomingMatches } from "../api/client";
import type { League } from "../api/types";
import { formatCardDay, formatCardTime, formatFixed, formatSeason, withPercent } from "../lib/format";
import { leagueName, leagueParam } from "../lib/leagues";
import { roundTo100 } from "../lib/resultProbabilities";
import { matchPath, QUERY, ROUTES, withQuery } from "../lib/routes";
import { useApi } from "../lib/useApi";
import { Corner } from "./s4f/Corner";
import { Crest } from "./s4f/Crest";

/** Cabecera de Partidos: el próximo partido de la liga, con el 1X2 del modelo
 * (atajo a su ficha). Sin partidos por jugar, no se pinta. */
export function NextMatchCard({ league }: { league: League }) {
  const { t } = useTranslation();
  const upcoming = useApi(
    () => getUpcomingMatches({ league_id: league.id, limit: 20 }).then((list) => [...list].sort((a, b) => a.date.localeCompare(b.date))[0] ?? null),
    [league.id],
  );
  const match = upcoming.data;
  const probs = useApi(() => (match ? getMatchResultProbabilities(match.id) : Promise.resolve(null)), [match?.id]);
  if (!match) return null;
  const p = probs.data?.prediction;
  const pct = p && p.status === "ok" && p.p_home !== null && p.p_draw !== null && p.p_away !== null ? roundTo100([p.p_home, p.p_draw, p.p_away]) : null;
  const fav = pct ? pct.indexOf(Math.max(...pct)) : -1;
  const time = formatCardTime(match.date) ?? t("matches:card.tbd");
  return (
    <Link
      className="hn-nx"
      to={matchPath(match.id)}
      aria-label={t("matches:hero.nextAria", { home: match.home_team, away: match.away_team, when: `${formatCardDay(match.date)}, ${time}` })}
    >
      <span className="hn-cap">{t("matches:hero.next", { day: formatCardDay(match.date) })}</span>
      <span className="hn-nxm">
        <span className="hn-tms">
          {[match.home_team, match.away_team].map((team) => (
            <span key={team} className="hn-tm">
              <Crest team={team} league={match.league_code} size={24} />
              <span>{team}</span>
            </span>
          ))}
        </span>
        <span className="kick cond num">{time}</span>
      </span>
      {pct && (
        <span className="pf" aria-hidden="true">
          <span className="pf-nums" style={{ gridTemplateColumns: pct.map((v) => `${Math.max(v, 14)}fr`).join(" ") }}>
            {pct.map((v, i) => (
              <span key={i} className={i === fav ? "n fav" : "n"}>
                {withPercent(String(v))}
              </span>
            ))}
          </span>
          <span className="pf-bar" style={{ gridTemplateColumns: pct.map((v) => `${Math.max(v, 1)}fr`).join(" ") }}>
            <span className="sl" />
            <span className="sd" />
            <span className="sv" />
          </span>
        </span>
      )}
    </Link>
  );
}

/** Cabecera de Partidos: cuánto acertó el 1X2 del modelo en la temporada (el
 * resultado que veía más probable), con la raya del favorito de las cuotas.
 * Enlaza a Aciertos con esa liga y temporada. Sin datos, no se pinta. */
export function AccuracyCard({ league, season }: { league: League; season: string }) {
  const { t } = useTranslation();
  const slice = useApi(() => getHitRateSlice(league.code, season).catch(() => null), [league.code, season]);
  const model = slice.data?.models.result_1x2;
  const total = model?.available ? model.total : undefined;
  if (!total || total.rate === null || total.n === 0) return null;
  const rate = total.rate * 100;
  const base = total.base === null ? null : total.base * 100;
  const pct1 = (x: number) => withPercent(formatFixed(x, 1));
  return (
    <Link
      className="hn-acc"
      to={withQuery(ROUTES.hitRate, { [QUERY.league]: leagueParam({ code: league.code }), [QUERY.season]: season })}
      title={t(base === null ? "matches:hero.accuracyTitleNoBase" : "matches:hero.accuracyTitle", {
        hits: total.hits,
        count: total.n,
        league: leagueName(league.code),
        season: formatSeason(season),
        base: base === null ? "" : pct1(base),
      })}
    >
      <span className="hn-cap">{t("matches:hero.accuracy", { season: formatSeason(season) })}</span>
      <span className="hn-acv">
        <Corner pct={Math.round(rate)} size={34} />
        <b className="cond num">
          {formatFixed(rate, 1)}
          <small> %</small>
        </b>
        <span className="hn-s">
          {t("matches:hero.accuracyCount", { hits: total.hits, count: total.n })}
          <br />
          {t("matches:hero.played")}
        </span>
      </span>
      <span className="hn-acb" aria-hidden="true">
        <span style={{ width: `${rate}%` }} />
        {base !== null && <i style={{ left: `${base}%` }} />}
      </span>
      <span className="hn-s">
        {base !== null && `${t("matches:hero.accuracyTick", { pct: pct1(base) })} `}
        <u>{t("matches:hero.accuracyLink")}</u> →
      </span>
    </Link>
  );
}

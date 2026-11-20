import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { getLeagueMatchdays, getLeagues } from "../api/client";
import type { League } from "../api/types";
import { LeagueSwitch } from "../components/LeagueSwitch";
import { MatchdayBrowser } from "../components/MatchdayBrowser";
import { AccuracyCard, NextMatchCard } from "../components/MatchesHero";
import { PageHero } from "../components/PageHero";
import { formatSeason } from "../lib/format";
import { leagueName, leagueParam, orderLeagues, parseLeagueParam, useSelectedLeagueCode } from "../lib/leagues";
import { QUERY } from "../lib/routes";
import { useApi } from "../lib/useApi";

/** Partidos (frontend/DESIGN.md §5): cabecera con el próximo partido y el
 * acierto del 1X2; la temporada en la fila de ligas; la jornada en una barra
 * fija y sus partidos en tarjetas. Con «Todas», un bloque por liga. */
export function MatchesPage() {
  const { t } = useTranslation();
  const [storedCode, setStoredCode] = useSelectedLeagueCode();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: leagues } = useApi(() => getLeagues(), []);

  // La URL manda: con un ?league= valido se ve esa liga; sin el, o con uno que
  // no vale, la elegida en el resto de la web (como antes).
  const param = searchParams.get(QUERY.league);
  const fromUrl = leagues ? parseLeagueParam(param, leagues) : undefined;
  const leagueCode = fromUrl !== undefined ? fromUrl : storedCode;
  const league = leagues?.find((l) => l.code === leagueCode);

  const writeParam = (value: string) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(QUERY.league, value);
        return next;
      },
      // Cambiar de liga no deja una entrada nueva en el historial.
      { replace: true },
    );

  // La liga del enlace pasa a ser la elegida en toda la web, y la URL refleja
  // siempre la que se ve: asi se mantiene al recargar o abrir otra pestaña.
  useEffect(() => {
    if (!leagues) return;
    if (leagueCode !== storedCode) setStoredCode(leagueCode);
    const wanted = leagueCode === null ? leagueParam(null) : league ? leagueParam(league) : null;
    if (wanted !== null && param !== wanted) writeParam(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leagues, leagueCode, storedCode, league, param]);

  const changeLeague = (code: string | null) => {
    setStoredCode(code);
    const next = code === null ? null : leagues?.find((l) => l.code === code);
    if (next !== undefined) writeParam(leagueParam(next));
  };
  const leagueSwitch = (aside?: ReactNode) => (
    <LeagueSwitch leagues={leagues} value={leagueCode} onChange={changeLeague} allowAll aside={aside} />
  );

  // La key reinicia temporada y jornada al cambiar de liga.
  if (league) return <LeagueMatches key={league.id} league={league} leagueSwitch={leagueSwitch} />;
  return (
    <>
      <PageHero eyebrow={leagueCode === null ? t("common:league.all") : undefined} title={t("nav:matches")} lead={t("matches:page.lead")} />
      {leagueSwitch()}
      {leagues && leagueCode === null && orderLeagues(leagues).map((l) => <LeagueBlock key={l.id} league={l} />)}
    </>
  );
}

/** Selector de temporada (en la fila de ligas o en la cabecera de un bloque). */
function SeasonSelect({ seasons, value, onChange }: { seasons: string[]; value: string; onChange: (season: string) => void }) {
  const { t } = useTranslation();
  return (
    <select className="fld fld-s" aria-label={t("matches:browser.season")} value={value} onChange={(e) => onChange(e.target.value)}>
      {seasons.map((s) => (
        <option key={s} value={s}>
          {t("matches:browser.seasonOption", { season: formatSeason(s) })}
        </option>
      ))}
    </select>
  );
}

/** Una liga: cabecera con sus dos fichas, temporada en la fila de ligas y la jornada. */
function LeagueMatches({ league, leagueSwitch }: { league: League; leagueSwitch: (aside?: ReactNode) => ReactNode }) {
  const { t } = useTranslation();
  const [season, setSeason] = useState<string | undefined>(undefined);
  const calendar = useApi(() => getLeagueMatchdays(league.id, season), [league.id, season]);
  const info = calendar.data;
  return (
    <>
      <PageHero
        eyebrow={info?.season ? t("matches:page.kicker", { league: leagueName(league.code), season: formatSeason(info.season) }) : leagueName(league.code)}
        title={t("nav:matches")}
        lead={t("matches:page.lead")}
        aside={
          <>
            <NextMatchCard league={league} />
            {info?.season && <AccuracyCard league={league} season={info.season} />}
          </>
        }
      />
      {leagueSwitch(info?.season ? <SeasonSelect seasons={info.seasons} value={info.season} onChange={setSeason} /> : undefined)}
      <div aria-hidden="true" style={{ height: 20 }} />
      {/* La key vuelve a la jornada actual al cambiar de temporada. */}
      <MatchdayBrowser key={info?.season ?? ""} league={league} calendar={calendar} />
    </>
  );
}

/** «Todas»: un bloque por liga con su nombre, su temporada y su jornada. */
function LeagueBlock({ league }: { league: League }) {
  const [season, setSeason] = useState<string | undefined>(undefined);
  const calendar = useApi(() => getLeagueMatchdays(league.id, season), [league.id, season]);
  const info = calendar.data;
  return (
    <section style={{ marginTop: 48 }} aria-label={leagueName(league.code)}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px 16px", paddingBottom: 10 }}>
        <h2 className="cond" style={{ fontSize: 32, lineHeight: 1 }}>
          {leagueName(league.code)}
        </h2>
        {info?.season && <SeasonSelect seasons={info.seasons} value={info.season} onChange={setSeason} />}
      </div>
      <MatchdayBrowser key={info?.season ?? ""} league={league} calendar={calendar} />
    </section>
  );
}

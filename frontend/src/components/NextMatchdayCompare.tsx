import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getLeagueMatchdays, getMatches } from "../api/client";
import type { Match } from "../api/types";
import { formatDateRange, formatKickoff, formatMatchday, joinParts } from "../lib/format";
import { nextPendingMatchday } from "../lib/matchdays";
import { dayKey, dayLabel } from "../lib/streaks";
import { useApi } from "../lib/useApi";
import { useKeepInView } from "../lib/useKeepInView";
import { Crest } from "./s4f/Crest";
import { TeamLabel } from "./s4f/TeamLabel";

/** Clave de una pareja de equipos, sin importar el orden. */
const pairKey = (keys: string[]) => [...keys].sort().join("|");
const teamKeys = (match: Match): [string, string] => [String(match.home_team_id), String(match.away_team_id)];

const IconCompare = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 3 4 7l4 4" />
    <path d="M4 7h16" />
    <path d="m16 21 4-4-4-4" />
    <path d="M20 17H4" />
  </svg>
);

/** Porcentajes: «Comparar partido de la jornada» (frontend/DESIGN.md §5). Un
 * botón que despliega los partidos pendientes de la siguiente jornada; cada
 * uno compara a sus dos equipos (como marcar «Comparar» en sus dos filas). Se
 * piden al abrir. `available`: equipos con datos en la temporada que se ve;
 * un partido sin alguno de los dos no se puede comparar. Si hoy hay partidos
 * de otra jornada (adelantados o aplazados), van antes, en su bloque «Hoy».
 *
 * Árbitros (`mode` "referee"): «Árbitros de la jornada». Cada partido, con su
 * árbitro designado y el % de este en la opción elegida (`rateOf`); al
 * elegirlo se ve solo su fila. `available` y `picked`, por nombre de árbitro;
 * sin designar o sin partidos en la temporada, no se puede elegir. */
export function NextMatchdayMenu({
  mode = "team",
  leagueId,
  leagueCode,
  available,
  picked,
  onCompare,
  rateOf,
}: {
  mode?: "team" | "referee";
  leagueId: number | undefined;
  leagueCode: string;
  available: Set<string>;
  picked: string[];
  onCompare: (keys: string[]) => void;
  rateOf?: (referee: string) => string | null;
}) {
  const byReferee = mode === "referee";
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useKeepInView(menuRef, open);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const { data, loading, error } = useApi(async () => {
    if (!open || leagueId === undefined) return null;
    const info = await getLeagueMatchdays(leagueId);
    const matchday = nextPendingMatchday(info);
    // Los de hoy, aunque sean de otra jornada (adelantados o aplazados): de medianoche a medianoche, hora local.
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const [round, today] = await Promise.all([
      matchday === null || !info.season
        ? Promise.resolve([] as Match[])
        : getMatches({ league_id: leagueId, season: info.season, matchday, limit: 50 }),
      getMatches({ league_id: leagueId, status: "scheduled", date_from: dayStart.toISOString(), date_to: dayEnd.toISOString(), limit: 50 }),
    ]);
    const pending = (list: Match[]) =>
      list.filter((m) => m.status === "scheduled" && m.league_id === leagueId).sort((a, b) => a.date.localeCompare(b.date));
    const matches = pending(round);
    const inRound = new Set(matches.map((m) => m.id));
    return { leagueId, matchday, matches, today: pending(today).filter((m) => !inRound.has(m.id)), day: dayKey(now) };
  }, [open, leagueId]);

  // Al cambiar de liga, hasta que llegue la nueva jornada no se enseña la anterior.
  const current = data && data.leagueId === leagueId ? data : null;
  const matches = current?.matches ?? [];
  const today = current?.today ?? [];
  // Hoy, con su jornada si todos son de la misma (la adelantada).
  const todayRounds = new Set(today.map((m) => m.matchday));
  const todayTitle = current
    ? joinParts(
        dayLabel(current.day, 0).name,
        dayLabel(current.day, 0).date,
        todayRounds.size === 1 ? formatMatchday(today[0].matchday, leagueCode) : null,
      )
    : null;
  const selected = byReferee ? (picked.length === 1 ? picked[0] : null) : picked.length === 2 ? pairKey(picked) : null;
  const dates = matches.length > 0 ? formatDateRange(matches[0].date, matches[matches.length - 1].date) : null;
  const buttonLabel = t(byReferee ? "markets:page.nextReferee.button" : "markets:page.nextCompare.button");

  /** Lo que elige cada partido y, si no se puede, por qué. */
  const choice = (match: Match): { keys: string[]; active: boolean; why: string | null; label: string } => {
    if (byReferee) {
      const referee = match.referee;
      const why = !referee
        ? t("markets:page.nextReferee.notDesignatedTitle")
        : !available.has(referee)
          ? t("markets:page.nextReferee.noData", { name: referee })
          : null;
      return {
        keys: referee ? [referee] : [],
        active: referee !== null && selected === referee,
        why,
        label: referee
          ? t("markets:page.nextReferee.card", { home: match.home_team, away: match.away_team, referee })
          : t("markets:page.nextReferee.cardNotDesignated", { home: match.home_team, away: match.away_team }),
      };
    }
    const keys = teamKeys(match);
    const missing = [match.home_team, match.away_team].filter((_, i) => !available.has(keys[i]));
    return {
      keys,
      active: selected === pairKey(keys),
      why: missing.length > 0 ? t("markets:page.nextCompare.noData", { team: missing.join(" / ") }) : null,
      label: t("markets:page.nextCompare.card", { home: match.home_team, away: match.away_team }),
    };
  };

  /** Un partido del menú: sus equipos y, a la derecha, la hora (con el árbitro y su % encima, en Árbitros). */
  const item = (match: Match) => {
    const { keys, active, why, label } = choice(match);
    const rate = byReferee && match.referee && !why ? rateOf?.(match.referee) : null;
    return (
      <button
        key={match.id}
        type="button"
        role="menuitem"
        className={active ? "km-item on" : "km-item"}
        disabled={why !== null}
        title={why ?? undefined}
        aria-label={label}
        onClick={() => {
          onCompare(active ? [] : keys);
          setOpen(false);
        }}
      >
        <span className="km-teams">
          <Crest team={match.home_team} league={leagueCode} size={20} />
          <span><TeamLabel name={match.home_team} /></span>
          <span aria-hidden="true" style={{ opacity: 0.5 }}>
            –
          </span>
          <span><TeamLabel name={match.away_team} /></span>
          <Crest team={match.away_team} league={leagueCode} size={20} />
        </span>
        {byReferee ? (
          <span className="km-ref">
            <b>
              {match.referee ?? t("markets:page.nextReferee.notDesignated")}
              {rate && <span className="num"> · {rate}</span>}
            </b>
            <span className="num km-when">{formatKickoff(match.date)}</span>
          </span>
        ) : (
          <span className="num km-when">{formatKickoff(match.date)}</span>
        )}
      </button>
    );
  };

  return (
    <span ref={rootRef} style={{ position: "relative" }}>
      <button type="button" className="ghost" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <IconCompare />
        {buttonLabel}
        <svg className={open ? "chev up" : "chev"} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          ref={menuRef}
          className="kmenu km-cmp"
          role="menu"
          aria-label={buttonLabel}
          // Con el árbitro al lado, más ancho para que no se partan los equipos; nunca más que la pantalla (el resto,
          // en .kmenu.km-cmp, y useKeepInView lo mete dentro si se sale por un lado).
          style={byReferee ? { minWidth: "min(520px, calc(100vw - 16px))" } : undefined}
        >
          {loading && !current && <p className="km-note">{t("markets:page.nextCompare.loading")}</p>}
          {error && <p className="km-note">{t("markets:page.nextCompare.error", { error })}</p>}
          {current && matches.length === 0 && today.length === 0 && (
            <p className="km-note">{t("markets:page.nextCompare.empty")}</p>
          )}
          {today.length > 0 && (
            <p className="km-title">
              {todayTitle} · {t("markets:page.nextCompare.pick")}
            </p>
          )}
          {today.map(item)}
          {matches.length > 0 && (
            <p className="km-title">
              {joinParts(formatMatchday(current?.matchday, leagueCode), dates)}
              {today.length === 0 && ` · ${t("markets:page.nextCompare.pick")}`}
            </p>
          )}
          {matches.map(item)}
        </div>
      )}
    </span>
  );
}

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getLeagueMatchdays, getMatches } from "../api/client";
import type { Match } from "../api/types";
import { formatDateRange, formatKickoff, formatMatchday, joinParts } from "../lib/format";
import { nextPendingMatchday } from "../lib/matchdays";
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
 * un partido sin alguno de los dos no se puede comparar. */
export function NextMatchdayMenu({
  leagueId,
  leagueCode,
  available,
  picked,
  onCompare,
}: {
  leagueId: number | undefined;
  leagueCode: string;
  available: Set<string>;
  picked: string[];
  onCompare: (keys: string[]) => void;
}) {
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
    if (matchday === null || !info.season) return { leagueId, matchday, matches: [] as Match[] };
    const matches = await getMatches({ league_id: leagueId, season: info.season, matchday, limit: 50 });
    return {
      leagueId,
      matchday,
      matches: matches
        .filter((m) => m.status === "scheduled" && m.league_id === leagueId)
        .sort((a, b) => a.date.localeCompare(b.date)),
    };
  }, [open, leagueId]);

  // Al cambiar de liga, hasta que llegue la nueva jornada no se enseña la anterior.
  const current = data && data.leagueId === leagueId ? data : null;
  const matches = current?.matches ?? [];
  const selected = picked.length === 2 ? pairKey(picked) : null;
  const dates = matches.length > 0 ? formatDateRange(matches[0].date, matches[matches.length - 1].date) : null;

  return (
    <span ref={rootRef} style={{ position: "relative" }}>
      <button type="button" className="ghost" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <IconCompare />
        {t("markets:page.nextCompare.button")}
        <svg className={open ? "chev up" : "chev"} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div ref={menuRef} className="kmenu km-cmp" role="menu" aria-label={t("markets:page.nextCompare.button")}>
          {loading && !current && <p className="km-note">{t("markets:page.nextCompare.loading")}</p>}
          {error && <p className="km-note">{t("markets:page.nextCompare.error", { error })}</p>}
          {current && matches.length === 0 && <p className="km-note">{t("markets:page.nextCompare.empty")}</p>}
          {matches.length > 0 && (
            <p className="km-title">
              {joinParts(formatMatchday(current?.matchday, leagueCode), dates)} · {t("markets:page.nextCompare.pick")}
            </p>
          )}
          {matches.map((match) => {
            const keys = teamKeys(match);
            const missing = [match.home_team, match.away_team].filter((_, i) => !available.has(keys[i]));
            const active = selected === pairKey(keys);
            return (
              <button
                key={match.id}
                type="button"
                role="menuitem"
                className={active ? "km-item on" : "km-item"}
                disabled={missing.length > 0}
                title={missing.length > 0 ? t("markets:page.nextCompare.noData", { team: missing.join(" / ") }) : undefined}
                aria-label={t("markets:page.nextCompare.card", { home: match.home_team, away: match.away_team })}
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
                <span className="num km-when">{formatKickoff(match.date)}</span>
              </button>
            );
          })}
        </div>
      )}
    </span>
  );
}

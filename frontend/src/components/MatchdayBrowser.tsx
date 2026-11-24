import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getHitRateSlice, getMatches } from "../api/client";
import type { League, LeagueMatchdays, Match, ResultProbabilities } from "../api/types";
import { formatDateRange, formatFixed, formatMatchday, formatSeason, withPercent } from "../lib/format";
import { leagueParam } from "../lib/leagues";
import { useCardData } from "../lib/matchCards";
import { nextPendingMatchday } from "../lib/matchdays";
import { outcomeOf } from "../lib/resultProbabilities";
import { QUERY, ROUTES, withQuery } from "../lib/routes";
import { useApi } from "../lib/useApi";
import { MatchCard } from "./s4f/MatchCard";
import { EmptyView, ErrorView, LoadingView } from "./StatusView";
import "../styles/s4f-partidos.css";

/** El calendario de una liga y temporada (lo pide la página: la temporada se
 * elige fuera, en la fila de ligas o en la cabecera de cada liga). */
export interface CalendarState {
  data: LeagueMatchdays | null;
  loading: boolean;
  error: string | null;
}

function Chev({ open }: { open: boolean }) {
  return (
    <svg className={open ? "chev up" : "chev"} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ alignSelf: "center", marginLeft: "auto" }}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

const Arrow = ({ back }: { back?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={back ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
  </svg>
);

/** El favorito del modelo (0 local, 1 empate, 2 visitante), o -1 sin porcentajes. */
function favouriteOf(p: ResultProbabilities | undefined): number {
  if (!p || p.status !== "ok" || p.p_home === null || p.p_draw === null || p.p_away === null) return -1;
  const v = [p.p_home, p.p_draw, p.p_away];
  return v.indexOf(Math.max(...v));
}

const OUTCOME_INDEX = { home: 0, draw: 1, away: 2 } as const;

/** Las tarjetas de una lista de partidos: primero los que faltan por jugar y,
 * si también hay jugados, debajo con su rótulo («Por jugar» / «Ya jugados»).
 * `level`: el nivel de esos rótulos (2 sin otro título encima, 3 bajo el de una liga). */
export function MatchGroups({
  matches,
  probsById,
  positions,
  level = 2,
}: {
  matches: Match[];
  probsById: Map<number, ResultProbabilities>;
  positions?: Map<number, number>;
  level?: 2 | 3;
}) {
  const { t } = useTranslation();
  const upcoming = matches.filter((m) => m.status !== "historical");
  const played = matches.filter((m) => m.status === "historical");
  const cards = (list: Match[]) => (
    <div className="pa">
      {list.map((m) => (
        <MatchCard key={m.id} match={m} probs={probsById.get(m.id)} positions={positions} />
      ))}
    </div>
  );
  if (upcoming.length === 0 || played.length === 0) return cards(matches);
  const Heading = level === 2 ? "h2" : "h3";
  const head = (title: string, count: number) => (
    <div className="pa-g">
      <Heading className="cond">{title}</Heading>
      <span className="f-note">{t("matches:groups.count", { count })}</span>
    </div>
  );
  return (
    <>
      {head(t("matches:groups.upcoming"), upcoming.length)}
      {cards(upcoming)}
      {head(t("matches:groups.played"), played.length)}
      {cards(played)}
    </>
  );
}

/** Leyenda del 1X2 de las tarjetas: local, empate, visitante y si el favorito se cumplió. */
export function ProbLegend() {
  const { t } = useTranslation();
  return (
    <span className="pt-leg">
      {(["home", "draw", "away"] as const).map((k, i) => (
        <span key={k}>
          <span className={`sw ${["sl", "sd", "sv"][i]}`} />
          {t(`matches:browser.legend.${k}`)}
        </span>
      ))}
      <span>
        <span className="mk ok" />
        {t("matches:browser.legend.hit")}
      </span>
      <span>
        <span className="mk ko" />
        {t("matches:browser.legend.miss")}
      </span>
    </span>
  );
}

/** Fila bajo la barra fija: la leyenda a la izquierda y lo jugado de la jornada a la derecha. */
export function MetaRow({ children }: { children: ReactNode }) {
  return <div className="rc-meta">{children}</div>;
}

/** Barra fija de Partidos: la jornada y el día (o solo el día). */
export function MatchesBar({ children }: { children: ReactNode }) {
  return <div className="pbar">{children}</div>;
}

/** Pie de la lista: de dónde salen los porcentajes y dónde se explica. */
export function ModelNote() {
  const { t } = useTranslation();
  return (
    <p className="pm-note">
      {t("matches:browser.modelNote")} <Link to={`${ROUTES.glossary}#basico`}>{t("matches:browser.howCalc")}</Link>
    </p>
  );
}

/** Cuánto acertó el 1X2 del modelo en la temporada (el resultado que veía más
 * probable), con enlace a Aciertos con esa liga y temporada. Sin datos, nada. */
function SeasonRate({ league, season }: { league: League; season: string }) {
  const { t } = useTranslation();
  const slice = useApi(() => getHitRateSlice(league.code, season).catch(() => null), [league.code, season]);
  const model = slice.data?.models.result_1x2;
  const total = model?.available ? model.total : undefined;
  if (!total || total.rate === null || total.n === 0) return null;
  return (
    <>
      <span>·</span>
      <Link className="pg-acc num" to={withQuery(ROUTES.hitRate, { [QUERY.league]: leagueParam({ code: league.code }), [QUERY.season]: season })}>
        {t("matches:browser.seasonRate", { pct: withPercent(formatFixed(total.rate * 100, 1)) })}
      </Link>
    </>
  );
}

/** Partidos de una liga por jornada (frontend/DESIGN.md §5): barra fija con
 * la jornada (flechas, botón con todas las jornadas y «Volver a la jornada»)
 * y el día (`dayBar`); debajo, la leyenda del 1X2 y lo jugado (un cuadrito por
 * partido, verde/rojo si el favorito del modelo se cumplió, y el acierto de la
 * temporada); las tarjetas, primero las que faltan por jugar, y el pie del
 * modelo. Con `single` (la única liga de la página) van la leyenda, el acierto
 * y el pie; si no, lo jugado va a la derecha de la barra. Se abre en la próxima
 * jornada con partidos pendientes. */
export function MatchdayBrowser({
  league,
  calendar,
  level = 2,
  dayBar,
  single = false,
}: {
  league: League;
  calendar: CalendarState;
  level?: 2 | 3;
  dayBar?: ReactNode;
  single?: boolean;
}) {
  const { t } = useTranslation();
  const [matchday, setMatchday] = useState<number | undefined>(undefined);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const info = calendar.data;
  // La jornada de partida: la próxima con partidos pendientes (la actual si no queda ninguna).
  const home = useMemo(() => (info ? nextPendingMatchday(info) : null), [info]);
  const selected = matchday ?? home ?? undefined;
  const index = info?.matchdays.findIndex((m) => m.matchday === selected) ?? -1;
  const current = index >= 0 ? info?.matchdays[index] : undefined;
  const last = (info?.matchdays.length ?? 0) - 1;

  const matches = useApi(
    () =>
      info?.season && selected !== undefined
        ? getMatches({ league_id: league.id, season: info.season, matchday: selected, limit: 50 })
        : Promise.resolve([] as Match[]),
    [league.id, info?.season, selected],
  );

  const ordered = useMemo(() => [...(matches.data ?? [])].sort((a, b) => a.date.localeCompare(b.date)), [matches.data]);
  const { probsById, positions } = useCardData(league, info?.season, ordered);

  // Un cuadrito por partido: verde/rojo si el favorito se cumplió o no; tinta si
  // se jugó sin porcentajes; vacío si aún no se ha jugado.
  const squares = ordered.map((m) => {
    if (m.status !== "historical" || m.home_goals === null || m.away_goals === null) return "";
    const fav = favouriteOf(probsById.get(m.id));
    if (fav < 0) return "p";
    return OUTCOME_INDEX[outcomeOf(m.home_goals, m.away_goals)] === fav ? "h" : "m";
  });
  const decided = squares.filter((s) => s === "h" || s === "m").length;
  const hits = squares.filter((s) => s === "h").length;
  const anyProbs = ordered.some((m) => favouriteOf(probsById.get(m.id)) >= 0);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const go = (n: number | undefined) => {
    setMatchday(n);
    setMenu(false);
  };
  const label = (n: number) => formatMatchday(n, league.code) ?? String(n);
  // «Volver a la jornada 13» (o a la ronda de la Champions).
  const backLabel = (n: number) =>
    label(n) === t("common:matchday", { n }) ? t("matches:browser.theMatchday", { n }) : label(n);

  const progress = current && (
    <span className="pg">
      <span className="prog" aria-hidden="true">
        {squares.map((cls, i) => (
          <span key={i} className={cls || undefined} />
        ))}
      </span>
      <b className="num">{t("matches:browser.played", { played: current.played, total: current.total })}</b>
      {decided > 0 && (
        <>
          <span>·</span>
          <span className="num">{t("matches:browser.favourite", { hits, count: decided })}</span>
        </>
      )}
      {single && info?.season && <SeasonRate league={league} season={info.season} />}
    </span>
  );
  const hasBar = Boolean(info && info.matchdays.length > 0 && current);

  return (
    <>
      {calendar.error && <ErrorView message={t("common:error.api", { error: calendar.error })} />}
      {(hasBar || dayBar) && (
        <MatchesBar>
          {info && current && (
          <div ref={menuRef} style={{ position: "relative", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 12px" }}>
            <div role="group" aria-label={t("matches:browser.matchday")} style={{ display: "inline-flex", alignItems: "stretch", border: "1px solid var(--line)", borderRadius: 4 }}>
              <button
                className={index > 0 ? "stp" : "stp dis"}
                type="button"
                aria-label={t("matches:browser.previous")}
                disabled={index <= 0}
                onClick={() => go(info.matchdays[index - 1]?.matchday)}
              >
                <Arrow back />
              </button>
              <button className="jbtn" type="button" style={{ minWidth: 268 }} aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
                <span className="cond num" style={{ fontSize: 26, lineHeight: 1 }}>
                  {label(current.matchday)}
                </span>
                <span style={{ fontSize: 14, fontWeight: 600, color: "var(--muted)" }}>{formatDateRange(current.start, current.end)}</span>
                <Chev open={menu} />
              </button>
              <button
                className={index < last ? "stp" : "stp dis"}
                type="button"
                aria-label={t("matches:browser.next")}
                disabled={index < 0 || index >= last}
                onClick={() => go(info.matchdays[index + 1]?.matchday)}
              >
                <Arrow />
              </button>
            </div>
            {home !== null && selected !== home && (
              <button className="ghost" type="button" onClick={() => go(home)} style={{ minHeight: 40 }}>
                {t("matches:browser.backTo", { label: backLabel(home) })}
              </button>
            )}
            {menu && (
              <div className="kmenu" role="dialog" aria-label={t("matches:browser.choose")} style={{ minWidth: 0, padding: 14 }}>
                <p style={{ paddingBottom: 10, fontSize: 13, fontWeight: 700, color: "var(--muted)" }}>
                  {t("matches:browser.menuHead", { season: info.season ? formatSeason(info.season) : "", count: info.matchdays.length })}
                </p>
                <div className="jgrid">
                  {info.matchdays.map((m) => {
                    const state = m.total && m.played === m.total ? " done" : m.played > 0 ? " part" : " pend";
                    const cellLabel = t("matches:browser.cellLabel", {
                      label: label(m.matchday),
                      range: formatDateRange(m.start, m.end),
                      played: m.played,
                      total: m.total,
                    });
                    return (
                      <button
                        key={m.matchday}
                        className={`jc${state}${m.matchday === selected ? " on" : ""}${m.matchday === home ? " cur" : ""}`}
                        type="button"
                        aria-current={m.matchday === selected}
                        aria-label={cellLabel}
                        title={cellLabel}
                        onClick={() => go(m.matchday)}
                        style={{ "--w": (m.total ? m.played / m.total : 0).toFixed(2) } as CSSProperties}
                      >
                        {m.matchday}
                      </button>
                    );
                  })}
                </div>
                <p style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", paddingTop: 12, fontSize: 12, color: "var(--muted)" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span aria-hidden="true" style={{ width: 16, height: 3, borderRadius: 2, background: "var(--ink)" }} />
                    {t("matches:browser.menuPlayed")}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--hit)" }} />
                    {t("matches:browser.menuCurrent")}
                  </span>
                </p>
              </div>
            )}
          </div>
          )}
          {dayBar}
          {!single && progress}
        </MatchesBar>
      )}
      {single && (progress || anyProbs) && (
        <MetaRow>
          {anyProbs && <ProbLegend />}
          {progress}
        </MetaRow>
      )}
      {info?.estimated && (
        <p className="f-note" style={{ marginTop: 10 }}>
          {t("matches:browser.estimated")}
        </p>
      )}

      {(calendar.loading || matches.loading) && <LoadingView label={t("common:loading.matches")} />}
      {matches.error && <ErrorView message={t("common:error.api", { error: matches.error })} />}
      {!calendar.loading && !matches.loading && !matches.error && info && ordered.length === 0 && (
        <EmptyView message={t("matches:browser.empty")} />
      )}
      {!matches.loading && ordered.length > 0 && <MatchGroups matches={ordered} probsById={probsById} positions={positions} level={level} />}
      {single && anyProbs && <ModelNote />}
    </>
  );
}

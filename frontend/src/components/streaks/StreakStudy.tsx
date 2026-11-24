import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { League } from "../../api/types";
import { currentLocale } from "../../i18n";
import { formatLocaleNumber, formatSeason, withPercent } from "../../lib/format";
import { leagueName } from "../../lib/leagues";
import {
  ALL_CATEGORIES,
  BOOTSTRAP_SAMPLES,
  LENGTH_BUCKETS,
  MIN_CELL_EVENTS,
  MIN_LENGTH,
  MIN_OWN_SAMPLE,
  categoryLabel,
  isClear,
  type StudyCell,
  type StudyRow,
  type StudyTeam,
} from "../../lib/streaks";
import { matchesSearch } from "../../lib/teamSearch";
import { type LeagueStreaks, loadLeague, pct, useStudy } from "../../lib/streakStudy";
import { useApi } from "../../lib/useApi";
import { Crest } from "../s4f/Crest";
import { EmptyView, ErrorView, LoadingView } from "../StatusView";
import "../../styles/s4f-rachas.css";

/* El estudio de «¿Se prolongan las rachas?»: los datos de cada liga, el cálculo
 * por trozos y sus vistas (resumen y por equipo). Lo usan Rachas (cabecera y
 * Jornadas jugadas) y Aciertos (sección 07). */

/** Por debajo de estas rachas, un equipo tiene pocos datos. */
const LOW_TEAM_EVENTS = 20;

/** Buscador de equipo o árbitro (solo equipo en la tabla de equipos). */
export function StreakSearch({ value, onChange, teamsOnly = false }: { value: string; onChange: (v: string) => void; teamsOnly?: boolean }) {
  const { t } = useTranslation();
  return (
    <input
      type="search"
      className="srch"
      aria-label={teamsOnly ? t("streaks:search.teamLabel") : t("streaks:search.label")}
      placeholder={teamsOnly ? t("streaks:search.teamPlaceholder") : t("streaks:search.placeholder")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** ¿Se prolongan? Por mercado, frente a la liga y frente al propio equipo, y
 * por longitud frente a la liga. */
export function StudySummary({ rows, data }: { rows: StudyRow[]; data: LeagueStreaks[] }) {
  const { t } = useTranslation();
  const seasons = [...new Set(data.flatMap((d) => d.seasons))].sort().map(formatSeason).join(t("common:listAnd"));
  const leagues = data.map((d) => leagueName(d.league.code)).join(", ");

  const cells = rows.flatMap((r) => LENGTH_BUCKETS.map((b) => r.cells[b]).filter((c): c is StudyCell => c !== null));
  const above = cells.filter((c) => isClear(c) && c.diff > 0).length;
  const below = cells.filter((c) => isClear(c) && c.diff < 0).length;
  const rowClass = (row: StudyRow) => (row.category === ALL_CATEGORIES ? "st-r tot" : "st-r");

  return (
    <section className="vsec" style={{ marginTop: 30 }}>
      <div className="vsec-h">
        <h3 className="cond">{t("streaks:study.title")}</h3>
        <span className="f-note">{t("streaks:study.sub", { min: MIN_LENGTH })}</span>
      </div>
      <p className="f-note" style={{ marginTop: 12, maxWidth: 960 }}>
        {t("streaks:study.method", { seasons, leagues, min: MIN_LENGTH, samples: BOOTSTRAP_SAMPLES, minEvents: MIN_CELL_EVENTS })}{" "}
        {t("streaks:study.ownNote", { min: MIN_OWN_SAMPLE })}
      </p>
      {rows.length === 0 ? (
        <EmptyView message={t("streaks:study.empty")} />
      ) : (
        <>
          <p className="lead2" style={{ fontWeight: 600 }}>
            {above === 0 && below === 0
              ? t("streaks:study.verdictNone")
              : below
                ? t("streaks:study.verdictAboveBelow", { above, cells: cells.length, below })
                : t("streaks:study.verdictAbove", { above, cells: cells.length })}
          </p>
          <h4 className="cond" style={{ marginTop: 26, fontSize: 26 }}>
            {t("streaks:study.byMarket")}
          </h4>
          <div className="stt" role="table" aria-label={t("streaks:study.byMarket")} style={{ "--nc": 2 } as CSSProperties}>
            <div className="st-r st-h" role="row">
              <span role="columnheader">{t("streaks:study.market")}</span>
              <span role="columnheader">{t("streaks:study.vsLeague")}</span>
              <span role="columnheader">{t("streaks:study.vsOwn")}</span>
            </div>
            {rows.map((row) => (
              <div key={row.category} className={rowClass(row)} role="row">
                <span role="rowheader">{categoryLabel(row.category)}</span>
                <StudyCellView cell={row.league} />
                <StudyCellView cell={row.own} />
              </div>
            ))}
          </div>
          <h4 className="cond" style={{ marginTop: 34, fontSize: 26 }}>
            {t("streaks:study.byLength")}
          </h4>
          <div className="stt" role="table" aria-label={t("streaks:study.byLength")} style={{ "--nc": 3 } as CSSProperties}>
            <div className="st-r st-h" role="row">
              <span role="columnheader">{t("streaks:study.market")}</span>
              {LENGTH_BUCKETS.map((b) => (
                <span key={b} role="columnheader">
                  {t("streaks:study.bucket", { n: b })}
                </span>
              ))}
            </div>
            {rows.map((row) => (
              <div key={row.category} className={rowClass(row)} role="row">
                <span role="rowheader">{categoryLabel(row.category)}</span>
                {LENGTH_BUCKETS.map((b) => (
                  <StudyCellView key={b} cell={row.cells[b]} />
                ))}
              </div>
            ))}
          </div>
          <p className="rf-leg">
            <i />
            {t("streaks:study.legend")}
          </p>
        </>
      )}
    </section>
  );
}

type TeamSort = "team" | "events" | "rate" | "own";

/** Por equipo: cuántas de sus rachas siguieron, frente a lo habitual en la
 * liga y en el propio equipo. En orden alfabético; equipo, rachas, siguieron
 * y lo habitual del equipo ordenan (otra vez, al revés). */
export function TeamsView({ teams, query, onQuery }: { teams: StudyTeam[]; query: string; onQuery: (v: string) => void }) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<{ key: TeamSort; desc: boolean }>({ key: "team", desc: false });
  const byName = (a: StudyTeam, b: StudyTeam) => a.team.localeCompare(b.team, currentLocale());
  const value = (r: StudyTeam) => (sort.key === "events" ? r.events : sort.key === "rate" ? r.rate : (r.own ?? -1));
  const rows = teams
    .filter((r) => matchesSearch(r.team, query))
    .sort((a, b) => {
      const c = sort.key === "team" ? byName(a, b) : value(a) - value(b) || byName(a, b);
      return sort.desc ? -c : c;
    });
  // Lo numérico, de mayor a menor al pulsarlo por primera vez.
  const sortBy = (key: TeamSort) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "team" }));
  const header = (key: TeamSort, label: string) => (
    <span role="columnheader" aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button type="button" className={sort.key === key ? "ts on" : "ts"} aria-pressed={sort.key === key} onClick={() => sortBy(key)}>
        {label}
        {sort.key === key && (sort.desc ? " ▼" : " ▲")}
      </button>
    </span>
  );
  if (teams.length === 0) return <EmptyView message={t("streaks:teams.empty")} />;
  return (
    <>
      <p className="f-note" style={{ marginTop: 26, maxWidth: 900 }}>
        {t("streaks:teams.note", { n: LOW_TEAM_EVENTS })}
      </p>
      <div className="ctl" style={{ marginTop: 18 }}>
        <StreakSearch value={query} onChange={onQuery} teamsOnly />
        <span className="f-note">{t("streaks:teams.count", { count: rows.length })}</span>
      </div>
      {rows.length === 0 ? (
        <p className="pm-empty" style={{ marginTop: 18 }}>
          {t("streaks:search.emptyTeams", { query: query.trim() })}
        </p>
      ) : (
        <>
          <div className="bk" role="table" aria-label={t("streaks:teams.caption")}>
            <div className="tt-r bk-h" role="row">
              {header("team", t("streaks:teams.column.team"))}
              {header("events", t("streaks:teams.column.events"))}
              {header("rate", t("streaks:teams.column.rate"))}
              <span role="columnheader">{t("streaks:teams.column.league")}</span>
              {header("own", t("streaks:teams.column.own"))}
            </div>
            {rows.map((r) => (
              <div key={r.teamId} className={r.events < LOW_TEAM_EVENTS ? "tt-r small" : "tt-r"} role="row">
                <span className="bk-l" role="rowheader">
                  <Crest team={r.team} league={r.league} size={24} />
                  <span className="f-ell">{r.team}</span>
                </span>
                <span className="num" role="cell">
                  {formatLocaleNumber(r.events)}
                  {r.events < LOW_TEAM_EVENTS && <span className="f-note"> · {t("streaks:teams.lowSample")}</span>}
                </span>
                <span className="tt-rate" role="cell">
                  <span className="mbar g" aria-hidden="true">
                    <span style={{ width: `${r.rate * 100}%` }} />
                    <i style={{ left: `${r.expected * 100}%` }} />
                  </span>
                  <span className="num">
                    <b>{pct(r.rate)}</b>{" "}
                    <span className="f-note">
                      ({r.hits}/{r.events})
                    </span>
                  </span>
                </span>
                <span className="num" role="cell">
                  {pct(r.expected)}
                </span>
                <span className="num" role="cell">
                  {r.own === null ? "—" : pct(r.own)}
                </span>
              </div>
            ))}
          </div>
          <p className="rf-leg">
            <i />
            {t("streaks:teams.legend", { n: LOW_TEAM_EVENTS })}
          </p>
        </>
      )}
    </>
  );
}

const pp = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}`;

/** Una casilla del estudio: cuántas siguieron frente a lo habitual, con su
 * barra, y la diferencia con su intervalo (en gris si no es clara). */
function StudyCellView({ cell }: { cell: StudyCell | null }) {
  const { t } = useTranslation();
  if (!cell) {
    return (
      <span className="stc" role="cell">
        <span className="f-note" style={{ textAlign: "left" }}>
          —
        </span>
      </span>
    );
  }
  const clear = isClear(cell);
  const diff = { diff: pp(cell.diff), low: pp(cell.low), high: pp(cell.high) };
  return (
    <span className="stc" role="cell">
      <b>{pct(cell.rate)}</b>
      <span>
        {t("streaks:study.versus", { expected: pct(cell.expected) })} · {t("streaks:page.count", { count: cell.events })}
      </span>
      <span className="mbar g" aria-hidden="true">
        <span style={{ width: `${cell.rate * 100}%` }} />
        <i style={{ left: `${cell.expected * 100}%` }} />
      </span>
      <span className={clear ? "dd" : "dd unc"}>{t(clear ? "streaks:study.diff" : "streaks:study.diffUnclear", diff)}</span>
    </span>
  );
}

/** Avisa cuando el elemento queda a menos de una pantalla: el estudio es pesado
 * y en Aciertos solo se calcula si se llega a su sección. */
function useNear(ref: RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, near]);
  return near;
}

/** Aciertos, 07 Rachas: con las ligas elegidas (las dos últimas temporadas),
 * cuántas rachas siguieron frente a lo habitual y por equipo. */
export function StreakStudySection({ leagues }: { leagues: League[] | null }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const near = useNear(ref);
  const [query, setQuery] = useState("");
  const ids = leagues?.map((l) => l.id).join() ?? "";
  const { data, error } = useApi(() => (near && leagues ? Promise.all(leagues.map(loadLeague)) : Promise.resolve(null)), [near, ids]);
  const study = useStudy(data ?? [], data !== null);
  return (
    <div ref={ref}>
      {error ? (
        <ErrorView message={t("common:error.api", { error })} />
      ) : !data || !study.result ? (
        <LoadingView label={t("streaks:study.loading", { pct: withPercent(String(Math.round(study.progress * 100))) })} />
      ) : (
        <>
          <StudySummary rows={study.result.rows} data={data} />
          <h3 className="cond ac-h3">{t("hitrate:sections.streaks.teams")}</h3>
          <TeamsView teams={study.result.teams} query={query} onQuery={setQuery} />
        </>
      )}
    </div>
  );
}

import { useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getLeagues, getRecommendationHistory, getRecommendations } from "../api/client";
import type {
  League,
  Recommendation,
  RecommendationHistoryItem,
} from "../api/types";
import { HitRateLink } from "../components/HitRateLink";
import { LeagueSwitch } from "../components/LeagueSwitch";
import { PageHero } from "../components/PageHero";
import { DayFilter, FilterBar, ListRow } from "../components/s4f/Filters";
import { LeagueHead } from "../components/s4f/LeagueHead";
import { MatchdayNav, type MatchdayItem } from "../components/s4f/MatchdayNav";
import { Corner } from "../components/s4f/Corner";
import { Crest } from "../components/s4f/Crest";
import { EmptyView, ErrorView, LoadingView } from "../components/StatusView";
import {
  formatCardTime,
  formatDateRange,
  formatMatchDate,
  formatMatchday,
  formatPercent,
  joinParts,
  marketLabel,
  parseApiDate,
  selectionLabel,
  withPercent,
} from "../lib/format";
import { leagueName, onlyValidated, orderLeagues, useSelectedLeagueCode } from "../lib/leagues";
import { matchPath } from "../lib/routes";
import { sampleLabel, sampleTier } from "../lib/sampleLevel";
import { dayKey, upcomingDays } from "../lib/streaks";
import { pts } from "../lib/highProbability";
import { useApi } from "../lib/useApi";
import "../styles/s4f-alta.css";
import { TeamLabel } from "../components/s4f/TeamLabel";

/** La próxima jornada en el selector (las jugadas van por "temporada|jornada"). */
const NEXT = "next";

/** El día de una selección («2026-10-27»), como el de la barra. */
const dayOfRec = (iso: string) => dayKey(parseApiDate(iso));

const R = "recommendations:";

/** Nivel del medidor de muestra (como la fuerza de los picks): pequeña, moderada o amplia. */
const SAMPLE_METER = { low: "baja", moderate: "media", wide: "alta" } as const;

/** Temporada de un partido ("25/26"): la que empieza en julio. */
function seasonOf(iso: string): string {
  const d = parseApiDate(iso);
  const start = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
  return `${String(start).slice(2)}/${String(start + 1).slice(2)}`;
}

/** El escudo del equipo que nombra la selección ("Marca Deportivo", "Empate o Mallorca"), si nombra a uno. */
function selectionTeam(label: string, home: string, away: string): string | null {
  return label.includes(home) ? home : label.includes(away) ? away : null;
}

/** Alta probabilidad (frontend/DESIGN.md §5): como mucho una selección por
 * partido. Sin pestañas: se recorren las jornadas como en Partidos (la próxima,
 * con sus selecciones por día, y las jugadas); con todas las ligas, un bloque
 * por liga, porque cada una va por su jornada. El resumen y la tabla por
 * equipo están en Aciertos (06 y 01). */
export function RecommendationsPage() {
  const { t } = useTranslation();
  const [rule, setRule] = useState(false);
  const [selectedCode, setLeagueCode] = useSelectedLeagueCode();
  const { data: allLeagues } = useApi(() => getLeagues(), []);
  const { leagues, code: leagueCode, pending } = onlyValidated(allLeagues, selectedCode, "high_probability");
  const shown = leagues ? (leagueCode === null ? orderLeagues(leagues) : leagues.filter((l) => l.code === leagueCode)) : null;

  return (
    <div>
      <PageHero title={t("nav:highProbability")} bare />

      <LeagueSwitch leagues={leagues} value={leagueCode} onChange={setLeagueCode} allowAll />

      {shown &&
        (leagueCode !== null
          ? shown.map((l) => <LeagueHighProbability key={l.id} league={l} compact={false} />)
          : shown.map((l) => (
              <section key={l.id} style={{ marginTop: 40 }} aria-label={leagueName(l.code)}>
                <LeagueHead code={l.code} />
                <LeagueHighProbability league={l} compact />
              </section>
            )))}

      <div className="page-foot">
        <button className="fx" type="button" aria-expanded={rule} onClick={() => setRule((v) => !v)}>
          {t(`${R}rule.more`)}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {rule && (
          <p className="fx-p">
            <Trans i18nKey={`${R}intro.highProbability`} components={{ bold: <b /> }} />
          </p>
        )}
        {pending && <p className="f-note">{pending}</p>}
        {leagueCode === null && <HitRateLink section="highProbability" league={null} />}
      </div>
    </div>
  );
}

/** Barra del rediseño: relleno hasta `value` (0-100) y una raya en lo que
 * esperaba el mercado (`mark`). `tone`: verde si lo supera; rojo si no. */
function MarketBar({ value, mark, tone = false }: { value: number; mark: number | null; tone?: boolean }) {
  const cls = !tone || mark === null || value >= mark ? "mbar g" : "mbar r";
  return (
    <span className={cls} aria-hidden="true">
      <span style={{ width: `${value}%` }} />
      {mark !== null && <i style={{ left: `${mark}%` }} />}
    </span>
  );
}

/** Próximos partidos: sin selecciones, el aviso lleva a la última jornada jugada. */
function UpcomingHighProbability({
  state,
  compact,
  day,
  onShowHistory,
}: {
  state: { data: Recommendation[] | null; loading: boolean; error: string | null };
  /** Con todas las ligas: sin selecciones, una línea corta. */
  compact: boolean;
  /** El día elegido en la barra (clave «2026-10-27») o null: todos. */
  day: string | null;
  onShowHistory: (() => void) | null;
}) {
  const { t } = useTranslation();
  const { data: recommendations, loading, error } = state;

  if (loading) return <LoadingView label={t(`${R}loading`)} />;
  if (error) return <ErrorView message={t("common:error.api", { error })} />;
  if (!recommendations || recommendations.length === 0) {
    return (
      <>
        <p className={compact ? "f-note" : "lead2"} style={{ marginTop: compact ? 16 : 24 }}>
          {t(compact ? `${R}noneYet` : `${R}emptyHighProbability`)}
        </p>
        {onShowHistory && (
          <button className="fx" type="button" onClick={onShowHistory}>
            {t(`${R}seeHistory`)}
          </button>
        )}
      </>
    );
  }

  const sorted = [...recommendations].sort((a, b) => a.date.localeCompare(b.date));
  const shown = day === null ? sorted : sorted.filter((rec) => dayOfRec(rec.date) === day);
  return (
    <>
      {shown.length === 0 ? (
        <EmptyView message={t("common:dayTabs.noMatches")} />
      ) : (
        <div className="hpg">
          {shown.map((rec, i) => (
            <UpcomingCard key={`${rec.match_id}-${rec.market}-${rec.selection}`} rec={rec} index={i} />
          ))}
        </div>
      )}
      <p className="rf-leg">
        <i />
        {t(`${R}next.legend`)}
      </p>
    </>
  );
}

/** Una selección de un partido por jugar: el partido, la selección en grande
 * con su córner, la barra modelo frente a mercado y la ventaja en puntos. */
function UpcomingCard({ rec, index }: { rec: Recommendation; index: number }) {
  const { t } = useTranslation();
  const label = selectionLabel(rec.market, rec.selection, rec.home_team, rec.away_team);
  const team = selectionTeam(label, rec.home_team, rec.away_team);
  const tier = sampleTier(rec.matches_used);
  return (
    <article className="hpc" style={{ animationDelay: `${Math.min(index, 8) * 0.05}s` }}>
      <Link className="hpc-h" to={matchPath(rec.match_id)} aria-label={t(`${R}next.aria`, { home: rec.home_team, away: rec.away_team })}>
        <span className="hpc-w">
          <span className="num">{[formatMatchDate(rec.date), formatCardTime(rec.date)].filter(Boolean).join(", ")}</span>
          <span>{joinParts(leagueName(rec.league_code), formatMatchday(rec.matchday, rec.league_code))}</span>
        </span>
        <span className="hpc-t">
          <span>
            <span className="f-ell"><TeamLabel name={rec.home_team} /></span>
            <Crest team={rec.home_team} league={rec.league_code} size={26} />
          </span>
          <i>vs</i>
          <span>
            <Crest team={rec.away_team} league={rec.league_code} size={26} />
            <span className="f-ell"><TeamLabel name={rec.away_team} /></span>
          </span>
        </span>
      </Link>
      <div className="hpc-p">
        <Corner pct={rec.prob_model * 100} size={46} />
        <span style={{ minWidth: 0 }}>
          <span className="hpc-k">{marketLabel(rec.market)}</span>
          <span className="hpc-sel">
            {team && <Crest team={team} league={rec.league_code} size={26} />}
            {label}
          </span>
        </span>
      </div>
      <MarketBar value={rec.prob_model * 100} mark={rec.prob_market_implied * 100} />
      <div className="hpc-f">
        <span>
          {t(`${R}column.modelProb`)}
          <b>{formatPercent(rec.prob_model)}</b>
        </span>
        <span>
          {t(`${R}column.marketProb`)}
          <b style={{ fontWeight: 600, color: "var(--ink2)" }}>{formatPercent(rec.prob_market_implied)}</b>
        </span>
        <span>
          {t(`${R}column.edge`)}
          <b>{pts((rec.prob_model - rec.prob_market_implied) * 100)}</b>
        </span>
      </div>
      <div className="hpc-s">
        <span className={`str-m ${SAMPLE_METER[tier]}`}>
          <span className="str-bars" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {sampleLabel(rec.matches_used)}
        </span>
        <span className="num">n={rec.matches_used}</span>
      </div>
    </article>
  );
}

interface PlayedGroup {
  key: string;
  season: string;
  matchday: number;
  rows: RecommendationHistoryItem[];
  won: number;
  total: number;
}

/** Las selecciones jugadas por temporada y jornada, de la más antigua a la última. */
function groupPlayed(items: RecommendationHistoryItem[]): PlayedGroup[] {
  const byKey = new Map<string, PlayedGroup>();
  for (const rec of items) {
    const season = seasonOf(rec.date);
    const key = `${season}|${rec.matchday ?? 0}`;
    const g = byKey.get(key) ?? { key, season, matchday: rec.matchday ?? 0, rows: [], won: 0, total: 0 };
    g.rows.push(rec);
    if (rec.outcome === "won") g.won += 1;
    if (rec.outcome !== "pending") g.total += 1;
    byKey.set(key, g);
  }
  return [...byKey.values()].sort((a, b) => a.season.localeCompare(b.season) || a.matchday - b.matchday);
}

/** Una liga: la barra fija con la jornada (las jugadas con selecciones y, al
 * final, la próxima) y, debajo, sus selecciones por jugar o las ya jugadas. */
function LeagueHighProbability({ league, compact }: { league: League; compact: boolean }) {
  const { t } = useTranslation();
  const upcoming = useApi(() => getRecommendations({ league_id: league.id, limit: 100 }), [league.id]);
  const history = useApi(() => getRecommendationHistory({ league_id: league.id, limit: 100 }), [league.id]);
  const [chosen, setChosen] = useState(NEXT);
  const anchor = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => groupPlayed(history.data?.items ?? []), [history.data]);

  const recs = upcoming.data ?? [];
  const dates = recs.map((r) => r.date).sort();
  const nextMd = Math.min(...recs.map((r) => r.matchday ?? Infinity));
  const nextLabel = t("picks:probablePage.view.next.label");
  const lastSeason = groups.length ? groups[groups.length - 1].season : undefined;
  const items: MatchdayItem[] = [
    ...groups.map((g) => {
      const label = formatMatchday(g.matchday, league.code) ?? t(`${R}played.noMatchday`);
      return {
        key: g.key,
        label,
        sub: g.season,
        cell: String(g.matchday),
        rate: g.total ? g.won / g.total : null,
        title: `${label} · ${g.season} · ${g.won}/${g.total}`,
        group: g.season,
      };
    }),
    {
      key: NEXT,
      label: nextLabel,
      sub: dates.length ? formatDateRange(dates[0], dates[dates.length - 1]) : undefined,
      cell: Number.isFinite(nextMd) ? String(nextMd) : "›",
      next: true,
      title: nextLabel,
      group: dates.length ? seasonOf(dates[0]) : lastSeason,
    },
  ];
  const picked = items.some((i) => i.key === chosen) ? chosen : NEXT;
  const group = groups.find((g) => g.key === picked);
  const last = groups[groups.length - 1];
  const change = (key: string) => {
    setChosen(key);
    if (!anchor.current) return;
    const top = anchor.current.getBoundingClientRect().top + window.scrollY - 70;
    if (window.scrollY > top) window.scrollTo({ top });
  };
  // Día (solo la próxima, con selecciones): un día concreto («2026-10-27») o null, todos.
  const [day, setDay] = useState<string | null>(null);
  const days = useMemo(() => upcomingDays(), []);
  const dayCounts: Record<string, number> = {};
  for (const rec of recs) dayCounts[dayOfRec(rec.date)] = (dayCounts[dayOfRec(rec.date)] ?? 0) + 1;
  const count = (n: number) => t(`${R}dayCount`, { count: n });
  const inDay = day === null ? recs.length : (dayCounts[day] ?? 0);

  return (
    <>
      <div ref={anchor} aria-hidden="true" style={{ height: compact ? 0 : 20 }} />
      {/* Barra común: la jornada y, en la próxima con selecciones, el día. */}
      <FilterBar>
        <MatchdayNav items={items} value={picked} onChange={change} legend={{ done: t(`${R}played.legendDone`), next: nextLabel }} />
        {!group && recs.length > 0 && <DayFilter days={days} value={day} onChange={setDay} counts={dayCounts} countLabel={count} allTitle={count(recs.length)} />}
      </FilterBar>
      {/* Fila de la lista: lo acertado de la jornada o cuántas hay por jugar, y el enlace a Aciertos (con todas las
          ligas, una sola vez al pie). */}
      <ListRow end={compact ? undefined : <HitRateLink section="highProbability" league={league.code} />}>
        {group ? (
          <span>
            <Trans
              i18nKey={`${R}listPlayed`}
              values={{ hits: group.won, total: group.total, pct: withPercent(String(group.total ? Math.round((group.won / group.total) * 100) : 0)) }}
              components={{ bold: <b className="num" /> }}
            />
          </span>
        ) : (
          recs.length > 0 && (
            <span>
              <Trans i18nKey={`${R}listNext`} values={{ selections: count(inDay) }} components={{ bold: <b /> }} />
            </span>
          )
        )}
      </ListRow>
      {group ? (
        <section className="grp" style={{ marginTop: 18 }}>
          {history.error && <ErrorView message={t("common:error.api", { error: history.error })} />}
          {group.rows.map((rec, i) => (
            <ResultRow key={`${rec.match_id}-${rec.market}-${rec.selection}-${i}`} rec={rec} allLeagues={false} />
          ))}
        </section>
      ) : (
        <UpcomingHighProbability state={upcoming} compact={compact} day={day} onShowHistory={last ? () => change(last.key) : null} />
      )}
    </>
  );
}

/** Una selección ya jugada: ✓/✗, el partido con su marcador (enlace a la
 * ficha) y la fecha, la selección con su mercado y lo que le daban el modelo
 * y el mercado. */
function ResultRow({ rec, allLeagues }: { rec: RecommendationHistoryItem; allLeagues: boolean }) {
  const { t } = useTranslation();
  const out = t(`common:outcome.${rec.outcome}`);
  return (
    <div className={`hr${rec.outcome === "won" ? " is-y" : rec.outcome === "lost" ? " is-n" : ""}`}>
      <span className="pr-mk">
        {rec.outcome === "pending" ? (
          <span className="f-note" role="img" aria-label={out} title={out}>
            •
          </span>
        ) : (
          <span className={rec.outcome === "won" ? "mk ok" : "mk ko"} role="img" aria-label={out} title={out} />
        )}
      </span>
      <span>
        <Link className="hr-m" to={matchPath(rec.match_id)}>
          <span>
            <span className="f-ell"><TeamLabel name={rec.home_team} /></span>
            <Crest team={rec.home_team} league={rec.league_code} size={22} />
          </span>
          <span className="score cond num">
            {rec.home_goals}
            <i>–</i>
            {rec.away_goals}
          </span>
          <span>
            <Crest team={rec.away_team} league={rec.league_code} size={22} />
            <span className="f-ell"><TeamLabel name={rec.away_team} /></span>
          </span>
        </Link>
        <span className="hr-d">{joinParts(allLeagues ? leagueName(rec.league_code) : null, formatMatchDate(rec.date))}</span>
      </span>
      <span className="hr-p">
        <b>{selectionLabel(rec.market, rec.selection, rec.home_team, rec.away_team)}</b>
        <span>{marketLabel(rec.market)}</span>
      </span>
      <span className="hr-pr">
        <span>
          {t(`${R}history.modelShort`)} <b>{formatPercent(rec.prob_model)}</b>
        </span>
        <span>
          {t(`${R}history.marketShort`)} {formatPercent(rec.prob_market_implied)}
        </span>
      </span>
    </div>
  );
}

import { useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getLeagues, getRecommendationHistory, getRecommendations } from "../api/client";
import type {
  Recommendation,
  RecommendationHistoryItem,
  RecommendationHistorySummary,
} from "../api/types";
import { HitRateLink } from "../components/HitRateLink";
import { LeagueSwitch } from "../components/LeagueSwitch";
import { PageHero } from "../components/PageHero";
import { Corner } from "../components/s4f/Corner";
import { Crest } from "../components/s4f/Crest";
import { EmptyView, ErrorView, LoadingView } from "../components/StatusView";
import {
  formatCardTime,
  formatLocaleNumber,
  formatMatchDate,
  formatMatchday,
  formatPercent,
  joinParts,
  marketLabel,
  parseApiDate,
  selectionLabel,
  withPercent,
} from "../lib/format";
import { leagueName, onlyValidated, useSelectedLeagueCode } from "../lib/leagues";
import { matchPath } from "../lib/routes";
import { sampleLabel, sampleTier } from "../lib/sampleLevel";
import { dayKey, dayLabel, upcomingDays } from "../lib/streaks";
import { marginOf, pts } from "../lib/highProbability";
import { useApi } from "../lib/useApi";
import "../styles/s4f-alta.css";

/** Próxima jornada y jornadas jugadas; el resumen y la tabla por equipo están en Aciertos (06 y 01). */
type Tab = "proxima" | "jornadas";

/** Las mismas vistas (y sus textos) que Picks probables. */
const VIEWS: { key: Tab; text: string }[] = [
  { key: "proxima", text: "next" },
  { key: "jornadas", text: "played" },
];

const R = "recommendations:";

/** Nivel del medidor de muestra (como la fuerza de los picks): pequeña, moderada o amplia. */
const SAMPLE_METER = { low: "baja", moderate: "media", wide: "alta" } as const;

/** Un porcentaje que la API ya da redondeado (0-100): "74,8 %". */
const apiPct = (value: number | null) => (value !== null ? withPercent(formatLocaleNumber(value)) : "—");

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
 * partido. Próximas selecciones por día, las ya jugadas por jornada, el
 * resumen (por liga y mercado) y la tabla por equipo; abajo, el margen sobre
 * el mercado liga a liga. */
export function RecommendationsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("proxima");
  const [rule, setRule] = useState(false);
  const [selectedCode, setLeagueCode] = useSelectedLeagueCode();
  const { data: allLeagues } = useApi(() => getLeagues(), []);
  const { leagues, code: leagueCode, pending } = onlyValidated(allLeagues, selectedCode, "high_probability");
  const leagueId = leagues?.find((l) => l.code === leagueCode)?.id;
  const { data: heroData } = useApi(() => getRecommendationHistory({ league_id: leagueId, limit: 1 }), [leagueId]);
  const summary = heroData?.summary;
  // Al cambiar de vista con la página bajada, se vuelve al principio del
  // contenido (un marcador justo antes de la barra, que es fija).
  const anchor = useRef<HTMLDivElement>(null);
  const changeTab = (next: Tab) => {
    setTab(next);
    if (!anchor.current) return;
    const top = anchor.current.getBoundingClientRect().top + window.scrollY;
    if (window.scrollY > top) window.scrollTo({ top });
  };

  return (
    <div>
      <PageHero
        title={t("nav:highProbability")}
        bare
        aside={summary && summary.total > 0 && summary.hit_rate !== null ? <HeroFigures summary={summary} /> : undefined}
      />

      <LeagueSwitch leagues={leagues} value={leagueCode} onChange={setLeagueCode} allowAll />

      <div ref={anchor} aria-hidden="true" style={{ height: 20 }} />
      <div className="vbar">
        <div className="vtabs" role="tablist" aria-label={t("picks:probablePage.viewLabel")}>
          {VIEWS.map((v) => (
            <button key={v.key} type="button" role="tab" aria-selected={tab === v.key} className={tab === v.key ? "vtab on" : "vtab"} onClick={() => changeTab(v.key)}>
              {t(`picks:probablePage.view.${v.text}.label`)}
            </button>
          ))}
        </div>
        <HitRateLink section="highProbability" league={leagueCode} />
      </div>

      {leagues &&
        (tab === "proxima" ? (
          <UpcomingHighProbability leagueId={leagueId} onShowHistory={() => changeTab("jornadas")} />
        ) : (
          <HighProbabilityHistory leagueId={leagueId} allLeagues={leagueCode === null} />
        ))}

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
      </div>
    </div>
  );
}

/** Cifras de la cabecera: acierto (con su córner) frente a lo que esperaba el
 * mercado, el margen y las acertadas / falladas (el intervalo, en Resumen). */
function HeroFigures({ summary }: { summary: RecommendationHistorySummary }) {
  const { t } = useTranslation();
  const margin = marginOf(summary);
  const hit = summary.hit_rate ?? 0;
  return (
    <div className="hn-f">
      <div className="hn-i">
        <Corner pct={hit} size={34} />
        <span className="hn-v">
          <b className="cond num">
            {Math.round(hit)}
            <small>{withPercent("")}</small>
          </b>
          <span className="hn-l">{t(`${R}history.tile.hitRate`)}</span>
          <span className="hn-s">{t(`${R}hero.marketSub`, { pct: apiPct(summary.market_expected_hit_rate) })}</span>
        </span>
      </div>
      {margin !== null && (
        <div className="hn-i">
          <span className="hn-v">
            <b className="cond num">{pts(margin)}</b>
            <span className="hn-l">{t(`${R}history.tile.margin`)}</span>
          </span>
        </div>
      )}
      <div className="hn-i">
        <span className="hn-v">
          <b className="cond num">
            {summary.won} / {summary.lost}
          </b>
          <span className="hn-l">{t(`${R}history.tile.wonLost`)}</span>
        </span>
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

/** Próximos partidos: sin selecciones, el aviso lleva al resumen. */
function UpcomingHighProbability({ leagueId, onShowHistory }: { leagueId: number | undefined; onShowHistory: () => void }) {
  const { t } = useTranslation();
  const { data: recommendations, loading, error } = useApi(() => getRecommendations({ league_id: leagueId, limit: 100 }), [leagueId]);
  // Un dia concreto (clave "2026-10-27") o null: todos.
  const [day, setDay] = useState<string | null>(null);

  if (loading) return <LoadingView label={t(`${R}loading`)} />;
  if (error) return <ErrorView message={t("common:error.api", { error })} />;
  if (!recommendations || recommendations.length === 0) {
    return (
      <>
        <p className="lead2" style={{ marginTop: 24 }}>
          {t(`${R}emptyHighProbability`)}
        </p>
        <button className="fx" type="button" onClick={onShowHistory}>
          {t(`${R}seeHistory`)}
        </button>
      </>
    );
  }

  const sorted = [...recommendations].sort((a, b) => a.date.localeCompare(b.date));
  const dayOf = (iso: string) => dayKey(parseApiDate(iso));
  const counts: Record<string, number> = {};
  for (const rec of sorted) counts[dayOf(rec.date)] = (counts[dayOf(rec.date)] ?? 0) + 1;
  const shown = day === null ? sorted : sorted.filter((rec) => dayOf(rec.date) === day);
  const days = upcomingDays();
  const count = (n: number) => t(`${R}dayCount`, { count: n });
  return (
    <>
      <div className="ctl">
        <span className="ctl-l">{t("common:dayTabs.label")}</span>
        <div className="dseg" role="group" aria-label={t("common:dayTabs.label")}>
          <button type="button" className={day === null ? "on" : undefined} aria-pressed={day === null} onClick={() => setDay(null)}>
            <b>{t("common:dayTabs.all")}</b>
            <span>{count(sorted.length)}</span>
          </button>
          {days.map((key, i) => {
            const label = dayLabel(key, i);
            const off = !counts[key];
            return (
              <button
                key={key}
                type="button"
                className={day === key ? "on" : off ? "off" : undefined}
                aria-pressed={day === key}
                aria-disabled={off}
                title={off ? t("common:dayTabs.noMatches") : count(counts[key])}
                onClick={() => !off && setDay(key)}
              >
                <b>{label.name}</b>
                <span>{label.date}</span>
              </button>
            );
          })}
        </div>
      </div>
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
            <span className="f-ell">{rec.home_team}</span>
            <Crest team={rec.home_team} league={rec.league_code} size={26} />
          </span>
          <i>vs</i>
          <span>
            <Crest team={rec.away_team} league={rec.league_code} size={26} />
            <span className="f-ell">{rec.away_team}</span>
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

function HighProbabilityHistory({ leagueId, allLeagues }: { leagueId: number | undefined; allLeagues: boolean }) {
  const { t } = useTranslation();
  const { data, loading, error } = useApi(() => getRecommendationHistory({ league_id: leagueId, limit: 100 }), [leagueId]);

  if (loading) return <LoadingView label={t(`${R}history.loading`)} />;
  if (error) return <ErrorView message={t("common:error.api", { error })} />;
  if (!data || data.summary.total === 0) return <EmptyView message={t(`${R}history.empty`)} />;
  return <PlayedGroups items={data.items} allLeagues={allLeagues} />;
}

/** Las selecciones ya jugadas, por jornada (y liga, con todas): de la última a la primera. */
function PlayedGroups({ items, allLeagues }: { items: RecommendationHistoryItem[]; allLeagues: boolean }) {
  const { t } = useTranslation();
  const groups: { key: string; title: string; season: string; matchday: number; league: string; rows: RecommendationHistoryItem[] }[] = [];
  const index = new Map<string, number>();
  for (const rec of items) {
    const season = seasonOf(rec.date);
    const key = `${rec.league_code}|${season}|${rec.matchday ?? ""}`;
    if (!index.has(key)) {
      index.set(key, groups.length);
      groups.push({
        key,
        title: joinParts(
          allLeagues ? leagueName(rec.league_code) : null,
          formatMatchday(rec.matchday, rec.league_code) ?? t(`${R}played.noMatchday`),
          season,
        ),
        season,
        matchday: rec.matchday ?? 0,
        league: rec.league_code,
        rows: [],
      });
    }
    groups[index.get(key)!].rows.push(rec);
  }
  groups.sort((a, b) => b.season.localeCompare(a.season) || b.matchday - a.matchday || a.league.localeCompare(b.league));
  return (
    <>
      <p className="f-note" style={{ marginTop: 18 }}>
        {t(`${R}played.note`, { count: items.length })}
      </p>
      {groups.map((g) => {
        const won = g.rows.filter((r) => r.outcome === "won").length;
        const total = g.rows.filter((r) => r.outcome !== "pending").length;
        return (
          <section key={g.key} className="grp">
            <div className="grp-h">
              <h3 className="cond">{g.title}</h3>
              <span>
                <span className="f-qs" aria-hidden="true">
                  {g.rows.map((r, i) => (
                    <span key={i} className={r.outcome === "won" ? "f-q h" : r.outcome === "lost" ? "f-q m" : "f-q"} />
                  ))}
                </span>
                <span>
                  <Trans i18nKey={`${R}played.won`} values={{ won, total }} components={{ bold: <b className="num" /> }} />
                </span>
              </span>
            </div>
            {g.rows.map((rec, i) => (
              <ResultRow key={`${rec.match_id}-${rec.market}-${rec.selection}-${i}`} rec={rec} allLeagues={allLeagues} />
            ))}
          </section>
        );
      })}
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
            <span className="f-ell">{rec.home_team}</span>
            <Crest team={rec.home_team} league={rec.league_code} size={22} />
          </span>
          <span className="score cond num">
            {rec.home_goals}
            <i>–</i>
            {rec.away_goals}
          </span>
          <span>
            <Crest team={rec.away_team} league={rec.league_code} size={22} />
            <span className="f-ell">{rec.away_team}</span>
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

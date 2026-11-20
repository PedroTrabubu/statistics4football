import { Fragment, useRef, useState, type ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getLeagues, getRecommendationHistory, getRecommendations } from "../api/client";
import type {
  League,
  Recommendation,
  RecommendationHistoryBreakdown,
  RecommendationHistoryItem,
  RecommendationHistorySummary,
} from "../api/types";
import { LeagueSwitch } from "../components/LeagueSwitch";
import { PageHero } from "../components/PageHero";
import { Corner } from "../components/s4f/Corner";
import { Crest } from "../components/s4f/Crest";
import { EmptyView, ErrorView, LoadingView } from "../components/StatusView";
import { t as translate } from "../i18n";
import {
  formatCardTime,
  formatFixed,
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
import { leagueName, onlyValidated, orderLeagues, useSelectedLeagueCode } from "../lib/leagues";
import { leagueLogo } from "../lib/logos";
import { matchPath, ROUTES } from "../lib/routes";
import { sampleLabel, sampleTier } from "../lib/sampleLevel";
import { dayKey, dayLabel, upcomingDays } from "../lib/streaks";
import { useApi } from "../lib/useApi";
import "../styles/s4f-alta.css";

type Tab = "proxima" | "jornadas" | "resumen" | "equipos";

/** Las mismas vistas (y sus textos) que Picks probables. */
const VIEWS: { key: Tab; text: string }[] = [
  { key: "proxima", text: "next" },
  { key: "jornadas", text: "played" },
  { key: "resumen", text: "summary" },
  { key: "equipos", text: "teams" },
];

const R = "recommendations:";

/** Margen sobre el mercado en 22/23–24/25, liga a liga, con su intervalo al
 * 95 % (scripts/report_pattern_by_league.py): en Premier y LaLiga, la
 * validación cruzada de docs/MODELO_PATRONES.md; en Hypermotion y Serie A, el
 * modelo de la web, que no vio esas ligas (docs/LIGAS_NUEVAS.md). El de
 * 25/26–26/27 sale del histórico. */
const EARLIER_MARGIN: Record<string, { margin: number; low: number; high: number; n: number }> = {
  "ENG-Premier League": { margin: -2.4, low: -6.5, high: 1.8, n: 491 },
  "ESP-La Liga": { margin: 2.3, low: -1.5, high: 6.0, n: 518 },
  "ESP-La Liga 2": { margin: 1.7, low: -2.0, high: 5.5, n: 510 },
  "ITA-Serie A": { margin: -1.0, low: -6.5, high: 4.1, n: 272 },
};

/** De dónde sale "el mercado esperaba" en cada mercado (texto en
 * recommendations:origin.<clave>): de la cuota real sin margen (Shin), de
 * sumar la de 1X2 o de un Poisson ajustado a las cuotas. */
const MARKET_ORIGIN: Record<string, string> = {
  "1x2": "real",
  double_chance: "derived",
  "over_under_2.5": "realOverUnder",
};
const originOf = (market: string) => MARKET_ORIGIN[market] ?? "estimated";

/** Nivel del medidor de muestra (como la fuerza de los picks): pequeña, moderada o amplia. */
const SAMPLE_METER = { low: "baja", moderate: "media", wide: "alta" } as const;

/** Un porcentaje que la API ya da redondeado (0-100): "74,8 %". */
const apiPct = (value: number | null) => (value !== null ? withPercent(formatLocaleNumber(value)) : "—");

/** Cifra con signo: "+3,2", "−1,5". */
const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatFixed(Math.abs(value), 1)}`;

/** Diferencia en puntos (de porcentaje) con signo: "+3,2 pts". */
const pts = (value: number) => translate(`${R}points`, { value: signed(value) });

/** Acierto menos lo que esperaba el mercado, con las cifras ya redondeadas que se muestran. */
function marginOf(b: RecommendationHistorySummary | RecommendationHistoryBreakdown): number | null {
  return b.hit_rate !== null && b.market_expected_hit_rate !== null ? b.hit_rate - b.market_expected_hit_rate : null;
}

/** "IC 95 %: +1,2 a +8,4" (o solo el rango con key="ciRange"). */
function ciText(b: RecommendationHistorySummary | RecommendationHistoryBreakdown, key = "ci"): string {
  return b.margin_ci_low !== null && b.margin_ci_high !== null
    ? translate(`${R}history.${key}`, { low: signed(b.margin_ci_low), high: signed(b.margin_ci_high) })
    : "";
}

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
        eyebrow={t(`${R}kicker`, {
          league: leagueCode === null ? t(`${R}allLeagues`) : leagueName(leagueCode),
          period: t(`${R}callout.recent`),
        })}
        title={t("nav:highProbability")}
        lead={t(`${R}leadShort`)}
        bare
        aside={summary && summary.total > 0 && summary.hit_rate !== null ? <HeroFigures summary={summary} /> : undefined}
      >
        <div className="hn-x">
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
        </div>
      </PageHero>

      <LeagueSwitch leagues={leagues} value={leagueCode} onChange={setLeagueCode} allowAll aside={pending ? <p className="f-note">{pending}</p> : undefined} />

      <div ref={anchor} aria-hidden="true" style={{ height: 20 }} />
      <div className="vbar">
        <div className="vtabs" role="tablist" aria-label={t("picks:probablePage.viewLabel")}>
          {VIEWS.map((v) => (
            <button key={v.key} type="button" role="tab" aria-selected={tab === v.key} className={tab === v.key ? "vtab on" : "vtab"} onClick={() => changeTab(v.key)}>
              {t(`picks:probablePage.view.${v.text}.label`)}
            </button>
          ))}
        </div>
      </div>

      {leagues &&
        (tab === "proxima" ? (
          <UpcomingHighProbability leagueId={leagueId} onShowHistory={() => changeTab("resumen")} />
        ) : (
          <HighProbabilityHistory leagueId={leagueId} allLeagues={leagueCode === null} view={tab} />
        ))}

      <MarginChart leagues={leagues} />
    </div>
  );
}

/** Cifras de la cabecera: acierto (con su córner) frente a lo que esperaba el
 * mercado, el margen y las acertadas / falladas. */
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
            <span className="hn-s">{ciText(summary)}</span>
          </span>
        </div>
      )}
      <div className="hn-i">
        <span className="hn-v">
          <b className="cond num">
            {summary.won} / {summary.lost}
          </b>
          <span className="hn-l">{t(`${R}history.tile.wonLost`)}</span>
          <span className="hn-s">{t(`${R}hero.wonLostSub`)}</span>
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

/** Margen sobre el mercado liga a liga, como un gráfico de intervalos: cada
 * franja es el IC 95 % y el cuadro, el margen. Si la franja cruza el 0, ese
 * margen no se distingue del azar. Antes (22/23–24/25) y ahora (25/26–26/27). */
function MarginChart({ leagues }: { leagues: League[] | null }) {
  const { t } = useTranslation();
  const { data } = useApi(() => getRecommendationHistory({ limit: 1 }), []);
  const recent = new Map((data?.by_league ?? []).map((b) => [b.key, b]));
  if (!leagues || leagues.length === 0) return null;

  const rows = orderLeagues(leagues).map((league) => {
    const before = EARLIER_MARGIN[league.code] ?? null;
    const now = recent.get(league.code);
    const nowMargin = now ? marginOf(now) : null;
    return {
      league,
      before,
      now: now && nowMargin !== null ? { margin: nowMargin, low: now.margin_ci_low, high: now.margin_ci_high, n: now.total } : null,
    };
  });
  // Escala común: de lo más bajo a lo más alto de todos los intervalos, con el 0 siempre dentro.
  const ends = rows.flatMap((r) => [r.before, r.now].flatMap((x) => (x ? [x.low ?? x.margin, x.high ?? x.margin] : [])));
  const min = Math.min(-4, ...ends) - 1;
  const max = Math.max(4, ...ends) + 1;
  const at = (v: number) => ((v - min) / (max - min)) * 100;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / 5) * 5; v <= max; v += 5) ticks.push(v);
  const before = t(`${R}callout.before`);
  const now = t(`${R}callout.recent`);

  return (
    <section className="vsec">
      <div className="vsec-h">
        <h3 className="cond">{t(`${R}callout.title`)}</h3>
        <span className="mc-lg">
          <span>
            <i style={{ border: "2px solid var(--muted)" }} />
            {before}
          </span>
          <span>
            <i style={{ background: "var(--ink)" }} />
            {now}
          </span>
        </span>
      </div>
      <p className="lead2">{t(`${R}callout.definition`)}</p>
      <div className="mc" role="table" aria-label={t(`${R}callout.title`)}>
        <div className="mc-r mc-h" role="row">
          <span role="columnheader">{t("common:league.label")}</span>
          <span className="mc-tk" aria-hidden="true">
            {ticks.map((v) => (
              <span key={v} style={{ left: `${at(v)}%` }}>
                {v === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v)}`}
              </span>
            ))}
          </span>
          <span role="columnheader" style={{ textAlign: "right" }}>
            {t(`${R}history.column.margin`)}
          </span>
        </div>
        {rows.map(({ league, before: b, now: n }) => (
          <div className="mc-r" role="row" key={league.code}>
            <span className="bk-l" role="rowheader">
              {leagueLogo(league.code) && (
                <span className="plate" style={{ width: 30, height: 30, padding: 4 }}>
                  <img src={leagueLogo(league.code)!} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                </span>
              )}
              {leagueName(league.code)}
            </span>
            <span className="mc-ax" aria-hidden="true">
              <span className="mc-z" style={{ left: `${at(0)}%` }} />
              {b && <MarginBand kind="bf" figure={b} at={at} />}
              {n && <MarginBand kind="nw" figure={n} at={at} />}
            </span>
            <span className="mc-v" role="cell">
              <MarginValue className="bf" label={before} figure={b} />
              <MarginValue label={now} figure={n} />
            </span>
          </div>
        ))}
      </div>
      <p className="rf-leg">
        <i />
        {t(`${R}marginLegend`)}
      </p>
      <p className="f-note" style={{ marginTop: 8 }}>
        <Trans
          i18nKey={`${R}callout.glossaryLink`}
          components={{ glossary: <Link to={`${ROUTES.glossary}#alta-probabilidad`} style={{ color: "var(--ink)", fontWeight: 700 }} /> }}
        />
      </p>
    </section>
  );
}

type MarginFigure = { margin: number; low: number | null; high: number | null; n: number };

function MarginBand({ kind, figure, at }: { kind: "bf" | "nw"; figure: MarginFigure; at: (v: number) => number }) {
  const low = figure.low ?? figure.margin;
  const high = figure.high ?? figure.margin;
  return (
    <span className={`mc-b ${kind}`}>
      <i style={{ left: `${at(low)}%`, width: `${at(high) - at(low)}%` }} />
      <b style={{ left: `${at(figure.margin)}%` }} />
    </span>
  );
}

function MarginValue({ label, figure, className }: { label: string; figure: MarginFigure | null; className?: string }) {
  const { t } = useTranslation();
  const title = !figure
    ? undefined
    : figure.low !== null && figure.high !== null
      ? t(`${R}callout.detail`, { low: signed(figure.low), high: signed(figure.high), n: figure.n })
      : t(`${R}callout.detailNoCi`, { n: figure.n });
  return (
    <span className={className} title={title}>
      {label}
      <b>{figure ? pts(figure.margin) : "—"}</b>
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
        <div className="vhead">
          <h2 className="cond">{t(`${R}next.title`)}</h2>
        </div>
        <p className="lead2">{t(`${R}emptyHighProbability`)}</p>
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
  const withRecs = days.map((key, i) => ({ key, label: dayLabel(key, i) })).filter((d) => counts[d.key]);
  return (
    <>
      <div className="vhead">
        <h2 className="cond">{t(`${R}next.title`)}</h2>
        <span className="f-note">{joinParts(count(sorted.length), withRecs.map((d) => `${d.label.name} ${d.label.date}`).join(", "))}</span>
      </div>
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

function HighProbabilityHistory({ leagueId, allLeagues, view }: { leagueId: number | undefined; allLeagues: boolean; view: Tab }) {
  const { t } = useTranslation();
  const { data, loading, error } = useApi(() => getRecommendationHistory({ league_id: leagueId, limit: 100 }), [leagueId]);

  if (loading) return <LoadingView label={t(`${R}history.loading`)} />;
  if (error) return <ErrorView message={t("common:error.api", { error })} />;
  if (!data || data.summary.total === 0) return <EmptyView message={t(`${R}history.empty`)} />;

  const { summary } = data;
  const margin = marginOf(summary);

  if (view === "jornadas") return <PlayedGroups items={data.items} allLeagues={allLeagues} />;

  if (view === "equipos") {
    return (
      <Breakdown
        kind="team"
        column={t(`${R}history.column.team`)}
        rows={data.by_team}
        label={(b) => b.key}
        img={(b) => <Crest team={b.key} league={null} size={24} />}
        details={(b) => data.by_team_market[b.key]}
        hits={(b) => <TeamHits leagueId={leagueId} team={b.key} allLeagues={allLeagues} />}
      />
    );
  }

  const decided = summary.won + summary.lost;
  return (
    <>
      <div className="tl">
        <div>
          <span className="tl-k">{t(`${R}history.tile.hitRate`)}</span>
          <span className="tl-v">
            {summary.hit_rate !== null && <Corner pct={summary.hit_rate} size={44} />}
            {apiPct(summary.hit_rate)}
          </span>
        </div>
        <div>
          <span className="tl-k">{t(`${R}history.tile.marketExpected`)}</span>
          <span className="tl-v" style={{ color: "var(--ink2)" }}>
            {apiPct(summary.market_expected_hit_rate)}
          </span>
        </div>
        <div>
          <span className="tl-k">{t(`${R}history.tile.margin`)}</span>
          <span className="tl-v">{margin !== null ? pts(margin) : "—"}</span>
          <span className="tl-s">{ciText(summary)}</span>
        </div>
        <div>
          <span className="tl-k">{t(`${R}history.tile.wonLost`)}</span>
          <span className="tl-v">
            <span className="won">{summary.won}</span>
            <span style={{ color: "var(--muted)", fontSize: "0.6em" }}>/</span>
            <span className="lost">{summary.lost}</span>
          </span>
          {decided > 0 && (
            <span className="wl" aria-hidden="true">
              <span style={{ width: `${(summary.won / decided) * 100}%` }} />
            </span>
          )}
        </div>
      </div>
      <p className="f-note" style={{ marginTop: 14, maxWidth: 900 }}>
        <Trans i18nKey={`${R}history.note.highProbability`} components={{ bold: <b style={{ color: "var(--ink)" }} /> }} />
      </p>

      {allLeagues && data.by_league.length > 0 && (
        <Breakdown
          kind="league"
          column={t("common:league.label")}
          rows={data.by_league}
          label={(b) => leagueName(b.key)}
          img={(b) => (leagueLogo(b.key) ? <img src={leagueLogo(b.key)!} alt="" /> : null)}
        />
      )}
      {data.by_market.length > 1 && (
        <Breakdown
          kind="market"
          column={t(`${R}column.market`)}
          rows={data.by_market}
          label={(b) => marketLabel(b.key)}
          sub={(b) => t(`${R}origin.${originOf(b.key)}`)}
        />
      )}
    </>
  );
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
      <div className="vhead">
        <h2 className="cond">{t(`${R}history.listTitle`)}</h2>
        <span className="f-note">{t(`${R}played.note`, { count: items.length })}</span>
      </div>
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

/** Una fila por clave (liga, mercado, equipo): selecciones, barra del acierto
 * con la raya del mercado y el margen. `details`: sus mercados, que se
 * despliegan al pulsar la fila; `hits`: las acertadas, al pulsar su número.
 * Pulsando «Margen» se ordena por margen (de mayor a menor, al revés, sin orden). */
function Breakdown({
  kind,
  column,
  rows,
  label,
  sub,
  img,
  details,
  hits,
}: {
  kind: "league" | "market" | "team";
  column: string;
  rows: RecommendationHistoryBreakdown[];
  label: (b: RecommendationHistoryBreakdown) => string;
  sub?: (b: RecommendationHistoryBreakdown) => string;
  img?: (b: RecommendationHistoryBreakdown) => ReactNode;
  details?: (b: RecommendationHistoryBreakdown) => RecommendationHistoryBreakdown[] | undefined;
  hits?: (b: RecommendationHistoryBreakdown) => ReactNode;
}) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<"desc" | "asc" | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [openHits, setOpenHits] = useState<string | null>(null);
  const sorted =
    sort === null
      ? rows
      : [...rows].sort((a, b) => {
          const diff = (marginOf(a) ?? -Infinity) - (marginOf(b) ?? -Infinity);
          return sort === "desc" ? -diff : diff;
        });
  const arrow = sort === "desc" ? " ↓" : sort === "asc" ? " ↑" : "";
  const B = `${R}breakdown.`;

  return (
    <section className="vsec">
      <div className="vsec-h">
        <h3 className="cond">{t(`${B}${kind}.title`)}</h3>
        <span className="f-note">{t(`${B}${kind}.note`)}</span>
      </div>
      <div className="bk" role="table" aria-label={t(`${B}${kind}.title`)}>
        <div className="bk-r bk-h" role="row">
          <span role="columnheader">{column}</span>
          <span role="columnheader">{t(`${R}history.column.selections`)}</span>
          <span role="columnheader">{t(`${B}rate`)}</span>
          <span role="columnheader" aria-sort={sort === "desc" ? "descending" : sort === "asc" ? "ascending" : "none"}>
            <button
              className={sort ? "bk-sort on" : "bk-sort"}
              type="button"
              aria-pressed={sort !== null}
              title={t(`${B}sortTitle`)}
              onClick={() => setSort(sort === "desc" ? "asc" : sort === "asc" ? null : "desc")}
            >
              {t(`${R}history.column.margin`)}
              {arrow}
            </button>
          </span>
        </div>
        {sorted.map((b) => {
          const subRows = details?.(b);
          const expanded = open === b.key && subRows !== undefined;
          const hitsOpen = openHits === b.key;
          return (
            <Fragment key={b.key}>
              <div className="bk-r" role="row">
                <span className="bk-l" role="rowheader">
                  {subRows ? (
                    <button className="bk-tg" type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : b.key)}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m9 18 6-6-6-6" />
                      </svg>
                      {img?.(b)}
                      <span className="f-ell">{label(b)}</span>
                    </button>
                  ) : (
                    <>
                      {img?.(b)}
                      <span style={{ minWidth: 0 }}>
                        {label(b)}
                        {sub && <small>{sub(b)}</small>}
                      </span>
                    </>
                  )}
                </span>
                <BreakdownCells
                  b={b}
                  count={
                    hits ? (
                      <button className="bk-cnt" type="button" aria-expanded={hitsOpen} title={t(`${R}history.showHits`)} onClick={() => setOpenHits(hitsOpen ? null : b.key)}>
                        {b.total}
                      </button>
                    ) : undefined
                  }
                />
              </div>
              {expanded &&
                subRows.map((m) => (
                  <div className="bk-r sub" role="row" key={m.key}>
                    <span className="bk-l" role="rowheader">
                      {marketLabel(m.key)}
                    </span>
                    <BreakdownCells b={m} />
                  </div>
                ))}
              {hits && hitsOpen && <div className="bk-hits">{hits(b)}</div>}
            </Fragment>
          );
        })}
      </div>
      <p className="rf-leg">
        <i />
        {t(`${B}legend`)}
      </p>
    </section>
  );
}

function BreakdownCells({ b, count }: { b: RecommendationHistoryBreakdown; count?: ReactNode }) {
  const m = marginOf(b);
  return (
    <>
      <span className="bk-n num" role="cell">
        {count ?? b.total}
      </span>
      <span className="bk-rate" role="cell">
        {b.hit_rate !== null ? <MarketBar value={b.hit_rate} mark={b.market_expected_hit_rate} tone /> : <span className="f-note">—</span>}
        <span className="num">
          <b>{apiPct(b.hit_rate)}</b> <span className="f-note">· {apiPct(b.market_expected_hit_rate)}</span>
        </span>
      </span>
      <span className="bk-m" role="cell">
        <b className="num">{m !== null ? pts(m) : "—"}</b>
        <span className="num">{ciText(b, "ciRange")}</span>
      </span>
    </>
  );
}

/** Las selecciones acertadas de un equipo (se piden al abrirlas). */
function TeamHits({ leagueId, team, allLeagues }: { leagueId: number | undefined; team: string; allLeagues: boolean }) {
  const { t } = useTranslation();
  const { data, loading, error } = useApi(() => getRecommendationHistory({ league_id: leagueId, team, limit: 200 }), [leagueId, team]);
  if (loading) return <LoadingView label={t(`${R}history.loading`)} />;
  if (error) return <ErrorView message={t("common:error.api", { error })} />;
  const won = (data?.items ?? []).filter((rec) => rec.outcome === "won");
  return (
    <>
      <p className="f-note" style={{ paddingBottom: 6 }}>
        {t(`${R}history.hitsTitle`, { team, n: won.length })}
      </p>
      {won.map((rec, i) => (
        <ResultRow key={`${rec.match_id}-${rec.market}-${rec.selection}-${i}`} rec={rec} allLeagues={allLeagues} />
      ))}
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

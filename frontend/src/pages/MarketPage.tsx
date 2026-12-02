import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { QUERY, marketFromUrl, matchPath, statPath } from "../lib/routes";
import { getLeagueContextResults, getLeagueResults, getLeagueSeasons, getLeagues, getUpcomingMatches } from "../api/client";
import type { Match } from "../api/types";
import { LeagueSwitch } from "../components/LeagueSwitch";
import { NextMatchdayMenu } from "../components/NextMatchdayCompare";
import { PageHero } from "../components/PageHero";
import { Corner } from "../components/s4f/Corner";
import { Crest } from "../components/s4f/Crest";
import { FilterBar, FilterGroup, ListRow, TextOptions } from "../components/s4f/Filters";
import { HitBar } from "../components/s4f/HitBar";
import { EmptyView, ErrorView, LoadingView } from "../components/StatusView";
import { formatCardTime, formatFixed, formatMatchDate, formatSeason, withPercent } from "../lib/format";
import { optionPhrases } from "../lib/marketPhrases";
import {
  MARKETS,
  average,
  familyVariants,
  findMarket,
  groupByReferee,
  groupByTeam,
  hitRate,
  type DetailValue,
  type HitRate,
  type MarketDef,
  type MarketOption,
  type MatchGroup,
  type TeamMatchView,
} from "../lib/markets";
import { CHAMPIONS_LEAGUE_CODE, defaultLeagueCode, leagueName, useSelectedLeagueCode } from "../lib/leagues";
import { wilsonLower, wilsonUpper } from "../lib/patterns";
import { matchesSearch } from "../lib/teamSearch";
import { useApi } from "../lib/useApi";
import "../styles/s4f-porcentajes.css";
import { TeamLabel } from "../components/s4f/TeamLabel";

type Mode = "team" | "referee";
type ViewMode = "split" | "all";
type SortMode = "pct" | "name";

/** Por debajo de esto el porcentaje es poco fiable: el córner va rayado. */
const LOW_SAMPLE = 5;

/** Valor del selector de temporada para "todas" (solo por árbitro). */
const ALL_SEASONS = "all";

/** Hasta aquí, las opciones van en botones; con más, en un desplegable (frontend/DESIGN.md, «Barra de filtros»). */
const MAX_BUTTONS = 5;

/** Partidos que se cuentan: toda la temporada o los últimos N. */
const LAST_N_OPTIONS: (number | null)[] = [null, 10, 5];

/** Mercados que tienen sentido por arbitro: los que dan lo mismo mirados
 * desde cualquiera de los dos equipos. */
const REFEREE_MARKETS = MARKETS.filter((m) => m.matchLevel);

/** La opcion elegida se recuerda por familia (al pasar de "córners del
 * partido" a "cada equipo" se mantiene la linea si existe en la variante). */
const optionMemoryKey = (market: MarketDef) => market.family?.key ?? market.slug;

const DEFAULT_REFEREE_MARKET = "tarjetas";

/** Ancho de la columna del córner y el % (filas y cabecera de columnas). */
const COL_W = "104px";

/** % entero de una tasa (null sin partidos con datos). */
const pctOf = (rate: HitRate) => (rate.pct === null ? null : Math.round(rate.pct * 100));

/** /football/stats/:stat: un mercado, una fila por equipo. */
export function MarketPage() {
  const { stat: urlSlug } = useParams();
  const market = findMarket(marketFromUrl(urlSlug));
  if (!market) {
    return <Navigate to={statPath(MARKETS[0].slug)} replace />;
  }
  return <MarketView mode="team" market={market} />;
}

/** /football/stats/referees: mercados de partido (tarjetas, corners, goles...), una
 * fila por arbitro. */
export function RefereePage() {
  const [slug, setSlug] = useState(DEFAULT_REFEREE_MARKET);
  const market = REFEREE_MARKETS.find((m) => m.slug === slug) ?? REFEREE_MARKETS[0];
  return <MarketView mode="referee" market={market} onMarketChange={setSlug} />;
}

// El mismo componente se reutiliza al cambiar de mercado en el submenú
// (misma ruta, otro :stat), asi que liga/temporada/vista/búsqueda se
// conservan al saltar entre mercados. La opcion elegida se guarda por mercado.
function MarketView({
  mode,
  market,
  onMarketChange,
}: {
  mode: Mode;
  market: MarketDef;
  onMarketChange?: (slug: string) => void;
}) {
  const { t } = useTranslation();
  const [season, setSeason] = useState<string | undefined>(undefined);
  const [optionBySlug, setOptionBySlug] = useState<Record<string, string>>({});
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [lastN, setLastN] = useState<number | null>(null);
  const [sort, setSort] = useState<SortMode>("pct");
  // Se conserva al cambiar de mercado o de liga: así se sigue a un equipo.
  // ?referee=Nombre (enlace desde la ficha de un partido): ya filtrado.
  const [params] = useSearchParams();
  const [query, setQuery] = useState(params.get(QUERY.referee) ?? "");
  // Comparar: dos filas marcadas se quedan solas, una debajo de la otra.
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (key: string) =>
    setPicked((now) => (now.includes(key) ? now.filter((k) => k !== key) : [...now, key].slice(-2)));
  // Filas desplegadas; null = la de inicio (la primera de la lista).
  const [openKeys, setOpenKeys] = useState<string[] | null>(null);
  const listTop = useRef<HTMLDivElement>(null);
  /** Si lo elegido queda fuera de la pantalla, se baja hasta la lista. */
  const scrollToList = () =>
    requestAnimationFrame(() => {
      const top = listTop.current;
      if (!top || top.getBoundingClientRect().top < window.innerHeight * 0.7) return;
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      top.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    });
  const compareMatch = (keys: string[]) => {
    setPicked(keys);
    if (keys.length === 0) return;
    setOpenKeys((now) => [...new Set([...(now ?? []), ...keys])]);
    scrollToList();
  };
  // Árbitros de la jornada: el árbitro elegido, en el buscador y con su fila
  // desplegada (como al llegar desde la ficha con ?referee=); null lo quita.
  const showReferee = (referee: string | null) => {
    setQuery(referee ?? "");
    setPicked([]);
    if (referee === null) return;
    setOpenKeys((now) => [...new Set([...(now ?? []), referee])]);
    scrollToList();
  };

  const { data: leagues } = useApi(() => getLeagues(), []);

  // Sin "todas las ligas" en esta pagina: si venia de "Todas", la del idioma.
  const [selectedCode, setLeagueCode] = useSelectedLeagueCode();
  const leagueCode = selectedCode ?? defaultLeagueCode();
  const leagueId = leagues?.find((l) => l.code === leagueCode)?.id;

  const { data: seasons } = useApi(
    () => (leagueId !== undefined ? getLeagueSeasons(leagueId) : Promise.resolve([])),
    [leagueId],
  );

  useEffect(() => {
    setSeason(undefined);
  }, [leagueId]);

  const effectiveSeason = season ?? seasons?.[0];
  // Por árbitro, también todas las temporadas juntas: en una sola, un
  // árbitro pita unos 20 partidos y los sucesos raros (rojas) no dan para
  // mucho.
  const allSeasons = mode === "referee" && effectiveSeason === ALL_SEASONS;

  const {
    data: results,
    loading,
    error,
  } = useApi(() => {
    if (leagueId === undefined || effectiveSeason === undefined) return Promise.resolve([]);
    if (!allSeasons) return getLeagueResults(leagueId, effectiveSeason);
    // Cada temporada viene de la más reciente a la más antigua, y ellas también.
    return Promise.all((seasons ?? []).map((s) => getLeagueResults(leagueId, s))).then((lists) => lists.flat());
  }, [leagueId, effectiveSeason, allSeasons, seasons?.join()]);

  // Por árbitro: sus próximos partidos ya designados, en gris al principio de
  // sus partidos y, como ellos, del más lejano al más cercano (el próximo,
  // justo encima del último jugado). Solo en la temporada en curso (o todas).
  const withUpcoming = mode === "referee" && (allSeasons || (effectiveSeason !== undefined && effectiveSeason === seasons?.[0]));
  const { data: upcoming } = useApi(
    () => (withUpcoming && leagueId !== undefined ? getUpcomingMatches({ league_id: leagueId, limit: 100 }) : Promise.resolve([])),
    [withUpcoming, leagueId],
  );
  const upcomingByReferee = useMemo(() => {
    const byReferee = new Map<string, Match[]>();
    for (const m of [...(upcoming ?? [])].sort((a, b) => b.date.localeCompare(a.date))) {
      if (!m.referee || m.league_id !== leagueId) continue;
      byReferee.set(m.referee, [...(byReferee.get(m.referee) ?? []), m]);
    }
    return byReferee;
  }, [upcoming, leagueId]);

  // Champions: cada equipo, tambien en su liga. La primera fila sale
  // desplegada, así que se pide de entrada.
  const withDomestic = mode === "team" && leagueCode === CHAMPIONS_LEAGUE_CODE;
  const domesticApi = useApi(
    () =>
      withDomestic && leagueId !== undefined && effectiveSeason !== undefined
        ? getLeagueContextResults(leagueId, effectiveSeason)
        : Promise.resolve(null),
    [withDomestic, leagueId, effectiveSeason],
  );
  const domesticByTeam = useMemo(
    () => (domesticApi.data ? new Map(groupByTeam(domesticApi.data).map((g) => [g.teamId, g])) : null),
    [domesticApi.data],
  );

  const navigate = useNavigate();
  const remembered = optionBySlug[optionMemoryKey(market)];
  const option =
    market.options.find((o) => o.key === remembered) ??
    market.options.find((o) => o.key === market.defaultOption) ??
    market.options[0];
  const chooseOption = (o: MarketOption) => setOptionBySlug((prev) => ({ ...prev, [optionMemoryKey(market)]: o.key }));
  const variants = familyVariants(market);
  // Por arbitro no hay local/visitante: cada partido entra una sola vez.
  const view: ViewMode = mode === "referee" ? "all" : viewMode;

  const take = (views: TeamMatchView[]) => (lastN === null ? views : views.slice(0, lastN));

  const groups = results ? (mode === "team" ? groupByTeam(results) : groupByReferee(results)) : [];
  const rows = groups.map((group) => ({ group, overall: hitRate(take(group.all), option) }));
  rows.sort((a, b) =>
    sort === "name"
      ? a.group.name.localeCompare(b.group.name, "es")
      : (b.overall.pct ?? -1) - (a.overall.pct ?? -1) ||
        b.overall.total - a.overall.total ||
        a.group.name.localeCompare(b.group.name, "es"),
  );
  const comparing = picked.filter((k) => rows.some((r) => r.group.key === k));
  const visible =
    comparing.length === 2
      ? comparing.map((k) => rows.find((r) => r.group.key === k)!)
      : rows.filter((r) => matchesSearch(r.group.name, query));

  // Media de la liga por partido: solo tiene sentido si el mercado da lo
  // mismo mire desde el equipo que se mire (ver MarketDef.matchLevel).
  const leagueViews = results && lastN === null ? groupByTeam(results).flatMap((t) => t.home) : null;
  const leagueRate = market.matchLevel && leagueViews ? hitRate(leagueViews, option) : null;

  const seasonLabel =
    allSeasons && seasons?.length
      ? `${formatSeason(seasons[seasons.length - 1])}–${formatSeason(seasons[0])}`
      : effectiveSeason
        ? formatSeason(effectiveSeason)
        : t("markets:page.thisSeason");
  // Partidos jugados sin arbitro en ninguna fuente: no cuentan para nadie.
  const withoutReferee = mode === "referee" && results ? results.filter((r) => !r.referee).length : 0;
  const hasMissing = rows.some((r) => r.overall.missing > 0);
  const leagueAverage = market.average && leagueViews ? average(leagueViews, market.average.value) : null;

  // Abiertas: las elegidas o, de inicio, la primera de la lista.
  const firstKey = visible[0]?.group.key;
  const isOpen = (key: string) => (openKeys ? openKeys.includes(key) : key === firstKey);
  const allOpen = visible.length > 0 && visible.every((r) => isOpen(r.group.key));
  const toggleRow = (key: string) =>
    setOpenKeys((now) => {
      const base = now ?? (firstKey ? [firstKey] : []);
      return base.includes(key) ? base.filter((k) => k !== key) : [...base, key];
    });

  // Opciones: las sueltas (Sí/No, 1X2...) y las de línea (Más de / Menos de).
  const plainOptions = market.options.filter((o) => o.row === undefined);
  const overOptions = market.options.filter((o) => o.row === "over");
  const underOptions = market.options.filter((o) => o.row === "under");
  const direction = option.row ?? (overOptions.length ? "over" : "under");
  const lineOptions = direction === "over" ? overOptions : underOptions;
  const lineIndex = Math.max(0, lineOptions.findIndex((o) => o.key === option.key));
  const shownLine = lineOptions[option.row ? lineIndex : Math.min(lineIndex, lineOptions.length - 1)];
  const switchDirection = (to: "over" | "under") => {
    const list = to === "over" ? overOptions : underOptions;
    chooseOption(list.find((o) => o.short === option.short) ?? list[0]);
  };
  // Opciones sueltas que son números con signo (hándicap de córners): con ‹ ›, como la línea.
  const plainStepper = plainOptions.length > MAX_BUTTONS && plainOptions.every((o) => /^[+\-−]\d/.test(o.short ?? o.label));
  const plainIndex = Math.max(0, plainOptions.findIndex((o) => o.key === option.key));

  // Leyenda y titular dicen lo elegido.
  const opposite =
    option.row === "over"
      ? underOptions.find((o) => o.short === option.short)
      : option.row === "under"
        ? overOptions.find((o) => o.short === option.short)
        : plainOptions.length === 2
          ? plainOptions.find((o) => o.key !== option.key)
          : undefined;
  const phrases = optionPhrases(market, option, opposite);
  const title =
    mode === "team" ? t("markets:page.titleOption", { market: market.label, option: option.label }) : t("nav:referees");


  return (
    <div>
      <PageHero title={title} />

      <LeagueSwitch
        leagues={leagues}
        value={leagueCode}
        onChange={(code) => code && setLeagueCode(code)}
        aside={
          <select
            className="fld"
            aria-label={t("markets:page.season")}
            value={effectiveSeason ?? ""}
            onChange={(e) => setSeason(e.target.value)}
          >
            {seasons?.map((s) => (
              <option key={s} value={s}>
                {formatSeason(s)}
              </option>
            ))}
            {mode === "referee" && seasons && seasons.length > 1 && (
              <option value={ALL_SEASONS}>{t("markets:page.allSeasons")}</option>
            )}
          </select>
        }
      />

      {/* Barra común: lo que cambia los datos (mercado o variante, opción, línea, partidos) y el buscador. */}
      <FilterBar>
        {mode === "referee" && (
          <FilterGroup label={t("markets:page.market")}>
            <select
              className="fld"
              aria-label={t("markets:page.market")}
              value={market.slug}
              onChange={(e) => onMarketChange?.(e.target.value)}
            >
              {REFEREE_MARKETS.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.title}
                </option>
              ))}
            </select>
          </FilterGroup>
        )}
        {mode === "team" && variants.length > 1 && (
          <FilterGroup label={market.family?.label ?? t("markets:page.statistic")}>
            <select
              className="fld"
              aria-label={t("markets:page.statistic")}
              value={market.slug}
              onChange={(e) => navigate(statPath(e.target.value))}
            >
              {variants.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.family?.variant ?? m.title}
                </option>
              ))}
            </select>
          </FilterGroup>
        )}
        {plainOptions.length > 1 && plainStepper && (
          <FilterGroup label={t("markets:page.handicapLabel")}>
            <div role="group" aria-label={t("markets:page.handicapLabel")} className="pt-step">
              <button className="stp" type="button" aria-label={t("markets:page.lineDown")} disabled={plainIndex <= 0} onClick={() => chooseOption(plainOptions[Math.max(0, plainIndex - 1)])}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>
              <span className="num cond pt-step-v" aria-live="polite">
                {option.short ?? option.label}
              </span>
              <button
                className="stp"
                type="button"
                aria-label={t("markets:page.lineUp")}
                disabled={plainIndex >= plainOptions.length - 1}
                onClick={() => chooseOption(plainOptions[Math.min(plainOptions.length - 1, plainIndex + 1)])}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            </div>
          </FilterGroup>
        )}
        {plainOptions.length > 1 && !plainStepper && plainOptions.length <= MAX_BUTTONS && (
          <FilterGroup label={t("markets:page.option")}>
            <div className="seg" role="group" aria-label={t("markets:page.option")}>
              {plainOptions.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  className={o.key === option.key ? "on" : undefined}
                  aria-pressed={o.key === option.key}
                  onClick={() => chooseOption(o)}
                >
                  {o.short ?? o.label}
                </button>
              ))}
            </div>
          </FilterGroup>
        )}
        {plainOptions.length > MAX_BUTTONS && !plainStepper && (
          <FilterGroup label={t("markets:page.option")}>
            <select
              className="fld"
              aria-label={t("markets:page.option")}
              value={option.key}
              onChange={(e) => {
                const picked = plainOptions.find((o) => o.key === e.target.value);
                if (picked) chooseOption(picked);
              }}
            >
              {plainOptions.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.short ?? o.label}
                </option>
              ))}
            </select>
          </FilterGroup>
        )}
        {lineOptions.length > 0 && shownLine && (
          <FilterGroup label={t("markets:page.line")}>
            {overOptions.length > 0 && underOptions.length > 0 && (
              <div className="seg" role="group" aria-label={t("markets:page.lineDirection")}>
                {(["over", "under"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={option.row === d ? "on" : undefined}
                    aria-pressed={option.row === d}
                    onClick={() => switchDirection(d)}
                  >
                    {t(`markets:page.row.${d}`)}
                  </button>
                ))}
              </div>
            )}
            <div role="group" aria-label={t("markets:page.line")} className="pt-step">
              <button
                className="stp"
                type="button"
                aria-label={t("markets:page.lineDown")}
                disabled={lineIndex <= 0 && option.row !== undefined}
                onClick={() => chooseOption(lineOptions[Math.max(0, option.row ? lineIndex - 1 : lineIndex)])}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>
              <span className="num cond pt-step-v" aria-live="polite">
                {shownLine.short ?? shownLine.label}
              </span>
              <button
                className="stp"
                type="button"
                aria-label={t("markets:page.lineUp")}
                disabled={lineIndex >= lineOptions.length - 1 && option.row !== undefined}
                onClick={() =>
                  chooseOption(lineOptions[Math.min(lineOptions.length - 1, option.row ? lineIndex + 1 : lineIndex)])
                }
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            </div>
          </FilterGroup>
        )}
        <FilterGroup label={t("markets:page.matches")}>
          <div className="seg" role="group" aria-label={t("markets:page.matches")}>
            {LAST_N_OPTIONS.map((n) => (
              <button
                key={n ?? "season"}
                type="button"
                className={lastN === n ? "on" : undefined}
                aria-pressed={lastN === n}
                onClick={() => setLastN(n)}
              >
                {n === null ? t("markets:page.season") : t("markets:page.lastN", { n })}
              </button>
            ))}
          </div>
        </FilterGroup>
        <span className="pt-search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            className="fld"
            type="search"
            aria-label={t(`markets:page.search.${mode}`)}
            placeholder={t(`markets:page.searchPlaceholder.${mode}`)}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </span>
      </FilterBar>

      <div className="pt-list" ref={listTop}>
        {/* Fila de la lista: cuántos y el orden (con sus dos opciones a la vista), la leyenda y, a la derecha,
            comparar, la vista y desplegar, todo en texto. */}
        <ListRow
          end={
            <span className="lrow-acts">
              {comparing.length > 0 && (
                <span className="cmpchip">
                  {comparing.length === 2
                    ? t("markets:page.comparingShort", {
                        first: rows.find((r) => r.group.key === comparing[0])!.group.name,
                        second: rows.find((r) => r.group.key === comparing[1])!.group.name,
                      })
                    : t(`markets:page.pickAnother.${mode}`, {
                        name: rows.find((r) => r.group.key === comparing[0])!.group.name,
                      })}
                  <button type="button" aria-label={t("markets:page.clear")} onClick={() => setPicked([])}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </button>
                </span>
              )}
              {mode === "team" && (
                <NextMatchdayMenu
                  leagueId={leagueId}
                  leagueCode={leagueCode}
                  available={new Set(rows.map((r) => r.group.key))}
                  picked={comparing}
                  onCompare={compareMatch}
                />
              )}
              {mode === "referee" && (
                <NextMatchdayMenu
                  mode="referee"
                  leagueId={leagueId}
                  leagueCode={leagueCode}
                  available={new Set(rows.map((r) => r.group.key))}
                  picked={rows.some((r) => r.group.key === query) ? [query] : []}
                  onCompare={(keys) => showReferee(keys[0] ?? null)}
                  rateOf={(referee) => {
                    const row = rows.find((r) => r.group.key === referee);
                    const pct = row ? pctOf(row.overall) : null;
                    return pct === null ? null : withPercent(String(pct));
                  }}
                />
              )}
              {mode === "team" && (
                <TextOptions
                  label={t("markets:page.seeIn")}
                  ariaLabel={t("markets:page.view")}
                  options={[
                    { value: "split", label: t("markets:page.viewSplit") },
                    { value: "all", label: t("markets:page.viewAllShort") },
                  ]}
                  value={viewMode}
                  onChange={setViewMode}
                />
              )}
              <button className="tlink" type="button" aria-expanded={allOpen} onClick={() => setOpenKeys(allOpen ? [] : visible.map((r) => r.group.key))}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {allOpen ? <path d="m7 15 5-5 5 5" /> : <path d="m7 9 5 5 5-5" />}
                  {allOpen ? <path d="m7 20 5-5 5 5" /> : <path d="m7 4 5 5 5-5" />}
                </svg>
                {allOpen ? t("markets:page.collapseAll") : t("markets:page.expandAll")}
              </button>
            </span>
          }
        >
          <TextOptions
            label={
              <>
                <b>{t(`markets:page.count.${mode}`, { count: visible.length })}</b> · {t("markets:page.sortedBy")}
              </>
            }
            ariaLabel={t("markets:page.sort")}
            options={[
              { value: "pct", label: "%" },
              { value: "name", label: t("markets:page.sortNameShort") },
            ]}
            value={sort}
            onChange={setSort}
          />
          <span className="pt-leg">
            <span>
              <span className="sq sq-m hit" />
              {phrases.hit}
            </span>
            <span>
              <span className="sq sq-m miss" />
              {phrases.miss}
            </span>
            <span>
              <Corner pct={75} size={14} low />
              {t("markets:page.lowSampleShort", { n: LOW_SAMPLE })}
            </span>
          </span>
        </ListRow>

        {/* Cabeceras: % y el nombre marcan el orden elegido y también ordenan. */}
        <div className="pt-cols">
          <span style={{ flex: `0 0 ${COL_W}` }} aria-sort={sort === "pct" ? "descending" : "none"}>
            <button type="button" className={sort === "pct" ? "th-sort on" : "th-sort"} onClick={() => setSort("pct")}>
              %{sort === "pct" && <span aria-hidden="true"> ▼</span>}
            </button>
          </span>
          <span style={{ flex: "1 1 260px" }} aria-sort={sort === "name" ? "ascending" : "none"}>
            <button type="button" className={sort === "name" ? "th-sort on" : "th-sort"} onClick={() => setSort("name")}>
              {t(`markets:page.column.${mode}`)}
              {sort === "name" && <span aria-hidden="true"> ▲</span>}
            </button>
          </span>
          <span style={{ flex: "1 1 340px" }}>{mode === "team" ? t("markets:page.column.total") : t("markets:page.column.totalOnly")}</span>
          <span style={{ flex: "0 0 20px" }} />
        </div>

        {loading && <LoadingView label={t("common:loading.matches")} />}
        {error && <ErrorView message={t("common:error.api", { error })} />}
        {!loading && !error && rows.length === 0 && (
          <EmptyView
            message={
              mode === "referee" && results && results.length > 0
                ? t("markets:page.noRefereeData", { season: seasonLabel })
                : t("markets:page.noMatches")
            }
          />
        )}
        {!loading && !error && rows.length > 0 && visible.length === 0 && (
          <EmptyView message={t(`markets:page.noSearchMatch.${mode}`, { query: query.trim() })} />
        )}

        {!loading &&
          !error &&
          visible.map(({ group, overall }, i) => (
            <GroupRow
              key={group.key}
              index={i}
              mode={mode}
              group={group}
              overall={overall}
              market={market}
              option={option}
              view={view}
              take={take}
              league={leagueCode}
              leaguePct={leagueRate?.pct ?? null}
              open={isOpen(group.key)}
              onToggle={() => toggleRow(group.key)}
              upcoming={mode === "referee" ? upcomingByReferee.get(group.key) : undefined}
              checked={picked.includes(group.key)}
              onCompare={() => toggle(group.key)}
              domestic={
                withDomestic
                  ? {
                      group: domesticByTeam?.get(group.teamId!) ?? null,
                      loading: (domesticApi.loading || !domesticByTeam) && !domesticApi.error,
                      error: domesticApi.error,
                    }
                  : undefined
              }
            />
          ))}

        {!loading && !error && rows.length > 0 && (
          <div className="pt-notes">
            {leagueRate && leagueRate.pct !== null && (
              <p>
                <Trans
                  i18nKey={leagueAverage !== null ? "markets:page.leagueRateAverage" : "markets:page.leagueRate"}
                  values={{
                    season: seasonLabel,
                    pct: withPercent(String(Math.round(leagueRate.pct * 100))),
                    hits: leagueRate.hits,
                    total: leagueRate.total,
                    average: leagueAverage !== null ? formatFixed(leagueAverage, 1) : "",
                    label: market.average?.label ?? "",
                  }}
                  components={{ bold: <strong /> }}
                />
              </p>
            )}
            {market.detail && <p>{t("markets:page.legend.detail", { detail: market.detail.inlineLabel })}</p>}
            {hasMissing && <p>{t("markets:page.legend.missing")}</p>}
            {market.note && <p>{market.note}</p>}
            {withoutReferee > 0 && <p>{t("markets:page.withoutReferee", { count: withoutReferee, season: seasonLabel })}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

interface DomesticState {
  /** Los partidos del equipo en su liga; null si no hay (o aun no se han pedido). */
  group: MatchGroup | null;
  loading: boolean;
  error: string | null;
}

/** Una fila por equipo (o árbitro): córner y %, escudo, nombre y últimos
 * partidos, barra del total con local y visitante; al desplegarla, sus
 * partidos (frontend/DESIGN.md §4, «Fila de equipo en Porcentajes»). */
function GroupRow({
  index,
  mode,
  group,
  overall,
  market,
  option,
  view,
  take,
  league,
  leaguePct,
  open,
  onToggle,
  checked,
  onCompare,
  domestic,
  upcoming,
}: {
  index: number;
  mode: Mode;
  group: MatchGroup;
  overall: HitRate;
  market: MarketDef;
  option: MarketOption;
  view: ViewMode;
  take: (views: TeamMatchView[]) => TeamMatchView[];
  league: string;
  leaguePct: number | null;
  open: boolean;
  onToggle: () => void;
  checked: boolean;
  onCompare: () => void;
  domestic?: DomesticState;
  /** Por árbitro: sus próximos partidos ya designados. */
  upcoming?: Match[];
}) {
  const { t } = useTranslation();
  const all = take(group.all);
  const avg = market.average ? average(all, market.average.value) : null;
  const pct = pctOf(overall);
  const home = hitRate(take(group.home), option);
  const away = hitRate(take(group.away), option);
  const recent = all.slice(0, 12).reverse();
  const formHits = recent.filter((v) => option.hit(v) === true).length;
  const formMiss = recent.filter((v) => option.hit(v) === false).length;
  const delay = (base: number) => `${(base + index * 0.04).toFixed(2)}s`;

  return (
    <div id={`eq-${group.key}`} className="pt-team">
      <button className="trow" type="button" aria-expanded={open} onClick={onToggle}>
        <span className="pt-c1" style={{ flex: `0 0 ${COL_W}` }}>
          {pct !== null ? (
            <>
              <Corner pct={pct} size={44} low={overall.total < LOW_SAMPLE} delay={delay(0.15)} />
              <span className="num cond pt-pct">
                {pct}
                <span> %</span>
              </span>
            </>
          ) : (
            <span className="pt-none">—</span>
          )}
        </span>
        <span className="pt-c2">
          {group.teamId !== null && <Crest team={group.name} league={league} size={32} />}
          <span className="pt-who">
            <span className="pt-name">{group.name}</span>
            {recent.length > 0 && (
              <span
                className="pt-form"
                role="img"
                aria-label={t("markets:page.formLabel", { count: recent.length, hits: formHits, misses: formMiss })}
              >
                {recent.map((v) => {
                  const hit = option.hit(v);
                  return <span key={v.match.id} className={hit === null ? "sq sq-u" : hit ? "sq hit" : "sq miss"} />;
                })}
              </span>
            )}
            {avg !== null && market.average && (
              <span className="num pt-avg">{t("markets:page.average", { value: formatFixed(avg, 1), label: market.average.label })}</span>
            )}
            {mode === "referee" && overall.total > 0 && <IntervalNote rate={overall} leaguePct={leaguePct} />}
          </span>
        </span>
        <span className="pt-c3">
          {pct !== null ? (
            <span className="pt-tot">
              <HitBar pct={pct} size="big" height={24} delay={delay(0.35)} />
              <span className="num pt-ratio">
                {overall.hits}/{overall.total}
              </span>
            </span>
          ) : (
            <span className="pt-none">{overall.missing > 0 ? t("markets:page.noData") : t("markets:page.noMatchesShort")}</span>
          )}
          {mode === "team" && (
            <span className="num pt-lv">
              <span>
                {t("markets:page.home")} <strong>{pctOf(home) !== null ? withPercent(String(pctOf(home))) : "—"}</strong> · {home.hits}/{home.total}
              </span>
              <span>
                {t("markets:page.away")} <strong>{pctOf(away) !== null ? withPercent(String(pctOf(away))) : "—"}</strong> · {away.hits}/{away.total}
              </span>
            </span>
          )}
        </span>
        <span className="pt-c4">
          <svg className="chev" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>

      {open && (
        <div className="pt-open">
          <GroupMatches group={group} market={market} option={option} view={view} take={take} upcoming={upcoming} />
          {domestic && <DomesticMatches state={domestic} market={market} option={option} view={view} take={take} />}
          <label className="pt-cmp">
            <input type="checkbox" checked={checked} onChange={onCompare} /> {t("markets:page.compare")}
          </label>
        </div>
      )}
    </div>
  );
}

/** Intervalo del 95 % (Wilson) del porcentaje de un árbitro y, solo si queda
 * entero por encima o por debajo de la media de la liga, la marca de que se
 * separa de ella. Con sucesos raros (rojas) y ~20 partidos por
 * temporada, la mayoría no se separa: así no se lee ruido como tendencia. */
function IntervalNote({ rate, leaguePct }: { rate: HitRate; leaguePct: number | null }) {
  const { t } = useTranslation();
  const low = wilsonLower(rate.hits, rate.total);
  const high = wilsonUpper(rate.hits, rate.total);
  const pct = (x: number) => withPercent(String(Math.round(x * 100)));
  const side = leaguePct === null ? null : low > leaguePct ? "above" : high < leaguePct ? "below" : null;
  return (
    <span className="pt-avg">
      {t("markets:page.interval", { low: pct(low), high: pct(high) })}
      {side && (
        <>
          {" · "}
          <strong>{t(`markets:page.vsLeague.${side}`, { pct: pct(leaguePct!) })}</strong>
        </>
      )}
    </span>
  );
}

/** Los partidos de una fila: local y visitante, o todos juntos (con los
 * próximos, `upcoming`, delante). */
function GroupMatches({
  group,
  market,
  option,
  view,
  take,
  upcoming,
}: {
  group: MatchGroup;
  market: MarketDef;
  option: MarketOption;
  view: ViewMode;
  take: (views: TeamMatchView[]) => TeamMatchView[];
  upcoming?: Match[];
}) {
  const { t } = useTranslation();
  const basis = market.detail ? "480px" : "340px";
  if (view === "all") {
    const views = take(group.all);
    const rate = hitRate(views, option);
    return (
      <div className="pt-col" style={{ flex: "1 1 100%" }}>
        <h3 className="pt-colh pt-colh-all">
          <span>{t("markets:page.viewAll")}</span>
          <span className="num">
            {rate.hits}/{rate.total}
          </span>
        </h3>
        {upcoming && <UpcomingRows matches={upcoming} market={market} />}
        <MatchList views={views} market={market} option={option} teamId={group.teamId} />
      </div>
    );
  }
  return (
    <>
      <MatchColumn title={t("markets:page.home")} views={take(group.home)} market={market} option={option} teamId={group.teamId} basis={basis} />
      <MatchColumn title={t("markets:page.away")} views={take(group.away)} market={market} option={option} teamId={group.teamId} basis={basis} />
    </>
  );
}

/** Champions: el mismo mercado en la liga del equipo, plegado al principio. */
function DomesticMatches({
  state,
  market,
  option,
  view,
  take,
}: {
  state: DomesticState;
  market: MarketDef;
  option: MarketOption;
  view: ViewMode;
  take: (views: TeamMatchView[]) => TeamMatchView[];
}) {
  const { t } = useTranslation();
  const { group } = state;
  const league = group?.all[0]?.match.league_code;
  const avg = group && market.average ? average(take(group.all), market.average.value) : null;
  const rate = group ? hitRate(take(group.all), option) : null;
  const pct = rate ? pctOf(rate) : null;
  return (
    <details className="pt-dom">
      <summary>
        {league ? t("markets:page.domestic.titleLeague", { league: leagueName(league) }) : t("markets:page.domestic.title")}
      </summary>
      {state.error ? (
        <p className="pt-dom-note">{t("markets:page.domestic.error", { error: state.error })}</p>
      ) : state.loading ? (
        <p className="pt-dom-note">{t("markets:page.domestic.loading")}</p>
      ) : !group ? (
        <p className="pt-dom-note">{t("markets:page.domestic.none")}</p>
      ) : (
        <>
          <div className="pt-dom-total">
            <span>{t("markets:page.domestic.total", { league: leagueName(league!) })}</span>
            {pct !== null && rate && (
              <span className="pt-tot">
                <HitBar pct={pct} size="small" height={16} />
                <span className="num pt-ratio">
                  {rate.hits}/{rate.total}
                </span>
              </span>
            )}
            {avg !== null && market.average && (
              <span className="num pt-avg">{t("markets:page.average", { value: formatFixed(avg, 1), label: market.average.label })}</span>
            )}
          </div>
          <div className="pt-open pt-open-in">
            <GroupMatches group={group} market={market} option={option} view={view} take={take} />
          </div>
        </>
      )}
    </details>
  );
}

function MatchColumn({
  title,
  views,
  market,
  option,
  teamId,
  basis,
}: {
  title: string;
  views: TeamMatchView[];
  market: MarketDef;
  option: MarketOption;
  teamId: number | null;
  basis: string;
}) {
  const rate = hitRate(views, option);
  const pct = pctOf(rate);
  return (
    <div className="pt-col" style={{ flex: `1 1 ${basis}` }}>
      <h3 className="pt-colh">
        <span>{title}</span>
        {pct !== null ? <HitBar pct={pct} size="small" height={16} /> : <span />}
        <span className="num pt-colr">
          {rate.hits}/{rate.total}
        </span>
      </h3>
      <MatchList views={views} market={market} option={option} teamId={teamId} />
    </div>
  );
}

const MINE: CSSProperties = { color: "var(--muted)", fontWeight: 500 };
const OTHER: CSSProperties = { fontWeight: 600 };

/** Partidos uno a uno: fondo verde/rojo suave y «Sí/No» según se cumplió lo
 * elegido; el propio equipo, atenuado. Con cifra propia del mercado (córners,
 * tarjetas...), su total grande y el reparto local–visitante. */
function MatchList({
  views,
  market,
  option,
  teamId,
}: {
  views: TeamMatchView[];
  market: MarketDef;
  option: MarketOption;
  teamId: number | null;
}) {
  const { t } = useTranslation();
  if (views.length === 0) {
    return <p className="pt-empty">{t("markets:page.noMatchesList")}</p>;
  }
  return (
    <>
      {views.map((v) => {
        const { match } = v;
        const hit = option.hit(v);
        const detail = market.detail?.value(match) ?? null;
        const total = detail ? detailTotal(detail) : null;
        const cls = ["mrow", market.detail ? "mrow-c" : "", hit === null ? "" : hit ? "y" : "n"].filter(Boolean).join(" ");
        return (
          <div key={match.id} className={cls}>
            <span className={hit === null ? "sq sq-m sq-u" : hit ? "sq sq-m hit" : "sq sq-m miss"} />
            <span className="num pt-date">{formatMatchDate(match.date)}</span>
            <span className="pt-mh">
              <span className="pt-mn" style={match.home_team_id === teamId ? MINE : OTHER}>
                <TeamLabel name={match.home_team} />
              </span>
              <Crest team={match.home_team} league={match.league_code} size={20} />
            </span>
            <Link to={matchPath(match.id)} className={market.detail ? "num sc-small pt-score" : "num sc-big pt-score"}>
              {match.home_goals}–{match.away_goals}
            </Link>
            <span className="pt-ma">
              <Crest team={match.away_team} league={match.league_code} size={20} />
              <span className="pt-mn" style={match.away_team_id === teamId ? MINE : OTHER}>
                <TeamLabel name={match.away_team} />
              </span>
            </span>
            {market.detail && (
              <span className="num cc" title={market.detail.label}>
                {detail ? (
                  <>
                    {total !== null && (
                      <span className="cond" style={{ fontSize: 20 }}>
                        {total}
                      </span>
                    )}
                    <span style={{ fontSize: 12, color: "var(--muted)" }}>
                      <Detail value={detail} />
                    </span>
                  </>
                ) : (
                  "—"
                )}
              </span>
            )}
            <span className="yn">{hit === null ? "—" : hit ? t("markets:page.yes") : t("markets:page.no")}</span>
          </div>
        );
      })}
    </>
  );
}

/** Partidos por jugar ya designados (por árbitro): como los jugados, pero en
 * gris y sin datos; en el marcador, la hora, con el enlace a su ficha. */
function UpcomingRows({ matches, market }: { matches: Match[]; market: MarketDef }) {
  const { t } = useTranslation();
  return (
    <>
      {matches.map((match) => (
        <div key={match.id} className={market.detail ? "mrow mrow-c p" : "mrow p"} title={t("markets:page.upcomingTitle")}>
          <span className="sq sq-m sq-u" />
          <span className="num pt-date">{formatMatchDate(match.date)}</span>
          <span className="pt-mh">
            <span className="pt-mn" style={OTHER}>
              <TeamLabel name={match.home_team} />
            </span>
            <Crest team={match.home_team} league={match.league_code} size={20} />
          </span>
          <Link to={matchPath(match.id)} className="num sc-small pt-score">
            {formatCardTime(match.date) ?? "–"}
          </Link>
          <span className="pt-ma">
            <Crest team={match.away_team} league={match.league_code} size={20} />
            <span className="pt-mn" style={OTHER}>
              <TeamLabel name={match.away_team} />
            </span>
          </span>
          {market.detail && <span className="num cc">—</span>}
          <span className="yn">—</span>
        </div>
      ))}
    </>
  );
}

/** Total de la cifra de un partido (local + visitante), si las dos son números. */
function detailTotal(value: DetailValue): number | null {
  const home = Number(value.home);
  const away = Number(value.away);
  return Number.isFinite(home) && Number.isFinite(away) && value.home !== "" && value.away !== "" ? home + away : null;
}

function RedCards({ count }: { count?: number }) {
  const { t } = useTranslation();
  if (!count) return null;
  return (
    <span className="red-card" title={t("markets:page.redCards", { count })}>
      {count > 1 ? count : ""}
    </span>
  );
}

function Detail({ value }: { value: DetailValue }) {
  return (
    <>
      {value.home}
      <RedCards count={value.homeRed} />–{value.away}
      <RedCards count={value.awayRed} />
    </>
  );
}

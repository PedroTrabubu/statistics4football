import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { getLeagues, getLeagueSeasonStats, getLeagueSeasons } from "../api/client";
import type { FormResult, SplitStats, TeamSeasonStats } from "../api/types";
import { LeagueSwitch } from "../components/LeagueSwitch";
import { PageHero } from "../components/PageHero";
import { Crest } from "../components/s4f/Crest";
import { ErrorView, LoadingView } from "../components/StatusView";
import { formatFixed, formatPct, formatSeason } from "../lib/format";
import { defaultLeagueCode, leagueName, parseLeagueParam, useSelectedLeagueCode } from "../lib/leagues";
import { QUERY } from "../lib/routes";
import { compareStandings } from "../lib/standings";
import { useApi } from "../lib/useApi";
import { leagueZones, zoneLabel, zoneOf, type ZoneKey } from "../lib/zones";
import "../styles/s4f-clas.css";

type SplitKey = "overall" | "home" | "away" | "last5";

const SPLITS: SplitKey[] = ["overall", "home", "away", "last5"];

function splitOf(team: TeamSeasonStats, split: SplitKey): SplitStats {
  return team[split];
}

type SortDir = "asc" | "desc";

type ColumnGroup = "General" | "Goles" | "Descanso" | "Corners" | "Tarjetas";

/** `label` y `title`: claves de sus textos (standings:column). */
interface Column {
  key: string;
  group: ColumnGroup;
  label: string;
  title: string;
  value: (s: SplitStats) => number | null;
  render: (s: SplitStats) => ReactNode;
  /** Se pinta en gris cuando la muestra es pequena. */
  lowSampleAware?: boolean;
  /** Entra en el mapa de calor (porcentajes y medias, no conteos). */
  heat?: boolean;
  /** Los puntos, en negrita. */
  pts?: boolean;
}

type ValueFn = (s: SplitStats) => number | null;

const pctColumn = (group: ColumnGroup, key: string, label: string, title: string, value: ValueFn): Column => ({
  key,
  group,
  label,
  title,
  value,
  render: (s) => formatPct(value(s)),
  lowSampleAware: true,
  heat: true,
});

const avgColumn = (group: ColumnGroup, key: string, label: string, title: string, value: ValueFn, digits = 1): Column => ({
  key,
  group,
  label,
  title,
  value,
  render: (s) => {
    const x = value(s);
    return x != null ? formatFixed(x, digits) : "—";
  },
  lowSampleAware: true,
  heat: true,
});

const countColumn = (key: string, label: string, title: string, value: (s: SplitStats) => number): Column => ({
  key,
  group: "General",
  label,
  title,
  value,
  render: value,
});

const COLUMNS: Column[] = [
  { ...countColumn("pj", "standings:column.played.label", "standings:column.played.title", (s) => s.matches_played), lowSampleAware: true },
  countColumn("g", "standings:column.won.label", "standings:column.won.title", (s) => s.wins),
  countColumn("e", "standings:column.drawn.label", "standings:column.drawn.title", (s) => s.draws),
  countColumn("p", "standings:column.lost.label", "standings:column.lost.title", (s) => s.losses),
  countColumn("gf", "standings:column.goalsFor.label", "standings:column.goalsFor.title", (s) => s.goals_for),
  countColumn("gc", "standings:column.goalsAgainst.label", "standings:column.goalsAgainst.title", (s) => s.goals_against),
  {
    ...countColumn("dg", "standings:column.goalDifference.label", "standings:column.goalDifference.title", (s) => s.goals_for - s.goals_against),
    render: (s) => {
      const dg = s.goals_for - s.goals_against;
      return dg > 0 ? `+${dg}` : dg < 0 ? `−${Math.abs(dg)}` : "0";
    },
  },
  { ...countColumn("pts", "standings:column.points.label", "standings:column.points.title", (s) => s.points), pts: true },
  avgColumn("General", "ppg", "standings:column.pointsPerGame.label", "standings:column.pointsPerGame.title", (s) => s.points_per_game, 2),
  avgColumn("Goles", "gfa", "standings:column.goalsForPerGame.label", "standings:column.goalsForPerGame.title", (s) => s.goals_for_avg, 2),
  avgColumn("Goles", "gca", "standings:column.goalsAgainstPerGame.label", "standings:column.goalsAgainstPerGame.title", (s) => s.goals_against_avg, 2),
  pctColumn("Goles", "o15", "standings:column.over15.label", "standings:column.over15.title", (s) => s.over_1_5_pct),
  pctColumn("Goles", "o25", "standings:column.over25.label", "standings:column.over25.title", (s) => s.over_2_5_pct),
  pctColumn("Goles", "o35", "standings:column.over35.label", "standings:column.over35.title", (s) => s.over_3_5_pct),
  pctColumn("Goles", "btts", "standings:column.btts.label", "standings:column.btts.title", (s) => s.btts_pct),
  pctColumn("Goles", "cs", "standings:column.cleanSheet.label", "standings:column.cleanSheet.title", (s) => s.clean_sheet_pct),
  pctColumn("Goles", "fts", "standings:column.failedToScore.label", "standings:column.failedToScore.title", (s) => s.failed_to_score_pct),
  pctColumn("Descanso", "ht05", "standings:column.htOver05.label", "standings:column.htOver05.title", (s) => s.ht_over_0_5_pct),
  pctColumn("Descanso", "htw", "standings:column.htWin.label", "standings:column.htWin.title", (s) => s.ht_win_pct),
  avgColumn("Corners", "cf", "standings:column.cornersFor.label", "standings:column.cornersFor.title", (s) => s.corners_for_avg),
  avgColumn("Corners", "cc", "standings:column.cornersAgainst.label", "standings:column.cornersAgainst.title", (s) => s.corners_against_avg),
  avgColumn("Tarjetas", "yf", "standings:column.yellowFor.label", "standings:column.yellowFor.title", (s) => s.yellow_for_avg),
  avgColumn("Tarjetas", "ya", "standings:column.yellowAgainst.label", "standings:column.yellowAgainst.title", (s) => s.yellow_against_avg),
];

/** Grupos consecutivos de esas columnas para la fila superior de la cabecera. */
function columnGroups(columns: Column[]) {
  return columns.reduce<{ group: ColumnGroup; span: number }[]>((acc, col) => {
    const last = acc[acc.length - 1];
    if (last?.group === col.group) last.span += 1;
    else acc.push({ group: col.group, span: 1 });
    return acc;
  }, []);
}

/** Clave del rotulo de cada grupo de columnas. */
const GROUP_LABEL: Record<ColumnGroup, string> = {
  General: "standings:group.general",
  Goles: "standings:group.goals",
  Descanso: "standings:group.halfTime",
  Corners: "standings:group.corners",
  Tarjetas: "standings:group.cards",
};

/** Una vista cada vez: cada una cabe en el ancho de la pagina. */
type View = "clasificacion" | "goles" | "corners";
const VIEWS: { key: View; label: string; groups: ColumnGroup[]; sort: string }[] = [
  { key: "clasificacion", label: "standings:view.standings", groups: ["General"], sort: "pts" },
  { key: "goles", label: "standings:view.goals", groups: ["Goles", "Descanso"], sort: "o25" },
  { key: "corners", label: "standings:view.corners", groups: ["Corners", "Tarjetas"], sort: "cf" },
];
const VIEW_KEY = "season-stats-view";
const FORM_KEY = "season-stats-form";

/** Lo elegido la ultima vez en este navegador (vista, racha). */
function stored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return allowed.includes(value as T) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // sin almacenamiento: solo para esta visita
  }
}

const MIN_MATCHES_OPTIONS = [0, 3, 5, 10];
const LOW_SAMPLE = 5;
/** Tonos del mapa de calor (opacidad del verde de la web), del valor más bajo al más alto. */
const HEAT_MIN = 0.04;
const HEAT_SPAN = 0.36;
const heatBg = (alpha: number) => `color-mix(in srgb, var(--heat) ${Math.round(alpha * 100)}%, transparent)`;

/** Claves de la letra y del texto de cada resultado (standings:form). */
const FORM_KEYS: Record<FormResult, string> = { W: "win", D: "draw", L: "loss" };

/** Clasificación y estadísticas (frontend/DESIGN.md §5): cabecera con cómo está
 * la liga (líder, último de Champions, primero en descenso); vistas,
 * Total/Local/Visitante/Últimos 5, mínimo de partidos, mapa de calor y racha;
 * tabla propia con zonas, orden por columna y # = puesto real. */
export function SeasonStatsPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const leagueFromUrl = searchParams.get(QUERY.league);

  const [season, setSeason] = useState<string | undefined>(undefined);
  const [split, setSplit] = useState<SplitKey>("overall");
  const [view, setViewState] = useState<View>(() => stored(VIEW_KEY, VIEWS.map((v) => v.key), "clasificacion"));
  const viewDef = VIEWS.find((v) => v.key === view)!;
  const [sort, setSort] = useState<{ key: string; dir: SortDir }>({ key: viewDef.sort, dir: "desc" });
  function setView(next: View) {
    setViewState(next);
    store(VIEW_KEY, next);
    // Al cambiar de vista, se ordena por su columna principal.
    setSort({ key: VIEWS.find((v) => v.key === next)!.sort, dir: "desc" });
  }
  const [showForm, setShowFormState] = useState(() => stored(FORM_KEY, ["si", "no"], "si") === "si");
  function setShowForm(next: boolean) {
    setShowFormState(next);
    store(FORM_KEY, next ? "si" : "no");
  }
  const shown = COLUMNS.filter((c) => viewDef.groups.includes(c.group));
  const shownGroups = columnGroups(shown);
  const [minMatches, setMinMatches] = useState(0);
  const [heatmap, setHeatmap] = useState(true);

  const { data: leagues } = useApi(() => getLeagues(), []);

  // Sin "todas las ligas" en esta pagina: si venia de "Todas", la del idioma.
  const [selectedCode, setLeagueCode] = useSelectedLeagueCode();
  const leagueCode = selectedCode ?? defaultLeagueCode();
  const leagueId = leagues?.find((l) => l.code === leagueCode)?.id;

  // Enlace desde la ficha de partido (?league=laliga): preselecciona esa liga.
  useEffect(() => {
    const fromUrl = leagues ? parseLeagueParam(leagueFromUrl, leagues) : undefined;
    if (fromUrl) setLeagueCode(fromUrl);
  }, [leagues, leagueFromUrl, setLeagueCode]);

  const { data: seasons } = useApi(() => (leagueId !== undefined ? getLeagueSeasons(leagueId) : Promise.resolve([])), [leagueId]);

  useEffect(() => {
    setSeason(undefined);
  }, [leagueId]);

  const effectiveSeason = season ?? seasons?.[0];

  const {
    data: teams,
    loading,
    error,
  } = useApi(
    () => (leagueId !== undefined ? getLeagueSeasonStats(leagueId, effectiveSeason) : Promise.resolve([])),
    [leagueId, effectiveSeason],
  );

  // Posicion real en la clasificacion, independiente de la columna por la que se ordene
  // y del filtro de partidos minimos.
  const standings = teams ? [...teams].sort((a, b) => compareStandings(splitOf(a, split), splitOf(b, split))) : null;
  const position = new Map(standings?.map((team, i) => [team.team_id, i + 1]));

  const visible = standings?.filter((team) => splitOf(team, split).matches_played >= minMatches) ?? null;
  const hiddenCount = (standings?.length ?? 0) - (visible?.length ?? 0);

  const sortColumn = COLUMNS.find((c) => c.key === sort.key);
  const sorted =
    visible && sortColumn
      ? [...visible].sort((a, b) => {
          const va = sortColumn.value(splitOf(a, split));
          const vb = sortColumn.value(splitOf(b, split));
          // Sin dato siempre al final, sea cual sea la direccion.
          if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
          return sort.dir === "desc" ? vb - va : va - vb;
        })
      : visible;

  // Primer clic: mayor a menor; segundo clic en la misma columna: menor a mayor.
  function toggleSort(key: string) {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
  }

  const isLowSample = (s: SplitStats) => s.matches_played > 0 && s.matches_played < LOW_SAMPLE;

  // Rango de cada columna entre los equipos visibles con muestra suficiente:
  // el mas alto se pinta mas intenso, el mas bajo casi sin color.
  const heatRange = new Map<string, { min: number; max: number }>();
  if (heatmap && sorted) {
    for (const col of COLUMNS.filter((c) => c.heat)) {
      const values = sorted
        .map((team) => splitOf(team, split))
        .filter((s) => !isLowSample(s))
        .map(col.value)
        .filter((v): v is number => v !== null);
      if (values.length > 1) heatRange.set(col.key, { min: Math.min(...values), max: Math.max(...values) });
    }
  }

  function heatStyle(col: Column, s: SplitStats): CSSProperties | undefined {
    const range = heatRange.get(col.key);
    const value = col.value(s);
    if (!col.heat || !range || value === null || range.max === range.min || isLowSample(s)) return undefined;
    return { background: heatBg(HEAT_MIN + ((value - range.min) / (range.max - range.min)) * HEAT_SPAN) };
  }

  const noCornersYet = sorted !== null && sorted.length > 0 && sorted.every((team) => splitOf(team, split).matches_with_corners === 0);
  const seasonLabel = effectiveSeason ? formatSeason(effectiveSeason) : "";
  const teamsCount = standings?.length ?? 0;
  const zones = leagueZones(leagueCode, teamsCount);

  // Columnas: #, equipo, las de la vista (las de rótulo largo, más anchas) y la racha.
  // Con muchas columnas (Goles y descanso), los anchos fijos del mockup no caben
  // en la página: columnas flexibles y la cabecera en dos líneas.
  const wide = shown.length > 9;
  const colW = view === "clasificacion" ? "64px" : "84px";
  const gtc = wide
    ? `48px minmax(150px, 1.4fr)${" minmax(0, 1fr)".repeat(shown.length)}${showForm ? " 140px" : ""}`
    : `48px minmax(180px, 1fr)${shown.map((c) => ` ${t(c.label).length > 6 ? "104px" : colW}`).join("")}${showForm ? " 150px" : ""}`;
  const grid: CSSProperties = { gridTemplateColumns: gtc };
  const groupStart = (i: number) => i > 0 && shown[i - 1].group !== shown[i].group;
  const formTitle = (r: FormResult) => t(`standings:form.${FORM_KEYS[r]}.title`);

  return (
    <div>
      <PageHero
        eyebrow={<HeroKicker league={leagueCode} season={seasonLabel} teams={teams} />}
        title={t("standings:title")}
        lead={t("standings:leadShort")}
        bare
        aside={teams && teams.length > 0 ? <HeroFigures league={leagueCode} teams={teams} /> : undefined}
      />

      <LeagueSwitch
        leagues={leagues}
        value={leagueCode}
        onChange={(code) => code && setLeagueCode(code)}
        aside={
          seasons && seasons.length > 0 ? (
            <label style={{ display: "inline-flex", alignItems: "center", gap: 10, fontSize: 14, fontWeight: 600 }}>
              {t("matches:browser.season")}
              <select className="fld" style={{ minHeight: 40 }} value={effectiveSeason ?? ""} onChange={(e) => setSeason(e.target.value)}>
                {seasons.map((s, i) => (
                  <option key={s} value={s}>
                    {i === 0 ? t("standings:seasonCurrent", { season: formatSeason(s) }) : formatSeason(s)}
                  </option>
                ))}
              </select>
            </label>
          ) : undefined
        }
      />

      <div aria-hidden="true" style={{ height: 20 }} />
      <div className="vbar">
        <div className="vtabs" role="tablist" aria-label={t("standings:viewsLabel")}>
          {VIEWS.map((v) => (
            <button key={v.key} className={view === v.key ? "vtab on" : "vtab"} type="button" role="tab" aria-selected={view === v.key} onClick={() => setView(v.key)}>
              {t(v.label)}
            </button>
          ))}
        </div>
        <div className="dseg" role="group" aria-label={t("standings:splitLabel")}>
          {SPLITS.map((key) => (
            <button key={key} className={split === key ? "on" : undefined} type="button" aria-pressed={split === key} onClick={() => setSplit(key)}>
              {t(`standings:split.${key}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="ctl ctl-row">
        <span className="ctl-l">{t("standings:minMatches")}</span>
        <div className="dseg" role="group" aria-label={t("standings:minMatchesLabel")}>
          {MIN_MATCHES_OPTIONS.map((n) => (
            <button key={n} className={minMatches === n ? "on" : undefined} type="button" aria-pressed={minMatches === n} onClick={() => setMinMatches(n)}>
              {n === 0 ? t("standings:minMatchesAll") : n}
            </button>
          ))}
        </div>
        <button className={heatmap ? "tg on" : "tg"} type="button" aria-pressed={heatmap} onClick={() => setHeatmap(!heatmap)}>
          <i aria-hidden="true" />
          {t("standings:heatmap")}
        </button>
        <button className={showForm ? "tg on" : "tg"} type="button" aria-pressed={showForm} onClick={() => setShowForm(!showForm)}>
          <i aria-hidden="true" />
          {t("standings:form.column")}
        </button>
      </div>

      {noCornersYet && (
        <p className="f-note" style={{ marginTop: 18, maxWidth: 900 }}>
          {effectiveSeason ? t("standings:noCorners", { season: seasonLabel }) : t("standings:noCornersSelected")}
        </p>
      )}

      {loading && <LoadingView label={t("standings:loading")} />}
      {error && <ErrorView message={t("common:error.api", { error })} />}

      {!loading && !error && sorted && sortColumn && (
        <>
          <div className="ct-line">
            <span>
              <b className="num">{sorted.length}</b> {t("standings:countSorted", { count: sorted.length })} <b>{lowerFirst(t(sortColumn.title))}</b>{" "}
              <span className="f-note">({t(sort.dir === "desc" ? "standings:sortDesc" : "standings:sortAsc")})</span>
            </span>
            <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "6px 18px" }}>
              {heatmap && (
                <span className="hl">
                  {t("standings:heatLess")}{" "}
                  <span aria-hidden="true">
                    {[0, 0.25, 0.5, 0.75, 1].map((x) => (
                      <i key={x} style={{ background: heatBg(HEAT_MIN + x * HEAT_SPAN) }} />
                    ))}
                  </span>{" "}
                  {t("standings:heatMore")}
                </span>
              )}
              <span className="hl">
                {(["W", "D", "L"] as const).map((r) => (
                  <i key={r} className={`rq ${r}`} style={{ animation: "none" }}>
                    {t(`standings:form.${FORM_KEYS[r]}.letter`)}
                  </i>
                ))}{" "}
                {t("standings:formLegend")}
              </span>
            </span>
          </div>

          <div className={wide ? "ct wide" : "ct"} role="table" aria-label={t("standings:tableLabel", { league: leagueName(leagueCode), season: seasonLabel })}>
            {shownGroups.length > 1 && (
              <div className="ct-g" style={grid} aria-hidden="true">
                <span className="cc" style={{ gridColumn: "span 2" }} />
                {shownGroups.map(({ group, span }, i) => (
                  <span key={group} className={i > 0 ? "cc gs" : "cc"} style={{ gridColumn: `span ${span}` }}>
                    {t(GROUP_LABEL[group])}
                  </span>
                ))}
                {showForm && <span className="cc gs" />}
              </div>
            )}
            <div className="ct-h" style={grid} role="row">
              <span className="cc ct-pos" role="columnheader" title={t("standings:posTitle")}>
                #
              </span>
              <span className="cc ct-tm" role="columnheader">
                {t("standings:team")}
              </span>
              {shown.map((col, i) => {
                const active = sort.key === col.key;
                return (
                  <span
                    key={col.key}
                    className={`cc${active ? " on" : ""}${groupStart(i) ? " gs" : ""}`}
                    role="columnheader"
                    aria-sort={active ? (sort.dir === "desc" ? "descending" : "ascending") : "none"}
                  >
                    <button type="button" title={t(col.title)} onClick={() => toggleSort(col.key)}>
                      {t(col.label)}
                      <span className="ct-ar" aria-hidden="true">
                        {active ? (sort.dir === "desc" ? "▼" : "▲") : ""}
                      </span>
                    </button>
                  </span>
                );
              })}
              {showForm && (
                <span className="cc ct-fm" role="columnheader" title={t("standings:form.columnTitle")}>
                  {t("standings:form.column")}
                </span>
              )}
            </div>
            {sorted.map((team) => {
              const s = splitOf(team, split);
              const low = isLowSample(s);
              const pos = position.get(team.team_id)!;
              const zone: ZoneKey | null = split === "overall" ? zoneOf(leagueCode, pos, teamsCount) : null;
              return (
                <div key={team.team_id} className="ct-r" style={grid} role="row">
                  <span className={`cc ct-pos${zone ? ` z z-${zone}` : ""}`} role="cell" title={zone ? zoneLabel(zone) : undefined}>
                    {pos}
                  </span>
                  <span className="cc ct-tm" role="cell" title={team.team_name}>
                    <Crest team={team.team_name} league={leagueCode} size={24} />
                    <span>{team.team_name}</span>
                  </span>
                  {shown.map((col, i) => (
                    <span
                      key={col.key}
                      className={`cc${sort.key === col.key ? " on" : ""}${col.pts ? " pts" : ""}${col.lowSampleAware && low ? " low" : ""}${groupStart(i) ? " gs" : ""}`}
                      role="cell"
                      style={heatStyle(col, s)}
                    >
                      {col.render(s)}
                    </span>
                  ))}
                  {showForm && (
                    <span className="cc ct-fm" role="cell" aria-label={t("standings:form.label", { results: team.form.map(formTitle).join(", ") })}>
                      {team.form.length === 0 ? (
                        <span className="f-note">—</span>
                      ) : (
                        team.form.map((r, k) => (
                          <span key={k} className={`rq ${r}`} title={formTitle(r)} style={{ animationDelay: `${k * 40}ms` }}>
                            {t(`standings:form.${FORM_KEYS[r]}.letter`)}
                          </span>
                        ))
                      )}
                    </span>
                  )}
                </div>
              );
            })}
            {sorted.length === 0 && (
              <p className="ct-empty">{standings?.length === 0 ? t("standings:empty") : t("standings:emptyFiltered", { n: minMatches })}</p>
            )}
          </div>

          {sorted.length > 0 && (
            <p className="f-note" style={{ marginTop: 16, maxWidth: 980 }}>
              {t("standings:legend", { n: LOW_SAMPLE })}
              {hiddenCount > 0 && ` ${t("standings:hidden", { count: hiddenCount, n: minMatches })}`}
            </p>
          )}
          {zones.length > 0 && (
            <p className="zl" style={{ marginTop: 8 }}>
              {t("standings:zonesLead")}{" "}
              {zones.map((z) => (
                <span key={z.key} className={`z-${z.key}`}>
                  <i aria-hidden="true" />
                  {zoneLabel(z.key)}
                </span>
              ))}{" "}
              · {t("standings:zonesNote", { league: leagueName(leagueCode) })}
            </p>
          )}
        </>
      )}
    </div>
  );
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Partidos jugados por el que más lleva y si la temporada ya terminó (todos
 * con todos, ida y vuelta). */
function seasonProgress(teams: TeamSeasonStats[]) {
  const played = Math.max(0, ...teams.map((team) => team.overall.matches_played));
  const done = teams.length > 1 && teams.every((team) => team.overall.matches_played === (teams.length - 1) * 2);
  return { played, done };
}

/** «LaLiga · Temporada 26/27 · tras 13 jornadas». */
function HeroKicker({ league, season, teams }: { league: string; season: string; teams: TeamSeasonStats[] | null }) {
  const { t } = useTranslation();
  const parts = [leagueName(league), season && t("standings:kickerSeason", { season })];
  if (teams && teams.length > 0) {
    const { played, done } = seasonProgress(teams);
    parts.push(done ? t("standings:kickerDone") : t("standings:kickerPlayed", { count: played }));
  }
  return <>{parts.filter(Boolean).join(" · ")}</>;
}

/** Cómo está la liga en la tabla Total: el líder, el último puesto de la primera
 * zona (Champions o ascenso directo) y el primero en descenso, cada uno con su
 * distancia al siguiente. */
function HeroFigures({ league, teams }: { league: string; teams: TeamSeasonStats[] }) {
  const { t } = useTranslation();
  const table = [...teams].sort((a, b) => compareStandings(a.overall, b.overall) || a.team_name.localeCompare(b.team_name));
  const zones = leagueZones(league, table.length);
  const { done } = seasonProgress(teams);
  const pts = (i: number) => table[i]?.overall.points ?? 0;
  const gap = (a: number, b: number) => Math.abs(pts(a) - pts(b));
  const points = (n: number) => t("standings:hero.points", { count: n });
  const figs: { zone: ZoneKey | null; i: number; sub: string; title: string }[] = [];
  if (table.length > 1) {
    const level = gap(0, 1) === 0;
    figs.push({
      zone: zoneOf(league, 1, table.length),
      i: 0,
      sub: t(level ? "standings:hero.leaderLevel" : "standings:hero.leader", { gap: points(gap(0, 1)) }),
      title: done
        ? t(level ? "standings:hero.championLevel" : "standings:hero.champion", { team: table[1].team_name, gap: points(gap(0, 1)) })
        : t(level ? "standings:hero.leaderLevelTitle" : "standings:hero.leaderTitle", { team: table[1].team_name, gap: points(gap(0, 1)) }),
    });
  }
  const first = zones.find((z) => z.key === "ucl" || z.key === "up");
  if (first && first.to > 1 && first.to < table.length) {
    const i = first.to - 1;
    const level = gap(i, i + 1) === 0;
    const key = first.key === "up" ? "promotion" : "champions";
    figs.push({
      zone: first.key,
      i,
      sub: t(`standings:hero.${key}${level ? "Level" : ""}`, { next: i + 2, gap: points(gap(i, i + 1)) }),
      title: t(`standings:hero.${key}Title${level ? "Level" : ""}`, { team: table[i + 1].team_name, next: i + 2, gap: points(gap(i, i + 1)) }),
    });
  }
  const rel = zones.find((z) => z.key === "rel");
  if (rel && rel.from > 1) {
    const i = rel.from - 1;
    const level = gap(i - 1, i) === 0;
    figs.push({
      zone: "rel",
      i,
      sub: t(level ? "standings:hero.relegationLevel" : "standings:hero.relegation", { gap: points(gap(i - 1, i)) }),
      title: t(level ? "standings:hero.relegationTitleLevel" : "standings:hero.relegationTitle", { team: table[i - 1].team_name, gap: points(gap(i - 1, i)) }),
    });
  }
  return (
    <div className="hn-f">
      {figs.map((f) => {
        const team = table[f.i];
        return (
          <div key={f.i} className={f.zone ? `hn-i hn-zn z-${f.zone}` : "hn-i"} title={f.title}>
            <Crest team={team.team_name} league={league} size={30} />
            <span className="hn-v">
              <b className="cond num">
                {team.overall.points}
                <small> {t("standings:hero.ptsUnit")}</small>
              </b>
              <span className="hn-l">
                {f.i + 1}.º · {team.team_name}
              </span>
              {/* Con la temporada terminada, la frase completa; si no, la corta (la completa, al pasar por encima). */}
              <span className="hn-s">{done ? f.title : f.sub}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

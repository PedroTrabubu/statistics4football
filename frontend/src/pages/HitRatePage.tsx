import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { getHitRateIndex, getHitRateSlice, getHitRateTeam, getLeagues, getMatchPickSummary } from "../api/client";
import type {
  HitRateCell,
  HitRateGroup,
  HitRateIndex,
  HitRateModelKey,
  HitRateModelSlice,
  HitRateSlice,
  HitRateTeamMatch,
  League,
  MatchPickSummary,
} from "../api/types";
import { LeagueSwitch } from "../components/LeagueSwitch";
import { MarginChart } from "../components/highProbability/MarginChart";
import { PageHero } from "../components/PageHero";
import { MatchPickSeasons, PredictabilityPlot } from "../components/picks/PicksSeason";
import { StreakStudySection } from "../components/streaks/StreakStudy";
import { Corner } from "../components/s4f/Corner";
import { Crest } from "../components/s4f/Crest";
import { EmptyView, ErrorView, LoadingView } from "../components/StatusView";
import { currentLocale, i18n, t as translate } from "../i18n";
import {
  formatFixed,
  formatLocaleNumber,
  formatMatchDate,
  formatPercent,
  formatSeason,
  formatSignedPoints,
  marketLabel,
  selectionLabel,
} from "../lib/format";
import { CHAMPIONS_LEAGUE_CODE, leagueName, leagueParam, orderLeagues, parseLeagueParam } from "../lib/leagues";
import { leagueLogo } from "../lib/logos";
import { findMarket } from "../lib/markets";
import { savedPickText } from "../lib/patterns";
import { ALL_PARAM, matchPath, QUERY, ROUTES } from "../lib/routes";
import { useApi } from "../lib/useApi";
import "../styles/s4f-aciertos.css";

/** Bloques por orden del menú: primero los de la ficha de partido. Textos en
 * hitrate:sections.<clave> y hitrate:models.<modelo>. */
const SECTIONS: { key: string; models: HitRateModelKey[] }[] = [
  { key: "result", models: ["result_1x2", "result_double"] },
  { key: "statsPredictor", models: ["stats_predictor"] },
  { key: "cornerDuel", models: ["corner_duel"] },
  { key: "probablePicks", models: ["probable_picks"] },
  { key: "highProbability", models: ["high_probability"] },
  // Sin modelo propio: el estudio de «¿Se prolongan las rachas?» (antes en Rachas).
  { key: "streaks", models: [] },
];

/** Etiqueta del "tipo" de cada modelo: tramo de la doble oportunidad, mercado
 * de alta probabilidad o estadística (del pick o del predictor). */
const percent = (x: string) => String(Math.round(Number(x) * 100));
const TYPE_LABEL: Partial<Record<HitRateModelKey, (key: string) => string>> = {
  // Tramos de su probabilidad, en %: "70–75 %", "≥ 85 %".
  result_double: (key) =>
    key.endsWith("+")
      ? translate("hitrate:bin.atLeast", { low: percent(key.slice(0, -1)) })
      : translate("hitrate:bin.range", { low: percent(key.split("-")[0]), high: percent(key.split("-")[1]) }),
  high_probability: marketLabel,
  probable_picks: (key) => findMarket(key)?.title ?? key,
  stats_predictor: (key) => translate(`matches:matchStats.stat.${key}`),
};

const MODELS = SECTIONS.flatMap((s) => s.models);
const WHERE_ID = "ac-where";
const sectionId = (key: string) => `ac-${key}`;
/** La sección de cada modelo, para los enlaces de las tarjetas y del panel de ventajas. */
const SECTION_OF = Object.fromEntries(SECTIONS.flatMap((s) => s.models.map((m) => [m, sectionId(s.key)]))) as Record<HitRateModelKey, string>;
/** La sección del glosario que explica lo técnico de esta página. */
const GLOSSARY_ID = "aciertos";
const glossaryOf = (model: HitRateModelKey) => `${ROUTES.glossary}#${model === "high_probability" ? "alta-probabilidad" : GLOSSARY_ID}`;

/** Cuánto se repite un orden entre temporadas, en palabras (correlación de Spearman). */
const repeatLevel = (x: number) => (x < 0.2 ? "none" : x < 0.4 ? "low" : x < 0.6 ? "mid" : "high");
const repeatWord = (x: number | undefined) => (x === undefined ? "—" : translate(`hitrate:where.repeat.${repeatLevel(x)}`));

/** "51,6" (sin %) para las cifras grandes con el % en pequeño. */
const pc = (x: number | null) => (x === null ? "—" : formatFixed(x * 100, 1));
/** Ventaja con signo, en puntos: "+6,2"; lo que se redondea a 0, "0,0". */
const signed = (x: number) => (Math.round(x * 1000) === 0 ? formatFixed(0, 1) : formatSignedPoints(x));
/** "+6,2 pts". */
const pts = (x: number | null) => (x === null ? "—" : translate("hitrate:page.pts", { value: signed(x) }));
/** "entre 49,1 y 54,0" (acierto en %). */
const rateRange = (c: HitRateCell) =>
  c.low !== null && c.high !== null
    ? translate("hitrate:range", { low: formatFixed(c.low * 100, 1), high: formatFixed(c.high * 100, 1) })
    : "";
/** "entre +1,5 y +8,3" (ventaja en puntos). */
const edgeRange = (c: HitRateCell) =>
  c.edge_low !== null && c.edge_high !== null ? translate("hitrate:range", { low: signed(c.edge_low), high: signed(c.edge_high) }) : "";

function Chev({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** Eje de la ventaja de un grupo de filas: siempre con el 0 y un margen a cada lado. */
interface EdgeScale {
  lo: number;
  hi: number;
  at: (v: number) => number;
}

function edgeScale(cells: (HitRateCell | null | undefined)[]): EdgeScale {
  let lo = 0;
  let hi = 0;
  for (const c of cells) {
    if (!c) continue;
    for (const v of [c.edge, c.edge_low, c.edge_high]) {
      if (v !== null) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    }
  }
  if (hi - lo < 0.04) {
    const mid = (hi + lo) / 2;
    lo = Math.min(0, mid - 0.02);
    hi = Math.max(0, mid + 0.02);
  }
  const pad = (hi - lo) * 0.1;
  const a = lo - pad;
  const b = hi + pad;
  return { lo: a, hi: b, at: (v) => ((v - a) / (b - a)) * 100 };
}

/** Marcas del eje («−10», «0», «+10»), sin las que quedan pegadas al borde. */
function scaleTicks(s: EdgeScale): { left: number; label: string }[] {
  const span = s.hi - s.lo;
  const step = span > 0.3 ? 0.1 : span > 0.18 ? 0.05 : span > 0.06 ? 0.02 : 0.01;
  const out: { left: number; label: string }[] = [];
  for (let v = Math.ceil(s.lo / step) * step; v <= s.hi + 1e-9; v += step) {
    const left = s.at(v);
    if (left < 4 || left > 96) continue;
    const r = Math.round(v * 100);
    out.push({ left, label: r === 0 ? "0" : `${r > 0 ? "+" : "−"}${Math.abs(r)}` });
  }
  return out;
}

/** La ventaja con su margen al 95 %: raya en 0, franja del margen y cuadro en la ventaja;
 * hueco si el margen toca el 0 (no se distingue de la suerte). */
function EdgeBar({ cell, scale }: { cell: HitRateCell | null | undefined; scale: EdgeScale }) {
  const edge = cell?.edge ?? null;
  const zero = <span className="ac-z" style={{ left: `${scale.at(0)}%` }} />;
  if (!cell || edge === null) {
    return (
      <span className="ac-ax" aria-hidden="true">
        {zero}
      </span>
    );
  }
  const lo = cell.edge_low ?? edge;
  const hi = cell.edge_high ?? edge;
  const sig = cell.edge_low !== null && cell.edge_high !== null && (cell.edge_low > 0 || cell.edge_high < 0);
  return (
    <span className={sig ? "ac-ax" : "ac-ax ns"} aria-hidden="true">
      {zero}
      <span className="ac-ci" style={{ left: `${scale.at(lo)}%`, width: `${scale.at(hi) - scale.at(lo)}%` }} />
      <span className="ac-pt" style={{ left: `${scale.at(edge)}%` }} />
    </span>
  );
}

/** El total de cada modelo, si tiene datos. */
const totalOf = (m: HitRateModelSlice) => (m.available && m.total ? m.total : null);

/** La temporada en curso de un modelo (si se ven todas y tiene datos en ella). */
const currentSeasonOf = (slice: HitRateModelSlice, current: string | null) =>
  current ? slice.by_season?.find((g) => g.key === current) : undefined;

export function HitRatePage() {
  const { t } = useTranslation();
  const index = useApi(() => getHitRateIndex(), []);
  const { data: allLeagues } = useApi(() => getLeagues(), []);
  const [params, setParams] = useSearchParams();
  const [howOpen, setHowOpen] = useState(false);

  const data = index.data?.available ? index.data : null;
  // Sin ?league=, todas las ligas: al entrar se ve el acierto de cada modelo
  // en conjunto. Una liga sin aciertos (las de contexto) también es "todas".
  const wantedLeague = allLeagues ? parseLeagueParam(params.get(QUERY.league), allLeagues) : undefined;
  const leagueInfo = data?.leagues.find((l) => l.code === wantedLeague);
  const league = leagueInfo?.code ?? null;
  const seasons = leagueInfo?.seasons ?? data?.seasons ?? [];
  const wanted = params.get(QUERY.season);
  // De partida, la última temporada con datos (26/27); «Todas» va en la URL (?season=all).
  const defaultSeason = seasons.at(-1) ?? ALL_PARAM;
  const season = wanted === ALL_PARAM || (wanted && seasons.includes(wanted)) ? wanted : defaultSeason;
  // La temporada en curso: la última con datos.
  const current = data?.seasons.at(-1) ?? null;
  const leagueCodes = useMemo(() => {
    const codes = data?.leagues.map((l) => l.code) ?? [];
    const ordered = allLeagues ? orderLeagues(allLeagues).map((l) => l.code) : [];
    return [...codes].sort((a, b) => (ordered.indexOf(a) + 1 || 99) - (ordered.indexOf(b) + 1 || 99));
  }, [allLeagues, data]);
  // Solo las ligas con aciertos en la fila de ligas.
  const switchLeagues = useMemo(
    () => (allLeagues && data ? allLeagues.filter((l) => data.leagues.some((x) => x.code === l.code)) : null),
    [allLeagues, data],
  );
  const slice = useApi(
    () => (data ? getHitRateSlice(league ?? ALL_PARAM, season) : Promise.resolve(null)),
    [data, league, season],
  );

  const setParam = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  const setLeague = (code: string | null) => setParam(QUERY.league, code === null ? null : leagueParam({ code }));
  const setSeason = (value: string) => setParam(QUERY.season, value === defaultSeason ? null : value);

  // La liga elegida y, para las rachas, la elegida o todas.
  const leagueObj = allLeagues?.find((l) => l.code === league) ?? null;
  const streakLeagues = useMemo(() => (allLeagues ? (leagueObj ? [leagueObj] : orderLeagues(allLeagues)) : null), [allLeagues, leagueObj]);

  // Al llegar desde otra página con #sección (p. ej. «Ver aciertos» de Picks),
  // bajar a ella cuando haya datos; solo una vez por enlace.
  const { hash } = useLocation();
  const scrolledTo = useRef("");
  const ready = Boolean(slice.data);
  useEffect(() => {
    if (!hash || !ready || scrolledTo.current === hash) return;
    // Lo de encima termina de cargar después y empuja la sección: se vuelve a
    // bajar unas veces mientras se asienta, salvo que el usuario ya se mueva.
    // Hecho (no se repite) al acabar o en cuanto el usuario se mueve.
    let stopped = false;
    const stop = () => {
      stopped = true;
      scrolledTo.current = hash;
    };
    const go = () => !stopped && document.getElementById(hash.slice(1))?.scrollIntoView();
    const timers = [0, 400, 1000, 2000, 3500].map((ms) => window.setTimeout(go, ms));
    timers.push(window.setTimeout(stop, 3600));
    const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    events.forEach((e) => window.addEventListener(e, stop, { passive: true }));
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      events.forEach((e) => window.removeEventListener(e, stop));
    };
  }, [hash, ready]);

  const nav = [
    { id: WHERE_ID, label: t("hitrate:where.short"), title: t("hitrate:where.title") },
    ...SECTIONS.map((s) => ({ id: sectionId(s.key), label: t(`hitrate:sections.${s.key}.short`), title: t(`hitrate:sections.${s.key}.title`) })),
  ];

  return (
    <div className="hr-page">
      <PageHero title={t("nav:hitRate")} />
      <LeagueSwitch
        leagues={switchLeagues}
        value={league}
        onChange={setLeague}
        allowAll
        noteOf={(code) =>
          code === CHAMPIONS_LEAGUE_CODE ? { suffix: t("hitrate:uncalibrated"), title: t("hitrate:uncalibratedNote") } : undefined
        }
      />

      {index.loading ? (
        <LoadingView label={t("hitrate:loading")} />
      ) : index.error ? (
        <ErrorView message={t("hitrate:error", { error: index.error })} />
      ) : !data ? (
        <EmptyView message={t("hitrate:unavailable")} />
      ) : (
        <>
          <div aria-hidden="true" style={{ height: 20 }} />
          <div className="ac-fb">
            <div>
              <span className="ctl-l">{t("hitrate:filters.season")}</span>
              <div className="dseg" role="group" aria-label={t("hitrate:filters.season")}>
                {[ALL_PARAM, ...[...seasons].reverse()].map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={season === s ? "on" : undefined}
                    aria-pressed={season === s}
                    title={s === current ? t("hitrate:filters.current", { season: formatSeason(s) }) : undefined}
                    onClick={() => setSeason(s)}
                  >
                    <b>{s === ALL_PARAM ? t("hitrate:page.seasonAll") : formatSeason(s)}</b>
                    <span>
                      {s === ALL_PARAM ? t("hitrate:page.seasonSub.all") : s === current ? t("hitrate:page.seasonSub.current") : ""}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <nav className="ac-sn" aria-label={t("hitrate:sectionsLabel")}>
              {nav.map((x, i) => (
                <a key={x.id} href={`#${x.id}`} title={x.title}>
                  <i>{String(i + 1).padStart(2, "0")}</i>
                  {x.label}
                </a>
              ))}
            </nav>
          </div>

          {slice.loading ? (
            <LoadingView label={t("hitrate:loading")} />
          ) : slice.error || !slice.data ? (
            <ErrorView message={t("hitrate:error", { error: slice.error ?? "" })} />
          ) : (
            <>
              <Overview index={data} slice={slice.data} current={season === ALL_PARAM ? current : null} />
              <section className="ac-sec" id={WHERE_ID}>
                <div className="ac-sh">
                  <i>01</i>
                  <h2 className="cond">{t("hitrate:where.title")}</h2>
                </div>
                <p className="ac-in">{t("hitrate:where.intro")}</p>
                <h3 className="cond ac-h3">{t("hitrate:where.leagues.title")}</h3>
                {league === null ? (
                  <LeagueMatrix index={data} slice={slice.data} order={leagueCodes} />
                ) : (
                  <>
                    <p className="ac-in">{t("hitrate:where.leagues.oneLeague")}</p>
                    <button className="lnk" type="button" onClick={() => setLeague(null)} style={{ marginTop: 10 }}>
                      {t("hitrate:page.seeAllLeagues")}
                    </button>
                  </>
                )}
                <TeamTable index={data} league={league} season={season} current={current} />
                <p className="ac-note" style={{ marginTop: 20 }}>
                  {t("hitrate:where.noValue")}
                </p>
              </section>
              {SECTIONS.map((section, i) => (
                <section key={section.key} className="ac-sec" id={sectionId(section.key)}>
                  <div className="ac-sh">
                    <i>{String(i + 2).padStart(2, "0")}</i>
                    <h2 className="cond">{t(`hitrate:sections.${section.key}.title`)}</h2>
                  </div>
                  <p className="ac-in">{t(`hitrate:sections.${section.key}.intro`)}</p>
                  {section.models.map((model) => (
                    <ModelBlock
                      key={model}
                      model={model}
                      slice={slice.data!.models[model]}
                      index={data}
                      current={season === ALL_PARAM ? current : null}
                    />
                  ))}
                  {/* Lo que antes estaba en el Resumen de cada página. */}
                  {section.key === "probablePicks" && <PicksExtras league={leagueObj} season={season} />}
                  {section.key === "highProbability" && <MarginChart leagues={allLeagues?.filter((l) => l.high_probability) ?? null} />}
                  {section.key === "streaks" && <StreakStudySection leagues={streakLeagues} />}
                </section>
              ))}
            </>
          )}
          {/* Al pie, plegado: cómo se lee cada cifra (con el enlace al glosario). */}
          <div className="page-foot">
            <button className="fx" type="button" aria-expanded={howOpen} onClick={() => setHowOpen((v) => !v)}>
              {t("hitrate:page.howRead.toggle")}
              <Chev />
            </button>
            {howOpen && (
              <p className="fx-p">
                <Trans
                  i18nKey="hitrate:page.howRead.text"
                  values={{ n: data.low_sample }}
                  components={{ bold: <b />, glossary: <Link to={`${ROUTES.glossary}#${GLOSSARY_ID}`} style={{ color: "var(--ink)", fontWeight: 700 }} /> }}
                />
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** 05 Picks: el pick del partido por temporada y la predecibilidad, que van por
 * liga (con «Todas», una línea para elegir una). */
function PicksExtras({ league, season }: { league: League | null; season: string }) {
  const { t } = useTranslation();
  const summary = useApi<MatchPickSummary | null>(() => (league ? getMatchPickSummary(league.id) : Promise.resolve(null)), [league?.id]);
  if (!league) return <p className="ac-note" style={{ marginTop: 24 }}>{t("hitrate:picksExtras.chooseLeague")}</p>;
  return (
    <>
      <MatchPickSeasons summary={summary} season={season === ALL_PARAM ? null : season} />
      <PredictabilityPlot league={league.code} />
    </>
  );
}

/** Bajo las tarjetas: la ventaja de cada modelo sobre su referencia, con su margen; cada fila lleva a su sección. */
function EdgePanel({ totals }: { totals: (HitRateCell | null)[] }) {
  const { t } = useTranslation();
  const withEdge = totals.filter((c): c is HitRateCell => c !== null && c.edge !== null);
  const scale = edgeScale(withEdge);
  const rated = totals.filter((c) => c !== null && c.rate !== null).length;
  const clear = totals.filter((c) => c !== null && c.rate !== null && c.edge_low !== null && c.edge_low > 0).length;
  return (
    <div className="ac-edge">
      <p className="hn-ft">
        {t("hitrate:page.edgePanel.title")} · <b>{t("hitrate:page.edgePanel.clear", { clear, total: rated })}</b>
      </p>
      <div className="ac-fr h">
        <span>{t("hitrate:page.edgePanel.model")}</span>
        <span className="ac-tk" aria-hidden="true">
          {scaleTicks(scale).map((tk) => (
            <span key={tk.label} style={{ left: `${tk.left}%` }}>
              {tk.label}
            </span>
          ))}
        </span>
        <span>{t("hitrate:page.edgePanel.edge")}</span>
      </div>
      {MODELS.map((m, i) => {
        const c = totals[i];
        const edge = c?.edge ?? null;
        const range = c ? edgeRange(c) : "";
        const title =
          edge === null
            ? t(`hitrate:models.${m}.title`)
            : t(range ? "hitrate:page.edgePanel.rowTitleRange" : "hitrate:page.edgePanel.rowTitle", {
                model: t(`hitrate:models.${m}.title`),
                edge: pts(edge),
                range,
                reference: t(`hitrate:models.${m}.refShort`).toLocaleLowerCase(currentLocale()),
              });
        return (
          <a key={m} className="ac-fr" href={`#${SECTION_OF[m]}`} title={title}>
            <span>{t(`hitrate:where.model.${m}`)}</span>
            <EdgeBar cell={c} scale={scale} />
            <b>{pts(edge)}</b>
          </a>
        );
      })}
      <div className="ac-lg">
        <span>
          <i className="z" />
          {t("hitrate:page.edgePanel.zero")}
        </span>
        <span>
          <i className="f" />
          {t("hitrate:page.edgePanel.full")}
        </span>
        <span>
          <i />
          {t("hitrate:page.edgePanel.hollow")}
        </span>
      </div>
    </div>
  );
}

/** Nada más entrar (sin titular: es lo que dice el de la página): una tarjeta
 * por modelo con su acierto, la referencia y la muestra, que lleva a su
 * detalle, y debajo la ventaja de todos sobre su referencia. */
function Overview({ index, slice, current }: { index: HitRateIndex; slice: HitRateSlice; current: string | null }) {
  const { t } = useTranslation();
  return (
    <section className="ac-sec" style={{ marginTop: 8 }} aria-label={t("hitrate:overview.title")}>
      <div className="ac-cards">
        {MODELS.map((model) => (
          <ModelCard key={model} model={model} slice={slice.models[model]} low={index.low_sample} current={current} />
        ))}
      </div>
      <EdgePanel totals={MODELS.map((m) => totalOf(slice.models[m]))} />
    </section>
  );
}

function ModelCard({ model, slice, low, current }: { model: HitRateModelKey; slice: HitRateModelSlice; low: number; current: string | null }) {
  const { t } = useTranslation();
  const [how, setHow] = useState(false);
  const total = totalOf(slice);
  const rate = total?.rate ?? null;
  const thisSeason = total ? currentSeasonOf(slice, current) : undefined;
  return (
    <article className="ac-card">
      <a className="ac-ch" href={`#${SECTION_OF[model]}`}>
        <b>
          {t(`hitrate:models.${model}.title`)}
          <em className="ac-ar" aria-hidden="true">
            →
          </em>
        </b>
        <span>{t(`hitrate:models.${model}.what`)}</span>
      </a>
      {total && rate !== null ? (
        <>
          <div className="ac-cm">
            <Corner pct={rate * 100} size={48} />
            <span className="ac-big">
              {pc(rate)}
              <small> %</small>
            </span>
            <span className="ac-cr">
              {t("hitrate:page.card.edge")}
              <b>{pts(total.edge)}</b>
            </span>
          </div>
          <span className="mbar g" aria-hidden="true">
            <span style={{ width: `${rate * 100}%` }} />
            {total.base !== null && <i style={{ left: `${total.base * 100}%` }} />}
          </span>
          <p className="ac-cref">
            <i aria-hidden="true" />
            <span>
              {t(`hitrate:models.${model}.refShort`)}: <b>{formatPercent(total.base)}</b>
            </span>
          </p>
          <div className="ac-cf">
            <span>
              <Trans i18nKey="hitrate:page.card.matches" values={{ n: formatLocaleNumber(total.matches) }} components={{ bold: <b /> }} />
              {total.n < low && (
                <>
                  {" "}
                  <span className="ac-low">{t("hitrate:lowSample")}</span>
                </>
              )}
            </span>
            {thisSeason && thisSeason.rate !== null && (
              <span>
                <Trans
                  i18nKey="hitrate:page.card.current"
                  values={{ season: formatSeason(thisSeason.key), rate: formatPercent(thisSeason.rate) }}
                  components={{ bold: <b /> }}
                />
              </span>
            )}
          </div>
          {!slice.calibrated && (
            <p className="ac-note" style={{ marginTop: 8 }}>
              {t("hitrate:uncalibratedNote")}
            </p>
          )}
        </>
      ) : (
        <p className="ac-none">{t("hitrate:noData")}</p>
      )}
      <div>
        <button className="fx" type="button" aria-expanded={how} onClick={() => setHow((v) => !v)}>
          {t("hitrate:overview.how")}
          <Chev size={14} />
        </button>
        {how && (
          <p className="fx-p">
            {t(`hitrate:models.${model}.how`)} {t(`hitrate:models.${model}.versus`)}{" "}
            <Link to={glossaryOf(model)}>{t("hitrate:overview.moreInGlossary")}</Link>
          </p>
        )}
      </div>
    </article>
  );
}

/** Logo de una liga en su placa, junto a su nombre (decorativo). */
function LeaguePlate({ code, size }: { code: string; size?: number }) {
  const src = leagueLogo(code);
  if (!src) return null;
  return (
    <span className="plate" style={size ? { width: size, height: size, padding: 4, flex: "none" } : undefined}>
      <img src={src} alt="" style={size ? { width: "100%", height: "100%" } : undefined} />
    </span>
  );
}

/** Una fila por liga y una columna por modelo: acierto y, debajo, ventaja. La
 * liga con más y con menos acierto de cada modelo, marcadas con ▲ y ▼ (solo
 * calibradas y con muestra suficiente). Al pie, cuánto se repite su orden entre temporadas. */
function LeagueMatrix({ index, slice, order }: { index: HitRateIndex; slice: HitRateSlice; order: string[] }) {
  const { t } = useTranslation();
  const low = index.low_sample;
  const groups = Object.fromEntries(
    MODELS.map((m) => [m, new Map((slice.models[m].by_league ?? []).map((g) => [g.key, g]))]),
  ) as Record<HitRateModelKey, Map<string, HitRateGroup>>;
  const leagues = order.filter((code) => MODELS.some((m) => groups[m].has(code)));
  const extremes = Object.fromEntries(
    MODELS.map((m) => {
      const ranked = [...groups[m].values()]
        .filter((g) => g.calibrated !== false && g.n >= low && g.rate !== null)
        .sort((a, b) => b.rate! - a.rate!);
      return [m, ranked.length > 1 ? { best: ranked[0].key, worst: ranked[ranked.length - 1].key } : null];
    }),
  ) as Record<HitRateModelKey, { best: string; worst: string } | null>;

  return (
    <>
      <div className="ac-mx" role="table" aria-label={t("hitrate:where.leagues.caption")}>
        <div className="ac-mr h" role="row">
          <span role="columnheader">{t("hitrate:filters.league")}</span>
          {MODELS.map((m) => (
            <span key={m} role="columnheader" title={t(`hitrate:models.${m}.title`)}>
              {t(`hitrate:where.model.${m}`)}
            </span>
          ))}
        </div>
        {leagues.map((code) => (
          <div key={code} className="ac-mr" role="row">
            <span className="ac-ml" role="rowheader">
              <LeaguePlate code={code} />
              <span>
                {leagueName(code)}
                {code === CHAMPIONS_LEAGUE_CODE && <small className="ac-nc">{t("hitrate:uncalibrated")}</small>}
              </span>
            </span>
            {MODELS.map((m) => {
              const g = groups[m].get(code);
              if (!g || g.rate === null) {
                return (
                  <span key={m} className="ac-mc" role="cell">
                    <b>—</b>
                  </span>
                );
              }
              const mark = extremes[m]?.best === code ? "best" : extremes[m]?.worst === code ? "worst" : null;
              const range = rateRange(g);
              return (
                <span
                  key={m}
                  className={`ac-mc${g.n < low ? " lowc" : ""}${mark ? ` ${mark}` : ""}`}
                  role="cell"
                  title={`${t(`hitrate:models.${m}.title`)} · ${leagueName(code)}: ${formatPercent(g.rate)}${range ? ` (${range})` : ""} · ${t("hitrate:columns.n")}: ${formatLocaleNumber(g.n)}`}
                >
                  <b>
                    {formatPercent(g.rate)}
                    {mark && (
                      <>
                        <i aria-hidden="true">{mark === "best" ? "▲" : "▼"}</i>
                        <span className="visually-hidden"> ({t(`hitrate:where.leagues.${mark}`)})</span>
                      </>
                    )}
                  </b>
                  {g.edge !== null && <span>{pts(g.edge)}</span>}
                  {g.n < low && <span className="ac-low">{t("hitrate:lowSample")}</span>}
                </span>
              );
            })}
          </div>
        ))}
        <div className="ac-mr f" role="row">
          <span className="ac-ml" role="rowheader">
            {t("hitrate:where.leagues.stability")}
          </span>
          {MODELS.map((m) => (
            <span key={m} className="ac-mc ac-st" role="cell">
              <em>{repeatWord(index.stability?.[m]?.leagues?.rate)}</em>
            </span>
          ))}
        </div>
      </div>
      <p className="ac-note">{t("hitrate:where.leagues.note")}</p>
    </>
  );
}

type TeamSort = "name" | "hits" | "matches" | "rate";
type TeamScope = "current" | "all";

/** Una predicción en palabras, desde lo que se guardó (`pick`, ver COLUMNS en
 * hit_rate.py) y su partido. */
function predictionText(model: HitRateModelKey, pick: unknown, match: HitRateTeamMatch): string {
  const team = (side: unknown) => (side === "away" ? match.away : match.home);
  switch (model) {
    case "result_1x2":
      return pick === "X"
        ? translate("hitrate:pick.draw")
        : translate("hitrate:pick.win", { team: team(pick === "2" ? "away" : "home") });
    case "result_double":
      return pick === "12"
        ? translate("hitrate:pick.noDraw")
        : translate("hitrate:pick.winOrDraw", { team: team(pick === "X2" ? "away" : "home") });
    case "corner_duel":
      return pick === "draw" ? translate("hitrate:pick.sameCorners") : translate("hitrate:pick.moreCorners", { team: team(pick) });
    case "stats_predictor": {
      const [stat, side] = pick as [string, string];
      return translate("hitrate:pick.more", { team: team(side), stat: translate(`matches:matchStats.statInline.${stat}`) });
    }
    case "high_probability": {
      const [market, selection] = pick as [string, string];
      return `${marketLabel(market)}: ${selectionLabel(market, selection, match.home, match.away)}`;
    }
    case "probable_picks": {
      const [family, option, side] = pick as [string, string | null, string | null];
      const saved = option ? savedPickText(family, option) : null;
      if (!saved) return findMarket(family)?.title ?? family;
      return saved.matchLevel ? saved.text : translate("hitrate:pick.ofTeam", { team: team(side), text: saved.text });
    }
  }
}

/** Todos los equipos de la liga y temporada elegidas, con un modelo: aciertos,
 * partidos y % con su intervalo. Cada fila cuenta las predicciones de los
 * partidos en que juega el equipo (también las que tratan del rival) y se
 * despliega con esos partidos. Con todas las temporadas arriba, se elige entre
 * la actual y todas. Por defecto, en orden alfabético; cada columna ordena. */
function TeamTable({
  index,
  league,
  season,
  current,
}: {
  index: HitRateIndex;
  league: string | null;
  season: string;
  current: string | null;
}) {
  const { t } = useTranslation();
  const [model, setModel] = useState<HitRateModelKey>(MODELS[0]);
  const [scope, setScope] = useState<TeamScope>("current");
  const [sort, setSort] = useState<{ key: TeamSort; desc: boolean }>({ key: "name", desc: false });
  const [open, setOpen] = useState<string | null>(null);
  const teamSeason = season !== ALL_PARAM ? season : scope === "current" && current ? current : ALL_PARAM;
  const slice = useApi(() => getHitRateSlice(league ?? ALL_PARAM, teamSeason), [league, teamSeason]);
  const teams = slice.data?.models[model].by_team ?? [];
  const value = (g: HitRateGroup) =>
    sort.key === "hits" ? g.hits : sort.key === "matches" ? g.matches : sort.key === "rate" ? (g.rate ?? -1) : 0;
  const rows = [...teams].sort((a, b) => {
    const c = sort.key === "name" ? a.key.localeCompare(b.key, currentLocale()) : value(a) - value(b) || a.key.localeCompare(b.key);
    return sort.desc ? -c : c;
  });
  const sortBy = (key: TeamSort) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "name" }));
  const min = index.min_team;
  const modelTitle = t(`hitrate:models.${model}.title`);

  return (
    <>
      <h3 className="cond ac-h3">{t("hitrate:teams.title")}</h3>
      <div className="ac-ctl">
        <span className="ctl-l">{t("hitrate:teams.model")}</span>
        <div className="dseg" role="group" aria-label={t("hitrate:teams.model")}>
          {MODELS.map((m) => (
            <button
              key={m}
              type="button"
              className={model === m ? "on" : undefined}
              aria-pressed={model === m}
              title={t(`hitrate:models.${m}.title`)}
              onClick={() => setModel(m)}
            >
              {t(`hitrate:where.model.${m}`)}
            </button>
          ))}
        </div>
        {season === ALL_PARAM && current && (
          <div className="dseg" role="group" aria-label={t("hitrate:filters.season")}>
            {(["current", "all"] as const).map((s) => (
              <button key={s} type="button" className={scope === s ? "on" : undefined} aria-pressed={scope === s} onClick={() => setScope(s)}>
                {t(`hitrate:teams.scope.${s}`, { season: formatSeason(current) })}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="ac-note">
        {modelTitle}. {t("hitrate:teams.note", { n: min })}
      </p>

      {slice.loading ? (
        <p className="ac-note">{t("hitrate:loading")}</p>
      ) : slice.error ? (
        <p className="ac-err">{t("hitrate:error", { error: slice.error })}</p>
      ) : rows.length === 0 ? (
        <p className="ac-none">{t("hitrate:teams.empty")}</p>
      ) : (
        <>
          <div className="ac-tt" role="table" aria-label={t("hitrate:teams.caption", { model: modelTitle })}>
            <div className="ac-tr h" role="row">
              {(
                [
                  ["name", t("hitrate:teams.column.team")],
                  ["hits", t("hitrate:teams.column.hits")],
                  ["matches", t("hitrate:teams.column.matches")],
                  ["rate", t("hitrate:teams.column.rate")],
                ] as const
              ).map(([key, label]) => {
                const on = sort.key === key;
                return (
                  <span key={key} role="columnheader" aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"}>
                    <button className={on ? "ts on" : "ts"} type="button" onClick={() => sortBy(key)}>
                      {label}
                      {on && <span aria-hidden="true">{sort.desc ? " ▼" : " ▲"}</span>}
                    </button>
                  </span>
                );
              })}
            </div>
            {rows.map((g) => {
              const isOpen = open === g.key;
              const few = g.n < min;
              return (
                <Fragment key={g.key}>
                  <div className={few ? "ac-tr lowt" : "ac-tr"} role="row">
                    <span role="rowheader">
                      <button className="bk-tg" type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : g.key)}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="m9 18 6-6-6-6" />
                        </svg>
                        <Crest team={g.key} league={g.league} size={24} />
                        <span className="f-ell">{g.key}</span>
                      </button>
                    </span>
                    <span role="cell">
                      {few && <span className="ac-low">{t("hitrate:lowSample")}</span>}
                      <b>
                        {formatLocaleNumber(g.hits)}/{formatLocaleNumber(g.n)}
                      </b>
                    </span>
                    <span role="cell">{formatLocaleNumber(g.matches)}</span>
                    <span className="ac-rt" role="cell">
                      <span className="ac-ib" aria-hidden="true">
                        <span style={{ width: `${(g.rate ?? 0) * 100}%` }} />
                        {g.low !== null && g.high !== null && <i style={{ left: `${g.low * 100}%`, width: `${(g.high - g.low) * 100}%` }} />}
                      </span>
                      <span className="ac-tx">
                        <b>{formatPercent(g.rate)}</b>
                        <small>{rateRange(g)}</small>
                      </span>
                    </span>
                  </div>
                  {isOpen && (
                    <div className="ac-td" role="row">
                      <div role="cell" aria-colspan={4}>
                        <TeamMatches team={g.key} model={model} league={league} season={teamSeason} />
                      </div>
                    </div>
                  )}
                </Fragment>
              );
            })}
          </div>
          <div className="ac-leg">
            <span>
              <i className="b" />
              {t("hitrate:page.teamLegend.bar")}
            </span>
            <span>
              <i className="t" />
              {t("hitrate:page.teamLegend.ci")}
            </span>
            <span>
              <span className="ac-low">{t("hitrate:lowSample")}</span>
              {t("hitrate:page.teamLegend.low")}
            </span>
          </div>
        </>
      )}
    </>
  );
}

/** Los partidos de un equipo con un modelo, del más reciente al más antiguo:
 * cada pick con ✓ o ✗ y si se guardó antes del partido. Con una sola
 * predicción, la fila entera en verde o rojo. Misma liga y temporada que su fila. */
function TeamMatches({
  team,
  model,
  league,
  season,
}: {
  team: string;
  model: HitRateModelKey;
  league: string | null;
  season: string;
}) {
  const { t } = useTranslation();
  const data = useApi(() => getHitRateTeam(team), [team]);
  if (data.loading) return <p className="ac-note">{t("hitrate:teams.loading")}</p>;
  if (data.error || !data.data) return <p className="ac-err">{t("hitrate:teams.error", { error: data.error ?? "" })}</p>;
  const matches = data.data.matches
    .filter((m) => (league === null ? m.league !== CHAMPIONS_LEAGUE_CODE : m.league === league))
    .filter((m) => season === ALL_PARAM || m.season === season)
    .map((m) => ({ match: m, preds: m.preds.filter((p) => p[0] === model) }))
    .filter((m) => m.preds.length > 0)
    .reverse();
  const mark = (hit: 1 | 0 | "=" | null) => (hit === 1 ? "hit" : hit === 0 ? "miss" : hit === "=" ? "tie" : "none");

  return (
    <>
      <p className="ac-note" style={{ margin: "0 0 8px" }}>
        {t("hitrate:teams.legend")}
      </p>
      {matches.length === 0 && <p className="ac-none">{t("hitrate:teams.noMatches")}</p>}
      {matches.map(({ match, preds }) => {
        const single = preds.length === 1 ? preds[0][2] : null;
        return (
          <div key={match.id} className={`ac-am${single === 1 ? " am-y" : single === 0 ? " am-n" : ""}`}>
            <span className="ac-dt">{formatMatchDate(match.date)}</span>
            <Link className="hr-m" to={matchPath(match.id)}>
              <span>
                <span className={match.home === team ? "f-ell ac-self" : "f-ell"}>{match.home}</span>
                <Crest team={match.home} league={match.league} size={22} />
              </span>
              <span className="score cond num">
                {match.score ? match.score[0] : "–"}
                <i>–</i>
                {match.score ? match.score[1] : "–"}
              </span>
              <span>
                <Crest team={match.away} league={match.league} size={22} />
                <span className={match.away === team ? "f-ell ac-self" : "f-ell"}>{match.away}</span>
              </span>
            </Link>
            <span className="ac-pk">
              {preds.map(([, pick, hit], i) => (
                <span key={i}>
                  {hit === 1 || hit === 0 ? (
                    <span className={hit === 1 ? "mk ok" : "mk ko"} role="img" aria-label={t(`hitrate:teams.mark.${mark(hit)}`)} />
                  ) : (
                    <span className="ac-eq" role="img" aria-label={t(`hitrate:teams.mark.${mark(hit)}`)}>
                      {hit === "=" ? "=" : "–"}
                    </span>
                  )}
                  <span>{predictionText(model, pick, match)}</span>
                </span>
              ))}
            </span>
          </div>
        );
      })}
    </>
  );
}

/** Un modelo: cifras (acierto, referencia, ventaja, predicciones), cuándo se
 * hizo la predicción y sus desgloses (liga, tipo, fuerza; temporada plegada). */
function ModelBlock({
  model,
  slice,
  index,
  current,
}: {
  model: HitRateModelKey;
  slice: HitRateModelSlice;
  index: HitRateIndex;
  current: string | null;
}) {
  const { t } = useTranslation();
  const title = t(`hitrate:models.${model}.title`);
  const low = index.low_sample;
  const total = totalOf(slice);
  const head = (
    <div className="ac-mbh">
      <h3 className="cond">{title}</h3>
      <span className="f-note">{t(`hitrate:models.${model}.what`)}</span>
    </div>
  );

  if (!total) {
    return (
      <div className="ac-mb">
        {head}
        <p className="ac-none">{t("hitrate:noData")}</p>
      </div>
    );
  }

  const typeLabel = TYPE_LABEL[model] ?? ((key: string) => key);
  // El "tipo" de cada modelo con su nombre: por mercado, por estadística...
  const typeTitle = i18n.exists(`hitrate:models.${model}.typeLabel`) ? t(`hitrate:models.${model}.typeLabel`) : t("hitrate:breakdown.type");
  const typeColumn = i18n.exists(`hitrate:page.typeColumn.${model}`) ? t(`hitrate:page.typeColumn.${model}`) : t("hitrate:page.column.type");
  const thisSeason = currentSeasonOf(slice, current);
  const summary: HitRow[] = [
    { key: "total", label: t("hitrate:rows.total"), cell: total, bold: true },
    ...(thisSeason ? [{ key: "current", label: t("hitrate:rows.currentSeason", { season: formatSeason(thisSeason.key) }), cell: thisSeason }] : []),
  ];
  const breakdowns: { key: string; title: string; column: string; rows: HitRateGroup[]; label: (g: HitRateGroup) => ReactNode; fold?: boolean }[] = [
    {
      key: "league",
      title: t("hitrate:breakdown.league"),
      column: t("hitrate:page.column.league"),
      rows: slice.by_league ?? [],
      label: (g) => (
        <>
          <LeaguePlate code={g.key} size={28} />
          <span style={{ minWidth: 0 }}>
            {leagueName(g.key)}
            {g.calibrated === false && <small className="ac-nc">{t("hitrate:uncalibrated")}</small>}
          </span>
        </>
      ),
    },
    { key: "type", title: typeTitle, column: typeColumn, rows: slice.by_type ?? [], label: (g) => typeLabel(g.key) },
    {
      key: "level",
      title: t("hitrate:breakdown.level"),
      column: t("hitrate:page.column.level"),
      rows: slice.by_level ?? [],
      label: (g) => (
        <>
          <span className={`str-m ${g.key}`}>
            <span className="str-bars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </span>
          <span style={{ minWidth: 0 }}>{t(`hitrate:levels.${g.key}`)}</span>
        </>
      ),
    },
    {
      key: "season",
      title: t("hitrate:breakdown.season"),
      column: t("hitrate:page.column.season"),
      rows: [...(slice.by_season ?? [])].reverse(),
      label: (g) => formatSeason(g.key),
      fold: true,
    },
  ];
  const rate = total.rate;
  const tables = breakdowns.filter((b) => b.rows.length > 1);

  return (
    <div className="ac-mb">
      {head}
      {!slice.calibrated && <p className="ac-note">{t("hitrate:uncalibratedNote")}</p>}
      <div className="tl">
        <div>
          <span className="tl-k">{t("hitrate:page.block.rateTotal")}</span>
          <span className="tl-v">
            {rate !== null && <Corner pct={rate * 100} size={44} />}
            {pc(rate)}
            {rate !== null && <small> %</small>}
          </span>
          <span className="tl-s">{rateRange(total)}</span>
        </div>
        <div>
          <span className="tl-k">{t("hitrate:page.block.reference")}</span>
          <span className="tl-v" style={{ color: "var(--ink2)" }}>
            {pc(total.base)}
            {total.base !== null && <small> %</small>}
          </span>
          <span className="tl-s">{t(`hitrate:models.${model}.refShort`)}</span>
        </div>
        <div>
          <span className="tl-k">{t("hitrate:page.block.edge")}</span>
          <span className="tl-v">
            {total.edge === null ? "—" : signed(total.edge)}
            {total.edge !== null && <small> {t("hitrate:page.ptsUnit")}</small>}
          </span>
          <span className="tl-s">{edgeRange(total)}</span>
        </div>
        <div>
          <span className="tl-k">{t("hitrate:page.block.predictions")}</span>
          <span className="tl-v">{formatLocaleNumber(total.n)}</span>
          <span className="tl-s">
            {t("hitrate:page.block.matches", { n: formatLocaleNumber(total.matches) })}
            {total.n < low && (
              <>
                {" · "}
                <span className="ac-low">{t("hitrate:lowSample")}</span>
              </>
            )}
          </span>
        </div>
      </div>
      {summary.length > 1 && (
        <HitTable
          title={t("hitrate:page.summaryTable.title")}
          note={t("hitrate:page.summaryTable.note")}
          column={t("hitrate:columns.group")}
          rows={summary}
          low={low}
        />
      )}
      {tables.map((b) => (
        <HitTable
          key={b.key}
          title={b.title}
          column={b.column}
          rows={b.rows.map((g) => ({ key: g.key, label: b.label(g), cell: g }))}
          low={low}
          fold={b.fold}
        />
      ))}
      {/* La leyenda, solo con alguna tabla encima. */}
      {(summary.length > 1 || tables.length > 0) && (
        <div className="ac-leg">
          <span>
            <i className="b" />
            {t("hitrate:page.legend.bar")}
          </span>
          <span>
            <i className="t" />
            {t("hitrate:page.legend.ref")}
          </span>
          <span>
            <i className="p" />
            {t("hitrate:page.legend.full")}
          </span>
          <span>
            <i className="q" />
            {t("hitrate:page.legend.hollow")}
          </span>
        </div>
      )}
    </div>
  );
}

interface HitRow {
  key: string;
  label: ReactNode;
  cell: HitRateCell;
  bold?: boolean;
}

/** Predicciones, acierto con la raya de la referencia, referencia y ventaja con
 * su margen, fila a fila; y el error medio del modelo y de la liga si lo traen
 * (el predictor, por estadística). `fold`: plegada tras un botón. */
function HitTable({
  title,
  note,
  column,
  rows,
  low,
  fold = false,
}: {
  title: string;
  note?: string;
  column: string;
  rows: HitRow[];
  low: number;
  fold?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const scale = edgeScale(rows.map((r) => r.cell));
  const mae = rows.some((r) => r.cell.mae !== undefined);
  const row = (extra: string) => `ac-hr${extra}${mae ? " mae" : ""}`;
  return (
    <div className="ac-ht">
      {fold ? (
        <button className="fx" type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ margin: "0 0 8px", fontSize: 16 }}>
          {t("hitrate:breakdown.summary", { title, n: rows.length })}
          <Chev />
        </button>
      ) : (
        <div className="ac-hc">
          <h4>{title}</h4>
          {note && <span className="f-note">{note}</span>}
        </div>
      )}
      {(!fold || open) && (
        <div role="table" aria-label={title}>
          <div className={row(" h")} role="row">
            <span role="columnheader">{column}</span>
            <span role="columnheader">{t("hitrate:columns.n")}</span>
            <span role="columnheader">{t("hitrate:page.column.rateRef")}</span>
            <span role="columnheader">{t("hitrate:columns.base")}</span>
            <span role="columnheader">{t("hitrate:page.column.edgeCi")}</span>
            {mae && <span role="columnheader">{t("hitrate:columns.mae")}</span>}
          </div>
          {rows.map(({ key, label, cell, bold }) => (
            <div key={key} className={row(`${cell.n < low ? " lo" : ""}${bold ? " tot" : ""}`)} role="row">
              <span className="ac-gl" role="rowheader">
                {label}
              </span>
              <span className="ac-n" role="cell">
                <b>{formatLocaleNumber(cell.n)}</b>
                {cell.n > 0 && cell.n < low && <span className="ac-low">{t("hitrate:lowSample")}</span>}
              </span>
              <span className="ac-ac" role="cell">
                <span className="mbar g" aria-hidden="true">
                  <span style={{ width: `${(cell.rate ?? 0) * 100}%` }} />
                  {cell.base !== null && <i style={{ left: `${cell.base * 100}%` }} />}
                </span>
                <span className="ac-tx">
                  <b>{formatPercent(cell.rate)}</b>
                  <small>{rateRange(cell)}</small>
                </span>
              </span>
              <span className="num" role="cell">
                {formatPercent(cell.base)}
              </span>
              <span className="ac-ed" role="cell">
                <EdgeBar cell={cell} scale={scale} />
                <span className="ac-tx">
                  <b>{pts(cell.edge)}</b>
                  <small>{edgeRange(cell)}</small>
                </span>
              </span>
              {mae && (
                <span className="ac-mae" role="cell">
                  <b>{cell.mae != null && cell.mae_base != null ? formatFixed(cell.mae, 2) : "—"}</b>
                  <span>{cell.mae != null && cell.mae_base != null ? t("hitrate:page.maeLeague", { value: formatFixed(cell.mae_base, 2) }) : ""}</span>
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

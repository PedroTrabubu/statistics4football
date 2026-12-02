import { type CSSProperties, useMemo, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { getMatchRefereeStats } from "../api/client";
import type { Match, MatchResult, RefereeScope } from "../api/types";
import { formatFixed, formatLine, formatSeason, withPercent } from "../lib/format";
import {
  average,
  bookingPoints,
  cards,
  hitRate,
  matchPenalties,
  matchRedCards,
  streak,
  viewFrom,
  type TeamMatchView,
} from "../lib/markets";
import { refereeFacts, refereeFactText, type RefereeFact } from "../lib/patterns";
import { useApi } from "../lib/useApi";
import { Corner } from "./s4f/Corner";
import { Crest } from "./s4f/Crest";
import { InfoCard } from "./s4f/InfoCard";
import { ErrorView, LoadingView } from "./StatusView";

type TeamScope = "all" | "venue";

/** Por debajo de esto el porcentaje es poco fiable: se avisa. */
const LOW_SAMPLE = 5;
/** Una racha de 1 no dice nada: solo se muestran a partir de aqui. */
const MIN_STREAK = 2;

type Pick = (v: TeamMatchView) => number | null;
type Hit = (v: TeamMatchView) => boolean | null;

const pointsFor: Pick = (v) => bookingPoints(v.statsFor);
const pointsAgainst: Pick = (v) => bookingPoints(v.statsAgainst);
const cardsFor: Pick = (v) => cards(v.statsFor);
const cardsAgainst: Pick = (v) => cards(v.statsAgainst);
const sum = (a: Pick, b: Pick): Pick => (v) => {
  const x = a(v);
  const y = b(v);
  return x === null || y === null ? null : x + y;
};
const pointsTotal = sum(pointsFor, pointsAgainst);
const cardsTotal = sum(cardsFor, cardsAgainst);
const penaltiesFor: Pick = (v) => v.statsFor?.penalties ?? null;
const penaltiesAgainst: Pick = (v) => v.statsAgainst?.penalties ?? null;

const over = (value: Pick, line: number): Hit => (v) => {
  const x = value(v);
  return x === null ? null : x > line;
};
/** "Cada equipo": los dos equipos por encima de la linea. */
const eachOver = (a: Pick, b: Pick, line: number): Hit => (v) => {
  const x = a(v);
  const y = b(v);
  return x === null || y === null ? null : x > line && y > line;
};

/** `key`: su titulo, en matches:referee.section. Cada linea, "Más de X".
 * `info`: la (i) que explica cómo se cuentan. */
interface LineSection {
  key: string;
  info?: "points" | "cards";
  lines: { line: number; hit: Hit }[];
}

/** En el orden del mockup: del partido primero, luego de cada equipo y las rojas. */
const SECTIONS: LineSection[] = [
  {
    key: "pointsMatch",
    info: "points",
    lines: [15, 25, 35, 45, 55, 65].map((line) => ({ line, hit: over(pointsTotal, line) })),
  },
  {
    key: "cardsMatch",
    info: "cards",
    lines: [1.5, 2.5, 3.5, 4.5, 5.5, 6.5].map((line) => ({ line, hit: over(cardsTotal, line) })),
  },
  {
    key: "pointsEach",
    info: "points",
    lines: [5, 15, 25].map((line) => ({ line, hit: eachOver(pointsFor, pointsAgainst, line) })),
  },
  {
    key: "cardsEach",
    info: "cards",
    lines: [0.5, 1.5, 2.5].map((line) => ({ line, hit: eachOver(cardsFor, cardsAgainst, line) })),
  },
  {
    key: "redsMatch",
    lines: [0.5, 1.5].map((line) => ({ line, hit: over(matchRedCards, line) })),
  },
  {
    key: "penaltiesMatch",
    lines: [0.5, 1.5].map((line) => ({ line, hit: over(matchPenalties, line) })),
  },
];

/** Una media del perfil: la del árbitro con la de los dos equipos (y su a
 * favor / en contra). `digits`: decimales (los penaltis, raros, con dos). */
interface Profile {
  key: "bookingPoints" | "cards" | "redCards" | "penalties";
  total: Pick;
  parts: [Pick, Pick] | null;
  digits?: number;
}

/** Las de tarjetas; los penaltis van aparte, junto a su % de partidos. */
const PROFILE: Profile[] = [
  { key: "bookingPoints", total: pointsTotal, parts: [pointsFor, pointsAgainst] },
  { key: "cards", total: cardsTotal, parts: [cardsFor, cardsAgainst] },
  { key: "redCards", total: matchRedCards, parts: null },
];
const PENALTIES_PROFILE: Profile = { key: "penalties", total: matchPenalties, parts: [penaltiesFor, penaltiesAgainst], digits: 2 };

const anyRed = over(matchRedCards, 0.5);
const anyPenalty = over(matchPenalties, 0.5);

/** Tono del mapa de calor (los del córner): de menos del 20 % a 85 % o más. */
const SCALE = [20, 40, 55, 70, 85];
const heat = (pct: number | null) => (pct === null ? 0 : SCALE.filter((edge) => pct >= edge).length);

interface Column {
  key: "referee" | "home" | "away";
  /** Nombre corto (en el perfil y el mapa de calor). */
  label: string;
  /** Columna de un equipo: su escudo va junto a la etiqueta. */
  team?: string;
  views: TeamMatchView[];
}

function teamViews(matches: MatchResult[], teamId: number, onlyVenue: "home" | "away" | null): TeamMatchView[] {
  return matches
    .map((m) => viewFrom(m, m.home_team_id === teamId ? "home" : "away"))
    .filter((v): v is TeamMatchView => v !== null && (onlyVenue === null || v.venue === onlyVenue));
}

const refereeViews = (matches: MatchResult[]) =>
  matches.map((m) => viewFrom(m, "home")).filter((v): v is TeamMatchView => v !== null);

/** 08 · Árbitro de la ficha (frontend/DESIGN.md §5): árbitro designado frente a
 * los dos equipos, solo con partidos anteriores a este. Selectores con su
 * muestra, perfil del árbitro (sus medias con las de cada equipo), lo que ya
 * ha pasado con estos equipos (como los picks: córner y cuadritos) y las
 * líneas como mapa de calor. `history`: la liga, para descartar lo que pasa
 * casi siempre y para la media de expulsiones. */
export function RefereePanel({ match, history }: { match: Match; history?: MatchResult[] | null }) {
  const { t } = useTranslation();
  // Todas las temporadas por defecto: en una sola, el arbitro rara vez ha
  // pitado 3 partidos a un mismo equipo y no habria hechos que contar.
  const [refereeScope, setRefereeScope] = useState<RefereeScope>("all");
  const [teamScope, setTeamScope] = useState<TeamScope>("all");
  // Las dos muestras del árbitro, para enseñar cuántos partidos hay en cada botón.
  const seasonData = useApi(
    () => (match.referee ? getMatchRefereeStats(match.id, "season") : Promise.resolve(null)),
    [match.id, match.referee],
  );
  const allData = useApi(
    () => (match.referee ? getMatchRefereeStats(match.id, "all") : Promise.resolve(null)),
    [match.id, match.referee],
  );
  const { data, loading, error } = refereeScope === "season" ? seasonData : allData;
  const venue = teamScope === "venue";
  const facts = useMemo(
    () => (data ? refereeFacts(match, data.referee_matches, { venueOnly: venue, history }) : []),
    [data, match, venue, history],
  );

  if (!match.referee) {
    return (
      <p className="f-lead" style={{ marginTop: 10 }}>
        {t("matches:referee.notDesignated")}
      </p>
    );
  }
  if (loading && !data) return <LoadingView label={t("matches:referee.loading")} />;
  if (error) return <ErrorView message={t("matches:referee.error", { error })} />;
  if (!data) return null;

  const columns: Column[] = [
    { key: "referee", label: t("matches:referee.refereeShort"), views: refereeViews(data.referee_matches) },
    {
      key: "home",
      label: venue ? t("matches:referee.column.home", { team: match.home_team }) : match.home_team,
      team: match.home_team,
      views: teamViews(data.home_matches, match.home_team_id, venue ? "home" : null),
    },
    {
      key: "away",
      label: venue ? t("matches:referee.column.away", { team: match.away_team }) : match.away_team,
      team: match.away_team,
      views: teamViews(data.away_matches, match.away_team_id, venue ? "away" : null),
    },
  ];
  const seasonLabel = formatSeason(match.season);
  const refereeSample = columns[0].views.length;
  const teamCount = (scope: TeamScope) =>
    t("matches:referee.countPair", {
      home: teamViews(data.home_matches, match.home_team_id, scope === "venue" ? "home" : null).length,
      away: teamViews(data.away_matches, match.away_team_id, scope === "venue" ? "away" : null).length,
    });

  const groups: { label: string; buttons: { on: boolean; label: string; n: string | number; pick: () => void }[] }[] = [
    {
      label: t("matches:referee.refereeScope"),
      buttons: [
        {
          on: refereeScope === "season",
          label: t("matches:referee.scopeSeasonShort", { season: seasonLabel }),
          n: seasonData.data ? refereeViews(seasonData.data.referee_matches).length : "",
          pick: () => setRefereeScope("season"),
        },
        {
          on: refereeScope === "all",
          label: t("matches:referee.scopeAllShort"),
          n: allData.data ? refereeViews(allData.data.referee_matches).length : "",
          pick: () => setRefereeScope("all"),
        },
      ],
    },
    {
      label: t("matches:referee.teamScope"),
      buttons: [
        { on: !venue, label: t("matches:referee.teamAll"), n: teamCount("all"), pick: () => setTeamScope("all") },
        { on: venue, label: t("matches:referee.teamVenueLong"), n: teamCount("venue"), pick: () => setTeamScope("venue") },
      ],
    },
  ];

  return (
    <>
      <div className="rf-sel">
        {groups.map((g) => (
          <div key={g.label} className="rf-g">
            <span className="f-kick">{g.label}</span>
            <div className="seg" role="group" aria-label={g.label}>
              {g.buttons.map((b) => (
                <button key={b.label} className={b.on ? "on" : undefined} type="button" aria-pressed={b.on} onClick={b.pick}>
                  {b.label}
                  <span className="num rf-n">{b.n}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="f-note" style={{ marginTop: 8 }}>
        <Trans
          i18nKey={refereeScope === "season" ? "matches:referee.summary.season" : "matches:referee.summary.all"}
          count={refereeSample}
          values={{ name: match.referee, season: seasonLabel }}
          components={{ bold: <strong /> }}
        />{" "}
        {t("matches:referee.teamsSeason", { season: seasonLabel })}
      </p>
      {refereeSample < LOW_SAMPLE && (
        <p className="f-note" style={{ marginTop: 4 }}>
          {refereeSample === 0
            ? t(refereeScope === "season" ? "matches:referee.noneSeason" : "matches:referee.noneLeague", {
                name: match.referee,
                season: seasonLabel,
              })
            : t("matches:referee.few", { count: refereeSample, name: match.referee })}
          {refereeScope === "season" && ` ${t("matches:referee.tryAllSeasons")}`}
        </p>
      )}

      <p className="sum-group" style={{ marginTop: 24 }}>
        {t("matches:referee.profileTitle")}
      </p>
      <div className="rf-prof">
        {PROFILE.map((p) => (
          <ProfileTile key={p.key} profile={p} columns={columns} league={match.league_code} />
        ))}
        <RateTile label={t("matches:referee.expulsions")} hit={anyRed} views={columns[0].views} history={history ?? null} />
        <ProfileTile profile={PENALTIES_PROFILE} columns={columns} league={match.league_code} />
        <RateTile label={t("matches:referee.penaltyMatches")} hit={anyPenalty} views={columns[0].views} history={history ?? null} />
      </div>
      <p className="rf-leg">
        <i />
        {t("matches:referee.profileLegend")}
      </p>

      <p className="sum-group" style={{ marginTop: 28 }}>
        {t("matches:referee.factsTitle")}
      </p>
      {facts.length === 0 ? (
        <p className="f-note" style={{ marginTop: 6 }}>
          {t(venue ? "matches:referee.factsNoneVenue" : "matches:referee.factsNone")}
        </p>
      ) : (
        facts.map((fact, i) => <FactRow key={`${fact.side}-${fact.family}-${fact.option.key}`} fact={fact} league={match.league_code} index={i} />)
      )}

      <p className="sum-group" style={{ marginTop: 28 }}>
        {t("matches:referee.linesTitle")}
      </p>
      <div className="hm-wrap">
        {SECTIONS.map((section) => (
          <Heatmap key={section.key} section={section} columns={columns} league={match.league_code} />
        ))}
      </div>
      <p className="hm-legend">
        {SCALE.concat(101).map((_, i) => (
          <span key={i}>
            <span className={`hm-sw h${i}`} />
            {t(`matches:referee.scale.h${i}`)}
          </span>
        ))}
        <span>{t("matches:referee.scaleStreak")}</span>
      </p>
      <p className="f-note" style={{ marginTop: 12, maxWidth: 900 }}>
        {t("matches:referee.footnote", { season: seasonLabel })}
      </p>
    </>
  );
}

/** Una media del árbitro, en grande, y debajo la de cada equipo con su barra;
 * la raya de cada barra es la media del árbitro. */
function ProfileTile({ profile, columns, league }: { profile: Profile; columns: Column[]; league: string }) {
  const { t } = useTranslation();
  const teams = columns.slice(1);
  const values = columns.map((c) => average(c.views, profile.total));
  const max = Math.max(...values.map((v) => v ?? 0)) * 1.15 || 1;
  const digits = profile.digits ?? 1;
  const fixed = (v: number | null) => (v === null ? "—" : formatFixed(v, digits));
  const width = (v: number | null) => (v === null ? 0 : (100 * v) / max);
  return (
    <div className="rf-t">
      <span className="f-kick">{t(`matches:referee.average.${profile.key}`)}</span>
      <span className="rf-big">
        <b className="cond num">{fixed(values[0])}</b>
        <span className="f-note">{t("matches:referee.perMatch")}</span>
      </span>
      {teams.map((c, i) => {
        const v = values[i + 1];
        const sub = profile.parts
          ? profile.parts
              .map((part, k) => {
                const x = average(c.views, part);
                return x === null ? "" : `${t(`matches:referee.average.${k ? "against" : "for"}`).toLowerCase()} ${formatFixed(x, digits)}`;
              })
              .filter(Boolean)
              .join(" · ")
          : "";
        return (
          <span key={c.key} className="rf-row" title={t("matches:referee.profileRowTitle", { team: c.label, value: fixed(v), referee: fixed(values[0]) })}>
            <span className="f-team">
              <Crest team={c.team!} league={league} size={20} />
              <span className="f-ell">{c.label}</span>
            </span>
            <b className="num">{fixed(v)}</b>
            <span className="rf-bar" aria-hidden="true">
              <span className={`rf-f ${c.key === "home" ? "k-h" : "k-a"}`} style={{ width: `${width(v)}%` }} />
              {values[0] !== null && <i style={{ left: `${width(values[0])}%` }} />}
            </span>
            {sub && <span className="rf-sub">{sub}</span>}
          </span>
        );
      })}
    </div>
  );
}

/** % de partidos del árbitro con un suceso raro (expulsión, penalti), junto
 * a lo habitual en la liga (`history`). Se da siempre con su muestra. */
function RateTile({ label, hit, views, history }: { label: string; hit: Hit; views: TeamMatchView[]; history: MatchResult[] | null }) {
  const { t } = useTranslation();
  const leagueViews = (history ?? []).map((m) => viewFrom(m, "home")).filter((v): v is TeamMatchView => v !== null);
  const rate = hitRate(views, { hit });
  const leagueRate = hitRate(leagueViews, { hit });
  if (rate.pct === null) return null;
  const pct = Math.round(rate.pct * 100);
  const league = leagueRate.pct === null ? null : Math.round(leagueRate.pct * 100);
  return (
    <div className="rf-t">
      <span className="f-kick">{label}</span>
      <span className="rf-big">
        <b className="cond num">{withPercent(String(pct))}</b>
        <span className="f-note">{t("matches:referee.rateN", { hits: rate.hits, count: rate.total })}</span>
      </span>
      <span className="rf-row">
        <span>{t("matches:referee.refereeShort")}</span>
        <b className="num">{withPercent(String(pct))}</b>
        <span className="rf-bar" aria-hidden="true">
          <span className="rf-f k-h" style={{ width: `${pct}%` }} />
          {league !== null && <i style={{ left: `${league}%` }} />}
        </span>
      </span>
      {league !== null && <span className="rf-sub">{t("matches:referee.leagueTick", { value: withPercent(String(league)) })}</span>}
    </div>
  );
}

/** Lo que ya ha pasado con este árbitro en los partidos de un equipo, como un
 * pick: córner con el %, cuadritos de cada partido y su muestra. */
function FactRow({ fact, league, index }: { fact: RefereeFact; league: string; index: number }) {
  const { t } = useTranslation();
  const { hits, total } = fact.rate;
  const pct = total ? Math.round((100 * hits) / total) : 0;
  return (
    <div className="rf-fact">
      <Corner pct={pct} size={44} low={fact.smallSample} delay={`${(0.1 + index * 0.06).toFixed(2)}s`} />
      <span>
        <b className="cond num" style={{ display: "block", fontSize: 30, lineHeight: 1 }}>
          {pct}
          <span style={{ fontSize: "0.55em" }}> %</span>
        </b>
        <span className="f-note num">
          {hits}/{total}
        </span>
      </span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          <Crest team={fact.team} league={league} size={24} />
          <span style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>{refereeFactText(fact)}</span>
        </span>
        <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 14px", marginTop: 6, paddingLeft: 34 }}>
          <span className="f-qs" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className={i < hits ? "f-q h" : "f-q m"} />
            ))}
          </span>
          {fact.smallSample && (
            <span className="f-sample" style={{ margin: 0 }}>
              <span className="f-hatch" aria-hidden="true" />
              {t("matches:referee.smallSampleShort")}
            </span>
          )}
          {fact.refereeAverage && (
            <span className="f-note">
              {t("matches:referee.refereeAverage", {
                count: fact.refereeAverage.matches,
                value: formatFixed(fact.refereeAverage.value, 1),
                label: fact.refereeAverage.label,
              })}
            </span>
          )}
        </span>
      </span>
    </div>
  );
}

/** Un mercado como mapa de calor: una fila por árbitro y equipo, una columna
 * por línea; cada celda, el % de partidos que la superan (tonos del córner) y
 * la racha si la hay. */
function Heatmap({ section, columns, league }: { section: LineSection; columns: Column[]; league: string }) {
  const { t } = useTranslation();
  const title = t(`matches:referee.section.${section.key}`);
  return (
    <div className="hm" role="table" aria-label={title} style={{ "--n": section.lines.length } as CSSProperties}>
      <p className="hm-title">
        {title}
        {section.info && (
          <InfoCard label={t(`matches:referee.info.${section.info}Label`)} title={title} style={{ left: 0, transform: "none", width: 340 }}>
            <span className="tip-p">{t(`matches:referee.info.${section.info}`)}</span>
          </InfoCard>
        )}
      </p>
      <div className="hm-row hm-head" role="row">
        <span role="columnheader">{t("matches:referee.overHead")}</span>
        {section.lines.map((l) => (
          <span key={l.line} role="columnheader">
            {formatLine(l.line)}
          </span>
        ))}
      </div>
      {columns.map((c) => (
        <div key={c.key} className="hm-row" role="row">
          <span className="hm-who" role="rowheader">
            {c.team && <Crest team={c.team} league={league} size={20} />}
            <span className="f-ell">{c.label}</span>
          </span>
          {section.lines.map((l) => {
            const rate = hitRate(c.views, { hit: l.hit });
            const pct = rate.pct === null ? null : Math.round(rate.pct * 100);
            const run = streak(c.views, l.hit);
            const text = pct === null ? "—" : withPercent(String(pct));
            const detail = rate.pct === null ? text : t("matches:referee.lineTitle", { hits: rate.hits, count: rate.total });
            return (
              <span
                key={l.line}
                className={`hm-c h${heat(pct)}`}
                role="cell"
                title={`${c.label} · ${t("markets:option.over", { line: formatLine(l.line) }).toLowerCase()}: ${detail}${
                  run >= MIN_STREAK ? ` · ${t("matches:referee.streak", { n: run })}` : ""
                }`}
              >
                <b>{text}</b>
                {run >= MIN_STREAK && <small>{t("matches:referee.streakShort", { n: run })}</small>}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { Match, MatchPicksResponse, MatchResult } from "../../api/types";
import type { DuelForecast } from "../../lib/cornerDuel";
import { formatCardDay, formatCardTime, formatFixed, formatSeason, formatSignedPoints, joinParts, withPercent } from "../../lib/format";
import { matchPickKindLabel, matchPickNote, matchPickText } from "../../lib/matchPick";
import {
  agreesWithDuel,
  duelInlineText,
  evidenceText,
  RIVAL_STATE_LABEL,
  strengthLabel,
  type ProbablePick,
  type Strength,
} from "../../lib/patterns";
import { BAND_LABEL, isCalibratedLeague, predictabilityNote, type Band } from "../../lib/predictability";
import { TEST_SEASON } from "../../lib/predictabilityText";
import { roundTo100 } from "../../lib/resultProbabilities";
import { matchPath } from "../../lib/routes";
import { useMatchPredictability } from "../../lib/usePredictability";
import { Corner } from "../s4f/Corner";
import { Crest } from "../s4f/Crest";
import { PopCard } from "../s4f/InfoCard";
import { TeamLabel } from "../s4f/TeamLabel";

/** Un pick y, si el partido ya se jugó, si se cumplió (sin `hit`: pendiente; null: sin dato). */
export interface CardPick {
  pick: ProbablePick;
  hit?: boolean | null;
}

const P = "picks:probablePage.";
const pct0 = (x: number) => withPercent(String(Math.round(x)));
const pct1 = (x: number) => withPercent(formatFixed(x * 100, 1));
const BANDS: Band[] = ["baja", "media", "alta"];

function StrengthMeter({ strength, title }: { strength: Strength; title?: string }) {
  return (
    <span className={`str-m ${strength}`} title={title}>
      <span className="str-bars" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {strengthLabel(strength)}
    </span>
  );
}

/** Tarjeta de un partido en Picks probables (frontend/DESIGN.md §5): cabecera
 * con los dos equipos (enlace a la ficha), predecibilidad y aciertos, el pick
 * del partido, sus picks (con ✓/✗ si ya se jugó) y el duelo de córners. Con
 * un filtro de fuerza, solo los picks de esa fuerza. */
export function PickCard({
  match,
  results,
  duel,
  duelPicks: allDuelPicks,
  history = null,
  strength = null,
  matchPicks,
}: {
  match: Match;
  /** Todos los picks del partido (la predecibilidad se calcula con todos). */
  results: CardPick[];
  duel: DuelForecast | null;
  duelPicks: CardPick[];
  /** Partidos de la liga: solo para la predecibilidad de un partido por jugar. */
  history?: MatchResult[] | null;
  strength?: Strength | null;
  /** Picks del partido de la lista (una sola petición para todas las tarjetas); `undefined` mientras llega. */
  matchPicks: MatchPicksResponse | null | undefined;
}) {
  const { t } = useTranslation();
  const played = match.status === "historical";
  const keep = (r: CardPick) => strength === null || r.pick.strength === strength;
  const shown = results.filter(keep);
  // Del duelo, solo los que su modelo no contradice (agreesWithDuel).
  const duelPicks = allDuelPicks.filter((r) => keep(r) && agreesWithDuel(r.pick, duel));
  const decided = shown.filter((r) => r.hit === true || r.hit === false);
  const hits = decided.filter((r) => r.hit).length;
  const withBase = decided.filter((r) => r.pick.leagueRate !== null);
  const expected = withBase.reduce((sum, r) => sum + r.pick.leagueRate!, 0);
  const day = formatCardDay(match.date).replace(",", "");
  const time = formatCardTime(match.date);
  const when = joinParts(day, time);
  const aria = played
    ? t(`${P}card.ariaPlayed`, { home: match.home_team, away: match.away_team, homeGoals: match.home_goals, awayGoals: match.away_goals, when })
    : t(`${P}card.ariaNext`, { home: match.home_team, away: match.away_team, when });

  return (
    <article className={played ? "pm" : "pm pend"}>
      <Link className="pm-head" to={matchPath(match.id)} aria-label={aria}>
        <span className="pm-t h">
          <span><TeamLabel name={match.home_team} /></span>
          <Crest team={match.home_team} league={match.league_code} size={30} />
        </span>
        <span className="pm-mid">
          {played ? (
            <span className="score cond num">
              {match.home_goals}
              <i>–</i>
              {match.away_goals}
            </span>
          ) : time ? (
            <span className="kick cond num">{time}</span>
          ) : (
            <span className="kick tbd">{t("matches:card.tbd")}</span>
          )}
          <span className="pm-when">{played ? when : day}</span>
        </span>
        <span className="pm-t">
          <Crest team={match.away_team} league={match.league_code} size={30} />
          <span><TeamLabel name={match.away_team} /></span>
        </span>
      </Link>
      <div className="pm-meta">
        <PredictabilityMeta match={match} picks={results.map((r) => r.pick)} history={history} />
        {played && decided.length > 0 && (
          <span
            className="pm-hits"
            title={t(decided.length < shown.length ? `${P}cardTitleMissing` : `${P}cardTitle`, {
              hits,
              decided: decided.length,
              expected: formatFixed(expected, 1),
              base: withBase.length,
              missing: shown.length - decided.length,
            })}
          >
            <span className="f-qs" aria-hidden="true">
              {decided.map((r, i) => (
                <span key={i} className={r.hit ? "f-q h" : "f-q m"} />
              ))}
            </span>
            <span className="num">
              {hits}/{decided.length}
            </span>
            <span className="f-note" style={{ fontWeight: 500 }}>
              {t(`${P}card.hitsSuffix`)}
            </span>
          </span>
        )}
      </div>
      {matchPicks === undefined ? (
        <MatchPickWait />
      ) : (
        matchPicks && <MatchPickBlock match={match} entry={matchPicks.matches[String(match.id)]} kinds={matchPicks.kinds} />
      )}
      {shown.length === 0 ? (
        <p className="pm-empty">{t(`${P}noPicks`)}</p>
      ) : (
        <div>
          {shown.map((r) => (
            <PickRow key={`${r.pick.side}-${r.pick.family}-${r.pick.option.key}`} result={r} league={match.league_code} />
          ))}
        </div>
      )}
      <DuelBlock match={match} forecast={duel} picks={duelPicks} played={played ? (match as MatchResult) : null} />
    </article>
  );
}

/** «Predecibilidad Alta 72/100» con su escala de tres bandas; en la (i), qué
 * mide, cómo acertó esa banda y si las bandas se separan. */
function PredictabilityMeta({ match, picks, history }: { match: Match; picks: ProbablePick[]; history: MatchResult[] | null }) {
  const { t } = useTranslation();
  const { data, value } = useMatchPredictability(match, picks, history);
  if (!isCalibratedLeague(match.league_code)) {
    return (
      <span className="f-note" title={t("picks:predictability.uncalibratedTitle")}>
        {t("picks:predictability.chipUncalibrated")}
      </span>
    );
  }
  if (!data || value === null) return <span />;
  if (value === "sin-picks") return <span className="f-note">{t("picks:predictability.chipNoPicks")}</span>;
  const index = Math.round(value.index);
  const band = BAND_LABEL[value.band];
  const season = data.bands?.[TEST_SEASON] ? TEST_SEASON : Object.keys(data.bands ?? {}).sort().pop();
  const stats = season ? data.bands?.[season]?.all?.[value.band] : null;
  const sep = data.summary?.[TEST_SEASON]?.separation;
  return (
    <PopCard
      className="pm-pd"
      label={t(`${P}card.predictabilityInfo`)}
      lead={
        <>
          <span className="f-note">{t(`${P}card.predictability`)}</span>
          <b>{band}</b>
          <span className="num f-note">{index}/100</span>
          <span className="pd-scale" aria-hidden="true">
            <span className="pd-bands">
              {BANDS.map((b, i) => (
                <span key={b} className={`pd-band b${i}${b === value.band ? " on" : ""}`}>
                  <i />
                </span>
              ))}
            </span>
            <span className="pd-mark" style={{ left: `${index}%` }} />
          </span>
        </>
      }
    >
      <span className="pop-h">
        <span className="pop-k cond">{t(`${P}card.predictability`)}</span>
        <span className="pop-v">
          <b>{band}</b> · <span className="num">{index}/100</span>
        </span>
      </span>
      <span className="pop-p">{t(`${P}pop.definition`)}</span>
      <span className="pop-m">{t(match.status === "historical" ? `${P}pop.percentilePlayed` : `${P}pop.percentile`, { index })}</span>
      {season && stats && (
        <span className="pop-s">
          <span className="pop-sk">{t(`${P}pop.band`, { band, season: formatSeason(season) })}</span>
          <span className="pop-bar">
            <span className="mbar" aria-hidden="true">
              <span style={{ width: `${stats.hit_rate * 100}%` }} />
              <i style={{ left: `${stats.base * 100}%` }} />
            </span>
            <b className="num">{pct1(stats.hit_rate)}</b>
          </span>
          <span className="pop-lg">
            <Trans
              i18nKey={`${P}pop.barLegend`}
              values={{ base: pct1(stats.base) }}
              components={{ tick: <i className="pop-tk" />, num: <span className="num" /> }}
            />
          </span>
          <span className="pop-e">
            <b className="cond num">{t(`${P}pop.edge`, { edge: formatSignedPoints(stats.edge) })}</b>
            <span className="num">
              {t(`${P}pop.sample`, { low: formatSignedPoints(stats.low), high: formatSignedPoints(stats.high), count: stats.matches })}
            </span>
          </span>
          {stats.insufficient && <span className="pop-m">{t(`${P}pop.insufficient`)}</span>}
        </span>
      )}
      {sep && (
        <span className="pop-s">
          <span className="pop-sk">{t(`${P}pop.separation`, { season: formatSeason(TEST_SEASON) })}</span>
          <span className="pop-e">
            <b className="cond num">{t(`${P}pop.edge`, { edge: formatSignedPoints(sep[0]) })}</b>
            <span className="num">{t(`${P}pop.interval`, { low: formatSignedPoints(sep[1]), high: formatSignedPoints(sep[2]) })}</span>
          </span>
          <span className="pop-p">{t(sep[1] > 0 || sep[2] < 0 ? `${P}pop.separated` : `${P}pop.notSeparated`)}</span>
        </span>
      )}
      <span className="pop-f">{predictabilityNote()}</span>
    </PopCard>
  );
}

/** El pick del partido: su córner con la probabilidad del modelo, el texto con
 * el escudo de su equipo y, en la (i), cómo acertó antes ese tipo de pick. */
/** El hueco del pick del partido mientras llega: su nombre y una línea gris, para que no parezca que no hay y la
 * tarjeta no salte al llegar. */
function MatchPickWait() {
  const { t } = useTranslation();
  return (
    <div className="pm-mp pm-mp-wait" aria-busy="true">
      <span className="pm-mp-ph" aria-hidden="true" />
      <span style={{ minWidth: 0 }}>
        <span className="pm-mp-k">{t("picks:matchPick.title")}</span>
        <span className="pm-mp-sk" aria-hidden="true" />
      </span>
    </div>
  );
}

function MatchPickBlock({
  match,
  entry,
  kinds,
}: {
  match: Match;
  entry: MatchPicksResponse["matches"][string] | undefined;
  kinds: MatchPicksResponse["kinds"];
}) {
  const { t } = useTranslation();
  if (!entry || entry.status === "uncalibrated") return null;
  if (entry.status === "none" || !entry.pick) return <p className="pm-none">{t("picks:matchPick.lineNone")}</p>;
  const { pick } = entry;
  const model = Math.round(pick.p * 100);
  const kind = kinds[pick.kind];
  const team = pick.side === "home" ? match.home_team : pick.side === "away" ? match.away_team : null;
  const out = pick.hit === null ? "" : pick.hit ? t("picks:outcome.hit") : t("picks:outcome.miss");
  return (
    <div className={`pm-mp${pick.hit === null ? "" : pick.hit ? " is-y" : " is-n"}`}>
      <Corner pct={model} size={40} />
      <span style={{ minWidth: 0 }}>
        <PopCard
          label={t(`${P}card.matchPickInfo`)}
          lead={<span className="pm-mp-k">{t("picks:matchPick.title")}</span>}
          buttonStyle={{ width: 20, height: 20, fontSize: 11 }}
        >
          <span className="pop-h">
            <span className="pop-k cond">{t("picks:matchPick.title")}</span>
            <span className="pop-v">{matchPickKindLabel(pick.kind)}</span>
          </span>
          {kind && (
            <span className="pop-s pop-s0">
              <span className="pop-sk">{t(`${P}pop.matchPickHead`)}</span>
              <span className="pop-bar">
                <span className="mbar" aria-hidden="true">
                  <span style={{ width: `${kind.hit_rate * 100}%` }} />
                  <i style={{ left: `${kind.base * 100}%` }} />
                </span>
                <b className="num">{pct1(kind.hit_rate)}</b>
              </span>
              <span className="pop-lg">
                <Trans
                  i18nKey={`${P}pop.matchPickLegend`}
                  values={{ base: pct1(kind.base) }}
                  components={{ tick: <i className="pop-tk" />, num: <span className="num" /> }}
                />
              </span>
              <span className="pop-e">
                <b className="cond num">{t(`${P}pop.edge`, { edge: formatSignedPoints(kind.edge) })}</b>
                <span className="num">
                  {t(`${P}pop.matchPickSample`, { low: formatSignedPoints(kind.low), high: formatSignedPoints(kind.high), count: kind.n })}
                </span>
              </span>
              <span className="pop-m">{t(`${P}pop.matchPickBefore`)}</span>
            </span>
          )}
          <span className="pop-f">{matchPickNote()}</span>
        </PopCard>
        <span className="pm-mp-t">
          <span className="pm-mp-cr" aria-hidden="true">
            {team ? (
              <Crest team={team} league={match.league_code} size={22} />
            ) : (
              <>
                <Crest team={match.home_team} league={match.league_code} size={22} />
                <Crest team={match.away_team} league={match.league_code} size={22} />
              </>
            )}
          </span>
          <span>{matchPickText(pick, match.home_team, match.away_team)}</span>
        </span>
      </span>
      <span className="pm-mp-v">
        <b className="cond num" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {pick.hit !== null && <span className={pick.hit ? "mk ok" : "mk ko"} role="img" aria-label={out} title={out} />}
          {pct0(model)}
        </b>
        <span className="f-note num">{t(`${P}leagueShort`, { pct: pct0(pick.base * 100) })}</span>
      </span>
    </div>
  );
}

/** Un pick: marca (si ya se jugó), su córner y su %, lo que se espera y de
 * quién sale, lo habitual en la liga y su fuerza. */
function PickRow({ result, league }: { result: CardPick; league: string }) {
  const { t } = useTranslation();
  const { pick, hit } = result;
  const rate = Math.round((pick.rate.hits / pick.rate.total) * 100);
  const out =
    hit === true ? t("picks:outcome.hit") : hit === false ? t("picks:outcome.miss") : hit === null ? t(`${P}card.noData`) : "";
  return (
    <div className={`pr${hit === true ? " is-y" : hit === false ? " is-n" : ""}`}>
      <span className="pr-mk">
        {hit === true || hit === false ? (
          <span className={hit ? "mk ok" : "mk ko"} role="img" aria-label={out} title={out} />
        ) : hit === null ? (
          <span className="f-note" role="img" aria-label={out} title={out}>
            –
          </span>
        ) : null}
      </span>
      <Corner pct={rate} size={30} />
      <span className="pr-pct">
        <b>{pct0(rate)}</b>
        <span>
          {pick.rate.hits}/{pick.rate.total}
        </span>
      </span>
      <span className="pr-txt">
        <span className="pr-st">{pick.text}</span>
        <span className="pr-who">
          <span>
            <Crest team={pick.team} league={league} size={16} />
            {pick.team}
          </span>
          {pick.leagueRate !== null && <span title={t(`${P}card.leagueTitle`)}>{t(`${P}leagueShort`, { pct: pct0(pick.leagueRate * 100) })}</span>}
        </span>
      </span>
      <span className="pr-side">
        <StrengthMeter strength={pick.strength} title={t("picks:strength.hint")} />
      </span>
    </div>
  );
}

/** Duelo de córners: quién saca más (barra de tres), si se cumplió el
 * favorito y los picks muy probables del duelo. */
function DuelBlock({
  match,
  forecast,
  picks,
  played,
}: {
  match: Match;
  forecast: DuelForecast | null;
  picks: CardPick[];
  played: MatchResult | null;
}) {
  const { t } = useTranslation();
  if (!forecast) {
    return (
      <p className="pm-none">
        <b>{t("picks:duel.title")}</b>: {t(`${P}card.duelNoData`)}
      </p>
    );
  }
  const raw = [forecast.home, forecast.draw, forecast.away];
  const probs = roundTo100(raw);
  const fav = raw[0] >= raw[1] && raw[0] >= raw[2] ? 0 : raw[2] >= raw[1] ? 2 : 1;
  const hc = played?.home_stats?.corners;
  const ac = played?.away_stats?.corners;
  const res = hc == null || ac == null ? -1 : hc > ac ? 0 : hc === ac ? 1 : 2;
  const favHit = res === fav;
  const ncols = probs.map((v) => `${Math.max(v, 16)}fr`).join(" ");
  const bcols = probs.map((v) => `${Math.max(v, 1)}fr`).join(" ");
  const aria = t(`${P}card.duelAria`, {
    home: match.home_team,
    away: match.away_team,
    homePct: pct0(probs[0]),
    drawPct: pct0(probs[1]),
    awayPct: pct0(probs[2]),
  });
  return (
    <div className="pm-duel">
      <p className="pm-duel-h">
        <b>{t("picks:duel.title")}</b>
        {res >= 0 && (
          <span className="num">
            {t(`${P}card.duelCorners`, { home: hc, away: ac })} ·{" "}
            <span className={favHit ? "f-chip f-out ok" : "f-chip f-out ko"}>{t(favHit ? `${P}card.duelFavHit` : `${P}card.duelFavMiss`)}</span>
          </span>
        )}
      </p>
      <span className="pf" role="img" aria-label={aria}>
        <span className="pf-nums" style={{ gridTemplateColumns: ncols }}>
          {probs.map((v, i) => (
            <span key={i} className={i === fav ? "n fav" : "n"}>
              {pct0(v)}
              {res >= 0 && i === fav && <span className={favHit ? "mk ok" : "mk ko"} />}
            </span>
          ))}
        </span>
        <span className="pf-bar" style={{ gridTemplateColumns: bcols }}>
          <span className="sl" />
          <span className="sd" />
          <span className="sv" />
        </span>
        <span className="pf-nums f-note" style={{ gridTemplateColumns: ncols }}>
          <span>{t("picks:duel.teamMore", { team: match.home_team })}</span>
          <span>{t("picks:duel.same")}</span>
          <span>{t("picks:duel.teamMore", { team: match.away_team })}</span>
        </span>
      </span>
      {picks.map((p) => (
        <DuelPickRow key={`${p.pick.side}-${p.pick.option.key}`} {...p} />
      ))}
    </div>
  );
}

function DuelPickRow({ pick, hit }: CardPick) {
  const { t } = useTranslation();
  const evidence = evidenceText(pick.rate.hits, pick.rate.total, pick.context);
  const state = RIVAL_STATE_LABEL[pick.rival.state];
  const note =
    pick.rival.rate && pick.rival.rate.total > 0
      ? t("picks:duel.evidenceWithRival", {
          evidence,
          state,
          team: pick.rival.team,
          text: duelInlineText(pick, true),
          hits: pick.rival.rate.hits,
          count: pick.rival.rate.total,
        })
      : t("picks:duel.evidenceNoRival", { evidence, state });
  return (
    <div className={`dp${hit === true ? " is-y" : hit === false ? " is-n" : ""}`}>
      <span className="dp-t">
        <span className="pm-mp-k">{t(`${P}card.duelPick`)}</span>
        <span style={{ display: "block", marginTop: 3 }}>
          {pick.team}: {duelInlineText(pick, false)}
        </span>
      </span>
      <span className="pr-side">
        <StrengthMeter strength={pick.strength} />
        {hit === null ? (
          <span className="f-note">{t("picks:duel.noData")}</span>
        ) : hit !== undefined ? (
          <span className={hit ? "f-chip f-out ok" : "f-chip f-out ko"}>{t(hit ? "picks:matchPick.hit" : "picks:matchPick.miss")}</span>
        ) : null}
      </span>
      <span className="f-note">{note}</span>
    </div>
  );
}

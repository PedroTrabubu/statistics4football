import { Trans, useTranslation } from "react-i18next";
import type { EloSide, MatchElo, MatchFeatures } from "../api/types";
import { formatDate, formatFixed, withPercent } from "../lib/format";
import { CmpHead, CmpRow, type Seg } from "./ficha/Compare";
import { Crest } from "./s4f/Crest";
import { InfoCard } from "./s4f/InfoCard";

/** V/E/D: verde, gris y rojo (excepción de DESIGN.md §1). */
const wdl = (f: { wins: number; draws: number; losses: number }): Seg[] => [
  { value: f.wins, kind: "hit" },
  { value: f.draws, kind: "neutral" },
  { value: f.losses, kind: "miss" },
];
/** Goles: a favor en el color del equipo, en contra en gris. */
const goalsSegs = (f: { goals_for: number; goals_against: number }): Seg[] => [
  { value: f.goals_for, kind: "fill" },
  { value: f.goals_against, kind: "neutral" },
];

const eloValue = (side: EloSide) => (side.elo !== null ? formatFixed(side.elo, 0) : "—");

/** Barra del rating en la nota: de 1250 a 1850, el rango habitual. */
const eloBar = (value: number) => Math.min(100, Math.max(4, ((value - 1250) / 600) * 100));

/** Expectativa clásica del Elo para el de más rating (ganar 1, empatar ½), en %. */
const expectedPct = (diff: number) => Math.round(100 / (1 + 10 ** (-diff / 400)));

/** Etiqueta de la fila de Elo: su (i) en ficha blanca con los dos ratings, lo
 * que se espera del duelo y por qué falta (si falta); debajo, la diferencia. */
function EloLabel({ elo, homeTeam, awayTeam, league }: { elo: MatchElo; homeTeam: string; awayTeam: string; league: string }) {
  const { t } = useTranslation();
  const { home, away } = elo;
  const diff = home.elo !== null && away.elo !== null ? Math.round(home.elo) - Math.round(away.elo) : null;
  const champions = home.missing === "champions";
  const reasons = champions
    ? [t("matches:statsPanel.eloMissing.champions")]
    : ([
        [homeTeam, home],
        [awayTeam, away],
      ] as const)
        .filter(([, side]) => side.missing !== null)
        .map(([team, side]) =>
          side.missing === "insufficient_history"
            ? t("matches:statsPanel.eloMissing.insufficient_history", { team, count: side.matches_rated ?? 0, min: elo.min_matches })
            : t("matches:statsPanel.eloMissing.not_generated", { team }),
        );
  const notes = [t("matches:statsPanel.eloTip.source"), t("matches:statsPanel.eloTip.comparable"), ...(champions ? [] : [t("matches:statsPanel.eloPromoted")])];
  return (
    <>
      {t("matches:statsPanel.elo")}{" "}
      <InfoCard
        label={t("matches:statsPanel.eloInfoLabel")}
        style={{ width: 330 }}
        title={
          <>
            <b>{t("matches:statsPanel.elo")}</b>
            {elo.computed_until && <span>{t("matches:statsPanel.eloTip.updated", { date: formatDate(elo.computed_until) })}</span>}
          </>
        }
      >
        {(
          [
            [homeTeam, home, "h"],
            [awayTeam, away, "a"],
          ] as const
        ).map(([team, side, cls]) => (
          <span key={cls} className="f-elo-row">
            <Crest team={team} league={league} size={20} />
            <span style={{ fontWeight: 600 }}>{team}</span>
            <b className="num">{eloValue(side)}</b>
            <span className="tip-track">{side.elo !== null && <i className={cls} style={{ width: `${eloBar(side.elo)}%` }} />}</span>
          </span>
        ))}
        {diff !== null && diff !== 0 && (
          <span className="f-elo-verdict">
            <b className="cond num" style={{ fontSize: 26, lineHeight: 1 }}>
              +{formatFixed(Math.abs(diff), 0)}
            </b>
            <span>
              <Trans
                i18nKey="matches:statsPanel.eloTip.expected"
                values={{ team: diff > 0 ? homeTeam : awayTeam, pct: withPercent(String(expectedPct(Math.abs(diff)))) }}
                components={{ bold: <strong /> }}
              />
            </span>
          </span>
        )}
        {[...reasons, ...notes].map((note) => (
          <span key={note} style={{ display: "block", marginTop: 6, opacity: 0.8 }}>
            · {note}
          </span>
        ))}
      </InfoCard>
      {diff !== null && (
        <span style={{ display: "block", marginTop: 2, fontSize: 12, color: "var(--muted)" }}>
          {diff === 0
            ? t("matches:statsPanel.eloEqual")
            : t("matches:statsPanel.eloDiff", { diff: formatFixed(Math.abs(diff), 0), team: diff > 0 ? homeTeam : awayTeam })}
        </span>
      )}
    </>
  );
}

/** 05 · Forma, primera parte (frontend/DESIGN.md §5): «Comparativa · últimos
 * N partidos» en espejo, de los puntos al Elo propio. */
export function StatsPanel({
  features,
  homeTeam,
  awayTeam,
  league,
}: {
  features: MatchFeatures;
  homeTeam: string;
  awayTeam: string;
  league: string;
}) {
  const { home_form, away_form, home_xg_form, away_xg_form, home_discipline, away_discipline, elo } = features;
  const { t } = useTranslation();
  const disciplineMatches = home_discipline.matches_with_data || away_discipline.matches_with_data;
  // Sin xG de ninguno de los dos (liga sin xG, o no está al día: el backend no
  // da una media atrasada), sin sus filas.
  const hasXg = home_xg_form.matches_with_data > 0 || away_xg_form.matches_with_data > 0;
  const fixed = (value: number | null | undefined, digits: number) => (value != null ? formatFixed(value, digits) : "—");

  return (
    <>
      <h3 className="f-h3 f-sub3">{t("matches:statsPanel.compareTitle", { count: home_form.matches_played || away_form.matches_played })}</h3>
      <div role="group" aria-label={t("matches:statsPanel.caption", { home: homeTeam, away: awayTeam })}>
        <CmpHead home={homeTeam} away={awayTeam} league={league} />
        <CmpRow label={t("matches:statsPanel.points")} home={home_form.points} away={away_form.points} values={[home_form.points, away_form.points]} />
        <CmpRow
          label={t("matches:statsPanel.wdl")}
          home={`${home_form.wins}-${home_form.draws}-${home_form.losses}`}
          away={`${away_form.wins}-${away_form.draws}-${away_form.losses}`}
          homeSegs={wdl(home_form)}
          awaySegs={wdl(away_form)}
        />
        <CmpRow
          label={t("matches:statsPanel.goals")}
          home={`${home_form.goals_for}/${home_form.goals_against}`}
          away={`${away_form.goals_for}/${away_form.goals_against}`}
          homeSegs={goalsSegs(home_form)}
          awaySegs={goalsSegs(away_form)}
        />
        {hasXg && (
          <>
            <CmpRow
              label={t("matches:statsPanel.xgFor")}
              home={fixed(home_xg_form.avg_xg_for, 2)}
              away={fixed(away_xg_form.avg_xg_for, 2)}
              values={[home_xg_form.avg_xg_for, away_xg_form.avg_xg_for]}
            />
            <CmpRow
              label={t("matches:statsPanel.xgAgainst")}
              home={fixed(home_xg_form.avg_xg_against, 2)}
              away={fixed(away_xg_form.avg_xg_against, 2)}
              values={[home_xg_form.avg_xg_against, away_xg_form.avg_xg_against]}
            />
          </>
        )}
        <CmpRow
          label={t("matches:statsPanel.cornersFor")}
          home={fixed(home_discipline.avg_corners_for, 1)}
          away={fixed(away_discipline.avg_corners_for, 1)}
          values={[home_discipline.avg_corners_for, away_discipline.avg_corners_for]}
        />
        <CmpRow
          label={t("matches:statsPanel.cornersAgainst")}
          home={fixed(home_discipline.avg_corners_against, 1)}
          away={fixed(away_discipline.avg_corners_against, 1)}
          values={[home_discipline.avg_corners_against, away_discipline.avg_corners_against]}
        />
        <CmpRow
          label={t("matches:statsPanel.yellowCards")}
          home={fixed(home_discipline.avg_yellow_cards, 1)}
          away={fixed(away_discipline.avg_yellow_cards, 1)}
          values={[home_discipline.avg_yellow_cards, away_discipline.avg_yellow_cards]}
        />
        <CmpRow
          label={t("matches:statsPanel.redCards")}
          home={fixed(home_discipline.avg_red_cards, 2)}
          away={fixed(away_discipline.avg_red_cards, 2)}
          values={[home_discipline.avg_red_cards, away_discipline.avg_red_cards]}
        />
        <CmpRow
          label={<EloLabel elo={elo} homeTeam={homeTeam} awayTeam={awayTeam} league={league} />}
          home={eloValue(elo.home)}
          away={eloValue(elo.away)}
          values={[elo.home.elo, elo.away.elo]}
        />
      </div>
      {disciplineMatches === 0 && <p className="f-note">{t("matches:statsPanel.noDiscipline")}</p>}
    </>
  );
}

import { useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { currentLocale } from "../i18n";
import { formatFixed } from "../lib/format";
import { stats, type GroupStats, type Habits, type MoneyHistory, type SettledBet } from "../lib/betHistory/analysis";
import { LOW_SAMPLE, euro, pct, roiPct, signedPp, toneClass } from "../lib/betHistory/format";
import { dimensionLabel, groupLabel } from "../lib/betHistory/labels";
import type { TeamGroup } from "../lib/betHistory/teams";
import { Crest } from "./s4f/Crest";
import {
  excludingPromotions,
  promoEvidence,
  wilson,
  type PromoEvidence,
  type PromoSplit,
} from "../lib/betHistory/promotions";
import {
  EMPTY_REAL_MONEY,
  realResult,
  WHOLE_ACCOUNT,
  type RealMoney,
  type RealMoneyByBook,
} from "../lib/betHistory/storage";
import { BOOKMAKER_LABELS, type Bookmaker } from "../lib/betHistory/types";

/** «poco fiable», con su rayado, junto a una cifra de menos de LOW_SAMPLE apuestas. */
export function LowSampleTag({ n }: { n: number }) {
  const { t } = useTranslation();
  if (n >= LOW_SAMPLE) return null;
  return (
    <span className="lowt" title={t("mybets:lowSample.title", { n: LOW_SAMPLE })}>
      {t("mybets:lowSample.label")}
    </span>
  );
}

function Chev({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** Cabecera de sección: título y, a la derecha, una nota corta. */
export function SectionHead({ title, note }: { title: string; note?: string }) {
  return (
    <div className="vsec-h">
      <h3 className="cond">{title}</h3>
      {note && <span className="f-note">{note}</span>}
    </div>
  );
}

/** Desglose fijo debajo del bloque principal: con y sin promoción, que suman el total. */
export function PromoSplitCards({ split }: { split: PromoSplit }) {
  const { t } = useTranslation();
  const { withPromo: a, withoutPromo: b, total } = split;
  const card = (g: GroupStats, title: string) => (
    <div key={title}>
      <h4 className="cond" style={{ display: "flex", alignItems: "center", fontSize: 22 }}>
        {title}
        <LowSampleTag n={g.bets} />
      </h4>
      <dl>
        <dt>{t("mybets:column.bets")}</dt>
        <dt>{t("mybets:column.hitRate")}</dt>
        <dt>{t("mybets:column.staked")}</dt>
        <dt>{t("mybets:column.profit")}</dt>
        <dt>{t("mybets:column.roi")}</dt>
        <dd>{g.bets}</dd>
        <dd>
          {pct(g.hitRate)} ({g.wins}/{g.decided})
        </dd>
        <dd>{euro(g.ownStaked)}</dd>
        <dd className={toneClass(g.profit)}>{euro(g.profit, true)}</dd>
        <dd className={toneClass(g.roi)}>{roiPct(g.roi)}</dd>
      </dl>
    </div>
  );
  return (
    <section aria-label={t("mybets:split.label")}>
      <div className="ps2">
        {card(a, t("mybets:column.withPromo"))}
        {card(b, t("mybets:column.withoutPromo"))}
      </div>
      <p className="f-note" style={{ marginTop: 8 }}>
        {t("mybets:split.note", {
          withBets: a.bets,
          withoutBets: b.bets,
          totalBets: total.bets,
          withProfit: euro(a.profit, true),
          withoutProfit: euro(b.profit, true),
          totalProfit: euro(total.profit, true),
        })}
      </p>
    </section>
  );
}

/**
 * Junto al beneficio: cuánto pesa la Supercuota (`promo`) en el resultado, el
 * resto de apuestas, con y sin promoción, y si su acierto se distingue del azar.
 */
export function SupercuotaPanel({ promo, settled, split }: { promo: string; settled: SettledBet[]; split: PromoSplit }) {
  const { t } = useTranslation();
  const own = stats(promo, settled.filter((r) => (r.bet.promotions ?? []).includes(promo)));
  const rest = stats(promo, excludingPromotions(settled, [promo]));
  const evidence = promoEvidence(settled, promo);
  const max = Math.max(Math.abs(own.profit), Math.abs(rest.profit)) || 1;
  const bar = (label: string, value: number) => (
    <div className="scp-r" key={label}>
      <span>{label}</span>
      <b className={toneClass(value)}>{euro(value, true)}</b>
      <span className="scp-t" aria-hidden="true">
        <span className={value >= 0 ? undefined : "n"} style={{ width: `${Math.max(2, (100 * Math.abs(value)) / max)}%` }} />
      </span>
    </div>
  );
  const mini = (label: string, g: GroupStats) => (
    <div key={label}>
      <span className="f-note">{t("mybets:supercuota.splitTitle", { label, n: g.bets })}</span>
      <b className={toneClass(g.profit)}>{euro(g.profit, true)}</b>
      <span className="f-note">{t("mybets:supercuota.roi", { roi: roiPct(g.roi) })}</span>
    </div>
  );
  const label = t("mybets:supercuota.without", { promo });
  return (
    <section className="scp" aria-label={label}>
      <span className="hd-k">{label}</span>
      <b className={`scp-v ${toneClass(rest.profit)}`}>{euro(rest.profit, true)}</b>
      {own.profit > 0 && rest.profit <= 0 && <p style={{ fontSize: 14, fontWeight: 700 }}>{t("mybets:supercuota.carries", { promo })}</p>}
      {bar(t("mybets:supercuota.promoRow", { promo, count: own.bets }), own.profit)}
      {bar(t("mybets:supercuota.restRow", { count: rest.bets }), rest.profit)}
      <div className="scp-tot">
        <span>{t("mybets:supercuota.total")}</span>
        <b className={toneClass(split.total.profit)}>{euro(split.total.profit, true)}</b>
      </div>
      <div className="scp-m">
        {mini(t("mybets:column.withPromo"), split.withPromo)}
        {mini(t("mybets:column.withoutPromo"), split.withoutPromo)}
      </div>
      {evidence?.ci && evidence.breakEven !== null && (
        <p className="f-note">
          {t(evidence.supported ? "mybets:supercuota.evidenceClear" : "mybets:supercuota.evidenceNoise", {
            promo,
            hit: pct(evidence.hitRate),
            low: pct(evidence.ci[0]),
            high: pct(evidence.ci[1]),
            need: pct(evidence.breakEven, 1),
          })}{" "}
          {t("mybets:evidence.past")}
        </p>
      )}
    </section>
  );
}

/** Un grupo de mercado, importe o cuota con lo que ganó o perdió y si eso se distingue del azar. */
export interface Spot {
  dimension: string;
  group: GroupStats;
  clear: boolean;
}

/** Dimensiones de «Dónde ganas y dónde pierdes». */
const SPOT_DIMENSIONS = ["Mercado (simples)", "Importe", "Cuota"];

/**
 * ¿Señal clara? El intervalo de Wilson (95 %) del acierto queda entero por
 * encima de lo que implicaban las cuotas si el grupo gana, o por debajo si pierde.
 */
function clearSignal(g: GroupStats): boolean {
  const ci = wilson(g.wins, g.decided);
  if (!ci || g.impliedRate === null) return false;
  return g.profit > 0 ? ci[0] > g.impliedRate : ci[1] < g.impliedRate;
}

/** Los `limit` grupos con más beneficio y los `limit` con más pérdida, con al menos LOW_SAMPLE apuestas. */
export function winLossSpots(dimensions: Record<string, GroupStats[]>, limit = 3): { wins: Spot[]; losses: Spot[] } {
  const spots = SPOT_DIMENSIONS.flatMap((dimension) =>
    (dimensions[dimension] ?? [])
      .filter((g) => g.bets >= LOW_SAMPLE)
      .map((group) => ({ dimension, group, clear: clearSignal(group) })),
  );
  return {
    wins: spots.filter((s) => s.group.profit > 0).sort((a, b) => b.group.profit - a.group.profit).slice(0, limit),
    losses: spots.filter((s) => s.group.profit < 0).sort((a, b) => a.group.profit - b.group.profit).slice(0, limit),
  };
}

function SpotList({ title, spots, empty }: { title: string; spots: Spot[]; empty: string }) {
  const { t } = useTranslation();
  return (
    <div>
      <h4 className="cond">{title}</h4>
      {spots.map(({ dimension, group: g, clear }) => (
        <div className="wl2-i" key={`${dimension}-${g.key}`}>
          <div className="wl2-h">
            <span>{t("mybets:winloss.item", { dimension: dimensionLabel(dimension), group: groupLabel(g.key) })}</span>
            <b className={toneClass(g.profit)}>{euro(g.profit, true)}</b>
          </div>
          <div className="wl2-m">
            <span>{t("mybets:winloss.bets", { count: g.bets })}</span>
            <span>{t("mybets:winloss.rates", { hit: pct(g.hitRate), implied: pct(g.impliedRate) })}</span>
            <span className={clear ? "sig" : "sig noise"}>{clear ? t("mybets:winloss.clear") : t("mybets:winloss.noise")}</span>
          </div>
        </div>
      ))}
      {spots.length === 0 && (
        <p className="f-note" style={{ marginTop: 10 }}>
          {empty}
        </p>
      )}
    </div>
  );
}

/** Dónde ganas y dónde pierdes: lo de más beneficio y lo de más pérdida, con su señal. */
export function WinLossBlock({ wins, losses }: { wins: Spot[]; losses: Spot[] }) {
  const { t } = useTranslation();
  if (wins.length === 0 && losses.length === 0) return null;
  return (
    <section className="vsec" id="donde-ganas">
      <SectionHead title={t("mybets:winloss.title")} note={t("mybets:sub.winloss", { n: LOW_SAMPLE })} />
      <p className="f-note" style={{ marginTop: 10, maxWidth: 980 }}>
        {t("mybets:winloss.note", { n: LOW_SAMPLE })}
      </p>
      <div className="wl2">
        <SpotList title={t("mybets:winloss.wins")} spots={wins} empty={t("mybets:winloss.emptyWins", { n: LOW_SAMPLE })} />
        <SpotList title={t("mybets:winloss.losses")} spots={losses} empty={t("mybets:winloss.emptyLosses", { n: LOW_SAMPLE })} />
      </div>
    </section>
  );
}

/** Evidencia estadística de una promoción: acierto necesario e intervalo de Wilson. */
export function PromoEvidenceCard({ e }: { e: PromoEvidence }) {
  const { t } = useTranslation();
  const b = <b />;
  return (
    <div>
      <h4 className="cond" style={{ display: "flex", alignItems: "center" }}>
        {e.promo}
        <LowSampleTag n={e.decided} />
      </h4>
      <p>
        <Trans i18nKey="mybets:evidence.bets" count={e.bets} components={{ bold: b }} /> ·{" "}
        <Trans i18nKey="mybets:evidence.wins" count={e.wins} values={{ decided: e.decided, pct: pct(e.hitRate) }} components={{ bold: b }} /> ·{" "}
        <Trans
          i18nKey="mybets:evidence.profit"
          values={{ profit: euro(e.profit, true) }}
          components={{ money: <b className={`seg-b ${toneClass(e.profit)}`} /> }}
        />
      </p>
      {e.breakEven !== null && e.avgOdds !== null && (
        <p className="f-note" style={{ color: "var(--ink2)" }}>
          <Trans i18nKey="mybets:evidence.breakEven" values={{ odds: formatFixed(e.avgOdds, 2), pct: pct(e.breakEven, 1) }} components={{ bold: b }} />
        </p>
      )}
      {e.ci && (
        <>
          <p className="f-note" style={{ color: "var(--ink2)" }}>
            <Trans i18nKey="mybets:evidence.interval" values={{ low: pct(e.ci[0]), high: pct(e.ci[1]) }} components={{ bold: b }} />
          </p>
          <span className="mbar g" aria-hidden="true" style={{ height: 8, marginTop: 4 }}>
            <span style={{ marginLeft: `${e.ci[0] * 100}%`, width: `${(e.ci[1] - e.ci[0]) * 100}%` }} />
            {e.breakEven !== null && <i style={{ left: `${e.breakEven * 100}%` }} />}
          </span>
          <span className="f-note" style={{ fontSize: 11 }}>
            {t("mybets:sub.evidence")}
          </span>
        </>
      )}
      <p className={e.supported ? "pos" : "f-note"} style={{ fontSize: 13 }}>
        {e.supported ? t("mybets:evidence.supported") : t("mybets:evidence.notSupported")} {t("mybets:evidence.past")}
      </p>
    </div>
  );
}

function HabitsColumn({ title, h, n }: { title: string; h: Habits; n: number }) {
  const { t } = useTranslation();
  const b = <b />;
  return (
    <div>
      <h4 className="cond">
        {title}
        <LowSampleTag n={n} />
      </h4>
      <ul>
        <li>
          <Trans i18nKey="mybets:habits.worst" count={h.longestLosingStreak} components={{ bold: b }} /> ·{" "}
          <Trans i18nKey="mybets:habits.best" count={h.longestWinningStreak} components={{ bold: b }} />
        </li>
        {h.stakeAfterLoss !== null && h.stakeAfterWin !== null && (
          <li>
            <Trans
              i18nKey="mybets:habits.stakes"
              values={{ afterLoss: euro(h.stakeAfterLoss), afterWin: euro(h.stakeAfterWin) }}
              components={{ bold: b }}
            />{" "}
            <span>{h.stakeAfterLoss > h.stakeAfterWin * 1.2 ? t("mybets:habits.chasing") : t("mybets:habits.notChasing")}</span>{" "}
            <span className="f-note">{t("mybets:habits.cases", { loss: h.afterLossSamples, win: h.afterWinSamples })}</span>
          </li>
        )}
      </ul>
    </div>
  );
}

export function HabitsBlock({
  all,
  allCount,
  withoutPromo,
  withoutPromoCount,
  hitRate,
  expectedStreak,
}: {
  all: Habits;
  allCount: number;
  withoutPromo: Habits;
  withoutPromoCount: number;
  hitRate: number | null;
  expectedStreak: number | null;
}) {
  const { t } = useTranslation();
  return (
    <section className="vsec" id="habitos">
      <SectionHead title={t("mybets:habits.title")} note={t("mybets:sub.habits")} />
      <div className="hb">
        <HabitsColumn title={t("mybets:habits.all")} h={all} n={allCount} />
        <HabitsColumn title={t("mybets:habits.withoutPromo")} h={withoutPromo} n={withoutPromoCount} />
      </div>
      <p className="f-note" style={{ marginTop: 12, maxWidth: 980 }}>
        {t("mybets:habits.fixedNote")}
      </p>
      <p className="f-note" style={{ marginTop: 6, maxWidth: 980 }}>
        {t("mybets:habits.normal")}
        {expectedStreak !== null && ` ${t("mybets:habits.expected", { pct: pct(hitRate), n: allCount, streak: expectedStreak })}`}
      </p>
    </section>
  );
}

/** Tarjetas que se ven sin pulsar «Ver todos». */
const TEAM_CARDS = 12;

/** Pelota de tenis: hace de escudo en las tarjetas de los tenistas. */
function TennisBall() {
  // Ids únicos: hay una pelota por tenista en la misma página. Sin los signos
  // de useId (":", "«"), que no siempre valen dentro de url(#...).
  const id = `ball${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <clipPath id={`${id}-clip`}>
          <circle cx="16" cy="16" r="14" />
        </clipPath>
      </defs>
      <circle cx="16" cy="16" r="14" fill="#CFE23A" />
      <g clipPath={`url(#${id}-clip)`} fill="none" stroke="#FDFDF5" strokeWidth="1.8" strokeLinecap="round">
        <path d="M2.5 4.5C12 10 12 22 2.5 27.5" />
        <path d="M29.5 4.5C20 10 20 22 29.5 27.5" />
      </g>
      <circle cx="16" cy="16" r="14" fill="none" stroke="rgba(0, 0, 0, 0.18)" strokeWidth="0.8" />
    </svg>
  );
}

function TeamCard({ g, bar = true }: { g: TeamGroup; bar?: boolean }) {
  const { t } = useTranslation();
  const gap = g.hitRate !== null && g.impliedRate !== null ? g.hitRate - g.impliedRate : null;
  return (
    <div className="tcd">
      <div className="tcd-h">
        {g.sport === "Tenis" ? <TennisBall /> : <Crest team={g.name} size={28} />}
        <span>{g.name}</span>
        <LowSampleTag n={g.bets} />
      </div>
      <div className="tcd-r">
        <b>{pct(g.hitRate)}</b>
        <span className="f-note">{t("mybets:teams.won", { wins: g.wins, decided: g.decided })}</span>
      </div>
      {bar && (
        <span className="mbar g" aria-hidden="true">
          <span style={{ width: `${(g.hitRate ?? 0) * 100}%` }} />
          {g.impliedRate !== null && <i style={{ left: `${g.impliedRate * 100}%` }} />}
        </span>
      )}
      <span>
        <Trans
          i18nKey="mybets:teams.implied"
          values={{ pct: pct(g.impliedRate), gap: signedPp(gap) }}
          components={{ gap: <span className={toneClass(gap)} /> }}
        />
      </span>
      <span>
        <Trans
          i18nKey="mybets:teams.profit"
          values={{ profit: euro(g.profit, true) }}
          components={{ bold: <b className={`seg-b ${toneClass(g.profit)}`} /> }}
        />
        {g.roi !== null && <span className={`f-note ${toneClass(g.roi)}`}>{t("mybets:teams.roi", { roi: roiPct(g.roi) })}</span>}
      </span>
    </div>
  );
}

/** De más a menos apuestas; los de menos de LOW_SAMPLE, plegados al final con su aviso. */
function TeamCards({ title, groups }: { title: string; groups: TeamGroup[] }) {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  const [fewOpen, setFewOpen] = useState(false);
  if (groups.length === 0) return null;
  const sorted = [...groups].sort((a, b) => b.bets - a.bets || a.name.localeCompare(b.name, currentLocale()));
  const main = sorted.filter((g) => g.bets >= LOW_SAMPLE);
  const few = sorted.filter((g) => g.bets < LOW_SAMPLE);
  const shown = showAll ? main : main.slice(0, TEAM_CARDS);
  return (
    <>
      <h4 className="cond" style={{ marginTop: 22, fontSize: 26 }}>
        {title}
      </h4>
      {main.length === 0 && <p className="f-note">{t("mybets:teams.noneMain", { n: LOW_SAMPLE })}</p>}
      {main.length > 0 && (
        <div className="tcs">
          {shown.map((g) => (
            <TeamCard key={g.name} g={g} />
          ))}
        </div>
      )}
      {main.length > shown.length && (
        <button className="more" type="button" onClick={() => setShowAll(true)}>
          {t("mybets:teams.showAll", { n: main.length })}
        </button>
      )}
      {few.length > 0 && (
        <>
          <button className="fx" type="button" aria-expanded={fewOpen} onClick={() => setFewOpen((v) => !v)}>
            {t("mybets:teams.few", { count: few.length, n: LOW_SAMPLE })}
            <span className="lowt">{t("mybets:lowSample.label")}</span>
            <Chev />
          </button>
          {fewOpen && (
            <div className="tcs">
              {few.map((g) => (
                <TeamCard key={g.name} g={g} bar={false} />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

/** Equipos y tenistas, de más a menos apuestas, con cuánto aciertas en cada uno. */
export function TeamsSection({ groups }: { groups: TeamGroup[] }) {
  const { t } = useTranslation();
  if (groups.length === 0) return null;
  return (
    <section className="vsec" id="equipos">
      <SectionHead title={t("mybets:teams.title")} note={t("mybets:sub.teams")} />
      <p className="f-note" style={{ marginTop: 10, maxWidth: 980 }}>
        {t("mybets:teams.note")} {t("mybets:teams.order", { n: LOW_SAMPLE })}
      </p>
      <TeamCards title={t("mybets:teams.teams")} groups={groups.filter((g) => g.sport === "Fútbol")} />
      <TeamCards title={t("mybets:teams.players")} groups={groups.filter((g) => g.sport === "Tenis")} />
    </section>
  );
}

function parseEuros(raw: string): number | null {
  const s = raw.trim().replace(/[€\s]/g, "");
  if (!s) return null;
  // "1.234,56" o "1234.56"
  const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function toInput(n: number | null): string {
  return n === null ? "" : String(n).replace(".", ",");
}

type MoneyPeriod = { book: Bookmaker; period: string };

/** Campos del extracto; su rotulo, en mybets:realMoney.field.<campo>. */
const FIELDS = ["opening", "deposited", "withdrawn", "closing"] as const;

type Field = (typeof FIELDS)[number];

function fmtDay(d: string | null): string {
  return d ? new Date(d).toLocaleDateString(currentLocale(), { day: "numeric", month: "short", year: "numeric" }).replace(".", "") : "—";
}

/** El extracto de un año en una casa: lo apunta el usuario y se compara con sus apuestas de ese año. */
function RealMoneyYearCard({
  bookmaker,
  year,
  money,
  previousClosing,
  history,
  onSave,
}: {
  bookmaker: string;
  year: string;
  money: RealMoney;
  /** Saldo final del año anterior, si está apuntado: debería ser el inicial de este. */
  previousClosing: number | null;
  history: MoneyHistory;
  onSave: (m: RealMoney | null) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<Record<Field, string>>({
    opening: toInput(money.opening),
    deposited: toInput(money.deposited),
    withdrawn: toInput(money.withdrawn),
    closing: toInput(money.closing),
  });
  const result = realResult(money);
  const diff = result !== null ? Math.round((result - history.profit) * 100) / 100 : null;
  const openingMismatch = previousClosing !== null && money.opening !== null && Math.abs(previousClosing - money.opening) >= 0.01;

  function save() {
    const values = Object.fromEntries(FIELDS.map((key) => [key, parseEuros(draft[key])])) as Record<Field, number | null>;
    if (Object.values(values).every((v) => v === null)) {
      onSave(null);
      return;
    }
    // Los campos vacíos cuentan como 0: un año sin retiradas no necesita escribir "0".
    onSave({
      opening: values.opening ?? 0,
      deposited: values.deposited ?? 0,
      withdrawn: values.withdrawn ?? 0,
      closing: values.closing ?? 0,
      updatedAt: new Date().toISOString(),
    });
  }

  return (
    <div className="rm">
      <h4 className="cond">
        {bookmaker} · {year}
      </h4>
      <div className="rm-f">
        {FIELDS.map((key) => (
          <label key={key}>
            {t(`mybets:realMoney.field.${key}`)}
            <input
              inputMode="decimal"
              placeholder={key === "opening" && previousClosing !== null ? toInput(previousClosing) : "0,00"}
              value={draft[key]}
              onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
            />
          </label>
        ))}
      </div>
      <div className="imp-a" style={{ marginTop: 10 }}>
        <button className="btn pri" type="button" onClick={save}>
          {t("mybets:realMoney.save")}
        </button>
        <span className="f-note">{t("mybets:realMoney.emptyNote")}</span>
      </div>
      {result !== null && diff !== null && (
        <div className="rm-r">
          <p>
            <Trans
              i18nKey="mybets:realMoney.yearResult"
              values={{ year, result: euro(result, true) }}
              components={{ bold: <b className={`seg-b ${toneClass(result)}`} /> }}
            />
          </p>
          <p>
            <Trans
              i18nKey="mybets:realMoney.yearCalculated"
              count={history.bets}
              values={{ book: bookmaker, year, profit: euro(history.profit, true) }}
              components={{ bold: <b className={`seg-b ${toneClass(history.profit)}`} /> }}
            />
          </p>
          {openingMismatch && (
            <p style={{ fontSize: 13, color: "#9A6A00" }}>
              {t("mybets:realMoney.openingMismatch", { opening: euro(money.opening), year: Number(year) - 1, closing: euro(previousClosing) })}
            </p>
          )}
          {Math.abs(diff) < 1 ? (
            <p style={{ fontSize: 13 }}>{t("mybets:realMoney.match")}</p>
          ) : (
            <>
              <p style={{ marginTop: 6, fontSize: 13 }}>
                <Trans i18nKey="mybets:realMoney.difference" values={{ diff: euro(Math.abs(diff)) }} components={{ bold: <b /> }} />
              </p>
              <ul>
                <li>{t("mybets:realMoney.cause.missing", { from: fmtDay(history.first), to: fmtDay(history.last) })}</li>
                {history.pending > 0 && <li>{t("mybets:realMoney.cause.pending", { count: history.pending })}</li>}
                <li>{t("mybets:realMoney.cause.bonuses", { freebet: euro(history.freebetProfit, true) })}</li>
                <li>{t("mybets:realMoney.cause.december")}</li>
                <li>{t("mybets:realMoney.cause.otherProducts")}</li>
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Dinero real por año natural y casa, apuntado a mano a partir del extracto de
 * la cuenta, y la suma de todos los años. `period` es un año ("2026") o
 * WHOLE_ACCOUNT (lo apuntado antes de separar por años).
 */
export function RealMoneySection({
  books,
  year,
  realMoney,
  history,
  onSave,
}: {
  books: Bookmaker[];
  /** Año elegido arriba; null = todos (solo se ve el resumen). */
  year: string | null;
  realMoney: RealMoneyByBook;
  history: (p: MoneyPeriod) => MoneyHistory;
  onSave: (p: MoneyPeriod, m: RealMoney | null) => void;
}) {
  const { t } = useTranslation();
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const years = [...new Set(books.flatMap((book) => Object.keys(realMoney[book] ?? {})))]
    .filter((period) => period !== WHOLE_ACCOUNT)
    .sort()
    .reverse();
  // Un año, todas las casas: el total suma solo las casas con su extracto apuntado.
  const rows = years
    .map((y) => {
      const cells = books.map((book) => {
        const m = realMoney[book]?.[y];
        const result = m ? realResult(m) : null;
        const h = history({ book, period: y });
        return { book, result, calc: h.profit, hasBets: h.bets > 0 || h.pending > 0 };
      });
      const done = cells.filter((c) => c.result !== null);
      return {
        year: y,
        cells,
        real: round2(done.reduce((s, c) => s + (c.result ?? 0), 0)),
        calc: round2(done.reduce((s, c) => s + c.calc, 0)),
        // Casas que apostaron ese año pero sin extracto apuntado.
        missing: cells.filter((c) => c.result === null && c.hasBets).map((c) => c.book),
        any: done.length > 0,
      };
    })
    .filter((r) => r.any);
  const total = round2(rows.reduce((s, r) => s + r.real, 0));
  const totalCalc = round2(rows.reduce((s, r) => s + r.calc, 0));
  // Lo apuntado antes de separar por años, solo en las casas que aún no tienen ningún año apuntado.
  const wholeAccounts = books.filter(
    (book) => realMoney[book]?.[WHOLE_ACCOUNT] && !Object.keys(realMoney[book] ?? {}).some((period) => period !== WHOLE_ACCOUNT),
  );
  const byBook = books.length > 1;
  const bookNames = books.map((b) => BOOKMAKER_LABELS[b]).join(" + ");
  const selectedRow = rows.find((r) => r.year === year) ?? null;
  const joinBooks = (list: Bookmaker[]) => list.map((b) => BOOKMAKER_LABELS[b]).join(t("common:listAnd"));
  const gtc = `160px${byBook ? books.map(() => " 120px").join("") : ""} 130px 170px 110px`;

  return (
    <section className="vsec" id="dinero-real">
      <SectionHead title={year ? t("mybets:realMoney.titleYear", { year }) : t("mybets:realMoney.title")} note={t("mybets:sub.realMoney")} />
      <p className="f-note" style={{ marginTop: 10, maxWidth: 980 }}>
        {t("mybets:realMoney.note")}
      </p>
      {selectedRow && (
        <div className="rmt">
          <p style={{ fontSize: 15 }}>
            <Trans
              i18nKey={byBook ? "mybets:realMoney.yearTotalBooks" : "mybets:realMoney.yearTotal"}
              values={{ year: selectedRow.year, books: bookNames, total: euro(selectedRow.real, true) }}
              components={{ bold: <b className={`rmt-v ${toneClass(selectedRow.real)}`} /> }}
            />
          </p>
          {byBook && (
            <p style={{ marginTop: 6, fontSize: 14 }}>
              {selectedRow.cells.map((c, i) => (
                <span key={c.book}>
                  {i > 0 && " · "}
                  {BOOKMAKER_LABELS[c.book]}{" "}
                  {c.result !== null ? (
                    <b className={toneClass(c.result)}>{euro(c.result, true)}</b>
                  ) : (
                    <b className="f-note">{c.hasBets ? t("mybets:realMoney.notEntered") : t("mybets:realMoney.noBets")}</b>
                  )}
                </span>
              ))}
            </p>
          )}
          <p className="f-note" style={{ marginTop: 6 }}>
            {t("mybets:realMoney.calculated", { year: selectedRow.year, calc: euro(selectedRow.calc, true) })}
            {selectedRow.missing.length > 0 && ` ${t("mybets:realMoney.missingBooks", { books: joinBooks(selectedRow.missing) })}`}
          </p>
        </div>
      )}
      {year ? (
        <div className="rmc">
          {books.map((book) => {
            const money = realMoney[book]?.[year] ?? EMPTY_REAL_MONEY;
            const previous = realMoney[book]?.[String(Number(year) - 1)];
            return (
              // key: el formulario se recarga al cambiar de año o si los datos cambian por fuera (copia restaurada, datos borrados).
              <RealMoneyYearCard
                key={`${book}-${year}-${money.updatedAt ?? "vacío"}`}
                bookmaker={BOOKMAKER_LABELS[book]}
                year={year}
                money={money}
                previousClosing={previous?.closing ?? null}
                history={history({ book, period: year })}
                onSave={(m) => onSave({ book, period: year }, m)}
              />
            );
          })}
        </div>
      ) : (
        <p className="lead2" style={{ fontSize: 15 }}>
          {t("mybets:realMoney.chooseYear")}
        </p>
      )}

      {rows.length > 0 && (
        <>
          <h4 className="cond" style={{ marginTop: 22, fontSize: 24 }}>
            {t("mybets:year.title")}
          </h4>
          <div className="tb" role="table" aria-label={t("mybets:realMoney.title")}>
            <div className="tb-r tb-h" role="row" style={{ gridTemplateColumns: gtc }}>
              <span role="columnheader">{t("mybets:column.year")}</span>
              {byBook &&
                books.map((b) => (
                  <span key={b} role="columnheader">
                    {BOOKMAKER_LABELS[b]}
                  </span>
                ))}
              <span role="columnheader">{byBook ? t("mybets:realMoney.totalReal") : t("mybets:realMoney.resultReal")}</span>
              <span role="columnheader">{t("mybets:realMoney.calculatedColumn")}</span>
              <span role="columnheader">{t("mybets:column.difference")}</span>
            </div>
            {rows.map((r) => (
              <div key={r.year} className={r.year === year ? "tb-r on" : "tb-r"} role="row" style={{ gridTemplateColumns: gtc }}>
                <span role="cell">
                  {r.year}
                  {r.missing.length > 0 && <span className="lowt">{t("mybets:realMoney.missingTag", { books: joinBooks(r.missing) })}</span>}
                </span>
                {byBook &&
                  r.cells.map((c) => (
                    <span key={c.book} role="cell" className={toneClass(c.result)}>
                      {c.result !== null ? euro(c.result, true) : c.hasBets ? t("mybets:realMoney.missingCell") : "—"}
                    </span>
                  ))}
                <span role="cell" className={toneClass(r.real)} style={{ fontWeight: 800 }}>
                  {euro(r.real, true)}
                </span>
                <span role="cell" className={toneClass(r.calc)}>
                  {euro(r.calc, true)}
                </span>
                <span role="cell">{euro(round2(r.real - r.calc), true)}</span>
              </div>
            ))}
            {rows.length > 1 && (
              <div className="tb-r tot" role="row" style={{ gridTemplateColumns: gtc }}>
                <span role="cell">{t("mybets:realMoney.sumYears")}</span>
                {byBook && books.map((b) => <span key={b} role="cell" />)}
                <span role="cell" className={toneClass(total)} style={{ fontWeight: 800 }}>
                  {euro(total, true)}
                </span>
                <span role="cell" className={toneClass(totalCalc)}>
                  {euro(totalCalc, true)}
                </span>
                <span role="cell">{euro(round2(total - totalCalc), true)}</span>
              </div>
            )}
          </div>
          <p style={{ marginTop: 10, fontSize: 14 }}>
            <Trans
              i18nKey={`mybets:realMoney.summary.${byBook ? "books" : "one"}.${total >= 0 ? "won" : "lost"}`}
              values={{ books: joinBooks(books), amount: euro(Math.abs(total)) }}
              components={{ bold: <b className={`seg-b ${toneClass(total)}`} /> }}
            />
            {rows.some((r) => r.missing.length > 0) && ` ${t("mybets:realMoney.incomplete")}`}
          </p>
        </>
      )}

      {wholeAccounts.map((book) => {
        const money = realMoney[book]?.[WHOLE_ACCOUNT] ?? EMPTY_REAL_MONEY;
        const result = realResult(money);
        const h = history({ book, period: WHOLE_ACCOUNT });
        return (
          <div key={book} className="rm rm-whole">
            <h4 className="cond">{t("mybets:realMoney.whole.title", { book: BOOKMAKER_LABELS[book] })}</h4>
            <p style={{ marginTop: 8, fontSize: 14 }}>
              <Trans
                i18nKey="mybets:realMoney.whole.text"
                count={h.bets}
                values={{
                  deposited: euro(money.deposited),
                  withdrawn: euro(money.withdrawn),
                  closing: euro(money.closing),
                  result: euro(result, true),
                  profit: euro(h.profit, true),
                  book: BOOKMAKER_LABELS[book],
                }}
                components={{
                  result: <b className={`seg-b ${toneClass(result)}`} />,
                  profit: <b className={`seg-b ${toneClass(h.profit)}`} />,
                }}
              />
            </p>
            <p className="f-note" style={{ marginTop: 6 }}>
              {t("mybets:realMoney.whole.note")}
            </p>
            <div className="imp-a" style={{ marginTop: 10 }}>
              <button
                className="btn danger"
                type="button"
                style={{ marginLeft: 0 }}
                onClick={() => {
                  if (window.confirm(t("mybets:realMoney.whole.confirm", { book: BOOKMAKER_LABELS[book] }))) {
                    onSave({ book, period: WHOLE_ACCOUNT }, null);
                  }
                }}
              >
                {t("mybets:realMoney.whole.delete")}
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

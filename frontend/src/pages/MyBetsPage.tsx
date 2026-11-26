import { useMemo, useState, type ChangeEvent, type ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { PageHero } from "../components/PageHero";
import { FilterBar, FilterGroup } from "../components/s4f/Filters";
import { currentLocale, t } from "../i18n";
import { formatFixed } from "../lib/format";
import { MonthChart, ProfitEvolution } from "../components/mybets/BetsCharts";
import {
  HabitsBlock,
  LowSampleTag,
  SectionHead,
  TeamsSection,
  PromoEvidenceCard,
  PromoSplitCards,
  RealMoneySection,
  SupercuotaPanel,
  WinLossBlock,
  winLossSpots,
} from "../components/MyBetsSections";
import {
  DAY_PARTS,
  ODDS_BUCKETS,
  STAKE_BUCKETS,
  TYPE_ORDER,
  WEEKDAYS,
  betType,
  builderSelections,
  cumulativeProfit,
  dayPart,
  expectedLongestLosingStreak,
  groupBy,
  habits,
  hasPromotion,
  insights,
  monthLabel,
  monthlySplit,
  inPeriod,
  yearlySplit,
  NO_PROMOTION,
  oddsBucket,
  promotionGroups,
  settle,
  singleMarket,
  sportOf,
  stakeBucket,
  summarize,
  moneyHistory,
  weekday,
  yearKey,
  stats,
  type GroupStats,
  type MoneyHistory,
  type MonthSplit,
  type SettledBet,
  type Summary,
} from "../lib/betHistory/analysis";
import { looksLikeBet365, parseBet365History } from "../lib/betHistory/bet365";
import { exampleBets } from "../lib/betHistory/example";
import { LOW_SAMPLE, euro, pct, roiPct, roiPer100, signedPp, toneClass } from "../lib/betHistory/format";
import { dimensionLabel, groupLabel, warningLabel } from "../lib/betHistory/labels";
import { teamGroups } from "../lib/betHistory/teams";
import { getTeamCrest } from "../lib/logos";
import { excludingPromotions, fixedStakePromotions, promoEvidence, promoSplit } from "../lib/betHistory/promotions";
import {
  BackupError,
  backupFileName,
  clearBets,
  describeUpdate,
  exportBackup,
  hasRealMoney,
  loadBets,
  loadRealMoney,
  mergeBets,
  parseBackup,
  saveBets,
  saveRealMoney,
  type Backup,
  type BetUpdate,
  type RealMoney,
  type RealMoneyByBook,
  WHOLE_ACCOUNT,
} from "../lib/betHistory/storage";
import { BOOKMAKER_LABELS, type Bookmaker, type ParsedBet } from "../lib/betHistory/types";
import { parseWinamaxHistory } from "../lib/betHistory/winamax";
import "../styles/s4f-apuestas.css";

const BOOKMAKERS = Object.keys(BOOKMAKER_LABELS) as Bookmaker[];

/** Deportes sueltos (sin clasificar o con muy pocas apuestas) que en «Por deporte» van en una sola fila. */
const OTHER_SPORTS = new Set(["skialpin", "specialodds", "boxeo", "varios", "desconocido"]);
const OTHER_SPORTS_KEY = "Otros y sin clasificar";

function sportGroup(bet: ParsedBet): string {
  const sport = sportOf(bet);
  return OTHER_SPORTS.has(sport.toLowerCase()) ? OTHER_SPORTS_KEY : sport;
}

function sportGroupLabel(key: string): string {
  return key === OTHER_SPORTS_KEY ? t("mybets:sport.otherGroup") : groupLabel(key);
}

/** Mes en curso ("2026-11"), en hora local. */
function currentMonthKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** Columnas de las tablas de desglose (categoría, apuestas, acierto, implica, diferencia, apostado, beneficio, ROI). */
const BREAKDOWN_COLUMNS = "minmax(170px, 1.2fr) 74px minmax(190px, 1.5fr) 86px 86px 96px 104px 64px";

/** Un año ("2026") o toda la cuenta (WHOLE_ACCOUNT) de una casa. */
type MoneyPeriod = { book: Bookmaker; period: string };

type ImportTag = "added" | "updated";

/** Un error de importacion: `key`, la clave de su texto (sale del idioma
 * actual al pintarlo); `text`, un mensaje que no es nuestro. */
type ImportReport =
  | { kind: "error"; key: string; text?: string }
  | { kind: "cleared" }
  | {
      kind: "done";
      source: "html" | "backup";
      read: number;
      added: ParsedBet[];
      updated: BetUpdate[];
      unchanged: number;
      failed: number;
      withWarnings: number;
      total: number;
      saved: boolean;
    };

/** "Club Épsilon – Club Zeta (14/08)" o, en combinadas, el número de selecciones. */
function betTitle(b: ParsedBet): string {
  if (b.legs.length > 1) {
    return t("mybets:import.comboTitle", {
      type: b.typeLabel || t("mybets:import.combo"),
      participants: b.legs.map((l) => l.participants[0] ?? "?").join(", "),
    });
  }
  const leg = b.legs[0];
  if (!leg) return b.ref ?? b.id;
  return `${leg.participants.slice(0, 2).join(" – ")}${leg.eventDate ? ` (${leg.eventDate})` : ""}`;
}

/** El error de una copia o de lo pegado, para guardarlo en el informe. */
function importError(err: unknown): ImportReport {
  if (err instanceof BackupError) return { kind: "error", key: `mybets:backupError.${err.code}` };
  return err instanceof Error ? { kind: "error", key: "", text: err.message } : { kind: "error", key: "mybets:import.backupUnreadable" };
}

function Chev({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** Mi seguimiento (frontend/DESIGN.md §5): el historial de apuestas de Winamax
 * y bet365 del usuario, analizado y guardado solo en su navegador. */
export function MyBetsPage() {
  const { t } = useTranslation();
  const [bets, setBets] = useState<ParsedBet[]>(() => loadBets());
  const [report, setReport] = useState<ImportReport | null>(null);
  const [lastImport, setLastImport] = useState<Map<string, ImportTag>>(new Map());
  const [backupText, setBackupText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pasted, setPasted] = useState("");
  /** Panel de importar: abierto o cerrado a mano; null = abierto solo sin apuestas. */
  const [importChoice, setImportChoice] = useState<boolean | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [howTo, setHowTo] = useState<"winamax" | "bet365" | null>(null);
  /** Año natural elegido ("2026"), "all" para todos; null = el más reciente con apuestas. */
  const [yearChoice, setYearChoice] = useState<string | null>(null);
  const [book, setBook] = useState<Bookmaker | "">("");
  const [sport, setSport] = useState("");
  /** Mes elegido en la vista mensual ("2026-10"); tiene prioridad sobre el año. */
  const [month, setMonth] = useState<string | null>(null);
  const [realMoney, setRealMoney] = useState<RealMoneyByBook>(() => loadRealMoney());
  /** Datos de ejemplo: solo en memoria, nunca se guardan; null = las apuestas del usuario. */
  const [example, setExample] = useState<ParsedBet[] | null>(null);
  const shownBets = example ?? bets;
  const has = shownBets.length > 0;
  const importOpen = importChoice ?? !has;

  function resetFilters() {
    setYearChoice(null);
    setBook("");
    setSport("");
    setMonth(null);
  }

  function enterExample() {
    setExample(exampleBets());
    resetFilters();
  }

  /** Vuelve a las apuestas del usuario y descarta lo apuntado en el ejemplo. */
  function exitExample() {
    setExample(null);
    setRealMoney(loadRealMoney());
    resetFilters();
  }

  /** Guarda (o, con null, borra) el dinero real de una casa en un año o en toda la cuenta. En el ejemplo, solo en memoria. */
  function onSaveRealMoney({ book: k, period }: MoneyPeriod, m: RealMoney | null) {
    const periods = { ...realMoney[k] };
    if (m) periods[period] = m;
    else delete periods[period];
    const next = { ...realMoney, [k]: periods };
    setRealMoney(next);
    if (!example) saveRealMoney(next);
  }

  /** Restaura una copia: une las apuestas y, en cada casa y año sin dinero real apuntado aquí, toma el de la copia. */
  function restoreBackup(backup: Backup) {
    // Lo apuntado en el ejemplo no se mezcla con la copia.
    let next = example ? loadRealMoney() : realMoney;
    applyIncoming(backup.bets, 0, "backup");
    for (const k of BOOKMAKERS) {
      for (const [period, m] of Object.entries(backup.realMoney?.[k] ?? {})) {
        if (!hasRealMoney(next[k]?.[period])) next = { ...next, [k]: { ...next[k], [period]: m } };
      }
    }
    if (next !== realMoney) {
      setRealMoney(next);
      saveRealMoney(next);
    }
  }

  function importHtml(html: string) {
    // Una copia de seguridad pegada como texto (plan B si el navegador no deja subir o descargar archivos).
    if (/^\s*[[{]/.test(html)) {
      try {
        restoreBackup(parseBackup(html));
        setPasted("");
      } catch (err) {
        setReport(importError(err));
      }
      return;
    }
    const { bets: parsed, failed } = looksLikeBet365(html) ? parseBet365History(html) : parseWinamaxHistory(html);
    if (parsed.length === 0) {
      setReport({ kind: "error", key: "mybets:import.noBets" });
      return;
    }
    applyIncoming(parsed, failed, "html");
    setPasted("");
  }

  /** Une apuestas nuevas (de un HTML o de una copia) con las guardadas y muestra el resultado. */
  function applyIncoming(parsed: ParsedBet[], failed: number, source: "html" | "backup") {
    // Al importar de verdad se sale del ejemplo.
    if (example) exitExample();
    const { bets: merged, added, updated, unchanged } = mergeBets(bets, parsed);
    setBets(merged);
    setLastImport(new Map<string, ImportTag>([...added.map((b) => [b.id, "added"] as const), ...updated.map((u) => [u.after.id, "updated"] as const)]));
    setBackupText(null);
    setReport({
      kind: "done",
      source,
      read: added.length + updated.length + unchanged.length,
      added,
      updated,
      unchanged: unchanged.length,
      failed,
      withWarnings: parsed.filter((b) => b.warnings.length).length,
      total: merged.length,
      saved: saveBets(merged),
    });
  }

  function onDownloadBackup() {
    const content = exportBackup(bets, realMoney);
    setImportChoice(true);
    setReport(null);
    setBackupText(content);
    setCopied(false);
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = backupFileName();
    link.style.display = "none";
    // El enlace tiene que estar en la página para que todos los navegadores
    // respeten el clic, y el archivo no se libera hasta que la descarga empieza.
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function onCopyBackup() {
    if (!backupText) return;
    try {
      await navigator.clipboard.writeText(backupText);
      setCopied(true);
    } catch {
      // Sin acceso al portapapeles: el texto queda seleccionado en el cuadro para copiarlo a mano.
      const area = document.getElementById("backup-text") as HTMLTextAreaElement | null;
      area?.select();
    }
  }

  async function onRestore(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      restoreBackup(parseBackup(await file.text()));
    } catch (err) {
      setReport(importError(err));
    }
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) importHtml(await file.text());
    e.target.value = "";
  }

  function onClear() {
    clearBets();
    setBets([]);
    setRealMoney({});
    setLastImport(new Map());
    setConfirmClear(false);
    setBackupText(null);
    setReport({ kind: "cleared" });
  }

  const sports = useMemo(() => [...new Set(shownBets.map(sportOf))].sort((a, b) => a.localeCompare(b, "es")), [shownBets]);
  const books = useMemo(() => BOOKMAKERS.filter((k) => shownBets.some((b) => b.bookmaker === k)), [shownBets]);
  // Años naturales con apuestas, del más reciente al más antiguo.
  const allYears = useMemo(() => [...new Set(shownBets.map(yearKey).filter((y): y is string => y !== null))].sort().reverse(), [shownBets]);
  const year = yearChoice === "all" ? null : yearChoice && allYears.includes(yearChoice) ? yearChoice : (allYears[0] ?? null);

  // La casa y el deporte se aplican a todo, también a las vistas por año y por mes.
  const base = useMemo(() => shownBets.filter((b) => (!book || b.bookmaker === book) && (!sport || sportOf(b) === sport)), [shownBets, book, sport]);
  // El mes elegido (o, si no hay, el año) filtra el resto de la página.
  const filtered = useMemo(() => {
    if (month) return base.filter((b) => inPeriod(b, month));
    return year ? base.filter((b) => inPeriod(b, year)) : base;
  }, [base, month, year]);

  const settled = useMemo(() => filtered.map(settle).filter((r): r is SettledBet => r !== null), [filtered]);
  const baseSettled = useMemo(() => base.map(settle).filter((r): r is SettledBet => r !== null), [base]);
  const months = useMemo(() => monthlySplit(baseSettled), [baseSettled]);
  const years = useMemo(() => yearlySplit(baseSettled), [baseSettled]);

  // Para comparar con el dinero real: las apuestas de la casa en ese año (o todas), de todos los deportes.
  const moneyHistoryOf = useMemo(() => {
    const cache = new Map<string, MoneyHistory>();
    return ({ book: k, period }: MoneyPeriod): MoneyHistory => {
      const id = `${k}|${period}`;
      if (!cache.has(id)) {
        const rows = shownBets.filter((b) => b.bookmaker === k && (period === WHOLE_ACCOUNT || yearKey(b) === period));
        cache.set(id, moneyHistory(rows));
      }
      return cache.get(id) as MoneyHistory;
    };
  }, [shownBets]);

  function selectYear(key: string | null) {
    setYearChoice(key ?? "all");
    setMonth(null);
  }

  // Cifras de la cabecera: las del usuario o, sin apuestas propias (o en el ejemplo), las del ejemplo.
  const own = bets.length > 0 && !example;
  const exampleForHero = useMemo(() => (own ? null : (example ?? exampleBets())), [own, example]);
  const heroBets = exampleForHero ?? bets;
  const hero = useMemo(() => {
    const rows = heroBets.map(settle).filter((r): r is SettledBet => r !== null);
    const sum = summarize(heroBets, rows);
    const spots = winLossSpots(
      {
        "Cuota": groupBy(rows, (r) => oddsBucket(r.bet.odds), ODDS_BUCKETS.map((b) => b[2])),
        "Mercado (simples)": groupBy(rows, singleMarket),
        "Importe": groupBy(rows, stakeBucket, STAKE_BUCKETS.map((b) => b[2])),
      },
      1,
    );
    return { profit: sum.profit, settled: rows.length, win: spots.wins[0] ?? null, loss: spots.losses[0] ?? null };
  }, [heroBets]);
  const spotLabel = (d: string, key: string) => t("mybets:winloss.item", { dimension: dimensionLabel(d), group: groupLabel(key) });

  // Los filtros de la barra común: hasta 5 opciones en botones; con más, desplegable (DESIGN.md, «Barra de filtros»).
  const filterRow = (
    <>
      <FilterGroup label={t("mybets:filter.year")}>
        {allYears.length + 1 <= 5 ? (
          <div className="dseg" role="group" aria-label={t("mybets:filter.year")}>
            {allYears.map((y) => (
              <button key={y} type="button" className={year === y ? "on" : undefined} aria-pressed={year === y} onClick={() => selectYear(y)}>
                {t("mybets:filter.yearOption", { year: y })}
              </button>
            ))}
            <button type="button" className={year === null ? "on" : undefined} aria-pressed={year === null} onClick={() => selectYear(null)}>
              {t("mybets:filter.allYears")}
            </button>
          </div>
        ) : (
          <select className="fld" aria-label={t("mybets:filter.year")} value={year ?? ""} onChange={(e) => selectYear(e.target.value || null)}>
            {allYears.map((y) => (
              <option key={y} value={y}>
                {t("mybets:filter.yearOption", { year: y })}
              </option>
            ))}
            <option value="">{t("mybets:filter.allYears")}</option>
          </select>
        )}
      </FilterGroup>
      {books.length > 1 && (
        <FilterGroup label={t("mybets:filter.book")}>
          <div className="dseg" role="group" aria-label={t("mybets:filter.book")}>
            <button type="button" className={!book ? "on" : undefined} aria-pressed={!book} onClick={() => setBook("")}>
              {t("mybets:filter.allBooks")}
            </button>
            {books.map((k) => (
              <button key={k} type="button" className={book === k ? "on" : undefined} aria-pressed={book === k} onClick={() => setBook(k)}>
                {BOOKMAKER_LABELS[k]}
              </button>
            ))}
          </div>
        </FilterGroup>
      )}
      <FilterGroup label={t("mybets:filter.sport")}>
        {sports.length + 1 <= 5 ? (
          <div className="dseg" role="group" aria-label={t("mybets:filter.sport")}>
            <button type="button" className={!sport ? "on" : undefined} aria-pressed={!sport} onClick={() => setSport("")}>
              {t("mybets:filter.allSports")}
            </button>
            {sports.map((s) => (
              <button key={s} type="button" className={sport === s ? "on" : undefined} aria-pressed={sport === s} onClick={() => setSport(s)}>
                {groupLabel(s)}
              </button>
            ))}
          </div>
        ) : (
          <select className="fld" aria-label={t("mybets:filter.sport")} value={sport} onChange={(e) => setSport(e.target.value)}>
            <option value="">{t("mybets:filter.allSports")}</option>
            {sports.map((s) => (
              <option key={s} value={s}>
                {groupLabel(s)}
              </option>
            ))}
          </select>
        )}
      </FilterGroup>
      {month && (
        <button className="mchip" type="button" aria-label={t("mybets:filter.clearMonth")} onClick={() => setMonth(null)}>
          {t("mybets:filter.month", { month: monthLabel(month) })} <span aria-hidden="true">✕</span>
        </button>
      )}
    </>
  );

  return (
    <div className="mys">
      <PageHero
        title={t("nav:myBets")}
        bare
        aside={
          <div className="hn-ex">
            <p className="hn-cap">{own ? t("mybets:headline.capOwn") : t("mybets:headline.capExample", { count: heroBets.length })}</p>
            <div className="hn-f">
              <div className="hn-i">
                <span className="hn-v">
                  <b className={`cond num ${toneClass(hero.profit)}`}>{euro(hero.profit, true)}</b>
                  <span className="hn-l">{t("mybets:headline.profit")}</span>
                  <span className="hn-s">{t("mybets:headline.profitSub", { count: hero.settled })}</span>
                </span>
              </div>
              {hero.win && (
                <div className="hn-i">
                  <span className="hn-v">
                    <b className={`cond num ${toneClass(hero.win.group.profit)}`}>{euro(hero.win.group.profit, true)}</b>
                    <span className="hn-l">{t("mybets:headline.win")}</span>
                    <span className="hn-s">{spotLabel(hero.win.dimension, hero.win.group.key)}</span>
                  </span>
                </div>
              )}
              {hero.loss && (
                <div className="hn-i">
                  <span className="hn-v">
                    <b className={`cond num ${toneClass(hero.loss.group.profit)}`}>{euro(hero.loss.group.profit, true)}</b>
                    <span className="hn-l">{t("mybets:headline.loss")}</span>
                    <span className="hn-s">{spotLabel(hero.loss.dimension, hero.loss.group.key)}</span>
                  </span>
                </div>
              )}
            </div>
          </div>
        }
      />

      <div className="ir">
        <p className="ir-t">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 15V3" />
            <path d="m7 8 5-5 5 5" />
            <path d="M20 15v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4" />
          </svg>
          <span>
            <b>{!has ? t("mybets:strip.empty") : example ? t("mybets:strip.example", { count: example.length }) : t("mybets:strip.own", { count: bets.length })}</b>
            {" · "}
            {!has ? t("mybets:strip.emptySub") : example ? t("mybets:strip.exampleSub") : t("mybets:strip.ownSub")}
          </span>
        </p>
        <div className="hn-ab">
          {own && (
            <button className="btn ghost" type="button" onClick={onDownloadBackup}>
              {t("mybets:import.download", { n: bets.length })}
            </button>
          )}
          <button className="btn pri" type="button" aria-expanded={importOpen} onClick={() => setImportChoice(!importOpen)}>
            {importOpen ? t("mybets:import.close") : has ? t("mybets:strip.update") : t("mybets:strip.import")}
            <Chev />
          </button>
        </div>
      </div>
      {importOpen && (
        <div className="ir-p">
          <p className="f-note" style={{ maxWidth: 760, marginBottom: 12 }}>
            <Trans i18nKey="mybets:import.privacy" components={{ bold: <b className="seg-b" /> }} />
          </p>
          <div className="hlp imp" style={{ flex: "1 1 440px", maxWidth: 560, padding: "18px 20px", background: "var(--bg)", border: "1px solid var(--rule)" }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: "var(--muted)" }}>{t("mybets:strip.import")}</p>
            <textarea
              aria-label={t("mybets:import.textareaLabel")}
              placeholder={t("mybets:import.placeholder")}
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
            />
            <div className="imp-a">
              <button className="btn pri" type="button" aria-disabled={!pasted.trim()} onClick={() => pasted.trim() && importHtml(pasted)}>
                {t("mybets:import.analyze")}
              </button>
              <label className="btn ghost" title={t("mybets:import.uploadTitle")}>
                {t("mybets:import.upload")}
                <input type="file" accept=".html,.htm,.txt,text/html" onChange={onFile} />
              </label>
              {bets.length > 0 && (
                <button className="btn ghost" type="button" onClick={onDownloadBackup}>
                  {t("mybets:import.download", { n: bets.length })}
                </button>
              )}
              <label className="btn ghost" title={t("mybets:import.restoreTitle")}>
                {t("mybets:import.restore")}
                <input type="file" accept=".json,application/json" onChange={onRestore} />
              </label>
              {bets.length > 0 && (
                <button className="btn danger" type="button" onClick={() => setConfirmClear(true)}>
                  {t("mybets:import.clear")}
                </button>
              )}
            </div>
            {confirmClear && (
              <div className="rep err" role="alert">
                <p>{t("mybets:import.confirmClear")}</p>
                <div className="imp-a" style={{ marginTop: 8 }}>
                  <button className="btn danger" type="button" style={{ marginLeft: 0 }} onClick={onClear}>
                    {t("mybets:import.confirmYes")}
                  </button>
                  <button className="btn ghost" type="button" onClick={() => setConfirmClear(false)}>
                    {t("mybets:import.confirmNo")}
                  </button>
                </div>
              </div>
            )}
            {report && <ImportReportPanel report={report} onClose={() => setReport(null)} />}
            {backupText && (
              <div className="rep" role="status">
                <button className="rep-x" type="button" aria-label={t("mybets:import.close")} onClick={() => setBackupText(null)}>
                  ×
                </button>
                <p style={{ fontWeight: 600 }}>
                  <Trans
                    i18nKey="mybets:backup.ready"
                    count={bets.length}
                    values={{ file: backupFileName() }}
                    components={{ file: <span className="seg-code" /> }}
                  />
                </p>
                <p className="f-note" style={{ marginTop: 6 }}>
                  <Trans i18nKey="mybets:backup.help" components={{ file: <span className="seg-code" /> }} />
                </p>
                <div className="imp-a" style={{ marginTop: 8 }}>
                  <button className="btn pri" type="button" onClick={onCopyBackup}>
                    {copied ? t("mybets:backup.copied") : t("mybets:backup.copy")}
                  </button>
                </div>
                <textarea id="backup-text" readOnly aria-label={t("mybets:backup.label")} value={backupText} />
              </div>
            )}
            <div className="imp-how">
              {(["winamax", "bet365"] as const).map((k) => (
                <span key={k}>
                  <button className="fx" type="button" aria-expanded={howTo === k} onClick={() => setHowTo(howTo === k ? null : k)}>
                    {t(`mybets:howTo.${k}.title`)}
                    <Chev size={14} />
                  </button>
                </span>
              ))}
            </div>
            {howTo && (
              <ol className="imp-ol">
                {["step1", "step2", "step3", "step4"].map((s) => (
                  <li key={s}>
                    <Trans i18nKey={`mybets:howTo.${howTo}.${s}`} components={{ bold: <b className="seg-b" /> }} />
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}

      {!has ? (
        <div className="empty">
          <p>{t("mybets:page.empty")}</p>
          <button className="btn pri" type="button" onClick={enterExample}>
            {t("mybets:example.show")}
          </button>
        </div>
      ) : (
        <>
          {example && (
            <div className="exb" role="status">
              <b>{t("mybets:example.badge")}</b>
              <span>{t("mybets:example.note", { n: example.length })}</span>
              <button className="btn" type="button" onClick={exitExample}>
                {t("mybets:example.exit")}
              </button>
            </div>
          )}
          {settled.length === 0 ? (
            <>
              <FilterBar>{filterRow}</FilterBar>
              <p className="pm-empty" style={{ marginTop: 18 }}>
                {t("mybets:filter.noSettled")}
              </p>
            </>
          ) : (
            <Analysis
              filters={filterRow}
              bets={filtered}
              settled={settled}
              months={months}
              years={years}
              baseSettled={baseSettled}
              books={book ? [book] : books}
              year={year}
              onSelectYear={selectYear}
              selectedMonth={month}
              onSelectMonth={setMonth}
              realMoney={realMoney}
              onSaveRealMoney={onSaveRealMoney}
              moneyHistoryOf={moneyHistoryOf}
              lastImport={lastImport}
            />
          )}
        </>
      )}
    </div>
  );
}

function ImportReportPanel({ report, onClose }: { report: ImportReport; onClose: () => void }) {
  const { t } = useTranslation();
  const close = (
    <button className="rep-x" type="button" aria-label={t("mybets:import.close")} onClick={onClose}>
      ×
    </button>
  );
  if (report.kind === "error") {
    return (
      <div className="rep err" role="alert">
        {close}
        <p style={{ fontWeight: 600 }}>{report.key ? t(report.key) : report.text}</p>
      </div>
    );
  }
  if (report.kind === "cleared") {
    return (
      <div className="rep" role="status">
        {close}
        <p style={{ fontWeight: 600 }}>{t("mybets:import.cleared")}</p>
      </div>
    );
  }
  const nothingNew = report.added.length === 0 && report.updated.length === 0;
  const chip = (key: string, n: number, cls: string) => (
    <span className={n ? cls : "zero"}>
      <i aria-hidden="true" />
      <span>
        <Trans i18nKey={`mybets:import.chip.${key}`} count={n} components={{ bold: <b className="seg-b" /> }} />
      </span>
    </span>
  );
  return (
    <div className="rep" role="status">
      {close}
      <p style={{ fontWeight: 600 }}>
        {nothingNew
          ? t(report.source === "backup" ? "mybets:import.nothingNewBackup" : "mybets:import.nothingNewHtml", { count: report.read })
          : t(report.source === "backup" ? "mybets:import.doneBackup" : "mybets:import.doneHtml", { count: report.read })}
      </p>
      <div className="rep-ch">
        {chip("added", report.added.length, "add")}
        {chip("updated", report.updated.length, "")}
        {chip("unchanged", report.unchanged, "")}
        {report.withWarnings > 0 && chip("warnings", report.withWarnings, "warn")}
        {report.failed > 0 && chip("failed", report.failed, "fail")}
      </div>
      {report.updated.length > 0 && (
        <>
          <p className="f-note" style={{ marginTop: 8 }}>
            {t("mybets:import.whatChanged")}
          </p>
          <ul>
            {report.updated.slice(0, 8).map((u) => (
              <li key={u.after.id}>
                {betTitle(u.after)}: <b>{describeUpdate(u)}</b>
              </li>
            ))}
            {report.updated.length > 8 && <li className="f-note">{t("mybets:import.andMore", { n: report.updated.length - 8 })}</li>}
          </ul>
        </>
      )}
      <p className="f-note" style={{ marginTop: 8 }}>
        <Trans i18nKey="mybets:import.total" count={report.total} components={{ bold: <b className="seg-b" /> }} />
        {!report.saved && ` ${t("mybets:import.notSaved")}`}
      </p>
    </div>
  );
}

/** El resumen grande: beneficio, acertadas / falladas con su barra, ROI, volumen y acierto frente a las cuotas. */
function Headline({ s, period }: { s: Summary; period: string }) {
  const { t } = useTranslation();
  const gap = s.hitRate !== null && s.impliedRate !== null ? s.hitRate - s.impliedRate : null;
  const share = (n: number) => (s.bets ? `${(100 * n) / s.bets}%` : "0%");
  const notCounted = [
    s.voids > 0 ? t("mybets:hero.voids", { count: s.voids }) : null,
    s.pending > 0 ? t("mybets:hero.pending", { n: s.pending }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section className="hd-m" aria-label={t("mybets:hero.label")}>
      <span className="hd-k">
        {t("mybets:hero.netProfit", { period })}
        <LowSampleTag n={s.bets} />
      </span>
      <b className={`hd-v ${toneClass(s.profit)}`}>{euro(s.profit, true)}</b>
      <p className="hd-s">{t("mybets:hero.split", { own: euro(s.ownProfit, true), freebet: euro(s.freebetProfit, true) })}</p>
      <div className="rc">
        <div className="rc-n">
          <span>
            <Trans i18nKey="mybets:hero.wins" count={s.wins} components={{ bold: <b className="pos" /> }} />
          </span>
          <span>
            <Trans i18nKey="mybets:hero.losses" count={s.losses} components={{ bold: <b className="neg" /> }} />
          </span>
          {s.cashouts > 0 && (
            <span className="f-note">
              <Trans i18nKey="mybets:hero.cashouts" values={{ n: s.cashouts }} components={{ bold: <b style={{ fontSize: 22, color: "var(--ink2)" }} /> }} />
            </span>
          )}
        </div>
        <div
          className="rc-bar"
          role="img"
          aria-label={t(s.cashouts ? "mybets:hero.barLabelCashout" : "mybets:hero.barLabel", {
            wins: t("mybets:hero.winsText", { count: s.wins }),
            losses: t("mybets:hero.lossesText", { count: s.losses }),
            cashouts: t("mybets:hero.cashoutsText", { count: s.cashouts }),
          })}
        >
          <span className="w" style={{ width: share(s.wins) }} />
          <span className="l" style={{ width: share(s.losses) }} />
          {s.cashouts > 0 && <span className="c" style={{ width: share(s.cashouts) }} />}
        </div>
        <p className="f-note" style={{ marginTop: 6 }}>
          {s.cashouts > 0
            ? t("mybets:hero.settledCashout", { count: s.bets, wins: s.wins, losses: s.losses, cashouts: s.cashouts })
            : t("mybets:hero.settled", { count: s.bets, wins: s.wins, losses: s.losses })}
        </p>
      </div>
      <div className="m3">
        <div>
          <span className="hd-k">{t("mybets:hero.roi")}</span>
          <span className={`m3-v ${toneClass(s.roi)}`}>{roiPct(s.roi, 1)}</span>
          <span className="f-note">{roiPer100(s.roi)}</span>
        </div>
        <div>
          <span className="hd-k">{t("mybets:hero.staked")}</span>
          <span className="m3-v">{euro(s.ownStaked)}</span>
          <span className="f-note">{t("mybets:hero.stakedHint")}</span>
        </div>
        <div>
          <span className="hd-k">{t("mybets:hero.hitVsOdds")}</span>
          <span className="m3-v">
            {pct(s.hitRate, 1)}{" "}
            <small>
              {t("mybets:hero.versus")} {pct(s.impliedRate, 1)}
            </small>
          </span>
          <span className="mbar g" aria-hidden="true" style={{ height: 6 }}>
            <span style={{ width: `${(s.hitRate ?? 0) * 100}%` }} />
            {s.impliedRate !== null && <i style={{ left: `${s.impliedRate * 100}%` }} />}
          </span>
          <span className={toneClass(gap)} style={{ fontSize: 12, fontWeight: 700 }}>
            {signedPp(gap)} {gap !== null && (gap < 0 ? t("mybets:hero.below") : t("mybets:hero.above"))}
          </span>
        </div>
      </div>
      {notCounted && (
        <p className="f-note" style={{ marginTop: 14 }}>
          {t("mybets:hero.notCounted", { items: notCounted })}
        </p>
      )}
    </section>
  );
}

/** Barra del acierto con la raya de lo que implicaban las cuotas, y el acierto con sus aciertos / decididas. */
function HitCell({ g }: { g: GroupStats }) {
  return (
    <span className="tb-hit" role="cell">
      <span className="mbar g" aria-hidden="true">
        <span style={{ width: `${(g.hitRate ?? 0) * 100}%` }} />
        {g.impliedRate !== null && <i style={{ left: `${g.impliedRate * 100}%` }} />}
      </span>
      <span>
        {pct(g.hitRate)} <span className="f-note">({g.wins}/{g.decided})</span>
      </span>
    </span>
  );
}

/** Resultado de cada año natural; pulsar un año lo elige arriba. */
function YearSection({
  years,
  settled,
  books,
  selected,
  onSelect,
}: {
  years: MonthSplit[];
  settled: SettledBet[];
  books: Bookmaker[];
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  const { t } = useTranslation();
  const byBook = books.length > 1;
  const gtc = `120px 80px minmax(190px, 1.5fr) 100px 110px${byBook ? books.map(() => " 100px").join("") : ""} 70px`;
  return (
    <section className="vsec" id="anual">
      <SectionHead title={t("mybets:year.title")} note={t("mybets:sub.year")} />
      <p className="f-note" style={{ marginTop: 10, maxWidth: 980 }}>
        {t("mybets:year.note")}
      </p>
      <div className="tb" role="table" aria-label={t("mybets:year.title")}>
        <div className="tb-r tb-h" role="row" style={{ gridTemplateColumns: gtc }}>
          <span role="columnheader">{t("mybets:column.year")}</span>
          <span role="columnheader">{t("mybets:column.bets")}</span>
          <span role="columnheader">{t("mybets:column.hitRate")}</span>
          <span role="columnheader">{t("mybets:column.staked")}</span>
          <span role="columnheader">{t("mybets:column.profit")}</span>
          {byBook &&
            books.map((k) => (
              <span key={k} role="columnheader">
                {BOOKMAKER_LABELS[k]}
              </span>
            ))}
          <span role="columnheader">{t("mybets:column.roi")}</span>
        </div>
        {[...years].reverse().map(({ key, total: y }) => {
          const on = selected === key;
          return (
            <div key={key} className={`tb-r${on ? " on" : ""}${y.bets < LOW_SAMPLE ? " lowr" : ""}`} role="row" style={{ gridTemplateColumns: gtc }}>
              <span role="cell">
                <button className="lk" type="button" aria-pressed={on} onClick={() => onSelect(on ? null : key)}>
                  {key}
                </button>
                <LowSampleTag n={y.bets} />
              </span>
              <span role="cell">{y.bets}</span>
              <HitCell g={y} />
              <span role="cell">{euro(y.ownStaked)}</span>
              <span role="cell" className={toneClass(y.profit)} style={{ fontWeight: 800 }}>
                {euro(y.profit, true)}
              </span>
              {byBook &&
                books.map((k) => {
                  const g = stats(k, settled.filter((r) => r.bet.bookmaker === k && yearKey(r.bet) === key));
                  return (
                    <span key={k} role="cell" className={toneClass(g.profit)}>
                      {g.bets ? euro(g.profit, true) : "—"}
                    </span>
                  );
                })}
              <span role="cell" className={toneClass(y.roi)}>
                {roiPct(y.roi)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Tabla compacta junto al gráfico: mes, apuestas, beneficio y ROI, con «poco fiable» y «en curso». */
function MonthlyTable({ months, selected, onSelect }: { months: MonthSplit[]; selected: string | null; onSelect: (key: string | null) => void }) {
  const { t } = useTranslation();
  const current = currentMonthKey();
  const gtc = "minmax(0, 1fr) 80px 100px 64px";
  return (
    <div className="tb" role="table" aria-label={t("mybets:month.title")} style={{ marginTop: 0 }}>
      <div className="tb-r tb-h" role="row" style={{ gridTemplateColumns: gtc }}>
        <span role="columnheader">{t("mybets:column.month")}</span>
        <span role="columnheader">{t("mybets:column.bets")}</span>
        <span role="columnheader">{t("mybets:column.profit")}</span>
        <span role="columnheader">{t("mybets:column.roi")}</span>
      </div>
      {[...months].reverse().map(({ key, total: m }) => {
        const on = selected === key;
        return (
          <div
            key={key}
            className={`tb-r${on ? " on" : ""}${m.bets < LOW_SAMPLE ? " lowr" : ""}`}
            role="row"
            style={{ gridTemplateColumns: gtc, minHeight: 40 }}
          >
            <span role="cell">
              <button className="lk" type="button" aria-pressed={on} title={monthLabel(key)} onClick={() => onSelect(on ? null : key)}>
                {monthLabel(key, "short")}
              </button>
              <LowSampleTag n={m.bets} />
              {key === current && <span className="cur">{t("mybets:month.current")}</span>}
            </span>
            <span role="cell">{m.bets}</span>
            <span role="cell" className={toneClass(m.profit)} style={{ fontWeight: 700 }}>
              {euro(m.profit, true)}
            </span>
            <span role="cell" className={toneClass(m.roi)}>
              {roiPct(m.roi)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Analysis({
  filters,
  bets,
  settled,
  months,
  years,
  baseSettled,
  books,
  year,
  onSelectYear,
  selectedMonth,
  onSelectMonth,
  realMoney,
  onSaveRealMoney,
  moneyHistoryOf,
  lastImport,
}: {
  /** La fila de filtros (año, casa, deporte, mes): va en la barra fija con las secciones. */
  filters: ReactNode;
  bets: ParsedBet[];
  settled: SettledBet[];
  months: MonthSplit[];
  years: MonthSplit[];
  /** Todas las apuestas resueltas de la casa y el deporte elegidos, de todos los años. */
  baseSettled: SettledBet[];
  books: Bookmaker[];
  year: string | null;
  onSelectYear: (key: string | null) => void;
  selectedMonth: string | null;
  onSelectMonth: (key: string | null) => void;
  realMoney: RealMoneyByBook;
  onSaveRealMoney: (p: MoneyPeriod, m: RealMoney | null) => void;
  moneyHistoryOf: (p: MoneyPeriod) => MoneyHistory;
  lastImport: Map<string, ImportTag>;
}) {
  const { t } = useTranslation();
  const [moreOpen, setMoreOpen] = useState(false);
  const s = summarize(bets, settled);
  const shownMonths = year ? months.filter((m) => m.key.startsWith(year)) : months;
  const period = selectedMonth
    ? t("mybets:period.in", { period: monthLabel(selectedMonth) })
    : year
      ? t("mybets:period.in", { period: year })
      : t("mybets:period.allYears");
  const dimensions = {
    "Cuota": groupBy(settled, (r) => oddsBucket(r.bet.odds), ODDS_BUCKETS.map((b) => b[2])),
    "Tipo de apuesta": groupBy(settled, (r) => betType(r.bet), TYPE_ORDER),
    // «Otros y sin clasificar», al final.
    "Deporte": groupBy(settled, (r) => sportGroup(r.bet)).sort((a, b) => Number(a.key === OTHER_SPORTS_KEY) - Number(b.key === OTHER_SPORTS_KEY)),
    "Mercado (simples)": groupBy(settled, singleMarket),
    "Importe": groupBy(settled, stakeBucket, STAKE_BUCKETS.map((b) => b[2])),
    "Día": groupBy(settled, weekday, WEEKDAYS),
    "Hora": groupBy(settled, dayPart, DAY_PARTS),
    "Promoción": promotionGroups(settled),
  };
  const promos = dimensions["Promoción"].filter((g) => g.key !== NO_PROMOTION);
  // La Supercuota con más apuestas (promos va de más a menos); sin ella, no hay recuadro junto al beneficio.
  const supercuota = promos.find((g) => /supercuota/i.test(g.key))?.key ?? null;
  // Con el recuadro de la Supercuota, sin las frases de promociones: dirían lo mismo que él.
  const sentences = insights(settled, 2, { promotions: !supercuota });
  const split = promoSplit(settled);
  const withoutPromoRows = settled.filter((r) => !hasPromotion(r.bet));
  const fixedPromos = fixedStakePromotions(settled);
  const stakeWithoutFixed = groupBy(excludingPromotions(settled, fixedPromos), stakeBucket, STAKE_BUCKETS.map((b) => b[2]));
  const evidence = promos
    .filter((g) => /supercuota|superaumento/i.test(g.key))
    .map((g) => promoEvidence(settled, g.key))
    .filter((e) => e !== null);
  // Una sencilla de bet365 sin partido cuenta para el equipo elegido si tiene escudo (no "Empate" ni un jugador).
  const teams = teamGroups(settled, (name) => getTeamCrest(null, name) !== undefined);
  const spots = winLossSpots(dimensions);
  const hasSpots = spots.wins.length > 0 || spots.losses.length > 0;
  const h = habits(settled);
  const builder = builderSelections(settled);
  // Rótulos cortos donde el largo no cabe: así las once secciones se ven en una línea.
  const sections = [
    ["anual", t("mybets:sections.year")],
    ["mensual", t("mybets:sections.month")],
    ["evolucion", t("mybets:sections.evolution")],
    ...(hasSpots ? [["donde-ganas", t("mybets:sections.leaksShort")]] : []),
    ["dinero-real", t("mybets:sections.realMoney")],
    ["por-categoria", t("mybets:sections.categoriesShort")],
    ...(promos.length > 0 ? [["promociones", t("mybets:sections.promotions")]] : []),
    ["mas-detalle", t("mybets:sections.more")],
    ["habitos", t("mybets:sections.habits")],
    ...(teams.length > 0 ? [["equipos", t("mybets:sections.teamsShort")]] : []),
    ["apuestas", t("mybets:sections.betsShort")],
  ];
  const moreHint = [builder.length > 0 ? t("mybets:sub.moreBuilder") : null, fixedPromos.length > 0 ? t("mybets:sub.moreFixed") : null, t("mybets:sub.moreTime")]
    .filter(Boolean)
    .join(", ");

  return (
    <>
      {/* Barra común: año, casa, deporte y el mes elegido; las 11 secciones no caben al lado: «Ir a», a la derecha. */}
      <FilterBar>
        {filters}
        <span className="fbx-end">
          <FilterGroup label={t("mybets:sections.goTo")}>
            <select
              className="fld"
              aria-label={t("mybets:sections.label")}
              value=""
              onChange={(e) => {
                const id = e.target.value;
                if (!id) return;
                document.getElementById(id)?.scrollIntoView({ block: "start" });
                window.history.replaceState(null, "", `#${id}`);
              }}
            >
              <option value="">{t("mybets:sections.choose")}</option>
              {sections.map(([id, label], i) => (
                <option key={id} value={id}>
                  {`${String(i + 1).padStart(2, "0")} ${label}`}
                </option>
              ))}
            </select>
          </FilterGroup>
        </span>
      </FilterBar>

      <div className="hd">
        <Headline s={s} period={period} />
        {supercuota && <SupercuotaPanel promo={supercuota} settled={settled} split={split} />}
      </div>
      {/* Con Supercuota, el con / sin promoción ya va en su recuadro. */}
      {!supercuota && <PromoSplitCards split={split} />}

      {settled.length < 30 && (
        <p className="f-note" style={{ marginTop: 16 }}>
          {t("mybets:fewBets", { count: settled.length })}
        </p>
      )}

      {sentences.length > 0 && (
        <div className="ins">
          <span className="ins-k">{t("mybets:sub.insights")}</span>
          {sentences.map((sentence) => (
            <p key={sentence}>{sentence}</p>
          ))}
        </div>
      )}

      <YearSection years={years} settled={baseSettled} books={books} selected={year} onSelect={onSelectYear} />

      <section className="vsec" id="mensual">
        <SectionHead title={year ? t("mybets:month.titleYear", { year }) : t("mybets:month.title")} note={t("mybets:sub.month")} />
        <p className="f-note" style={{ marginTop: 10, maxWidth: 980 }}>
          {t("mybets:month.note")}
        </p>
        <div className="mg">
          <MonthChart months={shownMonths} selected={selectedMonth} onSelect={onSelectMonth} />
          <MonthlyTable months={shownMonths} selected={selectedMonth} onSelect={onSelectMonth} />
        </div>
        <p className="f-note" style={{ marginTop: 30 }}>
          {t("mybets:month.lowSample", { n: LOW_SAMPLE })}
        </p>
      </section>

      <ProfitEvolution
        points={cumulativeProfit(settled)}
        title={year && !selectedMonth ? t("mybets:evolution.titleYear", { year }) : t("mybets:evolution.title")}
      />

      <WinLossBlock wins={spots.wins} losses={spots.losses} />

      <RealMoneySection books={books} year={year} realMoney={realMoney} history={moneyHistoryOf} onSave={onSaveRealMoney} />

      <Breakdown id="por-categoria" title={t("mybets:breakdown.odds.title")} rows={dimensions["Cuota"]} note={t("mybets:breakdown.odds.note")} />
      <Breakdown title={t("mybets:breakdown.type.title")} rows={dimensions["Tipo de apuesta"]} />
      {promos.length > 0 && (
        <section className="vsec" id="promociones">
          <SectionHead title={t("mybets:promotions.title")} note={t("mybets:sub.promotions")} />
          <div className="pl">
            {promos.map((g) => (
              <div key={g.key}>
                <span className="pl-k">{g.key}</span>
                <span>
                  <Trans
                    i18nKey="mybets:promotions.item"
                    values={{ wins: g.wins, decided: g.decided, pct: pct(g.hitRate), profit: euro(g.profit, true) }}
                    components={{ bold: <b className="seg-b" />, money: <b className={`seg-b ${toneClass(g.profit)}`} /> }}
                  />
                </span>
              </div>
            ))}
          </div>
          {evidence.length > 0 && (
            <div className="evc">
              {evidence.map((e) => (
                <PromoEvidenceCard key={e.promo} e={e} />
              ))}
            </div>
          )}
          <div style={{ marginTop: 26 }}>
            <h4 className="cond" style={{ fontSize: 26 }}>
              {t("mybets:breakdown.promotion.title")}
            </h4>
            <p className="f-note" style={{ marginTop: 6, maxWidth: 980 }}>
              {t("mybets:breakdown.promotion.note")}
            </p>
            <BreakdownTable rows={dimensions["Promoción"]} label={t("mybets:breakdown.promotion.title")} />
          </div>
        </section>
      )}
      <Breakdown
        title={t("mybets:breakdown.sport.title")}
        rows={dimensions["Deporte"]}
        labelOf={sportGroupLabel}
        note={dimensions["Deporte"].some((g) => g.key === OTHER_SPORTS_KEY) ? t("mybets:breakdown.sport.otherNote") : undefined}
      />
      <Breakdown title={t("mybets:breakdown.market.title")} rows={dimensions["Mercado (simples)"]} note={t("mybets:breakdown.market.note")} />
      <Breakdown title={t("mybets:breakdown.stake.title")} rows={dimensions["Importe"]} note={t("mybets:breakdown.stake.note")} />

      {/* Lo de consulta ocasional, plegado. */}
      <section className="vsec" id="mas-detalle">
        <button
          className="fold-row"
          type="button"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
          style={{ gridTemplateColumns: "minmax(0, 1fr) auto", borderTop: "1px solid var(--ink)" }}
        >
          <span className="fold-t" style={{ fontSize: 30 }}>
            {t("mybets:more.title")}
          </span>
          <span className="f-note">{moreHint.charAt(0).toLocaleUpperCase(currentLocale()) + moreHint.slice(1)}</span>
        </button>
        {moreOpen && (
          <>
            {builder.length > 0 && (
              <div style={{ marginTop: 22 }}>
                <h4 className="cond" style={{ fontSize: 26 }}>
                  {t("mybets:builder.title")}
                </h4>
                <p className="f-note" style={{ marginTop: 6 }}>
                  {t("mybets:builder.note")}
                </p>
                <div className="tb" role="table" aria-label={t("mybets:builder.title")}>
                  <div className="tb-r tb-h" role="row" style={{ gridTemplateColumns: "minmax(0, 1fr) 110px 110px 200px" }}>
                    <span role="columnheader">{t("mybets:column.market")}</span>
                    <span role="columnheader">{t("mybets:column.selections")}</span>
                    <span role="columnheader">{t("mybets:column.won")}</span>
                    <span role="columnheader">{t("mybets:column.hitRate")}</span>
                  </div>
                  {builder.map((b) => (
                    <div
                      key={b.family}
                      className={b.selections < LOW_SAMPLE ? "tb-r lowr" : "tb-r"}
                      role="row"
                      style={{ gridTemplateColumns: "minmax(0, 1fr) 110px 110px 200px" }}
                    >
                      <span role="cell">{groupLabel(b.family)}</span>
                      <span role="cell">{b.selections}</span>
                      <span role="cell">{b.won}</span>
                      <span className="tb-hit" role="cell">
                        <span className="mbar g" aria-hidden="true">
                          <span style={{ width: `${(b.hitRate ?? 0) * 100}%` }} />
                        </span>
                        <span>{pct(b.hitRate)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {fixedPromos.length > 0 && (
              <SubBreakdown
                title={t("mybets:breakdown.stakeWithoutFixed.title", { promotions: fixedPromos.join(", ") })}
                rows={stakeWithoutFixed}
                note={t("mybets:breakdown.stakeWithoutFixed.note")}
              />
            )}
            <SubBreakdown title={t("mybets:breakdown.weekday.title")} rows={dimensions["Día"]} />
            <SubBreakdown title={t("mybets:breakdown.hour.title")} rows={dimensions["Hora"]} />
          </>
        )}
      </section>

      <HabitsBlock
        all={h}
        allCount={settled.length}
        withoutPromo={habits(withoutPromoRows)}
        withoutPromoCount={withoutPromoRows.length}
        hitRate={s.hitRate}
        expectedStreak={expectedLongestLosingStreak(s.decided, s.hitRate)}
      />

      <TeamsSection groups={teams} />

      <BetList bets={bets} settled={settled} lastImport={lastImport} />
    </>
  );
}

/** Tabla de un desglose: categoría, apuestas, acierto con la raya de las cuotas, diferencia, apostado, beneficio y ROI. */
function BreakdownTable({ rows, label, labelOf = groupLabel }: { rows: GroupStats[]; label: string; labelOf?: (key: string) => string }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="tb" role="table" aria-label={label}>
        <div className="tb-r tb-h" role="row" style={{ gridTemplateColumns: BREAKDOWN_COLUMNS }}>
          <span role="columnheader">{t("mybets:column.category")}</span>
          <span role="columnheader">{t("mybets:column.bets")}</span>
          <span role="columnheader" style={{ textAlign: "left" }}>
            {t("mybets:column.hitRate")}
          </span>
          <span role="columnheader">{t("mybets:column.implied")}</span>
          <span role="columnheader">{t("mybets:column.difference")}</span>
          <span role="columnheader">{t("mybets:column.staked")}</span>
          <span role="columnheader">{t("mybets:column.profit")}</span>
          <span role="columnheader">{t("mybets:column.roi")}</span>
        </div>
        {rows.map((g) => {
          const gap = g.hitRate !== null && g.impliedRate !== null ? g.hitRate - g.impliedRate : null;
          return (
            <div key={g.key} className={g.bets < LOW_SAMPLE ? "tb-r lowr" : "tb-r"} role="row" style={{ gridTemplateColumns: BREAKDOWN_COLUMNS }}>
              <span role="cell">
                {labelOf(g.key)}
                <LowSampleTag n={g.bets} />
              </span>
              <span role="cell">{g.bets}</span>
              <HitCell g={g} />
              <span role="cell">{pct(g.impliedRate)}</span>
              <span role="cell" className={toneClass(gap)}>
                {signedPp(gap)}
              </span>
              <span role="cell">{euro(g.ownStaked)}</span>
              <span role="cell" className={toneClass(g.profit)} style={{ fontWeight: 700 }}>
                {euro(g.profit, true)}
              </span>
              <span role="cell" className={toneClass(g.roi)}>
                {roiPct(g.roi)}
              </span>
            </div>
          );
        })}
      </div>
      <p className="f-note" style={{ marginTop: 8 }}>
        {t("mybets:breakdown.note", { n: LOW_SAMPLE })}
      </p>
    </>
  );
}

/** Un desglose como sección propia (cuota, tipo, deporte, mercado, importe). */
function Breakdown({
  id,
  title,
  rows,
  note,
  labelOf = groupLabel,
}: {
  id?: string;
  title: string;
  rows: GroupStats[];
  note?: string;
  labelOf?: (key: string) => string;
}) {
  const { t } = useTranslation();
  if (rows.length === 0) return null;
  return (
    <section className="vsec" id={id}>
      <SectionHead title={title} note={t("mybets:sub.breakdown")} />
      {note && (
        <p className="f-note" style={{ marginTop: 10, maxWidth: 980 }}>
          {note}
        </p>
      )}
      <BreakdownTable rows={rows} label={title} labelOf={labelOf} />
    </section>
  );
}

/** Un desglose dentro de «Más detalle». */
function SubBreakdown({ title, rows, note }: { title: string; rows: GroupStats[]; note?: string }) {
  if (rows.length === 0) return null;
  return (
    <div style={{ marginTop: 26 }}>
      <h4 className="cond" style={{ fontSize: 26 }}>
        {title}
      </h4>
      {note && (
        <p className="f-note" style={{ marginTop: 6, maxWidth: 980 }}>
          {note}
        </p>
      )}
      <BreakdownTable rows={rows} label={title} />
    </div>
  );
}

const STATUS_CLASS: Record<string, string> = { won: "st won", lost: "st lost", pending: "st pending" };

/** Las apuestas importadas, para comprobar que se han leído bien; las de la última importación, marcadas. */
function BetList({ bets, settled, lastImport }: { bets: ParsedBet[]; settled: SettledBet[]; lastImport: Map<string, ImportTag> }) {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  const [onlyLast, setOnlyLast] = useState(false);
  const profitOf = new Map(settled.map((r) => [r.bet.id, r.profit]));
  const pool = onlyLast && lastImport.size ? bets.filter((b) => lastImport.has(b.id)) : bets;
  const shown = showAll ? pool : pool.slice(0, 30);
  return (
    <section className="vsec" id="apuestas">
      <SectionHead title={t("mybets:list.title")} note={t("mybets:sub.list")} />
      <p className="f-note" style={{ marginTop: 10 }}>
        {t("mybets:list.note")}
      </p>
      {lastImport.size > 0 && (
        <button className={onlyLast ? "tg on" : "tg"} type="button" aria-pressed={onlyLast} onClick={() => setOnlyLast((v) => !v)} style={{ marginTop: 10 }}>
          <i aria-hidden="true" />
          {t("mybets:list.onlyLast", { n: lastImport.size })}
        </button>
      )}
      <div className="tb" role="table" aria-label={t("mybets:list.title")}>
        <div className="bl-r bl-h" role="row">
          <span role="columnheader">{t("mybets:column.date")}</span>
          <span role="columnheader">{t("mybets:column.book")}</span>
          <span role="columnheader">{t("mybets:column.type")}</span>
          <span role="columnheader">{t("mybets:column.sport")}</span>
          <span role="columnheader">{t("mybets:column.selections")}</span>
          <span role="columnheader">{t("mybets:column.odds")}</span>
          <span role="columnheader">{t("mybets:column.stake")}</span>
          <span role="columnheader">{t("mybets:column.result")}</span>
          <span role="columnheader">{t("mybets:column.profit")}</span>
        </div>
        {shown.map((b) => {
          const profit = profitOf.get(b.id) ?? null;
          const tag = lastImport.get(b.id);
          return (
            <div key={b.id} className={tag ? "bl-r new" : "bl-r"} role="row">
              <span role="cell">
                {tag && <span className={tag === "added" ? "bl-tag" : "bl-tag upd"}>{t(tag === "added" ? "mybets:list.added" : "mybets:list.updated")}</span>}
                {b.placedAt ? new Date(b.placedAt).toLocaleString(currentLocale(), { dateStyle: "short", timeStyle: "short" }) : "—"}
              </span>
              <span role="cell">{BOOKMAKER_LABELS[b.bookmaker] ?? b.bookmaker}</span>
              <span role="cell">{b.typeLabel || "—"}</span>
              <span role="cell">{groupLabel(sportOf(b))}</span>
              <span className="bl-legs" role="cell">
                {(b.promotions ?? []).length > 0 && <span className="bl-pr">{b.promotions.join(" · ")}</span>}
                {b.legs.map((l, i) => (
                  <span key={i}>
                    {l.participants.length > 0 && `${l.participants.slice(0, 2).join(" – ")}: `}
                    {l.builder ? l.pick : [l.market, l.pick].filter(Boolean).join(" · ")}
                    {l.boosted && ` ${t(b.bookmaker === "bet365" ? "mybets:list.boostedBet365" : "mybets:list.boostedWinamax")}`}
                  </span>
                ))}
                {b.warnings.length > 0 && <span className="bl-w">{b.warnings.map(warningLabel).join(" ")}</span>}
              </span>
              <span role="cell">{b.odds != null ? formatFixed(b.odds, 2) : "—"}</span>
              <span role="cell">
                {euro(b.stake)}
                {b.freebet && <span className="f-note"> {t("mybets:list.freebet")}</span>}
              </span>
              <span role="cell" className={STATUS_CLASS[b.status] ?? "st"}>
                {t(`mybets:status.${b.status}`)}
              </span>
              <span role="cell" className={toneClass(profit)} style={{ fontWeight: 700 }}>
                {profit === null ? "—" : euro(profit, true)}
              </span>
            </div>
          );
        })}
      </div>
      {pool.length > shown.length && (
        <button className="more" type="button" onClick={() => setShowAll(true)}>
          {t("mybets:list.showAll", { n: pool.length })}
        </button>
      )}
    </section>
  );
}

import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useKeepInView } from "../../lib/useKeepInView";

/** Una jornada del selector: las jugadas (con su acierto) y la próxima. */
export interface MatchdayItem {
  /** Única en la lista (p. ej. "2627|13" o "next"). */
  key: string;
  /** En el botón: «Jornada 13», «Próxima jornada». */
  label: string;
  /** Al lado, más pequeño: las fechas o la temporada. */
  sub?: string;
  /** En la casilla de la rejilla: «13». */
  cell: string;
  /** Raya de acierto de la casilla (0-1); sin ella, casilla en gris. */
  rate?: number | null;
  /** La próxima jornada: punto verde y sin raya. */
  next?: boolean;
  /** Etiqueta de la casilla (lector de pantalla y título). */
  title?: string;
  /** Grupo de la rejilla (la temporada, si hay varias). */
  group?: string;
}

const Arrow = ({ back }: { back?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={back ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
  </svg>
);

const Chev = ({ open }: { open: boolean }) => (
  <svg className={open ? "chev up" : "chev"} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ alignSelf: "center", marginLeft: "auto" }}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

/** Selector de jornada de la barra fija (Picks, Alta, Rachas; como el de
 * Partidos): a la izquierda lo de la jornada elegida (`lead`), las flechas y el
 * botón que abre la rejilla de todas, de la más antigua a la próxima. */
export function MatchdayNav({
  items,
  value,
  onChange,
  lead,
  menuHead,
  legend,
}: {
  items: MatchdayItem[];
  value: string;
  onChange: (key: string) => void;
  lead?: ReactNode;
  menuHead?: string;
  /** Leyenda de la rejilla: qué es la raya y qué el punto. */
  legend?: { done?: string; next?: string };
}) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const kmenu = useRef<HTMLDivElement>(null);
  useKeepInView(kmenu, menu);
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const index = items.findIndex((i) => i.key === value);
  const current = items[index];
  if (!current) return null;
  const go = (item: MatchdayItem | undefined) => {
    if (!item) return;
    onChange(item.key);
    setMenu(false);
  };
  const groups: { name: string | undefined; list: MatchdayItem[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.name === item.group) last.list.push(item);
    else groups.push({ name: item.group, list: [item] });
  }

  return (
    <div ref={ref} style={{ position: "relative", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px" }}>
      {lead && (
        <span className="num" style={{ fontSize: 14, fontWeight: 600, color: "var(--muted)" }}>
          {lead}
        </span>
      )}
      <div role="group" aria-label={t("matches:browser.matchday")} style={{ display: "inline-flex", alignItems: "stretch", border: "1px solid var(--line)", borderRadius: 4 }}>
        <button className={index > 0 ? "stp" : "stp dis"} type="button" aria-label={t("matches:browser.previous")} disabled={index <= 0} onClick={() => go(items[index - 1])}>
          <Arrow back />
        </button>
        <button className="jbtn" type="button" style={{ minWidth: 250 }} aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
          <span className="cond num" style={{ fontSize: 26, lineHeight: 1 }}>
            {current.label}
          </span>
          {current.sub && <span style={{ fontSize: 14, fontWeight: 600, color: "var(--muted)" }}>{current.sub}</span>}
          <Chev open={menu} />
        </button>
        <button
          className={index < items.length - 1 ? "stp" : "stp dis"}
          type="button"
          aria-label={t("matches:browser.next")}
          disabled={index >= items.length - 1}
          onClick={() => go(items[index + 1])}
        >
          <Arrow />
        </button>
      </div>
      {menu && (
        <div ref={kmenu} className="kmenu" role="dialog" aria-label={t("matches:browser.choose")} style={{ minWidth: 0, right: 0, left: "auto", padding: 14 }}>
          {menuHead && <p style={{ paddingBottom: 10, fontSize: 13, fontWeight: 700, color: "var(--muted)" }}>{menuHead}</p>}
          {groups.map((g, gi) => (
            <div key={g.name ?? gi} style={{ marginTop: gi > 0 ? 12 : 0 }}>
              {g.name && groups.length > 1 && <p style={{ paddingBottom: 6, fontSize: 12, fontWeight: 700, color: "var(--muted)" }}>{g.name}</p>}
              <div className="jgrid" style={{ gridTemplateColumns: "repeat(6, 44px)" }}>
                {g.list.map((item) => (
                  <button
                    key={item.key}
                    className={`jc ${item.next ? "pend cur" : item.rate == null ? "pend" : "done"}${item.key === value ? " on" : ""}`}
                    type="button"
                    aria-current={item.key === value}
                    aria-label={item.title ?? item.label}
                    title={item.title ?? item.label}
                    onClick={() => go(item)}
                    style={{ "--w": item.next || item.rate == null ? "0" : item.rate.toFixed(2) } as CSSProperties}
                  >
                    {item.cell}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {legend && (
            <p style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", paddingTop: 12, fontSize: 12, color: "var(--muted)" }}>
              {legend.done && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span aria-hidden="true" style={{ width: 16, height: 3, borderRadius: 2, background: "var(--ink)" }} />
                  {legend.done}
                </span>
              )}
              {legend.next && items.some((i) => i.next) && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--hit)" }} />
                  {legend.next}
                </span>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

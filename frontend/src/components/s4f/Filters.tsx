import { Children, Fragment, cloneElement, isValidElement, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { dayLabel, dayParts } from "../../lib/streaks";

/** Barra de filtros común (frontend/DESIGN.md «Barra de filtros»): una fila,
 * fija bajo la barra de arriba, con controles de 32 px y cada filtro con su
 * nombre en versalitas. Orden: la jornada, los filtros y, al final a la
 * derecha, el buscador corto. Solo lo que cambia los datos; lo que cambia
 * cómo se ven va en la fila de la lista (`ListRow`). */
export function FilterBar({ children, fixed = true }: { children: ReactNode; fixed?: boolean }) {
  const { t } = useTranslation();
  const bar = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  // En móvil, con dos filtros o más, la barra se pliega en una línea con lo elegido y el botón «Filtros» (DESIGN.md
  // «Móvil»). Lo elegido se lee de la barra tras cada render, para valer con cualquier filtro: botones marcados,
  // desplegables y el valor de la línea.
  useLayoutEffect(() => {
    const el = bar.current;
    const out = summary.current;
    if (!el || !out) return;
    const groups = [...el.querySelectorAll<HTMLElement>(".fbx-g")];
    if (groups.length < 2) {
      delete el.dataset.fold;
      return;
    }
    el.dataset.fold = "";
    out.replaceChildren();
    groups
      .filter((g) => !g.closest(".fbx-end"))
      .forEach((g) => {
        const value = groupValue(g);
        if (!value) return;
        if (out.childElementCount > 0) out.append(" · ");
        const item = document.createElement("span");
        const label = document.createElement("i");
        label.textContent = g.querySelector(".fbx-l")?.textContent ?? "";
        item.append(label, " ", value);
        out.append(item);
      });
  });

  // Sin fijar cuando debajo va otra barra fija (el día de Partidos con «Todas», sobre la jornada de cada liga).
  const cls = `vbar fbx${fixed ? "" : " fbx-static"}${open ? " fbx-open" : ""}`;
  return (
    <div ref={bar} className={cls}>
      <span className="fbx-sum">
        <span ref={summary} className="fbx-sum-t" />
        <button type="button" className="fbx-tg" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
            <circle cx="16" cy="6" r="2" />
            <circle cx="10" cy="12" r="2" />
            <circle cx="18" cy="18" r="2" />
          </svg>
          {t("common:filterBar.toggle")}
        </button>
      </span>
      {children}
    </div>
  );
}

/** Lo elegido en un filtro, en texto: el botón marcado, la opción del desplegable o el valor de la línea, sin las
 * cuentas («Todas (58)» -> «Todas»; en «Alta 22» la cifra va en su propia etiqueta y se salta). */
function groupValue(group: HTMLElement): string {
  return [...group.querySelectorAll<HTMLElement>('[aria-pressed="true"], select, .pt-step-v')]
    .map((n) => (n instanceof HTMLSelectElement ? (n.selectedOptions[0]?.text ?? "") : textWithoutCounts(n)))
    .map((s) => s.replace(/\s*\(\d+\)\s*$/, "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ");
}

/** El texto de un botón sin las etiquetas que solo llevan una cifra (las cuentas). */
function textWithoutCounts(node: Node): string {
  return [...node.childNodes]
    .map((c) => (c.nodeType === Node.TEXT_NODE ? (c.textContent ?? "") : /^\s*\d+\s*$/.test(c.textContent ?? "") ? " " : textWithoutCounts(c)))
    .join("");
}

/** Los hijos, con los fragmentos abiertos (para contar y plegar cada pieza de la fila de la lista por separado). */
function flatten(children: ReactNode, prefix = ""): ReactNode[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement(child)) return [child];
    const key = `${prefix}${String(child.key)}`;
    if (child.type === Fragment) return flatten((child.props as { children?: ReactNode }).children, `${key}/`);
    return [cloneElement(child, { key })];
  });
}

/** Un filtro de la barra: su nombre («DÍA», «FUERZA») y el control. */
export function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="fbx-g">
      <span className="fbx-l">{label}</span>
      {children}
    </span>
  );
}

/** Día: una tira de pestañas como la fila de ligas (DESIGN.md «Día»). «Todos» (o «Jornada» en Partidos) aparte,
 * tras un filete, y cada día con su nombre y su número («Hoy 28», «Mar 1 dic»); el elegido con la raya de la liga.
 * La fecha y cuántos hay, al pasar el ratón; un día sin nada, en gris y sin pulsar. Sin nombre delante (con la fecha
 * se entiende) y fuera del pliegue de la barra en móvil: ahí va en dos líneas y se desliza, con el elegido en el
 * centro. `value` null = todos; `counts` null mientras carga. */
export function DayFilter({
  days,
  value,
  onChange,
  counts,
  countLabel,
  allTitle,
  allLabel,
  past = 0,
  isOff,
}: {
  days: string[];
  /** undefined: aún sin elegir (ninguno marcado). */
  value: string | null | undefined;
  onChange: (day: string | null) => void;
  counts: Record<string, number> | null;
  /** «3 partidos», «5 rachas»… */
  countLabel: (n: number) => string;
  /** Título de «Todos» (cuántos hay en total). */
  allTitle?: string;
  /** El nombre de «Todos» si es otra cosa («Jornada» en Partidos). */
  allLabel?: string;
  /** Cuántos de `days` son anteriores a hoy («Ayer» en Partidos). */
  past?: number;
  /** Qué días van en gris; de partida, los que no tienen nada. */
  isOff?: (day: string) => boolean;
}) {
  const { t } = useTranslation();
  const strip = useRef<HTMLDivElement>(null);

  // Si no cabe, el elegido se centra (como la liga en su fila) y el borde se difumina por donde hay más días.
  useEffect(() => {
    const g = strip.current;
    if (!g) return;
    const on = g.querySelector<HTMLElement>(".dtab-b.on");
    if (on && g.scrollWidth > g.clientWidth) {
      g.scrollLeft += on.getBoundingClientRect().left - g.getBoundingClientRect().left - (g.clientWidth - on.offsetWidth) / 2;
    }
    markEdges(g);
  }, [value, days, counts]);
  useEffect(() => {
    const g = strip.current;
    if (!g) return;
    const update = () => markEdges(g);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return (
    <div ref={strip} className="dtab" role="group" aria-label={t("common:dayTabs.label")} onScroll={(e) => markEdges(e.currentTarget)}>
      <button type="button" className={`dtab-b dtab-all${value === null ? " on" : ""}`} aria-pressed={value === null} title={allTitle} onClick={() => onChange(null)}>
        {allLabel ?? t("common:dayTabs.all")}
      </button>
      <span className="dtab-sep" aria-hidden="true" />
      {days.map((key, i) => {
        const label = dayLabel(key, i - past);
        const { day, month } = dayParts(key);
        // El mes solo donde cambia («Mar 1 dic»).
        const newMonth = i > 0 && key.slice(0, 7) !== days[i - 1].slice(0, 7);
        const n = counts?.[key] ?? 0;
        const off = isOff ? isOff(key) : counts !== null && n === 0;
        return (
          <button
            key={key}
            type="button"
            className={`dtab-b${value === key ? " on" : off ? " off" : ""}`}
            aria-pressed={value === key}
            aria-disabled={off}
            title={`${label.date} · ${off ? t("common:dayTabs.noMatches") : countLabel(n)}`}
            onClick={() => !off && onChange(key)}
          >
            <span className="dtab-n">{label.name}</span>
            <span className="dtab-d">
              {day}
              {newMonth && <small> {month}</small>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Marca por qué lado de la tira quedan días sin ver (el CSS difumina ese borde). */
function markEdges(g: HTMLElement) {
  g.toggleAttribute("data-fl", g.scrollLeft > 1);
  g.toggleAttribute("data-fr", g.scrollLeft + g.clientWidth < g.scrollWidth - 1);
}

/** La fila de la lista (nivel 3, debajo de la barra): texto pequeño en gris,
 * sin cajas. Cuántos hay y el orden, la leyenda, la vista y las acciones, y a
 * la derecha (`end`) el enlace a Aciertos. */
export function ListRow({ children, end }: { children?: ReactNode; end?: ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const items = flatten(children);
  // Sin nada que decir (p. ej. una liga sin selecciones con «Todas»), no ocupa sitio.
  if (items.length === 0 && !end) return null;
  // En móvil, si detrás del primero (cuántos y el orden) quedan dos cosas o más, se pliegan en «Más ▾».
  const fold = items.length - 1 + (end ? 1 : 0) >= 2;
  return (
    <div className={`lrow${fold ? " lrow-fold" : ""}${open ? " lrow-open" : ""}`}>
      {items[0]}
      {fold && (
        <button type="button" className="tlink lrow-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t("common:listRow.less") : t("common:listRow.more")}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={open ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
          </svg>
        </button>
      )}
      {items.slice(1)}
      {end && <span className="lrow-end">{end}</span>}
    </div>
  );
}

/** Opciones como texto («ordenadas por más raras · más largas», «Contexto:
 * Cualquiera · En casa…»): la elegida, en tinta y subrayada. */
export function TextOptions<T extends string>({
  label,
  ariaLabel,
  options,
  value,
  onChange,
}: {
  label: ReactNode;
  ariaLabel: string;
  options: { value: T; label: string; title?: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <span className="topt" role="group" aria-label={ariaLabel}>
      <span>{label}</span>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} title={o.title} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </span>
  );
}

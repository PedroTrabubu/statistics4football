import { Children, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { dayLabel } from "../../lib/streaks";

/** Barra de filtros común (frontend/DESIGN.md «Barra de filtros»): una fila,
 * fija bajo la barra de arriba, con controles de 32 px y cada filtro con su
 * nombre en versalitas. Orden: la jornada, los filtros y, al final a la
 * derecha, el buscador corto. Solo lo que cambia los datos; lo que cambia
 * cómo se ven va en la fila de la lista (`ListRow`). */
export function FilterBar({ children, fixed = true }: { children: ReactNode; fixed?: boolean }) {
  // Sin fijar cuando debajo va otra barra fija (el día de Partidos con «Todas», sobre la jornada de cada liga).
  return <div className={fixed ? "vbar fbx" : "vbar fbx fbx-static"}>{children}</div>;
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

/** Día en una línea: «Todos» y los próximos días (Hoy, Mañana, Sáb…). La
 * fecha y cuántos hay, al pasar el ratón; un día sin nada, en gris y sin
 * pulsar. `value` null = todos; `counts` null mientras carga. */
export function DayFilter({
  days,
  value,
  onChange,
  counts,
  countLabel,
  allTitle,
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
  /** Qué días van en gris; de partida, los que no tienen nada. */
  isOff?: (day: string) => boolean;
}) {
  const { t } = useTranslation();
  return (
    <FilterGroup label={t("common:dayTabs.label")}>
      <div className="dseg" role="group" aria-label={t("common:dayTabs.label")}>
        <button type="button" className={value === null ? "on" : undefined} aria-pressed={value === null} title={allTitle} onClick={() => onChange(null)}>
          {t("common:dayTabs.all")}
        </button>
        {days.map((key, i) => {
          const label = dayLabel(key, i);
          const n = counts?.[key] ?? 0;
          const off = isOff ? isOff(key) : counts !== null && n === 0;
          return (
            <button
              key={key}
              type="button"
              className={value === key ? "on" : off ? "off" : undefined}
              aria-pressed={value === key}
              aria-disabled={off}
              title={`${label.date} · ${off ? t("common:dayTabs.noMatches") : countLabel(n)}`}
              onClick={() => !off && onChange(key)}
            >
              {label.name}
            </button>
          );
        })}
      </div>
    </FilterGroup>
  );
}

/** La fila de la lista (nivel 3, debajo de la barra): texto pequeño en gris,
 * sin cajas. Cuántos hay y el orden, la leyenda, la vista y las acciones, y a
 * la derecha (`end`) el enlace a Aciertos. */
export function ListRow({ children, end }: { children?: ReactNode; end?: ReactNode }) {
  // Sin nada que decir (p. ej. una liga sin selecciones con «Todas»), no ocupa sitio.
  if (Children.toArray(children).length === 0 && !end) return null;
  return (
    <div className="lrow">
      {children}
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

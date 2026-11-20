import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";

/** (i) del rediseño (frontend/DESIGN.md §4): botón redondo que abre una ficha
 * blanca con filete negro arriba, título en versalitas y sus párrafos. Se
 * abre al pasar el ratón o al pulsar; Escape o pulsar fuera lo cierran.
 * `lead`: lo que va delante del botón dentro del mismo grupo (p. ej. «Alta
 * confianza»). */
export function InfoCard({
  label,
  title,
  lead,
  children,
  style,
}: {
  /** Texto del botón para el lector de pantalla. */
  label: string;
  title: ReactNode;
  lead?: ReactNode;
  children: ReactNode;
  /** Ajustes de posición de la ficha (p. ej. alinear a la izquierda). */
  style?: CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const shown = open || hover;
  return (
    <span ref={root} className="tipw" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      {lead}
      <button className="ib" type="button" aria-label={label} aria-expanded={shown} onClick={() => setOpen((v) => !v)}>
        i
      </button>
      {shown && (
        <span className="tip" role="tooltip" style={style}>
          <span className="tip-h">{title}</span>
          {children}
        </span>
      )}
    </span>
  );
}

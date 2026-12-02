import { type CSSProperties, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { useKeepInView } from "../../lib/useKeepInView";

/** Abierto al pasar el ratón o al pulsar; Escape o pulsar fuera lo cierran. */
function useInfoToggle(): {
  root: RefObject<HTMLSpanElement | null>;
  shown: boolean;
  hover: (on: boolean) => void;
  toggle: () => void;
} {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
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
  return { root, shown: open || hovered, hover: setHovered, toggle: () => setOpen((v) => !v) };
}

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
  const { root, shown, hover, toggle } = useInfoToggle();
  const card = useRef<HTMLSpanElement>(null);
  useKeepInView(card, shown);
  return (
    <span ref={root} className="tipw" onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)}>
      {lead}
      <button className="ib" type="button" aria-label={label} aria-expanded={shown} onClick={toggle}>
        i
      </button>
      {shown && (
        <span ref={card} className="tip" role="tooltip" style={style}>
          <span className="tip-h">{title}</span>
          {children}
        </span>
      )}
    </span>
  );
}

/** La misma (i) con la ficha de las tarjetas de Picks (.pop): cabecera con
 * título y valor, y sus apartados (pop-s) con cifras. `children` lleva todo
 * el contenido, cabecera incluida. */
export function PopCard({
  label,
  lead,
  className,
  buttonStyle,
  children,
}: {
  label: string;
  lead?: ReactNode;
  /** Clases del grupo, además de tipw (p. ej. pm-pd). */
  className?: string;
  buttonStyle?: CSSProperties;
  children: ReactNode;
}) {
  const { root, shown, hover, toggle } = useInfoToggle();
  const card = useRef<HTMLSpanElement>(null);
  useKeepInView(card, shown);
  return (
    <span ref={root} className={className ? `tipw ${className}` : "tipw"} onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)}>
      {lead}
      <button className="ib" type="button" aria-label={label} aria-expanded={shown} onClick={toggle} style={buttonStyle}>
        i
      </button>
      {shown && (
        <span ref={card} className="pop" role="tooltip">
          {children}
        </span>
      )}
    </span>
  );
}

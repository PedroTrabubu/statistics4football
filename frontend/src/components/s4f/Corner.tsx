import type { CSSProperties } from "react";

/** Nivel de verde del córner (5 tonos, --c1..--c5): más intenso cuanto más alto. */
export function cornerLevel(pct: number): number {
  return pct < 40 ? 1 : pct < 55 ? 2 : pct < 70 ? 3 : pct < 85 ? 4 : 5;
}

/** Forma del córner de datos (frontend/DESIGN.md §4): el verde ocupa el % de
 * la superficie y el cuadro rojo de la esquina, el resto. `pct` en 0..100. */
export function cornerShape(pct: number): { d: string; x: number; w: number } {
  const n = 100 * Math.sqrt(1 - Math.min(100, Math.max(0, pct)) / 100);
  const s = n - 9;
  if (s < 12) {
    return { d: "M0 4A4 4 0 0 1 4 0H96A4 4 0 0 1 100 4V96A4 4 0 0 1 96 100H4A4 4 0 0 1 0 96Z", x: 0, w: 0 };
  }
  const e = (100 - n).toFixed(1);
  const nn = n.toFixed(1);
  const d =
    100 - n > 8
      ? `M0 4A4 4 0 0 1 4 0H${e}V${nn}H100V96A4 4 0 0 1 96 100H4A4 4 0 0 1 0 96Z`
      : `M0 0H${e}V${nn}H100V100H0Z`;
  return { d, x: Number((100 - s + 3.5).toFixed(1)), w: Math.max(0, Number((s - 7).toFixed(1))) };
}

/** Córner de datos: un porcentaje o una probabilidad, nunca otra cosa. Rayado
 * si la muestra es pequeña (`low`). `delay`: retraso de su animación. */
export function Corner({ pct, size, low = false, delay }: { pct: number; size: number; low?: boolean; delay?: string }) {
  const { d, x, w } = cornerShape(pct);
  return (
    <span className={low ? "cgw low" : "cgw"}>
      <svg
        className={`cg cg-fill lv${cornerLevel(pct)}`}
        width={size}
        height={size}
        viewBox="0 0 100 100"
        aria-hidden="true"
        style={delay ? ({ "--d": delay } as CSSProperties) : undefined}
      >
        <path d={d} />
        <rect x={x} y="3.5" width={w} height={w} rx="2" />
      </svg>
    </span>
  );
}

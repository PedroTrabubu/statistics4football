import { withPercent } from "../../lib/format";

/** Barra de «se cumplió / no se cumplió» con el % dentro de cada tramo (solo
 * si cabe, desde el 15 %). `size`: big (24 px, fila del equipo) o small
 * (16 px, cabecera de Local/Visitante). */
export function HitBar({ pct, size, height, delay }: { pct: number; size: "big" | "small"; height: number; delay?: string }) {
  const miss = 100 - pct;
  return (
    <span className={`bar bar-lab ${size}`} style={{ height }}>
      <span className="bar-g grow-clip" style={{ width: `${pct}%`, animationDelay: delay }}>
        <span className="bl">{pct >= 15 ? withPercent(String(pct)) : ""}</span>
      </span>
      <span className="br">{miss >= 15 ? withPercent(String(miss)) : ""}</span>
    </span>
  );
}

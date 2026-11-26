import type { ReactNode } from "react";
import { Crest } from "../s4f/Crest";
import { TeamLabel } from "../s4f/TeamLabel";

/** Tramo de una barra partida (victorias/empates/derrotas, a favor/en contra).
 * `fill`: en el color del equipo (tinta el local, gris oscuro el visitante). */
export type Seg = { value: number; kind: "hit" | "neutral" | "miss" | "fill" };

/** Cabecera de una comparativa: cada equipo encima de su mitad. */
export function CmpHead({ home, away, league }: { home: string; away: string; league: string }) {
  return (
    <div className="cmp-head">
      <span className="f-team">
        <Crest team={home} league={league} size={20} />
        <TeamLabel name={home} />
      </span>
      <span className="f-team">
        <TeamLabel name={away} />
        <Crest team={away} league={league} size={20} />
      </span>
    </div>
  );
}

function Bar({ side, width, segs }: { side: "h" | "a"; width?: number; segs?: Seg[] }) {
  const total = segs?.reduce((a, s) => a + s.value, 0) ?? 0;
  return (
    <span className={`cmp-bar ${side}`} aria-hidden="true">
      {segs && total > 0
        ? segs.map((s, i) => (s.value > 0 ? <span key={i} className={s.kind === "fill" ? `k-${side}` : `k-${s.kind}`} style={{ width: `${(s.value / total) * 100}%` }} /> : null))
        : width !== undefined && width > 0 && <span className={side === "h" ? "k-h" : "k-a"} style={{ width: `${width}%` }} />}
    </span>
  );
}

/** Una fila de la comparativa (frontend/DESIGN.md §4): la cifra de cada
 * equipo a los lados, la estadística en medio y debajo las dos barras, que
 * salen del centro. Barra proporcional a la mayor de las dos cifras
 * (`values`) o partida en tramos (`homeSegs`/`awaySegs`). */
export function CmpRow({
  label,
  home,
  away,
  values,
  homeSegs,
  awaySegs,
}: {
  label: ReactNode;
  home: ReactNode;
  away: ReactNode;
  values?: [number | null | undefined, number | null | undefined];
  homeSegs?: Seg[];
  awaySegs?: Seg[];
}) {
  const [h, a] = values ?? [null, null];
  const max = Math.max(h ?? 0, a ?? 0);
  const pct = (v: number | null | undefined) => (v == null || max <= 0 ? 0 : (v / max) * 100);
  return (
    <div className="cmp">
      <div className="cmp-top">
        <span className="cmp-v">{home}</span>
        <span className="cmp-l">{label}</span>
        <span className="cmp-v" style={{ textAlign: "right" }}>
          {away}
        </span>
      </div>
      <Bar side="h" width={values ? pct(h) : undefined} segs={homeSegs} />
      <Bar side="a" width={values ? pct(a) : undefined} segs={awaySegs} />
    </div>
  );
}

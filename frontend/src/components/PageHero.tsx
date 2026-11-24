import type { ReactNode } from "react";
import { useLeagueBarRegister } from "../lib/leagueBar";

/** Cabecera común de las páginas (frontend/DESIGN.md §4), en una fila: filete
 * negro de 3 px arriba; el título a la izquierda (lo elegido, si la página
 * elige algo), las cifras clave solo si dicen algo que no está debajo
 * (`aside`) y, a la derecha, la liga con sus logos y la temporada (el hueco
 * donde LeagueSwitch se pinta). Sin antetítulo ni frase: el menú lateral ya
 * dice dónde se está. `children`, debajo de la fila (p. ej. «Cómo se lee»). */
export function PageHero({
  title,
  aside,
  bare = false,
  children,
}: {
  title: string;
  aside?: ReactNode;
  /** `aside` tal cual, sin la columna .hn-px. */
  bare?: boolean;
  children?: ReactNode;
}) {
  const registerLeagueSlot = useLeagueBarRegister();
  return (
    <header className="hn ph">
      <h1 className="cond ph-h">{title}</h1>
      {aside && (bare ? aside : <div className="hn-px">{aside}</div>)}
      <div className="ph-lg" ref={registerLeagueSlot} />
      {children && <div className="ph-more">{children}</div>}
    </header>
  );
}

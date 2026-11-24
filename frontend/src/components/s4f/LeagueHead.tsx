import type { ReactNode } from "react";
import { leagueName } from "../../lib/leagues";
import { leagueLogo } from "../../lib/logos";

/** Nombre de una liga con su logo, encima de su bloque cuando se ven todas
 * (Partidos, Alta probabilidad). `children` va a la derecha (la temporada). */
export function LeagueHead({ code, children }: { code: string; children?: ReactNode }) {
  const logo = leagueLogo(code);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px 16px", paddingBottom: 10 }}>
      <div className="lg-h">
        {logo && (
          <span className="plate" aria-hidden="true">
            <img src={logo} alt="" />
          </span>
        )}
        <h2 className="cond">{leagueName(code)}</h2>
      </div>
      {children}
    </div>
  );
}

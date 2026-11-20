import { useState } from "react";
import { getTeamCrest, teamInitials } from "../../lib/logos";

/** Escudo suelto del rediseño: una imagen cuadrada de `size` px, sin caja
 * (decorativa: siempre va junto al nombre). Sin escudo, las iniciales. */
export function Crest({ team, league, size }: { team: string; league?: string | null; size: number }) {
  const src = getTeamCrest(league, team);
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) {
    return (
      <span className="crest-x" aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
        {teamInitials(team)}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(src)}
      style={{ width: size, height: size, objectFit: "contain", flex: "none" }}
    />
  );
}

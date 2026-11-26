import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import type { League } from "../api/types";
import { useLeagueBarSlot } from "../lib/leagueBar";
import { leagueName, leagueShortName, orderLeagues } from "../lib/leagues";
import { leagueLogo } from "../lib/logos";

/** Logos de tinta oscura: en el tema oscuro se pintan en blanco para que se vean (sin placa). */
const DARK_INK_LOGOS = new Set(["ENG-Premier League", "FRA-Ligue 1", "INT-Champions League"]);

/** Selector de liga a la derecha de la cabecera de la página (frontend/DESIGN.md
 * §4): los logos de las ligas (atenuados) y la activa con su nombre y raya;
 * LaLiga siempre primero. Con `allowAll`, «Todas» delante para ver todas las
 * ligas a la vez (value null). `aside` va a la derecha (la temporada). La
 * página sigue mandando en el estado; el selector se pinta en el hueco de su
 * cabecera (PageHero). */
export function LeagueSwitch({
  leagues,
  value,
  onChange,
  allowAll = false,
  aside,
  noteOf,
}: {
  leagues: League[] | null;
  value: string | null;
  onChange: (code: string | null) => void;
  allowAll?: boolean;
  aside?: ReactNode;
  /** Un añadido al nombre de una liga y su explicación (p. ej. la Champions «no evaluada» en Aciertos). */
  noteOf?: (code: string) => { suffix: string; title: string } | undefined;
}) {
  const { t } = useTranslation();
  const slot = useLeagueBarSlot();
  const group = useRef<HTMLDivElement>(null);

  // En móvil las ligas van en una línea que se desliza: la elegida, a la vista (centrada si hay sitio).
  useEffect(() => {
    const g = group.current;
    const on = g?.querySelector<HTMLElement>(".lgl-b.on");
    if (!g || !on || g.scrollWidth <= g.clientWidth) return;
    g.scrollLeft += on.getBoundingClientRect().left - g.getBoundingClientRect().left - (g.clientWidth - on.offsetWidth) / 2;
  }, [value, leagues, slot]);

  if (!slot) return null;

  return createPortal(
    <div className="lgl">
      <div ref={group} className="lgl-g" role="group" aria-label={t("common:league.label")}>
        {leagues && allowAll && (
          <button
            type="button"
            aria-pressed={value === null}
            className={value === null ? "lgl-b lgl-t on" : "lgl-b lgl-t"}
            onClick={() => onChange(null)}
          >
            {leagues.length === 2 ? t("common:league.both") : t("common:league.all")}
          </button>
        )}
        {leagues &&
          orderLeagues(leagues).map((league) => {
            const on = value === league.code;
            const note = noteOf?.(league.code);
            const logo = leagueLogo(league.code);
            const label = `${leagueName(league.code)}${note ? ` (${note.suffix})` : ""}`;
            return (
              <button
                key={league.id}
                type="button"
                aria-pressed={on}
                aria-label={label}
                title={note?.title}
                className={on ? "lgl-b on" : "lgl-b"}
                onClick={() => onChange(league.code)}
              >
                {logo && (
                  <span className={DARK_INK_LOGOS.has(league.code) ? "lgl-p ink" : "lgl-p"}>
                    <img src={logo} alt="" decoding="async" draggable={false} />
                  </span>
                )}
                {(on || !logo) && (
                  <span className="lgl-n">
                    {leagueShortName(league.code)}
                    {note && ` (${note.suffix})`}
                  </span>
                )}
              </button>
            );
          })}
      </div>
      {aside}
    </div>,
    slot,
  );
}

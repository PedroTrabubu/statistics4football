import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import type { League } from "../api/types";
import { useLeagueBarSlot } from "../lib/leagueBar";
import { leagueName, leagueShortName, orderLeagues } from "../lib/leagues";

/** Fila de ligas en texto, debajo del menú (frontend/DESIGN.md §4): la activa
 * en negro con raya, el resto en gris; LaLiga siempre primero. Con
 * `allowAll`, «Todas» para ver todas las ligas a la vez (value null).
 * `aside` va a la derecha (la temporada). La página sigue mandando en el
 * estado; la fila se pinta en el hueco del Layout. */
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
  if (!slot) return null;

  return createPortal(
    <div className="lgbar">
      <div className="lgbar-in">
        <div role="group" aria-label={t("common:league.label")}>
          {leagues &&
            orderLeagues(leagues).map((league) => {
              const note = noteOf?.(league.code);
              return (
                <button
                  key={league.id}
                  type="button"
                  aria-pressed={value === league.code}
                  title={note ? note.title : leagueName(league.code)}
                  className={value === league.code ? "lgc on" : "lgc"}
                  onClick={() => onChange(league.code)}
                >
                  {leagueShortName(league.code)}
                  {note && ` (${note.suffix})`}
                </button>
              );
            })}
          {leagues && allowAll && (
            <button
              type="button"
              aria-pressed={value === null}
              className={value === null ? "lgc on" : "lgc"}
              onClick={() => onChange(null)}
            >
              {leagues.length === 2 ? t("common:league.both") : t("common:league.all")}
            </button>
          )}
        </div>
        {aside}
      </div>
    </div>,
    slot,
  );
}

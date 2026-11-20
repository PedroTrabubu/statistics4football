import { createContext, useContext } from "react";

/** Hueco de la fila de ligas, justo debajo del menú (Layout). Cada página
 * sigue mandando en su liga y su temporada: LeagueSwitch pinta la fila ahí
 * con un portal. Null hasta que el Layout se monta. */
export const LeagueBarSlot = createContext<HTMLElement | null>(null);

export function useLeagueBarSlot(): HTMLElement | null {
  return useContext(LeagueBarSlot);
}

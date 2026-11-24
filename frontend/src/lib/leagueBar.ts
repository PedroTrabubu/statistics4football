import { createContext, useContext } from "react";

/** Hueco del selector de liga, a la derecha de la cabecera de cada página
 * (PageHero lo registra al montarse). Cada página sigue mandando en su liga y
 * su temporada: LeagueSwitch se pinta ahí con un portal. `slot` es null
 * mientras la página no tiene cabecera. */
export interface LeagueBar {
  slot: HTMLElement | null;
  setSlot: (slot: HTMLElement | null) => void;
}

export const LeagueBarSlot = createContext<LeagueBar>({ slot: null, setSlot: () => {} });

export function useLeagueBarSlot(): HTMLElement | null {
  return useContext(LeagueBarSlot).slot;
}

export function useLeagueBarRegister(): (slot: HTMLElement | null) => void {
  return useContext(LeagueBarSlot).setSlot;
}

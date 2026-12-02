import { useSyncExternalStore } from "react";

/** El ancho de móvil de toda la web (frontend/DESIGN.md «Móvil»). */
export const MOBILE_QUERY = "(max-width: 599px)";

/** Si se cumple una media query, al día al girar el móvil o cambiar el tamaño (false sin matchMedia, p. ej. en las
 * pruebas). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener("change", onChange);
      return () => list?.removeEventListener("change", onChange);
    },
    () => window.matchMedia?.(query)?.matches ?? false,
    () => false,
  );
}

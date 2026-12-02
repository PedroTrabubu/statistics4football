import { type RefObject, useLayoutEffect } from "react";

/** Margen mínimo entre un desplegable y el borde de la pantalla. */
const MARGIN = 8;

/** Mantiene un desplegable (menú, ficha de la (i)) dentro de la pantalla: al abrirse, si se sale por un lado, lo
 * recoloca lo justo cambiando su `left` (no con transform: el navegador seguiría contando la posición de antes y la
 * página se ensancharía). El ancho máximo lo pone el CSS (`max-width: calc(100vw - 16px)`). Se recoloca al cambiar
 * el tamaño o girar el móvil, y al cerrarse vuelve a su posición del CSS. */
export function useKeepInView(ref: RefObject<HTMLElement | null>, open: boolean) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    // Lo que trae del componente (p. ej. right: 0), para volver a ello.
    const base = { left: el.style.left, right: el.style.right };
    const place = () => {
      el.style.left = base.left;
      el.style.right = base.right;
      // Medida sin la animación de entrada (la ficha de Picks entra escalada y mediría menos), con su transform fijo
      // (el centrado de .tip) incluido.
      const animation = el.style.animation;
      el.style.animation = "none";
      const r = el.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      let dx = 0;
      if (r.right > width - MARGIN) dx = width - MARGIN - r.right;
      if (r.left + dx < MARGIN) dx = MARGIN - r.left;
      if (dx !== 0) {
        const marginLeft = parseFloat(getComputedStyle(el).marginLeft) || 0;
        el.style.left = `${Math.round(el.offsetLeft - marginLeft + dx)}px`;
        el.style.right = "auto";
      }
      el.style.animation = animation;
    };
    place();
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      el.style.left = base.left;
      el.style.right = base.right;
    };
  }, [open, ref]);
}

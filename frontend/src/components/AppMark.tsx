/** Logo «Córner»: L verde y cuadro rojo relleno en la esquina superior derecha
 * (frontend/DESIGN.md §4). Dibujado en SVG, sin piezas superpuestas. */
export function AppMark({ size = 30 }: { size?: number }) {
  return (
    <svg
      className="lg-svg"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
      style={{ display: "block", flex: "none" }}
    >
      <path d="M0 4A4 4 0 0 1 4 0H52V48H100V96A4 4 0 0 1 96 100H4A4 4 0 0 1 0 96Z" style={{ fill: "var(--hit)" }} />
      <rect className="lr lr-fill" x="64.5" y="3.5" width="32" height="32" rx="2" />
    </svg>
  );
}

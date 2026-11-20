import type { ReactNode } from "react";

/** Cabecera común de las páginas (frontend/DESIGN.md §4): filete negro de
 * 3 px arriba, sin líneas a los lados ni debajo. A la izquierda, antetítulo,
 * título (56 px; 48 si es largo) y una frase de para qué sirve la página; a la
 * derecha, las cifras clave (`aside`). */
export function PageHero({
  eyebrow,
  title,
  lead,
  aside,
  bare = false,
  children,
}: {
  eyebrow?: ReactNode;
  title: string;
  /** Sin uso desde el rediseño (la palabra en cursiva desapareció). */
  accentWords?: number;
  lead?: ReactNode;
  aside?: ReactNode;
  /** `aside` tal cual, sin la columna .hn-px (p. ej. el titular de Porcentajes). */
  bare?: boolean;
  /** Bajo el texto (ej. un enlace). */
  children?: ReactNode;
}) {
  return (
    <header className="hn">
      <div className="hn-t">
        {eyebrow && <p className="hn-k">{eyebrow}</p>}
        <h1 className={title.length > 22 ? "cond hn-h sm" : "cond hn-h"}>{title}</h1>
        {lead && <div className="hn-d">{lead}</div>}
        {children}
      </div>
      {aside && (bare ? aside : <div className="hn-px">{aside}</div>)}
    </header>
  );
}

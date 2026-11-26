import { shortTeamName } from "../../lib/teamNames";

/** Nombre de un equipo donde el sitio es justo (dos equipos en una línea, columnas estrechas): el real del club
 * y, en móvil, el corto (lib/teamNames; estilos .tn-l/.tn-s en s4f-shell.css). El lector de pantalla lee siempre
 * el real. */
export function TeamLabel({ name }: { name: string }) {
  const short = shortTeamName(name);
  if (short === name) return <>{name}</>;
  return (
    <>
      <span className="tn-l">{name}</span>
      <span className="tn-s" aria-hidden="true">
        {short}
      </span>
    </>
  );
}

import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { leagueParam } from "../lib/leagues";
import { QUERY, ROUTES, withQuery } from "../lib/routes";

/** Enlace discreto, a la derecha de la barra de pestañas, a la sección de
 * Aciertos de esta página (con su liga, o todas). Lo que antes eran sus
 * pestañas «Resumen» y «Tabla de aciertos». */
export function HitRateLink({ section, league }: { section: "probablePicks" | "highProbability" | "streaks"; league: string | null }) {
  const { t } = useTranslation();
  const to = `${withQuery(ROUTES.hitRate, { [QUERY.league]: league ? leagueParam({ code: league }) : null })}#ac-${section}`;
  return (
    <Link className="acc-lnk" to={to}>
      {t("common:seeHitRate")}
    </Link>
  );
}

import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getHitRateIndex, getHitRateSlice } from "../api/client";
import type { HitRateModelKey } from "../api/types";
import { formatSeason, withPercent } from "../lib/format";
import { leagueParam } from "../lib/leagues";
import { ALL_PARAM, QUERY, ROUTES, withQuery } from "../lib/routes";
import { useApi } from "../lib/useApi";

type Section = "probablePicks" | "highProbability" | "streaks";

/** El modelo de Aciertos de cada sección (las rachas no tienen: su cifra la da la página). */
const MODEL: Partial<Record<Section, HitRateModelKey>> = {
  probablePicks: "probable_picks",
  highProbability: "high_probability",
};

/** Enlace discreto, a la derecha de la barra, a la sección de Aciertos de esta
 * página (con su liga, o todas), con una sola cifra: el acierto de la
 * temporada, el mismo que se ve al llegar («Acierto 26/27: 77 % →»). En Rachas
 * el texto lo da la página (`label`, del estudio). Sin cifra, «Ver aciertos →».
 * Es lo que antes eran las cifras de la cabecera. */
export function HitRateLink({
  section,
  league,
  season,
  label,
}: {
  section: Section;
  league: string | null;
  /** La temporada que se ve en la página (Picks); sin ella, la última con datos. */
  season?: string | null;
  label?: string | null;
}) {
  const { t } = useTranslation();
  const model = MODEL[section];
  const index = useApi(() => (model ? getHitRateIndex() : Promise.resolve(null)), [model]);
  const data = index.data?.available ? index.data : null;
  // Como en Aciertos: una liga sin aciertos cuenta como todas.
  const info = data?.leagues.find((l) => l.code === league);
  const seasons = info?.seasons ?? data?.seasons ?? [];
  const latest = seasons.at(-1) ?? null;
  const shown = season ?? latest;
  const valid = shown !== null && seasons.includes(shown);
  const slice = useApi(
    () => (model && valid ? getHitRateSlice(info?.code ?? ALL_PARAM, shown) : Promise.resolve(null)),
    [model, valid, info?.code, shown],
  );
  const m = model ? slice.data?.models[model] : undefined;
  const rate = m?.available && m.total ? m.total.rate : null;

  const text =
    label ??
    (rate !== null && shown
      ? t("common:hitRateOf", { season: formatSeason(shown), pct: withPercent(String(Math.round(rate * 100))) })
      : t("common:seeHitRate"));
  const to = `${withQuery(ROUTES.hitRate, {
    [QUERY.league]: info ? leagueParam({ code: info.code }) : league ? leagueParam({ code: league }) : null,
    [QUERY.season]: valid && shown !== latest ? shown : null,
  })}#ac-${section}`;
  return (
    <Link className="acc-lnk" to={to}>
      {text}
    </Link>
  );
}

import { t } from "../i18n";
import type { MarketDef, MarketOption } from "./markets";

/** Frases cortas de lo elegido en Porcentajes: la leyenda (qué es verde y qué
 * rojo) y lo que pasó, para el titular («Marcaron los dos en 9 de sus 12
 * partidos.»). `what` va en mayúscula inicial. */
export interface OptionPhrases {
  hit: string;
  miss: string;
  what: string;
}

/** Estadísticas de línea (Más de / Menos de), por familia. */
const LINE_STATS = ["goles", "corners", "tarjetas", "puntos-tarjeta", "tiros", "tiros-puerta", "faltas"] as const;
type LineStat = (typeof LINE_STATS)[number];
type Scope = "match" | "team" | "rival" | "each";

function lineStat(market: MarketDef): LineStat | null {
  const key = market.family?.key ?? market.slug;
  return (LINE_STATS as readonly string[]).includes(key) ? (key as LineStat) : null;
}

function scopeOf(slug: string): Scope {
  if (slug.endsWith("-cada-equipo")) return "each";
  if (slug.endsWith("-equipo")) return "team";
  if (slug.endsWith("-rival")) return "rival";
  return "match";
}

const P = "markets:phrase";

export function optionPhrases(market: MarketDef, option: MarketOption, opposite: MarketOption | undefined): OptionPhrases {
  const stat = lineStat(market);
  if (stat && option.row) {
    const scope = scopeOf(market.slug);
    const values = {
      dir: t(`${P}.dir.${option.row}`),
      line: option.short ?? "",
      noun: t(`${P}.stat.${stat}.noun`),
      verb: t(`${P}.stat.${stat}.verb`),
      Verb: t(`${P}.stat.${stat}.Verb`),
      verbPl: t(`${P}.stat.${stat}.verbPl`),
    };
    const what = t(`${P}.scope.${scope}`, values);
    if (scope === "each") {
      return { what, hit: t(`${P}.each.hit`, values), miss: t(`${P}.each.miss`) };
    }
    return { what, hit: option.label, miss: opposite?.label ?? t("markets:page.notMet") };
  }

  // Hándicap de córners: «h-1.5» = sacar al menos 2 más que el rival.
  const hc = /^h(-?\d+(?:\.\d+)?)$/.exec(option.key);
  if (market.slug === "corners-handicap" && hc) {
    const h = Number(hc[1]);
    const what =
      h < 0
        ? t(`${P}.handicap.more`, { count: Math.ceil(-h) })
        : h < 1
          ? t(`${P}.handicap.equal`)
          : t(`${P}.handicap.less`, { count: Math.floor(h) });
    return { what, hit: t(`${P}.handicap.hit`, { h: option.label }), miss: t(`${P}.handicap.miss`) };
  }

  // Opciones sueltas, escritas una a una.
  // Las claves con punto («over-1.5-1p») van con «_» en los textos.
  const base = `${P}.option.${market.slug}.${option.key.replace(/\./g, "_")}`;
  const what = t(`${base}.what`, { defaultValue: "" });
  if (what) {
    return { what, hit: t(`${base}.hit`), miss: t(`${base}.miss`) };
  }
  // Sin frase propia: la opción tal cual.
  return {
    what: t(`${P}.fallback`, { option: option.label }),
    hit: option.label,
    miss: opposite?.label ?? t("markets:page.notMet"),
  };
}


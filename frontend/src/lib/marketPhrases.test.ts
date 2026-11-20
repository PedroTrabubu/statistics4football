import { describe, expect, test } from "vitest";
import { MARKETS, findMarket, type MarketDef, type MarketOption } from "./markets";
import { optionPhrases } from "./marketPhrases";

function opposite(market: MarketDef, option: MarketOption): MarketOption | undefined {
  const other = option.row === "over" ? "under" : option.row === "under" ? "over" : null;
  if (other) return market.options.find((o) => o.row === other && o.short === option.short);
  const plain = market.options.filter((o) => !o.row);
  return plain.length === 2 ? plain.find((o) => o.key !== option.key) : undefined;
}

function phrases(slug: string, key: string) {
  const market = findMarket(slug)!;
  const option = market.options.find((o) => o.key === key)!;
  return optionPhrases(market, option, opposite(market, option));
}

describe("optionPhrases", () => {
  test("todas las estadísticas y opciones tienen frases, sin claves sin traducir", () => {
    for (const market of MARKETS) {
      for (const option of market.options) {
        const p = optionPhrases(market, option, opposite(market, option));
        for (const text of [p.what, p.hit, p.miss]) {
          expect(text, `${market.slug} ${option.key}`).toBeTruthy();
          expect(text, `${market.slug} ${option.key}`).not.toMatch(/markets:|phrase\.|\{\{|«/);
        }
        expect(p.what[0], `${market.slug} ${option.key}`).toBe(p.what[0].toUpperCase());
      }
    }
  });

  test("como en el mockup: Ambos marcan y Córners", () => {
    expect(phrases("ambos-marcan", "si")).toEqual({ hit: "Marcaron los dos", miss: "Alguno no marcó", what: "Marcaron los dos" });
    expect(phrases("ambos-marcan", "no").what).toBe("Alguno se quedó sin marcar");
    expect(phrases("corners", "over-9.5")).toEqual({ hit: "Más de 9,5", miss: "Menos de 9,5", what: "Hubo más de 9,5 córners" });
  });

  test("el verbo y el sujeto según quién lo hace", () => {
    expect(phrases("corners-equipo", "over-4.5").what).toBe("Sacó más de 4,5 córners");
    expect(phrases("goles-rival", "under-1.5").what).toBe("Su rival marcó menos de 1,5 goles");
    expect(phrases("tarjetas-cada-equipo", "over-1.5")).toEqual({
      hit: "Los dos, más de 1,5",
      miss: "Alguno, no",
      what: "Los dos vieron más de 1,5 tarjetas",
    });
    expect(phrases("faltas", "under-23.5").what).toBe("Hubo menos de 23,5 faltas");
  });

  test("opciones sueltas, hándicap y claves con punto", () => {
    expect(phrases("goles-por-parte", "over-1.5-1p").what).toBe("Hubo más de 1,5 goles en la 1ª parte");
    expect(phrases("resultado", "no-pierde")).toEqual({ hit: "Ganó o empató", miss: "Perdió", what: "No perdió" });
    expect(phrases("descanso-final", "pg").what).toBe("Perdía al descanso y ganó");
    expect(phrases("corners-handicap", "h-1.5").what).toBe("Sacó al menos 2 córners más que su rival");
    expect(phrases("corners-handicap", "h-0.5").what).toBe("Sacó al menos 1 córner más que su rival");
    expect(phrases("corners-handicap", "h0.5").what).toBe("Sacó tantos córners o más que su rival");
    expect(phrases("corners-handicap", "h2.5").what).toBe("Sacó como mucho 2 córners menos que su rival");
  });
});

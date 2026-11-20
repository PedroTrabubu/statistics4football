import { describe, expect, it } from "vitest";
import { leagueZones, zoneOf } from "./zones";

describe("zonas de la clasificación", () => {
  it("LaLiga: cuatro a Champions, quinto y sexto a Europa y Conference, tres descensos", () => {
    expect([1, 4, 5, 6, 7, 17, 18, 20].map((p) => zoneOf("ESP-La Liga", p, 20))).toEqual([
      "ucl",
      "ucl",
      "uel",
      "uecl",
      null,
      null,
      "rel",
      "rel",
    ]);
  });

  it("el descenso se cuenta desde abajo según los equipos de la liga", () => {
    expect(zoneOf("GER-Bundesliga", 16, 18)).toBeNull();
    expect(zoneOf("GER-Bundesliga", 17, 18)).toBe("rel");
    expect(leagueZones("ESP-La Liga 2", 22).map((z) => [z.key, z.from, z.to])).toEqual([
      ["up", 1, 2],
      ["po", 3, 6],
      ["rel", 19, 22],
    ]);
  });

  it("sin zonas en las competiciones que no las tienen", () => {
    expect(leagueZones("INT-Champions League", 36)).toEqual([]);
    expect(zoneOf("INT-Champions League", 1, 36)).toBeNull();
  });
});

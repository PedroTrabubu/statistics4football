import { describe, expect, it } from "vitest";
import { getTeamCrest } from "./logos";
import { apiTeamName, shortTeamName, teamName, withTeamNames } from "./teamNames";
import { matchesSearch } from "./teamSearch";

describe("teamNames", () => {
  it("da el nombre real del club, y el mismo si no está en la tabla", () => {
    expect(teamName("Ath Bilbao")).toBe("Athletic Club");
    expect(teamName("La Coruna")).toBe("Deportivo de La Coruña");
    expect(teamName("Man United")).toBe("Manchester United");
    expect(teamName("Barcelona")).toBe("Barcelona");
  });

  it("arregla la «ø» rota de la BD", () => {
    expect(teamName("F.C. K�benhavn")).toBe("FC København");
  });

  it("el corto: el de siempre con sus tildes; vale el nombre real o el de la API", () => {
    expect(shortTeamName("Athletic Club")).toBe("Ath Bilbao");
    expect(shortTeamName("Ath Bilbao")).toBe("Ath Bilbao");
    expect(shortTeamName("Deportivo de La Coruña")).toBe("La Coruña");
    expect(shortTeamName("Málaga")).toBe("Málaga");
    expect(shortTeamName("Getafe")).toBe("Getafe");
  });

  it("vuelve al de la API desde el real o el corto", () => {
    expect(apiTeamName("Athletic Club")).toBe("Ath Bilbao");
    expect(apiTeamName("La Coruña")).toBe("La Coruna");
    expect(apiTeamName("Getafe")).toBe("Getafe");
  });

  it("cambia los nombres de una respuesta: textos y claves, a cualquier profundidad", () => {
    const data = {
      home_team: "Ath Bilbao",
      away_team: "Getafe",
      goals: 3,
      by_team: [{ key: "Man City", n: 4 }],
      teams: { Sociedad: { rate: 0.5 } },
      label: "Ath Bilbao gana",
    };
    expect(withTeamNames(data)).toEqual({
      home_team: "Athletic Club",
      away_team: "Getafe",
      goals: 3,
      by_team: [{ key: "Manchester City", n: 4 }],
      teams: { "Real Sociedad": { rate: 0.5 } },
      label: "Ath Bilbao gana",
    });
  });

  it("los escudos y el buscador siguen encontrando al equipo con el nombre real", () => {
    expect(getTeamCrest("ESP-La Liga", "Athletic Club")).toBe(getTeamCrest("ESP-La Liga", "Ath Bilbao"));
    expect(getTeamCrest("ESP-La Liga", "Athletic Club")).toBeDefined();
    expect(matchesSearch("Athletic Club", "ath bil")).toBe(true);
    expect(matchesSearch("Athletic Club", "athletic")).toBe(true);
    expect(matchesSearch("Real Sociedad", "sociedad")).toBe(true);
  });
});

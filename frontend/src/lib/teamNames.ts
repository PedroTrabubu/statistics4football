/** Nombres de equipo para mostrar (frontend/DESIGN.md, «Nombres de equipo»). La API usa los de
 * Football-Data.co.uk («Ath Bilbao», «Man United»); la web enseña el nombre real del club, completo y con sus
 * tildes («Athletic Club», «Manchester United»), y en móvil, donde no cabe, el corto de siempre («Ath Bilbao»,
 * «Man United»: components/s4f/TeamLabel).
 *
 * Los datos llegan ya con el nombre largo (api/client pasa cada respuesta por `withTeamNames`). El de la API
 * vuelve con `apiTeamName` donde hace falta el original: escudos, buscador y peticiones con un equipo. */

/** Nombre de la API -> [nombre real, nombre corto]. Sin corto, el real vale para todo. Solo los que cambian. */
const NAMES: Record<string, readonly [string, string?]> = {
  // LaLiga y Hypermotion
  Alaves: ["Deportivo Alavés", "Alavés"],
  Almeria: ["Almería"],
  "Ath Bilbao": ["Athletic Club", "Ath Bilbao"],
  "Ath Madrid": ["Atlético de Madrid", "Ath Madrid"],
  Betis: ["Real Betis", "Betis"],
  Cadiz: ["Cádiz"],
  Celta: ["Celta de Vigo", "Celta"],
  Espanol: ["Espanyol"],
  "La Coruna": ["Deportivo de La Coruña", "La Coruña"],
  Leganes: ["Leganés"],
  Malaga: ["Málaga"],
  Oviedo: ["Real Oviedo", "Oviedo"],
  Santander: ["Racing de Santander", "Santander"],
  Sociedad: ["Real Sociedad", "Sociedad"],
  Valladolid: ["Real Valladolid", "Valladolid"],
  Vallecano: ["Rayo Vallecano", "Vallecano"],
  Alcorcon: ["Alcorcón"],
  Castellon: ["Castellón"],
  "Celta B": ["Celta Fortuna", "Celta B"],
  Cordoba: ["Córdoba"],
  Ferrol: ["Racing de Ferrol", "Ferrol"],
  Logrones: ["Logroñés"],
  Mirandes: ["Mirandés"],
  "Sociedad B": ["Real Sociedad B", "Sociedad B"],
  "Sp Gijon": ["Sporting de Gijón", "Sp Gijón"],
  Zaragoza: ["Real Zaragoza", "Zaragoza"],
  // Premier League
  Brighton: ["Brighton & Hove Albion", "Brighton"],
  Coventry: ["Coventry City", "Coventry"],
  Hull: ["Hull City", "Hull"],
  Ipswich: ["Ipswich Town", "Ipswich"],
  Leeds: ["Leeds United", "Leeds"],
  Leicester: ["Leicester City", "Leicester"],
  Luton: ["Luton Town", "Luton"],
  "Man City": ["Manchester City", "Man City"],
  "Man United": ["Manchester United", "Man United"],
  Newcastle: ["Newcastle United", "Newcastle"],
  Norwich: ["Norwich City", "Norwich"],
  "Nott'm Forest": ["Nottingham Forest", "Nott'm Forest"],
  Tottenham: ["Tottenham Hotspur", "Tottenham"],
  "West Brom": ["West Bromwich Albion", "West Brom"],
  "West Ham": ["West Ham United", "West Ham"],
  Wolves: ["Wolverhampton Wanderers", "Wolves"],
  // Ligue 1
  Bordeaux: ["Girondins de Bordeaux", "Bordeaux"],
  Brest: ["Stade Brestois", "Brest"],
  Clermont: ["Clermont Foot", "Clermont"],
  Lyon: ["Olympique Lyonnais", "Lyon"],
  Marseille: ["Olympique de Marseille", "Marseille"],
  Nimes: ["Nîmes"],
  "Paris SG": ["Paris Saint-Germain", "Paris SG"],
  Reims: ["Stade de Reims", "Reims"],
  Rennes: ["Stade Rennais", "Rennes"],
  "St Etienne": ["Saint-Étienne", "St Étienne"],
  // Bundesliga
  "Bayern Munich": ["Bayern München", "Bayern"],
  Bielefeld: ["Arminia Bielefeld", "Bielefeld"],
  Darmstadt: ["Darmstadt 98", "Darmstadt"],
  Dortmund: ["Borussia Dortmund", "Dortmund"],
  "Ein Frankfurt": ["Eintracht Frankfurt", "Ein Frankfurt"],
  "FC Koln": ["1. FC Köln", "FC Köln"],
  "Greuther Furth": ["Greuther Fürth"],
  Hamburg: ["Hamburger SV", "Hamburg"],
  Hertha: ["Hertha BSC", "Hertha"],
  Leverkusen: ["Bayer Leverkusen", "Leverkusen"],
  "M'gladbach": ["Borussia Mönchengladbach", "M'gladbach"],
  Mainz: ["Mainz 05", "Mainz"],
  "St Pauli": ["St. Pauli"],
  // Serie A
  Verona: ["Hellas Verona", "Verona"],
  // Champions League (la BD guarda «F.C. København» con la «ø» rota)
  AEK: ["AEK Athens", "AEK"],
  "Bodo/Glimt": ["Bodø/Glimt"],
  "F.C. K�benhavn": ["FC København", "København"],
  "FK Qarabag": ["Qarabağ"],
  Fenerbahce: ["Fenerbahçe"],
  "Kairat Almaty": ["Kairat Almaty", "Kairat"],
  "LASK Linz": ["LASK"],
  Olympiakos: ["Olympiacos"],
  "PSV Eindhoven": ["PSV Eindhoven", "PSV"],
  "Sabah FK": ["Sabah"],
  "Shakhtar Donetsk": ["Shakhtar Donetsk", "Shakhtar"],
  "Slavia Prague": ["Slavia Praha", "Slavia"],
  "Slovan Bratislava": ["Slovan Bratislava", "Slovan"],
  "Sp Lisbon": ["Sporting CP", "Sporting"],
  "St. Gilloise": ["Union Saint-Gilloise", "St. Gilloise"],
  "Viking FK": ["Viking"],
};

const LONG = new Map<string, string>();
const SHORT = new Map<string, string>();
const API = new Map<string, string>();
for (const [api, [long, short = long]] of Object.entries(NAMES)) {
  LONG.set(api, long);
  SHORT.set(long, short);
  API.set(long, api);
  if (short !== long) API.set(short, api);
}

/** Nombre real del club a partir del de la API ("Ath Bilbao" -> "Athletic Club"); si no está en la tabla, el mismo. */
export function teamName(apiName: string): string {
  return LONG.get(apiName) ?? apiName;
}

/** Nombre corto, para donde no cabe el real ("Athletic Club" -> "Ath Bilbao"). Vale también el de la API. */
export function shortTeamName(name: string): string {
  return SHORT.get(teamName(name)) ?? name;
}

/** Nombre de la API a partir del real o del corto ("Athletic Club" -> "Ath Bilbao"); si no está, el mismo. */
export function apiTeamName(name: string): string {
  return API.get(name) ?? name;
}

/** Copia de una respuesta de la API con cada nombre de equipo cambiado por el real: cualquier texto o clave de
 * objeto que sea exactamente un nombre de la tabla (vienen en home_team, away_team, team, team_name, home/away,
 * key y como claves de los repartos por equipo). */
export function withTeamNames<T>(data: T): T {
  return convert(data) as T;
}

function convert(value: unknown): unknown {
  if (typeof value === "string") return LONG.get(value) ?? value;
  if (Array.isArray(value)) return value.map(convert);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[LONG.get(k) ?? k] = convert(v);
    return out;
  }
  return value;
}

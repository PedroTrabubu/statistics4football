import { type CSSProperties, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useMatch } from "react-router-dom";
import { LeagueBarSlot } from "../lib/leagueBar";
import { MARKET_GROUPS, SIDEBAR_MARKETS, findMarket, marketGroupLabel } from "../lib/markets";
import { ROUTES, ROUTE_PATTERNS, SHOW_BETTING, marketFromUrl, statPath } from "../lib/routes";
import { AppMark } from "./AppMark";
import { LanguageSwitch } from "./LanguageSwitch";
import { SiteFooter } from "./SiteFooter";
import { ThemeSwitch } from "./ThemeSwitch";

/** Menú principal (frontend/DESIGN.md §4), en este orden. `label`: clave de su
 * texto en nav. Porcentajes abarca todas las estadísticas y Árbitros. Picks
 * (combinadas), solo con VITE_SHOW_BETTING. */
const NAV_ITEMS = [
  { to: ROUTES.matches, label: "nav:matches" },
  { to: ROUTES.standings, label: "nav:standings" },
  { to: ROUTES.stats, label: "nav:percentages" },
  { to: ROUTES.probablePicks, label: "nav:probablePicks" },
  ...(SHOW_BETTING ? [{ to: ROUTES.picks, label: "nav:picks" }] : []),
  { to: ROUTES.highProbability, label: "nav:highProbability" },
  { to: ROUTES.streaks, label: "nav:streaks" },
  { to: ROUTES.myBets, label: "nav:myBets" },
  { to: ROUTES.glossary, label: "nav:glossary" },
  { to: ROUTES.hitRate, label: "nav:hitRate" },
];

/** Esqueleto de la herramienta: barra de la marca (logo, idioma, tema), menú
 * en una fila, fila de ligas (la pinta cada página en su hueco) y, en
 * Porcentajes, el submenú de estadísticas fijo arriba. Debajo, la página y el
 * pie. */
export function Layout() {
  const { t } = useTranslation();
  const [leagueSlot, setLeagueSlot] = useState<HTMLDivElement | null>(null);
  const currentMarket = findMarket(marketFromUrl(useMatch(ROUTE_PATTERNS.stat)?.params.stat));
  const inStats = useMatch(`${ROUTES.stats}/*`) !== null;
  // Los filtros de Porcentajes van fijos justo debajo del submenú: su altura
  // (cambia al partirse en dos líneas) va en --sbh.
  const [submenu, setSubmenu] = useState<HTMLElement | null>(null);
  const [submenuHeight, setSubmenuHeight] = useState(0);
  useEffect(() => {
    if (!submenu) return;
    const observer = new ResizeObserver(() => setSubmenuHeight(submenu.offsetHeight));
    observer.observe(submenu);
    return () => observer.disconnect();
  }, [submenu]);

  return (
    <div
      className="s4f"
      style={inStats && submenuHeight ? ({ "--sbh": `${submenuHeight}px` } as CSSProperties) : undefined}
    >
      {/* index.html lleva el título de la web; React 19 sube este a <head>. */}
      <title>Stats4Football</title>
      <header className="s4f-head">
        <div className="s4f-brandbar">
          <NavLink to={ROUTES.matches} className="s4f-brand" aria-label={t("nav:home")}>
            <AppMark />
            <span className="cond">Stats4Football</span>
          </NavLink>
          <div className="s4f-switches">
            <LanguageSwitch />
            <ThemeSwitch />
          </div>
        </div>
        <nav className="s4f-nav" aria-label={t("nav:sections")}>
          <div className="s4f-nav-in">
            {NAV_ITEMS.map(({ to, label }) => (
              <NavLink key={to} to={to} className={({ isActive }) => (isActive ? "sec on" : "sec")}>
                {t(label)}
              </NavLink>
            ))}
          </div>
        </nav>
      </header>

      <div className="lgslot" ref={setLeagueSlot} />

      {inStats && (
        <nav className="sbm" ref={setSubmenu} aria-label={t("nav:percentages")}>
          <div className="sbm-in">
            <div className="sbm-w">
              {MARKET_GROUPS.map((group) => (
                <span key={group} className="sbm-gr">
                  <span className="sbm-g">{marketGroupLabel(group)}</span>
                  {SIDEBAR_MARKETS.filter((market) => market.group === group).map((market) => {
                    // Una familia (Córners, Tarjetas...) queda activa en cualquiera de sus variantes.
                    const active =
                      currentMarket !== undefined &&
                      (currentMarket.slug === market.slug ||
                        (market.family !== undefined && currentMarket.family?.key === market.family.key));
                    return (
                      <NavLink
                        key={market.slug}
                        to={statPath(market.slug)}
                        className={active ? "sbm-a on" : "sbm-a"}
                        aria-current={active ? "page" : undefined}
                      >
                        {market.label}
                      </NavLink>
                    );
                  })}
                  {group === "stats" && (
                    <NavLink to={ROUTES.referees} className={({ isActive }) => (isActive ? "sbm-a on" : "sbm-a")}>
                      {t("nav:referees")}
                    </NavLink>
                  )}
                </span>
              ))}
            </div>
          </div>
        </nav>
      )}

      <LeagueBarSlot.Provider value={leagueSlot}>
        <main className="s4f-main">
          <Outlet />
        </main>
      </LeagueBarSlot.Provider>

      <SiteFooter />
    </div>
  );
}

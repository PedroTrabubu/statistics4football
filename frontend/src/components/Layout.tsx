import { type ComponentType, type SVGProps, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useLocation, useMatch } from "react-router-dom";
import { LeagueBarSlot } from "../lib/leagueBar";
import { type MarketDef, SIDEBAR_MARKETS, findMarket, marketGroupLabel } from "../lib/markets";
import { ROUTES, ROUTE_PATTERNS, SHOW_BETTING, marketFromUrl, statPath } from "../lib/routes";
import { AppMark } from "./AppMark";
import {
  IconBook,
  IconCheck,
  IconChevronRight,
  IconChevronsLeft,
  IconChevronsRight,
  IconClose,
  IconListChecks,
  IconMatches,
  IconMenu,
  IconPercent,
  IconReferee,
  IconStandings,
  IconStreak,
  IconTarget,
  IconTicket,
  IconWallet,
} from "./icons";
import { LanguageSwitch } from "./LanguageSwitch";
import { SiteFooter } from "./SiteFooter";
import { ThemeSwitch } from "./ThemeSwitch";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;
interface Item {
  to: string;
  label: string;
  icon: Icon;
}

/** Bloques del menú lateral (frontend/DESIGN.md §4). Porcentajes va aparte: lleva sus mercados debajo. */
const STATS_AFTER: Item[] = [
  { to: ROUTES.streaks, label: "nav:streaks", icon: IconStreak },
  { to: ROUTES.referees, label: "nav:referees", icon: IconReferee },
];
const PREDICTIONS: Item[] = [
  { to: ROUTES.probablePicks, label: "nav:probablePicks", icon: IconListChecks },
  ...(SHOW_BETTING ? [{ to: ROUTES.picks, label: "nav:picks", icon: IconTicket }] : []),
  { to: ROUTES.highProbability, label: "nav:highProbability", icon: IconTarget },
  { to: ROUTES.hitRate, label: "nav:hitRate", icon: IconCheck },
];

/** Grupos de mercados del lateral: Goles y Resultado como en markets; las
 * estadísticas se parten en dos para que se lean de un vistazo. */
type NavGroup = "goals" | "result" | "shots" | "cards";
const NAV_GROUPS: NavGroup[] = ["goals", "result", "shots", "cards"];
const SHOTS = ["corners", "tiros", "tiros-puerta"];

function navGroupOf(market: MarketDef): NavGroup {
  if (market.group !== "stats") return market.group;
  return SHOTS.includes(market.family?.key ?? market.slug) ? "shots" : "cards";
}

function navGroupLabel(group: NavGroup): string {
  return group === "shots" ? "nav:groupShots" : group === "cards" ? "nav:groupCards" : "";
}

const COLLAPSED_KEY = "s4f.sidebar";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "collapsed";
  } catch {
    return false;
  }
}

function saveCollapsed(collapsed: boolean) {
  try {
    if (collapsed) localStorage.setItem(COLLAPSED_KEY, "collapsed");
    else localStorage.removeItem(COLLAPSED_KEY);
  } catch {
    /* Sin almacenamiento: se pliega solo en esta visita. */
  }
}

const itemClass = (active: boolean, extra = "") => `sh-i${active ? " on" : ""}${extra}`;

/** Esqueleto de la herramienta: barra fija arriba (logo, idioma, tema) y
 * menú lateral con las secciones por bloques; en Porcentajes, sus mercados
 * en grupos que se abren de uno en uno. El lateral se pliega a iconos (se
 * recuerda en el navegador) y en el móvil se abre con la hamburguesa. */
export function Layout() {
  const { t } = useTranslation();
  const location = useLocation();
  // El selector de liga va en la cabecera de cada página: PageHero registra ahí su hueco.
  const [leagueSlot, setLeagueSlot] = useState<HTMLElement | null>(null);
  const leagueBar = useMemo(() => ({ slot: leagueSlot, setSlot: setLeagueSlot }), [leagueSlot]);
  const [collapsed, setCollapsed] = useState(readCollapsed);

  const currentMarket = findMarket(marketFromUrl(useMatch(ROUTE_PATTERNS.stat)?.params.stat));
  const inStats = useMatch(`${ROUTES.stats}/*`) !== null;
  const onReferees = useMatch(ROUTES.referees) !== null;
  const inPercentages = inStats && !onReferees;

  // Acordeón: abierto el grupo del mercado en el que se está; al abrir otro, se
  // cierra el anterior. Al cambiar de grupo de mercado, vuelve a abrirse el suyo.
  const currentGroup = currentMarket ? navGroupOf(currentMarket) : "goals";
  const [accordion, setAccordion] = useState<{ base: NavGroup; open: NavGroup | null }>({
    base: currentGroup,
    open: currentGroup,
  });
  const openGroup = accordion.base === currentGroup ? accordion.open : currentGroup;
  const setOpenGroup = (open: NavGroup | null) => setAccordion({ base: currentGroup, open });

  // En el móvil, el menú abierto pertenece a la página en la que se abrió: al cambiar de página, se cierra.
  const [drawerAt, setDrawerAt] = useState<string | null>(null);
  const drawer = drawerAt === location.pathname;

  // Abierto, el menú ocupa la pantalla: la página de debajo no se desplaza; Escape lo cierra, y también pasar a
  // escritorio (donde el lateral ya está a la vista).
  useEffect(() => {
    if (!drawer) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerAt(null);
    const wide = window.matchMedia("(min-width: 900px)");
    const onWide = () => wide.matches && setDrawerAt(null);
    document.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      document.body.style.overflow = before;
      document.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
    };
  }, [drawer]);

  const toggleCollapsed = () => {
    setCollapsed((now) => {
      saveCollapsed(!now);
      return !now;
    });
  };

  const isActive = (market: MarketDef) =>
    currentMarket !== undefined &&
    (currentMarket.slug === market.slug ||
      (market.family !== undefined && currentMarket.family?.key === market.family.key));

  const link = ({ to, label, icon: ItemIcon }: Item) => (
    <NavLink key={to} to={to} className={({ isActive: on }) => itemClass(on)} aria-label={collapsed ? t(label) : undefined}>
      <ItemIcon aria-hidden="true" />
      <span className="sh-tx">{t(label)}</span>
    </NavLink>
  );

  const rootClass = `s4f${collapsed ? " side-off" : ""}${drawer ? " side-drawer" : ""}`;

  return (
    <div className={rootClass}>
      {/* index.html lleva el título de la web; React 19 sube este a <head>. */}
      <title>Stats4Football</title>
      {/* En móvil y tablet: el logo a la izquierda y la hamburguesa a la derecha; el idioma y el tema van dentro del
          menú (s4f-shell.css). */}
      <header className="sh-top">
        <NavLink to={ROUTES.matches} className="s4f-brand" aria-label={t("nav:home")}>
          <AppMark />
          <span className="cond">Stats4Football</span>
        </NavLink>
        <div className="s4f-switches">
          <LanguageSwitch />
          <ThemeSwitch />
        </div>
        <button
          type="button"
          className="ghost sh-burger"
          aria-label={drawer ? t("nav:closeMenu") : t("nav:openMenu")}
          aria-expanded={drawer}
          aria-controls="sh-side"
          onClick={() => setDrawerAt(drawer ? null : location.pathname)}
        >
          {drawer ? <IconClose aria-hidden="true" /> : <IconMenu aria-hidden="true" />}
        </button>
      </header>

      <div className="sh">
        {/* Al elegir una sección en el menú del móvil, se cierra (también si es la página en la que se está). */}
        <aside
          className="sh-side"
          id="sh-side"
          aria-label={t("nav:sections")}
          onClick={(e) => drawer && (e.target as HTMLElement).closest("a") && setDrawerAt(null)}
        >
          <nav className="sh-nav">
            {link({ to: ROUTES.matches, label: "nav:matches", icon: IconMatches })}

            <p className="sh-g">{t("nav:statsBlock")}</p>
            {link({ to: ROUTES.standings, label: "nav:standings", icon: IconStandings })}
            {/* `end`: Árbitros cuelga de /stats pero tiene su propia entrada. */}
            <NavLink
              to={ROUTES.stats}
              end
              className={() => itemClass(inPercentages, inPercentages ? " open" : "")}
              aria-label={collapsed ? t("nav:percentages") : undefined}
            >
              <IconPercent aria-hidden="true" />
              <span className="sh-tx">{t("nav:percentages")}</span>
              <IconChevronRight className="sh-ch" width={14} height={14} strokeWidth={2} aria-hidden="true" />
            </NavLink>
            {/* Los grupos de Porcentajes: dentro de Porcentajes y, en el menú del móvil, siempre. */}
            {(inPercentages || drawer) && (
              <div className="sh-sub">
                {NAV_GROUPS.map((group) => {
                  const open = openGroup === group;
                  const markets = SIDEBAR_MARKETS.filter((market) => navGroupOf(market) === group);
                  const label = navGroupLabel(group);
                  return (
                    <div key={group}>
                      <button
                        type="button"
                        className="sh-sg"
                        aria-expanded={open}
                        onClick={() => setOpenGroup(open ? null : group)}
                      >
                        <span>{label ? t(label) : marketGroupLabel(group as "goals" | "result")}</span>
                        <IconChevronRight width={12} height={12} strokeWidth={2.2} aria-hidden="true" />
                      </button>
                      {open &&
                        markets.map((market) => {
                          const active = isActive(market);
                          return (
                            <NavLink
                              key={market.slug}
                              to={statPath(market.slug)}
                              className={active ? "sh-a on" : "sh-a"}
                              aria-current={active ? "page" : undefined}
                            >
                              {market.label}
                            </NavLink>
                          );
                        })}
                    </div>
                  );
                })}
              </div>
            )}
            {STATS_AFTER.map(link)}

            <p className="sh-g">{t("nav:predictionsBlock")}</p>
            {PREDICTIONS.map(link)}

            <div className="sh-sep" />
            {link({ to: ROUTES.myBets, label: "nav:myBets", icon: IconWallet })}
          </nav>
          <div className="sh-foot">
            <NavLink
              to={ROUTES.glossary}
              className={({ isActive: on }) => (on ? "sh-gl on" : "sh-gl")}
              aria-label={collapsed ? t("nav:glossary") : undefined}
            >
              <IconBook width={16} height={16} aria-hidden="true" />
              <span className="sh-tx">{t("nav:glossary")}</span>
            </NavLink>
            {/* Idioma y tema: en móvil y tablet aquí, pequeños, a la derecha de Glosario (en escritorio, arriba). */}
            <div className="s4f-switches sh-foot-sw">
              <LanguageSwitch />
              <ThemeSwitch />
            </div>
            <button
              type="button"
              className="sh-tg"
              aria-label={collapsed ? t("nav:expand") : t("nav:collapse")}
              aria-expanded={!collapsed}
              aria-controls="sh-side"
              onClick={toggleCollapsed}
            >
              {collapsed ? <IconChevronsRight aria-hidden="true" /> : <IconChevronsLeft aria-hidden="true" />}
            </button>
          </div>
        </aside>
        <button
          type="button"
          className="sh-scrim"
          aria-label={t("nav:closeMenu")}
          tabIndex={-1}
          onClick={() => setDrawerAt(null)}
        />

        <div className="sh-main">
          <LeagueBarSlot.Provider value={leagueBar}>
            <main>
              <Outlet />
            </main>
          </LeagueBarSlot.Provider>
          <SiteFooter />
        </div>
      </div>
    </div>
  );
}

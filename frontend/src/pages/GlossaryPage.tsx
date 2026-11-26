import { Fragment, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { PageHero } from "../components/PageHero";
import { FilterBar, ListRow } from "../components/s4f/Filters";
import { fold, stripTags, textParts } from "../lib/glossaryText";
import { ROUTES } from "../lib/routes";
import "../styles/s4f-glosario.css";

/** Secciones del glosario, en orden. `key` es su bloque en glossary.json
 * (glossary:<key>.<termino>.term/.def), `id` el ancla (#basico,
 * #alta-probabilidad y #aciertos se enlazan desde otras páginas) y `page`, la
 * página donde se ve, con su nombre en el menú. */
const SECTIONS = [
  { key: "basics", id: "basico", terms: ["frequency", "modelProbability"] },
  {
    key: "markets",
    id: "mercados",
    page: { to: ROUTES.stats, label: "nav:percentages" },
    terms: ["oneXTwo", "btts", "overUnder", "asianHandicap", "halfTime", "cards", "bookingPoints"],
  },
  { key: "streaks", id: "rachas", page: { to: ROUTES.streaks, label: "nav:streaks" }, terms: ["streak", "rarity"] },
  { key: "odds", id: "cuotas", terms: ["implied", "fair"] },
  {
    key: "highProbability",
    id: "alta-probabilidad",
    page: { to: ROUTES.highProbability, label: "nav:highProbability" },
    terms: ["margin", "test"],
  },
  {
    key: "hitRate",
    id: "aciertos",
    page: { to: ROUTES.hitRate, label: "nav:hitRate" },
    terms: ["rate", "sample", "interval", "base", "edge", "side", "mae", "uncalibrated", "repeat", "ranking"],
  },
] as const;

const num = (i: number) => String(i + 1).padStart(2, "0");

/** Un texto del glosario con sus superíndices y, si se busca, lo que coincide marcado. */
function GlossaryText({ text, query }: { text: string; query: string }) {
  return (
    <>
      {textParts(text, query).map((p, i) => {
        const body = p.hit ? <mark className="gl-hit">{p.text}</mark> : p.text;
        return p.sup ? (
          <sup key={i} className="gl-sup">
            {body}
          </sup>
        ) : (
          <Fragment key={i}>{body}</Fragment>
        );
      })}
    </>
  );
}

/** Glosario (frontend/DESIGN.md §5): título; barra fina y fija con las
 * secciones numeradas y el buscador (sin mayúsculas ni tildes, con lo que
 * coincide marcado); cada sección con su número, cuántos términos tiene y un
 * enlace a su página; cada término a la izquierda y su definición a la derecha. */
export function GlossaryPage() {
  const { t } = useTranslation();
  const { hash } = useLocation();
  const [query, setQuery] = useState("");

  const sections = useMemo(() => {
    const q = fold(query.trim());
    return SECTIONS.map((s) => {
      const terms = s.terms
        .map((term) => ({ term, name: t(`glossary:${s.key}.${term}.term`), def: t(`glossary:${s.key}.${term}.def`) }))
        .filter((x) => !q || fold(`${x.name} ${stripTags(x.def)}`).includes(q));
      return { ...s, terms };
    }).filter((s) => s.terms.length > 0);
  }, [query, t]);
  const found = sections.reduce((n, s) => n + s.terms.length, 0);

  // Desde otra página (#aciertos), directo a esa sección.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <>
      <PageHero title={t("nav:glossary")} />

      {/* Barra común: el índice de las secciones y, a la derecha, el buscador. */}
      <FilterBar>
        {sections.length > 0 && (
          <nav className="gl-sn" aria-label={t("glossary:page.sections")}>
            {sections.map((s, i) => (
              <a key={s.id} href={`#${s.id}`}>
                <i>{num(i)}</i>
                {t(`glossary:page.toc.${s.key}`)}
              </a>
            ))}
          </nav>
        )}
        <label className="gl-q">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            aria-label={t("glossary:page.search")}
            placeholder={t("glossary:page.searchPlaceholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button type="button" className="gl-x" onClick={() => setQuery("")} aria-label={t("glossary:page.clear")}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          )}
        </label>
      </FilterBar>
      {query.trim() && found > 0 && <ListRow>{t("glossary:page.results", { count: found, query: query.trim() })}</ListRow>}

      {sections.map((s, i) => (
        <section key={s.id} id={s.id} className="gl-sec">
          <div className="gl-sh">
            <i>{num(i)}</i>
            <h2 className="cond">{t(`glossary:${s.key}.title`)}</h2>
            <span>
              <span>{t("glossary:page.count", { count: s.terms.length })}</span>
              {"page" in s && <Link to={s.page.to}>{t("glossary:page.seeIn", { page: t(s.page.label) })}</Link>}
            </span>
          </div>
          <dl style={{ margin: 0 }}>
            {s.terms.map((x) => (
              <div key={x.term} className="gl-t">
                <dt>
                  <GlossaryText text={x.name} query={query} />
                </dt>
                <dd>
                  <GlossaryText text={x.def} query={query} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {sections.length === 0 && <p className="gl-none">{t("glossary:page.noResults", { query: query.trim() })}</p>}
    </>
  );
}

import { Trans, useTranslation } from "react-i18next";
import { AppMark } from "./AppMark";

/** Pie común: logo, aviso de que no son predicciones garantizadas y juego
 * responsable (frontend/DESIGN.md §4). Ya no hay portada a la que volver. */
export function SiteFooter() {
  const { t } = useTranslation();
  return (
    <footer className="s4f-foot">
      <div className="s4f-foot-in">
        <div className="s4f-foot-brand">
          <AppMark size={24} />
          <span className="cond">Stats4Football</span>
        </div>
        <div className="s4f-foot-text">
          <p>{t("legal:footer.disclaimer")}</p>
          <p>
            <Trans
              i18nKey="legal:footer.responsibleGambling"
              components={{ anchor: <a href="https://www.jugarbien.es" target="_blank" rel="noreferrer" /> }}
            />
          </p>
        </div>
      </div>
    </footer>
  );
}

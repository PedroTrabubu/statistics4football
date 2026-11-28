import { useTranslation } from "react-i18next";
import { LANGUAGES, currentLanguage, type Language } from "../i18n";
import { chooseLanguage } from "../i18n/language";
import { HeaderMenu } from "./HeaderMenu";
import { IconGlobe } from "./icons";

/** Cada idioma, con su nombre en ese idioma (no se traduce). */
const NAMES: Record<Language, string> = { es: "Español", en: "English", fr: "Français" };

/** Selector de idioma de la barra superior (ES / EN / FR): botón cuadrado con
 * globo y el código, que abre el menú de idiomas. Cambia el idioma sin
 * recargar y lo guarda en este navegador. `inline`: los tres a la vista, con
 * su nombre (en el menú del móvil y la tablet). */
export function LanguageSwitch({ inline = false }: { inline?: boolean }) {
  const { t } = useTranslation();
  const language = currentLanguage();

  if (inline) {
    return (
      <div className="sh-pref">
        <span className="sh-pref-l">{t("common:language.label")}</span>
        <div className="dseg" role="group" aria-label={t("common:language.menu")}>
          {LANGUAGES.map((value) => (
            <button
              key={value}
              type="button"
              lang={value}
              className={value === language ? "on" : undefined}
              aria-pressed={value === language}
              aria-label={NAMES[value]}
              onClick={() => void chooseLanguage(value)}
            >
              {value.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <HeaderMenu
      className="hm"
      options={LANGUAGES.map((value) => ({ value, label: NAMES[value], lang: value }))}
      value={language}
      onChange={(value) => void chooseLanguage(value)}
      buttonLabel={t("common:language.button", { language: NAMES[language] })}
      buttonContent={
        <>
          <IconGlobe width={16} height={16} strokeWidth={2} aria-hidden="true" />
          {language.toUpperCase()}
        </>
      }
      menuLabel={t("common:language.menu")}
    />
  );
}

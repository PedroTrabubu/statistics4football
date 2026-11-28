import { useTranslation } from "react-i18next";
import { type ThemePreference, useTheme } from "../lib/theme";
import { HeaderMenu } from "./HeaderMenu";
import { IconMonitor, IconMoon, IconSun } from "./icons";

const OPTIONS: { value: ThemePreference; Icon: typeof IconSun }[] = [
  { value: "system", Icon: IconMonitor },
  { value: "light", Icon: IconSun },
  { value: "dark", Icon: IconMoon },
];

/** Selector de tema de la barra superior: un botón con el icono de la opción
 * elegida que abre un menú (Sistema / Claro / Oscuro). `inline`: las tres a la
 * vista (en el menú del móvil y la tablet). */
export function ThemeSwitch({ inline = false }: { inline?: boolean }) {
  const { t } = useTranslation();
  const { preference, setPreference } = useTheme();
  const current = OPTIONS.find((option) => option.value === preference) ?? OPTIONS[0];
  const label = t("common:theme.button", { theme: t(`common:theme.option.${current.value}`) });

  if (inline) {
    return (
      <div className="sh-pref">
        <span className="sh-pref-l">{t("common:theme.label")}</span>
        <div className="dseg" role="group" aria-label={t("common:theme.menu")}>
          {OPTIONS.map(({ value, Icon }) => (
            <button
              key={value}
              type="button"
              className={value === current.value ? "on" : undefined}
              aria-pressed={value === current.value}
              onClick={() => setPreference(value)}
            >
              <Icon width={16} height={16} aria-hidden="true" />
              {t(`common:theme.option.${value}`)}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <HeaderMenu
      className="hm"
      options={OPTIONS.map(({ value, Icon }) => ({
        value,
        label: t(`common:theme.option.${value}`),
        icon: <Icon aria-hidden="true" />,
      }))}
      value={current.value}
      onChange={setPreference}
      buttonLabel={label}
      buttonContent={<current.Icon width={18} height={18} strokeWidth={2} aria-hidden="true" />}
      menuLabel={t("common:theme.menu")}
    />
  );
}

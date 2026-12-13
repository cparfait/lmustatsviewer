import { Contrast, Moon, MoonStar, Sun, SunDim, SunMedium } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { COLOR_SCHEMES, FAMILY_IDS, THEME_FAMILIES, familyOf, useTheme, type Theme, type ThemeFamily } from "@/stores/theme";

const labels = {
  light: "config.themeLight",
  dark: "config.themeDark",
  contrast: "config.themeContrast",
  "light-contrast": "config.themeLightContrast",
  graphite: "config.themeGraphite",
  ivory: "config.themeIvory",
  "lmu-dark": "config.themeLmuDark",
  "lmu-light": "config.themeLmuLight",
} as const;

const icons = {
  light: Sun,
  dark: Moon,
  contrast: Contrast,
  "light-contrast": SunMedium,
  graphite: MoonStar,
  ivory: SunDim,
  "lmu-dark": Moon,
  "lmu-light": Sun,
};

export function ThemeIcon({ theme, className }: { theme: Theme; className?: string }) {
  const Icon = icons[theme];
  return <Icon className={className} aria-hidden="true" />;
}

const familyLabels: Record<ThemeFamily, string> = {
  standard: "config.themeFamilyStandard",
  contrast: "config.themeFamilyContrast",
  soft: "config.themeFamilySoft",
  lmu: "config.themeFamilyLmu",
};

/**
 * Thème = une famille (liste) + clair ou sombre (deux boutons). La bascule de l'en-tête
 * change seulement clair ↔ sombre dans la famille choisie ici.
 */
export function ThemePicker({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const family = familyOf(theme);
  const scheme = COLOR_SCHEMES[theme];
  const options = FAMILY_IDS.map((value) => ({ value, label: t(familyLabels[value]) }));

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Select
        ariaLabel={t("config.theme")}
        value={family}
        options={options}
        onValueChange={(value) => {
          const f = FAMILY_IDS.find((id) => id === value);
          if (f) setTheme(THEME_FAMILIES[f][scheme]);
        }}
        className={cn("h-8 min-w-0 shrink-0 max-w-[75%] bg-muted/50 text-xs", className)}
      />
      <div role="group" aria-label={t("config.theme")} className="inline-flex shrink-0 overflow-hidden rounded-md border border-border text-xs">
        {(["light", "dark"] as const).map((m) => {
          const Icon = m === "light" ? Sun : Moon;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={scheme === m}
              onClick={() => setTheme(THEME_FAMILIES[family][m])}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 px-2.5 transition-colors",
                scheme === m ? "bg-primary text-primary-foreground" : "bg-muted/50 text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {t(m === "light" ? "config.themeLight" : "config.themeDark")}
            </button>
          );
        })}
      </div>
    </div>
  );
}

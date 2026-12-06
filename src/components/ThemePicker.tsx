import { Contrast, Moon, MoonStar, Sun, SunDim, SunMedium } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { THEMES, useTheme, type Theme } from "@/stores/theme";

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

export function ThemePicker() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();

  return (
    <div role="group" aria-label={t("config.theme")} className="flex flex-wrap gap-1">
      {THEMES.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={theme === option}
          onClick={() => setTheme(option)}
          className={cn(
            "flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            theme === option
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <ThemeIcon theme={option} className="h-3.5 w-3.5 shrink-0" />
          {t(labels[option])}
        </button>
      ))}
    </div>
  );
}

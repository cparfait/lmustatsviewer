import { Contrast, Moon, MoonStar, Sun, SunDim, SunMedium } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { COLOR_SCHEMES, THEMES, useTheme, type Theme } from "@/stores/theme";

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

export function ThemePicker({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const options = THEMES.map((value) => ({ value, label: t(labels[value]) }));
  const groups = [
    { label: t("config.themeLightGroup"), options: options.filter(({ value }) => COLOR_SCHEMES[value] === "light") },
    { label: t("config.themeDarkGroup"), options: options.filter(({ value }) => COLOR_SCHEMES[value] === "dark") },
  ];
  const findTheme = (value: string) => THEMES.find((option) => option === value);

  return (
    <Select
      ariaLabel={t("config.theme")}
      value={theme}
      options={groups}
      onValueChange={(value) => {
        const selected = findTheme(value);
        if (selected) setTheme(selected);
      }}
      decorate={(value) => {
        const option = findTheme(value);
        return option ? <ThemeIcon theme={option} className="size-3.5 shrink-0 text-muted-foreground" /> : null;
      }}
      className={cn("h-8 min-w-0 max-w-[75%] bg-muted/50 text-xs", className)}
    />
  );
}

import { useSyncExternalStore } from "react";
import { isTauri } from "@/lib/api";
import { regie } from "@/lib/regie";

const TRIAL_THEMES = ["light", "dark", "contrast", "light-contrast", "graphite", "ivory"] as const;
export const THEMES = [...TRIAL_THEMES, "lmu-dark", "lmu-light"] as const;
export type Theme = (typeof THEMES)[number];

export const COLOR_SCHEMES: Record<Theme, "light" | "dark"> = {
  light: "light",
  dark: "dark",
  contrast: "dark",
  "light-contrast": "light",
  graphite: "dark",
  ivory: "light",
  "lmu-dark": "dark",
  "lmu-light": "light",
};

// La clé existante conserve le choix des installations déjà configurées.
const STORAGE_KEY = "lmu-theme-v2";

function getInitialTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  const stored = localStorage.getItem(STORAGE_KEY);
  const savedTheme = THEMES.find((theme) => theme === stored);
  if (savedTheme) return savedTheme;
  // Nouvelle installation : Le Mans sombre par défaut (pilote design 2026-12-13).
  // Un joueur qui met à jour garde l'ancien défaut (Classique sombre) : son thème est
  // normalement déjà enregistré, et à défaut d'autres réglages de l'app trahissent
  // une installation existante.
  const existing = Object.keys(localStorage).some((k) => k.startsWith("lmu-") && k !== STORAGE_KEY);
  return existing ? "dark" : "lmu-dark";
}

/**
 * Familles de thèmes : chacune a une version claire et une version sombre. La bascule
 * de l'en-tête passe de l'une à l'autre sans changer de famille ; la famille se choisit
 * dans Configuration › Affichage.
 */
export const THEME_FAMILIES = {
  standard: { light: "light", dark: "dark" },
  contrast: { light: "light-contrast", dark: "contrast" },
  soft: { light: "ivory", dark: "graphite" },
  lmu: { light: "lmu-light", dark: "lmu-dark" },
} as const satisfies Record<string, Record<"light" | "dark", Theme>>;
export type ThemeFamily = keyof typeof THEME_FAMILIES;
export const FAMILY_IDS = Object.keys(THEME_FAMILIES) as ThemeFamily[];

export function familyOf(theme: Theme): ThemeFamily {
  return FAMILY_IDS.find((f) => THEME_FAMILIES[f].light === theme || THEME_FAMILIES[f].dark === theme) ?? "standard";
}

/** Même famille, schéma inverse (clair ↔ sombre). */
function nextThemeFor(theme: Theme): Theme {
  const fam = THEME_FAMILIES[familyOf(theme)];
  return COLOR_SCHEMES[theme] === "dark" ? fam.light : fam.dark;
}

// Un seul état pour toute la fenêtre (audit 5.9). Avant, chaque appelant gardait le
// sien : basculer le thème dans l'en-tête laissait la carte d'apparence des réglages
// sur l'ancienne valeur, et la bascule suivante repartait de cet état périmé.
let current: Theme = getInitialTheme();
let applied = false;
const listeners = new Set<() => void>();

function apply(theme: Theme) {
  applied = true;
  const root = document.documentElement;
  const colorScheme = COLOR_SCHEMES[theme];
  root.dataset.theme = theme;
  root.classList.toggle("dark", colorScheme === "dark");
  root.classList.toggle("theme-contrast", theme !== "light" && theme !== "dark");
  localStorage.setItem(STORAGE_KEY, theme);
  // La régie tablette suit le schéma clair ou sombre de l'app.
  if (isTauri()) void regie.setTheme(colorScheme).catch(() => {});
}

function setTheme(theme: Theme) {
  if (theme === current && applied) return;
  current = theme;
  apply(theme);
  listeners.forEach((l) => l());
}

function toggle() {
  setTheme(nextThemeFor(current));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Premier abonné de la fenêtre : le thème enregistré est posé sur la page.
  if (!applied) apply(current);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => current;

/** Thème actif, hors React (liens vers le site : `?theme=`). */
export const currentTheme = (): Theme => current;

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getSnapshot);
  return { theme, setTheme, toggle, nextTheme: nextThemeFor(theme), colorScheme: COLOR_SCHEMES[theme] };
}

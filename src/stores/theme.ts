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
  // Sombre par défaut (2026-11-23) : l'assistant et les premières fenêtres sont en sombre.
  return savedTheme ?? "dark";
}

function nextThemeFor(theme: Theme): Theme {
  if (theme === "lmu-dark") return "lmu-light";
  if (theme === "lmu-light") return "lmu-dark";
  return TRIAL_THEMES[(TRIAL_THEMES.indexOf(theme) + 1) % TRIAL_THEMES.length];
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

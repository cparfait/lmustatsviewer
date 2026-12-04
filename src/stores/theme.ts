import { useSyncExternalStore } from "react";
import { isTauri } from "@/lib/api";
import { regie } from "@/lib/regie";

type Theme = "dark" | "light";

// v2 : clé renommée → efface la valeur "dark" enregistrée par les versions précédentes.
// Les utilisateurs existants repartent du défaut "light" ; les préférences futures sont conservées.
const STORAGE_KEY = "lmu-theme-v2";

function getInitialTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  const stored = localStorage.getItem(STORAGE_KEY) as Theme | null;
  if (stored === "dark" || stored === "light") return stored;
  // Sombre par défaut (2026-11-23) : l'assistant et les premières fenêtres sont en sombre.
  return "dark";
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
  if (theme === "dark") root.classList.add("dark");
  else root.classList.remove("dark");
  localStorage.setItem(STORAGE_KEY, theme);
  // La régie tablette suit le thème de l'app.
  if (isTauri()) void regie.setTheme(theme).catch(() => {});
}

function setTheme(theme: Theme) {
  if (theme === current && applied) return;
  current = theme;
  apply(theme);
  listeners.forEach((l) => l());
}

function toggle() {
  setTheme(current === "dark" ? "light" : "dark");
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

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getSnapshot);
  return { theme, setTheme, toggle };
}

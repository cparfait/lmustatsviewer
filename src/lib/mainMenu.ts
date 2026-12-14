import {
  Activity,
  ChartColumn,
  History,
  Layers,
  Radio,
  Route,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  User,
} from "lucide-react";

/** Entrées du menu principal (ordre d'affichage), avec leur icône d'en-tête. */
export const MAIN_MENU = [
  { to: "/profile", key: "profile", icon: User },
  { to: "/", key: "records", end: true, icon: Trophy },
  { to: "/sessions", key: "sessions", icon: History },
  { to: "/classement", key: "community", icon: ChartColumn },
  { to: "/setups", key: "setups", icon: SlidersHorizontal },
  { to: "/overlays", key: "overlays", icon: Layers },
  { to: "/live", key: "live", icon: Radio },
  { to: "/telemetry", key: "telemetry", icon: Activity },
  { to: "/coach", key: "coach", icon: Sparkles },
  { to: "/strategy", key: "strategy", icon: Route },
  { to: "/config", key: "config", icon: Settings },
] as const;

export type MainMenuKey = (typeof MAIN_MENU)[number]["key"];

/**
 * Groupes de la barre du haut (pilote design 2026-12-13), séparés par un trait, dans
 * l'ordre du menu : mes données · préparer et rouler (setups, overlays, direct,
 * télémétrie) · analyse · réglages. Live après Overlays (demande de Cris, 2026-12-13).
 */
export const MENU_GROUP: Record<MainMenuKey, number> = {
  profile: 0,
  records: 0,
  sessions: 0,
  community: 0,
  setups: 1,
  overlays: 1,
  live: 1,
  telemetry: 1,
  coach: 2,
  strategy: 2,
  config: 3,
};

/** Entrées que l'utilisateur peut masquer dans Configuration. */
export const MENU_MODULE_KEYS = ["sessions", "setups", "live", "strategy", "overlays", "telemetry"] as const;
const toggleable = new Set<MainMenuKey>(MENU_MODULE_KEYS);

/** Entrées masquables dans l'ordre du menu (Config › Modules du menu), le Coach à sa place
 *  quand le coach IA est activé. */
export function menuModulesInOrder(coachEnabled: boolean): MainMenuKey[] {
  return MAIN_MENU.map((m) => m.key).filter((k) => toggleable.has(k) || (k === "coach" && coachEnabled));
}

/**
 * Onglets de la barre du haut : le Profil n'y est plus, il s'ouvre en cliquant sur le nom
 * du joueur (pilote design 2026-12-13). Alt+chiffre suit cette liste.
 */
export function headerMenu(modules: Record<string, boolean>, coachEnabled: boolean) {
  return visibleMainMenu(modules, coachEnabled).filter(({ key }) => key !== "profile");
}

export function visibleMainMenu(modules: Record<string, boolean>, coachEnabled: boolean) {
  return MAIN_MENU.filter(({ key }) =>
    key === "coach"
      ? coachEnabled && modules.coach !== false
      : !toggleable.has(key) || modules[key] !== false,
  );
}

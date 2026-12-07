export const MAIN_MENU = [
  { to: "/profile", key: "profile" },
  { to: "/", key: "records", end: true },
  { to: "/sessions", key: "sessions" },
  { to: "/classement", key: "community" },
  { to: "/setups", key: "setups" },
  { to: "/live", key: "live" },
  { to: "/overlays", key: "overlays" },
  { to: "/telemetry", key: "telemetry" },
  { to: "/coach", key: "coach" },
  { to: "/strategy", key: "strategy" },
  { to: "/config", key: "config" },
] as const;

export type MainMenuKey = (typeof MAIN_MENU)[number]["key"];

/** Entrées que l'utilisateur peut masquer dans Configuration. */
export const MENU_MODULE_KEYS = ["profile", "sessions", "setups", "live", "strategy", "overlays", "telemetry"] as const;
const toggleable = new Set<MainMenuKey>(MENU_MODULE_KEYS);

export function visibleMainMenu(modules: Record<string, boolean>, coachEnabled: boolean) {
  return MAIN_MENU.filter(({ key }) =>
    key === "coach" ? coachEnabled : !toggleable.has(key) || modules[key] !== false,
  );
}

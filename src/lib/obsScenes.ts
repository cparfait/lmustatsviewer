/**
 * Changement de scène OBS automatique (streamers) : commandes Tauri.
 * Connexion, machine d'état et mot de passe côté Rust
 * (`src-tauri/src/commands/obs_scenes.rs`) ; le mot de passe ne revient jamais
 * à l'interface (`hasPassword` seulement).
 */

import { invoke } from "@tauri-apps/api/core";

export const OBS_DEFAULT_PORT = 4455;

/** Moments de séance, dans l'ordre d'affichage. */
export const OBS_MOMENTS = ["menus", "garage", "track", "replay", "checkered", "pause"] as const;
export type ObsMoment = (typeof OBS_MOMENTS)[number];

export interface ObsConfig {
  enabled: boolean;
  port: number;
  /** Moment → nom de scène ; absent = ne rien faire. */
  scenes: Partial<Record<ObsMoment, string>>;
}

export interface ObsSettings extends ObsConfig {
  hasPassword: boolean;
}

export type ObsState =
  | "off"
  | "connecting"
  | "connected"
  | "not_found"
  | "auth_failed"
  | "password_missing"
  | "error";

export interface ObsStatus {
  state: ObsState;
  scenes: string[];
  currentScene: string | null;
  moment: ObsMoment | null;
  /** Le streamer a changé de scène lui-même : l'app attend le prochain moment. */
  manual: boolean;
}

export interface ObsImport {
  found: boolean;
  hasPassword: boolean;
  port: number | null;
}

export const obsScenes = {
  get: () => invoke<ObsSettings>("obs_get_settings"),
  /** `password` : `undefined` garde l'actuel, `""` l'efface. */
  save: (settings: ObsConfig, password?: string) =>
    invoke<ObsStatus>("obs_save_settings", { settings, password: password ?? null }),
  importPassword: () => invoke<ObsImport>("obs_import_password"),
  status: () => invoke<ObsStatus>("obs_status"),
};

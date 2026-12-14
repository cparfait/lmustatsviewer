/**
 * Changement de scène OBS automatique (streamers) : commandes Tauri.
 * Connexion, machine d'état et mot de passe côté Rust
 * (`src-tauri/src/commands/obs_scenes.rs`) ; le mot de passe ne revient jamais
 * à l'interface (`hasPassword` seulement).
 */

import { invoke } from "@tauri-apps/api/core";
import { OVERLAY_BY_ID, OVERLAY_PRESETS, PRESET_HEIGHTS, presetPositions, type OverlayId, type OverlayPresetId } from "@/lib/overlays";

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

// ── « Créer les scènes dans OBS » ───────────────────────────────────────────

/** Source d'une scène à créer (voir `ObsPlanItem` côté Rust). */
export interface ObsPlanItem {
  inputName: string;
  inputKind: string;
  settings: Record<string, unknown>;
  x?: number;
  y?: number;
}

export interface ObsPlanScene {
  moment: ObsMoment;
  name: string;
  items: ObsPlanItem[];
}

export interface ObsCreateReport {
  created: string[];
  existing: string[];
  error: string | null;
}

/** Fenêtre du jeu pour la capture d'OBS (`titre:classe:exe`, priorité 2 = même exécutable). */
export const LMU_GAME_WINDOW = "Le Mans Ultimate::Le Mans Ultimate.exe";

/** Overlays posés dans chaque scène (profils de la page Overlays). */
export const OBS_SCENE_OVERLAYS: Record<ObsMoment, { id: OverlayId; preset: OverlayPresetId }[]> = {
  menus: [],
  garage: [
    { id: "standings", preset: "stream" },
    { id: "weather", preset: "endurance" },
  ],
  track: OVERLAY_PRESETS.find((p) => p.id === "stream")!.ids.map((id) => ({ id, preset: "stream" as const })),
  replay: [],
  checkered: [{ id: "standings", preset: "stream" }],
  pause: [],
};

export interface ObsPlanInput {
  canvas: { w: number; h: number };
  /** Adresse du serveur de widgets, sans `/` final (`http://127.0.0.1:8791`). */
  widgetBase: string;
  sceneName: (m: ObsMoment) => string;
  overlayTitle: (id: OverlayId) => string;
  /** Texte en grand sur les scènes sans jeu (menus, pause). */
  bigText: (m: "menus" | "pause") => string;
}

/**
 * Plan des 6 scènes : capture du jeu partagée, overlays de l'app en sources
 * navigateur (une par overlay, partagée entre scènes et placée selon le profil),
 * fond et grand titre pour les menus et la pause.
 */
export function buildObsPlan(p: ObsPlanInput): ObsPlanScene[] {
  const { w, h } = p.canvas;
  const game: ObsPlanItem = {
    inputName: "LMU · Capture du jeu",
    inputKind: "game_capture",
    settings: { capture_mode: "window", window: LMU_GAME_WINDOW, priority: 2 },
  };
  const background: ObsPlanItem = {
    inputName: "LMU · Fond",
    inputKind: "color_source_v3",
    // ABGR : bleu nuit opaque.
    settings: { color: 0xff1a0f0a, width: w, height: h },
  };
  const title = (m: "menus" | "pause"): ObsPlanItem => ({
    inputName: `LMU · Titre ${m}`,
    inputKind: "text_gdiplus_v3",
    settings: { text: p.bigText(m), font: { face: "Arial", size: Math.round(h / 8), style: "Bold" } },
    x: Math.round(w * 0.08),
    y: Math.round(h * 0.42),
  });
  const overlay = (id: OverlayId, preset: OverlayPresetId): ObsPlanItem => {
    const pos = presetPositions(preset, w, h)[id] ?? { x: 24, y: 24 };
    return {
      inputName: `LMU · ${p.overlayTitle(id)}`,
      inputKind: "browser_source",
      settings: {
        url: `${p.widgetBase}/?w=${id}`,
        width: OVERLAY_BY_ID[id].width,
        height: (PRESET_HEIGHTS[id] ?? 200) + 40,
      },
      x: pos.x,
      y: pos.y,
    };
  };
  return OBS_MOMENTS.map((m) => {
    const base = m === "menus" || m === "pause" ? [background, title(m)] : [game];
    return { moment: m, name: p.sceneName(m), items: [...base, ...OBS_SCENE_OVERLAYS[m].map((o) => overlay(o.id, o.preset))] };
  });
}

export const obsSceneSetup = {
  canvasSize: () => invoke<[number, number]>("obs_canvas_size"),
  create: (plan: ObsPlanScene[]) => invoke<ObsCreateReport>("obs_create_scenes", { plan }),
};

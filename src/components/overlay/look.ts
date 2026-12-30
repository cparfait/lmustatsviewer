/**
 * Apparence des overlays (page Overlays › Config), commune à tous les widgets.
 *
 * Un seul style (D-130) : panneau sombre et neutre, sans cadre coloré ; la couleur est
 * réservée à l'information (classe, gomme, énergie, écart). Chiffres de chasse fixe dans
 * une police de Windows. Restent au choix : la hauteur des lignes de classement et les
 * animations de record. Ce que chaque widget affiche se règle widget par widget
 * (`elements` dans `lib/overlays.ts`).
 *
 * Les widgets lisent l'apparence par `useOverlayLook()` (contexte fourni par la
 * fenêtre overlay et par la page de widget servie).
 */
import { createContext, useContext, type ComponentType } from "react";
import "./look.css";

export type OverlayDensity = "compact" | "normal" | "cosy";

export interface OverlayLook {
  /** Hauteur des lignes du classement et du relatif. */
  density: OverlayDensity;
  /** Animation quand un record perso / de séance tombe. */
  recordFx: boolean;
}

export const DEFAULT_LOOK: OverlayLook = { density: "normal", recordFx: false };

/** Fusionne une apparence stockée (partielle, ancienne) avec les défauts. */
export function mergeLook(stored: Partial<OverlayLook> | undefined | null): OverlayLook {
  const s = stored ?? {};
  return {
    density: s.density === "compact" || s.density === "cosy" ? s.density : "normal",
    recordFx: !!s.recordFx,
  };
}

/** Classes CSS à poser sur la racine des overlays (voir `look.css`). */
export function lookClasses(look: OverlayLook): string {
  return `ov-root ov-density-${look.density}`;
}

/** Fond du panneau (`.ov-panel`), pour le texte « découpé » dans une bande de couleur. */
export const PANEL_BG = "rgb(13, 16, 21)";

/** Une couleur = une information, la même dans tous les widgets. */
export const SEMANTIC = {
  /** Record perso battu / temps gagné. */
  gain: "#3ee07a",
  /** Meilleur de la séance (classe). */
  sessionBest: "#cf9bff",
  /** Temps perdu / danger. */
  loss: "#ff5a5a",
  /** Voiture ou tour de référence, réserve à surveiller. */
  reference: "#ffc53d",
  /** Accélérateur / frein (graphes). */
  throttle: "#3ee07a",
  brake: "#ff5a5a",
} as const;

export const OverlayLookContext = createContext<OverlayLook>(DEFAULT_LOOK);

export function useOverlayLook(): OverlayLook {
  return useContext(OverlayLookContext);
}

/** Titre du widget en cours, fourni par `WIDGETS` quand la case « Titre » est cochée. */
export interface PanelTitle {
  accent: string;
  icon: ComponentType<{ className?: string }>;
  title: string;
}
export const PanelTitleContext = createContext<PanelTitle | null>(null);

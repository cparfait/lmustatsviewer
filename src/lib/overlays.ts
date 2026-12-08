/**
 * Registre central des overlays in-game.
 *
 * Source de vérité unique partagée par la page de gestion (`routes/Overlays.tsx`)
 * et le moteur de rendu (`components/overlay/OverlayRoot.tsx`). Chaque overlay
 * déclare son icône, sa couleur d'accent, ses clés i18n, sa position par défaut
 * et la liste des éléments de contenu activables (onglet « Content »).
 *
 * Ordre = par **fonction** (l'ordre d'affichage dans la grille de gestion en
 * découle) : ① Chrono & performance, ② Course & positions, ③ Voiture & pilotage,
 * ④ Stratégie & session.
 */

import {
  Zap,
  List,
  ArrowUpDown,
  CircleDot,
  Triangle,
  Cloud,
  Fuel,
  Flag,
  Map as MapIcon,
  LayoutGrid,
  Swords,
  MessageSquare,
  Timer,
  AlertTriangle,
  TrendingUp,
  Activity,
  Crosshair,
  Radar,
  SlidersHorizontal,
  Orbit,
  Split,
  Waypoints,
  Radio,
  ListOrdered,
  MessagesSquare,
  type LucideIcon,
} from "lucide-react";

export type OverlayId =
  | "telemetry"
  | "standings"
  | "relative"
  | "fuel"
  | "tyres"
  | "delta"
  | "weather"
  | "flags"
  | "trackmap"
  | "dashboard"
  | "rival"
  | "tracklimits"
  | "coach"
  | "cornercoach"
  | "endurance"
  | "damage"
  | "speed"
  | "liftcoast"
  | "cornerdelta"
  | "radar"
  | "aids"
  | "gforce"
  | "sectors"
  | "radio"
  | "stintlaps"
  | "chat";

/** Un élément de contenu activable d'un overlay (onglet « Content »). */
export interface OverlayElement {
  key: string;
  /** Activé par défaut (true si absent). */
  default?: boolean;
}

export interface OverlayDef {
  id: OverlayId;
  icon: LucideIcon;
  /** Couleur d'accent (hex) — liseré, glow, titres. */
  accent: string;
  /** Position par défaut (px, coin haut-gauche dans la fenêtre overlay). */
  defaultX: number;
  defaultY: number;
  /** Largeur de référence (px) — sert au placement par défaut en grille. */
  width: number;
  /** Éléments de contenu activables. */
  elements: OverlayElement[];
  /** Nombre de lignes réglable (classement, relatif) : défaut et bornes. */
  rows?: { default: number; min: number; max: number; step: number };
}

/**
 * Définitions. Les libellés (titre/description/éléments) viennent de l'i18n :
 *   overlays.items.<id>.title / .desc / .tip
 *   overlays.elements.<key>
 */
export const OVERLAY_DEFS: OverlayDef[] = [
  // ── ① Chrono & performance ────────────────────────────────────────────────
  {
    id: "delta",
    icon: Triangle,
    accent: "#22d3ee",
    defaultX: 700,
    defaultY: 40,
    width: 360,
    elements: [{ key: "bar" }, { key: "trace" }],
  },
  {
    id: "cornerdelta",
    icon: Crosshair,
    accent: "#fbbf24",
    defaultX: 700,
    defaultY: 320,
    width: 360,
    elements: [{ key: "bar" }, { key: "corners" }, { key: "target" }],
  },
  {
    id: "cornercoach",
    icon: Waypoints,
    accent: "#a855f7",
    defaultX: 520,
    defaultY: 480,
    width: 340,
    elements: [],
  },
  {
    id: "sectors",
    icon: Split,
    accent: "#a3e635",
    defaultX: 1120,
    defaultY: 220,
    width: 320,
    elements: [{ key: "delta" }, { key: "optimal" }, { key: "lap" }],
  },
  {
    id: "speed",
    icon: TrendingUp,
    accent: "#22c55e",
    defaultX: 520,
    defaultY: 840,
    width: 320,
    elements: [{ key: "topSpeed" }, { key: "minSpeed" }, { key: "current" }],
  },

  // ── ② Course & positions ──────────────────────────────────────────────────
  {
    id: "standings",
    icon: List,
    accent: "#38bdf8",
    defaultX: 40,
    defaultY: 120,
    width: 460,
    elements: [
      { key: "classColors" },
      { key: "classPosition" },
      { key: "gaps" },
      { key: "sectors" },
      { key: "bestLap" },
    ],
    rows: { default: 12, min: 6, max: 40, step: 1 },
  },
  {
    id: "relative",
    icon: ArrowUpDown,
    accent: "#a78bfa",
    defaultX: 40,
    defaultY: 360,
    width: 440,
    elements: [{ key: "classColors" }, { key: "classPosition" }, { key: "gaps" }, { key: "pitFlag" }],
    // Nombre de voitures de chaque côté du joueur (3 → 7 lignes).
    rows: { default: 3, min: 1, max: 10, step: 1 },
  },
  {
    id: "rival",
    icon: Swords,
    accent: "#ef4444",
    defaultX: 700,
    defaultY: 260,
    width: 380,
    elements: [{ key: "ahead" }, { key: "behind" }, { key: "lastLap" }],
  },
  {
    id: "radar",
    icon: Radar,
    accent: "#f472b6",
    defaultX: 1540,
    defaultY: 420,
    width: 220,
    elements: [{ key: "classColors" }, { key: "warning" }],
  },
  {
    id: "trackmap",
    icon: MapIcon,
    accent: "#2dd4bf",
    defaultX: 1420,
    defaultY: 760,
    width: 360,
    elements: [{ key: "classColors" }, { key: "playerHighlight" }],
  },
  {
    id: "flags",
    icon: Flag,
    accent: "#84cc16",
    defaultX: 760,
    defaultY: 160,
    width: 280,
    elements: [{ key: "sectors" }],
  },

  // ── ③ Voiture & pilotage ──────────────────────────────────────────────────
  {
    id: "telemetry",
    icon: Zap,
    accent: "#10b981",
    defaultX: 40,
    defaultY: 600,
    width: 420,
    elements: [
      { key: "speed" },
      { key: "gear" },
      { key: "rpm" },
      { key: "pedals" },
      { key: "trace" },
      { key: "shiftAnim" },
      { key: "lockup" },
    ],
  },
  {
    id: "gforce",
    icon: Orbit,
    accent: "#fb923c",
    defaultX: 1200,
    defaultY: 760,
    width: 220,
    elements: [
      { key: "circle" },
      { key: "peak" },
      { key: "inputs" },
      { key: "values" },
    ],
  },
  {
    id: "aids",
    icon: SlidersHorizontal,
    accent: "#818cf8",
    defaultX: 680,
    defaultY: 720,
    width: 360,
    elements: [
      { key: "bias" },
      { key: "tc" },
      { key: "abs" },
      { key: "limiter" },
      { key: "migration" },
      { key: "regen" },
    ],
  },
  {
    id: "liftcoast",
    icon: Activity,
    accent: "#eab308",
    defaultX: 860,
    defaultY: 840,
    width: 340,
    elements: [{ key: "ledBar" }, { key: "tc" }, { key: "abs" }],
  },
  {
    id: "tyres",
    icon: CircleDot,
    accent: "#ec4899",
    defaultX: 1480,
    defaultY: 360,
    width: 320,
    elements: [
      { key: "temps" },
      { key: "wear" },
      { key: "pressure" },
      { key: "brakes" },
    ],
  },
  {
    id: "damage",
    icon: AlertTriangle,
    accent: "#dc2626",
    defaultX: 1120,
    defaultY: 600,
    width: 320,
    elements: [
      { key: "bodywork" },
      { key: "impact" },
      { key: "tyreWear" },
      { key: "punctures" },
      { key: "engine" },
    ],
  },

  // ── ④ Stratégie & session ─────────────────────────────────────────────────
  {
    id: "fuel",
    icon: Fuel,
    accent: "#f59e0b",
    defaultX: 1480,
    defaultY: 120,
    width: 320,
    elements: [{ key: "toAdd" }, { key: "lapsLeft" }, { key: "consumption" }],
  },
  {
    id: "tracklimits",
    icon: AlertTriangle,
    accent: "#ef4444",
    defaultX: 1120,
    defaultY: 40,
    width: 300,
    elements: [],
  },
  {
    id: "coach",
    icon: MessageSquare,
    accent: "#8b5cf6",
    defaultX: 40,
    defaultY: 880,
    width: 380,
    // « Masquer hors demande » : n'apparaît qu'avec une demande à l'ingénieur.
    elements: [{ key: "coachHideIdle" }],
  },
  {
    // Sous-titres des annonces radio (ingénieur + spotter).
    id: "radio",
    icon: Radio,
    accent: "#f59e0b",
    defaultX: 40,
    defaultY: 760,
    width: 420,
    elements: [],
  },
  {
    id: "endurance",
    icon: Timer,
    accent: "#14b8a6",
    defaultX: 1480,
    defaultY: 840,
    width: 320,
    elements: [{ key: "stint" }, { key: "lapTimes" }, { key: "position" }],
  },
  {
    // Liste des chronos du relais en cours (rythme), moyenne, relais précédents.
    id: "stintlaps",
    icon: ListOrdered,
    accent: "#2dd4bf",
    defaultX: 1200,
    defaultY: 620,
    width: 260,
    elements: [{ key: "delta" }, { key: "stintAvg" }, { key: "prevStints" }],
    // Nombre de tours affichés (les plus récents).
    rows: { default: 8, min: 3, max: 30, step: 1 },
  },
  {
    // Chat texte du jeu (pont REST, lecture seule), à placer où l'on veut.
    id: "chat",
    icon: MessagesSquare,
    accent: "#38bdf8",
    defaultX: 40,
    defaultY: 560,
    width: 360,
    elements: [{ key: "chatHeader" }, { key: "chatFade" }],
    // Nombre de messages affichés (les plus récents).
    rows: { default: 5, min: 2, max: 12, step: 1 },
  },
  {
    id: "weather",
    icon: Cloud,
    accent: "#60a5fa",
    defaultX: 1480,
    defaultY: 620,
    width: 320,
    elements: [{ key: "temps" }, { key: "wind" }, { key: "rain" }, { key: "forecast", default: false }],
  },
  {
    id: "dashboard",
    icon: LayoutGrid,
    accent: "#f97316",
    defaultX: 520,
    defaultY: 600,
    width: 340,
    elements: [
      { key: "position" },
      { key: "laps" },
      { key: "lastLap" },
      { key: "bestLap" },
      { key: "fuel" },
    ],
  },
];

export const OVERLAY_BY_ID: Record<OverlayId, OverlayDef> = Object.fromEntries(
  OVERLAY_DEFS.map((d) => [d.id, d]),
) as Record<OverlayId, OverlayDef>;

// ── Visibilité selon la situation (stand, type de séance) ───────────────────

/** Type de séance pour le filtre d'affichage des overlays. */
export type OverlaySessionKind = "practice" | "qualify" | "race";

export const OVERLAY_SESSION_KINDS: OverlaySessionKind[] = ["practice", "qualify", "race"];

/** Type de séance rF2 (`mSession`) : 0-4 essais, 5-8 qualif, 9 warm-up (essais), ≥ 10 course. */
export function overlaySessionKind(session: number): OverlaySessionKind {
  if (session >= 10) return "race";
  if (session >= 5 && session <= 8) return "qualify";
  return "practice";
}

/** Réglages d'un overlay utiles au filtre (sous-ensemble de `OverlaySettings`). */
export interface OverlayVisibility {
  hideInPits?: boolean;
  sessions?: Partial<Record<OverlaySessionKind, boolean>>;
}

/** Situation du joueur lue dans les données live. */
export interface OverlaySituation {
  /** Voiture du joueur dans la voie des stands ou au garage. */
  inPits: boolean;
  /** Type de séance ; null hors session (rien n'est filtré). */
  session: OverlaySessionKind | null;
  /** Hors jeu : jeu fermé, menus (séance quittée), jeu en pause, aucune voiture joueur. */
  offTrack: boolean;
  /** Voiture du joueur dans son box de garage (`mInGarageStall`). */
  inGarage: boolean;
}

/** Réglages globaux du masquage automatique (« Masquer hors piste »). */
export interface OverlayAutoHide {
  /** Masque tout hors jeu (jeu fermé, pause, menus). */
  enabled: boolean;
  /** Masque aussi quand la voiture est dans son box au garage. */
  garage: boolean;
  /** Masque aussi dans la voie des stands (entrée, arrêt, sortie). */
  pitLane: boolean;
}

/**
 * Situation du joueur : `in_pits` du classement (voie des stands et garage) ou
 * `pit_state` ≥ 2 (entrée, arrêt, sortie des stands ; 1 = simple demande en piste).
 */
export function overlaySituation(data: {
  connected?: boolean;
  paused?: boolean;
  player_in_garage_stall?: boolean;
  session: { session: number } | null;
  player: { pit_state: number } | null;
  standings: Array<{ is_player: boolean; in_pits: boolean }>;
}): OverlaySituation {
  const me = data.standings.find((s) => s.is_player);
  const inPits = (me?.in_pits ?? false) || (data.player?.pit_state ?? 0) >= 2;
  const offTrack = data.connected === false || !!data.paused || !data.session || !me;
  return {
    inPits,
    session: data.session ? overlaySessionKind(data.session.session) : null,
    offTrack,
    inGarage: !!data.player_in_garage_stall,
  };
}

/**
 * L'overlay doit-il être masqué dans cette situation ? (réglages absents = toujours affiché)
 * `auto` (réglage global « Masquer hors piste ») masque tout hors jeu (jeu fermé,
 * menus, pause) — y compris par-dessus les pages de l'app — et, au choix, au box
 * du garage et dans la voie des stands.
 */
export function overlayHidden(
  v: OverlayVisibility | undefined,
  sit: OverlaySituation,
  auto?: OverlayAutoHide,
): boolean {
  if (auto?.enabled) {
    if (sit.offTrack) return true;
    if (auto.garage && sit.inGarage) return true;
    if (auto.pitLane && sit.inPits) return true;
  }
  if (!v) return false;
  if (v.hideInPits && sit.inPits) return true;
  if (sit.session && v.sessions?.[sit.session] === false) return true;
  return false;
}

// ── Aperçu : page Overlays de l'app ouverte ──────────────────────────────────

/** Message « page Overlays ouverte/fermée » envoyé à la fenêtre overlay. */
export interface OverlayPreviewMsg {
  open: boolean;
  /** Numéro d'ordre croissant : les envois Tauri peuvent arriver dans le désordre
   *  (montage/démontage/montage coup sur coup) ; seul le plus récent compte. */
  seq: number;
}

let previewCounter = 0;

/** Construit un message d'aperçu (horodatage + compteur : croissant même après rechargement). */
export function overlayPreviewMsg(open: boolean): OverlayPreviewMsg {
  previewCounter = (previewCounter + 1) % 1000;
  return { open, seq: Date.now() * 1000 + previewCounter };
}

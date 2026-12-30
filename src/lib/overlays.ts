/**
 * Registre central des overlays in-game.
 *
 * Source de vérité unique partagée par la page de gestion (`routes/Overlays.tsx`)
 * et le moteur de rendu (`components/overlay/OverlayRoot.tsx`). Chaque overlay
 * déclare son icône, sa couleur d'accent, ses clés i18n, sa position par défaut
 * et la liste des éléments de contenu activables (onglet « Content »).
 *
 * Ordre = par **famille** (`family`, regroupement de la page de gestion et du menu
 * « Ajouter » du mode Édition) : ① Chrono & performance, ② Course & positions,
 * ③ Voiture & pilotage, ④ Stratégie & séance.
 *
 * Fusions du 2026-12-09 (D-46) : « Tableau de bord » + « Endurance » → « Séance »
 * (`dashboard`), « Limites de piste » → « Drapeaux » (`flags`), « Coach IA » →
 * « Radio » (`radio`), « Vitesse » → « Télémétrie » (`telemetry`). Les anciennes
 * configurations sont converties par `migrateLegacyOverlays`.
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
  AlertTriangle,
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
  Timer,
  ArrowLeftRight,
  StickyNote,
  Octagon,
  Rows3,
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
  | "cornercoach"
  | "damage"
  | "liftcoast"
  | "cornerdelta"
  | "radar"
  | "aids"
  | "gforce"
  | "sectors"
  | "radio"
  | "stintlaps"
  | "chat"
  | "pitstop"
  | "traffic"
  | "tracknotes"
  | "brakemarker"
  | "classlanes";

/** Un élément de contenu activable d'un overlay (onglet « Content »). */
export interface OverlayElement {
  key: string;
  /** Activé par défaut (true si absent). */
  default?: boolean;
}

/** Case « Titre » (icône et nom du widget), commune à tous les widgets, décochée par défaut. */
export const TITLE_KEY = "title";

/** Famille d'un overlay (regroupement de la page Overlays et de « Ajouter »). */
export type OverlayFamily = "timing" | "race" | "car" | "strategy";

export const OVERLAY_FAMILIES: OverlayFamily[] = ["timing", "race", "car", "strategy"];

export interface OverlayDef {
  id: OverlayId;
  family: OverlayFamily;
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
  /** Affiché seulement au moment de s'arrêter (arrêt demandé, voie des stands,
   *  carburant ou énergie bas), sauf si l'élément `always` est coché. */
  pitOnly?: boolean;
}

/**
 * Définitions. Les libellés (titre/description/éléments) viennent de l'i18n :
 *   overlays.items.<id>.title / .desc / .tip
 *   overlays.elements.<key>
 */
const DEFS: OverlayDef[] = [
  // ── ① Chrono & performance ────────────────────────────────────────────────
  {
    id: "delta",
    family: "timing",
    icon: Triangle,
    accent: "#22d3ee",
    defaultX: 700,
    defaultY: 40,
    width: 360,
    elements: [
      { key: "bar" },
      { key: "trace" },
      // Deltas en plus, à la même distance : meilleur de la séance, du relais,
      // dernier tour, meilleur tour enregistré sur ce circuit avec cette catégorie.
      { key: "refSession", default: false },
      { key: "refStint", default: false },
      { key: "refLast", default: false },
      { key: "refAllTime", default: false },
      // La première référence cochée prend la grande barre ; le delta du jeu passe en ligne.
      { key: "refMain", default: false },
    ],
  },
  {
    id: "cornerdelta",
    family: "timing",
    icon: Crosshair,
    accent: "#fbbf24",
    defaultX: 700,
    defaultY: 320,
    width: 360,
    elements: [{ key: "bar" }, { key: "corners" }, { key: "target" }],
  },
  {
    id: "cornercoach",
    family: "timing",
    icon: Waypoints,
    accent: "#a855f7",
    defaultX: 520,
    defaultY: 480,
    width: 340,
    elements: [],
  },
  {
    id: "sectors",
    family: "timing",
    icon: Split,
    accent: "#a3e635",
    defaultX: 1120,
    defaultY: 220,
    width: 320,
    elements: [{ key: "liveDelta" }, { key: "delta" }, { key: "optimal" }, { key: "lap" }],
  },

  // ── ② Course & positions ──────────────────────────────────────────────────
  {
    id: "standings",
    family: "race",
    icon: List,
    accent: "#38bdf8",
    defaultX: 40,
    defaultY: 120,
    width: 481,
    elements: [
      { key: "timeHeader" },
      { key: "classBands" },
      { key: "classColors" },
      { key: "classPosition" },
      { key: "classOnly", default: false },
      { key: "carNumber" },
      { key: "logo" },
      { key: "compound" },
      { key: "energy" },
      { key: "gaps" },
      { key: "interval", default: false },
      { key: "bestLap" },
      { key: "lastLap", default: false },
      { key: "pits" },
      { key: "penalties" },
      { key: "pitExit", default: false },
      { key: "classCounts", default: false },
    ],
    rows: { default: 12, min: 6, max: 40, step: 1 },
  },
  {
    id: "relative",
    family: "race",
    icon: ArrowUpDown,
    accent: "#a78bfa",
    defaultX: 40,
    defaultY: 360,
    width: 418,
    elements: [
      { key: "classColors" },
      { key: "classPosition" },
      { key: "carNumber" },
      { key: "logo" },
      { key: "compound" },
      { key: "energy" },
      { key: "gaps" },
      { key: "lapColors" },
      { key: "lastLap", default: false },
      { key: "pitFlag" },
    ],
    // Nombre de voitures de chaque côté du joueur (3 → 7 lignes).
    rows: { default: 3, min: 1, max: 10, step: 1 },
  },
  {
    id: "rival",
    family: "race",
    icon: Swords,
    accent: "#ef4444",
    defaultX: 700,
    defaultY: 260,
    width: 380,
    elements: [{ key: "ahead" }, { key: "behind" }, { key: "lastLap" }, { key: "trend" }],
  },
  {
    id: "radar",
    family: "race",
    icon: Radar,
    accent: "#f472b6",
    defaultX: 1540,
    defaultY: 420,
    width: 220,
    elements: [{ key: "classColors" }, { key: "warning" }, { key: "closing", default: false }],
  },
  {
    // Trafic toutes classes : qui l'on va rattraper, qui va nous rattraper (en tours).
    id: "traffic",
    family: "race",
    icon: ArrowLeftRight,
    accent: "#fb923c",
    defaultX: 700,
    defaultY: 420,
    width: 340,
    elements: [{ key: "ahead" }, { key: "behind" }, { key: "classColors" }],
  },
  {
    id: "trackmap",
    family: "race",
    icon: MapIcon,
    accent: "#2dd4bf",
    defaultX: 1420,
    defaultY: 760,
    width: 360,
    elements: [
      { key: "classColors" },
      { key: "playerHighlight" },
      { key: "pitExit", default: false },
      // Carte « navigation » : zoomée et centrée sur la voiture.
      { key: "navZoom", default: false },
    ],
  },
  {
    // Direction de course : drapeaux + limites de piste (ex-widget « Limites de piste »).
    id: "flags",
    family: "race",
    icon: Flag,
    accent: "#84cc16",
    defaultX: 760,
    defaultY: 160,
    width: 280,
    // Feux de départ et limite de la voie des stands : visibles seulement au départ
    // et dans la voie ; distance jusqu'au stand, voitures lentes ou arrêtées devant et
    // retour en piste : seulement quand ça sert (mêmes seuils que l'ingénieur).
    elements: [
      { key: "banner" },
      // Aucune donnée fiable du jeu pour les jaunes par secteur (sectorFlags.ts).
      { key: "sectors", default: false },
      { key: "trackLimits" },
      { key: "startLights" },
      { key: "pitSpeed" },
      { key: "pitBox" },
      { key: "slowAhead" },
      { key: "rejoin" },
    ],
  },
  {
    // Notes de piste : texte écrit par le pilote, lié à une distance du tour,
    // affiché à l'approche (notes saisies dans les réglages du widget).
    id: "tracknotes",
    family: "race",
    icon: StickyNote,
    accent: "#facc15",
    defaultX: 760,
    defaultY: 100,
    width: 320,
    elements: [{ key: "distance" }],
  },
  {
    // Repère de freinage visuel : barre qui se remplit avant le point de freinage
    // de la référence du coach (repères envoyés par l'app à chaque tour).
    id: "brakemarker",
    family: "timing",
    icon: Octagon,
    accent: "#2dd4bf",
    defaultX: 810,
    defaultY: 160,
    width: 300,
    elements: [{ key: "gap" }],
  },
  {
    // Carte linéaire : le tour en ligne droite, une voie par classe.
    id: "classlanes",
    family: "race",
    icon: Rows3,
    accent: "#a78bfa",
    defaultX: 40,
    defaultY: 760,
    width: 460,
    elements: [{ key: "pitCars" }, { key: "positions", default: false }],
  },
  {
    // Chat texte du jeu (pont REST, lecture seule), à placer où l'on veut.
    id: "chat",
    family: "race",
    icon: MessagesSquare,
    accent: "#38bdf8",
    defaultX: 40,
    defaultY: 560,
    width: 360,
    elements: [{ key: "chatFade" }],
    // Nombre de messages affichés (les plus récents).
    rows: { default: 5, min: 2, max: 12, step: 1 },
  },

  // ── ③ Voiture & pilotage ──────────────────────────────────────────────────
  {
    // Télémétrie (+ Vmax / Vmin du tour, ex-widget « Vitesse »).
    id: "telemetry",
    family: "car",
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
      { key: "minMax", default: false },
    ],
  },
  {
    id: "gforce",
    family: "car",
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
      // Point du cercle dans le sens de la force ressentie (freinage en haut, virage à
      // gauche → à droite), comme un G-mètre de tableau de bord. Décoché : sens de
      // l'accélération de la voiture (diagramme G-G de télémétrie).
      { key: "feltForce", default: true },
    ],
  },
  {
    id: "aids",
    family: "car",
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
      { key: "motorMap" },
      { key: "arb" },
    ],
  },
  {
    id: "liftcoast",
    family: "car",
    icon: Activity,
    accent: "#eab308",
    defaultX: 860,
    defaultY: 840,
    width: 340,
    elements: [{ key: "ledBar" }, { key: "tc" }, { key: "abs" }],
  },
  {
    id: "tyres",
    family: "car",
    icon: CircleDot,
    accent: "#ec4899",
    defaultX: 1480,
    defaultY: 360,
    width: 320,
    elements: [
      { key: "compound" },
      { key: "temps" },
      { key: "temp3", default: false },
      { key: "optimalTemp" },
      { key: "wear" },
      { key: "wearRate" },
      { key: "pressure" },
      { key: "psi", default: false },
      { key: "brakes" },
    ],
  },
  {
    id: "damage",
    family: "car",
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

  // ── ④ Stratégie & séance ──────────────────────────────────────────────────
  {
    // Séance (ex-« Tableau de bord » + « Endurance ») : position, tours, temps
    // restant, chronos, relais, arrêts, carburant.
    id: "dashboard",
    family: "strategy",
    icon: LayoutGrid,
    accent: "#f97316",
    defaultX: 520,
    defaultY: 600,
    width: 340,
    elements: [
      { key: "position" },
      { key: "laps" },
      { key: "timeLeft" },
      { key: "lastLap" },
      { key: "bestLap" },
      { key: "stint" },
      { key: "pitstops" },
      { key: "fuel" },
      // Course au temps : tours restants estimés, « +1 tour probable ».
      { key: "finish", default: false },
    ],
  },
  {
    id: "fuel",
    family: "strategy",
    icon: Fuel,
    accent: "#f59e0b",
    defaultX: 1480,
    defaultY: 120,
    width: 320,
    elements: [
      { key: "toAdd" },
      { key: "lapsLeft" },
      { key: "consumption" },
      { key: "virtualEnergy" },
      { key: "fuelTarget" },
      { key: "pitWindow" },
      { key: "saver", default: false },
    ],
  },
  {
    // Arrêt au stand : durée prévue, traversée de la voie, perte, après le plein, sortie.
    id: "pitstop",
    family: "strategy",
    icon: Timer,
    accent: "#fbbf24",
    defaultX: 1480,
    defaultY: 380,
    width: 300,
    pitOnly: true,
    elements: [
      { key: "always", default: false },
      { key: "stop" },
      { key: "lane" },
      { key: "total" },
      { key: "exitPos" },
      { key: "afterFill" },
      { key: "occupancy" },
    ],
  },
  {
    // Liste des chronos du relais en cours (rythme), moyenne, relais précédents.
    id: "stintlaps",
    family: "strategy",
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
    // Radio : sous-titres de l'ingénieur et du spotter + échanges avec le Coach IA
    // (ex-widget « Coach IA »).
    id: "radio",
    family: "strategy",
    icon: Radio,
    accent: "#f59e0b",
    defaultX: 40,
    defaultY: 760,
    width: 420,
    elements: [{ key: "radioLines" }, { key: "coachAnswers" }, { key: "hideIdle", default: false }],
  },
  {
    id: "weather",
    family: "strategy",
    icon: Cloud,
    accent: "#60a5fa",
    defaultX: 1480,
    defaultY: 620,
    width: 320,
    elements: [{ key: "temps" }, { key: "wind" }, { key: "rain" }, { key: "forecast", default: false }],
  },
];

/** Tous les overlays, la case « Titre » en tête de leurs éléments. */
export const OVERLAY_DEFS: OverlayDef[] = DEFS.map((d) => ({
  ...d,
  elements: [{ key: TITLE_KEY, default: false }, ...d.elements],
}));

// ── Profils prêts à l'emploi ─────────────────────────────────────────────────

export type OverlayPresetId = "race" | "endurance" | "quali" | "stream";

/** Profils de départ (page Overlays) : une sélection de widgets par usage. */
export const OVERLAY_PRESETS: { id: OverlayPresetId; ids: OverlayId[] }[] = [
  { id: "race", ids: ["standings", "relative", "delta", "fuel", "flags", "radar", "dashboard"] },
  {
    id: "endurance",
    ids: ["relative", "standings", "fuel", "stintlaps", "tyres", "dashboard", "flags", "radio", "weather"],
  },
  { id: "quali", ids: ["delta", "cornerdelta", "sectors", "telemetry", "trackmap", "tyres"] },
  { id: "stream", ids: ["standings", "trackmap", "telemetry", "radio", "flags"] },
];

/**
 * Emplacement d'un widget dans un profil tout fait : bord d'accroche horizontal
 * (`l` gauche, `c` centre, `r` droite) et vertical (`t` haut, `b` bas), décalage en px
 * depuis ce bord. Accroché aux bords, le placement tient sur 1080p, 1440p ou ultra-large.
 */
interface PresetSlot {
  h: "l" | "c" | "r";
  v: "t" | "b";
  x: number;
  y: number;
}

/**
 * Hauteur prévue (px, échelle 1) des widgets des profils tout faits : mesurée sur les
 * données d'exemple, avec de la marge pour les widgets qui grandissent en course
 * (classement plus long, messages de la direction de course, radio).
 */
export const PRESET_HEIGHTS: Partial<Record<OverlayId, number>> = {
  standings: 450,
  relative: 220,
  delta: 150,
  cornerdelta: 230,
  sectors: 240,
  fuel: 218,
  flags: 220,
  radar: 210,
  dashboard: 228,
  stintlaps: 328,
  tyres: 280,
  radio: 160,
  weather: 160,
  telemetry: 150,
  trackmap: 335,
};

const M = 24; // marge au bord de l'écran
const slot = (h: PresetSlot["h"], v: PresetSlot["v"], y = M, x = M): PresetSlot => ({ h, v, x, y });

/**
 * Disposition des profils tout faits : colonnes à gauche et à droite, le haut et le bas
 * du centre pour le delta, la direction de course ou le tableau de bord ; le centre de
 * l'écran (la piste) reste libre. Aucun widget ne chevauche un autre (testé).
 */
const PRESET_LAYOUTS: Record<OverlayPresetId, Partial<Record<OverlayId, PresetSlot>>> = {
  race: {
    standings: slot("l", "t"),
    relative: slot("l", "t", 490),
    delta: slot("c", "t", M, 0),
    fuel: slot("r", "t"),
    flags: slot("r", "t", 250),
    dashboard: slot("r", "b"),
    radar: slot("c", "b", 40, 0),
  },
  endurance: {
    standings: slot("l", "t"),
    relative: slot("l", "t", 490),
    radio: slot("l", "b"),
    flags: slot("c", "t", M, 0),
    dashboard: slot("c", "b", M, 0),
    fuel: slot("r", "t"),
    stintlaps: slot("r", "t", 250),
    tyres: slot("r", "t", 586),
    weather: slot("r", "b"),
  },
  quali: {
    delta: slot("c", "t", M, 0),
    cornerdelta: slot("c", "t", 190, 0),
    sectors: slot("l", "t"),
    telemetry: slot("l", "b"),
    trackmap: slot("r", "t"),
    tyres: slot("r", "b"),
  },
  stream: {
    standings: slot("l", "t"),
    radio: slot("l", "b"),
    flags: slot("c", "t", M, 0),
    telemetry: slot("c", "b", M, 0),
    trackmap: slot("r", "t"),
  },
};

/** Profil tout fait dont la sélection est exactement `ids`, sinon `null`. */
export function presetOf(ids: OverlayId[]): OverlayPresetId | null {
  const want = new Set(ids);
  const p = OVERLAY_PRESETS.find((x) => x.ids.length === want.size && x.ids.every((id) => want.has(id)));
  return p?.id ?? null;
}

/**
 * Positions (px, coin haut-gauche de l'écran principal) des widgets d'un profil tout
 * fait pour un écran `w` × `h`, gardées dans l'écran.
 */
export function presetPositions(preset: OverlayPresetId, w: number, h: number): Partial<Record<OverlayId, { x: number; y: number }>> {
  const out: Partial<Record<OverlayId, { x: number; y: number }>> = {};
  for (const [id, s] of Object.entries(PRESET_LAYOUTS[preset]) as [OverlayId, PresetSlot][]) {
    const ww = OVERLAY_BY_ID[id].width;
    const hh = PRESET_HEIGHTS[id] ?? 200;
    const x = s.h === "l" ? s.x : s.h === "r" ? w - s.x - ww : Math.round(w / 2 + s.x - ww / 2);
    const y = s.v === "t" ? s.y : h - s.y - hh;
    out[id] = { x: Math.max(0, Math.min(x, w - ww)), y: Math.max(0, Math.min(y, h - hh)) };
  }
  return out;
}

// ── Anciens widgets fusionnés (2026-12-09, D-46) ────────────────────────────

/** Ancien identifiant → widget qui l'a absorbé (adresses VR / OBS comprises). */
export const LEGACY_OVERLAY_IDS: Record<string, OverlayId> = {
  endurance: "dashboard",
  tracklimits: "flags",
  coach: "radio",
  speed: "telemetry",
};

/** Réglages stockés d'un overlay, forme minimale utile à la migration. */
interface StoredOverlay {
  enabled?: boolean;
  x?: number;
  y?: number;
  scale?: number;
  opacity?: number;
  hideInPits?: boolean;
  sessions?: Partial<Record<OverlaySessionKind, boolean>>;
  content?: Record<string, boolean>;
}

/**
 * Convertit une configuration enregistrée avant les fusions : un ancien widget
 * activé active le widget qui l'absorbe, avec seulement la partie qui le remplace
 * (et sa place à l'écran si le widget d'accueil n'était pas déjà affiché). Un
 * widget d'accueil déjà affiché garde sa place et gagne la partie fusionnée. Les
 * anciennes clés sont retirées. Sans ancienne clé, renvoie l'objet tel quel.
 */
export function migrateLegacyOverlays<T extends StoredOverlay>(
  stored: Record<string, T> | undefined,
): Record<string, T> | undefined {
  if (!stored || !Object.keys(LEGACY_OVERLAY_IDS).some((k) => k in stored)) return stored;
  const out: Record<string, StoredOverlay> = { ...stored };
  const on = (o: StoredOverlay | undefined) => !!o?.enabled;
  const frame = (o: StoredOverlay): StoredOverlay => ({
    enabled: true,
    x: o.x,
    y: o.y,
    scale: o.scale,
    opacity: o.opacity,
    hideInPits: o.hideInPits,
    sessions: o.sessions,
  });
  /** Ancien seul → l'accueil prend sa place avec `alone` ; les deux → `both` ajouté. */
  const fold = (
    legacy: string,
    host: OverlayId,
    alone: (o: StoredOverlay) => Record<string, boolean>,
    both: (o: StoredOverlay) => Record<string, boolean>,
    hostOnly: Record<string, boolean>,
  ) => {
    const o = out[legacy];
    const h = out[host];
    delete out[legacy];
    if (on(o) && !on(h)) {
      out[host] = { ...h, ...frame(o!), content: { ...(h?.content ?? {}), ...alone(o!) } };
    } else if (on(o) && on(h)) {
      out[host] = { ...h, content: { ...(h!.content ?? {}), ...both(o!) } };
    } else if (on(h)) {
      out[host] = { ...h, content: { ...hostOnly, ...(h!.content ?? {}) } };
    }
  };
  const c = (o: StoredOverlay, k: string) => o.content?.[k] !== false;

  if ("endurance" in out)
    fold(
      "endurance",
      "dashboard",
      (o) => ({
        position: c(o, "position"),
        laps: false,
        timeLeft: false,
        lastLap: c(o, "lapTimes"),
        bestLap: c(o, "lapTimes"),
        stint: c(o, "stint"),
        pitstops: true,
        fuel: false,
      }),
      (o) => ({ stint: c(o, "stint"), pitstops: true }),
      { stint: false, pitstops: false, timeLeft: false },
    );
  if ("tracklimits" in out)
    fold(
      "tracklimits",
      "flags",
      () => ({ banner: false, sectors: false, trackLimits: true }),
      () => ({ trackLimits: true }),
      { trackLimits: false },
    );
  if ("coach" in out)
    fold(
      "coach",
      "radio",
      (o) => ({ radioLines: false, coachAnswers: true, hideIdle: c(o, "coachHideIdle") }),
      () => ({ radioLines: true, coachAnswers: true }),
      { coachAnswers: false },
    );
  if ("speed" in out)
    fold(
      "speed",
      "telemetry",
      (o) => ({
        speed: c(o, "current"),
        gear: false,
        rpm: false,
        pedals: false,
        trace: false,
        shiftAnim: false,
        lockup: false,
        minMax: true,
      }),
      () => ({ minMax: true }),
      { minMax: false },
    );
  return out as Record<string, T>;
}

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

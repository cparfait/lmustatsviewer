/**
 * Setups complets par profil (opt-in, Config › Atelier, et setup complet du Coach IA).
 *
 * Doctrine maison : un profil ne s'invente pas ex nihilo, il part d'un setup (le
 * préréglage neutre « LM » du jeu pour le Coach : déjà fait par le jeu pour CETTE
 * voiture sur CE circuit — rapports, aileron, braquage…) et déplace un ensemble
 * cohérent de réglages d'un nombre de crans borné, dans le sens qui donne le
 * comportement voulu :
 * - Débutant : la voiture la plus tolérante (arrière planté, aide maximale) ;
 * - Stable : un peu plus de sous-virage et d'aide ;
 * - Course : vive à l'entrée, stable à l'accélération, ménage les pneus ;
 * - Agressif : pointue à l'entrée, moins d'aide, sans toucher à l'aéro (rythme de course) ;
 * - Qualif : la plus pointue (rotation, moins de traînée, moins d'aide).
 * L'option Pluie s'ajoute à n'importe quel profil (appui, souplesse, hauteur,
 * aide, freinage vers l'avant). Puis la doctrine s'adapte :
 * - à la CATÉGORIE (en-tête `VehicleClassSetting` du fichier) : ABS seulement sur
 *   les voitures qui l'ont (GT3), migration de freinage et régénération seulement
 *   en Hypercar, Power cut retenu en Hypercar (guides : TC et Slip Angle hauts,
 *   Power cut bas) ;
 * - au TYPE DE CIRCUIT : rapide (pas plus d'un cran d'aileron ajouté : vitesse de
 *   pointe), urbain (un cran de TC de plus : motricité en sortie des virages lents),
 *   bosselé (ressorts assouplis d'un cran).
 * Un réglage n'est proposé que s'il apporte quelque chose au profil ; les plus
 * importants (électronique, freinage) d'abord. Chaque changement porte sa raison ;
 * aucun réglage n'est écrit au-delà des butées connues.
 *
 * Sens des index (convention du jeu, cf. `MOVES` de setupAudit) : TC à bord et TC
 * Power cut, plus haut = plus d'intervention ; TC Slip Angle, plus haut = plus de
 * glisse tolérée = MOINS d'aide (guides LMU : Patagonia Sim Racing, A. Hoekstra,
 * SimRacingCockpit) ; ABS, plus haut = carte vers « Understeer » (9 cartes : 1-3 Oversteer,
 * 4-6 Balanced, 7-9 Understeer, nommées ainsi par le jeu ; guide OverTake « LMGT3 ABS ») ; migration, plus haut = MOINS de migration vers
 * l'avant (0 = 2.5 % F, 1 = 2.0 % F) ; répartition, plus haut = vers l'arrière.
 */

import type { RestSettingBound, SvmFile } from "@/lib/api";
import { FIXED } from "@/lib/setupNotches";
import { applyChanges, leverState, type LeverId, type LeverValue, type SectionPatch } from "@/lib/setupAssistant";
import { paramId, valueSlope, type NotchTable } from "@/lib/setupNotches";
import type { DriverStyle } from "@/lib/driverStyle";

export type SetupProfile = "beginner" | "stable" | "race" | "aggressive" | "qualif";
export const PROFILES: SetupProfile[] = ["beginner", "stable", "race", "aggressive", "qualif"];

type Moves = Partial<Record<LeverId, number>>;

/**
 * Réglages dont la règle s'exprime en VALEUR, pas en index (+1 = la valeur affichée monte) :
 * le sens de leur index change d'une voiture à l'autre. Règles d'ingénierie du véhicule :
 * - pincement arrière vers l'ouverture… vers le pincement (toe-in) : arrière plus stable (Débutant, Stable) ;
 * - pincement avant vers l'ouverture (toe-out) : inscription plus vive (Agressif, Qualif) ;
 * - carrossage avant plus négatif : plus d'adhérence en appui sur un tour, usure sans importance (Qualif) ;
 * - pluie : carrossage moins négatif (charges latérales plus faibles, plus de gomme à plat pour freiner
 *   et accélérer), amortissement lent plus souple (plus d'adhérence mécanique) ;
 * - circuit bosselé : compression rapide plus souple (absorbe bosses et vibreurs).
 * Pressions : le préréglage du jeu part de la plus basse (adhérence maximale), rien à gagner.
 * Rapports, braquage, butées : propres au circuit, déjà réglés par le préréglage du jeu.
 */
const PHYSICAL = new Set<LeverId>(["frontCamber", "rearCamber", "frontToe", "rearToe", "slowBump", "slowRebound", "fastBump"]);

/** Crans par profil, toutes catégories (adaptés ensuite par `adapt`) ; en valeur pour `PHYSICAL`. */
export const DOCTRINE: Record<SetupProfile, Moves> = {
  beginner: { tc: 3, tcCut: 2, tcSlip: -1, abs: 2, rearBrake: -2, brakeMigration: -1, rearArb: -2, frontArb: 1, rearWing: 2, diffCoast: 2, diffPreload: 2, diffPower: -1, rearToe: 1 },
  stable: { tc: 1, tcCut: 1, abs: 1, rearBrake: -1, rearArb: -1, rearWing: 1, diffCoast: 1, diffPreload: 1, rearToe: 1 },
  race: { frontArb: -1, diffPreload: 1, tc: 1 },
  aggressive: { tc: -1, tcCut: -1, abs: -1, frontArb: -1, rearArb: 1, diffCoast: -1, frontToe: -1 },
  qualif: { tc: -1, tcCut: -1, tcSlip: 1, abs: -1, rearBrake: 1, frontArb: -1, rearArb: 1, diffCoast: -1, rearWing: -1, frontCamber: -1, frontToe: -1 },
};

export const WET: Moves = {
  tc: 3,
  tcCut: 2,
  tcSlip: -1,
  abs: 2,
  rearBrake: -2,
  brakeMigration: -1,
  rearWing: 3,
  frontWing: 2,
  frontArb: -2,
  rearArb: -2,
  frontSprings: -2,
  rearSprings: -2,
  frontRide: 2,
  rearRide: 2,
  frontCamber: 1,
  rearCamber: 1,
  slowBump: -1,
  slowRebound: -1,
};

/** Ordre d'affichage : les réglages qui comptent le plus d'abord. */
const PRIORITY: LeverId[] = [
  "tc", "tcCut", "tcSlip", "abs", "rearBrake", "brakeMigration", "regen",
  "diffPower", "diffCoast", "diffPreload", "frontArb", "rearArb", "frontWing", "rearWing",
  "frontSprings", "rearSprings", "frontRide", "rearRide",
  "frontCamber", "rearCamber", "frontToe", "rearToe", "slowBump", "slowRebound", "fastBump",
];

export type CarClass = "hypercar" | "lmp2" | "lmp3" | "gte" | "gt3";

/** Catégorie lue dans l'en-tête du fichier (« BMW_M_Hybrid Hypercar WEC2025 », « AMR_LMGT3 GT3 WEC2026 »). */
export function carClassOf(svm: SvmFile): CarClass | null {
  const c = (svm.header?.vehicle_class ?? "").toLowerCase();
  if (/hyper|lmh|lmdh/.test(c)) return "hypercar";
  if (c.includes("lmp2")) return "lmp2";
  if (c.includes("lmp3")) return "lmp3";
  if (c.includes("gte")) return "gte";
  if (c.includes("gt3")) return "gt3";
  return null;
}

export type TrackKind = "fast" | "street" | "bumpy";

/** Type de circuit d'après son dossier ou son nom (circuits « moyens » : rien de particulier). */
export function trackKindOf(circuit: string | null | undefined): TrackKind | null {
  const k = (circuit ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (!k) return null;
  if (k.includes("longbeach")) return "street";
  if (k.includes("sebring")) return "bumpy";
  if (/lemans|sarthe|monza|spa|qatar|lusail|paulricard|silverstone|fuji|daytona|roadatlanta/.test(k)) return "fast";
  return null;
}

/** Raison d'une adaptation à la voiture ou au circuit, affichée sous le changement. */
export type ProfileNote = "fastTrack" | "streetTrack" | "bumpyTrack" | "hypercarCut" | "regenMax";

export interface ProfileContext {
  /** Dossier (ou nom) du circuit visé. */
  circuit?: string | null;
}

/** Moves du profil adaptés à la catégorie et au circuit, avec la raison de chaque adaptation. */
function adapt(svm: SvmFile, profile: SetupProfile, wet: boolean, ctx?: ProfileContext) {
  const moves: Moves = { ...DOCTRINE[profile] };
  if (wet) for (const [k, v] of Object.entries(WET) as [LeverId, number][]) moves[k] = (moves[k] ?? 0) + v;
  const notes: Partial<Record<LeverId, ProfileNote>> = {};
  const cls = carClassOf(svm);
  const track = trackKindOf(ctx?.circuit);

  // Catégorie
  if (cls === "hypercar") {
    delete moves.abs; // pas d'ABS en Hypercar
    if ((moves.tcCut ?? 0) > 1) {
      moves.tcCut = 1;
      notes.tcCut = "hypercarCut";
    }
    notes.regen = "regenMax";
  } else {
    // Migration et régénération : propres aux Hypercars (moteur électrique au freinage).
    delete moves.brakeMigration;
    delete moves.regen;
  }
  // Slip Angle : un cran au plus, c'est le plus fin des trois.
  if (moves.tcSlip) moves.tcSlip = Math.sign(moves.tcSlip);

  // Circuit
  if (track === "fast" && !wet) {
    for (const w of ["frontWing", "rearWing"] as const) {
      if ((moves[w] ?? 0) > 1) {
        moves[w] = 1;
        notes[w] = "fastTrack";
      }
    }
  }
  if (track === "street" && profile !== "qualif") {
    moves.tc = (moves.tc ?? 0) + 1;
    notes.tc = "streetTrack";
  }
  if (track === "bumpy") {
    moves.fastBump = (moves.fastBump ?? 0) - 1;
    notes.fastBump = "bumpyTrack";
    for (const sp of ["frontSprings", "rearSprings"] as const) {
      if ((moves[sp] ?? 0) >= 0) {
        moves[sp] = -1;
        notes[sp] = "bumpyTrack";
      }
    }
  }
  return { moves, notes, cls };
}

export interface PlannedChange {
  lever: LeverId;
  /** Crans demandés par la doctrine (signés). */
  wanted: number;
  /** Crans réellement appliqués après les butées (signés, peut être 0). */
  applied: number;
  values: LeverValue[];
  top: number | null;
  inferred: boolean;
  /** Réglage piloté en valeur : la valeur affichée monte (true) ou descend (false). */
  physUp?: boolean;
  /** Adaptation à la voiture ou au circuit, s'il y en a une. */
  note?: ProfileNote;
}

const FROZEN = { test: (s: string) => FIXED.test(s) || /^linked$/i.test(s) };
/** Carte ABS nommée par le jeu : seul cas où son sens est sûr. */
const ABS_TOP = 9;
const ABS_NAMED = /\((understeer|balanced|oversteer)\)/i;

/**
 * Plan du profil sur ce fichier : les réglages absents ou figés sont écartés,
 * les crans bornés à 0 et à l'index le plus haut connu (sans borne haute
 * connue, une montée est gardée mais limitée à 2 crans, 1 pour l'ABS ; la
 * régénération n'est montée au maximum que si ce maximum est connu).
 */
export function planProfile(
  svm: SvmFile,
  profile: SetupProfile,
  wet: boolean,
  bounds?: RestSettingBound[] | null,
  table?: NotchTable,
  ctx?: ProfileContext,
): PlannedChange[] {
  const { moves, notes, cls } = adapt(svm, profile, wet, ctx);
  const out: PlannedChange[] = [];
  const levers = new Set<LeverId>([...(Object.keys(moves) as LeverId[]), ...(cls === "hypercar" ? (["regen"] as LeverId[]) : [])]);
  for (const lever of PRIORITY.filter((l) => levers.has(l))) {
    const st = leverState(svm, lever, bounds, table);
    const { values, inferred } = st;
    // Carte ABS : 9 crans au jeu (1-3 Oversteer, 4-6 Balanced, 7-9 Understeer, guide OverTake LMGT3).
    const top = st.top ?? (lever === "abs" ? ABS_TOP : null);
    if (!values.length || values.every((v) => FROZEN.test(v.display.trim()))) continue;
    // « Standard » au cran 0 sans cran supérieur connu : élément figé sur cette voiture
    // (aileron arrière de certaines Hypercars, aileron avant d'autres) — on n'y touche pas.
    if (!top && values.every((v) => v.index === 0 && /^standard$/i.test(v.display.trim()))) continue;
    if (lever === "abs" && !values.every((v) => ABS_NAMED.test(v.display))) continue;
    const cur = Math.min(...values.map((v) => v.index));
    const hi = Math.max(...values.map((v) => v.index));
    let wanted = moves[lever] ?? 0;
    let physUp: boolean | undefined;
    if (PHYSICAL.has(lever)) {
      // Sens de l'index lu dans la table de CETTE voiture ; sinon on ne propose rien.
      const slopes = new Set(values.map((v) => valueSlope(table?.[paramId(v.section, v.key)])));
      const slope = slopes.size === 1 ? [...slopes][0] : null;
      if (!slope || !wanted) continue;
      physUp = wanted > 0;
      wanted *= slope;
    }
    if (lever === "regen") {
      // Régénération au maximum (guides LMU) : seulement si le maximum est connu et pas atteint.
      if (top == null || hi >= top) continue;
      wanted = top - hi;
    }
    if (!wanted) continue;
    let applied = wanted;
    if (wanted < 0) applied = Math.max(wanted, -cur);
    else applied = top != null ? Math.min(wanted, Math.max(0, top - hi)) : Math.min(wanted, lever === "abs" ? 1 : 2);
    out.push({ lever, wanted, applied, values, top, inferred, ...(physUp != null ? { physUp } : {}), ...(notes[lever] ? { note: notes[lever] } : {}) });
  }
  return out;
}

/** Profil proposé par défaut selon le style déclaré. */
export function profileForStyle(s: DriverStyle): SetupProfile {
  if (s === "stable") return "stable";
  if (s === "aggressive") return "aggressive";
  return "race";
}

/** Sens de l'explication d'un changement : celui de la valeur pour les réglages pilotés en valeur, sinon celui de l'index. */
export function whyDir(c: Pick<PlannedChange, "physUp" | "wanted">): "up" | "down" {
  return (c.physUp ?? c.wanted > 0) ? "up" : "down";
}

/** Sections à écrire pour un plan (seulement les crans réellement appliqués). */
export function profilePatches(plan: PlannedChange[]): SectionPatch[] {
  return applyChanges(plan.filter((c) => c.applied !== 0).map((c) => ({ values: c.values, delta: c.applied, max: c.top })));
}

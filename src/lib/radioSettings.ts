/**
 * Réglages de la radio ajoutés avec la passe « annonces de course » (module pur) :
 * familles d'annonces activables une à une, boutons du volant par action,
 * préréglages de radio, fenêtres de pression. Types, valeurs par défaut et
 * lecture tolérante des valeurs stockées (JSON dans la table `config`).
 */

import type { WheelBinding } from "@/lib/api";
import type { PressureUnit, PressureUnitChoice, PressureWindow } from "@/lib/engineer/pressures";

/**
 * Familles d'annonces ajoutées (actives par défaut : information pure), sauf
 * celles de `EXTRAS_OFF_BY_DEFAULT` (nouveautés de veille, cf. SUIVI § 2).
 */
export const RADIO_EXTRAS = [
  "safetyCar",
  "penaltyDetail",
  "trackLimits",
  "gameWarnings",
  "pressure",
  "pitTraffic",
  "endgame",
  "tyreEvents",
  "crashCheck",
  "cornerNames",
  "rivalNames",
  "classGaps",
  "voiceNotes",
  "trafficPredict",
  "roundedNumbers",
  "paceTiers",
  "driverSwap",
  // Veille du 2026-12-02 : activées par défaut (décision du mainteneur, 2026-12-02).
  "penaltyMenu",
  "cautionPit",
  "lapReports",
  "fuelEnergy",
  "pitEntry",
  "hazards",
  "limitsPace",
  // Demande d'un utilisateur (2026-12-09) : abandon d'une voiture devant.
  "retirements",
  // Pilote qui touche souvent, tout près (2026-12-13) : désactivé par défaut.
  "riskyDrivers",
  // Notes de piste écrites (widget « Notes de piste ») lues par l'ingénieur (2026-12-14).
  "trackNotes",
] as const;
export type RadioExtra = (typeof RADIO_EXTRAS)[number];

export const EXTRAS_OFF_BY_DEFAULT: readonly RadioExtra[] = [
  "driverSwap",
  "riskyDrivers",
];

export const DEFAULT_EXTRAS: Record<RadioExtra, boolean> = Object.fromEntries(
  RADIO_EXTRAS.map((k) => [k, !EXTRAS_OFF_BY_DEFAULT.includes(k)]),
) as Record<RadioExtra, boolean>;

export function parseExtras(raw: string | undefined | null): Record<RadioExtra, boolean> {
  const out = { ...DEFAULT_EXTRAS };
  try {
    const v = JSON.parse(raw || "{}") as Record<string, unknown>;
    for (const k of RADIO_EXTRAS) if (typeof v[k] === "boolean") out[k] = v[k] as boolean;
  } catch {
    /* valeur abîmée : défauts */
  }
  return out;
}

/** Actions qu'on peut lier à un bouton du volant (en plus du push-to-talk). */
export const WHEEL_ACTIONS = ["mute", "repeat", "status", "volumeUp", "volumeDown", "spotter", "ackBox", "voiceNote"] as const;
export type WheelAction = (typeof WHEEL_ACTIONS)[number];

export function parseWheelActions(raw: string | undefined | null): Partial<Record<WheelAction, WheelBinding>> {
  const out: Partial<Record<WheelAction, WheelBinding>> = {};
  try {
    const v = JSON.parse(raw || "{}") as Record<string, unknown>;
    for (const a of WHEEL_ACTIONS) {
      const b = v[a] as WheelBinding | undefined;
      if (b && typeof b === "object" && typeof b.kind === "string") out[a] = b;
    }
  } catch {
    /* valeur abîmée : aucune liaison */
  }
  return out;
}


export function parsePressureUnit(raw: string | undefined | null): PressureUnit {
  return raw === "bar" || raw === "psi" ? raw : "kPa";
}

/** Choix enregistré : une unité, ou « game » (unité du jeu, défaut). */
export function parsePressureUnitChoice(raw: string | undefined | null): PressureUnitChoice {
  return raw === "kPa" || raw === "bar" || raw === "psi" ? raw : "game";
}

/** Fenêtres de pression à chaud par classe (kPa). */
export function parsePressureWindows(raw: string | undefined | null): Record<string, PressureWindow> {
  const out: Record<string, PressureWindow> = {};
  try {
    const v = JSON.parse(raw || "{}") as Record<string, { min?: unknown; max?: unknown }>;
    for (const [cls, w] of Object.entries(v)) {
      const min = Number(w?.min);
      const max = Number(w?.max);
      if (Number.isFinite(min) && Number.isFinite(max) && min > 0 && max > min) out[cls] = { min, max };
    }
  } catch {
    /* valeur abîmée : aucune fenêtre */
  }
  return out;
}

/**
 * Profil des annonces : « Auto » (défaut) choisit à chaque séance un profil de course
 * (`radioAuto.ts` : course courte, endurance ou en ligne) ; « Personnalisé » = les
 * réglages du joueur, laissés tels quels. Les anciennes valeurs enregistrées
 * (`sprint`, `endurance`, `online`, choix manuels d'avant) se lisent « Personnalisé ».
 */
export type RadioPreset = "auto" | "custom";
/** Profil de course appliqué par « Auto ». */
export type RaceKind = "sprint" | "endurance" | "online";

export interface PresetValues {
  radioMode: "engineer" | "full";
  radioPhases: boolean;
  radioBudgets: boolean;
  proximitySpotter: boolean;
  extras: Partial<Record<RadioExtra, boolean>>;
}

export const RACE_PROFILES: Record<RaceKind, PresetValues> = {
  // Course courte : spotter, fin de course, peu de stratégie.
  sprint: {
    radioMode: "engineer",
    radioPhases: true,
    radioBudgets: true,
    proximitySpotter: true,
    extras: { endgame: true, pitTraffic: false, pressure: true, tyreEvents: true },
  },
  // Endurance : stratégie, trafic aux stands, réveil, moins de bavardage.
  endurance: {
    radioMode: "engineer",
    radioPhases: true,
    radioBudgets: true,
    proximitySpotter: true,
    extras: { endgame: false, pitTraffic: true, pressure: true, tyreEvents: true, safetyCar: true },
  },
  // En ligne : tout, avec le spotter et les avertissements du jeu.
  online: {
    radioMode: "engineer",
    radioPhases: true,
    radioBudgets: true,
    proximitySpotter: true,
    extras: { endgame: true, pitTraffic: true, gameWarnings: true, trackLimits: true, safetyCar: true },
  },
};

/** Valeur absente = « Auto » (défaut) ; toute autre valeur que « auto » = « Personnalisé ». */
export function parsePreset(raw: string | undefined | null): RadioPreset {
  return raw == null || raw === "" || raw === "auto" ? "auto" : "custom";
}

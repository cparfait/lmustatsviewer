/**
 * Setups par type de séance, chargés tout seuls au changement de séance (opt-in).
 *
 * Sur la fiche d'un setup, le pilote le désigne pour une ou plusieurs séances
 * (essais, qualif, warm-up, course, pluie) de SA voiture sur SON circuit. Quand une
 * nouvelle séance commence et que la voiture est au garage, l'appli demande au jeu
 * de charger le setup prévu (écritures dans le jeu autorisées en Configuration).
 *
 * Partie pure (règles, choix du setup) + petit store persistant en config
 * (`session_setups`, JSON). Le hook `useSessionSetupAutoload` est dans
 * `useSessionSetupAutoload.ts`.
 */

import { create } from "zustand";
import { config } from "@/lib/api";
import { setupKey } from "@/lib/loadedSetup";

export type SetupSlot = "practice" | "quali" | "warmup" | "race" | "rain";
export const SETUP_SLOTS: SetupSlot[] = ["practice", "quali", "warmup", "race", "rain"];

/** Un setup prévu pour une séance : `name` tel que le jeu le charge (« Dossier\Nom »). */
export interface SessionSetupRule {
  /** Dossier du circuit sous `Settings` (celui du setup). */
  folder: string;
  /** Voiture du setup (`SetupEntry.car`). */
  car: string;
  slot: SetupSlot;
  name: string;
}

export const CONFIG_SESSION_SETUPS = "session_setups";

/** Seuil de pluie / piste mouillée (0-1) au-delà duquel le setup « pluie » prime. */
export const WET_THRESHOLD = 0.3;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Règles lues en config ; tout contenu invalide est ignoré. */
export function parseRules(raw: string | null | undefined): SessionSetupRule[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter(
      (r): r is SessionSetupRule =>
        !!r &&
        typeof r.folder === "string" &&
        typeof r.car === "string" &&
        typeof r.name === "string" &&
        SETUP_SLOTS.includes(r.slot),
    );
  } catch {
    return [];
  }
}

/**
 * Désigne (`on`) ou retire un setup pour une séance. Une seule règle par
 * circuit × voiture × séance : la nouvelle remplace l'ancienne.
 */
export function toggleRule(rules: SessionSetupRule[], rule: SessionSetupRule, on: boolean): SessionSetupRule[] {
  const rest = rules.filter((r) => !(same(r.folder, rule.folder) && same(r.car, rule.car) && r.slot === rule.slot));
  return on ? [...rest, rule] : rest;
}

/** Séances pour lesquelles ce setup est désigné. */
export function slotsOf(rules: SessionSetupRule[], folder: string, car: string, name: string): SetupSlot[] {
  return rules.filter((r) => same(r.folder, folder) && same(r.car, car) && same(r.name, name)).map((r) => r.slot);
}

/** Séance rF2 (`mSession`) → case : 9 warm-up, 5-8 qualif, ≥ 10 course, sinon essais. */
export function slotOfSession(session: number): SetupSlot {
  if (session >= 10) return "race";
  if (session === 9) return "warmup";
  if (session >= 5) return "quali";
  return "practice";
}

export interface PickInput {
  folder: string;
  /** Voiture du setup chargé, si on la connaît. */
  car: string | null;
  session: number;
  wet: boolean;
  /** Clé (`setupKey`) du setup déjà chargé, pour ne pas le recharger. */
  loadedKey: string | null;
}

/**
 * Setup à charger pour cette séance, ou `null`. Sur piste mouillée, le setup
 * « pluie » prime s'il existe. Voiture inconnue : seulement si toutes les règles du
 * circuit visent la même voiture (sinon on risquerait celui d'une autre voiture).
 */
export function pickSessionSetup(rules: SessionSetupRule[], p: PickInput): { rule: SessionSetupRule } | null {
  let cands = rules.filter((r) => same(r.folder, p.folder));
  if (p.car) cands = cands.filter((r) => same(r.car, p.car!));
  else if (new Set(cands.map((r) => r.car.toLowerCase())).size > 1) return null;
  const slot = slotOfSession(p.session);
  const rule = (p.wet ? cands.find((r) => r.slot === "rain") : undefined) ?? cands.find((r) => r.slot === slot);
  if (!rule) return null;
  const [folder, file] = rule.name.includes("\\") ? rule.name.split("\\") : [null, rule.name];
  if (p.loadedKey && setupKey(folder, file) === p.loadedKey) return null;
  return { rule };
}

interface SessionSetupsStore {
  rules: SessionSetupRule[];
  loaded: boolean;
  load: () => Promise<void>;
  toggle: (rule: SessionSetupRule, on: boolean) => Promise<void>;
}

export const useSessionSetups = create<SessionSetupsStore>((set, get) => ({
  rules: [],
  loaded: false,
  load: async () => {
    const raw = await config.get(CONFIG_SESSION_SETUPS).catch(() => null);
    set({ rules: parseRules(raw), loaded: true });
  },
  toggle: async (rule, on) => {
    if (!get().loaded) await get().load();
    const rules = toggleRule(get().rules, rule, on);
    set({ rules });
    await config.set(CONFIG_SESSION_SETUPS, JSON.stringify(rules));
  },
}));

/**
 * Stratégies enregistrées sous un nom (page Stratégie, feuille de relais).
 *
 * La feuille en cours reste unique (`strategy.form`) ; ici on en garde des copies :
 * préparer Monza n'efface plus Watkins Glen (retour d'un testeur, 2026-12-17).
 * Rangées en base (`saved_strategies`), comme les profils d'overlays.
 */

import { create } from "zustand";
import { config } from "@/lib/api";
import type { TyreSet } from "./stintPlan";

/** Contenu d'une feuille : champs tapés, provenance, pilotes épinglés, roues choisies. */
export interface SheetSnapshot {
  form: Record<string, string>;
  origin: Record<string, string>;
  pins: Record<number, string>;
  tyreSets: Record<number, TyreSet>;
}

export interface SavedPlan extends SheetSnapshot {
  name: string;
  savedAt: number;
}

/** Longueur maximale d'un nom. */
export const PLAN_NAME_MAX = 60;

export const cleanPlanName = (name: string): string => name.replace(/\s+/g, " ").trim().slice(0, PLAN_NAME_MAX).trim();

const sameName = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

/** Stratégie de ce nom, sans tenir compte des majuscules. */
export function findPlan(list: readonly SavedPlan[], name: string): SavedPlan | undefined {
  return list.find((p) => sameName(p.name, name));
}

/** Ajoute ou remplace (même nom), liste rangée par nom. */
export function upsertPlan(list: readonly SavedPlan[], plan: SavedPlan): SavedPlan[] {
  return [...list.filter((p) => !sameName(p.name, plan.name)), plan].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
  );
}

export function removePlan(list: readonly SavedPlan[], name: string): SavedPlan[] {
  return list.filter((p) => !sameName(p.name, name));
}

/** Même contenu ? La provenance des champs (badge « jeu » / « essais ») ne compte pas. */
export function sameSheet(a: SheetSnapshot, b: SheetSnapshot): boolean {
  const flat = (o: object) => JSON.stringify(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));
  return flat(a.form) === flat(b.form) && flat(a.pins) === flat(b.pins) && flat(a.tyreSets) === flat(b.tyreSets);
}

const TYRE_SETS: readonly string[] = ["all", "none", "front", "rear", "left", "right"];

/** Liste relue de la base : entrées abîmées ignorées, jamais d'erreur. */
export function parsePlans(raw: string | null): SavedPlan[] {
  let v: unknown;
  try {
    v = JSON.parse(raw ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(v)) return [];
  const strings = (o: unknown, keep: (s: string) => boolean = () => true): Record<string, string> =>
    o && typeof o === "object"
      ? Object.fromEntries(Object.entries(o).filter((e): e is [string, string] => typeof e[1] === "string" && keep(e[1])))
      : {};
  return v.reduce<SavedPlan[]>((out, p: Partial<SavedPlan> | null) => {
    const name = typeof p?.name === "string" ? cleanPlanName(p.name) : "";
    if (!p || !name || !p.form || typeof p.form !== "object") return out;
    return upsertPlan(out, {
      name,
      savedAt: typeof p.savedAt === "number" ? p.savedAt : 0,
      form: strings(p.form),
      origin: strings(p.origin),
      pins: strings(p.pins),
      tyreSets: strings(p.tyreSets, (s) => TYRE_SETS.includes(s)) as Record<number, TyreSet>,
    });
  }, []);
}

const KEY = "saved_strategies";

interface SavedPlansStore {
  plans: SavedPlan[];
  /** Liste lue : rien n'est écrit avant, pour ne jamais effacer des stratégies illisibles sur le moment. */
  loaded: boolean;
  load: () => Promise<void>;
  save: (plan: SavedPlan) => Promise<void>;
  remove: (name: string) => Promise<void>;
}

export const useSavedPlans = create<SavedPlansStore>((set, get) => {
  const write = async (plans: SavedPlan[]) => {
    await config.set(KEY, JSON.stringify(plans));
    set({ plans });
  };
  return {
    plans: [],
    loaded: false,
    load: async () => {
      if (get().loaded) return;
      const raw = await config.get(KEY);
      if (!get().loaded) set({ plans: parsePlans(raw), loaded: true });
    },
    save: async (plan) => {
      await get().load();
      await write(upsertPlan(get().plans, plan));
    },
    remove: async (name) => {
      await get().load();
      await write(removePlan(get().plans, name));
    },
  };
});

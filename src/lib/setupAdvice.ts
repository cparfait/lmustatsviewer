/**
 * Suivi des conseils de setup (`setup_advice.rs`) : chaque conseil donné par l'app
 * (assistant, audit IA, Coach IA de setup, bilan au box) est noté avec le setup tel
 * qu'il était ; l'app dit ensuite si le pilote l'a suivi (le réglage a bougé dans le
 * bon sens, dans l'autre ou pas du tout dans la version suivante) et ce que le rythme
 * en a dit (médiane des tours propres avant / après, sec avec sec, pluie avec pluie).
 * Rien à la radio : lecture d'après coup, fiche setup et contexte du Coach IA.
 */

import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isTauri, type SetupEntry, type SvmFile } from "@/lib/api";
import { outcomeOf } from "@/lib/chassis/trial";
import { moveKey, type LosingMoves, type SectionPatch } from "@/lib/setupAssistant";
import { paramLabel } from "@/lib/setupParams";

export type AdviceSource = "assistant" | "audit" | "coach" | "box";

/** Un conseil : réglage `SECTION.Clé`, sens de l'index (+1 / −1), crans. */
export interface AdviceItem {
  param: string;
  dir: number;
  steps: number;
}

export type AdviceFollowKind = "pending" | "followed" | "opposite" | "unchanged";

/** Sort d'un conseil (`setup_advice::AdviceFollow`). */
export interface AdviceFollow {
  id: number;
  given_at: number;
  source: string;
  car: string;
  circuit: string;
  param: string;
  dir: number;
  steps: number;
  follow: AdviceFollowKind;
  before: number | null;
  after: number | null;
  changed_at: number | null;
  /** Médiane après − médiane avant (s), négatif = plus rapide. */
  gain: number | null;
  laps_before: number;
  laps_after: number;
  wet: boolean;
  setup_ids: number[];
}

/** Tours propres de chaque côté avant de juger le rythme (`setup_advice::MIN_LAPS`). */
export const ADVICE_MIN_LAPS = 3;

const INT = /^-?\d+$/;
const SIDE = /(LEFT|RIGHT)$/i;

/**
 * Conseils lus dans des changements proposés : réglage, sens et crans par rapport au
 * setup (index entier des deux côtés). Les roues gauche et droite d'un même essieu
 * bougées dans le même sens ne sont notées qu'une fois (la première lue). Pur.
 */
export function adviceFromPatches(svm: SvmFile, patches: SectionPatch[]): AdviceItem[] {
  const out: AdviceItem[] = [];
  const seen = new Set<string>();
  for (const sec of patches) {
    const orig = svm.sections.find((s) => s.name.trim() === sec.name.trim());
    for (const p of sec.params) {
      const cur = orig?.params.find((x) => x.key.trim() === p.key.trim())?.value.trim() ?? "";
      const next = p.value.trim();
      if (!INT.test(cur) || !INT.test(next)) continue;
      const d = Number(next) - Number(cur);
      if (d === 0) continue;
      const dir = Math.sign(d);
      const pair = `${sec.name.trim().replace(SIDE, "").toUpperCase()}|${p.key.trim()}|${dir}`;
      if (SIDE.test(sec.name.trim()) && seen.has(pair)) continue;
      seen.add(pair);
      out.push({ param: `${sec.name.trim()}.${p.key.trim()}`, dir, steps: Math.abs(d) });
    }
  }
  return out;
}

/** `SECTION.Clé` → [section, clé]. */
export function splitParam(param: string): [string, string] {
  const i = param.indexOf(".");
  return i < 0 ? ["", param] : [param.slice(0, i), param.slice(i + 1)];
}

/** Crans signés (« +2 », « −1 »). */
export function signedSteps(n: number): string {
  return `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}`;
}

/** Gain signé à la décimale (« −0,3 » / « +0.2 » selon la langue). */
export function signedGain(gain: number, lang = "fr"): string {
  const r = Math.round(gain * 10) / 10;
  const txt = Math.abs(r).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${r < 0 ? "−" : r > 0 ? "+" : "±"}${txt}`;
}

/** Crans réellement bougés (après − avant), ou ceux conseillés si la version n'est pas lue. */
export function movedSteps(f: Pick<AdviceFollow, "before" | "after" | "dir" | "steps">): number {
  return f.before != null && f.after != null ? f.after - f.before : f.dir * f.steps;
}

/**
 * Réglages qui ont fait perdre du temps sur cette voiture et ce circuit : sens réellement
 * bougé → perte (s). Le dernier essai jugé d'un même sens fait foi ; la pluie ne compte pas
 * (une piste qui change fausse la comparaison). Pur.
 */
export function losingMoves(list: AdviceFollow[], car: string, circuit: string): LosingMoves {
  const judged = list
    .filter((f) => f.car === car && f.circuit === circuit && f.gain != null && !f.wet && (f.follow === "followed" || f.follow === "opposite"))
    .sort((a, b) => (a.changed_at ?? a.given_at) - (b.changed_at ?? b.given_at));
  const out = new Map<string, number>();
  for (const f of judged) {
    const moved = movedSteps(f);
    if (!moved) continue;
    const [section, key] = splitParam(f.param);
    const id = moveKey(section, key, moved);
    if (outcomeOf(f.gain!) === "worse") out.set(id, f.gain!);
    else out.delete(id);
  }
  return out;
}

/**
 * Ligne courte pour le Coach IA (anglais, comme le reste du contexte) :
 * « rear wing (REARWING.RWSetting) advised −2 → followed −2, pace −0.3 s (median of 6 clean laps) ».
 */
export function adviceFollowLine(f: AdviceFollow): string {
  const [section, key] = splitParam(f.param);
  const name = `${paramLabel(key, section, "en")} (${f.param})`;
  const advised = signedSteps(f.dir * f.steps);
  const date = new Date(f.given_at * 1000).toISOString().slice(0, 10);
  const head = `${date} ${f.circuit || "?"}: ${name} advised ${advised}`;
  if (f.follow === "pending") return `${head} → not tried yet`;
  if (f.follow === "unchanged") return `${head} → not followed (unchanged in the next version)`;
  const moved = signedSteps(movedSteps(f));
  const verdict = f.follow === "followed" ? `followed ${moved}` : `done the other way (${moved})`;
  const pace =
    f.gain != null
      ? `, pace ${signedGain(f.gain, "en")} s (median of ${f.laps_after} clean laps${f.wet ? ", wet" : ""} vs ${f.laps_before} before)`
      : `, pace not measured yet (${f.laps_after}/${ADVICE_MIN_LAPS} clean laps)`;
  return `${head} → ${verdict}${pace}`;
}

/** Bloc de contexte du Coach IA : les conseils jugés d'une voiture, les plus récents d'abord ("" sinon). */
export function adviceFollowContext(list: AdviceFollow[], car: string, max = 5): string {
  const lines = list.filter((f) => f.car === car && f.follow !== "pending").slice(0, max).map((f) => `- ${adviceFollowLine(f)}`);
  if (!lines.length) return "";
  return [
    "## Earlier setup advice from the app and what the driver did",
    "Use it: do not repeat advice that was tried and did not help; build on what helped.",
    ...lines,
  ].join("\n");
}

// ─── Base ────────────────────────────────────────────────────────────────────

let cache: { at: number; list: Promise<AdviceFollow[]> } | null = null;

/** Sort des conseils notés (relu au plus toutes les 30 s). */
export function adviceFollowList(): Promise<AdviceFollow[]> {
  if (!isTauri()) return Promise.resolve([]);
  if (!cache || Date.now() - cache.at > 30_000) {
    cache = { at: Date.now(), list: invoke<AdviceFollow[]>("get_setup_advice_follow").catch(() => []) };
  }
  return cache.list;
}

/**
 * Note les conseils donnés sur un setup (sans effet hors de l'app ou sans réglage
 * comparable). Ne lève jamais : un suivi raté ne doit pas gêner le conseil.
 */
export async function recordSetupAdvice(args: {
  entry: Pick<SetupEntry, "svm_path" | "car" | "circuit">;
  svm: SvmFile;
  patches: SectionPatch[];
  source: AdviceSource;
  /** Dossier circuit de la nouvelle version, s'il diffère de celui du setup. */
  targetFolder?: string | null;
}): Promise<void> {
  if (!isTauri()) return;
  const items = adviceFromPatches(args.svm, args.patches);
  if (!items.length || !args.entry.svm_path) return;
  try {
    await invoke<number>("record_setup_advice", {
      svmPath: args.entry.svm_path,
      car: args.entry.car,
      circuit: args.entry.circuit,
      targetFolder: args.targetFolder ?? null,
      source: args.source,
      items,
    });
    cache = null;
  } catch {
    /* suivi facultatif */
  }
}

/** Conseils qui concernent un setup (le setup conseillé ou sa nouvelle version). */
export function useSetupAdviceFollow(setupId: number | null | undefined): AdviceFollow[] {
  const [list, setList] = useState<AdviceFollow[]>([]);
  useEffect(() => {
    if (setupId == null) return;
    let alive = true;
    void adviceFollowList().then((l) => alive && setList(l.filter((f) => f.setup_ids.includes(setupId))));
    return () => {
      alive = false;
    };
  }, [setupId]);
  return list;
}

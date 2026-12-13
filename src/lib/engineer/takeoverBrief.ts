/**
 * Reprise du volant en endurance (module pur) : résumé court en une annonce.
 *
 * Après un relais entre pilotes, « tu reprends le volant » ne suffit pas : le pilote
 * qui remonte dans la voiture veut savoir où il en est. On dit, dans cet ordre et
 * seulement ce qui est connu : place (dans la classe en multiclasse), dégâts,
 * autonomie (essence ou énergie) ou prochain arrêt, pneus s'ils sont entamés, pluie
 * annoncée, écarts devant / derrière. Le tout tient en `MAX_WORDS` mots : un élément
 * qui ferait déborder est sauté (les suivants, plus courts, peuvent encore entrer).
 */

import type { LiveStanding } from "@/lib/api";

/** Longueur maximale du résumé (mots). */
export const MAX_WORDS = 25;
/** Gomme restante (%) sous laquelle l'usure est citée. */
export const TYRE_WORN_PCT = 80;
/** Total de dégâts (télémétrie) à partir duquel on les cite. */
export const DAMAGE_MIN = 5;
/** Pluie citée si elle est annoncée dans ce délai (s). */
export const RAIN_WITHIN_S = 30 * 60;
/** Écart (s) au-delà duquel un voisin n'est plus cité. */
export const NEIGHBOUR_MAX_S = 30;

export interface TakeoverInput {
  /** Place (dans la classe si `inClass`), null si inconnue. */
  pos: number | null;
  inClass: boolean;
  /** Autonomie (tours) et ce qui la limite, null si inconnue. */
  rangeLaps: number | null;
  limitedBy: "fuel" | "energy";
  /** Tours avant le prochain arrêt prévu (null : aucun ou inconnu). */
  stopInLaps: number | null;
  /** Gomme restante des 4 roues (%), null si inconnue. */
  wear: readonly number[] | null;
  /** Total des dégâts (télémétrie), 0 si aucun. */
  damage: number;
  /** Pluie annoncée dans `inS` s, null sinon. */
  rainInS: number | null;
  /** Écarts aux voisins de classe (s), null si inconnus / pas au même tour. */
  aheadS: number | null;
  behindS: number | null;
}

export type TakeoverItem =
  | { kind: "pos"; p: number; inClass: boolean }
  | { kind: "damage" }
  | { kind: "range"; n: number; energy: boolean }
  | { kind: "stop"; n: number }
  | { kind: "tyres"; pct: number }
  | { kind: "rain"; min: number }
  | { kind: "ahead"; gap: number }
  | { kind: "behind"; gap: number };

/** Écarts (s) aux voisins de classe au même tour (classement du jeu). */
export function classNeighbourGaps(
  standings: readonly LiveStanding[],
  me: LiveStanding | null | undefined,
): { ahead: number | null; behind: number | null } {
  const gap = (dir: -1 | 1): number | null => {
    if (!me) return null;
    const nb = standings.find((s) => s.vehicle_class === me.vehicle_class && s.class_position === me.class_position + dir);
    if (!nb || nb.laps_behind_leader !== me.laps_behind_leader) return null;
    const g = Math.abs(nb.time_behind_leader - me.time_behind_leader);
    return g > 0 && g <= NEIGHBOUR_MAX_S ? g : null;
  };
  return { ahead: gap(-1), behind: gap(1) };
}

/** Éléments du résumé, par ordre d'importance (seulement le connu). */
export function takeoverItems(i: TakeoverInput): TakeoverItem[] {
  const out: TakeoverItem[] = [];
  if (i.pos != null && i.pos > 0) out.push({ kind: "pos", p: i.pos, inClass: i.inClass });
  if (i.damage >= DAMAGE_MIN) out.push({ kind: "damage" });
  const range = i.rangeLaps != null && isFinite(i.rangeLaps) && i.rangeLaps > 0 ? Math.floor(i.rangeLaps) : null;
  const stop = i.stopInLaps != null && i.stopInLaps >= 0 ? Math.round(i.stopInLaps) : null;
  // Arrêt prévu avant la panne sèche : c'est lui qui compte. Sinon l'autonomie.
  if (stop != null && (range == null || stop < range)) out.push({ kind: "stop", n: stop });
  else if (range != null) out.push({ kind: "range", n: range, energy: i.limitedBy === "energy" });
  if (i.wear && i.wear.length === 4) {
    const min = Math.min(...i.wear);
    if (min >= 0 && min < TYRE_WORN_PCT) out.push({ kind: "tyres", pct: Math.round(min) });
  }
  if (i.rainInS != null && i.rainInS >= 0 && i.rainInS <= RAIN_WITHIN_S) out.push({ kind: "rain", min: Math.max(1, Math.round(i.rainInS / 60)) });
  if (i.aheadS != null) out.push({ kind: "ahead", gap: i.aheadS });
  if (i.behindS != null) out.push({ kind: "behind", gap: i.behindS });
  return out;
}

type Tr = (key: string, vars?: Record<string, unknown>) => string;
type Pick = (key: string, text: string) => string;

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Une phrase par élément (variante choisie par `pick`). */
function itemText(it: TakeoverItem, t: Tr, pick: Pick): string {
  const say = (key: string, vars?: Record<string, unknown>) => pick(key, t(key, vars));
  switch (it.kind) {
    case "pos":
      return say(it.inClass ? "live.vTakeoverPosClass" : "live.vTakeoverPos", { p: it.p });
    case "damage":
      return say("live.vTakeoverDamage");
    case "range":
      return say(it.energy ? "live.vTakeoverEnergy" : "live.vTakeoverFuel", { n: it.n });
    case "stop":
      return say("live.vTakeoverStop", { n: it.n });
    case "tyres":
      return say("live.vTakeoverTyres", { n: it.pct });
    case "rain":
      return say("live.vTakeoverRain", { n: it.min });
    case "ahead":
      return say("live.vTakeoverAhead", { gap: it.gap.toFixed(1) });
    case "behind":
      return say("live.vTakeoverBehind", { gap: it.gap.toFixed(1) });
  }
}

/**
 * Phrase complète : « Tu reprends le volant » puis les éléments, séparés par des
 * virgules, sans dépasser `MAX_WORDS` mots. Sans élément : "" (l'appelant dit l'accroche seule).
 */
export function takeoverPhrase(items: readonly TakeoverItem[], t: Tr, pick: Pick): string {
  const intro = pick("live.vDriverSwapYou", t("live.vDriverSwapYou"));
  const parts: string[] = [];
  let n = words(intro);
  for (const it of items) {
    const s = itemText(it, t, pick);
    const w = words(s);
    if (!s || n + w > MAX_WORDS) continue;
    parts.push(s);
    n += w;
  }
  return parts.length ? `${intro}. ${parts.join(", ")}.` : "";
}

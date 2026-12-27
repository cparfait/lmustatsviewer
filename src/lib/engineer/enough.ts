/**
 * « 47 %, ça suffit pour 20 minutes ? », « 40 litres, ça suffit ? » (module pur) :
 * la quantité citée, ce qu'elle doit couvrir, et le verdict chiffré.
 */

import { finishVerdict } from "@/lib/strategy";
import { spokenLitres } from "./gallons";

export type EnoughTarget =
  | { kind: "laps"; laps: number }
  | { kind: "time"; seconds: number }
  /** Jusqu'à l'arrivée (cité, ou rien de cité). */
  | { kind: "finish" }
  /** « Pour le relais » : pas de distance connue, on dit seulement l'autonomie. */
  | { kind: "stint" };

export interface EnoughAsk {
  unit: "pct" | "litres";
  value: number;
  target: EnoughTarget;
  /** Rien de cité après « ça suffit » : la phrase pouvait être un ordre. */
  bare: boolean;
}

export const LAPS = "(?:tours?|laps?|vueltas?|runden?|giri|giro|voltas?|rond(?:e|en|es|jes?)|okrazen\\w*|kol(?:ek|ka|ko)|krug\\w*)";
export const HOURS = "(?:heures?|hours?|horas?|stunden?|ore|ora|uur|uren|godzin\\w*|chas\\w*)";
const HALF_HOUR = new RegExp(`(?:^| )(?:demi|half an?|media|halbe|mezz|mezza|meia|half|pol) ?${HOURS}(?= |$)|(?:^| )polchasa(?= |$)`);
const FINISH =
  /(^| )(finir|fin|arrivee|bout|damier|drapeau|finish|end|flag|terminar|acabar|llegar|final|meta|ende|ziel|fertig|finire|fine|traguardo|arrivare|fim|chegada|einde|eind|mety|konca|dojechac|finisha|doekhat|kontsa)( |$)/;
const STINT = /(^| )(relais|stints?|relevo|turno|stintu|otrezok|otrezka)( |$)/;

/** Lecture de la phrase normalisée, ou null si aucune quantité (litres, pour cent) n'est citée. */
export function parseEnough(norm: string): EnoughAsk | null {
  const q = QUANTITY.exec(norm);
  if (!q) return null;
  // « 10 gallons » : la quantité est comptée en litres.
  const value = spokenLitres(Number(q[2].replace(" ", ".")), q[0]);
  if (!(value > 0)) return null;
  const unit = /^(?:l$|lit|gal)/.test(q[3]) ? "litres" : "pct";
  const rest = `${norm.slice(0, q.index)} ${norm.slice(q.index + q[0].length)}`.replace(/\s+/g, " ").trim();
  const num = (w: string) => Number(new RegExp(`(?:^| )(\\d{1,3}) ?${w}(?= |$)`).exec(rest)?.[1] ?? 0);
  const laps = num(LAPS);
  const seconds = num("min\\w*") * 60 + num(HOURS) * 3600 + (HALF_HOUR.test(rest) ? 1800 : 0);
  let target: EnoughTarget = { kind: "finish" };
  if (laps) target = { kind: "laps", laps };
  else if (seconds) target = { kind: "time", seconds };
  else if (STINT.test(rest)) target = { kind: "stint" };
  return { unit, value, target, bare: target.kind === "finish" && !FINISH.test(rest) };
}

/** « 47 pour cent », « 42 5 litres » (la virgule est devenue une espace). */
export const QUANTITY =
  /(^| )(\d{1,3}(?: \d)?) ?(pour ?cents?|percent|per cent|por ?ciento|prozent|per ?cento|por ?cento|procent\w*|protsent\w*|lit(?:re|er|ro|ri|r)\w*|l|gal\w*)(?= |$)/;

export interface EnoughInput {
  /** Conso d'énergie virtuelle (fraction/tour) ; null si la voiture n'en a pas ou si rien n'est mesuré. */
  energyPerLap: number | null;
  /** Voiture à énergie virtuelle : un pourcentage y est un niveau d'énergie. */
  hasEnergy: boolean;
  fuelPerLap: number;
  capacityL: number;
  /** Temps au tour de référence (s). */
  lapS: number;
  /** Tours restants d'ici l'arrivée. */
  lapsToCover: number | null;
  reserveLaps: number;
  finishMarginLaps: number;
}

export type EnoughVerdict =
  | { verdict: "unknown" }
  /** Autonomie seule : la distance à couvrir n'est pas connue. */
  | { verdict: "range"; laps: number }
  | { verdict: "yes" | "tight" | "no"; laps: number; need: number };

export function enoughVerdict(ask: EnoughAsk, i: EnoughInput): EnoughVerdict {
  let range = 0;
  if (ask.unit === "litres") range = i.fuelPerLap > 0 ? ask.value / i.fuelPerLap : 0;
  else if (i.hasEnergy) range = i.energyPerLap ? ask.value / 100 / i.energyPerLap : 0;
  else range = i.fuelPerLap > 0 && i.capacityL > 0 ? ((ask.value / 100) * i.capacityL) / i.fuelPerLap : 0;
  if (!(range > 0)) return { verdict: "unknown" };
  const laps = Math.floor(range + 1e-9);
  const t = ask.target;
  if (t.kind === "stint") return { verdict: "range", laps };
  if (t.kind === "finish") {
    const v = finishVerdict(range, i.lapsToCover, i.reserveLaps, i.finishMarginLaps);
    if (!v || i.lapsToCover == null) return { verdict: "range", laps };
    const need = Math.ceil(i.lapsToCover - 1e-9);
    // Dans la marge de l'arrivée sans être au-dessus du compte rond : « juste », pas un oui franc.
    return { verdict: v.kind === "short" ? "no" : v.kind === "ok" && laps >= need ? "yes" : "tight", laps, need };
  }
  const exact = t.kind === "laps" ? t.laps : i.lapS > 0 ? t.seconds / i.lapS : null;
  if (exact == null) return { verdict: "range", laps };
  const need = Math.ceil(exact - 1e-9);
  return { verdict: range < exact ? "no" : laps >= need ? "yes" : "tight", laps, need };
}

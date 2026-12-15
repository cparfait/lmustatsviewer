/**
 * Dossier d'un contact (module pur) : les faits des dernières secondes, écrits au
 * moment du choc. Des faits seulement, jamais de verdict sur la faute.
 *
 * On garde 5 s de trames : vitesse et frein du joueur, drapeau bleu, roues hors
 * piste, voitures proches (repère du joueur). Au contact :
 *  - l'autre voiture : la plus proche (≤ 8 m) au moment du choc, et où elle était ;
 *  - vitesse de rapprochement : médiane de la vitesse à laquelle la distance
 *    diminuait entre −0,5 s et −0,05 s (km/h, + = on se rapprochait) ;
 *  - frein : depuis combien de temps le joueur freinait sans relâcher ;
 *  - drapeau bleu : depuis combien de temps il était montré au joueur ;
 *  - hors piste : au moins deux roues dehors dans la seconde d'avant.
 */

import type { LiveData, NearbyCar } from "@/lib/api";
import { wheelsOffTrack } from "@/lib/liveEvents";

export interface ContactDossier {
  /** Pilote de l'autre voiture, si on la connaît. */
  other?: string;
  /** Où elle était : devant, derrière, ou sur le côté (gauche/droite si le repère est calibré). */
  where?: "ahead" | "behind" | "left" | "right" | "side";
  /** Vitesse de rapprochement (km/h), + = on se rapprochait. */
  closingKmh?: number;
  /** Vitesse du joueur au choc (km/h). */
  speedKmh: number;
  /** Frein tenu depuis (s) ; 0 = ne freinait pas. */
  brakingS: number;
  /** Drapeau bleu montré depuis (s) ; absent = pas de drapeau bleu. */
  blueS?: number;
  /** Au moins deux roues hors piste dans la seconde d'avant. */
  offTrack: boolean;
}

interface Frame {
  t: number;
  speedKmh: number;
  brake: number;
  blue: boolean;
  off: boolean;
  nearby: NearbyCar[];
}

const KEEP_MS = 5000;
/** Frein considéré comme appuyé. */
const BRAKE_ON = 0.1;
/** Distance maximale de « l'autre voiture » au choc (m). */
const OTHER_MAX_M = 8;
/** rF2 `mFlag` : 6 = drapeau bleu. */
const BLUE_FLAG = 6;

const dist = (c: NearbyCar) => Math.hypot(c.lat, c.lon);

function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Durée (s) pendant laquelle `on` est vrai sans interruption jusqu'à la dernière trame. */
function heldFor(frames: Frame[], on: (f: Frame) => boolean): number {
  const last = frames[frames.length - 1];
  if (!last || !on(last)) return 0;
  let since = last.t;
  for (let i = frames.length - 1; i >= 0 && on(frames[i]); i--) since = frames[i].t;
  return (last.t - since) / 1000;
}

export class ContactWatch {
  private frames: Frame[] = [];
  private calibrated = false;

  reset(): void {
    this.frames = [];
  }

  push(d: LiveData, nowMs: number): void {
    const tel = d.telemetry;
    if (!tel || !d.player) return;
    this.calibrated = d.spotter_calibrated === true;
    this.frames.push({
      t: nowMs,
      speedKmh: tel.speed_kmh ?? 0,
      brake: tel.brake ?? 0,
      blue: d.player.flag === BLUE_FLAG,
      off: wheelsOffTrack(tel.wheels),
      nearby: d.nearby ?? [],
    });
    while (this.frames.length && nowMs - this.frames[0].t > KEEP_MS) this.frames.shift();
  }

  /** Dossier du contact qui vient d'avoir lieu (dernière trame = le choc). */
  dossier(standings: LiveData["standings"]): ContactDossier | null {
    const fr = this.frames;
    const last = fr[fr.length - 1];
    if (!last) return null;
    const out: ContactDossier = {
      speedKmh: Math.round(last.speedKmh),
      brakingS: Math.round(heldFor(fr, (f) => f.brake >= BRAKE_ON) * 10) / 10,
      offTrack: fr.some((f) => last.t - f.t <= 1000 && f.off),
    };
    const blue = heldFor(fr, (f) => f.blue);
    if (last.blue) out.blueS = Math.round(blue);

    // L'autre voiture : la plus proche au choc (ou dans les 0,3 s d'avant, elle a pu rebondir).
    let car: NearbyCar | undefined;
    for (let i = fr.length - 1; i >= 0 && last.t - fr[i].t <= 300 && !car; i--) {
      const c = [...fr[i].nearby].sort((a, b) => dist(a) - dist(b))[0];
      if (c && dist(c) <= OTHER_MAX_M) car = c;
    }
    if (!car) return out;
    const id = car.id ?? -1;
    if (id >= 0) {
      const s = standings.find((x) => x.id === id);
      if (s?.driver) out.other = s.driver;
    }
    out.where =
      Math.abs(car.lon) >= Math.abs(car.lat)
        ? car.lon >= 0 ? "ahead" : "behind"
        : !this.calibrated ? "side" : car.lat >= 0 ? "right" : "left";

    // Rapprochement : la même voiture (même id, sinon la plus proche) d'une trame à l'autre.
    const pick = (f: Frame): NearbyCar | undefined =>
      id >= 0 ? f.nearby.find((c) => c.id === id) : [...f.nearby].sort((a, b) => dist(a) - dist(b))[0];
    const rates: number[] = [];
    for (let i = 1; i < fr.length; i++) {
      const age = last.t - fr[i].t;
      if (age > 500 || age < 50) continue;
      const a = pick(fr[i - 1]);
      const b = pick(fr[i]);
      const dt = (fr[i].t - fr[i - 1].t) / 1000;
      if (a && b && dt > 0) rates.push(((dist(a) - dist(b)) / dt) * 3.6);
    }
    const m = median(rates);
    if (m != null) out.closingKmh = Math.round(m);
    return out;
  }
}

/** Dossiers donnés au Coach IA au plus (les chocs les plus forts). */
const MAX_DOSSIERS_FOR_AI = 8;

/**
 * Rubrique du Coach IA : les dossiers des contacts enregistrés en direct pendant la
 * séance (app ouverte), en anglais comme le reste du contexte. Vide s'il n'y en a pas.
 */
export function buildContactDossiersText(
  contacts: { lap: number; value?: number; dossier?: ContactDossier }[],
): string {
  const withFacts = contacts.filter((c) => c.dossier);
  if (!withFacts.length) return "";
  const picked = [...withFacts]
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
    .slice(0, MAX_DOSSIERS_FOR_AI)
    .sort((a, b) => a.lap - b.lap);
  const where: Record<NonNullable<ContactDossier["where"]>, string> = {
    ahead: "car ahead",
    behind: "car behind",
    left: "car on the left",
    right: "car on the right",
    side: "car alongside",
  };
  const lines = picked.map(({ lap, value, dossier: d }) => {
    const parts: string[] = [];
    const w = d!.where ? where[d!.where] : null;
    if (d!.other) parts.push(`with ${d!.other}${w ? ` (${w})` : ""}`);
    else parts.push(w ?? "no car within 8 m (wall, kerb or debris)");
    if (d!.closingKmh != null) parts.push(`closing speed ${d!.closingKmh > 0 ? "+" : ""}${d!.closingKmh} km/h`);
    parts.push(`your speed ${d!.speedKmh} km/h`);
    parts.push(d!.brakingS > 0 ? `you had been braking for ${d!.brakingS.toFixed(1)} s` : "you were not braking");
    if (d!.blueS != null) parts.push(`blue flag shown to you for ${d!.blueS} s`);
    if (d!.offTrack) parts.push("two wheels off track in the second before");
    return `- L${lap}${value ? ` (impact ${value})` : ""}: ${parts.join("; ")}`;
  });
  return [
    "## Contact facts recorded live (app open during the session)",
    "Measured by the app over the 5 s before each impact. Facts only: they do not say whose fault it was — do not assign blame, use them to explain what happened and what to do differently.",
    ...lines,
    withFacts.length > picked.length ? `… (${withFacts.length - picked.length} more, lighter)` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Bons pneus au départ d'une course (module pur) : pluie ou slicks d'après l'état de la piste.
 *
 * Le conseil en roulant (`WetnessTrend.call`, tenu 30 s) parle du « prochain arrêt » et se
 * tait pendant le calme du départ. Avant le vert, le pilote peut encore agir :
 *  - au garage, il change de pneus avant de sortir ;
 *  - sur la grille ou au tour de formation, il ne reste que le menu des stands : l'ingénieur
 *    propose de le régler (le pilote dit « oui »), pour un arrêt au plus tôt.
 * Le jeu ne dit la gomme montée que par son nom : sans nom, rien.
 */

import type { LiveTelemetry } from "@/lib/api";
import { isWetCompound, type Crossover } from "./tyres";

export type StartPlace = "garage" | "grid";
export interface StartTyreCall {
  call: "toWets" | "toSlicks";
  place: StartPlace;
}

/** Le même écart doit tenir ce temps (s) : au chargement, piste et gomme arrivent en désordre. */
export const START_HOLD_S = 5;
/** Pluie annoncée dans ce délai (s) : on ne propose pas de quitter les pneus pluie. */
export const RAIN_SOON_S = 600;

/** Gomme montée : pluie (vrai), slicks (faux), ou null si le jeu ne la nomme pas encore. */
export function wetsFitted(tel: Pick<LiveTelemetry, "front_compound" | "rear_compound"> | null | undefined): boolean | null {
  const f = tel?.front_compound?.trim();
  const r = tel?.rear_compound?.trim();
  if (!f && !r) return null;
  return isWetCompound(f) || isWetCompound(r);
}

/** Où le conseil peut encore servir : avant le vert d'une course, au tour 0 ; sinon null. */
export function startPlace(isRace: boolean, gamePhase: number, lap: number, inGarage: boolean): StartPlace | null {
  if (!isRace || lap !== 0 || !(gamePhase >= 0 && gamePhase <= 4)) return null;
  return inGarage ? "garage" : "grid";
}

/** Un conseil par endroit et par sens : au garage, puis une fois sur la grille s'il n'a pas suivi. */
export class StartTyreWatch {
  private said = new Set<string>();
  private key = "";
  private since = 0;

  reset(): void {
    this.said.clear();
    this.key = "";
    this.since = 0;
  }

  /** `busy` : un ordre du pilote attend son « oui », le conseil passe après. */
  update(nowS: number, i: { place: StartPlace | null; call: Crossover; rainInS: number | null; busy: boolean }): StartTyreCall | null {
    const rainSoon = i.call === "toSlicks" && i.rainInS != null && i.rainInS <= RAIN_SOON_S;
    const key = i.place && i.call && !rainSoon ? `${i.place}:${i.call}` : "";
    if (key !== this.key) {
      this.key = key;
      this.since = nowS;
    }
    if (!key || i.busy || this.said.has(key) || nowS - this.since < START_HOLD_S) return null;
    this.said.add(key);
    return { call: i.call!, place: i.place! };
  }
}

/**
 * Décompte jusqu'à l'emplacement au stand (module pur).
 *
 * Dans la voie des stands, à l'approche de son emplacement : « trois, deux, un, box »,
 * calé sur le **point de freinage** (et non sur l'emplacement lui-même), pour que
 * « box » tombe quand il faut freiner.
 *
 * L'emplacement vient du jeu (`mPitLapDist`) quand il le donne ; sinon il est appris au premier arrêt (distance sur le tour où la voiture
 * s'immobilise en état « arrêt » au stand) et gardé par circuit : le décompte sert
 * à partir du deuxième passage, puis à chaque course sur ce circuit.
 */

/** Portée du décompte (m avant l'emplacement). */
export const BOX_RANGE_M = 300;
/** Décélération supposée pour s'arrêter (m/s²). */
export const BOX_DECEL_MS2 = 9;
/** Avance de chaque marque (latence de la voix, s). */
export const BOX_LEAD_S = 0.35;
/** Passé ce retard sur le point de freinage (s), « box » ne sert plus. */
export const BOX_TOO_LATE_S = 0.4;
/** Vitesse en dessous de laquelle la voiture est arrêtée (m/s). */
const STOPPED_MS = 0.8;

export type BoxMark = 3 | 2 | 1 | 0;

/** Distance (m) jusqu'à l'emplacement, en avant sur le tour. */
export function distToBox(lapDist: number, box: number, trackLength: number): number {
  let d = box - lapDist;
  if (d < -trackLength / 2) d += trackLength;
  return d;
}

/** Temps (s) jusqu'au point de freinage pour s'arrêter pile à l'emplacement. */
export function timeToBrake(distM: number, speedMs: number): number {
  if (!(speedMs > 0.5)) return Infinity;
  return (distM - (speedMs * speedMs) / (2 * BOX_DECEL_MS2)) / speedMs;
}

export class PitBoxCountdown {
  private next: BoxMark | -1 = 3;
  /** Emplacement appris (m sur le tour), null tant qu'inconnu. */
  box: number | null = null;

  reset(): void {
    this.next = 3;
  }

  /** Emplacement mémorisé (changement de circuit). */
  setBox(box: number | null): void {
    this.box = box;
    this.next = 3;
  }

  /**
   * À chaque trame. `pitState` : 2 = entrée (voie des stands), 3 = arrêt.
   * Rend `learned` quand l'emplacement vient d'être appris, `mark` quand une marque
   * du décompte est à dire.
   */
  update(i: { pitState: number; lapDist: number; speedMs: number; trackLength: number; gameBox?: number }): {
    mark: BoxMark | null;
    learned: number | null;
  } {
    let learned: number | null = null;
    // Emplacement donné par le jeu (`mPitLapDist`) : prioritaire sur l'apprentissage.
    if (i.gameBox != null && i.gameBox > 0) this.box = i.gameBox;
    else if (i.pitState === 3 && i.speedMs < STOPPED_MS && i.lapDist > 0) {
      if (this.box == null || Math.abs(this.box - i.lapDist) > 3) {
        this.box = i.lapDist;
        learned = i.lapDist;
      }
    }
    if (i.pitState !== 2 || this.box == null || !(i.trackLength > 0)) {
      if (i.pitState !== 2) this.next = 3;
      return { mark: null, learned };
    }
    const d = distToBox(i.lapDist, this.box, i.trackLength);
    if (d > BOX_RANGE_M || d < 0 || this.next < 0) return { mark: null, learned };
    const t = timeToBrake(d, i.speedMs);
    let mark: BoxMark | null = null;
    while (this.next >= 0 && t <= this.next + BOX_LEAD_S) {
      mark = this.next as BoxMark;
      this.next = (this.next - 1) as BoxMark | -1;
    }
    // Trop tard pour freiner à temps : « box » ne servirait plus.
    if (mark === 0 && t < -BOX_TOO_LATE_S) return { mark: null, learned };
    return { mark, learned };
  }
}

/** Emplacements mémorisés par circuit (JSON en configuration). */
export function parseBoxes(raw: string | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    const v = JSON.parse(raw || "{}") as Record<string, unknown>;
    for (const [k, n] of Object.entries(v)) if (typeof n === "number" && n > 0) out[k] = n;
  } catch {
    /* configuration illisible : on réapprend */
  }
  return out;
}

/**
 * Annonce au passage en « sortie des stands » (`mPitState` 4). Venant de « arrêté » (3),
 * c'est la fin du service : l'équipe libère la voiture → « go ». Sans arrêt (drive-through,
 * passage dans la voie), simple rappel du limiteur.
 */
export function pitExitCall(prevState: number, state: number): "go" | "exit" | null {
  if (state !== 4 || prevState === 4) return null;
  return prevState === 3 ? "go" : "exit";
}

/**
 * Deux annonces courtes de qualification / essais (module pur).
 *
 * - **Tour annulé** : le jeu passe `mCountLapFlag` sous 2 pendant le tour (limites de
 *   piste, coupure) ; dit une fois par tour, quand le tour **devient** annulé.
 * - **Pneus prêts** : après la sortie des stands, la carcasse des quatre pneus atteint
 *   la fenêtre (`READY_TEMP_C`) : « pneus dans la fenêtre, c'est le tour ». Une fois
 *   par relais, slicks seulement (l'appelant écarte les pneus pluie).
 */

/** Carcasse (°C) à partir de laquelle un slick est dans sa fenêtre. */
export const READY_TEMP_C = 70;
/** Sous cette température (°C), le pneu est retombé froid : l'annonce se réarme. */
const COLD_TEMP_C = 55;

export class LapCancelWatch {
  private lap = -1;
  private valid = false;
  private said = -1;

  reset(): void {
    this.lap = -1;
    this.valid = false;
    this.said = -1;
  }

  /** Vrai quand le tour en cours vient d'être annulé par le jeu. */
  update(lap: number, flag: number | undefined, inPits: boolean): boolean {
    if (flag == null) return false;
    if (lap !== this.lap) {
      this.lap = lap;
      this.valid = flag >= 2 && !inPits;
      return false;
    }
    if (inPits) {
      this.valid = false;
      return false;
    }
    if (flag >= 2) {
      this.valid = true;
      return false;
    }
    if (this.valid && this.said !== lap) {
      this.said = lap;
      this.valid = false;
      return true;
    }
    return false;
  }
}

export class TyresReadyWatch {
  private armed = false;

  reset(): void {
    this.armed = false;
  }

  /** `temps` : carcasse des quatre pneus (°C). Vrai quand ils arrivent dans la fenêtre. */
  update(temps: readonly number[], inPits: boolean): boolean {
    if (temps.length !== 4) return false;
    const min = Math.min(...temps);
    if (inPits || min < COLD_TEMP_C) {
      this.armed = true;
      return false;
    }
    if (this.armed && min >= READY_TEMP_C) {
      this.armed = false;
      return true;
    }
    return false;
  }
}

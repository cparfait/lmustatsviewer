/**
 * Moments du directeur de course de LMU 1.5 (module pur, horloge en paramètre).
 *
 * Le jeu les annonce lui-même en anglais (`RaceDirector.mas`, voir
 * docs/lmu-sounds/RACEDIRECTOR.md) ; l'ingénieur les redit dans la langue du
 * pilote :
 *  - préavis de full course yellow puis décompte (`yellow_flag_state` 1 =
 *    neutralisation en attente, avant la phase 6) ;
 *  - décompte avant le tour de formation (30 s, 10 s), d'après le temps restant
 *    dans la phase de jeu (pont REST, `timeRemainingInGamePhase`) quand le jeu le
 *    donne (sinon rien n'est dit) ;
 *  - piste glissante, puis mouillée (humidité moyenne de la trajectoire).
 */

/** Délai entre le préavis FCY et « trois, deux, un » (s) : le jeu compte 10 s. */
export const FCY_COUNT_AFTER_S = 7;

export type FcyEvent = "prep" | "count";

/**
 * Préavis FCY : un « prep » quand la neutralisation passe en attente pendant le
 * vert, puis un « count » `FCY_COUNT_AFTER_S` plus tard si elle est toujours en
 * attente (pas encore passée en phase 6, pas annulée).
 */
export class FcyPrepWatch {
  private since: number | null = null;
  private counted = false;

  reset() {
    this.since = null;
    this.counted = false;
  }

  update(nowS: number, phase: number, yellowState: number): FcyEvent | null {
    const pending = phase === 5 && yellowState === 1;
    if (!pending) {
      this.since = null;
      this.counted = false;
      return null;
    }
    if (this.since == null) {
      this.since = nowS;
      return "prep";
    }
    if (!this.counted && nowS - this.since >= FCY_COUNT_AFTER_S) {
      this.counted = true;
      return "count";
    }
    return null;
  }
}

export type StartEvent = "start30" | "start10";

/**
 * Décompte avant le tour de formation : grille (phase 2) avec un temps restant
 * connu. Chaque palier une fois par grille ; rien si le temps est inconnu (-1)
 * ou si l'app arrive déjà sous le palier (pas de « 30 secondes » à 4 s).
 */
export class StartCountdownWatch {
  private said = new Set<StartEvent>();
  private lastLeft: number | null = null;

  reset() {
    this.said.clear();
    this.lastLeft = null;
  }

  update(phase: number, timeLeftS: number | null | undefined): StartEvent | null {
    if (phase !== 2 || timeLeftS == null || !(timeLeftS > 0)) {
      if (phase !== 2) this.reset();
      return null;
    }
    const prev = this.lastLeft;
    this.lastLeft = timeLeftS;
    if (prev == null) return null;
    const cross = (mark: number) => prev > mark && timeLeftS <= mark && timeLeftS > mark - 5;
    for (const [ev, mark] of [
      ["start10", 10],
      ["start30", 30],
    ] as const) {
      if (!this.said.has(ev) && cross(mark)) {
        this.said.add(ev);
        return ev;
      }
    }
    return null;
  }
}

/** Seuils d'humidité moyenne de la trajectoire (0-1). */
export const SLIPPERY_WETNESS = 0.08;
export const WET_WETNESS = 0.35;

export type TrackGripEvent = "slippery" | "wet";

/**
 * Piste qui devient glissante puis mouillée : chaque palier une fois en montant,
 * réarmé quand l'humidité redescend sous la moitié du seuil. La première lecture
 * sert de référence (pas d'annonce en arrivant sur une piste déjà mouillée).
 */
export class TrackGripWatch {
  private level: 0 | 1 | 2 | null = null;

  reset() {
    this.level = null;
  }

  update(wetness: number): TrackGripEvent | null {
    const lvl: 0 | 1 | 2 = wetness >= WET_WETNESS ? 2 : wetness >= SLIPPERY_WETNESS ? 1 : 0;
    if (this.level == null) {
      this.level = lvl;
      return null;
    }
    if (lvl > this.level) {
      this.level = lvl;
      return lvl === 2 ? "wet" : "slippery";
    }
    // Hystérésis : on ne redescend que franchement sous le seuil.
    if (this.level === 2 && wetness < WET_WETNESS / 2) this.level = wetness >= SLIPPERY_WETNESS ? 1 : 0;
    else if (this.level === 1 && wetness < SLIPPERY_WETNESS / 2) this.level = 0;
    return null;
  }
}

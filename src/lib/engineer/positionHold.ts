/**
 * Place gagnée / perdue : n'annoncer qu'un changement **tenu** (module pur).
 *
 * Un roue dans roue fait osciller la position (gagnée, reperdue, regagnée) : sans
 * tenue, l'ingénieur enchaîne deux annonces contradictoires. Ici, une nouvelle
 * position n'est dite qu'une fois tenue `HOLD_S` s, ou au premier passage de secteur
 * qui suit ; si la position revient à la dernière annoncée avant, rien n'est dit.
 */

/** Tenue (s) d'une nouvelle position avant de l'annoncer. */
export const HOLD_S = 3;

export interface PositionChange {
  /** Dernière position annoncée (ou position de départ). */
  from: number;
  /** Nouvelle position, tenue. */
  to: number;
}

export class PositionHold {
  /** Position de référence (dernière dite, ou base posée par `sync`). */
  private base = 0;
  private cand = 0;
  private since = 0;
  private sector = -1;
  private candSector = -1;

  /** Nouvelle base, sans annonce (stands, grille, changement de périmètre). */
  sync(pos: number, sector = -1): void {
    if (pos > 0) this.base = pos;
    this.cand = 0;
    this.sector = sector;
  }

  /** Base courante (dernière position annoncée). */
  get announced(): number {
    return this.base;
  }

  /**
   * `pos` : position actuelle ; `nowS` : horloge (s) ; `sector` : secteur courant
   * (-1 = inconnu). Rend le changement à annoncer, une fois tenu.
   */
  update(pos: number, nowS: number, sector = -1): PositionChange | null {
    const sectorPassed = sector >= 0 && this.sector >= 0 && sector !== this.sector;
    this.sector = sector;
    if (pos <= 0) return null;
    if (this.base <= 0) {
      this.base = pos;
      return null;
    }
    if (pos === this.base) {
      // Revenu à la place annoncée avant la tenue : rien.
      this.cand = 0;
      return null;
    }
    if (pos !== this.cand) {
      this.cand = pos;
      this.since = nowS;
      this.candSector = sector;
      return null;
    }
    const crossed = sectorPassed && sector !== this.candSector;
    if (nowS - this.since >= HOLD_S || crossed) {
      const ch = { from: this.base, to: pos };
      this.base = pos;
      this.cand = 0;
      return ch;
    }
    return null;
  }
}

/**
 * Voiture hors d'état de se battre (module pur, horloge en paramètre).
 *
 * Après de gros dégâts, le pilote ramène la voiture au stand ou abandonne : les
 * voitures qui arrivent, le spotter, les écarts et les chronos ne servent plus et
 * couvrent l'essentiel (stands, dégâts, drapeaux, pénalités). Demande de Cris
 * (2026-12-08) : « après des dégâts importants, on ne peut plus rouler ».
 *
 * Entrée dans l'état :
 *  - une roue arrachée ;
 *  - ou des dégâts de carrosserie au moins `HEAVY_DAMAGE` (somme des zones, 0-100) ;
 *  - ou un gros choc suivi d'une voiture qui se traîne : dégâts au moins
 *    `CRAWL_MIN_DAMAGE`, puis vitesse sous `CRAWL_KMH` pendant `CRAWL_S`, comptés
 *    **après** le choc, dans les `AFTER_CRASH_S` qui le suivent. Un petit choc
 *    (deux zones à peine marquées, 12,5) suivi d'un virage lent ou d'un tête-à-queue
 *    ne suffit pas (retour de Cris, 2026-12-10).
 * Sortie : dégâts réparés au stand (sous `REPAIRED_DAMAGE`, aucune roue arrachée),
 * ou la voiture roule de nouveau vite (au-dessus de `FAST_KMH` pendant `FAST_S`).
 */

/** Dégâts (somme des zones, 0-100) à partir desquels la voiture est hors course. */
export const HEAVY_DAMAGE = 45;
/** Dégâts sous lesquels la voiture est réparée. */
export const REPAIRED_DAMAGE = 10;
/** Dégâts minimum pour qu'une voiture qui se traîne après un choc soit hors course. */
export const CRAWL_MIN_DAMAGE = 25;
/** Fenêtre après un gros choc où une voiture qui se traîne est hors course (s). */
export const AFTER_CRASH_S = 90;
/** « Se traîne » : vitesse moyenne sous ce seuil (km/h)… */
export const CRAWL_KMH = 60;
/** … pendant au moins ce délai (s). */
export const CRAWL_S = 10;
/** Retour à la normale : au-dessus de ce seuil (km/h)… */
export const FAST_KMH = 140;
/** … pendant au moins ce délai (s). */
export const FAST_S = 20;

export interface CrippleInput {
  nowS: number;
  /** Dégâts de carrosserie (0-100). */
  damage: number;
  /** Une roue arrachée. */
  wheelOff: boolean;
  speedKmh: number;
  inPits: boolean;
}

/** Ce qui a fait entrer la voiture dans l'état (journal). */
export type CrippleReason = "wheel" | "damage" | "crawl";

export class CrippleWatch {
  private crippled = false;
  /** Raison de la dernière entrée dans l'état. */
  reason: CrippleReason | null = null;
  private crashAt = -Infinity;
  private slowSince: number | null = null;
  private fastSince: number | null = null;
  /** Dégâts au moment où la voiture a prouvé qu'elle roule encore : seuil des dégâts relevé. */
  private toleratedDamage = 0;

  reset(): void {
    this.toleratedDamage = 0;
    this.crippled = false;
    this.crashAt = -Infinity;
    this.slowSince = null;
    this.fastSince = null;
  }

  /** Gros choc constaté par l'ingénieur (`mech:damage`). */
  noteCrash(nowS: number): void {
    this.crashAt = nowS;
  }

  get active(): boolean {
    return this.crippled;
  }

  /** Renvoie `true` à l'entrée dans l'état (une fois), sinon `false`. */
  update(i: CrippleInput): boolean {
    // Vitesse soutenue : se traîner / rouler vite depuis quand ?
    if (!i.inPits && i.speedKmh < CRAWL_KMH) this.slowSince ??= i.nowS;
    else this.slowSince = null;
    if (i.speedKmh > FAST_KMH) this.fastSince ??= i.nowS;
    else this.fastSince = null;

    if (this.crippled) {
      const repaired = i.damage < REPAIRED_DAMAGE && !i.wheelOff;
      const fast = this.fastSince != null && i.nowS - this.fastSince >= FAST_S;
      if (i.inPits && repaired) {
        this.crippled = false;
        this.crashAt = -Infinity;
        this.toleratedDamage = 0;
      } else if (fast && !i.wheelOff) {
        // Abîmée mais elle roule : on ne rebascule que sur de nouveaux dégâts.
        this.crippled = false;
        this.crashAt = -Infinity;
        this.toleratedDamage = i.damage;
      }
      return false;
    }
    // Le ralenti ne compte qu'après le choc (un virage lent juste avant ne compte pas).
    const slowFrom = this.slowSince == null ? null : Math.max(this.slowSince, this.crashAt);
    const crawling =
      i.damage >= CRAWL_MIN_DAMAGE &&
      i.nowS - this.crashAt <= AFTER_CRASH_S &&
      slowFrom != null &&
      i.nowS - slowFrom >= CRAWL_S;
    if (i.inPits && i.damage < REPAIRED_DAMAGE) this.toleratedDamage = 0;
    const heavy = i.damage >= Math.max(HEAVY_DAMAGE, this.toleratedDamage + REPAIRED_DAMAGE);
    if (i.wheelOff || heavy || crawling) {
      this.crippled = true;
      this.reason = i.wheelOff ? "wheel" : heavy ? "damage" : "crawl";
      return true;
    }
    return false;
  }
}

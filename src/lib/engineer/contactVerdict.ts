import { AERO_CLEAR } from "@/lib/lmuRest";
/**
 * Verdict après un contact (module pur, horloge en paramètre).
 *
 * L'ingénieur ne parlait des dégâts que s'ils étaient gros, ou si le pilote répondait à
 * « ça va ? ». Ici, quelques secondes après un contact du joueur, on compare la voiture à
 * son état d'avant : rien de neuf, dégâts légers, ou dégâts sérieux pas encore annoncés.
 *
 * « Rien de cassé » n'est dit que si le jeu a donné suspension et aéro **après** le
 * contact (l'écran des stands est relu toutes les deux secondes) ; sans cette donnée,
 * rien n'est dit. Une alerte déjà passée (crevaison, gros dégâts…) vaut verdict.
 */

/** Attente (s) après le dernier contact : le jeu met à jour ses données de dégâts. */
export const VERDICT_WAIT_S = 5;
/** Au-delà (s), sans donnée fraîche, on renonce. */
export const VERDICT_MAX_S = 12;
/** Silence (s) entre deux verdicts « rien de cassé » (peloton serré). */
export const VERDICT_COOLDOWN_S = 30;
/** Carrosserie : hausse minimale (points, 0-100) ; un cran d'une zone vaut 6,25. */
export const DENT_MIN = 1;
/** Aéro : hausse minimale (échelle du jeu). */
export const AERO_MIN = 0.02;
/**
 * Aéro sérieusement touchée : le même seuil de niveau que la phrase radio (`AERO_CLEAR`).
 * Une hausse de 0,1 donnait « contact sérieux » puis « aéro légèrement touchée » (audit I-8).
 */
export const AERO_HEAVY = AERO_CLEAR;

export interface DamageState {
  /** Carrosserie (0-100, mémoire partagée). */
  dent: number;
  /** Roues à la suspension touchée ; null si inconnu. */
  suspension: number[] | null;
  /** Dégâts aéro (échelle du jeu, 0 = intact) ; null si inconnu. */
  aero: number | null;
  /** Roues crevées ou perdues. */
  wheels: number;
  /** Âge (s) de la lecture du jeu pour suspension et aéro ; null si inconnu. */
  ageS: number | null;
}

/** `noMore` : rien de neuf sur une voiture déjà abîmée. */
export type Verdict = "none" | "noMore" | "light" | "heavy";

const touched = (s: DamageState) => s.dent >= DENT_MIN || (s.suspension?.length ?? 0) > 0 || (s.aero ?? 0) >= AERO_MIN || s.wheels > 0;

export class ContactVerdict {
  /** Dernier état connu hors contact en cours. */
  private last: DamageState | null = null;
  private before: DamageState | null = null;
  private firstAt = 0;
  private at = 0;
  private alerted = false;
  private saidAt = -Infinity;

  reset(): void {
    this.last = null;
    this.before = null;
    this.alerted = false;
    this.saidAt = -Infinity;
  }

  /** Contact du joueur (flux du jeu). Plusieurs touchettes de suite : un seul verdict. */
  note(nowS: number): void {
    if (!this.last) return;
    if (!this.before) {
      this.before = this.last;
      this.firstAt = nowS;
      this.alerted = false;
    }
    this.at = nowS;
  }

  /** Une alerte de dégâts vient d'être dite. */
  noteAlert(): void {
    if (this.before) this.alerted = true;
  }

  update(nowS: number, s: DamageState, inPits: boolean): Verdict | null {
    if (inPits) {
      this.before = null;
      this.last = s;
      return null;
    }
    // Carrosserie marquée sans contact dans le flux (mur, flux absent) : c'en est un.
    if (!this.before && this.last && s.dent - this.last.dent >= DENT_MIN) this.note(nowS);
    const b = this.before;
    if (!b) {
      // Donnée du jeu absente un instant : on garde la dernière connue.
      this.last = { ...s, suspension: s.suspension ?? this.last?.suspension ?? null, aero: s.aero ?? this.last?.aero ?? null };
      return null;
    }
    const since = nowS - this.at;
    if (since < VERDICT_WAIT_S && nowS - this.firstAt < VERDICT_MAX_S) return null;
    const known = s.suspension != null && s.aero != null && s.ageS != null && s.ageS < since - 1;
    const newSusp = (s.suspension ?? []).filter((i) => !(b.suspension ?? []).includes(i)).length;
    const aeroUp = s.aero != null && b.aero != null ? s.aero - b.aero : 0;
    const dentUp = s.dent - b.dent;
    const heavy = s.wheels > b.wheels || newSusp > 0 || (aeroUp >= AERO_MIN && (s.aero ?? 0) >= AERO_HEAVY) || dentUp > 10;
    const light = dentUp >= DENT_MIN || aeroUp >= AERO_MIN;
    if (!heavy && !light && !known && nowS - this.firstAt < VERDICT_MAX_S) return null;
    const alerted = this.alerted;
    this.before = null;
    this.last = s;
    if (alerted) return null;
    if (heavy || light) {
      this.saidAt = nowS;
      return heavy ? "heavy" : "light";
    }
    // Suspension ou aéro inconnues avant le contact : impossible de dire que rien n'a bougé.
    if (!known || b.suspension == null || b.aero == null || nowS - this.saidAt < VERDICT_COOLDOWN_S) return null;
    this.saidAt = nowS;
    return touched(b) ? "noMore" : "none";
  }
}

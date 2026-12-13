/**
 * Garde-fous du bouton radio (module pur).
 *
 *  - **Appui accidentel** : relâché en moins de `ACCIDENTAL_MS`, l'appui est abandonné
 *    en silence (avant : « pas compris » à chaque effleurement du bouton).
 *  - **Micro muet** : deux appuis d'au moins `MUTE_MIN_S` de suite qui ne contiennent
 *    que du silence numérique (pic nul) → l'ingénieur le dit UNE fois à la radio (un
 *    toast ne se voit pas en course). Un appui où le micro capte quelque chose réarme.
 *  - **Écoute en panne** : deux échecs de reconnaissance de suite → dit une fois à la
 *    radio ; une reconnaissance réussie réarme.
 */

export const ACCIDENTAL_MS = 250;
export const MUTE_MIN_S = 1;
export const MUTE_PRESSES = 2;
export const FAIL_PRESSES = 2;

export class PttGuard {
  private silent = 0;
  private failed = 0;
  private muteSaid = false;
  private failSaid = false;

  /** Appui trop court pour être volontaire. */
  static accidental(pressMs: number): boolean {
    return pressMs >= 0 && pressMs < ACCIDENTAL_MS;
  }

  /** Capture lue : vrai s'il faut dire « micro muet » maintenant. */
  capture(peak: number | null | undefined, seconds: number | null | undefined): boolean {
    this.failed = 0;
    this.failSaid = false;
    if (peak == null || seconds == null) return false;
    if (peak > 0) {
      this.silent = 0;
      this.muteSaid = false;
      return false;
    }
    if (seconds < MUTE_MIN_S) return false;
    this.silent += 1;
    if (this.silent >= MUTE_PRESSES && !this.muteSaid) {
      this.muteSaid = true;
      return true;
    }
    return false;
  }

  /** Reconnaissance en échec : vrai s'il faut dire « écoute en panne » maintenant. */
  failure(): boolean {
    this.failed += 1;
    if (this.failed >= FAIL_PRESSES && !this.failSaid) {
      this.failSaid = true;
      return true;
    }
    return false;
  }
}

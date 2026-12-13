/**
 * Relais pilote (module pur) : la voiture du joueur change de pilote.
 *
 * Source : le SteamID de la voiture du joueur (mémoire native LMU, `steam_id`).
 * Le nom du pilote ne suffit pas : le jeu le garde parfois après un relais.
 * On n'annonce qu'un vrai changement entre deux identifiants connus, jamais la
 * première valeur vue, ni une valeur qui disparaît (lecture ratée, stand).
 */

export interface DriverSwapEvent {
  /** Nom du pilote désormais au volant (peut être vide si le jeu ne le dit pas). */
  driver: string;
  /** C'est le joueur de l'app qui reprend le volant (pas « relais : <son nom> »). */
  self: boolean;
}

/**
 * Le joueur de l'app conduit lui-même (champ `control` du jeu) : faux pour une IA
 * locale (1), un coéquipier en relais (2) ou un replay (3). Inconnu → vrai.
 */
export function playerAtWheel(control: number | null | undefined): boolean {
  return control == null || control === 0 || control === -1;
}

export class DriverSwapTracker {
  private steam = "";
  private slot: number | null = null;

  reset() {
    this.steam = "";
    this.slot = null;
  }

  update(
    slot: number | null | undefined,
    steamId: string | null | undefined,
    driver: string,
    control?: number | null,
  ): DriverSwapEvent | null {
    if (slot == null || !steamId) return null;
    // Autre voiture (nouvelle séance, changement de voiture) : on repart de zéro.
    if (slot !== this.slot) {
      this.slot = slot;
      this.steam = steamId;
      return null;
    }
    if (steamId === this.steam) return null;
    this.steam = steamId;
    return { driver, self: control === 0 };
  }
}

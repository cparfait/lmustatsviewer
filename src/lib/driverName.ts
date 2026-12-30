/**
 * Nom du pilote (décision du mainteneur, 2026-12-04) :
 * - à l'écrit (Coach IA) : le prénom s'il est saisi, sinon le nom de joueur ;
 * - à l'oral (ingénieur radio) : la prononciation si elle est saisie, sinon le
 *   prénom, sinon le nom de joueur.
 * Réglages : `radioDriverName` (prénom), `radioDriverPhonetic` (prononciation,
 * pour une voix qui écorche le prénom), `playerName` (nom en jeu).
 */

/** Nom écrit dans les textes du Coach IA. */
export function writtenDriverName(name: string, playerName: string): string {
  return name.trim() || playerName.trim();
}

/** Nom tel que la voix doit le dire. */
export function spokenDriverName(name: string, phonetic: string, playerName: string): string {
  return phonetic.trim() || name.trim() || playerName.trim();
}

/** Même pilote : nom complet (deux « Alex » d'une même course ne sont pas le joueur). */
export function samePilot(name: string | null | undefined, playerName: string): boolean {
  const me = playerName.trim();
  return me !== "" && name?.trim() === me;
}

/** Prénom proposé à partir du nom de joueur (« Cris Tof » → « Cris »). */
export function firstNameFrom(playerName: string): string {
  return playerName.trim().split(/\s+/)[0]?.slice(0, 40) ?? "";
}

/**
 * Prénom au démarrage : celui du joueur s'il a déjà été saisi (même vidé exprès), sinon le
 * premier mot du nom trouvé dans le jeu. `saved` : `undefined` = jamais enregistré.
 */
export function startFirstName(saved: string | undefined, playerName: string): string {
  return saved ?? firstNameFrom(playerName);
}

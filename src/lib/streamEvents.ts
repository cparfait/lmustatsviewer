/**
 * Événements du flux d'un fichier de résultats : à qui appartient une ligne
 * (module pur). Le jeu écrit le nom du pilote en tête de ligne :
 *
 *   `Cris Tof received Drive Thru penalty, 0s, 0laps for "Speeding". Result: …`
 *   `Cris Tof served 1st Drive Thru penalty, result: …`
 *   `Cris Tof finished before serving penalty, added 25 seconds to totalET`
 *   `Cris Tof(0) reported contact (1375.90) with Immovable`
 *   `Autre Pilote(3) reported contact (812.40) with another vehicle Cris Tof(0)`
 *
 * Chercher le nom n'importe où dans la ligne attribuait à « Tom » les lignes de
 * « Tommy » ou de « Tom Smith ».
 */

const PENALTY_VERB = /^(received|served|finished before) /;

/** Ligne `Penalty` qui concerne ce pilote. */
export function isPenaltyOf(text: string, driver: string): boolean {
  const name = driver.trim();
  const line = text.trimStart();
  if (!name || !line.startsWith(`${name} `)) return false;
  return PENALTY_VERB.test(line.slice(name.length + 1));
}

/** Ligne `Incident` où ce pilote est impliqué (il la signale, ou il est l'autre voiture). */
export function isContactOf(text: string, driver: string): boolean {
  const name = driver.trim();
  if (!name) return false;
  const line = text.trimStart();
  return line.startsWith(`${name}(`) || line.includes(` with another vehicle ${name}(`);
}

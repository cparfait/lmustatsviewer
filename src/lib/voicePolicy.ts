/**
 * Règles pures du micro et de la voix (testées par `mic.suite.ts`) : quand ouvrir
 * le micro permanent, quand prendre les raccourcis globaux, quand prévenir le
 * pilote, quand réclamer une voix à télécharger.
 */

import { latinize } from "@/lib/latinize";

/**
 * Le micro permanent (moteur natif) ne s'ouvre que pour une fonction vocale
 * active : annonces vocales allumées (interrupteur global de l'ingénieur et du
 * coach) ET « Micro prêt » ou mot déclencheur. Sinon le micro reste fermé :
 * push-to-talk, dictée du coach IA et test des commandes l'ouvrent à la demande.
 */
export function micEngineWanted(s: { voice: boolean; micReady: boolean; wakeOn: boolean }): boolean {
  return s.voice && (s.micReady || s.wakeOn);
}

/**
 * Micro de casque Bluetooth en profil « mains libres » (HFP) : l'ouvrir en permanence
 * bascule tout le casque en mono dégradé (son du jeu compris) pendant toute la course.
 * Pour ces micros, l'écoute ne s'ouvre qu'à l'appui, même avec « micro prêt » coché.
 */
export function isHandsFreeMic(name: string | null | undefined): boolean {
  const n = (name ?? "").trim();
  return /hands-?free|mains libres|freisprech|manos libres|vivavoce|m[aã]os livres|\bhfp\b|ag audio|headset earphone/i.test(n) || /^(casque|headset) \(/i.test(n);
}

/**
 * Raccourcis globaux du push-to-talk : pris seulement si la voix sert. Une voix
 * allumée plus tôt dans la session les conserve : « coupe la radio » dit à la
 * touche doit pouvoir être suivi de « active le son » à la même touche.
 */
export function pttKeysWanted(voiceOn: boolean, voiceOnEarlier: boolean): boolean {
  return voiceOn || voiceOnEarlier;
}

/** Laisse passer un message une seule fois par clé, jusqu'au prochain `reset`. */
export function createOnceGate() {
  let last: string | null = null;
  return {
    pass(key: string): boolean {
      if (last === key) return false;
      last = key;
      return true;
    },
    reset() {
      last = null;
    },
  };
}

/**
 * La capture navigateur est-elle retombée sur un autre micro que celui choisi ?
 * `foundId` : micro choisi retrouvé parmi les entrées ; `openedId` : micro du flux
 * réellement ouvert (inconnu = pas de preuve de repli).
 */
export function micFellBack(wanted: string, foundId: string | null, openedId: string | undefined): boolean {
  if (!wanted.trim()) return false;
  if (!foundId) return true;
  return !!openedId && openedId !== foundId;
}

/**
 * Voix à proposer dans le bandeau « voix manquante » : aucune tant qu'une voix de
 * la langue est installée (n'importe laquelle : le moteur s'en sert, cf.
 * `resolve_model`) ; sinon la voix par défaut.
 */
export function missingVoiceRow<T extends { is_default: boolean; installed: boolean }>(rows: T[]): T | null {
  if (rows.some((a) => a.installed)) return null;
  return rows.find((a) => a.is_default) ?? rows[0] ?? null;
}

/** Hésitations seules : un appui suivi d'un « euh » ne doit rien déclencher. */
const FILLERS = new Set([
  "euh", "heu", "hum", "hmm", "mmh", "mm", "ah", "oh", "eh", "bah", "ben", "pff",
  "uh", "um", "uhm", "er", "erm", "ehm", "ahm", "mh",
]);

/**
 * Phrases que la dictée invente sur un silence ou un bruit (apprises sur des
 * sous-titres de vidéos). Rejetées seulement quand elles sont toute la phrase.
 */
const PHANTOMS = [
  "merci d avoir regarde", "merci de nous avoir regarde", "merci de votre attention",
  "abonnez vous", "sous titrage", "sous titres realises par", "sous titres par",
  "thanks for watching", "thank you for watching", "please subscribe", "subscribe",
  "subtitles by", "amara org",
  "gracias por ver", "suscribete", "subtitulos por",
  "vielen dank furs zuschauen", "danke furs zuschauen", "untertitel",
  "grazie per la visione", "iscriviti", "sottotitoli",
  "obrigado por assistir", "inscreva se", "legendas",
  ...["спасибо за просмотр", "продолжение следует", "субтитры", "подписывайтесь"].map(latinize),
  "dziekuje za ogladanie", "dziekuje za uwage", "napisy",
  "bedankt voor het kijken", "ondertiteling",
];

/** Le cyrillique passe en lettres latines : effacé, il faisait jeter toute phrase en russe. */
function plain(s: string): string {
  return latinize(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Dictée à jeter : vide, hésitations seules, ou phrase fantôme de la dictée
 * (« merci d'avoir regardé »…). Une vraie phrase qui en contient une reste valable.
 */
export function isJunkTranscript(text: string): boolean {
  const p = plain(text);
  if (!p) return true;
  const words = p.split(" ").filter((w) => !FILLERS.has(w));
  if (words.length === 0) return true;
  const rest = words.join(" ");
  return PHANTOMS.some((ph) => rest === ph || rest.startsWith(`${ph} `) && rest.split(" ").length <= ph.split(" ").length + 3);
}

/**
 * Voix off de la visite guidée (`GuidedTour`).
 *
 * Point d'entrée unique de la narration : la visite n'appelle que `narrate` et
 * `stopNarration`. Voix : celle du paquet de voix préparée (Cartesia) quand il est
 * installé et contient le texte de l'étape (`packOnly`, généré par
 * `scripts/voice-pack`), sinon la voix locale de l'ingénieur (Piper, ou la voix
 * système). Jamais le réseau.
 *
 * Préférence « voix de la visite » : confort propre au poste, gardée dans le
 * `localStorage` (lecture/écriture protégées : stockage indisponible → voix active).
 */

import { announce, cancelSpeech } from "@/lib/voice";

const STORAGE_KEY = "lmusv.tour.voice";

export function tourVoiceEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setTourVoiceEnabled(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    /* stockage indisponible : préférence non retenue, sans conséquence */
  }
  if (!on) stopNarration();
}

/** Lit le texte d'une étape ; coupe la phrase précédente s'il y en a une. */
export function narrate(text: string, lang: string): void {
  if (!text) return;
  announce(text, lang, undefined, { packOnly: true });
}

/** Coupe la narration en cours (fermeture de la visite, voix coupée). */
export function stopNarration(): void {
  cancelSpeech();
}

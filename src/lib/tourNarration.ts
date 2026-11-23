/**
 * Voix off de la visite guidée (`GuidedTour`).
 *
 * Point d'entrée unique de la narration : la visite n'appelle que `narrate` et
 * `stopNarration`. Moteur actuel : la voix locale de l'ingénieur (Piper, ou la
 * voix système si Piper n'est pas installé), via `previewVoice(…, { localOnly })`,
 * comme le bouton « Tester » de la Config. Pour passer à une autre voix (Cartesia,
 * fichiers audio générés d'avance), seul ce module change.
 *
 * Préférence « voix de la visite » : confort propre au poste, gardée dans le
 * `localStorage` (lecture/écriture protégées : stockage indisponible → voix active).
 */

import { cancelSpeech, previewVoice } from "@/lib/voice";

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
  previewVoice(text, lang, { localOnly: true });
}

/** Coupe la narration en cours (fermeture de la visite, voix coupée). */
export function stopNarration(): void {
  cancelSpeech();
}

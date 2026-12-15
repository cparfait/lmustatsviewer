/**
 * Voix off de la visite guidée (`GuidedTour`).
 *
 * La visite utilise les pistes Cartesia embarquées avec les réglages audio de
 * l'ingénieur. Le paquet installé puis la synthèse locale assurent le repli.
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

/**
 * « Le Mans Ultimate » en français : « leu man » et « Ultimate » à l'anglaise, la graphie choisie
 * à l'écoute pour les voix locales (`localPronunciation`), reprise pour les pistes Cartesia.
 */
export function sayGameName(text: string, lang: string): string {
  if (lang.slice(0, 2).toLowerCase() !== "fr") return text;
  return text.replace(/\b(?:Le Mans Ultimate|Leuman ultimète|Leu ment ultimète)\b/gi, "Leu Mant ultimeïte");
}

/** Graphies réservées à la narration française. */
export function tourPronunciation(text: string, lang: string): string {
  if (lang.slice(0, 2).toLowerCase() !== "fr") return text;
  return sayGameName(text, lang)
    .replace(/\b(setup)s\b/gi, "$1")
    .replace(/\b([Oo])(?:verlays?|veurlaid)\b/g, "$1veurlé");
}

/** Lit l'étape sur la sortie radio et coupe la phrase précédente. */
export function narrate(text: string, lang: string, recordedAudio?: AudioBuffer): void {
  if (!text) return;
  announce(tourPronunciation(text, lang), lang, undefined, { localOnly: true, recordedAudio });
}

/** Coupe la narration en cours (fermeture de la visite, voix coupée). */
export function stopNarration(): void {
  cancelSpeech();
}

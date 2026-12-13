/**
 * Mots de liaison de la synthèse vocale, par langue (module pur) : partagés par
 * la normalisation de `voice.ts` (« 0.5 » → « 0 virgule 5 ») et par l'assemblage
 * des annonces chiffrées (`cloudVoiceSegments.ts`), qui doivent dire la même chose.
 */

export interface TtsWords {
  decimal: string;
  /** Séparateur d'un numéro de version (« 1.4.2 » → « 1 point 4 point 2 »), jamais « virgule ». */
  point: string;
  seconds: string;
  kmh: string;
  plus: string;
  minus: string;
  degrees: string;
  percent: string;
}

export const TTS_WORDS: Record<string, TtsWords> = {
  fr: { point: "point", decimal: "virgule", seconds: "secondes", kmh: "kilomètres heure", plus: "plus", minus: "moins", degrees: "degrés", percent: "pour cent" },
  en: { point: "point", decimal: "point", seconds: "seconds", kmh: "kilometers per hour", plus: "plus", minus: "minus", degrees: "degrees", percent: "percent" },
  es: { point: "punto", decimal: "coma", seconds: "segundos", kmh: "kilómetros por hora", plus: "más", minus: "menos", degrees: "grados", percent: "por ciento" },
  de: { point: "Punkt", decimal: "Komma", seconds: "Sekunden", kmh: "Kilometer pro Stunde", plus: "plus", minus: "minus", degrees: "Grad", percent: "Prozent" },
  it: { point: "punto", decimal: "virgola", seconds: "secondi", kmh: "chilometri orari", plus: "più", minus: "meno", degrees: "gradi", percent: "per cento" },
  pt: { point: "ponto", decimal: "vírgula", seconds: "segundos", kmh: "quilômetros por hora", plus: "mais", minus: "menos", degrees: "graus", percent: "por cento" },
};

/** Mots de liaison de `lang` (code 2 lettres ou BCP-47), anglais par défaut. */
export function ttsWords(lang: string): TtsWords {
  return TTS_WORDS[(lang || "en").slice(0, 2).toLowerCase()] ?? TTS_WORDS.en;
}

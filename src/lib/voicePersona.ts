/**
 * Voix de l'ingénieur sur le PC (D-60) : Derek, ou **Nina**, voix féminine entraînée comme
 * Derek à partir d'une voix Cartesia, dans toutes les langues de l'app (portugais du Portugal
 * et du Brésil compris). Dans une langue sans Nina, Derek parle quel que soit le choix.
 * Enregistré dans la config (`voice_persona`).
 *
 * Chaque voix a son cache et ses phrases préparées (`tts_piper/<voix>/`, `piper_pack/<voix>/`) :
 * changer de voix ne mélange rien.
 */
import { useSyncExternalStore } from "react";
import i18n from "i18next";
import { config } from "@/lib/api";
import { dictLang } from "@/i18n/dicts";

export type VoicePersona = "derek" | "nina";

/**
 * Voix Piper de Nina par langue (code à 2 lettres, `pt-PT` pour le Portugal), au catalogue
 * `TTS_VOICES` (`assets.rs`).
 */
const NINA_VOICES: Record<string, string> = {
  fr: "fr_FR-nina",
  en: "en_US-nina",
  es: "es_ES-nina",
  de: "de_DE-nina",
  it: "it_IT-nina",
  pt: "pt_BR-nina",
  "pt-PT": "pt_PT-nina",
  ru: "ru_RU-nina",
  pl: "pl_PL-nina",
  nl: "nl_NL-nina",
};

let persona: VoicePersona = "derek";
const listeners = new Set<() => void>();

/**
 * Clé de `NINA_VOICES`. Portugais : la variante vient du code complet (« pt-PT ») ou, pour
 * le code nu « pt » de la couche voix, de la langue de l'app (comme `ptPortugal`, `voice.ts`).
 */
const langKey = (lang: string) => {
  const key = (lang || "en").slice(0, 2).toLowerCase();
  if (key !== "pt") return key;
  return dictLang(lang.length > 2 ? lang : (i18n.language ?? "")) === "pt-PT" ? "pt-PT" : "pt";
};

/** Charge le choix enregistré (inconnu : Derek). */
export function initVoicePersona(raw?: string | null): void {
  persona = raw === "nina" ? "nina" : "derek";
  listeners.forEach((f) => f());
}

export function voicePersona(): VoicePersona {
  return persona;
}

export async function setVoicePersona(p: VoicePersona): Promise<void> {
  if (p === persona) return;
  persona = p;
  listeners.forEach((f) => f());
  await config.set("voice_persona", p);
}

export function subscribeVoicePersona(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function useVoicePersona(): VoicePersona {
  return useSyncExternalStore(subscribeVoicePersona, voicePersona);
}

/** Vrai si Nina parle cette langue. */
export function ninaSpeaks(lang: string): boolean {
  return langKey(lang) in NINA_VOICES;
}

/** Voix de Nina dans la langue, qu'elle soit choisie ou non. */
export function ninaVoiceFor(lang: string): string | undefined {
  return NINA_VOICES[langKey(lang)];
}

/** Voix de Nina pour la langue si elle est choisie et existe, sinon rien (voix de la langue). */
export function personaVoiceId(lang: string): string | undefined {
  return persona === "nina" ? NINA_VOICES[langKey(lang)] : undefined;
}

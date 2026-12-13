/**
 * Voix de l'ingénieur sur le PC (D-60) : Derek, ou **Nina**, voix féminine entraînée comme
 * Derek à partir d'une voix Cartesia. Nina existe en français et en anglais ; ailleurs, Derek
 * parle quel que soit le choix. Enregistré dans la config (`voice_persona`).
 *
 * Chaque voix a son cache et ses phrases préparées (`tts_piper/<voix>/`, `piper_pack/<voix>/`) :
 * changer de voix ne mélange rien.
 */
import { useSyncExternalStore } from "react";
import { config } from "@/lib/api";

export type VoicePersona = "derek" | "nina";

/** Voix Piper de Nina par langue (code à 2 lettres), au catalogue `TTS_VOICES` (`assets.rs`). */
const NINA_VOICES: Record<string, string> = {
  fr: "fr_FR-nina",
  en: "en_US-nina",
};

let persona: VoicePersona = "derek";
const listeners = new Set<() => void>();

const langKey = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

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

/** Voix de l'ingénieur choisie dans Config › Audio / Voix (`VoiceChooser`), d'après les réglages enregistrés. */
import { useSyncExternalStore } from "react";
import i18n from "i18next";
import { cloudVoiceSnapshot, subscribeCloudVoice } from "@/lib/cloudVoice";
import { ninaSpeaks, useVoicePersona } from "@/lib/voicePersona";

/**
 * `pc` : Derek, voix Piper entraînée (D-58) ; `nina` : Nina, voix féminine sur le PC, dans
 * les langues où elle existe (D-60) ; `online` : Allan, voix en ligne du joueur.
 */
export type VoiceChoice = "pc" | "nina" | "online";

/** Voix choisie : Allan si la voix en ligne est activée, sinon Nina ou Derek. */
export function useVoiceChoice(): { choice: VoiceChoice } {
  const cloud = useSyncExternalStore(subscribeCloudVoice, cloudVoiceSnapshot);
  const persona = useVoicePersona();
  if (cloud.settings.enabled) return { choice: "online" };
  return { choice: persona === "nina" && ninaSpeaks(i18n.language || "en") ? "nina" : "pc" };
}

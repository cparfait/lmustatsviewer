/**
 * Prénoms des deux voix de l'ingénieur, les mêmes dans toutes les langues (D-58) :
 * - **Derek** : notre voix Piper entraînée sur Derek, sur le PC (Felipe au Brésil, Tiago au
 *   Portugal pour la voix elle-même) ; elle dit aussi tout ce que la voix en ligne ne dit pas ;
 * - **Nina** : voix féminine sur le PC, à la place de Derek, là où elle existe (D-60) ;
 * - **Allan** : la voix en ligne, avec la clé du joueur.
 */
import type { VoiceChoice } from "@/lib/useVoiceChoice";

export const VOICE_NAMES: Record<VoiceChoice, string> = {
  pc: "Derek",
  nina: "Nina",
  online: "Allan",
};

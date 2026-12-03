/**
 * Prénoms des trois voix de l'ingénieur (décision de Cris, 2026-12-03) : des pilotes
 * connus (Bell, Pescarolo, McNish : légendes du Mans), les mêmes dans toutes les langues. Simple nom
 * d'affichage : la voix réellement utilisée ne change pas (FR ordinateur = Piper UPMC
 * « Pierre », naturelle = paquet Cartesia, en ligne = voix choisie chez le fournisseur).
 */
import type { VoiceChoice } from "@/lib/useVoiceChoice";

export const VOICE_NAMES: Record<VoiceChoice, string> = {
  natural: "Derek",
  pc: "Henri",
  online: "Allan",
};

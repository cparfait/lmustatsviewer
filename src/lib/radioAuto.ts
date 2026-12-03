/**
 * Profil d'annonces « Auto » (module pur) : à chaque séance, l'ingénieur prend le profil
 * qui va avec la course qu'on fait, sans toucher aux réglages enregistrés.
 *  - **en ligne** si la partie est en ligne (`game_mode` 2 = client, 3 = serveur et client) ;
 *  - **endurance** si la séance dure plus d'une heure (`end_et`, courses au temps) ;
 *  - **course courte** sinon (et tant que la séance n'est pas connue).
 * Seules les familles d'annonces du profil changent (`RACE_PROFILES[kind].extras`) ; le
 * reste suit les réglages du joueur.
 */
import type { LiveSession } from "@/lib/api";
import { RACE_PROFILES, type RaceKind, type RadioExtra, type RadioPreset } from "@/lib/radioSettings";

/** Au-delà de cette durée de séance (s), profil endurance. */
export const ENDURANCE_MIN_S = 3600;

type SessionInfo = Pick<LiveSession, "end_et"> & Partial<Pick<LiveSession, "game_mode">>;

export function raceKindOf(session: SessionInfo | null | undefined): RaceKind {
  if (!session) return "sprint";
  if (session.game_mode === 2 || session.game_mode === 3) return "online";
  if (Number.isFinite(session.end_et) && session.end_et > ENDURANCE_MIN_S) return "endurance";
  return "sprint";
}

/** Familles d'annonces effectives : en « Auto », celles du profil de la séance par-dessus les réglages. */
export function effectiveExtras(
  preset: RadioPreset,
  stored: Record<RadioExtra, boolean>,
  session: SessionInfo | null | undefined,
): Record<RadioExtra, boolean> {
  if (preset !== "auto") return stored;
  return { ...stored, ...RACE_PROFILES[raceKindOf(session)].extras } as Record<RadioExtra, boolean>;
}

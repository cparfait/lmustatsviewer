/**
 * Commandes comprises **seulement en langage libre** (routeur `router.ts`), sans
 * phrase dans la grammaire fermée de `spotterCommands.ts`. Affichées en lecture
 * seule sous la liste éditable de la modale des commandes, pour que le pilote
 * sache tout ce que l'ingénieur comprend.
 *
 * Libellé et exemples vivent dans l'i18n : `config.spotterFree<Key>` et
 * `config.spotterFree<Key>Ex` (exemples séparés par « | »). La suite de tests
 * `freeCommands.suite.ts` passe chaque exemple dans `route()` et vérifie qu'il
 * tombe sur une des intentions de la ligne : un exemple affiché est un exemple
 * compris.
 */

import type { AnswerIntent } from "@/lib/engineer/router";
import { PIT_CMDS } from "@/lib/engineer/pitVoice";

export interface FreeCommand {
  /** Suffixe des clés i18n (`config.spotterFree<key>`). */
  key: string;
  /** Intentions acceptées pour les exemples de la ligne. */
  accepts: (intent: AnswerIntent) => boolean;
}

const among = (...ids: AnswerIntent[]) => (i: AnswerIntent) => ids.includes(i);

/** Ordre d'affichage : infos, conseils, coaching, réglages radio, actions. */
export const FREE_COMMANDS: FreeCommand[] = [
  { key: "Pressures", accepts: among("pressures") },
  { key: "Penalty", accepts: among("penaltyStatus") },
  { key: "Finish", accepts: among("finishPosition") },
  { key: "Who", accepts: among("positionOf", "carInfo") },
  { key: "Push", accepts: among("canPush") },
  { key: "PaceVerdict", accepts: among("paceVerdict") },
  { key: "Stint", accepts: among("extendStint") },
  { key: "Wheel", accepts: among("adviseTc", "adviseAbs", "adviseBias", "adviseMap", "adviseWheel") },
  { key: "Lock", accepts: among("whyLock") },
  { key: "Overtake", accepts: among("canOvertake", "undercut") },
  { key: "Gearing", accepts: among("gearing") },
  { key: "Side", accepts: among("sideCheck") },
  { key: "Coach", accepts: among("coachMe", "whereLose") },
  { key: "Watch", accepts: among("watch") },
  { key: "Radio", accepts: among("radioBattle", "radioHome", "radioEssential", "radioQuiet", "radioNormal") },
  { key: "LapPref", accepts: among("lapPrefEvery", "lapPrefBest", "lapPrefNone", "lapPrefAuto") },
  { key: "Rate", accepts: among("rateUseful", "rateUseless", "rateLate", "rateWrong") },
  { key: "Alarm", accepts: among("alarm") },
  { key: "Note", accepts: among("voiceNote") },
  { key: "Corner", accepts: among("cornerMute", "cornerUnmute") },
  { key: "Pit", accepts: (i) => PIT_CMDS.has(i) },
];

/** « a | b | c » → ["a", "b", "c"]. */
export const splitExamples = (s: string): string[] =>
  s.split("|").map((x) => x.trim()).filter(Boolean);

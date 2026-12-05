/**
 * « Connaissance circuit » unifiée pour le Coach IA.
 *
 * Couple les DEUX sources de référence d'un combo (circuit × classe) en une
 * seule rubrique injectée dans le prompt :
 *  - repères de freinage chiffrés (ApexPoints, via `braking-guide.ts`) ;
 *  - guide vidéo + transcription virage par virage (Unleashed Drivers, via
 *    `video-guides.ts`).
 *
 * Les deux décrivent les MÊMES virages : le coach doit les croiser (les chiffres
 * d'ApexPoints + les explications de la vidéo) plutôt que de les traiter
 * séparément. Renvoie "" si aucune source ne couvre le combo.
 */

import { buildBrakingGuideText } from "./braking-guide";
import { buildVideoGuideText } from "./video-guides";
import { classExpertText, trackSetupText } from "./lmu-expert";
import { cornerNamesBlock } from "./corner-names";

export function buildTrackKnowledgeText(args: {
  track: string;
  trackCourse?: string;
  carClass: string;
  lang?: string;
}): string {
  const braking = buildBrakingGuideText(args);
  const video = buildVideoGuideText({
    track: args.track,
    trackCourse: args.trackCourse,
    carClass: args.carClass,
  });

  const parts = [braking, video].filter((s) => s.trim());
  // Noms de virage autorisés : sans cette liste, le prompt système impose de
  // parler par secteur alors que les références ci-dessous nomment les virages.
  const profile = [expertProfileText(args.carClass, args.track), cornerNamesBlock(args.track, args.trackCourse ?? args.track, "")]
    .filter(Boolean)
    .join("\n\n");
  if (parts.length === 0) return profile;

  const head =
    "# Track knowledge (reference — cross-check both sources below; they cover the same corners)";
  return [profile, head, ...parts].filter(Boolean).join("\n\n");
}

/**
 * Profil d'expert du combo : caractère de la classe et du circuit (savoir
 * maison qualitatif, sans chiffre). Sert à toutes les analyses qui joignent la
 * connaissance circuit, et au coach live.
 */
export function expertProfileText(carClass: string, track: string): string {
  const lines = [classExpertText(carClass), trackSetupText(track)].filter(Boolean);
  return lines.length ? ["## Car class and track profile (app knowledge, principles — not measurements)", ...lines].join("\n") : "";
}

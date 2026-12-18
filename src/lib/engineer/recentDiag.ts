/**
 * Bloc « coaching récent par virage » joint au coach vocal (« pourquoi ? »), module pur.
 *
 * Même convention que le reste du contexte IA (`ai/knowledge/corner-numbering.ts`) :
 * « C3 » = numéro du coach (ordre de détection sur le tour), jamais « T3 », réservé
 * aux numéros officiels. Quand le virage officiel est connu (réglage « noms de
 * virages » et tracé qui colle à la fiche), il suit entre crochets : c'est aussi ce
 * que la radio a annoncé. Sinon la radio a dit « virage 3 » : l'IA reprend ces mots.
 */

import type { RecentDiag } from "@/lib/coach/service";
import { cornerTag } from "@/lib/ai/knowledge/corner-numbering";

/** Libellé officiel d'un virage du coach (« La Source (T1) »), ou null. */
export type UidLabeler = (uid: string) => string | null;

/** Diagnostic récent en une ligne neutre (matière du « pourquoi ? »). */
export function diagLine(d: RecentDiag, labelFor?: UidLabeler): string {
  const m = Math.round(d.magnitude);
  const official = labelFor ? labelFor(d.uid) : null;
  const t = cornerTag(d.n, 0, official ? () => official : null);
  switch (d.code) {
    case "lockup":
      return `${t}: brake lockup on entry`;
    case "wheelspin":
      return `${t}: wheelspin on exit`;
    case "consistency":
      return `${t}: inconsistent braking point`;
    case "brake-timing":
      return d.sign >= 0 ? `${t}: braking ${m} m too late` : `${t}: braking ${m} m too early`;
    case "over-slow":
      return `${t}: ${m} km/h too slow at apex`;
    case "entry-too-fast":
      return `${t}: entering too fast, exit compromised`;
    case "late-throttle":
      return `${t}: ${m} m late back to full throttle`;
    case "throttle-dip":
      return `${t}: throttle reapplied then lifted again on exit`;
    case "coasting":
      return `${t}: ${d.magnitude.toFixed(1)} s longer than the reference without brake or throttle`;
    case "brake-light":
      return `${t}: peak brake ${m} points lower than the reference`;
    case "grip-unused":
      return `${t}: available grip not fully used`;
    case "no-trail":
      return `${t}: brake released too early (no trail braking)`;
    default:
      return `${t}: ${d.code}`;
  }
}

/** Note de numérotation propre à la radio : ce que le pilote a entendu. */
export const RADIO_CORNERS_NOTE =
  'Corner numbering: Cn is the coach\'s own corner number, NOT an official turn number. With an official corner in brackets, the radio announced that name: use it. Without brackets, the radio said "corner n": say the same. Never turn Cn into a T number.';

/** Bloc complet ; "" sans diagnostic récent. */
export function formatRecentDiagnostics(diags: RecentDiag[], labelFor?: UidLabeler): string {
  if (diags.length === 0) return "";
  const lines = diags.map((d) => `- ${diagLine(d, labelFor)} (lap ${d.lapNum})`).join("\n");
  return `--- Recent per-corner coaching (oldest first; use it to answer "why?") ---\n${RADIO_CORNERS_NOTE}\n${lines}`;
}

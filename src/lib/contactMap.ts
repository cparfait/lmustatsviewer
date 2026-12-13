/**
 * Contacts du joueur sur la carte du circuit (module pur).
 *
 * Source : lignes `Incident` du fichier de résultats (heure de séance `et`). Un contact
 * entre deux voitures est signalé par chacune : on garde la ligne du joueur et, quand
 * il n'a rien signalé à ce moment-là, celle de l'autre pilote qui le cite (le jeu ne
 * l'écrit pas toujours des deux côtés).
 *
 * Placement : `locateInLap` (heure de début des tours, temps de secteurs, bornes du
 * tracé, profil de télémétrie). Un contact n'est posé sur la carte que si sa position
 * vient des secteurs ou de la télémétrie ; au prorata du tour seul (méthode `lap`) ou
 * sans heure de tour, il est compté « non situé », jamais placé au hasard.
 */

import { isContactOf, parseIncident } from "@/lib/streamEvents";
import type { EventLocation } from "@/lib/trackLimitsLocate";

export interface PlayerContact {
  et: number;
  force: number;
  /** Autre voiture, sinon `null` (objet). */
  other: string | null;
  /** Objet touché tel que le jeu l'écrit, sinon `null`. */
  object: string | null;
}

/** Fenêtre (s) dans laquelle deux lignes décrivent le même contact. */
export const SAME_CONTACT_S = 1.5;

/** Contacts du joueur dans le flux (doublons exacts et double signalement retirés). */
export function playerContacts(stream: readonly { event_type: string; et: number; text: string }[], me: string): PlayerContact[] {
  const name = me.trim();
  if (!name) return [];
  const seen = new Set<string>();
  const own: PlayerContact[] = [];
  const byOthers: PlayerContact[] = [];
  for (const e of stream) {
    if (e.event_type !== "Incident" || !isContactOf(e.text, name)) continue;
    const k = `${e.et}|${e.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const inc = parseIncident(e.text);
    if (!inc) continue;
    if (inc.driver === name) own.push({ et: e.et, force: inc.force, other: inc.other, object: inc.object });
    else if (inc.other === name) byOthers.push({ et: e.et, force: inc.force, other: inc.driver, object: null });
  }
  const extra = byOthers.filter(
    (b) => !own.some((o) => o.other === b.other && Math.abs(o.et - b.et) <= SAME_CONTACT_S),
  );
  // Plusieurs lignes d'un même pilote dans la fenêtre (sans signalement du joueur) : une seule.
  const kept: PlayerContact[] = [];
  for (const b of extra.sort((x, y) => x.et - y.et)) {
    if (!kept.some((k) => k.other === b.other && Math.abs(k.et - b.et) <= SAME_CONTACT_S)) kept.push(b);
  }
  return [...own, ...kept].sort((a, b) => a.et - b.et);
}

export interface ContactSpot extends PlayerContact {
  /** Distance-tour (m) si le contact est situé, sinon `null`. */
  dist: number | null;
  lap: number | null;
  corner: string | null;
  method: EventLocation["method"];
}

/** Méthodes assez sûres pour poser un point sur la carte. */
export function isPlaced(s: { dist: number | null; method: EventLocation["method"] }): boolean {
  return s.dist != null && (s.method === "telemetry" || s.method === "sectors");
}

/** Situe chaque contact ; ceux qu'on ne sait pas placer gardent `dist = null`. */
export function locateContacts(
  contacts: readonly PlayerContact[],
  locate: (et: number) => EventLocation | null,
): ContactSpot[] {
  return contacts.map((c) => {
    const loc = locate(c.et);
    const placed = loc && isPlaced(loc);
    return {
      ...c,
      dist: placed ? loc.dist : null,
      lap: loc?.lap ?? null,
      corner: placed ? loc.corner : null,
      method: placed ? loc.method : null,
    };
  });
}

export interface ContactZone {
  /** Centre de la zone (distance-tour, m). */
  dist: number;
  count: number;
  /** Repère officiel le plus cité dans la zone, sinon `null`. */
  corner: string | null;
}

/**
 * Zones où le joueur touche le plus : points regroupés par tranches de `binM` mètres
 * (tour fermé), triées par nombre décroissant. Seuls les contacts situés comptent.
 */
export function contactZones(spots: readonly ContactSpot[], length: number, binM = 150): ContactZone[] {
  if (!(length > 0)) return [];
  const bins = new Map<number, { sum: number; count: number; corners: Map<string, number> }>();
  for (const s of spots) {
    if (!isPlaced(s)) continue;
    const b = Math.floor(Math.min(length - 1e-6, Math.max(0, s.dist as number)) / binM);
    const z = bins.get(b) ?? { sum: 0, count: 0, corners: new Map() };
    z.sum += s.dist as number;
    z.count++;
    if (s.corner) z.corners.set(s.corner, (z.corners.get(s.corner) ?? 0) + 1);
    bins.set(b, z);
  }
  return [...bins.values()]
    .map((z) => ({
      dist: z.sum / z.count,
      count: z.count,
      corner: [...z.corners.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    }))
    .sort((a, b) => b.count - a.count || a.dist - b.dist);
}

/**
 * Localisateur d'événements d'une session (page Détail + Coach IA) : rassemble ce qui
 * sert à situer une limite de piste dans le tour — heures de début des tours de chaque
 * pilote, tracé connu du circuit (bornes de secteurs, virages officiels), profil d'un
 * tour de télémétrie de la session s'il existe. Calcul : `trackLimitsLocate.ts`.
 * Sert aussi aux contacts du joueur (carte de la séance et carte cumulée du tracé,
 * `contactMap.ts`).
 */

import { queries, tracks } from "@/lib/api";
import type { SessionDetail, TrackOutline } from "@/lib/api";
import { locateContacts, playerContacts, type ContactSpot } from "@/lib/contactMap";
import { officialCornerLabels } from "@/lib/trackCorners";
import { loadSessionLapProfile } from "@/lib/ai/context/session-telemetry";
import { locateInLap, type EventLocation, type LapTiming, type LocateRef } from "@/lib/trackLimitsLocate";

export type EventLocator = (driver: string, et: number, lapHint: number | null) => EventLocation | null;

/** Champ `Lap` d'un `<TrackLimits>` (tours bouclés) → numéro du tour en cours. */
export function trackLimitLap(raw: string | undefined): number | null {
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n >= 0 ? n + 1 : null;
}

/** Ce qu'il faut pour situer des événements : tracé connu, longueur, repères. */
export interface LocatorBase {
  course: string;
  outline: TrackOutline | null;
  length: number;
  corners: LocateRef["corners"];
}

/** Tracé connu (`track_course`, sinon le circuit) + longueur + repères officiels. */
export async function loadLocatorBase(track: string, course: string, trackLength: number): Promise<LocatorBase> {
  const c = course || track;
  const outline = await tracks
    .outline(c)
    .then((o) => o ?? (track && track !== c ? tracks.outline(track) : null))
    .catch(() => null);
  const length = trackLength > 0 ? trackLength : outline ? outline.dists[outline.dists.length - 1] + 10 : 0;
  let corners: LocateRef["corners"];
  if (outline) {
    const labels = officialCornerLabels(c, outline.points, outline.dists);
    corners = labels
      .map((l) => ({ dist: outline.dists[l.idx], label: `T${l.n}${l.name ? ` ${l.name}` : ""}` }))
      .sort((a, b) => a.dist - b.dist);
  }
  return { course: c, outline, length, corners };
}

/** Localisateur à partir des tours et du classement d'une séance (sans accès disque). */
export function buildLocator(
  base: LocatorBase,
  laps: readonly (LapTiming & { driver_name: string })[],
  results: readonly {
    driver_name: string;
    best_lap_s1: number | null;
    best_lap_s2: number | null;
    best_lap_s3: number | null;
    finish_time: number | null;
  }[],
  profile: LocateRef["profile"] = null,
): EventLocator {
  const lapsBy = new Map<string, LapTiming[]>();
  for (const l of laps) {
    const arr = lapsBy.get(l.driver_name) ?? [];
    arr.push(l);
    lapsBy.set(l.driver_name, arr);
  }
  const resultBy = new Map(results.map((r) => [r.driver_name, r]));
  const { outline, length, corners } = base;
  return (driver, et, lapHint) => {
    const r = resultBy.get(driver);
    const best: [number, number, number] | null =
      r?.best_lap_s1 && r.best_lap_s2 && r.best_lap_s3 ? [r.best_lap_s1, r.best_lap_s2, r.best_lap_s3] : null;
    return locateInLap(
      et,
      lapsBy.get(driver) ?? [],
      { length, s1: outline?.s1, s2: outline?.s2, corners, profile, bestSectors: best },
      r?.finish_time ?? null,
      lapHint,
    );
  };
}

export async function loadEventLocator(detail: SessionDetail): Promise<EventLocator> {
  const s = detail.session;
  const [base, profile] = await Promise.all([
    loadLocatorBase(s.track, s.track_course, s.track_length),
    loadSessionLapProfile(detail).catch(() => null),
  ]);
  return buildLocator(base, detail.laps, detail.results, profile);
}

/** Contacts du joueur dans cette séance, situés sur le tour (télémétrie de la séance si elle existe). */
export async function loadSessionContacts(
  detail: SessionDetail,
  me: string,
): Promise<{ base: LocatorBase; spots: ContactSpot[] }> {
  const s = detail.session;
  const [base, profile] = await Promise.all([
    loadLocatorBase(s.track, s.track_course, s.track_length),
    loadSessionLapProfile(detail).catch(() => null),
  ]);
  const locate = buildLocator(base, detail.laps, detail.results, profile);
  return { base, spots: locateContacts(playerContacts(detail.stream, me), (et) => locate(me, et, null)) };
}

/**
 * Contacts du joueur dans toutes ses séances sur ce tracé (base locale), situés par les
 * temps de tour et de secteurs (pas de télémétrie : une lecture par séance serait trop lourde).
 */
export async function loadTrackContacts(
  track: string,
  course: string,
  trackLength: number,
): Promise<{ base: LocatorBase; spots: ContactSpot[]; sessions: number }> {
  const [base, sessions] = await Promise.all([
    loadLocatorBase(track, course, trackLength),
    queries.getTrackContactSessions(track, course),
  ]);
  const spots: ContactSpot[] = [];
  for (const sess of sessions) {
    if (!sess.incidents.length) continue;
    const me = sess.player;
    const locate = buildLocator(
      base,
      sess.laps.map((l) => ({ ...l, driver_name: me })),
      [{ driver_name: me, ...sess }],
    );
    spots.push(...locateContacts(playerContacts(sess.incidents, me), (et) => locate(me, et, null)));
  }
  return { base, spots, sessions: sessions.length };
}

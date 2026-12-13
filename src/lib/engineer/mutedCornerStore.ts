/**
 * Virages muets : mémoire par circuit (stockage local) et garde de la file vocale.
 *
 * - `useMutedCorners` : virages muets de chaque circuit, gardés d'une séance à
 *   l'autre (`localStorage`), plus le dernier circuit vu (liste du réglage).
 * - `noteMutedCornerFrame` : position de la voiture, posée à chaque trame par
 *   l'ingénieur ; `mutedCornerBusy` : vrai quand la voiture est dans un virage muet
 *   (garde nommée de `voice.ts` : la parole non critique attend la sortie, la
 *   sécurité et le spotter passent).
 */

import { create } from "zustand";
import { inMutedZone, type TrackCorner } from "./cornerMute";

const STORE_KEY = "lmu.mutedCorners.v1";
/** Trame plus vieille que ça (ms) : plus en piste, la garde se lève. */
const STALE_MS = 1500;

interface Saved {
  byTrack: Record<string, TrackCorner[]>;
  lastTrack: string;
}

function load(): Saved {
  try {
    if (typeof localStorage === "undefined") return { byTrack: {}, lastTrack: "" };
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Partial<Saved>;
    const byTrack: Record<string, TrackCorner[]> = {};
    for (const [k, v] of Object.entries(raw.byTrack ?? {})) {
      if (Array.isArray(v)) byTrack[k] = v.filter((c) => c && typeof c.n === "string" && Number.isFinite(c.dist));
    }
    return { byTrack, lastTrack: typeof raw.lastTrack === "string" ? raw.lastTrack : "" };
  } catch {
    return { byTrack: {}, lastTrack: "" };
  }
}

function save(s: Saved): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* stockage plein ou indisponible : la mémoire reste pour la séance */
  }
}

interface MutedCornersState extends Saved {
  /** Rend un virage muet sur ce circuit (remplace un virage de même numéro). */
  mute: (track: string, c: TrackCorner) => void;
  /** Rend la parole au virage `n` ; vrai s'il était muet. */
  unmute: (track: string, n: string) => boolean;
  /** Dernier circuit vu en piste (liste du réglage). */
  seeTrack: (track: string) => void;
}

export const useMutedCorners = create<MutedCornersState>((set, get) => ({
  ...load(),
  mute: (track, c) => {
    if (!track) return;
    const s = get();
    const list = (s.byTrack[track] ?? []).filter((x) => x.n !== c.n);
    list.push({ n: c.n, dist: c.dist });
    list.sort((a, b) => a.dist - b.dist);
    const byTrack = { ...s.byTrack, [track]: list };
    set({ byTrack });
    save({ byTrack, lastTrack: s.lastTrack });
  },
  unmute: (track, n) => {
    const s = get();
    const k = n.toUpperCase();
    const cur = s.byTrack[track] ?? [];
    const list = cur.filter((x) => x.n !== k);
    if (list.length === cur.length) return false;
    const byTrack = { ...s.byTrack };
    if (list.length) byTrack[track] = list;
    else delete byTrack[track];
    set({ byTrack });
    save({ byTrack, lastTrack: s.lastTrack });
    return true;
  },
  seeTrack: (track) => {
    const s = get();
    if (!track || track === s.lastTrack) return;
    set({ lastTrack: track });
    save({ byTrack: s.byTrack, lastTrack: track });
  },
}));

// ── Position courante (trame de l'ingénieur) ─────────────────────────────────

let frame: { track: string; lapDist: number; lapLen: number; speedMs: number; at: number } | null = null;

/** Position de la voiture à cette trame (ou `null` : plus en piste). */
export function noteMutedCornerFrame(track: string, lapDist: number, lapLen: number, speedMs: number, nowMs = Date.now()): void {
  frame = track ? { track, lapDist, lapLen, speedMs, at: nowMs } : null;
}

/** Garde vocale : la voiture est dans (ou entre dans) un virage muet du circuit. */
export function mutedCornerBusy(nowMs = Date.now()): boolean {
  const f = frame;
  if (!f || nowMs - f.at > STALE_MS) return false;
  const muted = useMutedCorners.getState().byTrack[f.track];
  return !!muted?.length && inMutedZone(muted, f.lapDist, f.lapLen, f.speedMs);
}

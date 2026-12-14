/**
 * Course en ligne coupée en plusieurs fichiers (reconnexion) : parties reliées
 * à la lecture par `session_links.rs`. Rien n'est fusionné en base ; le lien se
 * masque côté interface (réversible, mémorisé localement).
 */

import { invoke } from "@tauri-apps/api/core";

export interface SessionPart {
  session_id: number;
  filename: string;
  mtime: number;
  position: number;
  class_position: number;
  laps: number;
  best_lap: number | null;
  finish_status: string;
}

export interface SessionLinks {
  parts: SessionPart[];
  /** Tours du joueur, doublons exacts retirés. */
  total_laps: number;
  best_lap: number | null;
  final_position: number;
  final_class_position: number;
  final_status: string;
}

export const getSessionLinks = (sessionId: number) => invoke<SessionLinks | null>("get_session_links", { sessionId });

/** Clé stable d'un groupe de parties (ordre indifférent). */
export function linkKey(ids: number[]): string {
  return [...ids].sort((a, b) => a - b).join("+");
}

const STORE = "sessionLinks.hidden";

function readHidden(store: Pick<Storage, "getItem"> | null): Set<string> {
  try {
    const raw = store?.getItem(STORE);
    const arr: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

const storage = (): Storage | null => (typeof localStorage === "undefined" ? null : localStorage);

/** Le lien de ce groupe a-t-il été masqué par l'utilisateur ? */
export function isLinkHidden(ids: number[], store: Pick<Storage, "getItem"> | null = storage()): boolean {
  return readHidden(store).has(linkKey(ids));
}

/** Masque ou réaffiche le lien d'un groupe. */
export function setLinkHidden(ids: number[], hidden: boolean, store: Pick<Storage, "getItem" | "setItem"> | null = storage()): void {
  if (!store) return;
  const set = readHidden(store);
  if (hidden) set.add(linkKey(ids));
  else set.delete(linkKey(ids));
  store.setItem(STORE, JSON.stringify([...set]));
}

/** Rang (1, 2, …) de la séance dans le groupe, 0 si absente. */
export function partIndex(links: SessionLinks, sessionId: number): number {
  return links.parts.findIndex((p) => p.session_id === sessionId) + 1;
}

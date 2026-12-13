/**
 * Format des séances enregistrées pour le banc de rejeu (module pur, sans
 * dépendance à Tauri : utilisable par la ligne de commande).
 *
 * Une ligne JSON par élément :
 *  - trame live : `{ t, d }` (allégée ; l'instantané REST n'est écrit que quand il
 *    change, \`d.rest\` vaut sinon null et \`hydrateRest\` le reporte au rejeu) ;
 *  - question du pilote : `{ t, q }` (texte reconnu, confiance, route de la réponse) ;
 *  - bilan : `{ meta }` en dernière ligne (trames perdues, version).
 */

import type { LiveData } from "@/lib/api";

export const FORMAT_VERSION = 2;

export interface RecordedFrame {
  /** ms depuis le début de l'enregistrement. */
  t: number;
  d: LiveData;
}

export interface RecordedQuestion {
  t: number;
  q: { text: string; confidence: number | null; via: string; answered: boolean; cancelled: boolean };
}

export interface RecordingMeta {
  version: number;
  /** Trames attendues mais absentes (écarts > 2 s pendant que le jeu était relié). */
  dropped: number;
  /** Plus long trou (ms). */
  longestGapMs: number;
  /** Noms des pilotes remplacés à l'export. */
  anonymized: boolean;
}

/** Trame allégée : sans le tracé ni les données lourdes qui ne servent pas au rejeu. */
export function slimFrame(d: LiveData, keepRest = false): LiveData {
  return { ...d, track_points: [], track_dists: [], pit_lane_points: [], rest: keepRest ? d.rest : null };
}

/** Rejeu : chaque trame sans REST reprend le dernier instantané écrit. */
export function hydrateRest(frames: RecordedFrame[]): RecordedFrame[] {
  let last: LiveData["rest"] = null;
  return frames.map((f) => {
    if (f.d.rest) {
      last = f.d.rest;
      return f;
    }
    return last ? { t: f.t, d: { ...f.d, rest: last } } : f;
  });
}

/**
 * Export partageable : noms des pilotes remplacés (« Pilote 7 », par numéro de
 * voiture sinon par id), identifiants Steam retirés. Le joueur devient « Joueur ».
 */
export function anonymize<T extends RecordedFrame | RecordedQuestion>(items: T[]): T[] {
  return items.map((it) => {
    if (!("d" in it)) return it;
    const d = it.d;
    const standings = d.standings.map((s) => ({
      ...s,
      driver: s.is_player ? "Joueur" : `Pilote ${s.id ?? s.position}`,
      steam_id: "",
    }));
    return { ...it, d: { ...d, standings } };
  });
}

export function toJsonl(items: (RecordedFrame | RecordedQuestion)[], meta?: RecordingMeta): string {
  const lines = items.map((f) => JSON.stringify(f));
  if (meta) lines.push(JSON.stringify({ meta }));
  return lines.join("\n");
}

function lines(text: string): unknown[] {
  const out: unknown[] = [];
  for (const line of text.split("\n")) {
    const s = line.trim();
    if (s) out.push(JSON.parse(s));
  }
  return out;
}

/** Trames live (REST reporté), dans l'ordre. */
export function parseJsonl(text: string): RecordedFrame[] {
  return hydrateRest(lines(text).filter((x): x is RecordedFrame => !!x && typeof x === "object" && "d" in x));
}

/** Questions du pilote enregistrées (format 2). */
export function parseQuestions(text: string): RecordedQuestion[] {
  return lines(text).filter((x): x is RecordedQuestion => !!x && typeof x === "object" && "q" in x);
}

/** Bilan de l'enregistrement, s'il est présent. */
export function parseMeta(text: string): RecordingMeta | null {
  const m = lines(text).find((x): x is { meta: RecordingMeta } => !!x && typeof x === "object" && "meta" in x);
  return m?.meta ?? null;
}

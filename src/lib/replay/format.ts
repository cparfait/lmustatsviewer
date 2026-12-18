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

/** Nom (complet, puis nom de famille ou prénom d'au moins 3 lettres) → ce qui le remplace. */
export type NameMap = Map<string, string>;

/** Remplacements d'une séance : « Pilote 7 » pour un nom complet, « Pilote » pour un bout de nom. */
export function nameMap(frames: LiveData[]): NameMap {
  const full: NameMap = new Map();
  const parts: NameMap = new Map();
  for (const d of frames) {
    for (const s of d.standings) {
      const name = (s.driver ?? "").trim().toLowerCase();
      if (!name || full.has(name)) continue;
      const alias = s.is_player ? "Joueur" : `Pilote ${s.id ?? s.position}`;
      full.set(name, alias);
      for (const p of name.split(/\s+/)) if (p.length >= 3) parts.set(p, s.is_player ? "Joueur" : "Pilote");
    }
  }
  for (const [k, v] of parts) if (!full.has(k)) full.set(k, v);
  return full;
}

/** Remplaceur de noms dans un texte libre (mots entiers, casse ignorée, le plus long d'abord). */
export function nameHider(names: NameMap): (text: string) => string {
  const keys = [...names.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!keys.length) return (text) => text;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${keys.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return (text) => text.replace(re, (m) => names.get(m.toLowerCase()) ?? "Pilote");
}

/**
 * Export partageable : noms des pilotes remplacés (« Pilote 7 », par numéro de voiture sinon
 * par id), identifiants Steam retirés, messages du chat retirés. Les noms sont aussi remplacés
 * là où le jeu les répète : nom de la voiture, événements, état des rivaux, arrêts.
 */
export function anonymize<T extends RecordedFrame | RecordedQuestion>(items: T[]): T[] {
  const names = nameMap(items.flatMap((it) => ("d" in it ? [it.d] : [])));
  const hide = nameHider(names);
  return items.map((it) => {
    if (!("d" in it)) return it;
    const d = it.d;
    const standings = d.standings.map((s) => ({
      ...s,
      driver: s.is_player ? "Joueur" : `Pilote ${s.id ?? s.position}`,
      ...(s.vehicle_name ? { vehicle_name: hide(s.vehicle_name) } : {}),
      steam_id: "",
    }));
    const out: LiveData = { ...d, standings };
    if (d.game_events?.length) out.game_events = d.game_events.map(hide);
    if (d.rest) out.rest = anonymizeRest(d.rest, hide);
    return { ...it, d: out };
  });
}

/** Extrait aux vrais noms : seuls les identifiants Steam et les messages du chat sont retirés. */
export function stripPrivate(d: LiveData): LiveData {
  const out: LiveData = { ...d, standings: d.standings.map((s) => ({ ...s, steam_id: "" })) };
  if (d.rest) out.rest = anonymizeRest(d.rest, (name) => name);
  return out;
}

function anonymizeRest(rest: NonNullable<LiveData["rest"]>, hide: (t: string) => string): NonNullable<LiveData["rest"]> {
  const out = { ...rest };
  if (rest.chat) out.chat = { ...rest.chat, state: "empty", data: null };
  if (rest.rivals?.data)
    out.rivals = { ...rest.rivals, data: rest.rivals.data.map((r) => ({ ...r, driver: hide(r.driver ?? ""), ...(r.team ? { team: hide(r.team) } : {}) })) };
  if (rest.stops?.data)
    out.stops = { ...rest.stops, data: rest.stops.data.map((r) => ({ ...r, driver: hide(r.driver ?? ""), team: hide(r.team ?? "") })) };
  return out;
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

/**
 * Numérotation des virages dans le contexte du Coach IA (module pur).
 *
 * Trois numérotations coexistaient dans ce qu'on envoie à l'IA :
 *  - les virages **détectés** sur un tour (`telemetry/corners.ts`), numérotés dans
 *    l'ordre de détection — un numéro qui dépend du tour et des seuils ;
 *  - les numéros du guide de freinage ApexPoints, **décalés** par rapport aux
 *    numéros officiels (`braking-guide-data.ts`) ;
 *  - les numéros **officiels** (`data/cornerNames.ts`).
 *
 * Règle unique : seul le numéro officiel s'écrit « T… ». Les virages détectés
 * s'écrivent « C1, C2… » et portent entre crochets le nom officiel quand le tracé
 * permet de le rattacher (« C3 [La Source (T1)] ») ; le guide de freinage perd ses
 * propres numéros et ne garde que le numéro officiel retrouvé par le nom.
 */

import { CORNER_TABLE, type CornerTable } from "@/data/cornerNames";
import { cornerTableFor } from "@/lib/trackCorners";
import { listLabel, nearestCorner, type NamedCorner } from "@/lib/engineer/cornerVoice";

/** Minuscules, sans accents, ponctuation → espaces. */
function plain(s: string): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Virage officiel nommé, numéros consécutifs d'un même nom regroupés. */
export interface OfficialGroup {
  name: string;
  /** Premier et dernier numéro officiel (« 3 » et « 4 » pour Raidillon). */
  from: string;
  to: string;
}

/** Fiche officielle du circuit (layout d'abord, puis nom du circuit). */
export function officialTable(track: string, course = "", table: CornerTable[] = CORNER_TABLE): CornerTable | null {
  return cornerTableFor(course || track, table) ?? (course ? cornerTableFor(track, table) : null);
}

/** Virages nommés de la fiche officielle, dans l'ordre du tour. */
export function officialCornerGroups(track: string, course = "", table: CornerTable[] = CORNER_TABLE): OfficialGroup[] {
  const fiche = officialTable(track, course, table);
  const groups: OfficialGroup[] = [];
  for (const c of fiche?.corners ?? []) {
    if (!c.name) continue;
    const last = groups[groups.length - 1];
    if (last && last.name === c.name) last.to = c.n;
    else groups.push({ name: c.name, from: c.n, to: c.n });
  }
  return groups;
}

/** « T1 », « T3-4 ». */
export function groupNumber(g: { from: string; to: string }): string {
  return g.from === g.to ? `T${g.from}` : `T${g.from}-${g.to}`;
}

/** Mots entiers : « bus stop chicane » contient « chicane ». */
function containsWords(hay: string, needle: string): boolean {
  return ` ${hay} `.includes(` ${needle} `);
}

/** Le Mans : nom anglais du guide de freinage → nom de la fiche officielle (celui de l'ACO). */
const GUIDE_TO_OFFICIAL: Record<string, string> = {
  "dunlop chicane": "Chicane Dunlop",
  esses: "Esses de la Forêt",
  "mulsanne chicane 1": "Chicane 1",
  "mulsanne chicane 2": "Chicane 2",
  "mulsanne corner": "Mulsanne",
  "porsche curves": "Virages Porsche",
  "ford chicane": "Chicane Ford",
};

/** Nom officiel d'un virage que le guide appelle autrement, s'il est sur la fiche ; sinon null. */
export function officialNameFor(guideName: string, groups: OfficialGroup[]): string | null {
  const name = GUIDE_TO_OFFICIAL[plain(guideName)];
  return name && groups.some((g) => g.name === name) ? name : null;
}

/** Virage officiel désigné par un fragment de nom, s'il est unique. */
function groupFor(part: string, groups: OfficialGroup[]): OfficialGroup | null {
  const same = officialNameFor(part, groups);
  if (same) return groups.find((g) => g.name === same) ?? null;
  const base = plain(part.replace(/\(.*?\)/g, ""));
  const alt = plain(/\((.*?)\)/.exec(part)?.[1] ?? "");
  const keys = [base, alt].filter((k) => k.length >= 4);
  if (!keys.length) return null;
  const exact = groups.filter((g) => keys.includes(plain(g.name)));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const loose = groups.filter((g) => {
    const n = plain(g.name);
    return n.length >= 4 && keys.some((k) => containsWords(k, n) || containsWords(n, k));
  });
  return loose.length === 1 ? loose[0] : null;
}

/**
 * Numéro officiel d'un virage connu par son nom (guide de freinage) : « T7 » pour
 * « Tosa » à Imola, « T2-4 » pour « Eau Rouge / Raidillon ». null si le nom ne
 * correspond pas sans ambiguïté à la fiche officielle.
 */
export function officialNumberForName(name: string, groups: OfficialGroup[]): string | null {
  if (!groups.length) return null;
  const parts = name.split(/\s+\/\s+/).filter(Boolean);
  const found = parts.map((p) => groupFor(p, groups));
  if (!found.length || found.some((g) => g == null)) return null;
  const first = found[0] as OfficialGroup;
  const last = found[found.length - 1] as OfficialGroup;
  return groupNumber({ from: first.from, to: last.to });
}

/** Distance-tour du sommet d'un virage détecté → libellé officiel, ou null. */
export type CornerNamer = (apexDist: number) => string | null;

/** Libellé officiel au format de la liste « Corners of this track » : « La Source (T1) », « T10A ». */
export const officialLabel = listLabel;

/**
 * Rattache un sommet détecté au repère officiel le plus proche (≤ `MATCH_M`).
 * null si le circuit n'a pas de repères officiels sur ce tracé.
 */
export function makeCornerNamer(list: NamedCorner[], lapLen: number): CornerNamer | null {
  if (!list.length) return null;
  return (apexDist) => {
    const c = nearestCorner(list, apexDist, lapLen);
    return c ? officialLabel(c) : null;
  };
}

/** Étiquette d'un virage détecté : « C3 [La Source (T1)] » ou « C3 ». */
export function cornerTag(n: number, apexDist: number | null | undefined, namer?: CornerNamer | null): string {
  const label = namer && apexDist != null && Number.isFinite(apexDist) ? namer(apexDist) : null;
  return label ? `C${n} [${label}]` : `C${n}`;
}

/** Note jointe une fois avant les blocs qui citent des virages détectés. */
export const DETECTED_CORNERS_NOTE =
  "Corner numbering: C1, C2… are corners detected by the app on the lap of each block, in lap order. They are NOT official turn numbers and can differ from one block to the next (different laps): match corners across blocks by their km position (each line says whether its km is the braking point or the apex, usually 50 to 150 m apart). When the official corner is known it follows in brackets, e.g. C3 [La Source (T1)]: call the corner by that name. A Cn without brackets has no known official corner: refer to it by its km position or sector, never by a turn number of your own. Only official numbers are written T1, T2…";

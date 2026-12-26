/**
 * Courbes sous une réponse du coach de télémétrie : quand la réponse parle d'un virage, l'app
 * dessine la vitesse du tour autour de ce virage, face à la référence s'il y en a une.
 *
 * Le modèle n'écrit aucun chiffre et ne demande rien : les virages cités sont lus dans son texte,
 * les valeurs viennent des traces enregistrées. Marche donc aussi avec un petit modèle local.
 */

import { resampleByDist } from "../telemetry/studioGeom";
import type { CoachChart } from "./coachCharts";

/** Virages dessinés sous une réponse. */
export const MAX_CORNER_CHARTS = 2;
/** Zone dessinée : un peu avant le freinage, jusqu'à la relance. */
const BEFORE_M = 60;
const AFTER_M = 180;
const POINTS = 41;

export interface ChartCorner {
  /** Numéro de détection (« C3 » dans le contexte). */
  n: number;
  /** Étiquette courte du circuit : « T8-9 », « T1 », ou « C3 » sans numéro officiel. */
  short: string;
  /** Titre affiché : « La Source (T1) ». */
  title: string;
  brakeDist: number;
  apexDist: number;
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Position de la première citation du virage dans le texte (déjà mis à plat), −1 sinon. */
function firstMention(text: string, c: ChartCorner): number {
  const found: number[] = [];
  const look = (word: string) => {
    const m = new RegExp(`(?<![\\p{L}\\p{N}])${esc(word)}(?![\\p{L}\\p{N}])`, "u").exec(text);
    if (m) found.push(m.index);
  };
  const t = /^t(\d+)([a-z]?)(?:-(\d+)[a-z]?)?$/.exec(plain(c.short));
  if (t) {
    look(plain(c.short));
    // « T8-9 » : le modèle peut n'en citer qu'un.
    const last = t[3] ? Number(t[3]) : Number(t[1]);
    for (let k = Number(t[1]); k <= last; k++) look(`t${k}${k === Number(t[1]) ? t[2] : ""}`);
  }
  // Nom du virage, sans le numéro entre parenthèses ; les noms très courts prêtent à confusion.
  for (const name of plain(c.title).replace(/\([^)]*\)/g, "").split(" / ")) if (name.trim().length >= 4) look(name.trim());
  return found.length ? Math.min(...found) : -1;
}

/** Virages cités dans la réponse, dans l'ordre où elle en parle. */
export function citedCorners(answer: string, corners: readonly ChartCorner[]): ChartCorner[] {
  const text = plain(answer);
  return corners
    .map((c) => ({ c, at: firstMention(text, c) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_CORNER_CHARTS)
    .map((x) => x.c);
}

/** Vitesse autour d'un virage : mètres par rapport au point le plus lent, mon tour puis la référence. */
export function cornerSpeedChart(
  c: ChartCorner,
  cur: { dist: number[]; speed: number[] },
  ref: { dist: number[]; speed: number[] } | null,
  text: { title: string; me: string; ref: string; unit: string; convert: (kmh: number) => number },
): CoachChart | null {
  const n = Math.min(cur.dist.length, cur.speed.length);
  if (n < 10) return null;
  const from = Math.max(cur.dist[0], c.brakeDist - BEFORE_M);
  const to = Math.min(cur.dist[n - 1], c.apexDist + AFTER_M);
  if (to - from < 50) return null;
  const at = Array.from({ length: POINTS }, (_, k) => from + ((to - from) * k) / (POINTS - 1));
  const read = (t: { dist: number[]; speed: number[] }) =>
    resampleByDist(at, t.dist, t.speed).map((v) => (Number.isFinite(v) ? Math.round(text.convert(v) * 10) / 10 : null));
  const series = [{ name: text.me, values: read(cur) }];
  if (ref && ref.dist.length >= 10) series.push({ name: text.ref, values: read(ref) });
  return { type: "line", title: text.title, unit: text.unit, labels: at.map((d) => String(Math.round(d - c.apexDist))), series };
}

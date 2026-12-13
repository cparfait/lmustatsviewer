/**
 * Trajectoire par virage : la **corde** et la **piste utilisée en sortie**.
 *
 * Source : la position latérale du joueur publiée par le jeu (`mPathLateral`,
 * écart à une trajectoire « centrale » approximative) et le bord de piste du même
 * côté (`mTrackEdge`), lus dans le classement (`LiveStanding.path_lateral` /
 * `track_edge`). Rafraîchis au rythme du classement (~5 Hz) : on ne lit jamais un
 * point isolé, seulement l'extrême d'une **zone** (± 30 m autour de l'apex, puis la
 * sortie jusqu'au freinage suivant).
 *
 * Le sens de `path_lateral` (+ = droite ou gauche) n'est pas documenté et il n'est
 * pas nécessaire ici : l'**intérieur** d'un virage se lit sur la référence elle-même.
 * À l'apex, la voiture de référence s'est déplacée latéralement depuis son point de
 * freinage vers l'intérieur ; le signe de ce déplacement donne l'intérieur, pour la
 * réf comme pour les passages suivants. Sans déplacement net (≥ 2,5 m), le virage
 * est ignoré (kink, chicane, ligne indéterminée) : mieux vaut se taire.
 *
 * Deux diagnostics, jugés **contre la référence** et non contre un idéal :
 *  - **corde manquée** : la réf frôle l'intérieur à l'apex (≤ 1,5 m) et le pilote
 *    en reste nettement plus loin ;
 *  - **piste inutilisée en sortie** : la réf va chercher le bord extérieur (≤ 1,5 m)
 *    et le pilote laisse nettement plus de piste.
 * Mêmes garde-fous que les diagnostics par virage : étalonnage (3 tours propres),
 * silence sous jaune / trafic / dégâts / tête-à-queue, confirmation sur 3 des 4
 * derniers passages, et seulement si le virage **coûte du temps** vs la réf.
 *
 * Module pur, sans React ni Tauri.
 */

import type { CornerContext } from "./engine";
import { IMPACT_MUTE, type DriverLevel } from "./diagnostics";

/** Demi-largeur de la zone d'apex (m). */
export const APEX_ZONE_M = 30;
/** Longueur maximale de la zone de sortie après la zone d'apex (m). */
export const EXIT_ZONE_M = 150;
/** Marge gardée avant le freinage du virage suivant (m). */
const NEXT_BRAKE_MARGIN_M = 10;
/** Bord de piste plausible (m) : en dehors, la donnée est ignorée. */
export const EDGE_MIN_M = 2;
export const EDGE_MAX_M = 40;
/** Déplacement latéral minimal de la réf entre freinage et apex pour situer l'intérieur (m). */
export const SWING_MIN_M = 2.5;
/** Échantillons minimaux dans une zone. */
const MIN_ZONE_SAMPLES = 3;
/** La réf frôle l'intérieur à l'apex / le bord extérieur en sortie : au plus (m). */
export const REF_TIGHT_M = 1.5;
/** Écart à la réf (m) au-delà duquel on parle, par niveau. */
const GAP_FLOOR: Record<DriverLevel, number> = { beginner: 2, intermediate: 1.5, fast: 1 };
/** Supplément d'écart exigé en sortie (la sortie se lit moins finement que la corde). */
const EXIT_EXTRA_M = 0.5;
/** Passages gardés par virage et passages fautifs requis parmi eux. */
const HIST_N = 4;
const CONFIRM_N = 3;
/** Perte minimale vs la réf (s, médiane des passages fautifs) pour en parler. */
const DT_MIN_S = 0.05;
/** Tours minimaux entre deux conseils de trajectoire sur un même virage. */
const COOLDOWN_LAPS = 5;
/** Tours valides avant tout conseil (comme les diagnostics, §7). */
const CALIBRATION_LAPS = 3;

/** Séries latérales d'un tour, alignées sur `dist` (NaN = inconnu). */
export interface LineSeries {
  dist: readonly number[];
  lat: readonly number[];
  edge: readonly number[];
}

/** Repères d'un virage pour les zones de mesure. */
export interface LineGeom {
  brakeDist: number;
  apexDist: number;
  /** Fin de la zone de sortie (cf. `lineEndFor`). */
  lineEnd: number;
}

/** Trajectoire de référence d'un virage (rangée dans `meta_json.line`). */
export interface RefCornerLine {
  /** Signe de l'intérieur dans le repère de `path_lateral`. */
  s: 1 | -1;
  /** Largeur intérieure / extérieure vue par la réf (m, 0 = inconnue). */
  wi: number;
  wo: number;
  /** Distance au bord intérieur à l'apex (m). */
  a: number;
  /** Marge au bord extérieur en sortie (m). */
  x: number;
}

/** Mesure d'un passage (m ; NaN si non mesurable). */
export interface LineMetrics {
  apexIn: number;
  exitOut: number;
}

/** Fin de la zone de sortie : 150 m après l'apex, sans entrer dans le freinage suivant. */
export function lineEndFor(apexDist: number, exitDist: number, nextBrakeDist: number | null): number {
  const zoneStart = apexDist + APEX_ZONE_M;
  let end = Math.max(exitDist, zoneStart + EXIT_ZONE_M);
  if (nextBrakeDist != null && nextBrakeDist > apexDist) end = Math.min(end, nextBrakeDist - NEXT_BRAKE_MARGIN_M);
  return Math.max(end, zoneStart);
}

const plausible = (e: number) => Number.isFinite(e) && Math.abs(e) >= EDGE_MIN_M && Math.abs(e) <= EDGE_MAX_M;

function zone(series: LineSeries, d0: number, d1: number): number[] {
  const out: number[] = [];
  const { dist, lat, edge } = series;
  for (let i = 0; i < dist.length; i++) {
    if (dist[i] < d0) continue;
    if (dist[i] > d1) break;
    if (Number.isFinite(lat[i]) && plausible(edge[i])) out.push(i);
  }
  return out;
}

function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Largeur du côté `side` (médiane des bords vus de ce côté), NaN si jamais vu. */
function widthOn(series: LineSeries, idx: number[], side: number): number {
  return median(idx.filter((i) => series.lat[i] * side > 0).map((i) => Math.abs(series.edge[i])));
}

/**
 * Mesure un passage avec l'intérieur `s` (donné par la réf). Les largeurs absentes
 * du passage (voiture restée d'un seul côté du centre) sont reprises de la réf.
 */
export function measureLine(
  series: LineSeries,
  g: LineGeom,
  s: 1 | -1,
  refW?: { wi: number; wo: number },
): LineMetrics {
  const apex = zone(series, g.apexDist - APEX_ZONE_M, g.apexDist + APEX_ZONE_M);
  const exit = zone(series, g.apexDist + APEX_ZONE_M, g.lineEnd);
  let apexIn = NaN;
  let exitOut = NaN;
  if (apex.length >= MIN_ZONE_SAMPLES) {
    const pApex = Math.max(...apex.map((i) => series.lat[i] * s));
    let wi = widthOn(series, apex, s);
    if (!Number.isFinite(wi) && refW && refW.wi > 0) wi = refW.wi;
    if (Number.isFinite(wi)) apexIn = wi - pApex;
  }
  if (exit.length >= MIN_ZONE_SAMPLES) {
    const pExit = Math.min(...exit.map((i) => series.lat[i] * s));
    let wo = widthOn(series, exit, -s);
    if (!Number.isFinite(wo) && refW && refW.wo > 0) wo = refW.wo;
    if (Number.isFinite(wo)) exitOut = wo + pExit;
  }
  return { apexIn, exitOut };
}

/**
 * Trajectoire de référence d'un virage, ou `null` si l'intérieur ne se lit pas
 * (pas de déplacement net de la réf, données latérales absentes).
 */
export function refCornerLine(series: LineSeries, g: LineGeom): RefCornerLine | null {
  // Placement avant d'inscrire la voiture : au point de freinage (au plus tard 60 m avant l'apex).
  const turnIn = Math.min(g.brakeDist, g.apexDist - 60);
  const entry = zone(series, turnIn - 20, turnIn + 10);
  const apex = zone(series, g.apexDist - APEX_ZONE_M, g.apexDist + APEX_ZONE_M);
  if (entry.length < 2 || apex.length < MIN_ZONE_SAMPLES) return null;
  const lb = median(entry.map((i) => series.lat[i]));
  let la = lb;
  for (const i of apex) if (Math.abs(series.lat[i] - lb) > Math.abs(la - lb)) la = series.lat[i];
  if (Math.abs(la - lb) < SWING_MIN_M) return null;
  const s: 1 | -1 = la > lb ? 1 : -1;
  const all = zone(series, turnIn - 20, g.lineEnd);
  const wi = widthOn(series, all, s);
  const wo = widthOn(series, all, -s);
  const m = measureLine(series, g, s, { wi: Number.isFinite(wi) ? wi : 0, wo: Number.isFinite(wo) ? wo : 0 });
  if (!Number.isFinite(m.apexIn) && !Number.isFinite(m.exitOut)) return null;
  const r1 = (x: number) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : NaN);
  return {
    s,
    wi: Number.isFinite(wi) ? r1(wi) : 0,
    wo: Number.isFinite(wo) ? r1(wo) : 0,
    a: r1(m.apexIn),
    x: r1(m.exitOut),
  };
}

/** Trajectoires de réf rangées dans `meta_json` (clé `line`) ; `{}` si absentes. */
export function refLinesFromMeta(metaJson: string | undefined | null): Record<string, RefCornerLine> {
  if (!metaJson) return {};
  try {
    const m = JSON.parse(metaJson) as { line?: Record<string, Partial<RefCornerLine>> };
    const out: Record<string, RefCornerLine> = {};
    for (const [uid, l] of Object.entries(m.line ?? {})) {
      if (!l || (l.s !== 1 && l.s !== -1)) continue;
      out[uid] = {
        s: l.s,
        wi: Number(l.wi) || 0,
        wo: Number(l.wo) || 0,
        // JSON n'a pas de NaN : une valeur absente reste inconnue.
        a: typeof l.a === "number" ? l.a : NaN,
        x: typeof l.x === "number" ? l.x : NaN,
      };
    }
    return out;
  } catch {
    return {};
  }
}

// ── Jugement ─────────────────────────────────────────────────────────────────

/** Un passage mesuré, prêt à juger (événement moteur `corner-line`). */
export interface CornerLinePass {
  corner_uid: string;
  n: number;
  lapNum: number;
  metrics: LineMetrics;
  /** Temps perdu vs la réf de l'entrée à la fin de la zone de sortie (s) ; null sans réf. */
  dt: number | null;
  tainted: boolean;
  ctx: CornerContext;
}

/** Conseil de trajectoire prêt à dire (même forme que les conseils de relais). */
export interface LineAdvisory {
  kind: "line-apex" | "line-exit";
  suffix: "vCornerMissedApex" | "vCornerExitUnused";
  vars: { n: number; d: number };
  corner: number;
  corner_uid: string;
  /** Écart exact à la réf (m). */
  magnitude: number;
  unit: "m";
}

interface LineHit {
  lap: number;
  apexGap: number;
  exitGap: number;
  dt: number | null;
}

interface LineCornerState {
  hist: LineHit[];
  said: Partial<Record<LineAdvisory["kind"], number>>;
}

export interface LineJudgeState {
  corners: Map<string, LineCornerState>;
  /** Tour du dernier conseil de trajectoire (un seul par tour). */
  lastSaidLap: number;
}

export function createLineJudge(): LineJudgeState {
  return { corners: new Map(), lastSaidLap: -1 };
}

/** Passage à taire (mêmes inhibiteurs que les diagnostics, §6). */
export function lineMuted(p: Pick<CornerLinePass, "tainted" | "ctx">): boolean {
  const c = p.ctx;
  return (
    p.tainted ||
    c.wheelFlat ||
    c.spin ||
    c.impact > IMPACT_MUTE ||
    c.yellow ||
    // Trafic : une ligne de défense ou d'attaque n'est pas une erreur de trajectoire.
    c.gapAheadEntry < 1.5 ||
    c.gapBehindMin < 1.0
  );
}

/**
 * Juge un passage contre la trajectoire de réf du virage. Renvoie au plus un
 * conseil (corde avant sortie : une corde manquée gâche souvent la sortie).
 */
export function judgeLine(
  st: LineJudgeState,
  p: CornerLinePass,
  ref: RefCornerLine | undefined,
  cfg: { calibrationLaps: number; level: DriverLevel },
): LineAdvisory | null {
  if (!ref || lineMuted(p)) return null;
  const apexGap = p.metrics.apexIn - ref.a;
  const exitGap = p.metrics.exitOut - ref.x;
  if (!Number.isFinite(apexGap) && !Number.isFinite(exitGap)) return null;
  let cs = st.corners.get(p.corner_uid);
  if (!cs) {
    cs = { hist: [], said: {} };
    st.corners.set(p.corner_uid, cs);
  }
  cs.hist.push({ lap: p.lapNum, apexGap, exitGap, dt: p.dt });
  if (cs.hist.length > HIST_N) cs.hist.shift();
  if (cfg.calibrationLaps < CALIBRATION_LAPS) return null;
  if (st.lastSaidLap === p.lapNum) return null;

  const floor = GAP_FLOOR[cfg.level];
  const tries: { kind: LineAdvisory["kind"]; refTight: boolean; gap: (h: LineHit) => number; thr: number }[] = [
    { kind: "line-apex", refTight: ref.a <= REF_TIGHT_M, gap: (h) => h.apexGap, thr: floor },
    { kind: "line-exit", refTight: ref.x <= REF_TIGHT_M, gap: (h) => h.exitGap, thr: floor + EXIT_EXTRA_M },
  ];
  for (const t of tries) {
    if (!t.refTight) continue;
    const hits = cs.hist.filter((h) => t.gap(h) >= t.thr);
    if (hits.length < CONFIRM_N || !(t.gap(cs.hist[cs.hist.length - 1]) >= t.thr)) continue;
    const dts = hits.map((h) => h.dt).filter((x): x is number => x != null);
    if (dts.length < CONFIRM_N || !(median(dts) >= DT_MIN_S)) continue;
    const last = cs.said[t.kind];
    if (last != null && p.lapNum - last < COOLDOWN_LAPS) continue;
    cs.said[t.kind] = p.lapNum;
    st.lastSaidLap = p.lapNum;
    const mag = median(hits.map(t.gap));
    return {
      kind: t.kind,
      suffix: t.kind === "line-apex" ? "vCornerMissedApex" : "vCornerExitUnused",
      vars: { n: p.n, d: Math.max(1, Math.round(mag)) },
      corner: p.n,
      corner_uid: p.corner_uid,
      magnitude: mag,
      unit: "m",
    };
  }
  return null;
}

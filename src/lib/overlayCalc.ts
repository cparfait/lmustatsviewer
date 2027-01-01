/**
 * Calculs purs des widgets d'overlay (classement, relatif, rival, consommation par
 * tour, placement du panneau de réglage). Sans React ni Tauri : testés dans
 * `pure.suite.ts`.
 */

import type { LiveStanding } from "./api";
import { gapBetween, isMulticlass } from "./livePosition";

// ── Lissage ──

/** Part du chemin parcourue par image à 60 images/s (réglage d'origine). */
const SMOOTH_60 = 0.25;

/**
 * Part du chemin à parcourir après `dtMs` ms : la même vitesse d'amorti quel que soit le
 * nombre d'images par seconde (à 144 images/s, 0,25 par image amortissait 2,4 fois trop vite).
 */
export function smoothingFactor(dtMs: number): number {
  return dtMs > 0 ? 1 - Math.pow(1 - SMOOTH_60, (dtMs * 60) / 1000) : 0;
}

// ── Écarts ──────────────────────────────────────────────────────────────────

/** Écart affichable : en secondes, ou en tours quand il dépasse un tour. */
export type Gap = { kind: "time"; v: number } | { kind: "laps"; v: number } | null;

/** Écart de `behind` sur `ahead` (null si `behind` est la référence elle-même). */
function gapFrom(ahead: LiveStanding, behind: LiveStanding, standings: readonly LiveStanding[], trackLen: number): Gap {
  if (ahead === behind) return null;
  // Un tour de différence au compteur mais moins d'un tour en piste : en secondes (audit L-11).
  const v = gapBetween(ahead, behind, standings, trackLen);
  const laps = behind.laps_behind_leader - ahead.laps_behind_leader;
  return v == null && laps > 0 ? { kind: "laps", v: laps } : { kind: "time", v: v ?? 0 };
}

/** « +1.7 », « +2L », « — ». */
export function fmtGap(g: Gap): string {
  if (!g) return "—";
  return g.kind === "laps" ? `+${g.v}L` : `+${g.v.toFixed(1)}`;
}

// ── Classement ──────────────────────────────────────────────────────────────

export interface StandingLine {
  s: LiveStanding;
  /** Numéro affiché (classe ou générale). */
  pos: number;
  /** Écart au premier de la liste (leader général, ou de classe en « ma classe »). */
  leaderGap: Gap;
  /** Écart à la voiture juste devant dans la liste. */
  interval: Gap;
}

export interface StandingsView {
  lines: StandingLine[];
  /** Index après lequel un séparateur « … » coupe la liste (-1 : aucun). */
  splitAfter: number;
}

/**
 * Classement affiché : les `top` premiers puis une fenêtre autour du joueur, pour
 * qu'il soit toujours visible même au-delà des `max` premières lignes. En « ma
 * classe », seules les voitures de sa classe, numérotées dans la classe.
 */
export function standingsView(
  standings: LiveStanding[],
  opts: { max: number; classOnly: boolean; classNumbers: boolean; top?: number; trackLen?: number },
  /** Classement complet, si `standings` n'en est qu'une partie (écarts de place en place). */
  field: readonly LiveStanding[] = standings,
): StandingsView {
  const me = standings.find((s) => s.is_player);
  const all = [...standings].sort((a, b) => a.position - b.position);
  const pool = opts.classOnly && me ? all.filter((s) => s.vehicle_class === me.vehicle_class) : all;
  const max = Math.max(1, opts.max);
  const useClass = opts.classOnly || opts.classNumbers;

  let picked: LiveStanding[];
  let splitAfter = -1;
  const pi = me ? pool.indexOf(me) : -1;
  if (pool.length <= max || pi < max) {
    picked = pool.slice(0, max);
  } else {
    const top = Math.min(Math.max(1, opts.top ?? 3), max - 1);
    const win = max - top;
    let start = pi - Math.floor((win - 1) / 2);
    start = Math.min(Math.max(start, top), pool.length - win);
    picked = [...pool.slice(0, top), ...pool.slice(start, start + win)];
    if (start > top) splitAfter = top - 1;
  }

  const leader = pool[0];
  const lines = picked.map((s) => {
    const i = pool.indexOf(s);
    return {
      s,
      pos: useClass && s.class_position > 0 ? s.class_position : s.position,
      leaderGap: leader ? gapFrom(leader, s, field, opts.trackLen ?? 0) : null,
      interval: i > 0 ? gapFrom(pool[i - 1], s, field, opts.trackLen ?? 0) : null,
    };
  });
  return { lines, splitAfter };
}

// ── Classement par classe ───────────────────────────────────────────────────

export interface ClassGroup {
  cls: string;
  /** Voitures engagées dans la classe. */
  total: number;
  /** Classe du joueur. */
  mine: boolean;
  lines: StandingLine[];
  splitAfter: number;
}

/**
 * Partage `max` lignes entre les classes : chacune garde son leader, celle du joueur
 * (`mine`, -1 sans joueur) prend au moins la moitié, les autres montent à trois, puis
 * les lignes en trop vont à la classe du joueur et enfin aux autres.
 */
export function shareRows(sizes: number[], mine: number, max: number): number[] {
  const out = sizes.map(() => 0);
  let left = max;
  const upTo = (i: number, n: number) => {
    const add = Math.max(0, Math.min(Math.min(n, sizes[i]) - out[i], left));
    out[i] += add;
    left -= add;
  };
  const others = sizes.map((_, i) => i).filter((i) => i !== mine);
  if (mine >= 0) upTo(mine, 1);
  for (const i of others) upTo(i, 1);
  if (mine >= 0) upTo(mine, Math.ceil(max / 2));
  for (const n of [2, 3]) for (const i of others) upTo(i, n);
  if (mine >= 0) upTo(mine, max);
  for (let n = 4; left > 0 && n <= max; n++) for (const i of others) upTo(i, n);
  return out;
}

/**
 * Classement groupé par classe, dans l'ordre de la voiture la mieux placée. Les écarts
 * partent du leader de la classe. Le joueur reste visible dans la sienne.
 */
export function classStandingsView(
  standings: LiveStanding[],
  opts: { max: number; classOnly: boolean; classNumbers: boolean; trackLen?: number },
): ClassGroup[] {
  const by = new Map<string, LiveStanding[]>();
  for (const s of [...standings].sort((a, b) => a.position - b.position)) {
    const list = by.get(s.vehicle_class);
    if (list) list.push(s);
    else by.set(s.vehicle_class, [s]);
  }
  const me = standings.find((s) => s.is_player);
  let pools = [...by.entries()];
  if (opts.classOnly && me) pools = pools.filter(([cls]) => cls === me.vehicle_class);
  const mine = pools.findIndex(([cls]) => cls === me?.vehicle_class);
  const rows = shareRows(pools.map(([, p]) => p.length), mine, Math.max(1, opts.max));
  return pools
    .map(([cls, pool], i) => ({
      cls,
      total: pool.length,
      mine: i === mine,
      // Peu de lignes : le leader, puis une fenêtre autour du joueur.
      ...(rows[i] > 0
        ? standingsView(pool, { max: rows[i], classOnly: false, classNumbers: opts.classNumbers, top: rows[i] >= 6 ? 3 : 1, trackLen: opts.trackLen }, standings)
        : { lines: [], splitAfter: -1 }),
    }))
    .filter((g) => g.lines.length > 0);
}

// ── Relatif ─────────────────────────────────────────────────────────────────

export interface RelativeLine {
  s: LiveStanding;
  /** Écart estimé en secondes : négatif = devant sur la piste, positif = derrière. */
  gap: number;
  /** Tours d'avance (> 0) ou de retard (< 0) au classement sur le joueur. */
  lapDiff: number;
}

/**
 * Relatif par **position sur la piste** (`lap_dist`), comme un spotter : qui est
 * physiquement devant ou derrière, retardataires compris. L'écart en secondes est
 * estimé à partir du tour de référence du joueur. Sans longueur de tour connue, repli
 * sur l'écart au leader (ancienne méthode, sans retardataires).
 */
export function relativeView(
  standings: LiveStanding[],
  trackLen: number,
  side: number,
  race = true,
): RelativeLine[] {
  const me = standings.find((s) => s.is_player);
  if (!me) return [];
  let lines: RelativeLine[];
  if (trackLen > 0) {
    const ref =
      me.best_lap_time > 0 ? me.best_lap_time : me.last_lap_time > 0 ? me.last_lap_time : 120;
    const progMe = me.total_laps + me.lap_dist / trackLen;
    lines = standings.map((s) => {
      let d = s.lap_dist - me.lap_dist;
      if (d > trackLen / 2) d -= trackLen;
      if (d < -trackLen / 2) d += trackLen;
      const prog = s.total_laps + s.lap_dist / trackLen;
      return {
        s,
        gap: s === me ? 0 : (-d / trackLen) * ref,
        // Tours d'écart en course seulement : en essais, le compteur ne dit rien (audit L-5).
        lapDiff: s === me || !race ? 0 : Math.round(prog - progMe - d / trackLen),
      };
    });
  } else {
    lines = standings.map((s) => ({
      s,
      gap: s.time_behind_leader - me.time_behind_leader,
      lapDiff: 0,
    }));
  }
  lines.sort((a, b) => a.gap - b.gap);
  const pi = lines.findIndex((l) => l.s === me);
  return lines.slice(Math.max(0, pi - side), pi + side + 1);
}

/** Vrai duel en piste : en course, même classe, même tour, moins d'une seconde, personne au stand. */
export function isCloseDuel(line: RelativeLine, me: LiveStanding, race: boolean): boolean {
  const { s, gap, lapDiff } = line;
  return race && !s.is_player && s.vehicle_class === me.vehicle_class && lapDiff === 0 && Math.abs(gap) < 1 && !s.in_pits && !me.in_pits;
}

// ── Rival ───────────────────────────────────────────────────────────────────

export interface RivalView {
  ahead: LiveStanding | null;
  behind: LiveStanding | null;
  /** Écart (s) avec la voiture devant / derrière ; null si un tour ou plus. */
  gapAhead: number | null;
  gapBehind: number | null;
}

/**
 * Voitures juste devant et juste derrière **dans la classe du joueur** en
 * multiclasse (une Hypercar qui double une GT3 n'est pas son rival).
 */
export function rivalView(standings: LiveStanding[], trackLen = 0): RivalView {
  const me = standings.find((s) => s.is_player);
  if (!me) return { ahead: null, behind: null, gapAhead: null, gapBehind: null };
  const multi = isMulticlass(standings);
  const pool = [...standings]
    .filter((s) => !multi || s.vehicle_class === me.vehicle_class)
    .sort((a, b) => a.position - b.position);
  const i = pool.indexOf(me);
  const ahead = i > 0 ? pool[i - 1] : null;
  const behind = i >= 0 && i < pool.length - 1 ? pool[i + 1] : null;
  return {
    ahead,
    behind,
    gapAhead: ahead ? gapBetween(ahead, me, standings, trackLen) : null,
    gapBehind: behind ? gapBetween(me, behind, standings, trackLen) : null,
  };
}

/** Tours pour combler `gap` à `trend` s/tour (négatif = on reprend du temps) ; null sinon. */
export function catchLaps(gap: number | null, trend: number | null): number | null {
  if (gap == null || trend == null || trend >= -0.02) return null;
  const n = Math.ceil(gap / -trend);
  return n > 0 && n < 100 ? n : null;
}

// ── Consommation par tour ───────────────────────────────────────────────────

/** Relevé d'une grandeur décroissante au passage de chaque tour (énergie, usure). */
export interface LapRateState {
  lap: number;
  /** Valeurs relevées aux derniers passages, la plus récente en dernier. */
  samples: number[];
}

export const EMPTY_LAP_RATE: LapRateState = { lap: -1, samples: [] };

/**
 * Relève `value` quand le tour change. Une hausse (plein, changement de pneus)
 * ou un retour en arrière du compteur repart de zéro. Garde `keep` + 1 relevés.
 * `skip` : tour neutralisé ou passé par les stands, qui use bien moins. Il ne compte pas, la
 * moyenne d'avant reste (audit du 31/12, C-1).
 */
export function stepLapRate(
  st: LapRateState,
  lap: number,
  value: number,
  keep = 4,
  skip = false,
): LapRateState {
  if (!Number.isFinite(value)) return st;
  if (lap === st.lap) return st;
  // Premier relevé ou compteur revenu en arrière : on est en cours de tour, pas sur la ligne.
  // Le relevé suivant, lui, tombe sur un passage (audit 2026-12-19, L-4).
  if (st.lap < 0 || lap < st.lap) return { lap, samples: [] };
  const last = st.samples[st.samples.length - 1];
  if (last != null && value > last + 1e-6) return { lap, samples: [value] };
  if (skip) return { lap, samples: last == null ? [value] : st.samples.map((x) => x - (last - value)) };
  return { lap, samples: [...st.samples, value].slice(-(keep + 1)) };
}

/**
 * Le tour en cours a-t-il vu une neutralisation ou les stands ? Rendu à la ligne, pour le tour
 * qui vient de finir (mêmes règles que l'ingénieur).
 */
export class LapQuality {
  private lap = -1;
  private neutral = false;
  private pitted = false;
  /** Tour bouclé à cette trame, sinon `null`. */
  update(lap: number, neutral: boolean, inPits: boolean): { neutral: boolean; pitted: boolean } | null {
    const done = this.lap >= 0 && lap > this.lap ? { neutral: this.neutral, pitted: this.pitted || inPits } : null;
    if (lap !== this.lap) {
      this.lap = lap;
      this.neutral = false;
      this.pitted = false;
    }
    if (neutral) this.neutral = true;
    if (inPits) this.pitted = true;
    return done;
  }
}

/** Baisse moyenne par tour ; null sans au moins un tour complet mesuré. */
export function ratePerLap(st: LapRateState): number | null {
  const n = st.samples.length;
  if (n < 2) return null;
  const r = (st.samples[0] - st.samples[n - 1]) / (n - 1);
  return r > 0 ? r : null;
}

// ── Panneau de réglage dans l'overlay ───────────────────────────────────────

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type PanelSide = "below" | "above" | "right" | "left" | "inside";

export interface PanelPlacement {
  x: number;
  y: number;
  side: PanelSide;
  /** Hauteur maximale (le contenu défile au-delà). */
  maxHeight: number;
}

/** Écran qui contient le centre du rectangle, sinon le plus proche. */
export function screenOf(r: Rect, screens: Rect[]): Rect | null {
  if (screens.length === 0) return null;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const inside = screens.find((s) => cx >= s.x && cx < s.x + s.w && cy >= s.y && cy < s.y + s.h);
  if (inside) return inside;
  let best = screens[0];
  let bestD = Infinity;
  for (const s of screens) {
    const dx = Math.max(s.x - cx, 0, cx - (s.x + s.w));
    const dy = Math.max(s.y - cy, 0, cy - (s.y + s.h));
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * Place le panneau de réglage d'un widget pour qu'il soit entièrement visible sur
 * l'écran du widget : dessous, sinon dessus, à droite, à gauche ; à défaut, dans
 * l'écran au plus près du widget. Jamais à cheval sur deux écrans.
 */
export function placePanel(
  anchor: Rect,
  panel: { w: number; h: number },
  screens: Rect[],
  margin = 8,
  gap = 6,
): PanelPlacement {
  const scr = screenOf(anchor, screens) ?? { x: 0, y: 0, w: 1e5, h: 1e5 };
  const left = scr.x + margin;
  const top = scr.y + margin;
  const right = scr.x + scr.w - margin;
  const bottom = scr.y + scr.h - margin;
  const maxHeight = Math.max(80, bottom - top);
  const h = Math.min(panel.h, maxHeight);
  const w = panel.w;
  const xAligned = clamp(anchor.x, left, right - w);
  const yAligned = clamp(anchor.y, top, bottom - h);

  const below = anchor.y + anchor.h + gap;
  if (below + h <= bottom) return { x: xAligned, y: below, side: "below", maxHeight };
  const above = anchor.y - gap - h;
  if (above >= top) return { x: xAligned, y: above, side: "above", maxHeight };
  const toRight = anchor.x + anchor.w + gap;
  if (toRight + w <= right) return { x: toRight, y: yAligned, side: "right", maxHeight };
  const toLeft = anchor.x - gap - w;
  if (toLeft >= left) return { x: toLeft, y: yAligned, side: "left", maxHeight };
  return { x: xAligned, y: clamp(below, top, bottom - h), side: "inside", maxHeight };
}

// ── Aimantation en mode Édition ─────────────────────────────────────────────

/**
 * Aimante un widget déplacé (rectangle `r`) sur les bords des écrans et des autres
 * widgets à moins de `dist` px. Renvoie la nouvelle position du coin haut-gauche.
 */
export function snapRect(r: Rect, others: Rect[], screens: Rect[], dist = 8): { x: number; y: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const s of screens) {
    xs.push(s.x, s.x + s.w);
    ys.push(s.y, s.y + s.h);
  }
  for (const o of others) {
    xs.push(o.x, o.x + o.w);
    ys.push(o.y, o.y + o.h);
  }
  const pick = (start: number, size: number, lines: number[]): number => {
    let best = start;
    let bestD = dist + 1;
    for (const l of lines) {
      for (const cand of [l, l - size]) {
        const d = Math.abs(cand - start);
        if (d < bestD) {
          bestD = d;
          best = cand;
        }
      }
    }
    return best;
  };
  return { x: pick(r.x, r.w, xs), y: pick(r.y, r.h, ys) };
}

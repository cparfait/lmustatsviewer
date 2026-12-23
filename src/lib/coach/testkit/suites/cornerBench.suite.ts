/**
 * Banc d'essai des virages (étude « gestion des virages » du 22/12, étape 1).
 *
 * 95 vrais tours LMU, 29 tracés, tirés du dépôt public `vasco-duarte-oikosofy/lap-telemetry`
 * (licence MIT, `data/corner-bench/LICENSE-lap-telemetry.txt`). Nos méthodes sont notées à côté
 * de méthodes d'autres outils, réécrites d'après leur principe (aucun code repris).
 *
 * Garde-fous : nos scores ne doivent pas baisser sous `BASELINE` ; aucune entrée de virage ne
 * doit être placée avant le sommet du virage précédent. Un changement voulu qui baisse un score
 * met à jour `BASELINE` avec une ligne au journal.
 *
 * Tableau détaillé par circuit : `CORNER_BENCH=1 npm test`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { section, ok } from "../assert";
import { detectCorners } from "@/lib/telemetry/corners";
import { detectTrackCorners } from "@/lib/trackCorners";
import {
  decodeLap,
  entryAudit,
  lapOutline,
  scoreMethod,
  type ApexMethod,
  type BenchLap,
  type BenchScore,
  type BenchTrackRaw,
  type CutCorner,
} from "@/lib/telemetry/cornerBench";

const DIR = "src/lib/coach/testkit/data/corner-bench";

function loadTracks(): { track: string; laps: BenchLap[] }[] {
  return readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const raw = JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")) as BenchTrackRaw;
      return { track: raw.track, laps: raw.laps.map((l) => decodeLap(l, raw.step)) };
    });
}

// ── Méthodes de LMU Stats Viewer ────────────────────────────────────────────
const apexOf = (c: { apexDist?: number; brakeDist: number }) => c.apexDist ?? c.brakeDist;
const lsvSpeed: ApexMethod = (l) => detectCorners(l.speed, l.brake, l.dist).map(apexOf);
const lsvFine: ApexMethod = (l) => detectCorners(l.speed, l.brake, l.dist, { fine: true }).map(apexOf);
const lsvTrack: ApexMethod = (l) => {
  const o = lapOutline(l);
  return detectTrackCorners(o.pts, o.dists).map((c) => c.dist);
};

// ── Méthodes d'autres outils, réécrites d'après leur principe ───────────────
/** Lissage de la vitesse sur ±`halfM`. */
function smooth(v: number[], dist: number[], halfM: number): number[] {
  const step = (dist[1] ?? 1) - (dist[0] ?? 0);
  const w = Math.max(1, Math.round(halfM / step));
  return v.map((_, i) => {
    let s = 0;
    let c = 0;
    for (let k = Math.max(0, i - w); k <= Math.min(v.length - 1, i + w); k++) {
      s += v[k];
      c++;
    }
    return s / c;
  });
}

/** Creux de vitesse : minimum local, remontée d'au moins `dropKmh` des deux côtés sur ±`winM`, fusion à `mergeM`. */
function speedDips(dropKmh: number, winM: number, mergeM: number): ApexMethod {
  return (l) => {
    const sp = smooth(l.speed, l.dist, 12);
    const step = (l.dist[1] ?? 1) - (l.dist[0] ?? 0);
    const w = Math.max(1, Math.round(winM / step));
    const out: number[] = [];
    for (let i = 1; i < sp.length - 1; i++) {
      if (!(sp[i] <= sp[i - 1] && sp[i] < sp[i + 1])) continue;
      let left = sp[i];
      let right = sp[i];
      for (let k = 1; k <= w; k++) {
        if (i - k >= 0) left = Math.max(left, sp[i - k]);
        if (i + k < sp.length) right = Math.max(right, sp[i + k]);
      }
      if (Math.min(left, right) - sp[i] < dropKmh) continue;
      const d = l.dist[i];
      const last = out.length - 1;
      if (last >= 0 && d - out[last] < mergeM) {
        if (sp[i] < sp[Math.round(out[last] / step)]) out[last] = d;
      } else out.push(d);
    }
    return out;
  };
}

/** Courbure du tracé avec un rayon plus large (principe Jimmyn0 / RaceIQ : arcs < 400 m). */
const arcs400: ApexMethod = (l) => {
  const o = lapOutline(l);
  return detectTrackCorners(o.pts, o.dists, { maxRadiusM: 400 }).map((c) => c.dist);
};

/** Mixte vitesse + courbure (principe simdash) : union, doublons à moins de 70 m fusionnés. */
const mixed: ApexMethod = (l) => {
  const speed = lsvFine(l);
  const all = [...speed, ...lsvTrack(l).filter((g) => !speed.some((s) => Math.abs(s - g) < 70))];
  return all.sort((a, b) => a - b);
};

const METHODS: { name: string; ours: boolean; fn: ApexMethod }[] = [
  { name: "LSV vitesse (défaut)", ours: true, fn: lsvSpeed },
  { name: "LSV vitesse (fine)", ours: true, fn: lsvFine },
  { name: "LSV tracé", ours: true, fn: lsvTrack },
  { name: "Creux 10 km/h, fusion 110 m (AOR)", ours: false, fn: speedDips(10, 150, 110) },
  { name: "Creux 18 km/h, fusion 80 m (julianmackrel)", ours: false, fn: speedDips(18, 150, 80) },
  { name: "Arcs rayon < 400 m (Jimmyn0, RaceIQ)", ours: false, fn: arcs400 },
  { name: "Mixte vitesse + tracé (simdash)", ours: false, fn: mixed },
];

/**
 * Scores de départ de nos méthodes (23/12/2026, avant tout correctif). Ne pas les baisser sans
 * décision écrite. Tolérance : 0,5 point de virages trouvés, 0,05 virage en trop par tour,
 * 1 point de stabilité.
 */
const BASELINE: Record<string, { found: number; extra: number; stable: number }> = {
  "LSV vitesse (défaut)": { found: 0.56, extra: 0.24, stable: 0.636 },
  "LSV vitesse (fine)": { found: 0.594, extra: 0.27, stable: 0.773 },
  "LSV tracé": { found: 0.791, extra: 0.74, stable: 0.848 },
};

const cutOf = (fine: boolean) => (l: BenchLap): CutCorner[] =>
  detectCorners(l.speed, l.brake, l.dist, { fine }).map((c) => ({ entry: c.brakeDist, apex: apexOf(c) }));

const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
const line = (name: string, s: BenchScore) =>
  `  ${name.padEnd(44)} ${pct(s.found).padStart(7)}  ${s.extra.toFixed(2).padStart(5)}  ${pct(s.stable).padStart(7)}`;

/**
 * Cas de Fuji en petit : ligne droite rapide, virage A freiné, puis virage B pris sans freiner
 * plus loin. L'entrée de B ne doit pas remonter dans la ligne droite d'avant A.
 */
function entryCase(): void {
  section("virages — entrée d'un virage sans freinage");
  const dist: number[] = [];
  const speed: number[] = [];
  const brake: number[] = [];
  const at = (d: number): [number, number] => {
    if (d < 600) return [280, 0]; // ligne droite
    if (d < 750) return [280 - ((d - 600) / 150) * 180, 80]; // freinage de A
    if (d < 800) return [100, 0]; // sommet de A
    if (d < 1100) return [100 + ((d - 800) / 300) * 120, 0]; // réaccélération
    if (d < 1200) return [220 - ((d - 1100) / 100) * 50, 0]; // B, levée sans frein
    return [170 + Math.min(100, (d - 1200) / 4), 0];
  };
  for (let d = 0; d <= 2000; d += 6) {
    const [v, b] = at(d);
    dist.push(d);
    speed.push(v);
    brake.push(b);
  }
  const cs = detectCorners(speed, brake, dist);
  ok(cs.length === 2, `deux virages (${cs.length})`);
  const [a, b] = cs;
  if (a && b) {
    ok(b.brakeDist >= (a.apexDist ?? 0), `l'entrée de B (${b.brakeDist} m) est après le sommet de A (${a.apexDist} m)`);
    ok(b.brakeDist > 1000 && b.brakeDist < (b.apexDist ?? 0), `l'entrée de B est au point le plus rapide avant B (${b.brakeDist} m)`);
    ok(a.brakeDist >= 590 && a.brakeDist <= 610, `l'entrée de A reste au début du freinage (${a.brakeDist} m)`);
  }
}

export function run(): void {
  entryCase();
  section("banc d'essai des virages — vrais tours LMU");
  const tracks = loadTracks();
  const lapCount = tracks.reduce((s, t) => s + t.laps.length, 0);
  ok(lapCount >= 90, `au moins 90 tours chargés (${lapCount})`);

  const detail = process.env.CORNER_BENCH === "1";
  const rows: string[] = [`  ${"Méthode".padEnd(44)} trouvés  trop/tour  stables`];
  for (const m of METHODS) {
    const s = scoreMethod(tracks, m.fn);
    rows.push(line(m.name, s));
    if (detail) for (const t of s.tracks) rows.push(`      ${t.track.padEnd(40)} ${pct(t.found).padStart(7)}  ${t.extra.toFixed(2).padStart(5)}  ${pct(t.stable).padStart(7)}  (${t.laps} tours, ${t.official.toFixed(0)} virages)`);
    if (!m.ours) continue;
    const b = BASELINE[m.name];
    if (!b) continue;
    ok(s.found >= b.found - 0.005, `${m.name} : virages trouvés ${pct(s.found)} ≥ ${pct(b.found)}`);
    ok(s.extra <= b.extra + 0.05, `${m.name} : virages en trop ${s.extra.toFixed(2)} ≤ ${b.extra.toFixed(2)}`);
    ok(s.stable >= b.stable - 0.01, `${m.name} : stabilité ${pct(s.stable)} ≥ ${pct(b.stable)}`);
  }
  const scored = scoreMethod(tracks, lsvSpeed);
  ok(scored.tracks.length >= 10, `au moins 10 circuits notés (${scored.tracks.length} ; les autres n'ont pas de fiche qui colle)`);

  for (const fine of [false, true]) {
    const a = entryAudit(tracks, cutOf(fine));
    ok(a.beforePrevApex === 0, `entrées ${fine ? "fines" : "par défaut"} : aucune avant le sommet du virage précédent (${a.beforePrevApex})`);
    rows.push(
      `  Entrées (${fine ? "fine" : "défaut"}) : ${a.beforePrevApex} avant le sommet précédent sur ${a.corners} virages ; ` +
        `${a.wrongComparisons}/${a.comparisons} comparaisons fausses d'au moins 0,10 s (pire ${a.worstS.toFixed(2)} s) ; ` +
        `pire virage faux dans ${a.wrongWorst}`,
    );
  }
  console.log(rows.join("\n"));
}

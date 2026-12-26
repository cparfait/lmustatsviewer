/**
 * Suite « cartes » : orientation commune, heatmap live, duel par mini-secteurs,
 * virages détectés + numérotation officielle, notes radio.
 */

import { readFileSync } from "node:fs";
import { section, ok, eq, approx } from "../assert";
import { fitTransform, heatSegments, nearestIndex, GAP_M, principalAngle, runIndices, splitRuns, tickNormal, trackTicks, type Pt } from "@/lib/trackMapGeom";
import { LiveHeat, miniDuel, deltaColor } from "@/lib/liveHeat";
import { detectTrackCorners, officialCornerLabels, cornerTableFor } from "@/lib/trackCorners";
import { CORNER_TABLE } from "@/data/cornerNames";
import { adjust, addRating, coachKey, familyOf, penalized, RadioLog, COACH_PENALTY_MS } from "@/lib/engineer/radioFeedback";
import { chaseRotationDeg, cumulative, distanceGapAt, headingAt, headingAtDist, indexAtOrAfter, interpAt, makeProjection, pedalRuns, pointAt, projectPoints, smoothAngle, smoothTrack, resampleByDist } from "@/lib/telemetry/studioGeom";
import { drivingRadar, focusGroups } from "@/lib/telemetry/drivingRadar";
import { activeStation, bodyMotion, bodySlip, carKind, carModel, deltaRate, groundHeights, pitchAt, kerbRuns, wheelSlipRatio, wheelTravel, LAP_COLORS, lineColors, nearestPointIndex, pedalShown, ramp, ribbonMesh, roadHeights, tvFov, tvStations, wallMesh, EXTRA_COLORS } from "@/lib/telemetry/studio3d";
import { classSolidColor } from "@/lib/staticData";
import { route } from "@/lib/engineer/router";
import atlanta from "../../../../../src-tauri/src/data/tracks/michelin_raceway_road_atlanta.json";
import longBeach from "../../../../../src-tauri/src/data/tracks/grand_prix_of_long_beach.json";
import lemansTrack from "../../../../../src-tauri/src/data/tracks/circuit_de_la_sarthe.json";
import { circuitCorners } from "@/lib/engineer/cornerVoice";
import { citedCorner } from "@/lib/engineer/cornerMute";
import spaTrack from "../../../../../src-tauri/src/data/tracks/circuit_de_spa_francorchamps_endurance.json";
import lagunaTrack from "../../../../../src-tauri/src/data/tracks/weathertech_raceway_laguna_seca.json";
import interlagosTrack from "../../../../../src-tauri/src/data/tracks/aut_dromo_jos_carlos_pace.json";

/** Tracé embarqué (bucket → point) → points + distances, dans l'ordre. */
function bundled(map: Record<string, [number, number]>): { pts: Pt[]; dists: number[] } {
  const keys = Object.keys(map)
    .filter((k) => /^\d+$/.test(k))
    .map(Number)
    .sort((a, b) => a - b);
  return { pts: keys.map((k) => map[String(k)]), dists: keys.map((k) => k * 20 + 10) };
}

export function run(): void {
  {
    // GPS arrondi et répété : les paliers deviennent une rampe, la longueur et les bouts tiennent.
    const stairs = [0, 0, 0, 3, 3, 3, 6, 6, 6, 9].map((v) => ({ x: v, y: v }));
    const sm = smoothTrack(stairs);
    eq(sm.length, stairs.length, "lissage : même nombre de points");
    eq([sm[0].y, sm[9].y], [0, 9], "lissage : extrémités en place");
    eq(sm.every((p, i) => i === 0 || p.y >= sm[i - 1].y), true, "lissage : plus de marche descendante");
    eq(Math.abs(sm[5].y - 5) < 0.6, true, "lissage : milieu sur la rampe");
  }

  section("studio3d (scène 3D du Studio)");
  {
    // Gain / perte : je perds 0,1 s sur les 100 premiers mètres, puis je regagne.
    const dist = Array.from({ length: 41 }, (_, i) => i * 5);
    const delta = dist.map((d) => (d <= 100 ? d * 0.001 : 0.1 - (d - 100) * 0.001));
    const rate = deltaRate(delta, dist, 10);
    ok(rate[10] > 0.0009 && rate[30] < -0.0009, "delta : perte puis gain par mètre");
    const cols = lineColors("delta", { throttle: [], brake: [], speed: [], gear: [], delta, dist }, dist.length);
    ok(cols[10][0] > cols[10][2] && cols[30][1] > cols[30][0], "delta : orange où je perds, vert où je gagne");
    const sp = lineColors("speed", { throttle: [], brake: [0, 0, 0, 80], speed: [100, 200, 300, 250], gear: [], dist: [0, 1, 2, 3] }, 4);
    ok(sp[0][2] > sp[0][0] && sp[2][1] > 0.9, "vitesse : lent bleu, rapide clair");
    eq(sp[3], [0xef / 255, 0x44 / 255, 0x44 / 255], "vitesse : freinage toujours rouge");
    const gr = lineColors("gear", { throttle: [], brake: [0, 50], speed: [], gear: [6, 6], dist: [] }, 2);
    ok(gr[0][0] < 0.99 || gr[0][1] > 0.5, "rapport : pas de rouge hors freinage");
    eq(gr[1], [0xef / 255, 0x44 / 255, 0x44 / 255], "rapport : freinage rouge");
    const ped = lineColors("pedals", { throttle: [80, 0, 0], brake: [0, 60, 0], speed: [], gear: [], dist: [] }, 3);
    eq([ped[0][1] > ped[0][0], ped[1][0] > ped[1][1]], [true, true], "pédales : vert accélérateur, rouge frein");
    eq(ramp([[0, 0, 0], [1, 1, 1]], 0.5), [0.5, 0.5, 0.5], "rampe : milieu");
    // D-111 : une couleur par tour, sans rouge au freinage ; rose et cyan de l'app.
    const lap = lineColors("lap", { throttle: [80, 0], brake: [0, 90], speed: [], gear: [], dist: [], lapColor: "#00ff00" }, 2);
    eq(lap, [[0, 1, 0], [0, 1, 0]], "par tour : une seule couleur, freinage compris");
    eq(LAP_COLORS.dark, { me: "#ff5475", ref: "#00b4d8" }, "par tour : couleurs de l'app");
    eq([pedalShown(88.4, 1), pedalShown(20, 16), pedalShown(undefined, undefined)], [{ pedal: "throttle", pct: 88 }, { pedal: "brake", pct: 16 }, { pedal: "throttle", pct: 0 }], "étiquette : frein dès qu'il est appuyé, sinon gaz");
    // Ruban : 1 m de large vers +x, point répété sans torsion, fermeture.
    const rb = ribbonMesh([[0, 2, 0], [5, 2, 0], [5, 2, 0], [10, 2, 0]], 1);
    const zs = [0, 1, 2, 3].map((k) => [rb.position[k * 6 + 2], rb.position[k * 6 + 5]]);
    eq(zs, [[-0.5, 0.5], [-0.5, 0.5], [-0.5, 0.5], [-0.5, 0.5]], "ruban : largeur constante, même sur un point répété");
    eq([rb.position[1], rb.index.length, ribbonMesh([[0, 0, 0], [5, 0, 0], [5, 0, 5]], 1, true).index.length], [2, 18, 18], "ruban : hauteur gardée, fermé = un quadrilatère de plus");
    // Hauteur du ruban de piste : pente de 10 % suivie au centimètre, repli hors piste.
    const secs = Array.from({ length: 30 }, (_, i) => i * 10);
    const hs = roadHeights([{ x: 5, y: 3 }, { x: 52, y: -4 }, { x: 100, y: 40 }], secs.map((x) => ({ x, y: -6 })), secs.map((x) => ({ x, y: 6 })), secs.map((x) => x * 0.1), [9, 9, 7]);
    eq(hs.map((h) => Math.round(h * 1000) / 1000), [0.5, 5.2, 7], "peinture : posée sur la piste en pente, repli hors piste");
    eq(nearestPointIndex([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }], 11, 3), 1, "clic : point le plus proche");

    // Virage à gauche (y vers le sud) sur un cercle : vibreur à la corde du côté intérieur.
    const L: { x: number; y: number }[] = [];
    const R: { x: number; y: number }[] = [];
    for (let k = 0; k < 120; k++) {
      const a = (k / 120) * 2 * Math.PI;
      L.push({ x: Math.cos(a) * 95, y: Math.sin(a) * 95 });
      R.push({ x: Math.cos(a) * 105, y: Math.sin(a) * 105 });
    }
    const runs = kerbRuns(L, R, { x: 96, y: 0 });
    eq(runs.map((r) => r.side), ["left", "right"], "vibreurs : corde intérieure, sortie extérieure");
    ok(runs[0].sections.includes(0) && runs[0].sections.length >= 5, "vibreurs : corde centrée sur l'apex");

    // Caméras TV sur un cercle parcouru : toutes à l'extérieur, la bonne au bon endroit.
    const circle: { x: number; y: number }[] = [];
    for (let k = 0; k <= 400; k++) {
      const a = (k / 400) * 2 * Math.PI;
      circle.push({ x: Math.cos(a) * 100, y: Math.sin(a) * 100 });
    }
    const cumC = cumulative(circle);
    const st = tvStations(circle, cumC, 100, 20);
    ok(st.length >= 5 && st.every((s) => Math.hypot(s.x, s.y) > 110), "TV : postes à l'extérieur du virage");
    eq(activeStation(st, st[2].at - 10), 2, "TV : poste actif à l'approche");
    ok(tvFov(400) < tvFov(40), "TV : focale resserrée de loin");
    eq(["Hypercar", "LMP2", "LMP2_ELMS", "LMP3", "LMGT3", "GTE", "", "Inconnue"].map(carKind), ["hypercar", "lmp2", "lmp2", "lmp3", "gt", "gt", "hypercar", "hypercar"], "modèle 3D selon la classe");
    eq(
      [carModel("BMW M4 LMGT3", "LMGT3"), carModel("BMW M4 LMGT3 Evo", "GT3"), carModel("BMW_M4_LMGT3_2023", null),
       carModel("BMW M Hybrid V8", "Hypercar"), carModel("Ferrari 296 LMGT3", "LMGT3"), carModel(null, "LMP2"),
       carModel("Chevrolet Camaro ZL1", "Innovative"), carModel("Camaro_ZL1_2023", "NASCAR")],
      ["bmw-m4-gt3", "bmw-m4-gt3", "bmw-m4-gt3", "hypercar", "gt", "lmp2", "chevrolet-camaro-nascar", "chevrolet-camaro-nascar"],
      "modèle propre à la voiture, sinon silhouette de la classe",
    );
    // Sol sous la trajectoire : ruban en pente douce (0 → 10 m sur 100 m), trajectoire décalée de 3 m.
    const centers = Array.from({ length: 11 }, (_, i) => ({ x: i * 10, y: 0 }));
    const sy = centers.map((c) => c.x / 10);
    const g = groundHeights([{ x: 0, y: 3 }, { x: 25, y: 3 }, { x: 100, y: -3 }], centers, sy);
    ok(Math.abs(g[0]) < 1e-9 && Math.abs(g[1] - 2.5) < 0.2 && Math.abs(g[2] - 10) < 1e-9, "hauteur du ruban sous la trajectoire, interpolée");
    const cum = Array.from({ length: 21 }, (_, i) => i * 5);
    ok(Math.abs(pitchAt(cum.map((d) => d * 0.1), cum, 10) - Math.atan(0.1)) < 1e-9, "pente : montée de 10 %");
    eq(pitchAt(cum.map(() => 3), cum, 10), 0, "pente : sol plat");
  }

  {
    section("studio3d — murs de relief et tours en plus");
    const w = wallMesh([[0, 10, 0], [5, 30, 0], [10, 20, 0]], 5);
    eq([w.position.length / 3, w.index.length], [6, 12], "deux sommets par point, un quadrilatère par tronçon");
    eq([w.position[1], w.position[4], w.position[7]], [10, 5, 30], "du bord jusqu'au sol");
    eq(w.top, [0.2, 1, 0.6], "hauteur dans le relief du tour");
    const all = (["dark", "light"] as const).flatMap((k) => [LAP_COLORS[k].me, LAP_COLORS[k].ref, ...EXTRA_COLORS[k]]);
    eq(new Set(all).size, 8, "une couleur propre à chaque tour, dans les deux thèmes");
    eq(resampleByDist([0, 5, 10, 25], [0, 10, 20], [0, 100, 200]), [0, 50, 100, 200], "tour relu mètre par mètre, tenu au bout");
  }

  section("studio3d — comportement de la voiture (roues, suspensions, glisse)");
  {
    const time = Array.from({ length: 101 }, (_, i) => i / 10);
    const tr = wheelTravel(time, [time.map(() => 10), time.map(() => 10), time.map(() => 10), time.map((t) => (t < 5 ? 10 : 0))]);
    ok(Math.abs(tr[0][100] - 100) < 1e-9, "roue libre : 10 m/s pendant 10 s = 100 m");
    ok(Math.abs(tr[3][100] - 50) < 0.6, "roue bloquée à mi-parcours : elle s'arrête de tourner");
    const sr = wheelSlipRatio([[20], [27.78], [27.78], [33]], [100]);
    ok(sr[0][0] < -0.15 && Math.abs(sr[1][0]) < 0.01 && sr[3][0] > 0.12, "blocage / roue libre / patinage");
    eq(wheelSlipRatio([[0]], [3])[0][0], 0, "pas de glissement compté à l'arrêt");
    const z = [0, 0, 0, 0, 0];
    const bm = bodyMotion([[0, 0.02, 0, 0, 0], z, [0, 0.02, 0, 0, 0], z]);
    ok(bm.roll[1] > 0 && Math.abs(bm.pitch[1]) < 1e-12 && bm.roll[0] === 0, "roulis : côté gauche enfoncé");
    const bp = bodyMotion([[0, 0.02, 0, 0, 0], [0, 0.02, 0, 0, 0], z, z]);
    ok(bp.pitch[1] > 0 && Math.abs(bp.roll[1]) < 1e-12, "tangage : avant qui plonge au freinage");

    // Slalom à 30 m/s ; de 20 à 22 s la caisse pivote de 10° par rapport à sa trajectoire, puis revient.
    const v = 30, dt = 0.04, N = 1000, track = 1.6;
    const pathHead = (t: number) => 0.6 * Math.sin((2 * Math.PI * t) / 8);
    const beta = (t: number) => (t > 20 && t < 22 ? ((10 * Math.PI) / 180) * Math.sin((Math.PI * (t - 20)) / 2) ** 2 : 0);
    const ts: number[] = [], pts: { x: number; y: number }[] = [];
    let x = 0, y = 0;
    for (let i = 0; i < N; i++) {
      const t = i * dt;
      ts.push(t);
      pts.push({ x, y });
      x += v * Math.cos(pathHead(t)) * dt;
      y += v * Math.sin(pathHead(t)) * dt;
    }
    const yawRate = ts.map((t) => (pathHead(t + 1e-3) + beta(t + 1e-3) - pathHead(t - 1e-3) - beta(t - 1e-3)) / 2e-3);
    const ws = [1, -1, 1, -1].map((side) => yawRate.map((r) => v + (side * r * track) / 2));
    const kmh = ts.map(() => v * 3.6);
    const cumS = pts.map((_, i) => i * v * dt);
    const sl = bodySlip(pts, cumS, ts, ws, kmh, { track });
    const at = (t: number) => (sl[Math.round(t / dt)] * 180) / Math.PI;
    ok(Math.abs(at(21) - 10) < 1.5, `glisse estimée au sommet ≈ 10° (${at(21).toFixed(1)}°)`);
    ok(Math.abs(at(10)) < 1 && Math.abs(at(30)) < 1, `hors glisse ≈ 0° (${at(10).toFixed(2)}°, ${at(30).toFixed(2)}°)`);
    const flipped = bodySlip(pts, cumS, ts, [ws[1], ws[0], ws[3], ws[2]], kmh, { track });
    ok(Math.abs((flipped[Math.round(21 / dt)] * 180) / Math.PI - 10) < 1.5, "sens gauche / droite des roues appris sur le tour");
    const noise = bodySlip(pts, cumS, ts, [0, 1, 2, 3].map((k) => ts.map((_, i) => v + Math.sin(i * 0.37 + k))), kmh, { track });
    ok(noise.every((b) => b === 0), "roues sans rapport avec le tracé : aucune glisse inventée");
  }

  section("trackMapGeom.fitTransform");
  {
    // Rectangle allongé en diagonale : en « auto », il doit finir plus large que haut.
    const diag: Pt[] = [];
    for (let i = 0; i < 40; i++) diag.push([i * 10, i * 10 + (i % 2) * 3]);
    for (let i = 39; i >= 0; i--) diag.push([i * 10 + 20, i * 10 - 20]);
    const auto = fitTransform(diag, diag, { mode: "auto", width: 1000 });
    const ys = diag.map((p) => auto.project(p)[1]);
    const xs = diag.map((p) => auto.project(p)[0]);
    ok(Math.max(...xs) - Math.min(...xs) > 2 * (Math.max(...ys) - Math.min(...ys)), "auto : plus large que haut");
    ok(auto.height < auto.width, "hauteur déduite des proportions");
    // Ligne de départ (1er point) dans la moitié basse de l'écran.
    ok(auto.project(diag[0])[1] >= auto.height / 2 - 1, "départ en bas");
    // Nord en haut : +z vers le haut (y écran plus petit), échelle identique.
    const north = fitTransform([[0, 0], [100, 0], [100, 50], [0, 50]], [[0, 0], [100, 0], [100, 50], [0, 50]], { mode: "north", width: 1000, height: 1000 });
    ok(north.project([0, 50])[1] < north.project([0, 0])[1], "nord : +z en haut");
    const a = north.project([0, 0]);
    const b = north.project([100, 0]);
    const c = north.project([0, 50]);
    approx(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.hypot(c[0] - a[0], c[1] - a[1]), 2, 1e-9, "échelle identique sur les deux axes");
    approx(principalAngle([[0, 0], [1, 1], [2, 2], [3, 3]]), Math.PI / 4, 1e-9, "axe principal à 45°");
  }

  section("trackMapGeom : repères de l'overlay");
  {
    const dists = Array.from({ length: 200 }, (_, i) => i * 20 + 10);
    eq(trackTicks(dists, []).map((tk) => tk.label), ["S1"], "ligne de départ seule, bornes pas encore mesurées");
    const ticks = trackTicks(dists, [1000, 2600]);
    eq(ticks.map((tk) => [tk.label, tk.start, tk.idx]), [["S1", true, 0], ["S2", false, 49], ["S3", false, 129]], "départ puis bornes S2 et S3");
    eq(trackTicks(dists.slice(50), [100]).map((tk) => tk.label), [], "tracé incomplet : ni fausse ligne de départ ni borne sans point proche");
    // Route horizontale au-dessus du centre : la barre est verticale, l'étiquette vers l'extérieur.
    const { at, normal } = tickNormal((i) => [i * 10, 50], 10, 5, [50, 150]);
    eq(at, [50, 50], "centre du repère");
    approx(Math.abs(normal[0]), 0, 1e-9, "barre en travers de la route");
    approx(normal[1], -1, 1e-9, "tournée vers l'extérieur");
  }

  section("regie.html : même géométrie que trackMapGeom");
  {
    // La page de la tablette est autonome : son bloc est extrait et comparé à l'original.
    const page = readFileSync("src-tauri/src/data/regie.html", "utf8");
    const block = /\/\/ regie-geom:start([\s\S]*?)\/\/ regie-geom:end/.exec(page)?.[1] ?? "";
    ok(block.length > 0, "bloc de géométrie présent");
    const geom = new Function(`${block}; return { mapRuns, mapAngle };`)() as {
      mapRuns: (d: number[], l: number, n: number) => { runs: number[][]; closed: boolean };
      mapAngle: (p: Pt[], portrait: boolean, north: boolean) => number;
    };
    const same = (dists: number[], lapLen: number, label: string) => {
      const { runs, closed } = splitRuns(dists, lapLen);
      const expected = runs.map((r) => runIndices(r, dists.length));
      const got = geom.mapRuns(dists, lapLen, dists.length);
      eq(got.closed, closed, `${label} : fermé`);
      eq(got.runs, expected, `${label} : tronçons`);
    };
    const full = Array.from({ length: 200 }, (_, i) => i * 20 + 10);
    same(full, 4000, "tour complet");
    same(full.filter((d) => d < 1000 || d > 1400), 4000, "un trou");
    same(full.filter((d) => (d > 100 && d < 1000) || (d > 1400 && d < 3000)), 4000, "deux trous, sans la ligne");
    same(full.slice(0, 50), 4000, "début de tour seul");
    same(full, 0, "longueur du tour inconnue");
    eq(geom.mapRuns([], 4000, 30).closed, true, "sans distances : un polygone, comme avant");
    eq(geom.mapRuns([], 4000, 30).runs[0].length, 30, "sans distances : tous les points");

    // Orientation : mêmes directions à l'écran que `fitTransform`, sur de vrais tracés.
    const screen = (p: Pt, ang: number): Pt => {
      const ca = Math.cos(-ang);
      const sa = Math.sin(-ang);
      return [p[0] * ca - p[1] * sa, -(p[0] * sa + p[1] * ca)];
    };
    for (const [name, map] of [["Road Atlanta", atlanta], ["Long Beach", longBeach]] as const) {
      const { pts } = bundled(map as unknown as Record<string, [number, number]>);
      const check = (mode: "auto" | "north", ang: number) => {
        const view = fitTransform(pts, pts, { mode, width: 1000 });
        const scale = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
        const [a, b, c] = [pts[0], pts[Math.floor(pts.length / 3)], pts[Math.floor((2 * pts.length) / 3)]];
        const k = scale(view.project(a), view.project(b)) / scale(screen(a, ang), screen(b, ang));
        const d1 = [(view.project(c)[0] - view.project(a)[0]) / k, (view.project(c)[1] - view.project(a)[1]) / k];
        const d2 = [screen(c, ang)[0] - screen(a, ang)[0], screen(c, ang)[1] - screen(a, ang)[1]];
        approx(d1[0], d2[0], 1e-6, `${name} ${mode} : x`);
        approx(d1[1], d2[1], 1e-6, `${name} ${mode} : y`);
      };
      check("auto", geom.mapAngle(pts, false, false));
      check("north", geom.mapAngle(pts, false, true));
      // Portrait (propre à la tablette) : axe principal à la verticale, départ en bas.
      const ang = geom.mapAngle(pts, true, false);
      const ps = pts.map((p) => screen(p, ang));
      const w = Math.max(...ps.map((q) => q[0])) - Math.min(...ps.map((q) => q[0]));
      const ys = ps.map((q) => q[1]);
      ok(Math.max(...ys) - Math.min(...ys) > w, `${name} portrait : plus haut que large`);
      ok(ps[0][1] >= (Math.max(...ys) + Math.min(...ys)) / 2, `${name} portrait : départ en bas`);
    }
  }

  section("trackMapGeom.nearestIndex : dichotomie = parcours linéaire");
  {
    // Référence : l'ancien parcours linéaire (premier indice au plus petit écart).
    const linear = (ds: number[], x: number) => {
      let best = -1;
      let err = Infinity;
      for (let i = 0; i < ds.length; i++) {
        const e = Math.abs(ds[i] - x);
        if (e < err) {
          err = e;
          best = i;
        }
      }
      return err <= GAP_M ? best : -1;
    };
    const sorted = Array.from({ length: 300 }, (_, i) => 10 + i * 20);
    const withHole = [...sorted.slice(0, 100), ...sorted.slice(140)]; // tracé incomplet
    const dupes = [0, 20, 20, 20, 40, 60, 60, 80, 100, 120, 140];
    const unsorted = [500, 20, 300, 40, 900, 60, 100, 700, 80, 120];
    let same = true;
    for (const ds of [sorted, withHole, dupes, unsorted]) {
      for (let x = -80; x <= 6200; x += 7) if (nearestIndex(ds, x) !== linear(ds, x)) same = false;
      for (const v of ds) for (const off of [-10, 0, 10]) if (nearestIndex(ds, v + off) !== linear(ds, v + off)) same = false;
    }
    ok(same, "mêmes indices sur tracé complet, troué, à doublons et non trié");
    eq(nearestIndex(sorted, 30), 1, "point exact");
    eq(nearestIndex(sorted, 20), 0, "à égale distance : le plus petit indice");
    eq(nearestIndex(withHole, 2400), -1, "au milieu d'un trou : aucun point");
    eq(nearestIndex([], 100), -1, "tracé vide");
  }

  section("trackMapGeom.heatSegments");
  eq(heatSegments([10, 30, 50, 120], 0), [[0, 1], [1, 2]], "segments jointifs seulement");
  eq(heatSegments([10, 30, 3990], 4000).length, 2, "fermeture par la ligne");

  section("liveHeat");
  {
    const h = new LiveHeat();
    h.reset("a");
    // Tour 1 (référence) puis tour 2 plus lent sur la 2e moitié.
    const lap = (base: number, slow: number) => {
      for (let d = 0; d < 1000; d += 20) h.push(d, 200, base + d / 50 + (d >= 500 ? (d - 500) * slow : 0), h["lap"] < 0 ? 0 : h["lap"], 0, false);
    };
    lap(1, 0);
    h.push(5, 200, 0.1, 1, 21, false);
    lap(1, 0.002);
    h.push(5, 200, 0.1, 2, 22, false);
    ok(h.speedMap() !== null, "vitesse du dernier tour");
    const dm = h.deltaMap();
    ok(!!dm && dm[10] === 0 && dm[40] > 0, "écart : nul au début, perdu en fin de tour");
    eq(deltaColor(-0.1, 0.05).color, "#22c55e", "gagné = vert");
    const d = miniDuel([10, 11, 0], [10.5, 10.8, 12]);
    approx(d[0], -0.5, 1e-9, "duel : joueur plus rapide");
    ok(Number.isNaN(d[2]), "zone inconnue = NaN");
  }

  section("trackCorners (tracé réel de Road Atlanta)");
  {
    const { pts, dists } = bundled(atlanta as unknown as Record<string, [number, number]>);
    const found = detectTrackCorners(pts, dists);
    // Diagnostic : nombre détecté vs carte officielle (13 points avec 10A/10B).
    console.log(`  · Road Atlanta : ${found.length} virages détectés (carte officielle : 13 repères)`);
    eq(found.length, 13, "13 virages détectés = 13 repères officiels");
    ok(found.every((c, i) => i === 0 || c.dist > found[i - 1].dist), "dans l'ordre du tour");
    const fiche = cornerTableFor("Michelin Raceway Road Atlanta");
    eq(fiche?.corners.length, 13, "fiche Road Atlanta : 13 repères");
    const labels = officialCornerLabels("Michelin Raceway Road Atlanta", pts, dists);
    // 8 et 11 : trop peu marqués pour être placés, donc absents.
    eq(labels.map((l) => l.n).join(" "), "1 2 3 4 5 6 7 9 10A 10B 12", "numéros officiels posés");
    const at = (n: string) => dists[labels.find((l) => l.n === n)!.idx];
    approx(at("5"), 1410, 60, "virage 5 au bout des Esses (le compte des virages le mettait à 1 110 m)");
    approx(at("7"), 2145, 60, "virage 7 à l'entrée de la ligne arrière (le compte le mettait à 1 990 m)");
    eq(officialCornerLabels("Michelin Raceway Road Atlanta", pts.map(([x, y]) => [-x, y] as Pt), dists), [], "tracé en miroir : aucun numéro");
    eq(officialCornerLabels("Michelin Raceway Road Atlanta", pts.slice(0, 120), dists.slice(0, 120)), [], "tracé à moitié appris : aucun numéro");
    eq(officialCornerLabels("Autodromo Nazionale Monza", pts, dists), [], "autre circuit, autre longueur : aucun numéro");
    eq(officialCornerLabels("Circuit inconnu", pts, dists), [], "circuit sans fiche : rien");
    const lb = bundled(longBeach as unknown as Record<string, [number, number]>);
    const lbFound = detectTrackCorners(lb.pts, lb.dists).length;
    console.log(`  · Long Beach : ${lbFound} virages détectés (carte officielle : 11)`);
    const lbLabels = officialCornerLabels("Grand Prix of Long Beach", lb.pts, lb.dists);
    eq(lbLabels.map((l) => l.n).join(" "), "1 2 4 5 6 8 9 10 11", "Long Beach : virages posés malgré 9 détectés sur 11");
    const spa = bundled(spaTrack as unknown as Record<string, [number, number]>);
    const spaLabels = officialCornerLabels("Circuit de Spa-Francorchamps Endurance", spa.pts, spa.dists);
    const combes = spaLabels.find((l) => l.name === "Les Combes")!;
    approx(spa.dists[combes.idx], 2300, 40, "Spa : Les Combes à 2 300 m (s'appelait « 7, Malmedy »)");
    eq(spaLabels.length, 19, "Spa : 19 virages");
    const lag = bundled(lagunaTrack as unknown as Record<string, [number, number]>);
    eq(officialCornerLabels("WeatherTech Raceway Laguna Seca", lag.pts, lag.dists).length, 11, "Laguna Seca : 11 placés");
    const inter = bundled(interlagosTrack as unknown as Record<string, [number, number]>);
    eq(officialCornerLabels("Autódromo José Carlos Pace", inter.pts, inter.dists).length, 12, "Interlagos : 12 placés");
    eq(officialCornerLabels("Autódromo José Carlos Pace", inter.pts, inter.dists).find((l) => l.n === "10")?.name, "Bico de Pato", "Interlagos : noms des virages");
    // Le Mans : T1 à T33 (carte WEC 2026) ; quatre courbes prises à fond ne sont pas placées.
    const lm = bundled(lemansTrack as unknown as Record<string, [number, number]>);
    const mans = circuitCorners(["Circuit de la Sarthe"], lm.pts, lm.dists, 13640);
    approx(mans.find((c) => c.name === "Arnage")?.dist ?? 0, 10170, 40, "Le Mans : Arnage à sa place");
    eq(new Set(mans.map((c) => c.name).filter(Boolean)).size, 11, "Le Mans : les 11 noms posés");
    eq(mans.length, 29, "Le Mans : 29 virages placés sur 33");
    eq(["Tertre Rouge", "Mulsanne", "Arnage"].map((name) => mans.find((c) => c.name === name)?.n).join(" "), "8 17 22", "Le Mans : numéros de la carte WEC");
    eq(citedCorner("je perds quoi au virage 17", "fr", mans)?.corners[0]?.name, "Mulsanne", "Le Mans : par le numéro");
    eq(citedCorner("je perds quoi au virage 9", "fr", mans)?.corners.length, 0, "Le Mans : virage 9 non placé, rien plutôt que faux");
    // Question sur un virage : le nom et le numéro désignent le même endroit.
    const interC = circuitCorners(["Autódromo José Carlos Pace"], inter.pts, inter.dists, 4273);
    for (const [lang, byName, byNum] of [["fr", "je perds quoi au bico de pato", "je perds quoi au virage 10"], ["en", "how am i at bico de pato", "how am i in turn 10"], ["de", "was ist mit bico de pato", "was ist in kurve 10"], ["es", "y en bico de pato", "y en la curva 10"], ["it", "e al bico de pato", "e alla curva 10"], ["pt", "e no bico de pato", "e na curva 10"], ["nl", "en bij bico de pato", "en in bocht 10"]]) {
      const a = citedCorner(byName, lang, interC);
      const b = citedCorner(byNum, lang, interC);
      ok(a?.corners[0]?.n === "10" && b?.corners[0]?.dist === a.corners[0].dist, `${lang} : nom et numéro = même virage`);
    }
    eq(citedCorner("combien de tours d essence", "fr", interC), null, "aucun virage cité");
    eq(citedCorner("et a tosa", "fr", interC), null, "nom d'un autre circuit : ignoré");
    eq(citedCorner("et au virage 42", "fr", interC)?.corners.length, 0, "numéro inconnu : liste vide");
    eq(citedCorner("comment je suis a arnage", "fr", mans)?.corners[0]?.name, "Arnage", "Le Mans : par le nom");
    ok(circuitCorners(["Circuit inconnu"], lm.pts, lm.dists, 13640).every((c) => c.name === null), "circuit inconnu : numéros seuls");
    for (const c of CORNER_TABLE) {
      const placed = c.corners.filter((k) => k.at != null).map((k) => k.at as number);
      ok(placed.every((d, i) => d < c.measuredM && (i === 0 || d > placed[i - 1])), `${c.match[0]} : positions dans l'ordre du tour`);
    }
    for (const variant of ["Monza Curva Grande Circuit", "Bahrain Outer Circuit", "Sebring School Circuit", "Silverstone National Circuit"])
      eq(cornerTableFor(variant), null, `${variant} : pas la fiche du grand tracé`);
    eq(cornerTableFor("Silverstone Grand Prix Circuit - ELMS")?.corners.map((c) => `${c.n} ${c.name}`)[0], "1 Copse", "Silverstone ELMS : le virage 1 est Copse (carte ELMS 2026)");
    eq(cornerTableFor("Silverstone Grand Prix Circuit - ELMS")?.corners.find((c) => c.name === "Abbey")?.n, "11", "Silverstone ELMS : Abbey = 11");
    eq(cornerTableFor("Silverstone Grand Prix Circuit - WEC")?.corners[0].n, "1", "Silverstone WEC : départ avant Abbey");
    const senses = (name: string) => cornerTableFor(name)?.corners.map((c) => (c.dir === 1 ? "G" : c.dir === -1 ? "D" : "-")).join("");
    eq(senses("Indianapolis Road Course"), "DGDDGDGDGDDDGD", "Indianapolis : sens de la carte officielle");
    eq(senses("Sebring International Raceway"), "GDGDGDDDGDGDDGDDD", "Sebring : 17 placés, 5 à gauche, 15 à droite (carte IMSA)");
    eq(cornerTableFor("Daytona International Speedway Road Course")?.corners.find((c) => c.name === "Le Mans Chicane")?.n, "7", "Daytona : la chicane est le virage 7 (briefing IMSA)");
    eq(senses("Watkins Glen International"), "DDGDDGDGDDGGD", "Watkins Glen : carte IMSA");
    eq(cornerTableFor("Watkins Glen Short"), null, "Watkins Glen court : pas la fiche du grand tracé");
    eq(cornerTableFor("Paul Ricard - ELMS")?.corners.length, 15, "Paul Ricard ELMS : 15");
    eq(cornerTableFor("Paul Ricard - 1A-V2")?.corners.map((c) => c.n).join(" "), "1 2 3 4 5 6 7 8 9 10 11 12 13 14", "Paul Ricard sans chicane : 1 à 14 (cartes ELMS)");
    eq(cornerTableFor("Paul Ricard - 1A")?.corners.find((c) => c.name === "Signes")?.n, "8", "Paul Ricard sans chicane : Signes = 8");
    eq(cornerTableFor("Paul Ricard - 1A-V2-Short"), null, "Paul Ricard court : aucune fiche");
    eq(senses("Fuji Speedway"), "DDGDDGDDDDG-D-GD", "Fuji : 16 virages, 13 à droite");
    eq(cornerTableFor("Fuji Speedway Classic"), null, "Fuji Classic : pas la fiche du tracé actuel");
    eq(cornerTableFor("Indianapolis Road Course")?.corners.length, 14, "Indianapolis : 14");
    eq(cornerTableFor("Autodromo Nazionale Monza")?.corners.length, 11, "Monza : 11");
    eq(cornerTableFor("Circuit de la Sarthe")?.corners.length, 33, "Le Mans : 33 virages");
    eq(cornerTableFor("Circuit de la Sarthe Mulsanne"), null, "Le Mans sans chicanes : pas la fiche du grand tracé");
    ok(CORNER_TABLE.every((c) => c.sources.length > 0), "chaque fiche cite ses sources");
    ok(CORNER_TABLE.every((c) => c.sources.every((u) => !/formula-?1|\/F1\/|f1\.com|indycar|nascar/i.test(u))), "sources : jamais la F1, l'IndyCar ou la NASCAR (Cris, 2026-12-26)");
  }

  section("radioFeedback");
  {
    eq(familyOf("tyres:wear"), "tyres:wear", "famille fixe");
    eq(familyOf("rivalpit:Jean Dupont:2"), "rivalpit", "donnée retirée");
    let s = addRating({}, "pos:gain", "useless");
    s = addRating(s, "pos:gain", "useless");
    s = addRating(s, "pos:gain", "wrong");
    ok(penalized(s["pos:gain"]), "3 négatives → plus rare");
    const out = adjust(
      [
        { key: "pos:gain", text: "x", prio: "normal", score: 50 },
        { key: "flag:yellow", text: "y", prio: "normal", score: 50 },
      ],
      s,
    );
    eq(out[0].cooldownLaps, 3, "malus : redite espacée");
    eq(out[1].cooldownLaps, undefined, "sécurité intacte");
    const log = new RadioLog();
    log.record([{ key: "pit:open", text: "Fenêtre ouverte" }], "spa|10", 1000);
    eq(log.rateLast("late", 2000)?.rating, "late", "note vocale sur la dernière annonce");
    eq(log.rateLast("useful", 1000 + 200_000), null, "trop ancienne : rien");
    eq(log.stats["pit:open"].late, 1, "cumul");
    log.rate(1, "useful");
    eq(log.stats["pit:open"], { useful: 1, useless: 0, late: 0, wrong: 0 }, "note remplacée");
    // Conseils du coach dans la même revue, malus de redite par famille.
    eq(coachKey("brake-timing"), "coach:brake_timing", "clé de journal du coach");
    eq(familyOf(coachKey("brake-timing")), "coach:brake_timing", "famille par type de conseil");
    const cl = new RadioLog();
    cl.record([{ key: "pit:open", text: "x" }], "spa|10", 0);
    ok(cl.coachSay("brake-timing", "Freine plus tard", 10), "1er conseil dit");
    eq(cl.lastSession().length, 2, "rangé dans la séance de l'ingénieur");
    for (let i = 0; i < 3; i++) {
      cl.coachSay("brake-timing", "Freine plus tard", 20 + i);
      cl.rateLast("useless", 20 + i);
    }
    ok(penalized(cl.stats["coach:brake_timing"]), "famille pénalisée après 3 « inutile »");
    ok(!cl.coachSay("brake-timing", "Freine plus tard", 1000), "redite trop tôt : tue");
    ok(cl.coachSay("brake-timing", "Freine plus tard", 1000 + COACH_PENALTY_MS), "après le délai : redit");
    ok(cl.coachSay("lockup", "Blocage", 1001), "autre famille intacte");
    eq(route("inutile", "fr").intent, "rateUseless", "« inutile » reconnu");
    eq(route("too late", "en").intent, "rateLate", "« too late » reconnu");
    eq(route("zu spät", "de").intent, "rateLate", "« zu spät » reconnu");
  }

  section("vue Studio — géométrie");
  {
    const proj = makeProjection([0, 48.0, 48.001], [0, 2.0, 2.0])!;
    eq(proj.lat0, 48.0, "1er point valide (GPS à 0 ignoré)");
    const pts = projectPoints(proj, [48.0, 48.001], [2.0, 2.0]);
    // Audit 2026-12-19 (T-15) : même constante que la carte (111 320 m par degré).
    ok(Math.abs(pts[1].y + 111.32) < 0.01 && Math.abs(pts[1].x) < 1e-9, "0,001° de latitude ≈ 111 m vers le nord (y négatif)");
    const east = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }];
    eq(Math.round(chaseRotationDeg(headingAt(east, 1, 1))), -90, "cap est → rotation −90° (vers le haut)");
    eq(indexAtOrAfter([0, 1, 2, 3], 2.5), 3, "recherche dichotomique");
    eq(interpAt([0, 10], [0, 100], 2.5), 25, "interpolation");
    // Référence 10 m devant au même instant.
    eq(distanceGapAt(5, 50, 0, 0, [0, 5, 10], [0, 60, 120]), 10, "écart en mètres : la référence devant");
    eq(distanceGapAt(5, 50, 0, 0, [], []), null, "sans référence : rien");
    eq(pedalRuns([100, 100, 0, 0], [0, 0, 80, 0], 4).map((r) => r.state), ["throttle", "brake", "coast"], "courses de pédales");
    eq(pointAt(east, 0.5), { x: 5, y: 0 }, "position interpolée entre deux échantillons");
    // Bruit latéral d'un point : le cap sur ±20 m reste droit.
    const noisy = Array.from({ length: 60 }, (_, k) => ({ x: k, y: k === 30 ? 0.8 : 0 }));
    ok(Math.abs(headingAtDist(noisy, cumulative(noisy), 30, 20)) < 0.01, "cap insensible au bruit d'un échantillon");
    ok(Math.abs(headingAt(noisy, 31, 1)) > 0.3, "(un cap point à point, lui, tremble)");
    ok(Math.abs(smoothAngle(0, 0.5, 0.2) - 0.1) < 1e-9, "rotation lissée");
    ok(Math.abs(smoothAngle(3.1, -3.1, 0.5) - (3.1 + 0.0416)) < 0.01, "lissage par le plus court chemin à ±π");
    eq(smoothAngle(0, 2.5, 0.2), 2.5, "grand saut : cap repris d'un coup");
  }

  section("vue Studio — radar et points à travailler");
  {
    const same = Array.from({ length: 100 }, (_, k) => (k % 20) * 5);
    const r = drivingRadar({ throttle: same, brake: same, steering: same, refThrottle: same, refBrake: same, refSteering: same, corners: [{ minSpeed: 100, refMinSpeed: 100 }], lapTimes: [90, 90, 90] });
    eq([r.throttle, r.brake, r.steering, r.cornering, r.consistency], [100, 100, 100, 100, 100], "identique à la référence : 100 partout");
    const none = drivingRadar({ throttle: same, brake: same, steering: same, corners: [], lapTimes: [90] });
    eq([none.throttle, none.cornering, none.consistency], [null, null, null], "sans référence ni tours : axes inconnus, jamais 0");
    const slow = drivingRadar({ throttle: same, brake: same, steering: same, corners: [{ minSpeed: 95, refMinSpeed: 100 }], lapTimes: [90, 91, 89] });
    eq(slow.cornering, 50, "95 % de la vitesse mini → 50");
    eq(
      focusGroups([
        { n: 1, timeLost: 0.1, phase: "braking" },
        { n: 3, timeLost: 0.2, phase: "braking" },
        { n: 5, timeLost: 0.05, phase: "exit" },
      ]).map((g) => [g.phase, g.corners]),
      [["braking", [1, 3]], ["exit", [5]]],
      "pertes regroupées par phase, la plus grosse d'abord",
    );
  }

  section("couleurs de classe");
  eq(classSolidColor("Hypercar"), "#ef4444", "classe connue : palette");
  ok(classSolidColor("LMGT2") === classSolidColor("LMGT2") && classSolidColor("LMGT2").startsWith("hsl("), "classe inconnue : teinte stable");
}

/**
 * Carte **3D** de la vue Studio (Three.js / react-three-fiber), pendant de
 * `StudioMap` (2D, toujours disponible) :
 *
 * - piste reconstruite (vraie largeur) posée sur le relief, vibreurs aux virages
 *   (à la corde et à l'extérieur de la sortie, placés par la géométrie : le jeu
 *   ne donne pas leur emplacement), ligne de départ en damier, lignes de secteur ;
 * - trajectoire colorée au choix : pédales, vitesse, rapport, gain / perte face
 *   à la référence (`lib/telemetry/studio3d`) ; référence en pointillés ;
 * - repères de freinage : poteau à mon point de freinage et à celui de la
 *   référence, étiquette sur le virage choisi et le suivant ;
 * - voiture animée : roues qui tournent à la vitesse, roues avant qui braquent
 *   (sens appris sur le tour), disques qui rougeoient et feu stop au freinage ;
 *   fantôme de la référence, écart affiché au-dessus ;
 * - caméras : poursuite, hélico (nord en haut), TV (postes au bord de la piste,
 *   plan qui change tout seul, focale qui garde la voiture à la même taille),
 *   embarquée ; « vue d'ensemble » orbitale ;
 * - souris : en poursuite et en hélico, glisser tourne autour de la voiture et la
 *   molette zoome (la caméra reste accrochée à la voiture, « Recentrer » rend la
 *   main au cadrage automatique) ; vitesse et rapport au-dessus de la voiture ;
 * - clic sur la piste : la lecture va à ce point du tour.
 *
 * Le relief est **reconstruit** (`lib/elevation.ts`) : les fichiers du jeu n'ont
 * pas de canal d'altitude. Affiché à l'échelle réelle (`Z_SCALE` = 1).
 *
 * Repère : X = est, Z = sud (même plan que `projectPoints`, en mètres), Y = haut.
 * La voiture est centrée dans la zone libre de l'écran (`insetLeft` / `insetRight`)
 * par un décalage de vue de la caméra, jamais sous les panneaux.
 */

import { toUnit, unitName, unitNum } from "@/lib/units";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { gearLabel } from "@/lib/telemetry/format";
import * as THREE from "three";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Html, Line, OrbitControls, useGLTF } from "@react-three/drei";
import { cumulative, headingAtDist, pointAt, smoothAngle, smoothTrack, type Pt } from "@/lib/telemetry/studioGeom";
import {
  activeStation,
  bodyMotion,
  bodySlip,
  carModel,
  groundHeights,
  pitchAt,
  kerbRuns,
  lineColors,
  nearestPointIndex,
  tvFov,
  tvStations,
  wheelSlipRatio,
  wheelTravel,
  type LineMode,
} from "@/lib/telemetry/studio3d";

const Z_SCALE = 1; // relief à l'échelle réelle
const WHEEL_R = 0.34; // rayon des roues du modèle (m)
const MAX_STEER = 0.42; // braquage affiché à fond de volant (rad), un peu forcé pour se lire
const BASE_FOV = 50;
// Roulis et tangage réels (1° au plus en GT) multipliés pour se voir à l'écran.
const BODY_GAIN = 3;
const LOCK_SLIP = -0.15; // roue 15 % plus lente que la voiture : blocage
const SPIN_SLIP = 0.12; // roue arrière 12 % plus rapide : patinage
const SLIDE_SHOWN = (6 * Math.PI) / 180; // étiquette « glisse » au-delà de 6° (4-5° = virage normal)

export type CamMode = "chase" | "heli" | "tv" | "onboard";

export interface BrakeMark {
  /** Index de mon point de freinage dans `pts`. */
  idx: number;
  /** Index du point de freinage de la référence dans `refPts`. */
  refIdx?: number | null;
  /** Texte de l'étiquette (virage choisi et suivant seulement). */
  label?: string | null;
}

export interface StudioMap3DProps {
  pts: Pt[];
  /** Altitude (m) de chaque point de `pts`. */
  elevation: number[];
  refPts?: Pt[] | null;
  /** Altitude (m) de chaque point de `refPts`. */
  refElevation?: number[] | null;
  surface?: { left: Pt[]; right: Pt[]; progress?: number[] } | null;
  throttle: number[];
  brake: number[];
  speed: number[];
  gear: number[];
  steering: number[];
  /** Temps (s) de chaque échantillon. */
  time?: number[];
  /** Vitesse des quatre roues (m/s), ordre AVG, AVD, ARG, ARD. */
  wheelSpeed?: number[][];
  /** Débattement des quatre suspensions (m, compression positive), même ordre. */
  susp?: number[][];
  /** Mêmes canaux pour le tour de référence (fantôme), indexés comme `refPts`. */
  refTime?: number[] | null;
  refWheelSpeed?: number[][] | null;
  refSusp?: number[][] | null;
  refSpeed?: number[] | null;
  /** Distance (m) de chaque échantillon (couleur « gain / perte »). */
  dist: number[];
  /** Écart cumulé face à la référence (s), rapporté au début du tour. */
  delta?: number[] | null;
  lineMode: LineMode;
  idx: number;
  ghostIdx?: number | null;
  /** Écart affiché au-dessus du fantôme (« +12 m », « −0,214 s »). */
  ghostLabel?: string | null;
  corners: { idx: number; label: string; focus?: boolean; active?: boolean }[];
  brakeMarks?: BrakeMark[];
  /** Index du début de chaque secteur après le premier. */
  sectorStarts?: number[];
  viewMeters: number;
  chase: boolean;
  camMode: CamMode;
  insetLeft: number;
  insetRight: number;
  onZoomWheel?: (factor: number) => void;
  /** Clic sur la piste : index du point du tour le plus proche. */
  onSeek?: (idx: number) => void;
  theme: "dark" | "light";
  /** Nom et classe de ma voiture et de la référence (modèle 3D : le sien, sinon la silhouette de la classe). */
  carName?: string | null;
  carClass?: string | null;
  refCarName?: string | null;
  refCarClass?: string | null;
}

/** Altitude interpolée à l'index fractionnaire `f`. */
function yAt(ys: readonly number[], f: number): number {
  const n = ys.length;
  if (!n) return 0;
  const c = Math.min(Math.max(0, f), n - 1);
  const k = Math.floor(c);
  const a = ys[k] ?? 0;
  const b = ys[Math.min(n - 1, k + 1)] ?? a;
  return (a + (b - a) * (c - k)) * Z_SCALE;
}

/** Point 3D de la trajectoire à l'index fractionnaire `f`. */
function p3(pts: readonly Pt[], ys: readonly number[], f: number, lift = 0): THREE.Vector3 {
  const p = pointAt(pts, f);
  return new THREE.Vector3(p.x, yAt(ys, f) + lift, p.y);
}

/** Valeur interpolée d'un canal à l'index fractionnaire `f`. */
function valAt(vs: readonly number[], f: number): number {
  const n = vs.length;
  if (!n) return 0;
  const c = Math.min(Math.max(0, f), n - 1);
  const k = Math.floor(c);
  const a = vs[k] ?? 0;
  const b = vs[Math.min(n - 1, k + 1)] ?? a;
  return a + (b - a) * (c - k);
}

/** Distance cumulée interpolée à l'index fractionnaire `f`. */
const cumAt = valAt;

/** Ruban de piste : altitude de chaque section prise sur la trajectoire au même endroit du tour. */
function roadGeometry(
  surface: NonNullable<StudioMap3DProps["surface"]>,
  pts: readonly Pt[],
  ys: readonly number[],
) {
  const m = Math.min(surface.left.length, surface.right.length);
  const rn = pts.length;
  if (m < 3 || rn < 2) return null;
  const win = Math.max(20, Math.round(rn * 0.06));
  const nearest = (x: number, z: number, lo: number, hi: number) => {
    let bd = Infinity;
    let bj = 0;
    for (let jj = lo; jj <= hi; jj++) {
      const j = ((jj % rn) + rn) % rn;
      const d = (pts[j].x - x) ** 2 + (pts[j].y - z) ** 2;
      if (d < bd) {
        bd = d;
        bj = j;
      }
    }
    return { d: bd, j: bj };
  };
  const raw = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const L = surface.left[i];
    const R = surface.right[i];
    const cx = (L.x + R.x) / 2;
    const cz = (L.y + R.y) / 2;
    const pr = surface.progress?.[i];
    let hit = pr != null && Number.isFinite(pr) ? nearest(cx, cz, Math.round(pr * (rn - 1)) - win, Math.round(pr * (rn - 1)) + win) : null;
    if (!hit || hit.d > 40 * 40) hit = nearest(cx, cz, 0, rn - 1);
    raw[i] = (ys[hit.j] ?? 0) * Z_SCALE;
  }
  // Lissage le long du tour : la section la plus proche de la trajectoire change
  // par à-coups (marches, pics sur les bords). Médiane ±3 sections (pics), puis
  // moyenne sur ±15 m de piste (marches).
  const med = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const w: number[] = [];
    for (let k = -3; k <= 3; k++) w.push(raw[(((i + k) % m) + m) % m]);
    w.sort((a, b) => a - b);
    med[i] = w[3];
  }
  const step = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const a = surface.left[i], b = surface.right[i];
    const j = (i + 1) % m;
    const c = surface.left[j], d = surface.right[j];
    step[i] = Math.hypot((c.x + d.x - a.x - b.x) / 2, (c.y + d.y - a.y - b.y) / 2);
  }
  const HALF_M = 15;
  const sy = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    let sum = med[i];
    let cnt = 1;
    for (const dir of [1, -1]) {
      let dist = 0;
      for (let k = 1; k < m / 2; k++) {
        const j = (((i + dir * k) % m) + m) % m;
        dist += step[dir > 0 ? (((j - 1) % m) + m) % m : j];
        if (dist > HALF_M) break;
        sum += med[j];
        cnt += 1;
      }
    }
    sy[i] = sum / cnt;
  }
  const drop = 0.25; // ruban juste sous la trajectoire
  for (let i = 0; i < m; i++) sy[i] -= drop;
  const pos = new Float32Array(m * 6);
  const left: [number, number, number][] = [];
  const right: [number, number, number][] = [];
  for (let i = 0; i < m; i++) {
    const L = surface.left[i];
    const R = surface.right[i];
    const y = sy[i];
    pos.set([L.x, y, L.y, R.x, y, R.y], i * 6);
    left.push([L.x, y + 0.05, L.y]);
    right.push([R.x, y + 0.05, R.y]);
  }
  left.push(left[0]);
  right.push(right[0]);
  const index: number[] = [];
  for (let i = 0; i < m; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = ((i + 1) % m) * 2;
    const d = ((i + 1) % m) * 2 + 1;
    index.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  let minY = Infinity;
  for (let i = 0; i < m; i++) minY = Math.min(minY, sy[i]);
  return { geometry: g, left, right, minY, sy };
}

/** Section du ruban la plus proche d'un point. */
function nearestSection(surface: { left: Pt[]; right: Pt[] }, p: Pt): number {
  const m = Math.min(surface.left.length, surface.right.length);
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < m; i++) {
    const cx = (surface.left[i].x + surface.right[i].x) / 2 - p.x;
    const cy = (surface.left[i].y + surface.right[i].y) / 2 - p.y;
    const d = cx * cx + cy * cy;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/**
 * Vibreurs rouge et blanc (bandes de 2,5 m), posés au bord du ruban, côté
 * extérieur, une géométrie pour tout le circuit (couleur par sommet).
 */
function kerbGeometry(surface: { left: Pt[]; right: Pt[] }, sy: Float64Array, apexes: Pt[]): THREE.BufferGeometry | null {
  const pos: number[] = [];
  const col: number[] = [];
  const RED = [0.8, 0.1, 0.12];
  const WHITE = [0.92, 0.92, 0.92];
  for (const apex of apexes) {
    for (const run of kerbRuns(surface.left, surface.right, apex)) {
      const edge = run.side === "left" ? surface.left : surface.right;
      const other = run.side === "left" ? surface.right : surface.left;
      let s = 0;
      for (let k = 0; k + 1 < run.sections.length; k++) {
        const a = run.sections[k];
        const b = run.sections[k + 1];
        const quad = (j: number) => {
          const E = edge[j];
          const O = other[j];
          const ux = E.x - O.x;
          const uz = E.y - O.y;
          const len = Math.hypot(ux, uz) || 1;
          const y = sy[j] + 0.06;
          return {
            inner: [E.x - (ux / len) * 0.35, y, E.y - (uz / len) * 0.35],
            outer: [E.x + (ux / len) * 1.1, y + 0.04, E.y + (uz / len) * 1.1],
          };
        };
        const qa = quad(a);
        const qb = quad(b);
        const c = Math.floor(s / 2.5) % 2 === 0 ? RED : WHITE;
        pos.push(...qa.inner, ...qa.outer, ...qb.inner, ...qa.outer, ...qb.outer, ...qb.inner);
        for (let v = 0; v < 6; v++) col.push(...c);
        s += Math.hypot(edge[b].x - edge[a].x, edge[b].y - edge[a].y);
      }
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Bande en damier en travers de la piste (ligne de départ). */
function checkerGeometry(L: Pt, R: Pt, y: number, along: Pt): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const COLS = 10;
  const ROWS = 2;
  const depth = 1.2;
  const al = Math.hypot(along.x, along.y) || 1;
  const fx = (along.x / al) * (depth / ROWS);
  const fz = (along.y / al) * (depth / ROWS);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const u0 = c / COLS;
      const u1 = (c + 1) / COLS;
      const at = (u: number, row: number): [number, number, number] => [
        L.x + (R.x - L.x) * u + fx * (row - ROWS / 2),
        y,
        L.y + (R.y - L.y) * u + fz * (row - ROWS / 2),
      ];
      const a = at(u0, r);
      const b = at(u1, r);
      const cc = at(u1, r + 1);
      const d = at(u0, r + 1);
      pos.push(...a, ...b, ...cc, ...a, ...cc, ...d);
      const v = (r + c) % 2 === 0 ? 0.95 : 0.05;
      for (let k = 0; k < 6; k++) col.push(v, v, v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Voitures modélisées dans Blender, avant vers +Z : silhouette générique par classe
 * (`scripts/blender/studio-car.py`, Hypercar, LMP2, LMP3, GT) ou modèle propre à une voiture
 * (`scripts/blender/studio-car-<voiture>.py`, D-79 : forme seule, couleur unie). La caisse (matériau « Body ») prend la couleur
 * demandée ; le fantôme rend tout le modèle translucide. Nœuds animés :
 * `Wheel_XX` (braquage), `Spin_XX` (rotation), matériaux `BrakeDisc` et `TailLight`.
 */
const carUrl = (model: string) => `/models/studio-car-${model}.glb`;

/** État de la voiture lu à chaque image (aucun rendu React pendant la lecture). */
interface CarLive {
  /** Distance parcourue (m) : rotation des roues. */
  dist: number;
  /** Braquage, −1 → 1, dans le sens du lacet. */
  steer: number;
  /** Pression de frein, 0 → 1. */
  brake: number;
  /** Distance parcourue par chaque roue (m), si la télémétrie la donne : roue bloquée ou qui patine. */
  wheels?: [number, number, number, number];
  /** Roulis (rad, côté gauche qui s'enfonce) et tangage (rad, avant qui plonge) de la caisse. */
  roll?: number;
  pitch?: number;
}

interface CarProps {
  color: string;
  opacity?: number;
  live?: React.RefObject<CarLive>;
  /** Clé du modèle (`carModel`). */
  model: string;
}

function CarModel({ color, opacity = 1, live, model }: CarProps) {
  const { scene } = useGLTF(carUrl(model));
  const rig = useMemo(() => {
    const root = scene.clone(true);
    const discs: THREE.MeshStandardMaterial[] = [];
    const tails: THREE.MeshStandardMaterial[] = [];
    const mats: THREE.Material[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial;
      const m = src.clone();
      if (src.name === "Body") m.color = new THREE.Color(color);
      if (src.name === "BrakeDisc") discs.push(m);
      if (src.name === "TailLight") tails.push(m);
      if (src.name === "HeadLight") {
        m.emissive = new THREE.Color("#e8f1ff");
        m.emissiveIntensity = 0.8;
      }
      if (opacity < 1) {
        m.transparent = true;
        m.opacity = opacity;
        m.depthWrite = false;
      } else {
        mesh.castShadow = true;
      }
      mesh.material = m;
      mats.push(m);
    });
    for (const m of [...discs, ...tails]) m.emissive = new THREE.Color("#ff2a10");
    const node = (n: string) => root.getObjectByName(n) ?? null;
    // Caisse à part des roues : elle roule et tangue sur ses suspensions, les roues restent au sol.
    const body = new THREE.Group();
    const wheelNodes = ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"].map(node);
    if (wheelNodes.every((w) => w && w.parent === root)) {
      for (const c of [...root.children]) if (!wheelNodes.includes(c)) body.add(c);
      root.add(body);
    }
    return {
      root,
      body,
      mats,
      discs,
      tails,
      spins: ["Spin_FL", "Spin_FR", "Spin_RL", "Spin_RR"].map(node),
      steers: ["Wheel_FL", "Wheel_FR"].map(node),
    };
  }, [scene, color, opacity]);
  useEffect(() => () => rig.mats.forEach((m) => m.dispose()), [rig]);

  const glow = useRef(0);
  useFrame((_, delta) => {
    const s = live?.current;
    if (!s) return;
    rig.spins.forEach((w, k) => {
      if (w) w.rotation.x = (s.wheels ? s.wheels[k] : s.dist) / WHEEL_R;
    });
    rig.body.rotation.set((s.pitch ?? 0) * BODY_GAIN, 0, -(s.roll ?? 0) * BODY_GAIN);
    for (const w of rig.steers) if (w) w.rotation.y = s.steer * MAX_STEER;
    // Disques : montent vite au freinage, refroidissent en ~1 s.
    const k = 1 - Math.exp(-Math.min(delta, 0.1) / (s.brake > glow.current ? 0.12 : 0.9));
    glow.current += (s.brake - glow.current) * k;
    for (const m of rig.discs) m.emissiveIntensity = glow.current * 2.2;
    for (const m of rig.tails) m.emissiveIntensity = s.brake > 0.05 ? 3 : 0.15;
  });
  return <primitive object={rig.root} />;
}

function Car(props: CarProps) {
  return (
    <Suspense fallback={<CarBox {...props} />}>
      <CarModel {...props} />
    </Suspense>
  );
}

/** Repli pendant le chargement du modèle. */
function CarBox({ color, opacity = 1 }: { color: string; opacity?: number }) {
  const transparent = opacity < 1;
  return (
    <group>
      <mesh position={[0, 0.45, 0]}>
        <boxGeometry args={[1.95, 0.6, 4.7]} />
        <meshStandardMaterial color={color} transparent={transparent} opacity={opacity} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.95, 0.2]}>
        <boxGeometry args={[1.1, 0.45, 1.6]} />
        <meshStandardMaterial color="#111827" transparent={transparent} opacity={opacity} />
      </mesh>
    </group>
  );
}

/** Poteau de freinage : mât fin, panneau en haut. */
function BrakePole({ at, color, label, dark }: { at: THREE.Vector3; color: string; label?: string | null; dark: boolean }) {
  return (
    <group position={at}>
      <mesh position={[0, 2, 0]}>
        <cylinderGeometry args={[0.08, 0.08, 4, 8]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0, 4.2, 0]}>
        <boxGeometry args={[0.9, 0.6, 0.9]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} />
      </mesh>
      {label && (
        <Html position={[0, 5.4, 0]} center zIndexRange={[6, 0]} style={{ pointerEvents: "none" }}>
          <span
            className={
              "whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10px] font-semibold shadow " +
              (dark ? "border-white/20 bg-black/75 text-white" : "border-slate-300 bg-white/90 text-slate-800")
            }
            style={{ borderLeft: `3px solid ${color}` }}
          >
            {label}
          </span>
        </Html>
      )}
    </group>
  );
}

/** Index affiché, lissé image par image, partagé par la voiture, le fantôme et la caméra. */
interface Playhead {
  fi: number | null;
  gi: number | null;
}

function Animator({
  head,
  idx,
  ghostIdx,
  pts,
  refPts,
  ys,
  refYs,
  cum,
  refCum,
  steering,
  steerSign,
  brake,
  carRef,
  ghostRef,
  carLive,
  ghostLive,
  light,
  speed,
  gear,
  speedEl,
  gearEl,
  wheels,
  motion,
  slide,
  slip,
  gripEl,
  refWheels,
  refMotion,
  refSlide,
  gripText,
}: {
  head: React.RefObject<Playhead>;
  idx: number;
  ghostIdx: number | null;
  pts: Pt[];
  refPts: Pt[] | null;
  ys: number[];
  refYs: number[];
  cum: number[];
  refCum: number[] | null;
  steering: number[];
  steerSign: number;
  brake: number[];
  carRef: React.RefObject<THREE.Group | null>;
  ghostRef: React.RefObject<THREE.Group | null>;
  carLive: React.RefObject<CarLive>;
  ghostLive: React.RefObject<CarLive>;
  light: React.RefObject<THREE.DirectionalLight | null>;
  speed: number[];
  gear: number[];
  speedEl: React.RefObject<HTMLSpanElement | null>;
  gearEl: React.RefObject<HTMLSpanElement | null>;
  wheels: number[][];
  motion: { roll: number[]; pitch: number[] };
  slide: number[];
  slip: number[][];
  gripEl: React.RefObject<HTMLSpanElement | null>;
  refWheels: number[][];
  refMotion: { roll: number[]; pitch: number[] };
  refSlide: number[];
  /** Textes de l'étiquette (traduits hors de la scène : aucun hook de traduction dans le Canvas). */
  gripText: { lockFront: string; lockRear: string; wheelSpin: string; slide: (deg: number) => string };
}) {
  // Index lissé : la lecture avance au rythme irrégulier des rendus React.
  // Un saut de plus de 5 % du tour (clic, changement de tour) est appliqué net.
  const ease = (prev: number | null, target: number, n: number, delta: number) =>
    prev == null || Math.abs(target - prev) > n * 0.05
      ? target
      : prev + (target - prev) * (1 - Math.exp(-Math.min(delta, 0.1) / 0.08));
  useFrame((_, delta) => {
    const h = head.current;
    if (!h || pts.length < 2) return;
    h.fi = ease(h.fi, idx, pts.length, delta);
    const fi = h.fi;
    const g = carRef.current;
    const pos = p3(pts, ys, fi);
    if (g) {
      g.position.copy(pos);
      // Lacet, puis tangage selon la pente du sol (« YXZ » : le tangage se fait autour de l'axe de la voiture).
      // + glisse estimée : la caisse pivote par rapport à sa trajectoire (arrière qui sort).
      const yaw = headingAtDist(pts, cum, fi, 8) + (slide.length ? valAt(slide, fi) : 0);
      g.rotation.set(-pitchAt(ys, cum, fi), -yaw + Math.PI / 2, 0, "YXZ");
    }
    const live = carLive.current;
    live.dist = cumAt(cum, fi);
    live.steer = Math.max(-1, Math.min(1, (valAt(steering, fi) / 100) * steerSign));
    live.brake = Math.max(0, Math.min(1, valAt(brake, fi) / 100));
    live.wheels = wheels.length === 4 ? [0, 1, 2, 3].map((k) => valAt(wheels[k], fi)) as CarLive["wheels"] : undefined;
    live.roll = motion.roll.length ? valAt(motion.roll, fi) : 0;
    live.pitch = motion.pitch.length ? valAt(motion.pitch, fi) : 0;
    const ge = gripEl.current;
    if (ge) {
      const at = (k: number) => (slip[k]?.length ? valAt(slip[k], fi) : 0);
      const lockF = Math.min(at(0), at(1)) < LOCK_SLIP;
      const lockR = Math.min(at(2), at(3)) < LOCK_SLIP;
      const spin = Math.max(at(2), at(3)) > SPIN_SLIP;
      const sl = slide.length ? valAt(slide, fi) : 0;
      const text = lockF
        ? gripText.lockFront
        : lockR
          ? gripText.lockRear
          : spin
            ? gripText.wheelSpin
            : Math.abs(sl) > SLIDE_SHOWN
              ? gripText.slide(Math.round((Math.abs(sl) * 180) / Math.PI))
              : "";
      if (ge.textContent !== text) ge.textContent = text;
      ge.style.display = text ? "" : "none";
      ge.style.background = lockF || lockR ? "#dc2626" : spin ? "#ea580c" : "#7c3aed";
    }
    if (speedEl.current) speedEl.current.textContent = unitNum("speed", valAt(speed, fi));
    if (gearEl.current) gearEl.current.textContent = gearLabel(gear[Math.round(fi)]);
    // Ombre portée : lumière qui suit la voiture (cadre d'ombre serré, net).
    const l = light.current;
    if (l) {
      l.position.set(pos.x + 30, pos.y + 60, pos.z + 20);
      l.target.position.copy(pos);
      l.target.updateMatrixWorld();
    }
    if (refPts && ghostIdx != null && refCum) {
      h.gi = ease(h.gi, ghostIdx, refPts.length, delta);
      const gg = ghostRef.current;
      if (gg) {
        gg.position.copy(p3(refPts, refYs, h.gi));
        const yaw = headingAtDist(refPts, refCum, h.gi, 8) + (refSlide.length ? valAt(refSlide, h.gi) : 0);
        gg.rotation.set(-pitchAt(refYs, refCum, h.gi), -yaw + Math.PI / 2, 0, "YXZ");
      }
      const gl = ghostLive.current;
      const gi = h.gi;
      gl.dist = cumAt(refCum, gi);
      gl.wheels = refWheels.length === 4 ? ([0, 1, 2, 3].map((k) => valAt(refWheels[k], gi)) as CarLive["wheels"]) : undefined;
      gl.roll = refMotion.roll.length ? valAt(refMotion.roll, gi) : 0;
      gl.pitch = refMotion.pitch.length ? valAt(refMotion.pitch, gi) : 0;
    } else {
      h.gi = null;
    }
  });
  return null;
}

/** Caméra : poursuite, hélico, TV, embarquée, ou vue d'ensemble libre (orbite). */
function CameraRig({
  head,
  pts,
  ys,
  cum,
  chase,
  mode,
  viewMeters,
  insetLeft,
  insetRight,
  center,
  size,
  speed,
  manual,
}: {
  head: React.RefObject<Playhead>;
  pts: Pt[];
  ys: number[];
  cum: number[];
  chase: boolean;
  mode: CamMode;
  viewMeters: number;
  insetLeft: number;
  insetRight: number;
  center: THREE.Vector3;
  size: number;
  speed: number[];
  /** La souris a pris la main : la caméra reste accrochée à la voiture, sans recadrage. */
  manual: boolean;
}) {
  const { camera, size: view } = useThree();
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const lastCar = useRef<THREE.Vector3 | null>(null);
  const lastHeading = useRef<number | null>(null);
  const heading = useRef<number | null>(null);
  const target = useRef(new THREE.Vector3());
  const wasChase = useRef(chase);
  const stations = useMemo(() => tvStations(pts, cum), [pts, cum]);
  const station = useRef(-1);

  // Voiture (ou circuit) au centre de la zone libre, entre les panneaux.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const shift = (insetLeft - insetRight) / 2;
    cam.setViewOffset(view.width, view.height, -shift, 0, view.width, view.height);
    cam.updateProjectionMatrix();
    return () => {
      cam.clearViewOffset();
      cam.updateProjectionMatrix();
    };
  }, [camera, view.width, view.height, insetLeft, insetRight]);

  // Retour en vue d'ensemble : caméra replacée au-dessus du circuit, de biais.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    if (!chase && wasChase.current !== chase) {
      camera.position.set(center.x, center.y + size * 0.6, center.z + size * 0.75);
      camera.lookAt(center);
      controls?.target.copy(center);
    }
    if (!chase || mode !== "tv") {
      cam.fov = BASE_FOV;
      cam.updateProjectionMatrix();
    }
    station.current = -1;
    wasChase.current = chase;
    lastCar.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chase, mode, camera, center, size]);

  useFrame((_, delta) => {
    const fi = head.current?.fi;
    if (!chase || fi == null || pts.length < 2) return;
    // Amortis calés sur 60 images/s, indépendants de la cadence réelle (pas d'à-coups
    // quand une image tarde).
    const dt = Math.min(delta, 0.1) * 60;
    const k = (rate: number) => 1 - Math.pow(1 - rate, dt);
    const cam = camera as THREE.PerspectiveCamera;
    const car = p3(pts, ys, fi);
    const hd = headingAtDist(pts, cum, fi, mode === "onboard" ? 10 : 20);
    heading.current = heading.current == null ? hd : smoothAngle(heading.current, hd, k(mode === "onboard" ? 0.3 : 0.15));
    const fx = Math.cos(heading.current);
    const fz = Math.sin(heading.current);

    if (manual && controls && (mode === "chase" || mode === "heli")) {
      // La caméra suit le déplacement de la voiture ; en poursuite, l'angle choisi
      // à la souris tourne avec elle (même vue de 3/4 dans chaque virage).
      if (lastCar.current) {
        camera.position.add(car.clone().sub(lastCar.current));
        if (mode === "chase" && lastHeading.current != null) {
          let dh = heading.current - lastHeading.current;
          while (dh > Math.PI) dh -= 2 * Math.PI;
          while (dh < -Math.PI) dh += 2 * Math.PI;
          const off = camera.position.clone().sub(car).applyAxisAngle(new THREE.Vector3(0, 1, 0), -dh);
          camera.position.copy(car).add(off);
        }
      }
      lastCar.current = car;
      lastHeading.current = heading.current;
      controls.target.copy(car);
      camera.lookAt(car);
      return;
    }
    lastCar.current = car;
    lastHeading.current = heading.current;
    // Cadrage automatique : la souris tournera autour de la voiture si elle prend la main.
    controls?.target.copy(car);

    if (mode === "onboard") {
      // Œil du pilote : légèrement en arrière du centre, regard 30 m devant, pente comprise.
      camera.position.set(car.x - fx * 0.3, car.y + 1.05, car.z - fz * 0.3);
      const s = cumAt(cum, fi) + 30;
      let ka = Math.floor(fi);
      while (ka < pts.length - 1 && cum[ka] < s) ka++;
      const ahead = p3(pts, ys, ka);
      target.current.set(ahead.x, ahead.y + 0.6, ahead.z);
      camera.lookAt(target.current);
      return;
    }

    if (mode === "tv" && stations.length) {
      const s = cumAt(cum, fi);
      const sk = activeStation(stations, s);
      const st = stations[sk];
      // Altitude du poste : celle du tracé au même endroit du tour.
      let j = Math.floor(fi);
      while (j > 0 && cum[j] > st.at) j--;
      while (j < pts.length - 1 && cum[j] < st.at) j++;
      const camPos = new THREE.Vector3(st.x, yAt(ys, j) + st.height, st.y);
      // Poste fixe, cadrage serré sur la voiture ; changement de poste = coupe nette.
      station.current = sk;
      camera.position.copy(camPos);
      target.current.copy(car);
      camera.lookAt(target.current);
      const fov = tvFov(camera.position.distanceTo(car));
      if (Math.abs(cam.fov - fov) > 0.05) {
        cam.fov += (fov - cam.fov) * k(0.2);
        cam.updateProjectionMatrix();
      }
      return;
    }

    if (mode !== "chase" && mode !== "tv" && Math.abs(cam.fov - BASE_FOV) > 0.05) {
      cam.fov = BASE_FOV;
      cam.updateProjectionMatrix();
    }
    if (mode === "heli") {
      // Nord en haut, ne tourne pas avec la voiture : la forme du virage se lit.
      const up = Math.max(25, viewMeters * 0.55);
      const desired = new THREE.Vector3(car.x, car.y + up, car.z + up * 0.45);
      camera.position.lerp(desired, k(0.15));
      target.current.lerp(car, k(0.25));
      camera.lookAt(target.current);
      return;
    }

    // Poursuite : la focale s'ouvre avec la vitesse (+7° entre 150 et 300 km/h), sensation de vitesse.
    const v = valAt(speed, fi);
    const u = Math.min(1, Math.max(0, (v - 150) / 150));
    const fov = BASE_FOV + 7 * u * u * (3 - 2 * u);
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * k(0.08);
      cam.updateProjectionMatrix();
    }
    // Distance et hauteur suivent le zoom du Studio (80 m → près, 2500 m → très haut).
    const back = Math.max(9, viewMeters * 0.09);
    const up = Math.max(4, viewMeters * 0.045);
    const desired = new THREE.Vector3(car.x - fx * back, car.y + up, car.z - fz * back);
    camera.position.lerp(desired, k(0.18));
    const look = new THREE.Vector3(car.x + fx * back * 0.6, car.y, car.z + fz * back * 0.6);
    target.current.lerp(look, k(0.25));
    camera.lookAt(target.current);
  });
  return null;
}

/**
 * Sens du braquage appris sur le tour : signe de la corrélation entre le volant
 * et le lacet (le canal du jeu ne dit pas si « + » tourne à droite ou à gauche).
 */
function learnSteerSign(pts: Pt[], cum: number[], steering: number[]): number {
  if (pts.length < 40 || steering.length < 40) return 1;
  let acc = 0;
  const step = 8;
  for (let i = step; i < pts.length - step; i += step) {
    let d = headingAtDist(pts, cum, i + step / 2, 6) - headingAtDist(pts, cum, i - step / 2, 6);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    // Lacet de la voiture (rotation Y) = −cap.
    acc += (steering[i] ?? 0) * -d;
  }
  return acc < 0 ? -1 : 1;
}

export function StudioMap3D(props: StudioMap3DProps) {
  const { elevation, refElevation, surface, throttle, brake, theme } = props;
  // GPS lissé (marches d'escalier vues de près sinon) ; même nombre de points, indices inchangés.
  const pts = useMemo(() => smoothTrack(props.pts), [props.pts]);
  const refPts = useMemo(() => (props.refPts ? smoothTrack(props.refPts) : null), [props.refPts]);
  const dark = theme === "dark";
  const bg = dark ? "#05070c" : "#dfe7ef";
  const cum = useMemo(() => cumulative(pts), [pts]);
  // Comportement de la voiture d'après la télémétrie : roues, suspensions, glisse (estimée).
  const wheelSpeed = props.wheelSpeed;
  const time = props.time;
  const wheelDist = useMemo(
    () => (time && wheelSpeed?.length === 4 ? wheelTravel(time, wheelSpeed) : []),
    [time, wheelSpeed],
  );
  const wheelSlip = useMemo(
    () => (wheelSpeed?.length === 4 ? wheelSlipRatio(wheelSpeed, props.speed) : []),
    [wheelSpeed, props.speed],
  );
  const motion = useMemo(
    () => (props.susp?.length === 4 ? bodyMotion(props.susp) : { roll: [], pitch: [], heave: [] }),
    [props.susp],
  );
  const slide = useMemo(
    () => (time && wheelSpeed?.length === 4 ? bodySlip(pts, cum, time, wheelSpeed, props.speed) : []),
    [pts, cum, time, wheelSpeed, props.speed],
  );
  const refCum = useMemo(() => (refPts ? cumulative(refPts) : null), [refPts]);
  // Le fantôme bouge de la même façon, d'après les canaux du tour de référence.
  const { refTime, refWheelSpeed, refSusp, refSpeed } = props;
  const refWheelDist = useMemo(
    () => (refTime && refWheelSpeed?.length === 4 ? wheelTravel(refTime, refWheelSpeed) : []),
    [refTime, refWheelSpeed],
  );
  const refMotion = useMemo(
    () => (refSusp?.length === 4 ? bodyMotion(refSusp) : { roll: [], pitch: [], heave: [] }),
    [refSusp],
  );
  const refSlide = useMemo(
    () =>
      refPts && refCum && refTime && refSpeed && refWheelSpeed?.length === 4
        ? bodySlip(refPts, refCum, refTime, refWheelSpeed, refSpeed)
        : [],
    [refPts, refCum, refTime, refWheelSpeed, refSpeed],
  );
  const steerSign = useMemo(() => learnSteerSign(pts, cum, props.steering), [pts, cum, props.steering]);

  const road = useMemo(() => (surface ? roadGeometry(surface, pts, elevation) : null), [surface, pts, elevation]);
  // Hauteur du sol sous chaque point : celle du ruban (lissé) quand il existe, sinon le relief brut.
  // La voiture, le fantôme, la trajectoire et les repères s'y posent : aucune voiture qui flotte.
  const ground = useMemo(() => {
    if (!road || !surface) return elevation.map((e) => (e ?? 0) * Z_SCALE);
    const centers = surface.left.map((L, i) => ({ x: (L.x + surface.right[i].x) / 2, y: (L.y + surface.right[i].y) / 2 }));
    return groundHeights(pts, centers, road.sy);
  }, [road, surface, pts, elevation]);
  const refGround = useMemo(() => {
    if (!refPts) return [];
    if (!road || !surface) return (refElevation ?? []).map((e) => (e ?? 0) * Z_SCALE);
    const centers = surface.left.map((L, i) => ({ x: (L.x + surface.right[i].x) / 2, y: (L.y + surface.right[i].y) / 2 }));
    return groundHeights(refPts, centers, road.sy);
  }, [road, surface, refPts, refElevation]);

  // Trajectoire colorée selon le mode, juste au-dessus du ruban.
  const traj = useMemo(() => {
    const n = Math.min(pts.length, ground.length || pts.length);
    const points: [number, number, number][] = [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, sumY = 0;
    for (let i = 0; i < n; i++) {
      const y = ground[i] ?? 0;
      points.push([pts[i].x, y + 0.08, pts[i].y]);
      minX = Math.min(minX, pts[i].x);
      maxX = Math.max(maxX, pts[i].x);
      minZ = Math.min(minZ, pts[i].y);
      maxZ = Math.max(maxZ, pts[i].y);
      minY = Math.min(minY, y);
      sumY += y;
    }
    const center = new THREE.Vector3((minX + maxX) / 2, n ? sumY / n : 0, (minZ + maxZ) / 2);
    const size = Math.max(maxX - minX, maxZ - minZ) || 100;
    return { points, n, center, size, minY: Number.isFinite(minY) ? minY : 0 };
  }, [pts, ground]);

  const colors = useMemo(
    () =>
      lineColors(
        props.lineMode,
        { throttle, brake, speed: props.speed, gear: props.gear, delta: props.delta, dist: props.dist },
        traj.n,
      ),
    [props.lineMode, throttle, brake, props.speed, props.gear, props.delta, props.dist, traj.n],
  );

  const refLine = useMemo(() => {
    if (!refPts || refPts.length < 2) return null;
    return refPts.map((p, k) => [p.x, (refGround[k] ?? 0) + 0.12, p.y] as [number, number, number]);
  }, [refPts, refGround]);

  useEffect(() => () => road?.geometry.dispose(), [road]);

  // Vibreurs, départ et secteurs : posés sur le ruban (besoin des bords de piste).
  // Clés stables : les listes arrivent recréées à chaque rendu de la lecture ; sans
  // elles, vibreurs et lignes seraient reconstruits à chaque image (saccades).
  const apexKey = props.corners.map((c) => c.idx).join(",");
  const sectorKey = (props.sectorStarts ?? []).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const apexPts = useMemo(() => props.corners.map((c) => pointAt(pts, c.idx)), [apexKey, pts]);
  const kerbs = useMemo(() => (surface && road ? kerbGeometry(surface, road.sy, apexPts) : null), [surface, road, apexPts]);
  useEffect(() => () => kerbs?.dispose(), [kerbs]);
  const lines = useMemo(() => {
    if (!surface || !road || pts.length < 3) return null;
    const across = (i: number, lift: number) => {
      const k = nearestSection(surface, pts[Math.min(pts.length - 1, Math.max(0, i))]);
      return { L: surface.left[k], R: surface.right[k], y: road.sy[k] + lift, k };
    };
    const s = across(0, 0.08);
    const along = { x: pts[Math.min(pts.length - 1, 5)].x - pts[0].x, y: pts[Math.min(pts.length - 1, 5)].y - pts[0].y };
    const start = checkerGeometry(s.L, s.R, s.y, along);
    const sectors = (props.sectorStarts ?? []).map((i, k) => {
      const a = across(i, 0.1);
      return {
        key: k,
        points: [
          [a.L.x, a.y, a.L.y],
          [a.R.x, a.y, a.R.y],
        ] as [number, number, number][],
        label: `S${k + 2}`,
        at: new THREE.Vector3((a.L.x + a.R.x) / 2, a.y + 3, (a.L.y + a.R.y) / 2),
      };
    });
    return { start, sectors };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surface, road, pts, sectorKey]);
  useEffect(() => () => lines?.start.dispose(), [lines]);

  const head = useRef<Playhead>({ fi: null, gi: null });
  const carRef = useRef<THREE.Group>(null);
  const ghostRef = useRef<THREE.Group>(null);
  const carLive = useRef<CarLive>({ dist: 0, steer: 0, brake: 0 });
  const ghostLive = useRef<CarLive>({ dist: 0, steer: 0, brake: 0 });
  const light = useRef<THREE.DirectionalLight>(null);
  const speedEl = useRef<HTMLSpanElement>(null);
  const gearEl = useRef<HTMLSpanElement>(null);
  const gripEl = useRef<HTMLSpanElement>(null);
  const { t } = useTranslation();
  const gripText = useMemo(
    () => ({
      lockFront: t("studio.lockFront"),
      lockRear: t("studio.lockRear"),
      wheelSpin: t("studio.wheelSpin"),
      slide: (deg: number) => t("studio.slideEst", { deg }),
    }),
    [t],
  );
  const [manual, setManual] = useState(false);
  const pressing = useRef(false);
  // Nouveau mode de caméra : cadrage automatique.
  useEffect(() => setManual(false), [props.chase, props.camMode]);
  const mouseCam = !props.chase || props.camMode === "chase" || props.camMode === "heli";

  const n = pts.length;
  const idx = Math.min(Math.max(0, props.idx), Math.max(0, n - 1));
  const car = n ? p3(pts, ground, idx) : new THREE.Vector3();
  const carHeading = n > 1 ? headingAtDist(pts, cum, idx, 8) : 0;
  const ghostIdx = refPts && props.ghostIdx != null && refPts.length > 1 ? props.ghostIdx : null;
  const ghostStart = ghostIdx != null && refPts ? p3(refPts, refGround, ghostIdx) : null;

  const roadColor = dark ? "#2a3547" : "#b9c3d1";
  const edgeColor = dark ? "#64748b" : "#8391a5";
  const groundY = (road?.minY ?? traj.minY) - 2;
  const S = traj.size;
  const onboard = props.chase && props.camMode === "onboard";

  const wheel = (e: React.WheelEvent) => {
    if (!props.chase || manual || !props.onZoomWheel) return;
    props.onZoomWheel(e.deltaY > 0 ? 1.12 : 1 / 1.12);
  };
  /** Clic (pas un glisser de caméra) sur la piste ou le sol → point du tour le plus proche. */
  const seek = (e: ThreeEvent<MouseEvent>) => {
    if (!props.onSeek || e.delta > 4) return;
    e.stopPropagation();
    props.onSeek(nearestPointIndex(pts, e.point.x, e.point.z));
  };

  if (n < 2) return <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">GPS —</div>;

  return (
    <div className="absolute inset-0" onWheel={wheel}>
      <Canvas
        shadows
        camera={{
          position: [traj.center.x, traj.center.y + S * 0.6, traj.center.z + S * 0.75],
          fov: BASE_FOV,
          near: 0.3,
          far: S * 8,
        }}
        gl={{ antialias: true }}
      >
        <color attach="background" args={[bg]} />
        {/* Brume : le circuit se fond au loin, la profondeur se lit. */}
        <fog attach="fog" args={[bg, props.chase ? Math.max(150, props.viewMeters * 1.2) : S * 2, props.chase ? Math.max(600, props.viewMeters * 4) : S * 6]} />
        <hemisphereLight args={[dark ? "#b8c6ff" : "#ffffff", dark ? "#1a2416" : "#a7b59a", dark ? 0.7 : 0.9]} />
        <ambientLight intensity={dark ? 0.25 : 0.35} />
        <directionalLight
          ref={light}
          intensity={dark ? 1.1 : 1.4}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-14}
          shadow-camera-right={14}
          shadow-camera-top={14}
          shadow-camera-bottom={-14}
          shadow-camera-near={1}
          shadow-camera-far={160}
          shadow-bias={-0.0004}
        />

        {/* Sol (herbe discrète) sous le circuit ; clic = aller au point du tour. */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[traj.center.x, groundY, traj.center.z]} onClick={seek}>
          <planeGeometry args={[S * 6, S * 6]} />
          <meshStandardMaterial color={dark ? "#0a110d" : "#cfdccb"} roughness={1} />
        </mesh>
        <gridHelper
          args={[S * 6, Math.round((S * 6) / 50), dark ? "#121c18" : "#c3d0c0", dark ? "#121c18" : "#c3d0c0"]}
          position={[traj.center.x, groundY + 0.02, traj.center.z]}
        />

        {road && (
          <>
            <mesh geometry={road.geometry} receiveShadow onClick={seek}>
              <meshStandardMaterial color={roadColor} side={THREE.DoubleSide} roughness={0.95} />
            </mesh>
            <Line points={road.left} color={edgeColor} lineWidth={1.5} />
            <Line points={road.right} color={edgeColor} lineWidth={1.5} />
          </>
        )}
        {kerbs && (
          <mesh geometry={kerbs} receiveShadow>
            <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.8} />
          </mesh>
        )}
        {lines && (
          <>
            <mesh geometry={lines.start}>
              <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.7} />
            </mesh>
            {lines.sectors.map((s) => (
              <group key={s.key}>
                <Line points={s.points} color="#facc15" lineWidth={3} />
                <Html position={s.at} center zIndexRange={[4, 0]} style={{ pointerEvents: "none" }}>
                  <span className="rounded bg-yellow-400/90 px-1 font-mono text-[9px] font-bold text-black">{s.label}</span>
                </Html>
              </group>
            ))}
          </>
        )}

        <Line points={traj.points} vertexColors={colors} lineWidth={props.chase ? 4 : 2.5} />
        {refLine && (
          <Line points={refLine} color={dark ? "#e2e8f0" : "#334155"} lineWidth={1.2} dashed dashSize={4} gapSize={4} transparent opacity={0.7} />
        )}

        {/* Repères de freinage : ambre = moi, violet = référence. */}
        {(props.brakeMarks ?? []).map((b, k) => (
          <group key={k}>
            <BrakePole at={p3(pts, ground, b.idx)} color="#f59e0b" label={b.label} dark={dark} />
            {refPts && b.refIdx != null && (
              <BrakePole at={p3(refPts, refGround, b.refIdx)} color="#c084fc" dark={dark} />
            )}
          </group>
        ))}

        {/* Fantôme de la référence, translucide, écart au-dessus. */}
        {ghostStart && refPts && (
          <group ref={ghostRef} position={ghostStart}>
            <Car color="#c084fc" opacity={0.45} live={ghostLive} model={carModel(props.refCarName ?? props.carName, props.refCarClass ?? props.carClass)} />
            {props.ghostLabel && (
              <Html position={[0, 3, 0]} center zIndexRange={[6, 0]} style={{ pointerEvents: "none" }}>
                <span className="whitespace-nowrap rounded-full bg-purple-500/85 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow">
                  {props.ghostLabel}
                </span>
              </Html>
            )}
          </group>
        )}
        <group ref={carRef} position={car} rotation={[0, -carHeading + Math.PI / 2, 0]} visible={!onboard}>
          <Car color="#FFB400" live={carLive} model={carModel(props.carName, props.carClass)} />
          {!onboard && (
            <Html position={[0, 2.8, 0]} center zIndexRange={[7, 0]} style={{ pointerEvents: "none" }}>
              <span className="flex items-baseline gap-1 whitespace-nowrap rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300 shadow">
                <span ref={speedEl} className="tabular-nums" />
                <span className="text-[9px] text-white/60">{unitName("speed")}</span>
                <span ref={gearEl} className="text-white" />
              </span>
              <span
                ref={gripEl}
                className="mt-0.5 block whitespace-nowrap rounded px-1 py-px text-center font-sans text-[10px] font-semibold text-white shadow"
                style={{ display: "none" }}
              />
            </Html>
          )}
        </group>

        {/* Numéros de virage, toujours face à l'écran. */}
        {props.corners.map((c) => {
          const p = p3(pts, ground, c.idx, 6);
          return (
            <Html key={c.label} position={p} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
              <span
                className={
                  "grid h-6 min-w-6 place-items-center rounded-full border px-1 font-mono text-[10px] font-bold " +
                  (c.active
                    ? "border-primary bg-primary text-primary-foreground"
                    : c.focus
                      ? "border-amber-400 bg-black/70 text-amber-300"
                      : dark
                        ? "border-white/30 bg-black/60 text-white"
                        : "border-slate-400 bg-white/85 text-slate-800")
                }
              >
                {c.label}
              </span>
            </Html>
          );
        })}

        <Animator
          head={head}
          idx={idx}
          ghostIdx={ghostIdx}
          pts={pts}
          refPts={refPts}
          ys={ground}
          refYs={refGround}
          cum={cum}
          refCum={refCum}
          steering={props.steering}
          steerSign={steerSign}
          brake={brake}
          carRef={carRef}
          ghostRef={ghostRef}
          carLive={carLive}
          ghostLive={ghostLive}
          light={light}
          speed={props.speed}
          gear={props.gear}
          speedEl={speedEl}
          gearEl={gearEl}
          wheels={wheelDist}
          motion={motion}
          slide={slide}
          slip={wheelSlip}
          gripEl={gripEl}
          refWheels={refWheelDist}
          refMotion={refMotion}
          refSlide={refSlide}
          gripText={gripText}
        />
        <CameraRig
          head={head}
          pts={pts}
          ys={ground}
          cum={cum}
          chase={props.chase}
          mode={props.camMode}
          viewMeters={props.viewMeters}
          insetLeft={props.insetLeft}
          insetRight={props.insetRight}
          center={traj.center}
          size={S}
          speed={props.speed}
          manual={manual}
        />
        {/* Souris : orbite libre en vue d'ensemble ; en suivi, tourner / zoomer autour de la voiture. */}
        <OrbitControls
          makeDefault
          enabled={mouseCam}
          enableDamping={!props.chase}
          enablePan={!props.chase}
          enableZoom={!props.chase || manual}
          target={traj.center}
          maxDistance={props.chase ? 1500 : S * 3}
          minDistance={props.chase ? 4 : S * 0.08}
          maxPolarAngle={Math.PI / 2.05}
          // La main passe à la souris quand elle fait vraiment bouger la caméra
          // (un simple clic sur la piste, pour y aller, ne compte pas).
          onStart={() => (pressing.current = true)}
          onEnd={() => (pressing.current = false)}
          onChange={() => {
            if (pressing.current && props.chase && !manual) setManual(true);
          }}
        />
      </Canvas>
      {manual && (
        <button
          type="button"
          onClick={() => setManual(false)}
          className="absolute top-3 rounded-full border border-white/15 bg-black/70 px-3 py-1 text-xs font-semibold text-white shadow hover:bg-black/85"
          style={{ left: `calc(${props.insetLeft}px + (100% - ${props.insetLeft + props.insetRight}px) / 2)`, transform: "translateX(-50%)" }}
        >
          {t("studio.recenter")}
        </button>
      )}
      {onboard && (
        <div
          className="pointer-events-none absolute bottom-6 flex items-baseline gap-2 rounded-xl bg-black/65 px-4 py-2 font-mono text-white shadow-lg"
          style={{ left: `calc(${props.insetLeft}px + (100% - ${props.insetLeft + props.insetRight}px) / 2)`, transform: "translateX(-50%)" }}
        >
          <span className="text-3xl font-bold tabular-nums">{unitNum("speed", valAt(props.speed, idx))}</span>
          <span className="text-xs text-white/70">{unitName("speed")}</span>
          <span className="ml-2 text-2xl font-bold">{gearLabel(Math.round(valAt(props.gear, idx)))}</span>
        </div>
      )}
    </div>
  );
}

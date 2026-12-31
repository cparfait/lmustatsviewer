/**
 * Carte **3D** de la vue Studio (Three.js / react-three-fiber), pendant de
 * `StudioMap` (2D, toujours disponible) :
 *
 * - piste reconstruite (vraie largeur) posée sur le relief, vibreurs aux virages
 *   (à la corde et à l'extérieur de la sortie, placés par la géométrie : le jeu
 *   ne donne pas leur emplacement), ligne de départ en damier, lignes de secteur ;
 * - décor sobre (D-111) : bleu nuit de l'app, bords blancs, fondu au loin ; la couleur est
 *   gardée pour les tours ;
 * - trajectoires en rubans posés au sol, une couleur par tour ; la mienne peut aussi
 *   se colorer par pédales, vitesse, rapport, gain / perte (`lib/telemetry/studio3d`) ;
 * - repères de freinage : barre peinte en travers de la trajectoire, la mienne et celle
 *   de la référence, étiquette sur le virage choisi et le suivant ; sur le virage choisi,
 *   aussi frein lâché, point le plus lent et retour à fond (barres courtes) ;
 * - jusqu'à deux tours de plus (ligne et voiture translucide, une couleur chacun) ;
 * - vue d'ensemble : murs sous la piste, le relief du circuit se lit (D-112) ;
 * - à côté de chaque voiture : accélérateur ou frein (%), ma vitesse et mon rapport,
 *   l'écart de la référence ;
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

import { unitName, unitNum } from "@/lib/units";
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
  LAP_COLORS,
  pedalShown,
  pitchAt,
  ribbonMesh,
  roadHeights,
  kerbRuns,
  lineColors,
  nearestPointIndex,
  tvFov,
  tvStations,
  wheelSlipRatio,
  wheelTravel,
  wallMesh,
  type LineMode,
  type P3,
  type Rgb,
} from "@/lib/telemetry/studio3d";

const Z_SCALE = 1; // relief à l'échelle réelle
const WHEEL_R = 0.34; // rayon des roues du modèle (m)
const MAX_STEER = 0.42; // braquage affiché à fond de volant (rad), un peu forcé pour se lire
const BASE_FOV = 50;
// Recul de la vue d'ensemble (hauteur, distance), en part de la taille du circuit : il tient entier à l'écran.
const OVERVIEW = [0.8, 0.95] as const;
// Ordre dans l'image : contrôle souris (−1), voitures, caméra, étiquettes, puis leur placement à
// l'écran (0). Placées avant la caméra, les étiquettes flottaient ~100 px trop haut en poursuite.
const CAR_FRAME = -0.75;
const CAMERA_FRAME = -0.5;
const TAG_FRAME = -0.25;
const LINE_W = 0.45; // largeur des trajectoires peintes au sol (m)
const LINE_W_ONBOARD = 0.18; // vue embarquée : l'œil est à 1 m du sol
const EDGE_W = 0.22; // largeur des lignes de bord de piste (m)
const BAR_HALF = 2.4; // demi-longueur d'une barre de freinage (m)
const BAR_W = 0.4; // épaisseur d'une barre de freinage (m)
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
  /** Repère secondaire (frein lâché, point le plus lent, à fond) : barre plus courte. */
  minor?: boolean;
}

/** Tour ajouté à la comparaison, au-delà de la référence. */
export interface ExtraLap {
  key: string;
  pts: Pt[];
  /** Altitude (m) de chaque point de `pts`. */
  elevation: number[];
  color: string;
  /** Position de sa voiture dans `pts` ; `null` = voiture masquée. */
  idx: number | null;
  label: string;
  /** Rang parmi les tours ajoutés : leurs étiquettes s'empilent au lieu de se couvrir. */
  rank: number;
  /** Modèle 3D (`carModel`). */
  model: string;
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
  /** Pédales de la référence (%), indexées comme `refPts`. */
  refThrottle?: number[] | null;
  refBrake?: number[] | null;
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
  extras?: ExtraLap[];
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
 * Vibreurs en deux gris (bandes de 2,5 m ; le rouge est réservé au freinage), posés au bord du ruban, côté
 * extérieur, une géométrie pour tout le circuit (couleur par sommet).
 */
function kerbGeometry(surface: { left: Pt[]; right: Pt[] }, sy: Float64Array, apexes: Pt[], tones: [number, number]): THREE.BufferGeometry | null {
  const pos: number[] = [];
  const col: number[] = [];
  const [A, B] = tones.map((v) => [v, v, v]);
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
        const c = Math.floor(s / 2.5) % 2 === 0 ? A : B;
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

/** Couleurs par sommet attendues en espace linéaire (sinon les teintes sortent délavées). */
const linear = (c: Rgb): Rgb => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace).toArray() as Rgb;

/**
 * Ruban peint au sol. Dessiné après la piste et les voitures (`order`), sans écrire la profondeur :
 * les rubans se superposent dans l'ordre voulu, et une voiture ou une bosse devant les cache.
 */
function Ribbon({ points, width, color, colors, closed, order }: { points: P3[]; width: number; color?: string; colors?: Rgb[]; closed?: boolean; order: number }) {
  const geometry = useMemo(() => {
    const { position, index } = ribbonMesh(points, width, closed);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(position, 3));
    if (colors) {
      const col = new Float32Array(points.length * 6);
      for (let i = 0; i < points.length; i++) {
        const c = colors[i] ?? colors[colors.length - 1];
        col.set([...c, ...c], i * 6);
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    }
    g.setIndex(index);
    return g;
  }, [points, width, closed, colors]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} renderOrder={order}>
      <meshBasicMaterial
        key={colors ? "vertex" : "flat"}
        color={colors ? "#ffffff" : color}
        vertexColors={!!colors}
        side={THREE.DoubleSide}
        toneMapped={false}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-4}
        polygonOffsetUnits={-4}
      />
    </mesh>
  );
}

/** Repère de freinage : barre peinte en travers de la trajectoire, étiquette au-dessus. */
function BrakeBar({ at, heading, color, label, dark, minor }: { at: THREE.Vector3; heading: number; color: string; label?: string | null; dark: boolean; minor?: boolean }) {
  const half = minor ? BAR_HALF * 0.55 : BAR_HALF;
  const points = useMemo<P3[]>(() => {
    const nx = -Math.sin(heading) * half;
    const nz = Math.cos(heading) * half;
    return [
      [at.x - nx, at.y, at.z - nz],
      [at.x + nx, at.y, at.z + nz],
    ];
  }, [at.x, at.y, at.z, heading, half]);
  return (
    <>
      <Ribbon points={points} width={minor ? BAR_W * 0.6 : BAR_W} color={color} order={5} />
      {label && (
        <Html position={[at.x, at.y + 1.6, at.z]} center zIndexRange={[6, 0]} style={{ pointerEvents: "none" }}>
          <span
            className={
              "whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-semibold shadow " +
              (dark ? "bg-black/75 text-white" : "bg-white/90 text-slate-800")
            }
            style={{ borderLeft: `3px solid ${color}` }}
          >
            {label}
          </span>
        </Html>
      )}
    </>
  );
}

/**
 * Étiquette d'une voiture (accélérateur ou frein en %, `children` devant), à côté d'elle, à sa droite ou à sa gauche à l'écran :
 * l'écart suit l'angle de vue (voiture vue de côté = étiquette plus loin).
 */
function PedalTag({
  car,
  side,
  color,
  dark,
  index,
  throttle,
  brake,
  text,
  children,
  below,
}: {
  car: React.RefObject<THREE.Group | null>;
  side: 1 | -1;
  color: string;
  dark: boolean;
  /** Index affiché (lissé) de cette voiture. */
  index: () => number | null | undefined;
  throttle: readonly number[];
  brake: readonly number[];
  text: { throttle: string; brake: string };
  children?: React.ReactNode;
  /** Seconde ligne, sous l'étiquette. */
  below?: React.ReactNode;
}) {
  const anchor = useRef<THREE.Group>(null);
  const el = useRef<HTMLSpanElement>(null);
  const v = useMemo(() => ({ right: new THREE.Vector3(), fwd: new THREE.Vector3() }), []);
  useFrame(({ camera }) => {
    const g = car.current;
    const a = anchor.current;
    const i = index();
    if (!g || !a || i == null) return;
    v.right.setFromMatrixColumn(camera.matrixWorld, 0);
    v.fwd.set(0, 0, 1).applyQuaternion(g.quaternion);
    const along = Math.min(1, Math.abs(v.right.dot(v.fwd)));
    const reach = along * 2.5 + Math.sqrt(1 - along * along) * 1.05 + 0.35;
    a.position.copy(g.position).addScaledVector(v.right, reach * side);
    a.position.y += 0.7;
    const p = pedalShown(valAt(throttle, i), valAt(brake, i));
    const label = `${text[p.pedal]} ${p.pct} %`;
    if (el.current && el.current.textContent !== label) el.current.textContent = label;
  }, TAG_FRAME);
  return (
    <group ref={anchor}>
      <Html zIndexRange={[6, 0]} style={{ pointerEvents: "none", transform: side > 0 ? "translateY(-50%)" : "translate(-100%, -50%)" }}>
        <span
          className={
            "flex items-baseline gap-1.5 whitespace-nowrap rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums " +
            (dark ? "bg-[#081122]/85 text-white" : "bg-white/90 text-slate-800")
          }
        >
          {children}
          <span ref={el} style={{ color }} />
        </span>
        {below}
      </Html>
    </group>
  );
}

/** Murs sous les deux bords de piste (vue d'ensemble) : plus clairs sur les points hauts, fondus dans le sol. */
function ReliefWalls({ edges, base, dark }: { edges: P3[][]; base: number; dark: boolean }) {
  const geometry = useMemo(() => {
    const [low, high, foot] = (dark ? ["#16233f", "#4a6596", "#0a1428"] : ["#b4bdcc", "#8794aa", "#dbe1ea"]).map((c) => new THREE.Color(c));
    const pos: number[] = [];
    const col: number[] = [];
    const index: number[] = [];
    for (const edge of edges) {
      const w = wallMesh(edge, base);
      const at = pos.length / 3;
      for (const v of w.position) pos.push(v);
      for (const u of w.top) {
        const c = low.clone().lerp(high, u);
        col.push(c.r, c.g, c.b, foot.r, foot.g, foot.b);
      }
      for (const k of w.index) index.push(at + k);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(index);
    return g;
  }, [edges, base, dark]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial vertexColors side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}

/** Un tour de plus : sa ligne peinte au sol et sa voiture translucide, avec son étiquette. */
function ExtraLapView({ lap, road, surface, lineW, thin, dark }: { lap: ExtraLap; road: { sy: Float64Array } | null; surface: { left: Pt[]; right: Pt[] } | null; lineW: number; thin: number; dark: boolean }) {
  const pts = useMemo(() => smoothTrack(lap.pts), [lap.pts]);
  const cum = useMemo(() => cumulative(pts), [pts]);
  const ground = useMemo(() => {
    if (!road || !surface) return lap.elevation.map((e) => (e ?? 0) * Z_SCALE);
    const centers = surface.left.map((L, i) => ({ x: (L.x + surface.right[i].x) / 2, y: (L.y + surface.right[i].y) / 2 }));
    return groundHeights(pts, centers, road.sy);
  }, [road, surface, pts, lap.elevation]);
  const line = useMemo<P3[]>(() => {
    const y = road && surface ? roadHeights(pts, surface.left, surface.right, road.sy, ground) : ground;
    return pts.map((p, k) => [p.x, (y[k] ?? 0) + 0.08, p.y]);
  }, [road, surface, pts, ground]);
  const group = useRef<THREE.Group>(null);
  const shown = useRef<number | null>(null);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g || lap.idx == null) return;
    const prev = shown.current;
    const f = prev == null || Math.abs(lap.idx - prev) > pts.length * 0.05 ? lap.idx : prev + (lap.idx - prev) * (1 - Math.exp(-Math.min(delta, 0.1) / 0.08));
    shown.current = f;
    g.position.copy(p3(pts, ground, f));
    g.rotation.set(-pitchAt(ground, cum, f), -headingAtDist(pts, cum, f, 8) + Math.PI / 2, 0, "YXZ");
  }, CAR_FRAME);
  if (pts.length < 2) return null;
  return (
    <>
      <Ribbon points={line} width={lineW} color={lap.color} order={3} />
      <Line points={line} color={lap.color} lineWidth={thin} toneMapped={false} renderOrder={3} />
      {lap.idx != null && (
        <group ref={group}>
          <Car color={lap.color} opacity={0.45} model={lap.model} />
          <Html position={[0, 1.9, 0]} center zIndexRange={[7, 0]} style={{ pointerEvents: "none" }}>
            <span
              className={"block whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold shadow " + (dark ? "bg-black/75 text-white" : "bg-white/90 text-slate-800")}
              style={{ borderLeft: `3px solid ${lap.color}`, transform: `translateY(${-30 - lap.rank * 19}px)` }}
            >
              {lap.label}
            </span>
          </Html>
        </group>
      )}
    </>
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
  }, CAR_FRAME);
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
      camera.position.set(center.x, center.y + size * OVERVIEW[0], center.z + size * OVERVIEW[1]);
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
  }, CAMERA_FRAME);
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
  const { elevation, refElevation, throttle, brake, theme } = props;
  // GPS lissé (marches d'escalier vues de près sinon) ; même nombre de points, indices inchangés.
  const pts = useMemo(() => smoothTrack(props.pts), [props.pts]);
  const refPts = useMemo(() => (props.refPts ? smoothTrack(props.refPts) : null), [props.refPts]);
  // Bords lissés de la même façon (dents de scie du GPS) ; même nombre de sections.
  const surface = useMemo(
    () => (props.surface ? { ...props.surface, left: smoothTrack(props.surface.left, 5), right: smoothTrack(props.surface.right, 5) } : null),
    [props.surface],
  );
  const dark = theme === "dark";
  // Décor bleu nuit de l'app, sans autre teinte : la couleur est gardée pour les tours.
  const bg = dark ? "#060c18" : "#eceff4";
  const lap = LAP_COLORS[theme];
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

  // Lignes peintes : posées sur les triangles mêmes de la piste.
  const paintY = useMemo(() => (road && surface ? roadHeights(pts, surface.left, surface.right, road.sy, ground) : ground), [road, surface, pts, ground]);
  const refPaintY = useMemo(
    () => (refPts && road && surface ? roadHeights(refPts, surface.left, surface.right, road.sy, refGround) : refGround),
    [road, surface, refPts, refGround],
  );

  // Trajectoire colorée selon le mode, juste au-dessus du ruban.
  const traj = useMemo(() => {
    const n = Math.min(pts.length, paintY.length || pts.length);
    const points: [number, number, number][] = [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, sumY = 0;
    for (let i = 0; i < n; i++) {
      const y = paintY[i] ?? 0;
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
  }, [pts, paintY]);

  const colors = useMemo(
    () =>
      lineColors(
        props.lineMode,
        { throttle, brake, speed: props.speed, gear: props.gear, delta: props.delta, dist: props.dist, lapColor: lap.me },
        traj.n,
      ).map(linear),
    [props.lineMode, throttle, brake, props.speed, props.gear, props.delta, props.dist, traj.n, lap.me],
  );

  const refLine = useMemo(() => {
    if (!refPts || refPts.length < 2) return null;
    return refPts.map((p, k) => [p.x, (refPaintY[k] ?? 0) + 0.08, p.y] as [number, number, number]);
  }, [refPts, refPaintY]);

  useEffect(() => () => road?.geometry.dispose(), [road]);

  // Vibreurs, départ et secteurs : posés sur le ruban (besoin des bords de piste).
  // Clés stables : les listes arrivent recréées à chaque rendu de la lecture ; sans
  // elles, vibreurs et lignes seraient reconstruits à chaque image (saccades).
  const apexKey = props.corners.map((c) => c.idx).join(",");
  const sectorKey = (props.sectorStarts ?? []).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const apexPts = useMemo(() => props.corners.map((c) => pointAt(pts, c.idx)), [apexKey, pts]);
  const kerbs = useMemo(() => (surface && road ? kerbGeometry(surface, road.sy, apexPts, dark ? [0.07, 0.32] : [0.35, 0.85]) : null), [surface, road, apexPts, dark]);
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
  const pedalText = useMemo(() => ({ throttle: t("studio.pedalGas"), brake: t("studio.ch_brake") }), [t]);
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

  const roadColor = dark ? "#26334b" : "#a3abb9";
  const edgeColor = dark ? "#dfe6ee" : "#ffffff";
  const S = traj.size;
  // Vue d'ensemble : le sol descend, la piste devient une maquette posée dessus (murs de relief).
  const groundY = (road?.minY ?? traj.minY) - (props.chase ? 2 : Math.max(2, S * 0.015));
  const edges = useMemo(() => (road ? [road.left, road.right] : null), [road]);
  const onboard = props.chase && props.camMode === "onboard";
  // De loin, un ruban de 45 cm passe sous le pixel : un trait fin de même couleur garde la ligne visible.
  const wide = !props.chase || (props.camMode !== "tv" && !onboard && props.viewMeters > 800);
  const thin = wide ? 2.5 : 1;
  const lineW = onboard ? LINE_W_ONBOARD : LINE_W;
  // Fondu : la piste s'efface au loin, jamais la voiture suivie (vue de haut = plus loin d'elle).
  const fog: [number, number] = !props.chase
    ? [S * 2, S * 6]
    : props.camMode === "heli"
      ? [Math.max(80, props.viewMeters), Math.max(350, props.viewMeters * 3)]
      : props.camMode === "tv"
        ? [250, 900]
        : [Math.max(60, props.viewMeters * 0.2), Math.max(420, props.viewMeters * 1.6)];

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
    <div className="absolute inset-0 isolate" onWheel={wheel} data-right-drag>
      <Canvas
        shadows
        camera={{
          position: [traj.center.x, traj.center.y + S * OVERVIEW[0], traj.center.z + S * OVERVIEW[1]],
          fov: BASE_FOV,
          near: 0.3,
          far: S * 8,
        }}
        gl={{ antialias: true }}
      >
        <color attach="background" args={[bg]} />
        <fog attach="fog" args={[bg, ...fog]} />
        <hemisphereLight args={["#ffffff", dark ? "#1d2a44" : "#b9bfcc", dark ? 1.1 : 1.1]} />
        <ambientLight intensity={dark ? 0.25 : 0.35} />
        <directionalLight
          ref={light}
          intensity={dark ? 1.6 : 1.6}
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

        {/* Sol uni sous le circuit ; clic = aller au point du tour. */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[traj.center.x, groundY, traj.center.z]} onClick={seek}>
          <planeGeometry args={[S * 6, S * 6]} />
          <meshBasicMaterial color={dark ? "#081122" : "#e1e6ed"} toneMapped={false} />
        </mesh>

        {road && (
          <>
            <mesh geometry={road.geometry} receiveShadow onClick={seek}>
              <meshStandardMaterial color={roadColor} side={THREE.DoubleSide} roughness={0.95} />
            </mesh>
            {[road.left, road.right].map((edge, k) => (
              <group key={k}>
                <Ribbon points={edge} width={EDGE_W} color={edgeColor} order={1} />
                <Line points={edge} color={edgeColor} lineWidth={1} toneMapped={false} transparent opacity={wide ? 0.55 : 0.8} />
              </group>
            ))}
          </>
        )}
        {!props.chase && edges && <ReliefWalls edges={edges} base={groundY} dark={dark} />}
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
                <Ribbon points={s.points} width={0.5} color={edgeColor} order={2} />
                <Html position={s.at} center zIndexRange={[4, 0]} style={{ pointerEvents: "none" }}>
                  <span className={"rounded px-1 font-mono text-[9px] font-bold " + (dark ? "bg-white/85 text-black" : "bg-slate-700/85 text-white")}>{s.label}</span>
                </Html>
              </group>
            ))}
          </>
        )}

        {/* Une couleur par tour : rubans au sol, la mienne par-dessus. */}
        {refLine && (
          <>
            <Ribbon points={refLine} width={lineW} color={lap.ref} order={3} />
            <Line points={refLine} color={lap.ref} lineWidth={wide ? 1.5 : thin} toneMapped={false} renderOrder={3} />
          </>
        )}
        {(props.extras ?? []).map((x) => (
          <ExtraLapView key={x.key} lap={x} road={road} surface={surface} lineW={lineW} thin={wide ? 1.5 : thin} dark={dark} />
        ))}
        <Ribbon points={traj.points} width={lineW} colors={colors} order={4} />
        <Line points={traj.points} vertexColors={colors} lineWidth={thin} toneMapped={false} renderOrder={4} />

        {/* Repères de freinage, à la couleur de chaque tour. */}
        {(props.brakeMarks ?? []).map((b, k) => (
          <group key={k}>
            {refPts && refCum && b.refIdx != null && (
              <BrakeBar at={p3(refPts, refPaintY, b.refIdx, 0.1)} heading={headingAtDist(refPts, refCum, b.refIdx, 8)} color={lap.ref} dark={dark} minor={b.minor} />
            )}
            <BrakeBar at={p3(pts, paintY, b.idx, 0.1)} heading={headingAtDist(pts, cum, b.idx, 8)} color={lap.me} label={b.label} dark={dark} minor={b.minor} />
          </group>
        ))}

        {/* Fantôme de la référence, translucide. */}
        {ghostStart && refPts && (
          <group ref={ghostRef} position={ghostStart}>
            <Car color={lap.ref} opacity={0.45} live={ghostLive} model={carModel(props.refCarName ?? props.carName, props.refCarClass ?? props.carClass)} />
          </group>
        )}
        <group ref={carRef} position={car} rotation={[0, -carHeading + Math.PI / 2, 0]} visible={!onboard}>
          <Car color={lap.me} live={carLive} model={carModel(props.carName, props.carClass)} />
        </group>

        {/* Numéros de virage, face à l'écran ; caméra suivie : seulement ceux des environs (le reste est dans le fondu). */}
        {props.corners.map((c) => {
          if (props.chase && !c.active && Math.hypot(pts[c.idx].x - car.x, pts[c.idx].y - car.z) > Math.max(500, props.viewMeters * 1.2)) return null;
          const p = p3(pts, ground, c.idx, 6);
          return (
            <Html key={c.label} position={p} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
              <span
                className={
                  "grid h-6 min-w-6 place-items-center rounded-full border px-1 font-mono text-[10px] font-bold " +
                  (c.active
                    ? "border-primary bg-primary text-primary-foreground"
                    : c.focus
                      ? "border-primary bg-black/70 text-white"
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
        {/* À côté des voitures : la mienne à droite (vitesse, rapport, pédale), la référence à gauche (écart, pédale). */}
        {!onboard && (
          <PedalTag
            car={carRef}
            side={1}
            color={lap.me}
            dark={dark}
            index={() => head.current.fi}
            throttle={throttle}
            brake={brake}
            text={pedalText}
            below={
              <span
                ref={gripEl}
                className="mt-0.5 block w-fit whitespace-nowrap rounded px-1 py-px font-sans text-[10px] font-semibold text-white shadow"
                style={{ display: "none" }}
              />
            }
          >
            <span>
              <span ref={speedEl} /> <span className="text-[9px] opacity-60">{unitName("speed")}</span>
            </span>
            <span ref={gearEl} />
          </PedalTag>
        )}
        {ghostStart && (
          <PedalTag
            car={ghostRef}
            side={-1}
            color={lap.ref}
            dark={dark}
            index={() => head.current.gi}
            throttle={props.refThrottle ?? []}
            brake={props.refBrake ?? []}
            text={pedalText}
          >
            {props.ghostLabel && <span>{props.ghostLabel}</span>}
          </PedalTag>
        )}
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

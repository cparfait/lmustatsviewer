import { useEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { Line, OrbitControls } from "@react-three/drei";
import type { TrackSurface } from "@/lib/telemetry/trackSurface";

interface Track3DProps {
  lat: number[];
  lon: number[];
  /** Altitude reconstruite (m), même longueur. */
  elevation: number[];
  throttle: number[];
  brake: number[];
  /** Index de la voiture (mode lecteur). */
  carIndex: number;
  /** Bords de piste reconstruits (vraie largeur) → ruban de piste 3D. */
  trackSurface?: TrackSurface;
  /** Exagération verticale du relief. */
  zScale?: number;
  height?: number;
  theme: "dark" | "light";
}

const COL_THROTTLE: [number, number, number] = [0.13, 0.77, 0.37];
const COL_BRAKE: [number, number, number] = [0.94, 0.27, 0.27];
const COL_COAST: [number, number, number] = [0.58, 0.64, 0.72];

/**
 * Carte 3D du circuit (Three.js / react-three-fiber), inspirée de LMU Telemetry
 * Lab. Le relief vient de `elevation` (reconstruit, cf. `lib/elevation.ts`) car
 * les fichiers LMU n'ont pas de canal d'altitude. Tracé coloré accélérateur /
 * frein / roue libre, voiture animée, caméra orbitale.
 */
export function Track3D({
  lat,
  lon,
  elevation,
  throttle,
  brake,
  carIndex,
  trackSurface,
  zScale = 4,
  height = 300,
  theme,
}: Track3DProps) {
  // Projection locale (mètres) centrée + couleurs par point. Mémoïsé → la
  // géométrie n'est pas reconstruite à chaque frame de lecture.
  const { points, colors, size, carPoints, proj } = useMemo(() => {
    const n = Math.min(lat.length, lon.length, elevation.length);
    if (n < 2) {
      return { points: [] as [number, number, number][], colors: [] as [number, number, number][], size: 100, carPoints: [] as [number, number, number][], proj: null as null | { latC: number; lonC: number; lonScale: number; DEG: number } };
    }
    let latC = 0;
    let lonC = 0;
    for (let i = 0; i < n; i++) {
      latC += lat[i];
      lonC += lon[i];
    }
    latC /= n;
    lonC /= n;
    const lonScale = Math.cos((latC * Math.PI) / 180);
    const DEG = 111320;
    const pts: [number, number, number][] = new Array(n);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = (lon[i] - lonC) * lonScale * DEG;
      const z = -(lat[i] - latC) * DEG;
      const y = (elevation[i] ?? 0) * zScale;
      pts[i] = [x, y, z];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const cols: [number, number, number][] = new Array(n);
    for (let i = 0; i < n; i++) {
      const br = brake[i] ?? 0;
      const th = throttle[i] ?? 0;
      cols[i] = br > 5 ? COL_BRAKE : th > 5 ? COL_THROTTLE : COL_COAST;
    }
    const sz = Math.max(maxX - minX, maxZ - minZ) || 100;
    return { points: pts, colors: cols, size: sz, carPoints: pts, proj: { latC, lonC, lonScale, DEG } };
  }, [lat, lon, elevation, throttle, brake, zScale]);

  // Ruban de piste 3D : maillage entre bord gauche et bord droit.
  //
  // Altitude d'une section (paire gauche/droite) = altitude de la trajectoire au
  // même endroit du tour. Recherche **guidée par la progression** (fenêtre autour
  // de l'index attendu) au lieu d'un plus proche voisin sur toute la boucle : sinon
  // là où deux portions se frôlent (épingle, droites parallèles, pit lane) le bord
  // prenait l'altitude de l'autre portion → lames et marches. Une seule altitude
  // par section (dévers ignoré) → plus de ruban vrillé, puis lissage le long du
  // tour pour gommer le bruit résiduel.
  const roadGeom = useMemo(() => {
    if (!trackSurface || !proj || points.length < 2) return null;
    const { latC, lonC, lonScale, DEG } = proj;
    const m = Math.min(trackSurface.leftLat.length, trackSurface.rightLat.length);
    if (m < 3) return null;

    const rn = points.length;
    const prog = trackSurface.progress;
    const win = Math.max(20, Math.round(rn * 0.06)); // ±6 % du tour
    // Au-delà, le point trouvé dans la fenêtre n'est pas la bonne portion
    // (tour partiel, sortie des stands…) → repli sur une recherche globale.
    const maxD2 = 40 * 40;
    // Altitude projetée sur le segment le plus proche (interpolée, pas en
    // escalier).
    const yOnSegment = (j: number, x: number, z: number): number => {
      const a = points[j];
      const k = j + 1 < rn ? j + 1 : j;
      const b = points[k];
      const sx = b[0] - a[0];
      const sz = b[2] - a[2];
      const l2 = sx * sx + sz * sz;
      const t = l2 > 1e-9 ? Math.min(1, Math.max(0, ((x - a[0]) * sx + (z - a[2]) * sz) / l2)) : 0;
      return a[1] + (b[1] - a[1]) * t;
    };
    const nearestIn = (x: number, z: number, lo: number, hi: number) => {
      let bestD = Infinity;
      let bestJ = 0;
      for (let jj = lo; jj <= hi; jj++) {
        const j = ((jj % rn) + rn) % rn;
        const dx = points[j][0] - x;
        const dz = points[j][2] - z;
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          bestJ = j;
        }
      }
      return { d: bestD, j: bestJ };
    };
    const sectionY = (i: number, x: number, z: number): number => {
      const p = prog?.[i];
      let hit =
        p != null && Number.isFinite(p)
          ? nearestIn(x, z, Math.round(p * (rn - 1)) - win, Math.round(p * (rn - 1)) + win)
          : null;
      if (!hit || hit.d > maxD2) hit = nearestIn(x, z, 0, rn - 1);
      return yOnSegment(hit.j, x, z);
    };

    // 1) Projection des bords + altitude brute par section (au milieu L/R).
    const L: [number, number][] = new Array(m);
    const R: [number, number][] = new Array(m);
    const yRaw = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      const lx = (trackSurface.leftLon[i] - lonC) * lonScale * DEG;
      const lz = -(trackSurface.leftLat[i] - latC) * DEG;
      const rx = (trackSurface.rightLon[i] - lonC) * lonScale * DEG;
      const rz = -(trackSurface.rightLat[i] - latC) * DEG;
      L[i] = [lx, lz];
      R[i] = [rx, rz];
      yRaw[i] = sectionY(i, (lx + rx) / 2, (lz + rz) / 2);
    }
    // 2) Lissage circulaire (moyenne glissante ±4 sections) le long du tour.
    const sw = 4;
    const ys = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      let s = 0;
      for (let w = -sw; w <= sw; w++) s += yRaw[(((i + w) % m) + m) % m];
      ys[i] = s / (2 * sw + 1);
    }

    const drop = Math.max(0.5, size * 0.0015); // ruban juste sous la ligne
    const positions = new Float32Array(m * 2 * 3);
    const leftLine: [number, number, number][] = new Array(m);
    const rightLine: [number, number, number][] = new Array(m);
    for (let i = 0; i < m; i++) {
      const [lx, lz] = L[i];
      const [rx, rz] = R[i];
      const ly = ys[i] - drop;
      const ry = ly;
      positions[i * 6] = lx;
      positions[i * 6 + 1] = ly;
      positions[i * 6 + 2] = lz;
      positions[i * 6 + 3] = rx;
      positions[i * 6 + 4] = ry;
      positions[i * 6 + 5] = rz;
      // Liseré de bord légèrement au-dessus de la surface (z-fight évité).
      leftLine[i] = [lx, ly + drop * 0.5, lz];
      rightLine[i] = [rx, ry + drop * 0.5, rz];
    }
    // Ferme la boucle pour les liserés.
    leftLine.push(leftLine[0]);
    rightLine.push(rightLine[0]);
    // Deux triangles par segment (boucle fermée → dernier relié au premier).
    const idx: number[] = [];
    for (let i = 0; i < m; i++) {
      const a = (i * 2) % (m * 2); // L[i]
      const b = (i * 2 + 1) % (m * 2); // R[i]
      const c = ((i + 1) % m) * 2; // L[i+1]
      const dd = ((i + 1) % m) * 2 + 1; // R[i+1]
      idx.push(a, b, c, b, dd, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return { geometry: g, leftLine, rightLine };
  }, [trackSurface, proj, points, size]);

  // Libère l'ancien maillage quand il est remplacé (changement de fichier/tour).
  useEffect(() => () => roadGeom?.geometry.dispose(), [roadGeom]);

  const ci = Math.max(0, Math.min(carPoints.length - 1, Math.round(carIndex)));
  const carPos = carPoints[ci] ?? [0, 0, 0];
  // Cap (orientation) : direction de la trajectoire autour de l'axe vertical.
  // Calculé sur une **fenêtre** autour de la voiture (et élargie tant que l'écart
  // est trop faible) → évite le tremblement dû au bruit entre échantillons GPS
  // voisins (≈1 m à 4000 points/tour) et le cas voiture lente/arrêtée.
  let heading = 0;
  if (carPoints.length > 1) {
    const last = carPoints.length - 1;
    const minSep = Math.max(size * 0.01, 1e-3);
    let ai = ci;
    let bi = ci;
    for (let w = 4; w <= 60; w += 4) {
      ai = Math.max(0, ci - w);
      bi = Math.min(last, ci + w);
      const dx = carPoints[bi][0] - carPoints[ai][0];
      const dz = carPoints[bi][2] - carPoints[ai][2];
      if (Math.hypot(dx, dz) >= minSep || (ai === 0 && bi === last)) break;
    }
    const a = carPoints[ai];
    const b = carPoints[bi];
    heading = Math.atan2(b[0] - a[0], b[2] - a[2]);
  }
  const cam = size * 0.85;
  const arrowScale = size * 0.0016; // forme ~23 unités → flèche visible mais discrète
  const outlineColor = theme === "dark" ? "#ffffff" : "#0A0E1A";
  // Mêmes couleurs que la carte 2D (`TrackMap`) pour un rendu cohérent.
  const roadColor = theme === "dark" ? "#334155" : "#d4dbe5";
  const roadEdgeColor = theme === "dark" ? "#1e293b" : "#94a3b8";

  // Flèche-chevron, pointe vers +Y dans l'espace forme.
  const arrowShape = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 5.75); // pointe
    s.lineTo(8, -17.25);
    s.lineTo(0, -12.25); // creux arrière
    s.lineTo(-8, -17.25);
    s.lineTo(0, 5.75);
    return s;
  }, []);
  const extrudeSettings = useMemo(() => ({ depth: 5, bevelEnabled: false }), []);

  if (points.length < 2) {
    return <div className="py-12 text-center text-sm text-muted-foreground">GPS —</div>;
  }

  return (
    <div style={{ height }} className="w-full">
      {/* Canvas transparent → hérite du fond (thématisé) de la carte, comme la 2D.
          Évite le fond figé qui ne suivait pas le thème. */}
      <Canvas
        camera={{ position: [0, cam * 0.7, cam], fov: 50, near: 1, far: size * 10 }}
        gl={{ alpha: true, antialias: true }}
        style={{ background: "transparent" }}
      >
        <ambientLight intensity={0.8} />
        <directionalLight position={[1, 2, 1]} intensity={0.6} />
        {/* Ruban de piste reconstruit (vraie largeur), sous la trajectoire.
            Couleur plate identique à la carte 2D (`meshBasicMaterial`, non
            éclairé) + liserés de bord, pour un rendu cohérent et lisible. */}
        {roadGeom && (
          <>
            <mesh geometry={roadGeom.geometry}>
              <meshBasicMaterial color={roadColor} side={THREE.DoubleSide} />
            </mesh>
            <Line points={roadGeom.leftLine} color={roadEdgeColor} lineWidth={1.5} />
            <Line points={roadGeom.rightLine} color={roadEdgeColor} lineWidth={1.5} />
          </>
        )}
        <Line points={points} vertexColors={colors} lineWidth={3} />
        {/* Flèche de position, à plat, pointant le sens de marche (style Lab).
            Contour contrasté (flèche un peu plus grande, dessous) + remplissage or. */}
        <SmoothCar
          x={carPos[0]}
          y={carPos[1] + size * 0.01}
          z={carPos[2]}
          heading={heading}
          scale={arrowScale}
        >
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -1.5, 0]} scale={1.35}>
            <extrudeGeometry args={[arrowShape, extrudeSettings]} />
            <meshBasicMaterial color={outlineColor} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <extrudeGeometry args={[arrowShape, extrudeSettings]} />
            <meshBasicMaterial color="#FFB400" />
          </mesh>
        </SmoothCar>
        <OrbitControls enableDamping target={[0, 0, 0]} maxDistance={size * 3} minDistance={size * 0.15} />
      </Canvas>
    </div>
  );
}

/** Temps de réponse du lissage (s) : assez court pour coller à la lecture, assez long pour gommer les à-coups. */
const SMOOTH_S = 0.08;

/**
 * Voiture glissée image par image vers sa position cible (rendu 3D), au lieu de
 * sauter d'un échantillon à l'autre au rythme irrégulier des rendus React de la
 * page : la position et le cap suivent la cible par lissage exponentiel. Un saut
 * de plus d'un dixième de la piste (clic sur le graphe, changement de tour) est
 * appliqué tout de suite.
 */
function SmoothCar({ x, y, z, heading, scale, children }: { x: number; y: number; z: number; heading: number; scale: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const target = useRef({ x, y, z, heading });
  target.current = { x, y, z, heading };
  const placed = useRef(false);
  useFrame((_, delta) => {
    const g = ref.current;
    if (!g) return;
    const t = target.current;
    const jump = Math.hypot(t.x - g.position.x, t.z - g.position.z) > Math.abs(scale) * 2000;
    if (!placed.current || jump) {
      g.position.set(t.x, t.y, t.z);
      g.rotation.y = t.heading;
      placed.current = true;
      return;
    }
    const k = 1 - Math.exp(-Math.min(delta, 0.1) / SMOOTH_S);
    g.position.x += (t.x - g.position.x) * k;
    g.position.y += (t.y - g.position.y) * k;
    g.position.z += (t.z - g.position.z) * k;
    let d = t.heading - g.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    g.rotation.y += d * k;
  });
  return (
    <group ref={ref} scale={scale}>
      {children}
    </group>
  );
}

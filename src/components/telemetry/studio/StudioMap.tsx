/**
 * Carte plein cadre de la vue Studio, dessinée en **canvas** : les tracés sont
 * préparés une fois (`Path2D`, en mètres) et seule la transformation de caméra
 * change à chaque image → lecture fluide, sans redessiner un gros SVG.
 *
 * Caméra : « poursuite » (la voiture monte vers le haut de l'écran, cap lissé
 * sur ±20 m de piste et dans le temps, position interpolée entre échantillons)
 * ou « vue d'ensemble » (tout le circuit). La voiture est centrée dans la zone
 * **libre** de l'écran (`insetLeft` / `insetRight`), jamais sous les panneaux.
 *
 * Calques : piste reconstruite → trajectoire colorée par les pédales (vert
 * accélérateur, rouge frein, gris roue libre) → référence en pointillés →
 * fantôme de la référence au même instant → voiture → numéros de virage
 * (dessinés droits, à l'échelle de l'écran).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { LAP_COLORS } from "@/lib/telemetry/studio3d";
import {
  bounds,
  cumulative,
  headingAtDist,
  pedalRuns,
  pointAt,
  smoothAngle,
  type Pt,
} from "@/lib/telemetry/studioGeom";

const COLORS = { throttle: "#22c55e", brake: "#ef4444", coast: "#94a3b8" } as const;

export interface StudioMapProps {
  pts: Pt[];
  refPts?: Pt[] | null;
  surface?: { left: Pt[]; right: Pt[] } | null;
  throttle: number[];
  brake: number[];
  /** Index de la voiture dans `pts` (fractionnaire pendant la lecture). */
  idx: number;
  /** Index du fantôme (référence au même instant) dans `refPts`. */
  ghostIdx?: number | null;
  /** Tours ajoutés à la comparaison : ligne fine et rond de la même couleur. */
  extras?: { key: string; pts: Pt[]; color: string; idx: number | null }[];
  corners: { idx: number; label: string; focus?: boolean; active?: boolean }[];
  /** Largeur visible (m) en poursuite. */
  viewMeters: number;
  chase: boolean;
  /** Bandes masquées par les panneaux (px) : la caméra centre la voiture entre les deux. */
  insetLeft: number;
  insetRight: number;
  onZoomWheel?: (factor: number) => void;
  theme: "dark" | "light";
}

function pathOf(pts: readonly Pt[], from: number, to: number, p: Path2D) {
  p.moveTo(pts[from].x, pts[from].y);
  for (let i = from + 1; i <= to; i++) p.lineTo(pts[i].x, pts[i].y);
}

export function StudioMap(props: StudioMapProps) {
  const { pts, refPts, surface, throttle, brake, theme } = props;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 1200, h: 700 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const r = e.contentRect;
      if (r.width > 0 && r.height > 0) setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const wheelRef = useRef(props.onZoomWheel);
  wheelRef.current = props.onZoomWheel;
  const chaseRef = useRef(props.chase);
  chaseRef.current = props.chase;
  // Vue d'ensemble : zoom (molette) et déplacement (glisser) manuels, en pixels écran.
  const [view, setView] = useState({ k: 1, ox: 0, oy: 0 });
  const centerRef = useRef({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => setView({ k: 1, ox: 0, oy: 0 }), [pts]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      if (chaseRef.current) {
        wheelRef.current?.(e.deltaY < 0 ? 1 / 1.15 : 1.15);
        return;
      }
      // Vue d'ensemble : zoom ancré sous le curseur (1× à 20×), retour au plein cadre à 1×.
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left - centerRef.current.x;
      const my = e.clientY - r.top - centerRef.current.y;
      setView((v) => {
        const k = Math.min(20, Math.max(1, v.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
        if (k <= 1.001) return { k: 1, ox: 0, oy: 0 };
        const q = k / v.k;
        return { k, ox: mx - (mx - v.ox) * q, oy: my - (my - v.oy) * q };
      });
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, []);

  // Vue d'ensemble cadrée sur la piste entière (un tour partiel ne la couvre pas).
  const ext = useMemo(
    () => bounds(surface ? [...pts, ...surface.left, ...surface.right] : pts),
    [pts, surface],
  );
  const cum = useMemo(() => cumulative(pts), [pts]);

  // Tracés préparés une fois par tour (coordonnées en mètres).
  const paths = useMemo(() => {
    const n = pts.length;
    const runs = { throttle: new Path2D(), brake: new Path2D(), coast: new Path2D() };
    if (n > 1) for (const r of pedalRuns(throttle, brake, n)) if (r.to > r.from) pathOf(pts, r.from, r.to, runs[r.state]);
    let road: Path2D | null = null;
    if (surface && surface.left.length > 2 && surface.right.length > 2) {
      road = new Path2D();
      pathOf(surface.left, 0, surface.left.length - 1, road);
      const R = surface.right;
      for (let i = R.length - 1; i >= 0; i--) road.lineTo(R[i].x, R[i].y);
      road.closePath();
    }
    let ref: Path2D | null = null;
    if (refPts && refPts.length > 1) {
      ref = new Path2D();
      pathOf(refPts, 0, refPts.length - 1, ref);
    }
    return { runs, road, ref };
  }, [pts, refPts, surface, throttle, brake]);

  const extraKey = (props.extras ?? []).map((x) => x.key).join("|");
  const extraPaths = useMemo(
    () =>
      (props.extras ?? []).map((x) => {
        const path = new Path2D();
        if (x.pts.length > 1) pathOf(x.pts, 0, x.pts.length - 1, path);
        return path;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [extraKey, pts],
  );

  const headingRef = useRef<number | null>(null);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv || pts.length < 2) return;
    const dpr = window.devicePixelRatio || 1;
    const W = size.w;
    const H = size.h;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dark = theme === "dark";
    const pal = {
      bg: dark ? "#05070c" : "#eef1f6",
      bgCenter: dark ? "#0d1220" : "#ffffff",
      road: dark ? "#161c29" : "#dfe4ec",
      edge: dark ? "rgba(148,197,255,0.55)" : "rgba(71,85,105,0.55)",
      edgeGlow: dark ? "rgba(96,165,250,0.35)" : "rgba(0,0,0,0)",
      ref: dark ? "#f1f5f9" : "#1e293b",
      label: dark ? "#e2e8f0" : "#0f172a",
      labelBg: dark ? "#0f172a" : "#ffffff",
    };

    const freeL = Math.min(props.insetLeft, W * 0.45);
    const freeR = Math.min(props.insetRight, W * 0.6);
    const freeW = Math.max(120, W - freeL - freeR);
    const cx = freeL + freeW / 2;

    const car = pointAt(pts, props.idx);
    const target = headingAtDist(pts, cum, props.idx, 20);
    const heading = headingRef.current == null ? target : smoothAngle(headingRef.current, target, 0.2);
    headingRef.current = heading;

    let scale: number;
    let rot: number;
    let cy: number;
    let fx: number;
    let fy: number;
    if (props.chase) {
      scale = freeW / props.viewMeters;
      rot = -Math.PI / 2 - heading;
      cy = H * 0.62;
      fx = car.x;
      fy = car.y;
    } else {
      const pad = 40;
      scale = Math.min(freeW / (ext.maxX - ext.minX + 2 * pad), H / (ext.maxY - ext.minY + 2 * pad));
      scale *= view.k;
      rot = 0;
      cy = H / 2;
      fx = (ext.minX + ext.maxX) / 2;
      fy = (ext.minY + ext.maxY) / 2;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Fond : léger halo au centre de la zone libre (vignettage).
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.7);
    g.addColorStop(0, pal.bgCenter);
    g.addColorStop(1, pal.bg);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Monde : écran ← translate(cx, cy) · rotate · scale · translate(−focus).
    centerRef.current = { x: cx, y: cy };
    ctx.translate(cx + (props.chase ? 0 : view.ox), cy + (props.chase ? 0 : view.oy));
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.translate(-fx, -fy);
    const px = (v: number) => v / scale; // épaisseur écran → mètres
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    if (paths.road) {
      ctx.fillStyle = pal.road;
      ctx.fill(paths.road, "evenodd");
      // Bords de piste lumineux : trait large translucide puis trait net
      // (pas de `shadowBlur`, trop coûteux à 60 images/s sur de longs tracés).
      ctx.strokeStyle = pal.edgeGlow;
      ctx.lineWidth = px(7);
      ctx.stroke(paths.road);
      ctx.strokeStyle = pal.edge;
      ctx.lineWidth = px(2);
      ctx.stroke(paths.road);
    }
    // Tours ajoutés, sous la mienne : elle garde ses couleurs de pédales lisibles.
    (props.extras ?? []).forEach((x, k) => {
      if (!extraPaths[k]) return;
      ctx.strokeStyle = x.color;
      ctx.lineWidth = px(2);
      ctx.stroke(extraPaths[k]);
    });
    // Trajectoire « néon » : halo large translucide sous le trait net.
    const lw = props.chase ? 6 : 3.5;
    ctx.globalAlpha = 0.22;
    for (const k of ["coast", "throttle", "brake"] as const) {
      ctx.strokeStyle = COLORS[k];
      ctx.lineWidth = px(lw * 3);
      ctx.stroke(paths.runs[k]);
    }
    ctx.globalAlpha = 1;
    for (const k of ["coast", "throttle", "brake"] as const) {
      ctx.strokeStyle = COLORS[k];
      ctx.lineWidth = px(lw);
      ctx.stroke(paths.runs[k]);
    }
    if (paths.ref) {
      // Référence : chapelet de points ronds.
      ctx.strokeStyle = pal.ref;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = px(3);
      ctx.setLineDash([px(0.1), px(8)]);
      ctx.stroke(paths.ref);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    for (const x of props.extras ?? []) {
      const at = x.idx != null ? x.pts[x.idx] : null;
      if (!at) continue;
      ctx.strokeStyle = x.color;
      ctx.lineWidth = px(2.5);
      ctx.beginPath();
      ctx.arc(at.x, at.y, px(8), 0, Math.PI * 2);
      ctx.stroke();
    }
    const ghost = refPts && props.ghostIdx != null ? refPts[props.ghostIdx] : null;
    if (ghost) {
      ctx.strokeStyle = LAP_COLORS[theme].ref;
      ctx.lineWidth = px(2.5);
      ctx.setLineDash([px(3), px(3)]);
      ctx.beginPath();
      ctx.arc(ghost.x, ghost.y, px(9), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Voiture : flèche orientée selon le cap, taille fixe à l'écran.
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(heading);
    const L = px(28);
    ctx.shadowColor = `${LAP_COLORS[theme].me}cc`;
    ctx.shadowBlur = 16;
    ctx.fillStyle = `${LAP_COLORS[theme].me}29`;
    ctx.beginPath();
    ctx.arc(0, 0, L * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(L * 0.6, 0);
    ctx.lineTo(-L * 0.45, L * 0.34);
    ctx.lineTo(-L * 0.25, 0);
    ctx.lineTo(-L * 0.45, -L * 0.34);
    ctx.closePath();
    ctx.fillStyle = LAP_COLORS[theme].me;
    ctx.fill();
    ctx.strokeStyle = dark ? "#0A0E1A" : "#ffffff";
    ctx.lineWidth = px(2);
    ctx.stroke();
    ctx.restore();

    // Numéros de virage : position projetée, dessin droit à l'échelle écran.
    const m = ctx.getTransform();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const c of props.corners) {
      const p = pts[c.idx];
      if (!p) continue;
      const s = new DOMPoint(p.x, p.y).matrixTransform(m);
      const x = s.x / dpr;
      const y = s.y / dpr - 26;
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
      const r = c.active ? 14 : 12;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = c.focus ? "#ef4444" : pal.labelBg;
      ctx.fill();
      ctx.lineWidth = c.active ? 2.5 : 1.5;
      ctx.strokeStyle = c.active ? "#FFB400" : c.focus ? "#fca5a5" : pal.edge;
      ctx.stroke();
      ctx.fillStyle = c.focus ? "#ffffff" : pal.label;
      ctx.font = `700 ${c.active ? 12 : 11}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillText(c.label, x, y + 0.5);
    }
  });

  return (
    <div
      ref={box}
      className="absolute inset-0 overflow-hidden"
      style={{ cursor: props.chase ? undefined : "grab", touchAction: "none" }}
      onPointerDown={(e) => {
        if (props.chase || e.button !== 0) return;
        drag.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        drag.current = { x: e.clientX, y: e.clientY };
        setView((v) => ({ ...v, ox: v.ox + dx, oy: v.oy + dy }));
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => !props.chase && setView({ k: 1, ox: 0, oy: 0 })}
    >
      <canvas ref={canvas} style={{ width: "100%", height: "100%", display: "block" }} aria-hidden />
    </div>
  );
}

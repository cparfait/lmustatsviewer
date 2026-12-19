/**
 * Image à partager d'une séance ou d'un tour (module pur + dessin sur canvas).
 *
 * `buildShareCard` choisit les chiffres (aucun calcul nouveau : meilleur tour,
 * secteurs et régularité sont ceux de la page de séance) ; `drawShareCard`
 * les dessine aux couleurs de l'appli (thème sombre, rouge LMU). Base locale
 * seulement, rien n'est envoyé nulle part : l'image part dans le presse-papiers
 * ou dans un fichier choisi par l'utilisateur.
 */

import { fmtUnit } from "@/lib/units";
import type { LapRow, SessionDetail } from "@/lib/api";
import type { Tr } from "@/i18n";
import { formatTime, formatSectorSeconds } from "@/lib/utils";
import { computeRegularity, consistencyPct } from "@/lib/regularity";

export type ShareMode = "session" | "lap";

export interface ShareStat {
  label: string;
  value: string;
}

export interface ShareSector extends ShareStat {
  /** Meilleur secteur du joueur sur la séance. */
  best: boolean;
}

export interface ShareCardModel {
  kicker: string;
  title: string;
  subtitle: string;
  date: string;
  headline: ShareStat;
  stats: ShareStat[];
  sectors: ShareSector[];
  footer: string;
}

/** Tours chronométrés exploitables du joueur (valides, hors stand). */
export function cleanLaps(laps: LapRow[]): LapRow[] {
  return laps.filter((l) => l.is_valid && !l.is_pit && l.lap_time != null && l.lap_time > 0);
}

/** Meilleur tour valide du joueur (numéro), null sans tour exploitable. */
export function bestLapNum(laps: LapRow[]): number | null {
  let best: LapRow | null = null;
  for (const l of cleanLaps(laps)) if (!best || l.lap_time! < best.lap_time!) best = l;
  return best ? best.lap_num : null;
}

const same = (a: number | null | undefined, b: number | null | undefined) =>
  a != null && b != null && a > 0 && Math.abs(a - b) < 0.0005;

/**
 * Modèle de la carte. `null` sans joueur dans la séance, ou en mode « tour »
 * sans tour chronométré.
 */
export function buildShareCard(
  detail: SessionDetail,
  mode: ShareMode,
  t: Tr,
  opts: { lapNum?: number | null; date?: string } = {},
): ShareCardModel | null {
  const { session, results, laps } = detail;
  const me = results.find((r) => r.is_player);
  if (!me) return null;
  const mine = laps.filter((l) => l.driver_name === me.driver_name).sort((a, b) => a.lap_num - b.lap_num);
  const clean = cleanLaps(mine);
  const isRace = session.session_type.startsWith("Race");
  const online = session.setting === "Multiplayer";
  const typeLabel = t(`share.type.${isRace ? "race" : session.session_type.startsWith("Qual") ? "qualify" : "practice"}`);
  const base = {
    kicker: [typeLabel, online ? t("share.online") : t("share.offline")].join(" · ").toUpperCase(),
    title: session.track_course || session.track,
    subtitle: [me.unique_car_name || me.car_type, me.car_class].filter(Boolean).join(" · "),
    date: opts.date ?? "",
    footer: t("share.footer"),
  };
  const classSize = results.filter((r) => r.car_class === me.car_class).length;

  if (mode === "session") {
    const avg = clean.length ? clean.reduce((a, l) => a + l.lap_time!, 0) / clean.length : 0;
    // Constance sur les tours propres seulement, comme la page de séance (audit S-1).
    const reg = computeRegularity(mine);
    const cons = reg ? consistencyPct(reg.stdDev, reg.mean) : null;
    const pos = me.position > 0 ? `P${me.position}` : "—";
    const headline: ShareStat = isRace
      ? { label: t("share.result"), value: pos }
      : { label: t("share.bestLap"), value: formatTime(me.best_lap) };
    const stats: ShareStat[] = [];
    if (isRace) {
      stats.push({ label: t("share.bestLap"), value: formatTime(me.best_lap) });
      if (classSize > 1 && me.class_position > 0)
        stats.push({ label: t("share.classResult"), value: `P${me.class_position}/${classSize}` });
      if (me.grid_pos > 0 && me.position > 0) {
        const g = me.grid_pos - me.position;
        stats.push({ label: t("share.gained"), value: g > 0 ? `+${g}` : String(g) });
      }
    } else {
      stats.push({ label: t("share.position"), value: pos });
    }
    stats.push({ label: t("share.laps"), value: String(me.laps_count) });
    if (cons != null) stats.push({ label: t("share.consistency"), value: `${cons.toFixed(1)} %` });
    if (me.optimal_lap != null && me.optimal_lap > 0) stats.push({ label: t("share.optimal"), value: formatTime(me.optimal_lap) });
    const sectors: ShareSector[] = (
      [
        [me.best_lap_s1, me.abs_best_s1],
        [me.best_lap_s2, me.abs_best_s2],
        [me.best_lap_s3, me.abs_best_s3],
      ] as const
    ).map(([v, abs], i) => ({ label: `S${i + 1}`, value: formatSectorSeconds(v), best: same(v, abs) }));
    return { ...base, headline, stats: stats.slice(0, 5), sectors };
  }

  const num = opts.lapNum ?? bestLapNum(mine);
  const lap = mine.find((l) => l.lap_num === num);
  if (!lap || lap.lap_time == null || lap.lap_time <= 0) return null;
  const bestTime = clean.length ? Math.min(...clean.map((l) => l.lap_time!)) : null;
  const delta = bestTime != null ? lap.lap_time - bestTime : null;
  const stats: ShareStat[] = [
    {
      label: t("share.deltaBest"),
      // Négatif possible : tour invalide plus rapide que le meilleur tour valide.
      value: delta == null ? "—" : Math.abs(delta) < 0.0005 ? t("share.isBest") : `${delta > 0 ? "+" : ""}${delta.toFixed(3)}`,
    },
  ];
  if (lap.top_speed != null && lap.top_speed > 0) stats.push({ label: t("share.topSpeed"), value: fmtUnit("speed", lap.top_speed) });
  if (lap.position > 0) stats.push({ label: t("share.position"), value: `P${lap.position}` });
  if (lap.fcompound) stats.push({ label: t("share.tyres"), value: lap.fcompound });
  if (!lap.is_valid) stats.push({ label: t("share.validity"), value: t("share.invalid") });
  const sectors: ShareSector[] = (
    [
      [lap.s1, me.abs_best_s1],
      [lap.s2, me.abs_best_s2],
      [lap.s3, me.abs_best_s3],
    ] as const
  ).map(([v, abs], i) => ({ label: `S${i + 1}`, value: formatSectorSeconds(v), best: same(v, abs) }));
  return {
    ...base,
    headline: { label: t("share.lapN", { n: lap.lap_num }), value: formatTime(lap.lap_time) },
    stats: stats.slice(0, 5),
    sectors,
  };
}

/** Nom de fichier proposé : `lmu-spa-2026-06-08.png`. */
export function shareFileName(track: string, timestamp: number, mode: ShareMode, lapNum?: number | null): string {
  const slug =
    track
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "seance";
  const d = timestamp > 0 ? new Date(timestamp * 1000).toISOString().slice(0, 10) : "date";
  return `lmu-${slug}-${d}${mode === "lap" && lapNum ? `-tour${lapNum}` : ""}.png`;
}

// ─── Dessin ────────────────────────────────────────────────────────────────

export const SHARE_W = 1200;
export const SHARE_H = 630;

const C = {
  bg: "#0b101f",
  card: "#131a30",
  line: "#242e48",
  text: "#eef1f6",
  muted: "#8e96aa",
  red: "#FF1D43",
  orange: "#D93B00",
  best: "#b46bff",
};
const FONT = `"Bahnschrift", "Segoe UI", "Arial Narrow", sans-serif`;
const COND = `"Bahnschrift Condensed", "Bahnschrift", "Arial Narrow", sans-serif`;

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s}…`;
}

/** Dessine la carte sur un canvas de 1200 × 630 (format des aperçus de liens). */
export function drawShareCard(ctx: CanvasRenderingContext2D, m: ShareCardModel): void {
  const W = SHARE_W;
  const H = SHARE_H;
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  // Bande rouge à gauche et filet orange en bas : identité de l'appli.
  ctx.fillStyle = C.red;
  ctx.fillRect(0, 0, 14, H);
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, C.red);
  grad.addColorStop(1, C.orange);
  ctx.fillStyle = grad;
  ctx.fillRect(14, H - 8, W - 14, 8);

  const X = 64;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = C.red;
  ctx.font = `600 24px ${FONT}`;
  ctx.fillText(fit(ctx, m.kicker, 700), X, 76);
  if (m.date) {
    ctx.fillStyle = C.muted;
    ctx.textAlign = "right";
    ctx.fillText(m.date, W - 64, 76);
    ctx.textAlign = "left";
  }
  ctx.fillStyle = C.text;
  ctx.font = `700 68px ${COND}`;
  ctx.fillText(fit(ctx, m.title.toUpperCase(), W - 2 * X), X, 152);
  ctx.fillStyle = C.muted;
  ctx.font = `400 30px ${FONT}`;
  ctx.fillText(fit(ctx, m.subtitle, W - 2 * X), X, 198);

  // Chiffre principal.
  ctx.fillStyle = C.card;
  ctx.fillRect(X, 236, 360, 200);
  ctx.fillStyle = C.muted;
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText(m.headline.label.toUpperCase(), X + 28, 280);
  ctx.fillStyle = C.text;
  ctx.font = `700 96px ${COND}`;
  ctx.fillText(fit(ctx, m.headline.value, 310), X + 28, 396);

  // Chiffres secondaires (2 colonnes).
  const sx = X + 400;
  m.stats.slice(0, 6).forEach((s, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = sx + col * 340;
    const y = 270 + row * 66;
    ctx.fillStyle = C.muted;
    ctx.font = `600 18px ${FONT}`;
    ctx.fillText(s.label.toUpperCase(), x, y);
    ctx.fillStyle = C.text;
    ctx.font = `600 32px ${FONT}`;
    ctx.fillText(fit(ctx, s.value, 320), x, y + 34);
  });

  // Secteurs.
  const sy = 476;
  const sw = (W - 2 * X - 2 * 16) / 3;
  m.sectors.forEach((s, i) => {
    const x = X + i * (sw + 16);
    ctx.fillStyle = C.card;
    ctx.fillRect(x, sy, sw, 92);
    ctx.fillStyle = s.best ? C.best : C.line;
    ctx.fillRect(x, sy, 6, 92);
    ctx.fillStyle = C.muted;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(s.label, x + 24, sy + 34);
    ctx.fillStyle = s.best ? C.best : C.text;
    ctx.font = `600 38px ${FONT}`;
    ctx.fillText(s.value, x + 24, sy + 76);
  });

  ctx.fillStyle = C.muted;
  ctx.font = `400 18px ${FONT}`;
  ctx.textAlign = "right";
  ctx.fillText(m.footer, W - 64, H - 26);
  ctx.textAlign = "left";
}

/** Rend la carte en PNG. */
export async function renderShareCard(m: ShareCardModel): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d indisponible");
  // Police du titre chargée avant de dessiner (sinon repli sur la police par défaut).
  try {
    await document.fonts?.load(`700 68px ${COND}`);
  } catch {
    /* police système absente : repli */
  }
  drawShareCard(ctx, m);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG vide"))), "image/png"),
  );
}

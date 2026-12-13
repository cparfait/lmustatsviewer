/**
 * Sonie des phrases de l'ingénieur, égalisée entre les sources (Piper, voix en
 * ligne, phrases préparées) : chaque tampon est mesuré une fois (approximation
 * ITU-R BS.1770 : filtre K, blocs de 400 ms, portes −70 / −10) puis reçoit un gain
 * qui l'amène vers une cible commune. Le volume de l'utilisateur (gain maître) et
 * le limiteur de sortie restent par-dessus.
 *
 * Fonctions pures, sans Web Audio : testables telles quelles.
 */

/** Cible commune, en LUFS (avant le filtre radio et le volume de l'utilisateur). */
export const TARGET_LUFS = -16;
/** Gain maximal accordé à une phrase trop faible (+9 dB). */
export const MAX_BOOST = 2.8;
/** Atténuation maximale d'une phrase trop forte (−12 dB). */
export const MIN_GAIN = 0.25;
/** Crête visée après gain : pas d'écrêtage, de la marge pour le limiteur. */
export const PEAK_CEILING = 0.89;
/** En dessous, une phrase n'est jamais amplifiée (« Box », « Go » : mesure peu fiable). */
export const MIN_BOOST_SECONDS = 0.5;

type Coeffs = [number, number, number, number, number]; // b0 b1 b2 a1 a2 (a0 = 1)

/** Biquad RBJ (étage du filtre K), normalisé par a0. */
function biquad(kind: "shelf" | "highpass", fc: number, q: number, gainDb: number, fs: number): Coeffs {
  const w0 = (2 * Math.PI * Math.min(fc, fs * 0.45)) / fs;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (kind === "shelf") {
    const A = 10 ** (gainDb / 40);
    const s = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 + (A - 1) * cos + s);
    b1 = -2 * A * (A - 1 + (A + 1) * cos);
    b2 = A * (A + 1 + (A - 1) * cos - s);
    a0 = A + 1 - (A - 1) * cos + s;
    a1 = 2 * (A - 1 - (A + 1) * cos);
    a2 = A + 1 - (A - 1) * cos - s;
  } else {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

function filter(x: ArrayLike<number>, c: Coeffs): Float64Array {
  const [b0, b1, b2, a1, a2] = c;
  const y = new Float64Array(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = o;
    y[i] = o;
  }
  return y;
}

const toLufs = (z: number) => -0.691 + 10 * Math.log10(z);

/**
 * Sonie intégrée (LUFS) de canaux PCM flottants. `-Infinity` pour un silence.
 * Une phrase plus courte qu'un bloc (400 ms) est mesurée d'un seul tenant.
 */
export function measureLufs(channels: ArrayLike<number>[], sampleRate: number): number {
  const n = channels.length ? Math.min(...channels.map((c) => c.length)) : 0;
  if (!n || !(sampleRate > 0)) return -Infinity;
  const shelf = biquad("shelf", 1500, Math.SQRT1_2, 4, sampleRate);
  const hp = biquad("highpass", 38, 0.5, 0, sampleRate);
  // Énergie K-pondérée, cumulée sur les canaux (poids 1, voix mono ou stéréo).
  const sq = new Float64Array(n);
  for (const ch of channels) {
    const k = filter(filter(ch, shelf), hp);
    for (let i = 0; i < n; i++) sq[i] += k[i] * k[i];
  }
  const block = Math.round(0.4 * sampleRate);
  const step = Math.max(1, Math.round(0.1 * sampleRate));
  const z: number[] = [];
  if (n <= block) {
    let s = 0;
    for (let i = 0; i < n; i++) s += sq[i];
    z.push(s / n);
  } else {
    // Somme glissante : blocs de 400 ms, recouvrement de 75 %.
    const prefix = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + sq[i];
    for (let start = 0; start + block <= n; start += step) z.push((prefix[start + block] - prefix[start]) / block);
  }
  const abs = z.filter((v) => v > 0 && toLufs(v) > -70);
  if (!abs.length) return -Infinity;
  const relGate = toLufs(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
  const kept = abs.filter((v) => toLufs(v) > relGate);
  return toLufs(kept.reduce((a, b) => a + b, 0) / kept.length);
}

/** Crête absolue de canaux PCM. */
export function peakOf(channels: ArrayLike<number>[]): number {
  let p = 0;
  for (const ch of channels)
    for (let i = 0; i < ch.length; i++) {
      const v = Math.abs(ch[i]);
      if (v > p) p = v;
    }
  return p;
}

/**
 * Gain linéaire qui amène une phrase vers `TARGET_LUFS`. Bornes :
 * - silence ou mesure impossible → 1 (rien n'est touché) ;
 * - amplification ≤ `MAX_BOOST`, jamais au-delà de la crête `PEAK_CEILING`, et
 *   aucune pour une phrase de moins de `MIN_BOOST_SECONDS` ;
 * - atténuation ≥ `MIN_GAIN` (une phrase trop forte est toujours ramenée).
 */
export function loudnessGain(lufs: number, peak: number, durationS: number): number {
  if (!Number.isFinite(lufs) || !(peak > 0)) return 1;
  const wanted = 10 ** ((TARGET_LUFS - lufs) / 20);
  if (wanted <= 1) return Math.max(MIN_GAIN, wanted);
  if (durationS < MIN_BOOST_SECONDS) return 1;
  return Math.max(1, Math.min(wanted, MAX_BOOST, PEAK_CEILING / peak));
}

/** Gain d'égalisation de canaux PCM (mesure + bornes). */
export function normalizeGainFor(channels: ArrayLike<number>[], sampleRate: number): number {
  const n = channels.length ? channels[0].length : 0;
  return loudnessGain(measureLufs(channels, sampleRate), peakOf(channels), n / (sampleRate || 1));
}

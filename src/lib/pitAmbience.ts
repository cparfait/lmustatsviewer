/**
 * Ambiance du stand sous la voix de l'ingénieur (D-113) : ce que son micro capterait
 * au muret. Rumeur continue, voitures qui passent au loin, pistolet à roues.
 *
 * Tout est **calculé** ici (aucun fichier audio, aucun son du jeu). Les fonctions
 * `render…` sont pures (tirage injecté) : testables sans Web Audio.
 */

export const AMBIENCE_RATE = 24_000;

type Rnd = () => number;

// ── Ce qui roule en ce moment ────────────────────────────────────────────────

/**
 * Ce que le micro du stand peut capter maintenant : `busy` = du monde lancé en piste,
 * `few` = quelques voitures, `neutral` = tout le monde au ralenti (drapeau jaune général,
 * voiture de sécurité), `quiet` = personne à pleine vitesse (avant le départ, tour de
 * chauffe, séance finie ou arrêtée, piste vide).
 */
export type TrackMood = "busy" | "few" | "neutral" | "quiet";

interface MoodFrame {
  connected: boolean;
  paused?: boolean;
  game_replay?: boolean;
  session: { game_phase: number; session_time: number; track_length: number } | null;
  standings: readonly { id?: number; driver: string; is_player: boolean; in_pits: boolean; in_garage?: boolean; lap_dist: number }[];
}

/** En dessous (m/s), une voiture ne s'entend pas « passer » : 90 km/h. */
const FAST_MS = 25;
/** Sans trame depuis ce délai, on ne sait plus rien de la piste. */
const MOOD_STALE_MS = 5000;

/** Suit la séance et la vitesse des autres voitures, déduite de leur avancée sur le tour. */
export class TrackMoodTracker {
  private at = -Infinity;
  private phase = -1;
  private et = NaN;
  private live = false;
  private dist = new Map<string, number>();
  private fast = 0;

  push(d: MoodFrame, nowMs: number): void {
    this.at = nowMs;
    const s = d.session;
    this.live = d.connected && !d.paused && !d.game_replay && !!s;
    if (!s) return;
    this.phase = s.game_phase;
    const dt = s.session_time - this.et;
    if (dt >= 0 && dt < 0.5) return; // assez d'écart pour une vitesse fiable
    const next = new Map<string, number>();
    let fast = 0;
    for (const c of d.standings) {
      if (c.is_player || c.in_pits || c.in_garage) continue;
      const key = c.id !== undefined ? String(c.id) : c.driver;
      next.set(key, c.lap_dist);
      const before = this.dist.get(key);
      if (before === undefined || !(dt > 0 && dt < 5)) continue;
      let gone = c.lap_dist - before;
      if (gone < 0 && s.track_length > 0) gone += s.track_length; // ligne franchie
      const v = gone / dt;
      if (v >= FAST_MS && v < 120) fast++;
    }
    this.et = s.session_time;
    this.dist = next;
    this.fast = fast;
  }

  mood(nowMs: number): TrackMood {
    if (!this.live || nowMs - this.at > MOOD_STALE_MS) return "quiet";
    if (this.phase === 6) return "neutral";
    // Phase 5 = piste au vert : avant, grille et tour de chauffe ; après, arrêt ou arrivée.
    if (this.phase !== 5 || this.fast === 0) return "quiet";
    return this.fast >= 6 ? "busy" : "few";
  }
}

/** Alimenté à chaque trame par l'ingénieur, lu à l'ouverture du micro (`radioFx.ts`). */
export const trackMood = new TrackMoodTracker();

/** Niveau du fond avant le filtre radio (réglage à 100 %). */
const BED_LEVEL = 0.09;
const PASS_LEVEL = 0.2;
const GUN_LEVEL = 0.12;

/** Plafond du volume de l'ambiance. */
export const MAX_AMBIENCE_VOLUME = 2;

/**
 * Cette annonce a-t-elle droit à l'ambiance ? Choix explicite d'abord (une réponse au
 * pilote est jouée en `critical` comme une alerte), sinon jamais sur l'urgent.
 */
export function ambienceFits(priority: string, wanted?: boolean): boolean {
  return wanted ?? (priority !== "critical" && priority !== "spotter");
}

function normalizePeak(a: Float32Array, target = 1): Float32Array {
  let p = 0;
  for (let i = 0; i < a.length; i++) p = Math.max(p, Math.abs(a[i]));
  if (p > 0) for (let i = 0; i < a.length; i++) a[i] = (a[i] / p) * target;
  return a;
}

/** Résonateur à deux pôles : bruit → bande étroite. */
function resonator(freq: number, bandwidth: number, sr: number): (x: number) => number {
  const r = Math.exp((-Math.PI * bandwidth) / sr);
  const a1 = 2 * r * Math.cos((2 * Math.PI * freq) / sr);
  const a2 = -r * r;
  const g = 1 - r;
  let y1 = 0;
  let y2 = 0;
  return (x) => {
    const y = g * x + a1 * y1 + a2 * y2;
    y2 = y1;
    y1 = y;
    return y;
  };
}

/** Bruit lissé autour de 0 (variation lente, `hz` changements par seconde). */
function drift(hz: number, sr: number, rnd: Rnd): () => number {
  const step = Math.max(1, Math.round(sr / hz));
  let from = rnd() * 2 - 1;
  let to = rnd() * 2 - 1;
  let i = 0;
  return () => {
    if (i >= step) {
      i = 0;
      from = to;
      to = rnd() * 2 - 1;
    }
    const k = i++ / step;
    return from + (to - from) * k * k * (3 - 2 * k);
  };
}

/**
 * Rumeur du stand, bouclable sans couture : souffle grave (vent, ventilation) et
 * quelques voix indistinctes (bruit dans des bandes de voyelles, au rythme des syllabes).
 */
export function renderBed(rnd: Rnd = Math.random, seconds = 8, sr = AMBIENCE_RATE): Float32Array {
  const n = Math.round(seconds * sr);
  const over = Math.round(0.5 * sr);
  const raw = new Float32Array(n + over);
  const swell = drift(0.6, sr, rnd);
  const talkers = [
    [520, 1450],
    [430, 1150],
    [610, 1750],
    [480, 1950],
  ].map(([f1, f2]) => ({
    a: resonator(f1, 110, sr),
    b: resonator(f2, 170, sr),
    syllable: drift(5 + rnd() * 2, sr, rnd),
    phrase: drift(0.7, sr, rnd),
  }));
  let low = 0;
  let mid = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = rnd() * 2 - 1;
    low += 0.06 * (w - low);
    mid += 0.35 * (w - mid);
    let s = (low * 1.6 + mid * 0.16) * (1 + 0.35 * swell());
    for (const v of talkers) {
      const env = Math.max(0, v.syllable()) * Math.max(0, v.phrase() + 0.3);
      const x = rnd() * 2 - 1;
      s += env * (v.a(x) * 1.6 + v.b(x) * 0.9);
    }
    raw[i] = s;
  }
  // Raccord : la fin se fond dans le prolongement du début.
  const out = raw.slice(0, n);
  for (let i = 0; i < over; i++) {
    const k = i / over;
    out[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k);
  }
  return normalizePeak(out);
}

export interface PassOptions {
  /** Régime (tr/min) devant les stands. */
  rpm: number;
  /**
   * Force de chaque explosion sur un cycle (deux tours de vilebrequin). Inégales = V8 à
   * vilebrequin en croix, qui gronde ; presque égales = moteur plus lisse.
   */
  cylinders: readonly number[];
  /** Décalage de chaque explosion, en part d'intervalle (échappement par rangée). */
  uneven: readonly number[];
  /** Résonances de l'échappement (Hz) : le timbre, graves d'abord. */
  exhaust: readonly [number, number, number];
  /** Souffle de turbo (0 = atmosphérique). */
  turbo: number;
  /** Vitesse (m/s) et distance au plus près (m). */
  speed: number;
  distance: number;
  /** Montée du régime (part par seconde) ; absente = régime tenu. */
  accel?: number;
  /** Passage du rapport supérieur (s depuis le début) ; absent = aucun. */
  shiftAt?: number;
}

/**
 * Le plateau d'endurance, au sens large : V8 atmosphérique à vilebrequin en croix, V8 et V6
 * biturbo des Hypercars, GT3 (6 000 à 7 000 tr/min et 210 à 250 km/h en ligne droite dans la
 * télémétrie de Cris). Pas de moteur aigu : le premier essai « faisait trop F1 ».
 */
export const PASSES: readonly PassOptions[] = [
  {
    rpm: 7400,
    cylinders: [1, 0.45, 0.8, 0.95, 0.4, 0.9, 0.5, 0.75],
    uneven: [0, 0.14, -0.1, 0.05, 0.16, -0.08, 0.1, -0.12],
    exhaust: [150, 340, 780],
    turbo: 0,
    speed: 66,
    distance: 30,
  },
  {
    rpm: 7000,
    cylinders: [1, 0.7, 0.9, 0.65, 0.95, 0.75, 0.85, 0.6],
    uneven: [0, 0.05, -0.04, 0.06, 0, -0.05, 0.04, -0.03],
    exhaust: [135, 290, 640],
    turbo: 0.5,
    speed: 68,
    distance: 34,
  },
  {
    rpm: 6900,
    cylinders: [1, 0.7, 0.92, 0.68, 0.96, 0.74],
    uneven: [0, 0.07, -0.05, 0.06, -0.03, 0.04],
    exhaust: [165, 350, 700],
    turbo: 0.6,
    speed: 68,
    distance: 32,
  },
  {
    rpm: 6300,
    cylinders: [1, 0.5, 0.85, 0.9, 0.45, 0.95, 0.55, 0.8],
    uneven: [0, 0.12, -0.08, 0.04, 0.12, -0.06, 0.08, -0.1],
    exhaust: [125, 270, 620],
    turbo: 0.2,
    speed: 61,
    distance: 28,
  },
];

/**
 * Une voiture tirée au hasard dans le plateau : régime, échappement, vitesse et distance
 * varient, et deux fois sur trois elle passe un rapport. Jamais deux fois la même.
 */
export function drawPass(rnd: Rnd = Math.random): PassOptions {
  const base = PASSES[Math.min(PASSES.length - 1, Math.floor(rnd() * PASSES.length))];
  const vary = (v: number, part: number) => v * (1 - part + 2 * part * rnd());
  return {
    ...base,
    rpm: vary(base.rpm, 0.09),
    cylinders: base.cylinders.map((v) => vary(v, 0.12)),
    exhaust: [vary(base.exhaust[0], 0.12), vary(base.exhaust[1], 0.12), vary(base.exhaust[2], 0.12)],
    speed: vary(base.speed, 0.15),
    distance: vary(base.distance, 0.3),
    accel: 0.02 + rnd() * 0.05,
    shiftAt: rnd() < 0.65 ? 0.9 + rnd() * 2.8 : undefined,
  };
}

/**
 * Passage d'une voiture : une impulsion par explosion, dans les résonances de
 * l'échappement, décalée par l'effet Doppler ; roulement, turbo, échos des murs du stand.
 */
export function renderPass(o: PassOptions, rnd: Rnd = Math.random, seconds = 5, sr = AMBIENCE_RATE): Float32Array {
  const n = Math.round(seconds * sr);
  const dry = new Float32Array(n);
  const c = 343;
  const closest = seconds * 0.45;
  const wobble = drift(7, sr, rnd);
  // Quatrième résonance, plus haute : l'éclat du moteur (timbre calé sur les passages du jeu).
  const pipes = [...o.exhaust, o.exhaust[2] * 1.9].map((f, i) => ({
    r: resonator(f, 90 + f * 0.45, sr),
    g: [0.6, 0.65, 2.2, 3.4][i],
  }));
  const count = o.cylinders.length;
  const kicks = new Float32Array(n + 2);
  // Instants d'explosion : fraction de cycle, posés entre deux échantillons.
  let cycle = 0;
  let k = 0;
  const dueOf = (j: number) => (j + o.uneven[j % count]) / count;
  let due = dueOf(0);
  let pressure = 0;
  let body = 0;
  let rest = 0;
  let far = 0;
  let far2 = 0;
  let slow = 0;
  let hiss = 0;
  for (let i = 0; i < n; i++) {
    const x = o.speed * (i / sr - closest);
    const d = Math.hypot(x, o.distance);
    const radial = (o.speed * x) / d; // > 0 : s'éloigne
    const t = i / sr;
    const shifted = o.shiftAt !== undefined && t >= o.shiftAt;
    // Rapport supérieur : le régime tombe d'un cinquième, gaz coupés un bref instant.
    const rev = (1 + (o.accel ?? 0) * (t - closest)) * (shifted ? 0.8 : 1);
    const cut = shifted && t < (o.shiftAt ?? 0) + 0.06 ? 0.15 : 1;
    const step = ((o.rpm / 120) * rev * (c / (c + radial)) * (1 + 0.006 * wobble())) / sr;
    while (cycle + step >= due) {
      const frac = Math.max(0, (due - cycle) / step);
      // Aucune explosion n'est identique à la précédente : c'est le grain du moteur.
      const force = o.cylinders[k % count] * (0.82 + 0.36 * rnd()) * cut;
      kicks[i] += force * (1 - frac);
      kicks[i + 1] += force * frac;
      due = dueOf(++k);
    }
    cycle += step;
    const near = o.distance / d;
    const w = rnd() * 2 - 1;
    // Bouffée d'échappement : montée brève, chute d'environ 1 ms, un peu de souffle dedans.
    pressure += kicks[i] - pressure * 0.045;
    body += 0.3 * (pressure * (1 + 0.12 * w) - body);
    // Pression moyenne retirée : sinon elle sature l'étage suivant et noie le moteur.
    rest += 0.008 * (body - rest);
    const puff = body - rest;
    let s = puff * 0.1;
    for (const p of pipes) s += p.r(puff) * p.g;
    s = Math.tanh(s);
    hiss += 0.3 * (w - hiss);
    slow += 0.04 * (hiss - slow);
    const noise = (hiss - slow) * near * (0.2 + 0.12 * o.turbo);
    // L'air mange les aigus au loin : le moteur ne s'ouvre que tout près.
    const open = 0.3 + 0.4 * near * near;
    far += open * (s + noise - far);
    far2 += open * (far - far2);
    dry[i] = far2 * near;
  }
  const out = new Float32Array(n);
  const e1 = Math.round(0.043 * sr);
  const e2 = Math.round(0.091 * sr);
  let mean = 0;
  for (let i = 0; i < n; i++) {
    const v = dry[i] + (i >= e1 ? 0.3 * dry[i - e1] : 0) + (i >= e2 ? 0.18 * dry[i - e2] : 0);
    mean += 0.01 * (v - mean); // composante continue retirée
    out[i] = v - mean;
  }
  const fade = Math.round(0.7 * sr);
  for (let i = 0; i < fade; i++) {
    out[i] *= i / fade;
    out[n - 1 - i] *= i / fade;
  }
  return normalizePeak(out);
}

/** Pistolet à roues : mise en rotation, martèlement métallique, arrêt. */
export function renderWheelGun(rnd: Rnd = Math.random, sr = AMBIENCE_RATE): Float32Array {
  const spin = 0.18;
  const hammer = 0.55 + rnd() * 0.3;
  const n = Math.round((spin + hammer + 0.35) * sr);
  const out = new Float32Array(n);
  const rings = [1650, 2450, 3300].map((f) => resonator(f * (0.95 + rnd() * 0.1), 140, sr));
  const air = resonator(2100, 1800, sr);
  let whirr = 0;
  let next = spin;
  let hit = -1;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const on = t < spin + hammer;
    const speed = on ? Math.min(1, t / spin) : Math.exp(-(t - spin - hammer) / 0.08);
    whirr += (2 * Math.PI * (180 + 420 * speed)) / sr;
    if (on && t >= next) {
      hit = t;
      next += (1 / 27) * (0.92 + rnd() * 0.16);
    }
    const x = rnd() * 2 - 1;
    const strike = hit >= 0 ? Math.exp(-(t - hit) / 0.004) : 0;
    let s = 0.05 * speed * Math.sin(whirr) + air(x) * 0.25 * speed;
    for (const r of rings) s += r(x * strike) * 2.2;
    out[i] = s;
  }
  return normalizePeak(out);
}

// ── Lecture ──────────────────────────────────────────────────────────────────

export interface AmbienceBank {
  bed: AudioBuffer;
  passes: AudioBuffer[];
  guns: AudioBuffer[];
}

function toBuffer(c: BaseAudioContext, a: Float32Array): AudioBuffer {
  const b = c.createBuffer(1, a.length, AMBIENCE_RATE);
  b.getChannelData(0).set(a);
  return b;
}

/**
 * Calcule la banque de sons, un morceau à la fois en rendant la main entre deux :
 * l'ensemble prend quelques dixièmes de seconde, à ne pas prendre d'un bloc en piste.
 */
export async function buildAmbienceBank(c: BaseAudioContext): Promise<AmbienceBank> {
  const pause = () => new Promise<void>((r) => setTimeout(r, 0));
  const bed = toBuffer(c, renderBed());
  const passes: AudioBuffer[] = [];
  for (let i = 0; i < 6; i++) {
    await pause();
    passes.push(toBuffer(c, renderPass(drawPass())));
  }
  await pause();
  const guns = [toBuffer(c, renderWheelGun()), toBuffer(c, renderWheelGun())];
  return { bed, passes, guns };
}

/** Remplace la plus ancienne voiture par une nouvelle (~20 ms, à faire entre deux messages). */
export function refreshAmbienceBank(c: BaseAudioContext, bank: AmbienceBank, rnd: Rnd = Math.random) {
  bank.passes.shift();
  bank.passes.push(toBuffer(c, renderPass(drawPass(rnd), rnd)));
}

/** Ce qui se passe au stand pendant un message. */
export type AmbienceScene = "far" | "single" | "pack" | "garage" | "box" | "calm";

/** Scènes possibles selon ce qui roule ; `box` = pistolet sans voiture, `calm` = rumeur seule. */
export const SCENES: Record<TrackMood, readonly AmbienceScene[]> = {
  busy: ["far", "single", "pack", "garage"],
  few: ["far", "single", "garage"],
  neutral: ["box", "calm"],
  quiet: ["calm"],
};

/** Scène suivante : jamais deux fois la même de suite quand il y a le choix. */
export function nextScene(last: AmbienceScene | null, mood: TrackMood, rnd: Rnd = Math.random): AmbienceScene {
  const all = SCENES[mood];
  const left = all.length > 1 ? all.filter((x) => x !== last) : all;
  return left[Math.min(left.length - 1, Math.floor(rnd() * left.length))];
}

export interface AmbienceEvent {
  kind: "pass" | "gun";
  /** Début (s) depuis l'ouverture du micro ; négatif = déjà en cours. */
  at: number;
  /** Tirage 0–1 : quel son de la famille. */
  pick: number;
  rate: number;
  level: number;
}

/**
 * Ce qu'on entendra pendant `seconds`, en commençant par `scene` : une voiture au loin, une
 * seule, un paquet (les voitures se suivent, comme dans le jeu) ou un arrêt au stand.
 */
export function planAmbience(
  seconds: number,
  scene: AmbienceScene,
  mood: TrackMood,
  rnd: Rnd = Math.random,
): AmbienceEvent[] {
  const events: AmbienceEvent[] = [];
  let car = rnd();
  const pass = (at: number, level: number) => {
    // Voiture suivante de la banque, pas la même deux fois de suite.
    car = (car + 0.17 + rnd() * 0.5) % 1;
    events.push({ kind: "pass", at, pick: car, rate: 0.95 + rnd() * 0.1, level });
  };
  let t = -1 + rnd() * 1.2;
  let now: AmbienceScene = scene;
  while (t < seconds) {
    if (now === "far") pass(t + rnd(), 0.25 + rnd() * 0.15);
    else if (now === "single") pass(t, 0.7 + rnd() * 0.3);
    else if (now === "pack") {
      const cars = 2 + Math.floor(rnd() * 3);
      let at = t;
      for (let i = 0; i < cars; i++) {
        pass(at, (0.5 + rnd() * 0.3) * (i ? 0.85 : 1));
        at += 0.5 + rnd() * 1.4;
      }
    } else if (now !== "calm") {
      // Arrêt au stand : deux à quatre roues à la suite, et une voiture au loin si ça roule.
      const wheels = 2 + Math.floor(rnd() * 3);
      let at = Math.max(0, t) + 0.3 + rnd() * 1.2;
      for (let i = 0; i < wheels; i++) {
        events.push({ kind: "gun", at, pick: rnd(), rate: 0.94 + rnd() * 0.12, level: 0.5 + rnd() * 0.5 });
        at += 1.5 + rnd();
      }
      if (now === "garage") pass(t + 1 + rnd() * 2, 0.25 + rnd() * 0.2);
    }
    now = nextScene(now, mood, rnd);
    t += 7 + rnd() * 5;
  }
  return events.filter((e) => e.at < seconds);
}

export interface AmbiencePlayback {
  /** Coupe en fondu à partir de `when` (temps du contexte). */
  fade: (when: number) => void;
  /** Coupe tout de suite. */
  stop: () => void;
}

/** Lance l'ambiance vers `out`, dans la bande passante de la radio choisie. */
export function playAmbience(
  c: BaseAudioContext,
  bank: AmbienceBank,
  out: AudioNode,
  at: number,
  seconds: number,
  band: { low: number; high: number },
  scene: AmbienceScene,
  mood: TrackMood,
  rnd: Rnd = Math.random,
): AmbiencePlayback {
  const hp = c.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = band.low;
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = band.high;
  const gate = c.createGain();
  gate.gain.setValueAtTime(0.0001, at);
  gate.gain.linearRampToValueAtTime(1, at + 0.2);
  hp.connect(lp);
  lp.connect(gate);
  gate.connect(out);

  const sources: AudioBufferSourceNode[] = [];
  const add = (buffer: AudioBuffer, level: number, rate: number) => {
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = level;
    src.connect(g);
    g.connect(hp);
    sources.push(src);
    return src;
  };
  const bed = add(bank.bed, BED_LEVEL * (0.6 + rnd() * 0.6), 0.92 + rnd() * 0.16);
  bed.loop = true;
  bed.start(at, rnd() * bank.bed.duration);
  for (const e of planAmbience(seconds, scene, mood, rnd)) {
    const family = e.kind === "pass" ? bank.passes : bank.guns;
    const buffer = family[Math.min(family.length - 1, Math.floor(e.pick * family.length))];
    const src = add(buffer, e.level * (e.kind === "pass" ? PASS_LEVEL : GUN_LEVEL), e.rate);
    src.start(at + Math.max(0, e.at), Math.max(0, -e.at) * e.rate);
  }

  const stopAll = (when?: number) => {
    for (const s of sources) {
      try {
        s.stop(when);
      } catch {
        /* déjà arrêté */
      }
    }
  };
  return {
    fade: (when) => {
      gate.gain.cancelScheduledValues(when);
      gate.gain.setValueAtTime(Math.max(gate.gain.value, 0.0001), when);
      gate.gain.linearRampToValueAtTime(0.0001, when + 0.25);
      stopAll(when + 0.3);
    },
    stop: () => {
      stopAll();
      gate.disconnect();
    },
  };
}

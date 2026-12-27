/**
 * Effet « radio d'équipe / talkie » autour des annonces vocales.
 *
 * La Web Speech API ne passe pas par le graphe Web Audio : on ne peut donc pas
 * filtrer la voix synthétisée elle-même. On reproduit l'impression « stand /
 * casque » par une **ambiance** générée en Web Audio autour de
 * la voix TTS (qui, elle, reste normale) :
 *   - un **bip d'ouverture** (squelch) + clic juste avant la parole ;
 *   - un lit de **souffle/static** passe-bande, en fondu sous la voix ;
 *   - un **« roger beep »** double à la fin de la transmission.
 *
 * Tout est synthétisé à la volée (oscillateurs + bruit blanc filtré) : aucun
 * fichier audio, hors-ligne. L'ambiance du stand (option, D-113) vient de `pitAmbience.ts`.
 */

import {
  MAX_AMBIENCE_VOLUME,
  buildAmbienceBank,
  nextScene,
  playAmbience,
  refreshAmbienceBank,
  trackMood,
  type AmbienceBank,
  type AmbiencePlayback,
  type AmbienceScene,
} from "@/lib/pitAmbience";

let ctx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let staticSource: AudioBufferSourceNode | null = null;
let staticGain: GainNode | null = null;
let enabled = true;
/** Gain maître : volume des annonces (voix Piper + bips) pour équilibrer avec le jeu. */
let masterGain: GainNode | null = null;
let masterVolume = 1;

/**
 * Volume maximal réglable : **200 %**. Le jeu tourne souvent bien plus fort que
 * les annonces (retour utilisateur 1.0.1) et la chaîne radio, passe-bande par
 * nature, retire déjà de l'énergie : un plafond à 100 % ne permettait pas de
 * remonter la voix au niveau du jeu. Le limiteur de sortie rend le gain > 1 sûr.
 */
export const MAX_VOICE_VOLUME = 2;

export function setRadioEnabled(v: boolean) {
  enabled = v;
  if (!v) cancelRadio();
  else if (ambienceOn) void prepareAmbience();
}

export function radioOn(): boolean {
  return enabled;
}

/** Expose l'AudioContext partagé (pour décoder/jouer la voix Piper). */
export function audioContext(): AudioContext | null {
  return ac();
}

/** Gain maître (créé à la volée), point de sortie commun → destination. */
function master(c: AudioContext): GainNode {
  if (!masterGain) {
    masterGain = c.createGain();
    masterGain.gain.value = masterVolume;
    // Limiteur de sortie : au-delà de 100 %, il rattrape proprement les crêtes
    // (attaque rapide, ratio élevé) au lieu de laisser la carte son écrêter.
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    masterGain.connect(limiter);
    limiter.connect(c.destination);
  }
  return masterGain;
}

/**
 * Gain des **bips et du souffle** (radio, freinage, rapports, angle mort, record,
 * push-to-talk), appliqué avant le gain maître. 1 = niveau d'origine. Il permet de
 * baisser la voix sans perdre les bips (retour joueur, déc. 2026).
 */
let fxGain: GainNode | null = null;
let fxVolume = 1;

/** Plafond du volume des bips : 300 % de leur niveau d'origine. */
export const MAX_BEEP_VOLUME = 3;

/** Nœud des bips et du souffle (créé à la volée) → gain maître. */
function fx(c: AudioContext): GainNode {
  if (!fxGain) {
    fxGain = c.createGain();
    fxGain.gain.value = fxVolume;
    fxGain.connect(master(c));
  }
  return fxGain;
}

/** Règle le volume des bips par rapport à la voix (0 – `MAX_BEEP_VOLUME`). */
export function setBeepVolume(v: number) {
  fxVolume = Math.max(0, Math.min(MAX_BEEP_VOLUME, v));
  if (fxGain) fxGain.gain.value = fxVolume;
}

/** Règle le volume des annonces (0 – `MAX_VOICE_VOLUME`). */
export function setMasterVolume(v: number) {
  masterVolume = Math.max(0, Math.min(MAX_VOICE_VOLUME, v));
  if (masterGain) masterGain.gain.value = masterVolume;
}

/**
 * Envoie la radio (voix Piper / voix en ligne, bips, souffle) vers un autre
 * périphérique que celui de Windows — casque pour la radio, enceintes pour le
 * jeu, ou sortie dédiée au streaming. `""` = périphérique par défaut. La voix
 * « système » (Web Speech) ne passe pas par Web Audio : elle reste sur la sortie
 * par défaut. Renvoie `false` si le moteur ne sait pas changer de sortie.
 */
export async function setOutputDevice(id: string): Promise<boolean> {
  const c = ac() as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
  if (!c || typeof c.setSinkId !== "function") return false;
  try {
    await c.setSinkId(id);
    return true;
  } catch {
    // Périphérique débranché ou renommé : repli sur la sortie par défaut.
    try {
      await c.setSinkId("");
    } catch {
      /* sortie par défaut déjà active */
    }
    return false;
  }
}

/** Nœud de sortie commun (à connecter en bout de chaîne voix). */
export function audioOutput(): AudioNode | null {
  const c = ac();
  return c ? master(c) : null;
}

/**
 * Chaîne de filtre « radio » pour la **voix** (possible uniquement quand l'audio
 * passe par Web Audio, c.-à-d. avec le moteur Piper) : passe-bande ~300–3000 Hz
 * façon talkie + accent médium + légère saturation. Renvoie le nœud d'entrée (à
 * connecter à la source) et de sortie (à connecter à la destination).
 */
export function radioVoiceChain(c: AudioContext): {
  input: AudioNode;
  output: AudioNode;
} {
  const hp = c.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 380; // coupe plus de graves → timbre « comms » plus marqué
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2700; // bande passante resserrée façon talkie
  const peak = c.createBiquadFilter();
  peak.type = "peaking";
  peak.frequency.value = 1700;
  peak.Q.value = 1.3;
  peak.gain.value = 4; // présence médium (sans revenir au +6 dB criard)
  const shaper = c.createWaveShaper();
  shaper.curve = saturationCurve(1.2); // saturation tanh douce, sans boost de niveau
  shaper.oversample = "2x";
  const out = c.createGain();
  out.gain.value = 0.85; // léger retrait pour compenser la coloration
  hp.connect(lp);
  lp.connect(peak);
  peak.connect(shaper);
  shaper.connect(out);
  return { input: hp, output: out };
}

/**
 * Courbe de saturation douce (tanh). `drive` ≈ 1 → effet subtil : quasi
 * transparent à bas niveau (pas d'amplification parasite), légère compression des
 * crêtes. Contrairement à l'ancienne courbe, elle n'augmente pas le volume perçu.
 */
function saturationCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(new ArrayBuffer(n * Float32Array.BYTES_PER_ELEMENT));
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(drive * x);
  }
  return curve;
}

/** AudioContext paresseux (repris si suspendu par la politique d'autoplay). */
function ac(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Tampon de bruit blanc (1 s, réutilisé en boucle pour le souffle). */
function noise(c: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer;
  const len = Math.floor(c.sampleRate);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buf;
  return buf;
}

/** Bip court à travers un passe-bande (timbre « radio »). */
function beep(c: AudioContext, freq: number, at: number, dur: number, vol = 0.12) {
  const osc = c.createOscillator();
  const g = c.createGain();
  const bp = c.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1800;
  bp.Q.value = 0.8;
  osc.type = "square";
  osc.frequency.value = freq;
  osc.connect(g);
  g.connect(bp);
  bp.connect(fx(c));
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.006);
  g.gain.setValueAtTime(vol, at + dur - 0.015);
  g.gain.linearRampToValueAtTime(0, at + dur);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

/** Brève bouffée de bruit (clic de squelch). */
function noiseBurst(c: AudioContext, at: number, dur: number, vol: number) {
  const src = c.createBufferSource();
  src.buffer = noise(c);
  const g = c.createGain();
  const bp = c.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1700;
  bp.Q.value = 0.6;
  src.connect(bp);
  bp.connect(g);
  g.connect(fx(c));
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
  src.start(at);
  src.stop(at + dur + 0.02);
}

/**
 * Démarre un lit de **souffle/static** continu sous la voix (timbre « casque /
 * transmission »). Volontairement discret (`level` bas) : c'est l'indice radio
 * principal, mais il ne doit pas couvrir la voix. Bouclé, coupé par `fadeStatic`.
 */
function startStatic(c: AudioContext, at: number, level: number) {
  stopStaticNow();
  const src = c.createBufferSource();
  src.buffer = noise(c);
  src.loop = true;
  // Filtrage : passe-bande médium-aigu → « pschhh » de radio, pas du bruit large.
  const bp = c.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1900;
  bp.Q.value = 0.5;
  const hp = c.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 700;
  const g = c.createGain();
  src.connect(bp);
  bp.connect(hp);
  hp.connect(g);
  g.connect(fx(c));
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(level, at + 0.06);
  src.start(at);
  staticSource = src;
  staticGain = g;
}

function stopStaticNow() {
  if (staticSource) {
    try {
      staticSource.stop();
    } catch {
      /* déjà arrêté */
    }
  }
  staticSource = null;
  staticGain = null;
}

/** Coupe le souffle en fondu (fin de transmission propre). */
function fadeStatic(c: AudioContext, when: number) {
  if (!staticSource || !staticGain) return;
  const g = staticGain;
  const src = staticSource;
  g.gain.cancelScheduledValues(when);
  g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), when);
  g.gain.linearRampToValueAtTime(0.0001, when + 0.18);
  try {
    src.stop(when + 0.24);
  } catch {
    /* déjà arrêté */
  }
  staticSource = null;
  staticGain = null;
}

// ── Ambiance du stand (option, active par défaut) ────────────────────────────

let ambienceOn = false;
let ambienceVolume = 1;
let ambienceGain: GainNode | null = null;
let ambienceBank: AmbienceBank | null = null;
let ambienceBuild: Promise<void> | null = null;
let ambience: AmbiencePlayback | null = null;
let ambienceScene: AmbienceScene | null = null;

/** Prépare les sons dès l'activation : le premier message les trouve prêts. */
function prepareAmbience(): Promise<void> {
  if (ambienceBank) return Promise.resolve();
  const c = ac();
  if (!c) return Promise.resolve();
  ambienceBuild ??= buildAmbienceBank(c)
    .then((b) => {
      ambienceBank = b;
    })
    .catch(() => {
      /* sans ambiance : la voix passe quand même */
    })
    .finally(() => {
      ambienceBuild = null;
    });
  return ambienceBuild;
}

export function setPitAmbience(on: boolean): Promise<void> {
  ambienceOn = on;
  // Effet radio coupé : jamais d'ambiance, rien à préparer.
  if (on) return enabled ? prepareAmbience() : Promise.resolve();
  ambience?.stop();
  ambience = null;
  return Promise.resolve();
}

/** Volume de l'ambiance par rapport à la voix (0 – `MAX_AMBIENCE_VOLUME`). */
export function setPitAmbienceVolume(v: number) {
  ambienceVolume = Math.max(0, Math.min(MAX_AMBIENCE_VOLUME, v));
  if (ambienceGain) ambienceGain.gain.value = ambienceVolume;
}

/**
 * Bande passante de l'ambiance : plus de grave que la voix, sinon un moteur d'endurance perd
 * son grondement et ne garde que le sifflement (« trop F1 ») ; aigus adoucis, c'est loin.
 */
function radioBand(): { low: number; high: number } {
  return { low: 90, high: Math.min(2600, style === "classic" ? 2700 : PROFILES[style].high) };
}

function startAmbience(c: AudioContext, seconds: number, demo: boolean) {
  ambience?.stop();
  ambience = null;
  if (!ambienceOn || ambienceVolume <= 0) return;
  if (!ambienceBank) {
    void prepareAmbience(); // pas prête : ce message part sans
    return;
  }
  if (!ambienceGain) {
    ambienceGain = c.createGain();
    ambienceGain.gain.value = ambienceVolume;
    ambienceGain.connect(master(c));
  }
  // Pas de voiture lancée derrière un message d'avant-course : on suit ce qui roule vraiment.
  const mood = demo ? "busy" : trackMood.mood(Date.now());
  ambienceScene = nextScene(ambienceScene, mood);
  ambience = playAmbience(c, ambienceBank, ambienceGain, c.currentTime, seconds, radioBand(), ambienceScene, mood);
}

function fadeAmbience(when: number) {
  if (!ambience) return;
  ambience.fade(when);
  ambience = null;
  // Une voiture neuve pour la suite : la banque ne tourne jamais en rond.
  setTimeout(() => {
    if (ambienceOn && ambienceBank && ctx) refreshAmbienceBank(ctx, ambienceBank);
  }, 400);
}

/**
 * Début de transmission : clic + bip d'ouverture + souffle entrant. `withStatic`
 * à false (profil « Radio stand », souffle déjà dans le tampon de voix) : bips
 * seuls, sans lit de souffle. `ambienceSeconds` : durée prévue du message, avec
 * l'ambiance du stand dessous si elle est activée (0 = jamais, message urgent) ;
 * `demo` : essai des réglages, avec des voitures même hors séance.
 */
export function radioStart(withStatic = true, ambienceSeconds = 0, demo = false) {
  if (!enabled) return;
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime;
  noiseBurst(c, t0, 0.05, 0.14);
  beep(c, 1500, t0 + 0.02, 0.07, 0.1);
  // Lit de souffle discret sous la voix (le « côté casque ») — niveau bas pour ne
  // pas couvrir la parole ; démarre avec la voix (~130 ms après le bip).
  if (withStatic) startStatic(c, t0 + 0.13, 0.02);
  if (ambienceSeconds > 0) startAmbience(c, ambienceSeconds, demo);
}

/** Fin de transmission : « roger beep » double + fondu du souffle. */
export function radioEnd() {
  if (!enabled) {
    cancelRadio();
    return;
  }
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime;
  beep(c, 1700, t0, 0.05, 0.1);
  beep(c, 1250, t0 + 0.08, 0.08, 0.1);
  fadeStatic(c, t0);
  fadeAmbience(t0);
}

/** Coupe le souffle sans « roger beep » (cas d'une annonce interrompue). */
export function radioInterrupt() {
  const c = ac();
  if (c) {
    fadeStatic(c, c.currentTime);
    fadeAmbience(c.currentTime);
  } else cancelRadio();
}

/** Coupe immédiatement toute l'ambiance (désactivation / changement de session). */
export function cancelRadio() {
  stopStaticNow();
  ambience?.stop();
  ambience = null;
}

// ── Profil « Radio stand » (défaut) ──────────────────────────────────────────
// Habillage appliqué d'un bloc au tampon de voix Piper avant lecture (le cache
// garde la voix nue) :
//   1. passe-bande 250–4800 Hz (bords raides : 2 biquads par côté) ;
//   2. crête normalisée → saturation tanh (drive 2,6) → rattrapage à 0,9 de crête ;
//   3. souffle : bruit gaussien passé dans le même passe-bande, niveau 0,02 ;
//   4. squelch : clic de 30 ms (bruit filtré, amplitude 0,06, rampe) + 30 ms de
//      silence avant la voix, et l'inverse après.
// Les bips radio (ouverture + « roger beep ») sont conservés ; seul le lit de
// souffle continu du profil classique est retiré (le souffle est dans le tampon).
// La voix système (Web Speech) ne passe pas par Web Audio → elle garde le profil
// classique.

export type RadioStyle = "classic" | "pitwall" | "walkie" | "dirty" | "broken";
/** Ordre d'affichage dans la liste (défaut en tête, historique à la fin). */
export const RADIO_STYLES: readonly RadioStyle[] = ["pitwall", "walkie", "dirty", "broken", "classic"];
let style: RadioStyle = "pitwall";

/** Profil reconnu, sinon le défaut « Radio stand ». */
export function toRadioStyle(v: string | null | undefined): RadioStyle {
  return (RADIO_STYLES as readonly string[]).includes(v ?? "") ? (v as RadioStyle) : "pitwall";
}

/**
 * Habillage appliqué au tampon de la voix Piper, par profil (« classic » n'habille
 * pas la voix : il garde le lit de souffle continu historique).
 * - `crushStep` / `bits` : échantillonnage dégradé (tenue d'échantillon) et quantification ;
 * - `dropout` : probabilité qu'un bloc de 40 ms s'effondre (signal qui décroche) ;
 * - `crackle` : craquements par seconde (impulsions brèves).
 */
interface RadioProfile {
  low: number;
  high: number;
  drive: number;
  hiss: number;
  crushStep?: number;
  bits?: number;
  dropout?: number;
  crackle?: number;
}
const PROFILES: Record<Exclude<RadioStyle, "classic">, RadioProfile> = {
  // Radio stand (défaut, inchangé).
  pitwall: { low: 250, high: 4800, drive: 2.6, hiss: 0.02 },
  // Talkie de piste : bande plus étroite, plus de saturation et de souffle.
  walkie: { low: 400, high: 3000, drive: 4.5, hiss: 0.045 },
  // Radio saturée : poussée à fond, numérique dégradé.
  dirty: { low: 500, high: 2600, drive: 9, hiss: 0.07, crushStep: 3, bits: 6 },
  // Signal faible : crachotements, décrochages, craquements.
  broken: { low: 650, high: 2300, drive: 6, hiss: 0.1, crushStep: 2, bits: 7, dropout: 0.06, crackle: 6 },
};

export function setRadioStyle(s: RadioStyle) {
  style = s;
}

/** Vrai si l'habillage « Radio stand » s'applique à la voix Piper. */
export function pitwallActive(): boolean {
  return enabled && style !== "classic";
}

const TM_PEAK = 0.9;
const TM_CLICK_S = 0.03;
const TM_CLICK_AMP = 0.06;
const TM_GAP_S = 0.03;

function gaussian(): number {
  // Box-Muller
  const u = 1 - Math.random();
  const v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function peakOf(a: Float32Array): number {
  let p = 0;
  for (let i = 0; i < a.length; i++) {
    const v = Math.abs(a[i]);
    if (v > p) p = v;
  }
  return p;
}

const styledCache = new WeakMap<AudioBuffer, Map<string, AudioBuffer>>();

/**
 * Habille un tampon de voix au profil « Radio stand » (voir en-tête). Renvoie le
 * tampon d'origine si le profil n'est pas actif ou si le rendu échoue.
 */
export async function styleVoiceBuffer(c: AudioContext, buf: AudioBuffer): Promise<AudioBuffer> {
  if (!pitwallActive() || typeof OfflineAudioContext === "undefined") return buf;
  // Rendu mémorisé par (tampon d'origine, profil) : le re-rendre à chaque lecture
  // (OfflineAudioContext complet + saturation + craquements) coûtait plusieurs
  // millisecondes par annonce, pour un résultat identique.
  const styleKey = String(style);
  let perBuffer = styledCache.get(buf);
  if (!perBuffer) {
    perBuffer = new Map();
    styledCache.set(buf, perBuffer);
  }
  const cached = perBuffer.get(styleKey);
  if (cached) return cached;
  const pr = PROFILES[style as Exclude<RadioStyle, "classic">] ?? PROFILES.pitwall;
  try {
    const sr = buf.sampleRate;
    const n = buf.length;
    // Canal 0 = voix (mono), canal 1 = bruit gaussien : même chaîne de filtres.
    const offline = new OfflineAudioContext(2, n, sr);
    const srcBuf = offline.createBuffer(2, n, sr);
    const voice = srcBuf.getChannelData(0);
    const ch0 = buf.getChannelData(0);
    if (buf.numberOfChannels > 1) {
      const ch1 = buf.getChannelData(1);
      for (let i = 0; i < n; i++) voice[i] = (ch0[i] + ch1[i]) / 2;
    } else voice.set(ch0);
    const noiseCh = srcBuf.getChannelData(1);
    for (let i = 0; i < n; i++) noiseCh[i] = gaussian();
    const src = offline.createBufferSource();
    src.buffer = srcBuf;
    let node: AudioNode = src;
    for (const [type, f] of [
      ["highpass", pr.low],
      ["highpass", pr.low],
      ["lowpass", pr.high],
      ["lowpass", pr.high],
    ] as const) {
      const bq = offline.createBiquadFilter();
      bq.type = type;
      bq.frequency.value = f;
      bq.Q.value = Math.SQRT1_2;
      node.connect(bq);
      node = bq;
    }
    node.connect(offline.destination);
    src.start();
    const rendered = await offline.startRendering();
    const v = rendered.getChannelData(0);
    const hiss = rendered.getChannelData(1);

    // Saturation douce : crête normalisée → tanh(drive) → rattrapage.
    const p = peakOf(v) || 1;
    for (let i = 0; i < n; i++) v[i] = Math.tanh((v[i] / p) * pr.drive);
    const p2 = peakOf(v) || 1;
    const hp = peakOf(hiss) || 1;
    for (let i = 0; i < n; i++) v[i] = (v[i] / p2) * TM_PEAK + (hiss[i] / hp) * pr.hiss;

    // Numérique dégradé : tenue d'échantillon puis quantification.
    if (pr.crushStep && pr.crushStep > 1) {
      for (let i = 0; i < n; i++) if (i % pr.crushStep) v[i] = v[i - (i % pr.crushStep)];
    }
    if (pr.bits) {
      const q = 2 ** (pr.bits - 1);
      for (let i = 0; i < n; i++) v[i] = Math.round(v[i] * q) / q;
    }
    // Décrochages : blocs de 40 ms effondrés (rampes de 5 ms), seul le souffle reste.
    if (pr.dropout) {
      const blk = Math.round(0.04 * sr);
      const ramp = Math.max(1, Math.round(0.005 * sr));
      for (let b = blk; b + blk < n; b += blk) {
        if (Math.random() >= pr.dropout) continue;
        for (let i = 0; i < blk; i++) {
          const edge = Math.min(i, blk - 1 - i);
          const g = edge < ramp ? 1 - (edge / ramp) * 0.88 : 0.12;
          v[b + i] = v[b + i] * g + (hiss[b + i] / hp) * pr.hiss * (1 - g);
        }
      }
    }
    // Craquements : impulsions brèves à décroissance rapide.
    if (pr.crackle) {
      const count = Math.round((n / sr) * pr.crackle);
      const len = Math.round(0.004 * sr);
      for (let c2 = 0; c2 < count; c2++) {
        const at = Math.floor(Math.random() * Math.max(1, n - len));
        const amp = 0.18 + Math.random() * 0.25;
        for (let i = 0; i < len; i++) v[at + i] += gaussian() * amp * Math.exp(-i / (len / 4));
      }
    }

    // Squelch : clic + silence avant, silence + clic après.
    const click = Math.round(TM_CLICK_S * sr);
    const gap = Math.round(TM_GAP_S * sr);
    const out = c.createBuffer(1, click + gap + n + gap + click, sr);
    const o = out.getChannelData(0);
    for (let i = 0; i < click; i++) {
      const k = i / click;
      o[i] = (hiss[i % n] / hp) * TM_CLICK_AMP * k;
      o[click + gap + n + gap + i] = (hiss[(n - 1 - i + n) % n] / hp) * TM_CLICK_AMP * (1 - k);
    }
    o.set(v, click + gap);
    for (let i = 0; i < o.length; i++) o[i] = Math.max(-1, Math.min(1, o[i]));
    perBuffer.set(styleKey, out);
    return out;
  } catch {
    return buf;
  }
}

/**
 * Bips du push-to-talk : sinus de 70 ms, fondus de 6 ms —
 * 1000 Hz à l'ouverture du micro, 700 Hz à l'envoi.
 */
export function recordBeeps(count: 1 | 2 | 3) {
  // Bips de record (1 = record perso, 2 = meilleur tour de la séance dans la classe,
  // 3 = record communautaire) : sinus 1 320 Hz de 90 ms, espacés de 160 ms.
  const c = ac();
  if (!c) return;
  for (let i = 0; i < count; i++) {
    const t0 = c.currentTime + i * 0.16;
    const dur = 0.09;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "sine";
    osc.frequency.value = 1320;
    osc.connect(g);
    g.connect(fx(c));
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.28, t0 + 0.006);
    g.gain.setValueAtTime(0.28, t0 + dur - 0.008);
    g.gain.linearRampToValueAtTime(0, t0 + dur);
    osc.start(t0);
    osc.stop(t0 + dur + 0.01);
  }
}

/** Une note brève (fondus courts) sur la sortie de la radio. */
function cueNote(c: AudioContext, t0: number, freq: number, dur: number, type: OscillatorType, gain: number) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  osc.connect(g);
  g.connect(fx(c));
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.005);
  g.gain.setValueAtTime(gain, t0 + dur - 0.008);
  g.gain.linearRampToValueAtTime(0, t0 + dur);
  osc.start(t0);
  osc.stop(t0 + dur + 0.01);
}

/** Bips de freinage : `tick` = compte à rebours (court, grave), `brake` = freine (long, aigu). */
export function brakeCue(kind: "tick" | "brake") {
  const c = ac();
  if (!c) return;
  if (kind === "tick") cueNote(c, c.currentTime, 880, 0.06, "square", 0.12);
  else cueNote(c, c.currentTime, 1320, 0.18, "square", 0.16);
}

/** Passage de rapport : bip court et aigu (sinus), distinct des bips de freinage. */
export function shiftCue() {
  const c = ac();
  if (!c) return;
  cueNote(c, c.currentTime, 1760, 0.05, "sine", 0.2);
}

/** Angle mort : double bip bref (triangle) quand une voiture arrive à côté. */
export function blindSpotCue() {
  const c = ac();
  if (!c) return;
  cueNote(c, c.currentTime, 990, 0.05, "triangle", 0.25);
  cueNote(c, c.currentTime + 0.09, 990, 0.05, "triangle", 0.25);
}

export function pttBeep(kind: "open" | "send") {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime;
  const dur = 0.07;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = "sine";
  osc.frequency.value = kind === "open" ? 1000 : 700;
  osc.connect(g);
  g.connect(fx(c));
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(0.25, t0 + 0.006);
  g.gain.setValueAtTime(0.25, t0 + dur - 0.006);
  g.gain.linearRampToValueAtTime(0, t0 + dur);
  osc.start(t0);
  osc.stop(t0 + dur + 0.01);
}

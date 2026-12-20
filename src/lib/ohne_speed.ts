import { emit, listen } from "@tauri-apps/api/event";
import type { CarClass } from "./staticData";
import { community, isTauri, type CommunityTiers } from "./api";
import { appSetting } from "./widgetLink";

export type OhneSpeedTier = "Alien" | "Competitive" | "Good" | "Midpack" | "Tail-ender" | "Offline";

export interface PaceBenchmark {
  track: string;
  carClass: CarClass;
  /** Patch du jeu de la mesure (ex. "1.3 +"). */
  patch: string;
  hotlapTimeMs: number;
  racePaceMs: {
    alien: number; // 100%
    competitive: number; // 101%
    good: number; // 102%
    pct103: number; // 103%
    midpack: number; // 104%
    pct105: number; // 105%
    tailEnder: number; // 106%
    offline: number; // 107%
  };
  fastestCar: string;
  fastestLapTimeMs: number;
  weightedAvgMs: number;
  /** Origine de la référence : feuille ohne_speed (défaut) ou base communautaire. */
  source?: "ohne" | "community";
  /** Base communautaire : noms du jeu (`TrackVenue`, `TrackCourse`), pour un appariement exact. */
  gameTrack?: string;
  gameCourse?: string;
  /** Base communautaire : moins de 5 pilotes, référence encore instable. */
  provisional?: boolean;
}

/** Colonnes de tiers, dans l'ordre d'affichage (100 % → 107 %), avec couleur. */
export interface TierColumn {
  pct: number;
  key: keyof PaceBenchmark["racePaceMs"];
  color: string;
}
export const TIER_COLUMNS: TierColumn[] = [
  { pct: 100, key: "alien", color: "#34d399" },
  { pct: 101, key: "competitive", color: "#4ade80" },
  { pct: 102, key: "good", color: "#a3e635" },
  { pct: 103, key: "pct103", color: "#eab308" },
  { pct: 104, key: "midpack", color: "#f59e0b" },
  { pct: 105, key: "pct105", color: "#fb923c" },
  { pct: 106, key: "tailEnder", color: "#f87171" },
  { pct: 107, key: "offline", color: "#ef4444" },
];

const SHEET_CSV_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vTN03UvJDm99byA6vQPZHKOCYVvfxLu1zkJAzdaKyROykzEKY2-Xl1rl1q5znZEf36m88dxMKsY2eaO/pub?gid=1766901750&single=true&output=csv";

const CLASS_MAP: Record<string, CarClass> = {
  LMGT3: "GT3",
  LMH: "Hypercar",
  GTE: "GTE",
  LMP3: "LMP3",
  LMP2elms: "LMP2_ELMS",
  LMP2wec: "LMP2_WEC",
};


function parseLapTimeToMs(raw: string): number | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s || s.startsWith("calculated") || s.startsWith("--")) return null;
  const m = s.match(/^(\d+):(\d{1,2})\.(\d{1,3})$/);
  if (!m) return null;
  const min = parseInt(m[1], 10);
  const sec = parseInt(m[2], 10);
  let ms = parseInt(m[3], 10);
  if (m[3].length === 1) ms *= 100;
  else if (m[3].length === 2) ms *= 10;
  const total = min * 60_000 + sec * 1_000 + ms;
  return total > 0 ? total : null;
}

/** Parse une ligne CSV en gérant les champs entre guillemets. */
function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else { inQuotes = !inQuotes; }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

const TRACK_MAP: Record<string, string> = {
  "Autodromo Nazionale Monza": "Monza",
  "Monza (curvagrande)": "Monza (curvagrande)",
  "Circuit de Spa-Francorchamps": "Spa",
  "Spa-Francorchamps": "Spa",
  "Circuit de la Sarthe": "Circuit de la Sarthe",
  "Le Mans": "Circuit de la Sarthe",
  "Circuit of the Americas": "COTA",
  "Algarve International Circuit": "Portimao",
  "Portimão": "Portimao",
  "Fuji Speedway": "Fuji (chicane)",
  "Fuji": "Fuji (chicane)",
  "Bahrain International Circuit": "Bahrain (wec)",
  "Bahrain": "Bahrain (wec)",
  "Sebring International Raceway": "Sebring",
  "Sebring": "Sebring",
  "Autodromo Enzo e Dino Ferrari": "Imola",
  "Imola": "Imola",
  "Circuit de Barcelona": "Barcelona",
  "Barcelona": "Barcelona",
  "Lusail International Circuit": "Qatar",
  "Qatar": "Qatar",
  "Silverstone Grand Prix Circuit": "Silverstone (GP)",
  "Silverstone": "Silverstone (GP)",
  "Paul Ricard": "Paul Ricard",
  // US Track Pack 1 (28/07/2026) — oubliés au pack 1 : sans entrée, aucun
  // benchmark ne sortait alors que la feuille couvre ces deux circuits.
  "Daytona International Speedway": "Daytona",
  "WeatherTech Raceway Laguna Seca": "Laguna Seca",
  // US Track Pack 2 (22/09/2026). Noms de gauche = `TrackVenue` exact des XML.
  // À droite, le nom de la ligne de la feuille (couverts depuis fin 2026).
  "Grand Prix of Long Beach": "Long Beach",
  "Michelin Raceway Road Atlanta": "Road Atlanta",
};

/**
 * Tracé du jeu (`track_course` des XML) → ligne de la feuille ohne_speed. Chaque
 * correspondance a été vérifiée sur les temps réels de la base communautaire (record
 * entre 100 et 106 % du hotlap de la ligne, contre 83-96 % ou 113-200 % pour les
 * autres lignes du même circuit). Un tracé absent de la feuille (ex. Spa Endurance)
 * n'a PAS de référence : jamais celle d'un autre tracé.
 */
const COURSE_MAP: Record<string, string> = {
  "Monza Curva Grande Circuit": "Monza (curvagrande)",
  "Bahrain Outer Circuit": "Bahrain (outer)",
  "Bahrain Paddock Circuit": "Bahrain (paddock)",
  "Bahrain Endurance Circuit": "Bahrain (endurance)",
  "Circuit de la Sarthe Mulsanne": "Circuit de la Sarthe (straight)",
  "COTA National Circuit": "COTA (national)",
  "Daytona International Speedway Road Course": "Daytona",
  "Fuji Speedway Classic": "Fuji (classic)",
  "Lusail Short Circuit": "Qatar (short)",
  "Paul Ricard - ELMS": "Paul Ricard",
  "Paul Ricard - 1A-V2": "Paul Ricard (1A v2)",
  "Paul Ricard - 1A-V2-Short": "Paul Ricard (1A v2 short)",
  "Sebring School Circuit": "Sebring (school)",
  "Silverstone Grand Prix Circuit - ELMS": "Silverstone (GP)",
  "Silverstone Grand Prix Circuit - WEC": "Silverstone (GP)",
  "Autódromo José Carlos Pace": "Interlagos",
};

/** Noms de circuit et de tracé du jeu connus de l'app (« Préparer la voix »). */
export const KNOWN_TRACK_NAMES: readonly string[] = [...Object.keys(TRACK_MAP), ...Object.keys(COURSE_MAP)];

/**
 * Nom de la ligne ohne_speed d'un tracé. `layoutFromDb` (le `track_course`) décide : un
 * tracé secondaire sans ligne dans la feuille renvoie `null` (avant, le circuit principal
 * était renvoyé → Bahrain Paddock comparé au tracé WEC, toujours « Alien »). Sans tracé
 * (appelants qui ne le connaissent pas) : circuit principal, comme avant.
 */
export function mapTrackName(trackFromDb: string, layoutFromDb?: string): string | null {
  if (layoutFromDb) {
    if (COURSE_MAP[layoutFromDb]) return COURSE_MAP[layoutFromDb];
    // Tracé principal : même nom que le circuit (ou nom déjà connu comme circuit).
    if (layoutFromDb === trackFromDb || TRACK_MAP[layoutFromDb]) return TRACK_MAP[layoutFromDb] ?? TRACK_MAP[trackFromDb] ?? null;
    return null;
  }
  return TRACK_MAP[trackFromDb] ?? null;
}

function parseCSV(text: string): PaceBenchmark[] {
  // Structure du CSV ohne_speed :
  // col[0] = clé combinée  ex. "Bahrain (wec)LMGT3"  → identifie les lignes de données
  // col[1] = nom du circuit
  // col[2] = patch (ignoré)
  // col[3] = hotlap
  // col[4] = alien (100%)
  // col[5] = competitive (101%)
  // col[6] = good (102%)
  // col[7] = 103% (ignoré)
  // col[8] = midpack (104%)
  // col[9] = 105% (ignoré)
  // col[10] = tail-ender (106%)
  // col[11] = offline (107%)
  // col[12] = voiture la plus rapide
  // col[13] = meilleur temps

  const lines = text.split(/\r?\n/);
  const benchmarks: PaceBenchmark[] = [];
  let currentClass: string | null = null;

  for (const line of lines) {
    // Détection des en-têtes de section (lettres espacées ex. "L M G T 3")
    if (line.includes('L M G T 3')) { currentClass = 'LMGT3'; continue; }
    if (line.includes('L M H') && !line.includes('L M G')) { currentClass = 'LMH'; continue; }
    if (line.includes('L M P 3')) { currentClass = 'LMP3'; continue; }
    if (line.includes('L M P 2   E L M S')) { currentClass = 'LMP2elms'; continue; }
    if (line.includes('L M P 2   W E C')) { currentClass = 'LMP2wec'; continue; }
    if (line.includes('G T E') && !line.includes('LMGT')) { currentClass = 'GTE'; continue; }

    if (!currentClass) continue;

    const cols = parseCSVLine(line);
    if (cols.length < 12) continue;

    // Ligne de données : col[0] contient la classe en suffixe (ex. "Spa-FrancorchampsLMGT3")
    if (!cols[0]?.includes(currentClass)) continue;

    const track = cols[1]?.trim();
    if (!track || track === 'Track') continue;

    const hotlapMs    = parseLapTimeToMs(cols[3]);
    const alien       = parseLapTimeToMs(cols[4]);
    const competitive = parseLapTimeToMs(cols[5]);
    const good        = parseLapTimeToMs(cols[6]);
    const p103        = parseLapTimeToMs(cols[7]);   // 103%
    const midpack     = parseLapTimeToMs(cols[8]);   // 104%
    const p105        = parseLapTimeToMs(cols[9]);   // 105%
    const tailEnder   = parseLapTimeToMs(cols[10]);  // 106%
    const offline     = parseLapTimeToMs(cols[11]);  // 107%

    if (!hotlapMs || !alien || !competitive || !good || !midpack || !tailEnder || !offline) continue;

    const mappedClass = CLASS_MAP[currentClass];
    if (!mappedClass) continue;

    benchmarks.push({
      track,
      carClass: mappedClass,
      patch: cols[2]?.trim() ?? "",
      hotlapTimeMs: hotlapMs,
      racePaceMs: {
        alien,
        competitive,
        good,
        pct103: p103 ?? 0,
        midpack,
        pct105: p105 ?? 0,
        tailEnder,
        offline,
      },
      fastestCar: cols[12]?.trim() ?? "",
      fastestLapTimeMs: parseLapTimeToMs(cols[13] ?? "") ?? 0,
      weightedAvgMs: 0,
    });
  }

  return benchmarks;
}

let cachedBenchmarks: PaceBenchmark[] | null = null;
/** Source réellement servie pour chaque liste rendue par `fetchBenchmarks` (repli compris). */
const servedFrom = new WeakMap<PaceBenchmark[], TierSource>();

/**
 * D'où viennent ces paliers : feuille ohne_speed ou base communautaire (D-108). C'est la source
 * réellement servie, pas le réglage : base choisie mais injoignable → « ohne ». `null` : inconnue.
 */
export function benchmarkSource(list: PaceBenchmark[] | null | undefined): TierSource | null {
  return list ? (servedFrom.get(list) ?? null) : null;
}

/**
 * Source des paliers : la feuille ohne_speed (défaut, revenu le 2026-12-19 : la colonne
 * « Niveau OhneSpeed » doit montrer les temps OhneSpeed) ou la base communautaire
 * (référence = moyenne des 5 meilleurs pilotes du combo, gardée si choisie explicitement).
 * Clé `tier_source` : absente = feuille ohne_speed.
 */
export type TierSource = "ohne" | "community";
export const TIER_SOURCE_KEY = "tier_source";
let tierSource: TierSource | null = null;

/** Évènement Tauri : chaque fenêtre (principale, overlay) a sa propre copie de ce module. */
const TIER_SOURCE_EVENT = "tier-source-changed";
const tierSourceSubs = new Set<() => void>();
let tierSourceHeard = false;

function applyTierSource(src: TierSource): void {
  const changed = src !== tierSource;
  tierSource = src;
  cachedBenchmarks = null;
  if (changed) tierSourceSubs.forEach((cb) => cb());
}

/** Écoute (une fois) les changements faits dans une autre fenêtre de l'app. */
function hearTierSource(): void {
  if (tierSourceHeard || !isTauri()) return;
  tierSourceHeard = true;
  void listen<TierSource>(TIER_SOURCE_EVENT, (e) => applyTierSource(e.payload)).catch(() => {});
}

/** Change la source (réglage), pour toutes les fenêtres : les paliers seront relus au prochain chargement. */
export function setTierSource(src: TierSource): void {
  applyTierSource(src);
  if (isTauri()) void emit(TIER_SOURCE_EVENT, src).catch(() => {});
}

/** Prévient quand la source change : à relire avec `fetchBenchmarks`. Renvoie le désabonnement. */
export function onTierSourceChange(cb: () => void): () => void {
  hearTierSource();
  tierSourceSubs.add(cb);
  return () => {
    tierSourceSubs.delete(cb);
  };
}

async function currentTierSource(): Promise<TierSource> {
  hearTierSource();
  if (tierSource) return tierSource;
  // Fenêtres de l'app : configuration ; widget par adresse : réglage transmis par le serveur
  // de widgets, à la connexion (un changement est vu au prochain chargement de la page).
  const v = await appSetting(TIER_SOURCE_KEY).catch(() => null);
  tierSource = v === "community" ? "community" : "ohne";
  return tierSource;
}

/** Paliers « 100 % → 107 % » d'une référence (même grille que la feuille ohne_speed). */
function paceFromReference(refMs: number): PaceBenchmark["racePaceMs"] {
  const at = (pct: number) => Math.round((refMs * pct) / 100);
  return {
    alien: at(100),
    competitive: at(101),
    good: at(102),
    pct103: at(103),
    midpack: at(104),
    pct105: at(105),
    tailEnder: at(106),
    offline: at(107),
  };
}

/** Adresse par défaut de la base communautaire (`DEFAULT_URL` de `community.rs`). */
const COMMUNITY_URL = "https://lmu.cparfait.ovh";

async function readTiers(): Promise<CommunityTiers | null> {
  if (isTauri()) return community.get<CommunityTiers>("tiers");
  // Widget par adresse (OBS, navigateur) : pas d'IPC ; route publique, ouverte en CORS.
  const base = ((await appSetting("community_url").catch(() => null)) || COMMUNITY_URL).trim().replace(/\/+$/, "");
  const res = await fetch(`${base}/api/v1/tiers`);
  return res.ok ? ((await res.json()) as CommunityTiers) : null;
}

/** Références de la base communautaire, au format des paliers ohne_speed. */
export async function fetchCommunityBenchmarks(): Promise<PaceBenchmark[]> {
  const res = await readTiers();
  const out: PaceBenchmark[] = [];
  for (const r of res?.references ?? []) {
    const cls = OHNE_CLASS[r.car_class] as CarClass | undefined;
    if (!cls) continue;
    const refMs = Math.round(r.reference * 1000);
    out.push({
      track: mapTrackName(r.track, r.track_course) ?? `${r.track} / ${r.track_course}`,
      carClass: cls,
      patch: r.version,
      hotlapTimeMs: refMs,
      racePaceMs: paceFromReference(refMs),
      fastestCar: "",
      fastestLapTimeMs: 0,
      weightedAvgMs: refMs,
      source: "community",
      gameTrack: r.track,
      gameCourse: r.track_course,
      provisional: r.provisional,
    });
  }
  return out;
}

export async function fetchBenchmarks(): Promise<PaceBenchmark[]> {
  // Ne pas servir un cache vide : si la précédente tentative avait échoué
  // (réseau hors-ligne, bug de parsing) l'appel suivant re-tente le fetch.
  if (cachedBenchmarks && cachedBenchmarks.length > 0) {
    return cachedBenchmarks;
  }

  const src = await currentTierSource();
  if (src === "community") {
    // Base injoignable ou vide : repli sur la feuille, pour ne jamais perdre les paliers.
    const fromBase = await fetchCommunityBenchmarks().catch(() => []);
    if (fromBase.length > 0) {
      servedFrom.set(fromBase, "community");
      // Source changée pendant la lecture : le résultat sert à l'appelant, pas au cache.
      if (tierSource === src) cachedBenchmarks = fromBase;
      return fromBase;
    }
  }

  const res = await fetch(SHEET_CSV_URL);
  if (!res.ok) throw new Error(`ohne_speed fetch failed: ${res.status}`);
  const text = await res.text();
  const fromSheet = parseCSV(text);
  servedFrom.set(fromSheet, "ohne");
  if (tierSource === src) cachedBenchmarks = fromSheet;
  return fromSheet;
}

export function findBenchmark(
  benchmarks: PaceBenchmark[],
  trackFromDb: string,
  carClass: string,
  layoutFromDb?: string,
): PaceBenchmark | null {
  const mappedClass = carClass as CarClass;
  // Base communautaire : noms du jeu identiques à ceux de la base locale.
  const course = layoutFromDb || trackFromDb;
  const direct = benchmarks.find(
    (b) => b.gameTrack === trackFromDb && b.gameCourse === course && b.carClass === mappedClass,
  );
  if (direct) return direct;

  const mappedTrack = mapTrackName(trackFromDb, layoutFromDb);
  if (!mappedTrack) return null;

  return (
    benchmarks.find(
      (b) => b.track === mappedTrack && b.carClass === mappedClass,
    ) ?? null
  );
}

export function computeTier(lapTimeMs: number, benchmark: PaceBenchmark): {
  tier: OhneSpeedTier;
  percent: number;
  deltaMs: number;
} {
  const alienMs = benchmark.racePaceMs.alien;
  const percent = (lapTimeMs / alienMs) * 100;
  const deltaMs = lapTimeMs - alienMs;

  // Niveau = le premier seuil de la feuille que le temps respecte (« Bon » = dans les
  // 102 %). Avant, chaque niveau allait jusqu'au seuil SUIVANT exclu : 103,6 % sortait
  // « Bon » au lieu de « Peloton » (retour joueur, Sebring GT3 2:04.556).
  const p = benchmark.racePaceMs;
  let tier: OhneSpeedTier;
  if (lapTimeMs <= p.alien) tier = "Alien";
  else if (lapTimeMs <= p.competitive) tier = "Competitive";
  else if (lapTimeMs <= p.good) tier = "Good";
  else if (lapTimeMs <= p.midpack) tier = "Midpack";
  else if (lapTimeMs <= p.tailEnder) tier = "Tail-ender";
  else tier = "Offline";

  return { tier, percent, deltaMs };
}

/**
 * Classe **brute du sim** (live, ex. « LMGT3 », « Hypercar », « LMP2 ») → classe
 * ohne_speed. Best-effort, dégradé propre (`null` si inconnu). ELMS/WEC sont
 * indiscernables depuis la seule classe live → WEC par défaut.
 */
export function liveClassToOhne(raw: string): string | null {
  const s = raw.toLowerCase();
  if (s.includes("gt3")) return "GT3";
  if (s.includes("hyper") || s.includes("lmh") || s.includes("lmdh")) return "Hypercar";
  if (s.includes("gte")) return "GTE";
  if (s.includes("lmp3") || /\bp3\b/.test(s)) return "LMP3";
  if (s.includes("lmp2") || /\bp2\b/.test(s)) return "LMP2_WEC";
  return null;
}

/** Mapping classe interne (DB) → classe ohne_speed. */
export const OHNE_CLASS: Record<string, string> = {
  Hyper: "Hypercar",
  Hypercar: "Hypercar",
  "LMP2 ELMS": "LMP2_ELMS",
  LMP2: "LMP2_WEC",
  "LMP2 WEC": "LMP2_WEC",
  LMP3: "LMP3",
  GT3: "GT3",
  GTE: "GTE",
};

export const TIER_LABELS: Record<OhneSpeedTier, string> = {
  Alien: "Alien",
  Competitive: "Compétitif",
  Good: "Bon",
  "Midpack": "Peloton",
  "Tail-ender": "Fin de peloton",
  Offline: "Hors rythme",
};

export const TIER_COLORS: Record<OhneSpeedTier, string> = {
  Alien: "bg-purple-500/15 text-purple-700 dark:bg-purple-500/20 dark:text-purple-300 border-purple-500/50",
  Competitive: "bg-green-500/15 text-green-700 dark:bg-green-500/20 dark:text-green-300 border-green-500/50",
  Good: "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 border-emerald-500/50",
  "Midpack": "bg-yellow-500/15 text-yellow-800 dark:bg-yellow-500/20 dark:text-yellow-300 border-yellow-500/50",
  "Tail-ender": "bg-yellow-700/15 text-yellow-800 dark:bg-yellow-700/20 dark:text-yellow-600 border-yellow-700/50",
  Offline: "bg-red-500/15 text-red-700 dark:bg-red-500/20 dark:text-red-300 border-red-500/50",
};

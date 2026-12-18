/**
 * Données statiques LMU — voitures, circuits, classes, logos, drapeaux.
 *
 * Les catalogues (voitures, circuits, logos, drapeaux) sont chargés depuis
 * les fichiers JSON externes `public/data/cars.json` et `public/data/circuits.json`.
 * Pour ajouter une voiture ou un circuit, éditer ces JSON (cf. MAINTENANCE.md).
 *
 * Les couleurs de classes et les mappings backends → libellés restent en dur
 * car ils dépendent du schéma de la base (backend Rust).
 */

// ─── Types ──────────────────────────────────────────────────────────────────

export type CarClass = "Hypercar" | "LMP2_WEC" | "LMP2_ELMS" | "LMP3" | "GT3" | "GTE" | "Innovative";

export type LmuCarCategory = "hyper" | "lmp2" | "lmp3" | "gt3" | "gte" | "innovative";

export interface LmuCar {
  model: string;
  category: LmuCarCategory;
}

// ─── Classes — en dur (dépend du backend Rust `models.rs`) ──────────────────

/**
 * Libellés affichés = noms du jeu (menus de LMU 1.5, `Bin/UI.zip`) : Hypercar, LMP2, LMP3,
 * LMGT3, LMGTE, Innovative. Les clés restent celles des fichiers (`GT3`, `GTE`, `Hyper`…) :
 * filtres, adresses et valeurs stockées ne changent pas. « ELMS » est gardé pour distinguer
 * les deux LMP2, que le jeu appelle toutes deux « LMP2 ».
 */
export const CAR_CLASS_LABELS: Record<string, string> = {
  Hypercar: "Hypercar",
  Hyper: "Hypercar",
  LMP2_WEC: "LMP2",
  "LMP2 WEC": "LMP2",
  LMP2_ELMS: "LMP2 ELMS",
  "LMP2 ELMS": "LMP2 ELMS",
  LMP2: "LMP2",
  LMP3: "LMP3",
  GT3: "LMGT3",
  GTE: "LMGTE",
  Innovative: "Innovative",
};

/** Libellé du jeu pour une classe (clé des fichiers ou nom lu en direct). */
export function classLabel(cls: string): string {
  if (!cls) return cls;
  return CAR_CLASS_LABELS[cls] ?? CAR_CLASS_LABELS[liveClassKey(cls)] ?? cls;
}

/** `color` : texte en thème sombre ; `light` : texte en thème clair (teintes du site, plus lisibles). */
export const CAR_CLASS_COLORS: Record<string, { color: string; background: string; border?: string; light?: string }> = {
  Hypercar:    { color: "#f87171", light: "#c62828", background: "rgba(239,68,68,0.15)" },
  Hyper:       { color: "#f87171", light: "#c62828", background: "rgba(239,68,68,0.15)" },
  LMP2_WEC:    { color: "#60a5fa", light: "#1d5fc4", background: "rgba(96,165,250,0.15)" },
  "LMP2 WEC":  { color: "#60a5fa", light: "#1d5fc4", background: "rgba(96,165,250,0.15)" },
  LMP2_ELMS:   { color: "#60a5fa", light: "#1d5fc4", background: "rgba(96,165,250,0.15)", border: "1px solid rgba(251,146,60,0.6)" },
  "LMP2 ELMS": { color: "#60a5fa", light: "#1d5fc4", background: "rgba(96,165,250,0.15)", border: "1px solid rgba(251,146,60,0.6)" },
  LMP2:        { color: "#60a5fa", light: "#1d5fc4", background: "rgba(96,165,250,0.15)" },
  LMP3:        { color: "#c084fc", light: "#7e3fc9", background: "rgba(192,132,252,0.15)" },
  GT3:         { color: "#4ade80", light: "#15803d", background: "rgba(74,222,128,0.15)" },
  GTE:         { color: "#fb923c", light: "#c2570c", background: "rgba(251,146,60,0.15)" },
  Innovative:  { color: "#facc15", light: "#a16207", background: "rgba(250,204,21,0.15)" },
};

export const CAR_CLASS_SOLID_COLORS: Record<string, { color: string; background: string; border?: string }> = {
  Hypercar:    { color: "#ffffff", background: "#ef4444" },
  Hyper:       { color: "#ffffff", background: "#ef4444" },
  LMP2_WEC:    { color: "#ffffff", background: "#3b82f6" },
  "LMP2 WEC":  { color: "#ffffff", background: "#3b82f6" },
  LMP2_ELMS:   { color: "#ffffff", background: "#3b82f6", border: "1px solid #fb923c" },
  "LMP2 ELMS": { color: "#ffffff", background: "#3b82f6", border: "1px solid #fb923c" },
  LMP2:        { color: "#ffffff", background: "#3b82f6" },
  LMP3:        { color: "#ffffff", background: "#a855f7" },
  GT3:         { color: "#ffffff", background: "#22c55e" },
  GTE:         { color: "#ffffff", background: "#f97316" },
  Innovative:  { color: "#1f2937", background: "#eab308" },
};

/**
 * Normalise le nom de classe brut rF2/LMU (« LMGT3 », « P2 », « Hypercar »…)
 * vers la clé de palette (Hypercar / LMP2_WEC / LMP3 / GT3 / GTE). Une classe
 * inconnue garde son nom (couleur dérivée, cf. `classSolidColor`).
 */
/**
 * Classe « Innovative » du jeu (LMU 1.5), nom relevé dans les résultats le 2026-12-08
 * (`<CarClass>Innovative`, `<Category>WEC 2023, Innovative, Chevrolet Camaro ZL1`) et
 * affiché tel quel. La classe peut accueillir d'autres voitures plus tard : « NASCAR »
 * ne la désigne PAS, il désigne la Camaro seule (`mentionsNascar` / `isNascarCar`).
 */
export function isInnovativeClass(raw: string | null | undefined): boolean {
  return /innovative/i.test(raw ?? "");
}

/** « NASCAR », « Garage 56 », « G56 » cités dans un texte (question, commande vocale). */
export function mentionsNascar(text: string | null | undefined): boolean {
  return /(^|[^a-z0-9])(nascars?|garage[\s_-]*56|g56)([^a-z0-9]|$)/i.test(text ?? "");
}

/**
 * Voiture désignée par « NASCAR » : la Chevrolet Camaro ZL1 (NASCAR Garage 56,
 * dossier `Camaro_ZL1_2023`), seule NASCAR du jeu en 1.5. Nom de modèle (`CarType`,
 * nom de setup, catalogue), pas nom d'équipage du live.
 */
export function isNascarCar(carName: string | null | undefined): boolean {
  return /camaro/i.test(carName ?? "");
}

export function liveClassKey(vehicleClass: string): string {
  if (isInnovativeClass(vehicleClass)) return "Innovative";
  const c = vehicleClass.toLowerCase();
  if (c.includes("hyper") || c.includes("lmh") || c.includes("lmdh")) return "Hypercar";
  if (c.includes("gt3") || c.includes("lmgt3")) return "GT3";
  if (c.includes("gte")) return "GTE";
  if (c.includes("p3")) return "LMP3";
  if (c.includes("p2")) return "LMP2_WEC";
  return vehicleClass;
}

/** Couleur d'accent (texte) de la classe, ou null si inconnue. */
export function liveClassColor(vehicleClass: string): string | null {
  return CAR_CLASS_COLORS[liveClassKey(vehicleClass)]?.color ?? null;
}

/**
 * Couleur pleine d'une classe (cartes, pastilles) : palette commune pour les
 * classes connues, sinon une teinte **stable tirée du nom** (une nouvelle classe
 * du jeu reçoit sa propre couleur au lieu d'un bleu par défaut).
 */
export function classSolidColor(vehicleClass: string): string {
  const known = CAR_CLASS_SOLID_COLORS[liveClassKey(vehicleClass)]?.background;
  if (known) return known;
  let h = 0;
  for (const ch of vehicleClass) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360}, 65%, 55%)`;
}

/**
 * Couleur de remplissage pleine pour les graphiques (recharts `fill`/`stroke`).
 * Source unique : `CAR_CLASS_SOLID_COLORS`. Remplace les anciennes copies
 * `CLASS_COLORS` dupliquées dans Dashboard / Profile.
 *
 * @param carClass Clé de classe (brute backend ou libellé).
 * @param fallback Couleur de repli si la classe est inconnue.
 */
export function classChartColor(
  carClass: string,
  fallback = "var(--color-primary)"
): string {
  return CAR_CLASS_SOLID_COLORS[carClass]?.background ?? fallback;
}

export const LMU_CAR_CATEGORY_LABELS: Record<LmuCarCategory, string> = {
  hyper: "Hypercar",
  lmp2: "LMP2",
  lmp3: "LMP3",
  gt3: "GT3",
  gte: "GTE",
  innovative: "Innovative",
};

// ─── JSON loaders + préchargement ────────────────────────────────────────────

interface CarsJson {
  cars: { modelName: string; category: LmuCarCategory; keywords: string[] }[];
  classes: Record<string, { col: string; bg: string }>;
  brands: Record<string, string>;
}

interface CircuitsJson {
  circuits: string[];
  /** Dossiers de circuits du jeu (`Settings/<dossier>`), même ceux pas encore créés sur ce PC. */
  folders?: string[];
  /** Mots du nom des circuits non officiels (mods, D-64) ; lus aussi par le site. */
  unofficial?: string[];
  flags: Record<string, string>;
  aliases: Record<string, string>;
}

let _carsData: CarsJson | null = null;
let _circuitsData: CircuitsJson | null = null;

async function loadCarsData(): Promise<CarsJson> {
  if (_carsData) return _carsData;
  const resp = await fetch("/data/cars.json");
  if (!resp.ok) throw new Error(`cars.json: ${resp.status}`);
  _carsData = await resp.json();
  return _carsData!;
}

async function loadCircuitsData(): Promise<CircuitsJson> {
  if (_circuitsData) return _circuitsData;
  const resp = await fetch("/data/circuits.json");
  if (!resp.ok) throw new Error(`circuits.json: ${resp.status}`);
  _circuitsData = await resp.json();
  return _circuitsData!;
}

/** Précharge les deux JSON en parallèle. Appeler une seule fois au démarrage. */
export async function preloadStaticData(): Promise<void> {
  await Promise.all([loadCarsData(), loadCircuitsData()]);
  // Renseigne aussi les caches **synchrones** (`getCachedLmuCars/Circuits`),
  // utilisés par des composants non-async comme `NewSetupDialog` (menu voiture).
  // Les données brutes sont déjà en cache → pas de second fetch.
  await Promise.all([getLmuCars(), getLmuCircuits()]);
}

// ─── Catalogue voitures ─────────────────────────────────────────────────────

let _cachedLmuCars: LmuCar[] | null = null;

export async function getLmuCars(): Promise<LmuCar[]> {
  if (_cachedLmuCars) return _cachedLmuCars;
  const data = await loadCarsData();
  _cachedLmuCars = data.cars.map((c) => ({
    model: c.modelName,
    category: c.category,
  }));
  return _cachedLmuCars;
}

/** Sync getter — retourne le cache s'il est déjà chargé, sinon un tableau vide. */
export function getCachedLmuCars(): LmuCar[] {
  return _cachedLmuCars ?? [];
}

// ─── Catalogue circuits ─────────────────────────────────────────────────────

let _cachedLmuCircuits: string[] | null = null;

export async function getLmuCircuits(): Promise<string[]> {
  if (_cachedLmuCircuits) return _cachedLmuCircuits;
  const data = await loadCircuitsData();
  _cachedLmuCircuits = data.circuits;
  return _cachedLmuCircuits;
}

export function getCachedLmuCircuits(): string[] {
  return _cachedLmuCircuits ?? [];
}

/** Dossiers de circuits connus du jeu (catalogue de l'app). */
export async function getLmuTrackFolders(): Promise<string[]> {
  return (await loadCircuitsData()).folders ?? [];
}

/**
 * Dossiers de circuits à proposer pour écrire un setup : ceux connus du jeu, ceux présents
 * sur ce PC (un circuit ajouté au jeu depuis) et ceux qui ont déjà un setup ; un nom en
 * double (casse près) une seule fois, trié.
 */
export function mergeTrackFolders(...lists: string[][]): string[] {
  const seen = new Map<string, string>();
  for (const name of lists.flat()) if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

// ─── Logos de marque ────────────────────────────────────────────────────────

let _cachedBrandMap: [string, string][] | null = null;

/** Logos du jeu (`public/logos/game/`, scripts/extract-game-logos.py) :
 *  `light` = le jeu a une version pour fond clair ; `mono` = logo tout blanc, inversé en thème clair. */
export type GameLogoInfo = { light: boolean; mono: boolean };
let _gameLogos: Record<string, GameLogoInfo> = {};

async function getBrandMap(): Promise<[string, string][]> {
  if (_cachedBrandMap) return _cachedBrandMap;
  const [data, game] = await Promise.all([
    loadCarsData(),
    fetch("/logos/game/index.json")
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, GameLogoInfo>>) : {}))
      .catch(() => ({})),
  ]);
  _gameLogos = game;
  _cachedBrandMap = Object.entries(data.brands);
  return _cachedBrandMap;
}

/** Logo du jeu de la marque (`brands` de cars.json donne le slug, ex. « ferrari.png »). */
function logoUrl(file: string): string | null {
  const slug = file.replace(/\.png$/, "");
  return _gameLogos[slug] ? `/logos/game/${slug}.webp` : null;
}

/** Variante d'un logo du jeu pour le thème : version claire du jeu, ou inversion d'un logo tout blanc. */
export function carLogoForScheme(url: string, scheme: "light" | "dark"): { src: string; invert: boolean } {
  const m = /^\/logos\/game\/([a-z0-9]+)\.webp$/.exec(url);
  const info = m ? _gameLogos[m[1]] : undefined;
  if (scheme === "dark" || !info) return { src: url, invert: false };
  if (info.light) return { src: `/logos/game/${m![1]}-light.webp`, invert: false };
  return { src: url, invert: info.mono };
}

function matchBrand(carName: string, brands: [string, string][]): string | null {
  if (!carName) return null;
  const lower = carName.toLowerCase().replace(/[\s_-]/g, "");
  for (const [keyword, file] of brands) {
    if (lower.includes(keyword.replace(/[\s_-]/g, ""))) return logoUrl(file);
  }
  return null;
}

/** Sync — utilise le cache si disponible, sinon retourne null. */
export function getCarLogoUrlSync(carName: string): string | null {
  if (!_cachedBrandMap) return null;
  return matchBrand(carName, _cachedBrandMap);
}

export async function getCarLogoUrl(carName: string): Promise<string | null> {
  const brands = await getBrandMap();
  return matchBrand(carName, brands);
}

// ─── Images de voiture (rendu) ──────────────────────────────────────────────

/** Slug stable pour un nom (sans accents, espaces → tirets). */
function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Modèle du catalogue dont le mot-clé le plus long est contenu dans le nom (« bmw m4 lmgt3 evo » avant « bmw m4 lmgt3 »). */
export function pickCarModel(carName: string, cars: { modelName: string; keywords: string[] }[]): string | null {
  const lower = carName.toLowerCase();
  let best: { name: string; len: number } | null = null;
  for (const c of cars) {
    for (const k of c.keywords) {
      const kl = k.toLowerCase();
      if (lower.includes(kl) && (!best || kl.length > best.len)) best = { name: c.modelName, len: kl.length };
    }
  }
  return best ? best.name : null;
}

/**
 * Slug de l'image voiture pour un nom donné. Si le nom correspond à un modèle
 * connu (via ses `keywords` dans cars.json), on prend le slug du `modelName`
 * canonique ; sinon on slugifie le nom tel quel. → image attendue dans
 * `public/cars/<slug>.webp` (ou `.png`). Renvoie null si data pas chargée.
 */
export function getCarImageSlugSync(carName: string): string | null {
  if (!carName) return null;
  if (_carsData) {
    const model = pickCarModel(carName, _carsData.cars);
    if (model) return slugify(model);
  }
  return slugify(carName) || null;
}

// ─── Drapeaux de circuit ────────────────────────────────────────────────────

let _cachedFlagKeywords: [string, string][] | null = null;

async function getFlagKeywords(): Promise<[string, string][]> {
  if (_cachedFlagKeywords) return _cachedFlagKeywords;
  const data = await loadCircuitsData();
  _cachedFlagKeywords = Object.entries(data.flags);
  return _cachedFlagKeywords;
}

export async function getCircuitCountry(track: string): Promise<string | null> {
  const keywords = await getFlagKeywords();
  return matchCountry(track, keywords);
}

function matchCountry(track: string, keywords: [string, string][]): string | null {
  const lower = track.toLowerCase();
  for (const [keyword, code] of keywords) {
    if (lower.includes(keyword)) return code;
  }
  return null;
}

/** Sync — utilise le cache si disponible, sinon retourne null. */
export function getCircuitFlagUrlSync(track: string): string | null {
  if (!_cachedFlagKeywords) return null;
  const code = matchCountry(track, _cachedFlagKeywords);
  return code ? `/flags/${code}.png` : null;
}

export async function getCircuitFlagUrl(track: string): Promise<string | null> {
  const code = await getCircuitCountry(track);
  return code ? `/flags/${code}.png` : null;
}

// ─── Circuits non officiels ─────────────────────────────────────────────────

/** Le nom contient un des mots des circuits de mod (`unofficial` de circuits.json). */
export function matchesUnofficial(track: string, words: string[]): boolean {
  const lower = track.toLowerCase();
  return words.some((w) => lower.includes(w));
}

/** Circuit (ou tracé) de mod. Sync : catalogue chargé au démarrage ; pas encore là → `false`. */
export function isUnofficialTrack(track: string): boolean {
  return matchesUnofficial(track, _circuitsData?.unofficial ?? []);
}

/**
 * Nom de tracé à afficher. Un mod qui remplace un circuit du jeu garde le nom du tracé
 * remplacé (« Nurburgring 24h » / « Lusail International Circuit ») : on montre le mod.
 * Pour l'affichage et les filtres seulement : les clés et les requêtes gardent `track_course`.
 */
export function courseName(track: string, course: string | null | undefined, isMod: (track: string) => boolean = isUnofficialTrack): string {
  return !course || (isMod(track) && !isMod(course)) ? track : course;
}

/** Circuits officiels d'abord, non officiels en fin de liste ; l'ordre reçu est gardé dans chaque part. */
export function unofficialLast<T>(list: T[], nameOf: (x: T) => string, isMod: (track: string) => boolean = isUnofficialTrack): T[] {
  return [...list.filter((x) => !isMod(nameOf(x))), ...list.filter((x) => isMod(nameOf(x)))];
}

// ─── Helpers ────────────────────────────────────────────────────────────────

export function vehicleClassForCar(car: LmuCar): string {
  return `${car.model} ${LMU_CAR_CATEGORY_LABELS[car.category]}`;
}

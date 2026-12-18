/**
 * Données de course de la communauté (D-93) : perte au stand du tracé × classe, conso et
 * usure de chaque voiture, regroupées par le serveur sur les versions du jeu où elles
 * n'ont pas bougé.
 *
 * Troisième niveau seulement : la mesure du joueur d'abord, son historique ensuite, la
 * communauté quand il n'a encore rien. Jamais d'erreur visible : sans réseau ou sans
 * assez de pilotes, on renvoie null et l'app garde son estimation habituelle.
 */
import { community, isTauri, queries, type CommunityRoute } from "@/lib/api";
import { matchCombo, type ComboRef } from "@/lib/briefing";
import { carModelOf, sameCourse } from "@/lib/engineer/trackRecall";

export interface CommunityFigure {
  value: number;
  samples: number;
  drivers: number;
  from: string;
  to: string;
}

export interface CommunityCar {
  car: string;
  /** Carburant par tour, en fraction du réservoir, en x1. */
  fuel_per_lap: CommunityFigure | null;
  /** Énergie virtuelle par tour (fraction), en x1. */
  energy_per_lap?: CommunityFigure | null;
  /** Usure par tour du pneu le plus sollicité (%), en x1, par gomme. */
  wear: ({ compound: string } & CommunityFigure)[];
}

export interface CommunityRace {
  version: string | null;
  pit_loss: CommunityFigure | null;
  /** Temps de voie seul, sans l'arrêt (s). */
  pit_lane?: CommunityFigure | null;
  /** Coût de chauffe des pneus après un arrêt (s). */
  warmup?: CommunityFigure | null;
  cars: CommunityCar[];
}

type Get = <T>(route: CommunityRoute, q?: Record<string, string | number>) => Promise<T | null>;

/**
 * Le direct n'écrit ni le tracé ni la classe comme les résultats (« LMGT3 » / « GT3 ») : on
 * passe par la liste des combos du serveur, comme les paliers de l'ingénieur.
 */
export async function loadCommunityRace(course: string, cls: string, get: Get): Promise<CommunityRace | null> {
  const pub = await get<{ combos: ComboRef[] }>("combos");
  // Même tracé exactement : la conso d'une variante du circuit serait fausse.
  const c = pub ? matchCombo(pub.combos.filter((x) => sameCourse(course, x)), course, cls) : null;
  if (!c) return null;
  const r = await get<CommunityRace>("combos/race", { course: c.track_course, class: c.car_class });
  return r && Array.isArray(r.cars) ? r : null;
}

/** Une lecture par tracé × classe et par lancement de l'app (les chiffres bougent peu). */
const cache = new Map<string, Promise<CommunityRace | null>>();
const resolved = new Map<string, CommunityRace | null>();
let liveries: Promise<{ car: string; livery: string }[]> | null = null;

const keyOf = (course: string, cls: string) => `${course.trim().toLowerCase()}::${cls}`;

export function communityRace(course: string, cls: string, get: Get = community.get): Promise<CommunityRace | null> {
  if (!course || !cls || !isTauri()) return Promise.resolve(null);
  const k = keyOf(course, cls);
  let p = cache.get(k);
  if (!p) {
    // Échec réseau : null gardé jusqu'au prochain lancement (l'usure est relue à chaque tour,
    // on n'insiste pas en pleine course). Hors ligne, l'app marche sans.
    p = loadCommunityRace(course, cls, get).catch(() => null);
    cache.set(k, p);
    void p.then((r) => resolved.set(k, r));
  }
  return p;
}

/** Ce qui est déjà en mémoire (sans attendre) ; lance la lecture sinon. */
export function communityRaceSync(course: string, cls: string): CommunityRace | null {
  const k = keyOf(course, cls);
  if (!resolved.has(k)) void communityRace(course, cls);
  return resolved.get(k) ?? null;
}

/** Perte au stand et temps de voie de la communauté sur ce tracé × classe (s). */
export async function communityPitLoss(course: string, cls: string): Promise<{ total: number | null; lane: number | null }> {
  const r = await communityRace(course, cls);
  return { total: r?.pit_loss?.value ?? null, lane: r?.pit_lane?.value ?? null };
}

/**
 * Voiture de la communauté pour la voiture du direct. Le jeu ne donne que la livrée : on
 * passe par les livrées déjà roulées par le joueur, sinon par le nom du modèle. Un doute
 * rend null (mieux vaut rien qu'une autre voiture).
 */
export function pickCommunityCar(r: CommunityRace | null, vehicleName: string, own: { car: string; livery: string }[] = []): CommunityCar | null {
  if (!r?.cars.length || !vehicleName) return null;
  const names = new Set(r.cars.map((c) => c.car));
  const model = carModelOf(vehicleName, own.filter((b) => names.has(b.car))) ?? modelInName(vehicleName, [...names]);
  return model ? r.cars.find((c) => c.car === model) ?? null : null;
}

const words = (s: string) => ` ${s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/**
 * Modèle cité dans le nom de la voiture. Plusieurs : le plus précis s'il contient tous
 * les autres (« BMW M4 LMGT3 Evo » plutôt que « BMW M4 LMGT3 ») ; sinon null.
 */
function modelInName(vehicleName: string, models: string[]): string | null {
  const live = words(vehicleName.replace(/:[a-z0-9]+\s*$/i, ""));
  const hits = models.filter((m) => words(m).trim() && live.includes(words(m)));
  if (!hits.length) return null;
  const longest = hits.reduce((a, b) => (words(b).length > words(a).length ? b : a));
  return hits.every((h) => words(longest).includes(words(h))) ? longest : null;
}

/** Livrées déjà roulées par le joueur (pour reconnaître sa voiture). Une lecture. */
export function ownLiveries(): Promise<{ car: string; livery: string }[]> {
  liveries ??= queries
    .getBestLaps()
    .then((rows) => rows.map((b) => ({ car: b.car, livery: b.livery })))
    .catch(() => []);
  return liveries;
}

let liveriesNow: { car: string; livery: string }[] = [];

/** Usure de la communauté pour cette gomme (%/tour, x1), ou null. */
export function wearFor(car: CommunityCar | null, compound: string | null | undefined): number | null {
  if (!car || !compound) return null;
  const c = compound.trim().toLowerCase();
  const hit = car.wear.find((w) => w.compound.toLowerCase() === c) ?? car.wear.find((w) => c.includes(w.compound.toLowerCase()));
  return hit?.value ?? null;
}

/** Chiffres de la communauté pour la voiture du direct (sans attendre), ou null. */
export function communityCarSync(course: string, cls: string, vehicleName: string): CommunityCar | null {
  if (!liveries && isTauri()) void ownLiveries().then((l) => (liveriesNow = l));
  return pickCommunityCar(communityRaceSync(course, cls), vehicleName, liveriesNow);
}

/** Vide le cache (tests). */
export function resetCommunityRace(): void {
  cache.clear();
  resolved.clear();
  liveries = null;
  liveriesNow = [];
}

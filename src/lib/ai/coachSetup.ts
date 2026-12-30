/**
 * Setup complet demandé au Coach IA (« fais-moi un setup complet pour Spa en BMW
 * GT3, débutant, très stable »).
 *
 * Le modèle n'écrit PAS le fichier : un petit modèle local inventerait des
 * valeurs hors plage ou un format que le jeu refuse. L'app le prépare elle-même,
 * comme l'onglet « Profils » de la fiche setup (même doctrine, mêmes butées) :
 * 1. elle repère la demande, la voiture, le circuit et le profil dans la question ;
 * 2. elle part de la BASE NEUTRE du jeu pour cette voiture : le setup « Balanced »
 *    que le jeu fournit (`GT3_M4_Balanced_Spa`), gardé par l'app quand il est
 *    chargé (`useNeutralSetupCapture`) ou sauvé tel quel par le pilote. Jamais une
 *    configuration du pilote, déjà réglée pour un usage précis. Celle du circuit
 *    demandé **uniquement** (jamais celle d'un autre circuit) ; elle porte le
 *    format, les réglages présents et leurs crans ;
 * 3. elle déplace un ensemble cohérent de réglages d'un nombre de crans borné
 *    (0 et index le plus haut connu) ; tout le reste garde la valeur de la base ;
 * 4. elle joint ce plan au contexte : le coach l'explique, sans rien inventer ;
 * 5. une carte sous la réponse montre le setup complet et l'enregistre en un clic
 *    comme NOUVEAU fichier du dossier du circuit (jamais d'écrasement).
 * Sans base neutre de cette voiture, l'app le dit et donne l'alternative :
 * charger une fois le setup « Balanced » du jeu au garage, l'app le garde.
 */

import { garageBoundsFor } from "@/lib/setupBounds";
import { neutralSetups, setups as setupsApi, type NeutralBase, type RestSettingBound, type SetupEntry, type SvmFile } from "@/lib/api";
import { getLmuCars, getLmuCircuits, getLmuTrackFolders, isInnovativeClass, isNascarCar, mentionsNascar, mergeTrackFolders } from "@/lib/staticData";
import { learnableEntries, learnForCar, svmOfEntry, type NotchTable } from "@/lib/setupNotches";
import { planProfile, profileForStyle, profilePatches, whyDir, type PlannedChange, type SetupProfile } from "@/lib/setupProfiles";
import type { SectionPatch } from "@/lib/setupAssistant";
import { readDriverStyle } from "@/lib/driverStyle";
import { tracksInQuestion } from "@/lib/ai/context/general-context";
import { latinize } from "@/lib/latinize";
import { useAppStore } from "@/stores/app";

/**
 * Minuscules sans accents, ponctuation en espaces, entouré d'espaces (recherche de mots).
 * Cyrillique et « ł » en lettres latines : sans cela une question russe devenait vide (A-10).
 */
function words(s: string): string {
  const n = latinize(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return ` ${n} `;
}

const CYRILLIC = /[а-яё]/i;
const SETUP_WORD =
  /^(setups?|setup(?:u|em|ie|y|ow)|reglages?|config|configuration|reglajes?|abstimmung\w*|assetto|impostazion\w*|acertos?|configurac(?:ao|oes)|afstelling(?:en)?|instellingen|ustawie(?:n|nia|niach|niami))$/;
const COMPLETE_WORD =
  /^(complete?s?|complet[oa]s?|komplett\w*|full|entier|entiere|ganz\w*|intero|vollstandig\w*|volledig\w*|compleet|kompletn\w*|peln[yaeio]\w*)$/;
const BUILD_WORD =
  /^(fai[st]?|fasi|faire|cree[rz]?|genere[rz]?|prepare[rz]?|donne[rz]?|propose[rz]?|construi[st]|construire|ecri[st]|ecrire|make|create|build|generate|give|write|haz|hazme|crea\w*|genera\w*|dame|prepara\w*|erstell\w*|mach|bau|gib|generier\w*|fammi|dammi|scrivi|faz|faca|cria[r]?|crie|gera[r]?|monta|maak|geef|bouw|genereer|schrijf|zrob|stworz|przygotuj|daj|wygeneruj|napisz|zbuduj)$/;
/** Mots russes ramenés en lettres latines : essayés seulement si la question est en cyrillique (« day » = « дай »). */
const SETUP_RU = /^(setap\w*|nastroy(?:k\w*)|nastroek)$/;
const COMPLETE_RU = /^(poln[yoau]\w*|kompletn\w*)$/;
const BUILD_RU = /^(sdelay|sozday|sgeneriruy|podgotov|day|napishi|soberi|sostav)(te)?$/;
/** Avant le mot « setup » : des conseils, pas un fichier. */
const ADVICE_WORD = /^(conse\w*|consej\w*|consigli\w*|advi[cs]e|tips?|tipps?|dicas?|advies|rady|rade|porad\w*|sovet\w*)$/;

/**
 * La question demande-t-elle de FABRIQUER un setup (pas d'en commenter un) ?
 * « setup complet » (dans les 3 mots), ou un verbe de fabrication suivi du mot
 * setup dans les 4 mots (« fais-moi un setup », « crée-moi un réglage »).
 * « Donne-moi des conseils de réglage » ne compte pas (« de » ≠ un setup à fabriquer).
 */
/** Verbes de fabrication de référence, pour reconnaître une faute de frappe (« fiare », « crrer »). */
const BUILD_VERBS = ["faire", "fais", "fait", "creer", "cree", "generer", "genere", "preparer", "prepare", "donner", "donne", "proposer", "propose", "construire", "ecrire", "make", "create", "build", "generate", "give", "write", "hazme", "erstelle", "fammi", "dammi"];

/** Distance d'édition avec transposition (Damerau restreinte), arrêtée au-delà de 1. */
function oneEditAway(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return a === b;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length] <= 1;
}

/**
 * Verbe de fabrication, faute de frappe comprise : une lettre en trop, en moins ou
 * changée pour les mots de 5 lettres et plus ; seulement deux lettres inversées pour
 * les mots de 4 (sinon « mais » passerait pour « fais »).
 */
function isBuildWord(x: string): boolean {
  if (BUILD_WORD.test(x)) return true;
  if (x.length < 4) return false;
  return BUILD_VERBS.some((v) =>
    x.length >= 5 && v.length >= 5 ? oneEditAway(x, v) : x.length === v.length && x !== v && [...x].sort().join("") === [...v].sort().join("") && oneEditAway(x, v),
  );
}

/**
 * Question d'analyse autour du setup (« compare mon setup complet ») : elle parle
 * d'un setup existant, elle n'en demande pas un nouveau. Sans cette exclusion, la
 * seule présence de « complet » déclenchait la fabrication d'un fichier.
 */
const ANALYSIS_WORD =
  /\b(compar\w*|analys\w*|analiz\w*|analis\w*|regard\w*|examin\w*|verifi\w*|differen\w*|diferen\w*|expliqu\w*|explic\w*|montr\w*|mostr\w*|critiqu\w*|avis|review|vergleich\w*|confront\w*|avali\w*|opini\w*|vergelijk\w*|analyseer|bekijk|controleer|verschil\w*|uitleg\w*|beoordeel|mening|porown\w*|przeanalizuj|sprawdz\w*|wyjasn\w*|pokaz\w*|roznic\w*|ocen\w*|sravn\w*|prover\w*|posmotr\w*|obyasn\w*|pokazh\w*|raznits\w*|mneni\w*)/;

export function isSetupBuildRequest(question: string): boolean {
  const w = words(question).trim().split(" ");
  // « set up » en deux mots → « setup ».
  const toks = w.flatMap((x, i) => (x === "set" && w[i + 1] === "up" ? ["setup"] : x === "up" && w[i - 1] === "set" ? [] : [x]));
  const asking = !ANALYSIS_WORD.test(words(question));
  const ru = CYRILLIC.test(question);
  for (let i = 0; i < toks.length; i++) {
    if (!SETUP_WORD.test(toks[i]) && !(ru && SETUP_RU.test(toks[i]))) continue;
    const near = toks.slice(Math.max(0, i - 3), i + 4);
    if (asking && near.some((x) => COMPLETE_WORD.test(x) || (ru && COMPLETE_RU.test(x)))) return true;
    const before = toks.slice(Math.max(0, i - 4), i);
    // Un setup à fabriquer est introduit par un article, pas par « de » / « des » (conseils de réglage).
    if (before.some((x) => ADVICE_WORD.test(x))) continue;
    if (before.some((x) => isBuildWord(x) || (ru && BUILD_RU.test(x))) && !/^(de|des|du|di|del|of|about|sur|zum|zur|do|da|sobre|over|van|po|o|ob)$/.test(toks[i - 1] ?? "")) return true;
  }
  return false;
}

const P_BEGINNER = /\b(debutant\w*|novice\w*|beginner\w*|rookie\w*|principiante\w*|anfanger\w*|anfaenger\w*|einsteiger\w*|neuling\w*|iniciantes?|poczatkujac\w*|novich\w*|nachinayusch\w*)\b/;
const P_QUALIF = /\b(qualif\w*|quali|qualy|hot ?laps?|clasificacion|qualifying|qualifica\w*|classificacao|kwalifi\w*|czasowk\w*|kvalif\w*)\b/;
const P_STABLE =
  /\b(stable\w*|stabilit\w*|stability|estable\w*|estabilidad|stabil\w*|safe|tolerant\w*|facile|easy|sicher\w*|sicura|seguro|segura|estave(?:l|is)|stabiel\w*|veilig\w*|makkelijk\w*|bezpieczn\w*|latw\w*|bezopasn\w*|nadezhn\w*|legk\w*)\b/;
/**
 * « Sûr », « sûre » : avec l'accent, ou sans lui derrière « très / plus / assez » en fin de groupe.
 * « Sur » seul est la préposition : « pour la course sur Monza » donnait un setup stable (A-9).
 */
const SAFE_FR = /(?<!\p{L})(?<!bien\s)s[ûÛ]re?s?(?!\p{L})/iu;
const SAFE_FR_PLAIN = / (tres|plus|assez|super) sure?s? (?=$|et |mais |pour |en |au )/;
const P_AGGRESSIVE = /\b(agressi\w*|aggressi\w*|agresiv\w*|agresywn\w*|agressief|pointu\w*|incisi\w*|sharp|spitz\w*)\b/;
const P_RACE = /\b(course|race|racing|carrera|rennen|gara|endurance|long run|relais|stint\w*|langstrecke\w*|corrida|wedstrijd\w*|wyscig\w*|gonk\w*|gonoch\w*)\b/;
const P_WET = /\b(pluie|mouille\w*|humide|wet|rain\w*|lluvia|mojad\w*|regen\w*|nass\w*|pioggia|bagnat\w*|chuva|molhad\w*|deszcz\w*|mokr\w*|dozhd\w*)\b/;

/**
 * Profil demandé : Débutant l'emporte (c'est déjà le plus stable), puis Qualif,
 * Stable, Course ; rien de cité = `null` (profil du style déclaré). Pluie à part.
 */
export function profileFromQuestion(question: string): { profile: SetupProfile | null; wet: boolean } {
  const q = words(question);
  const profile: SetupProfile | null = P_BEGINNER.test(q)
    ? "beginner"
    : P_QUALIF.test(q)
      ? "qualif"
      : P_AGGRESSIVE.test(q)
        ? "aggressive"
        : P_STABLE.test(q) || SAFE_FR.test(question.normalize("NFC")) || SAFE_FR_PLAIN.test(q)
        ? "stable"
        : P_RACE.test(q)
          ? "race"
          : null;
  return { profile, wet: P_WET.test(q) };
}

/** Mots de classe tels qu'un pilote les dit, rapprochés de la classe du jeu. */
function classTokens(carClass: string): string[] {
  const c = carClass.toLowerCase().replace(/[^a-z0-9]/g, "");
  const out = new Set<string>([c]);
  if (c.includes("gt3")) out.add("gt3");
  if (c.includes("gte")) out.add("gte");
  if (/hyper|lmh|lmdh/.test(c)) ["hypercar", "hyper", "lmh", "lmdh"].forEach((x) => out.add(x));
  if (c.includes("lmp2")) {
    out.add("lmp2");
    out.add(c.includes("elms") ? "elms" : "wec");
  }
  if (c.includes("lmp3")) out.add("lmp3");
  if (isInnovativeClass(carClass)) out.add("innovative");
  return [...out];
}

/**
 * Voiture citée dans la question parmi des candidats `{car, carClass}` : au
 * moins un mot du NOM doit y être (« bmw »), la classe départage (« gt3 » :
 * la M4, pas l'hypercar). Ex æquo sans départage = `null` (on demandera).
 */
export function matchCar(question: string, cars: { car: string; carClass: string }[]): { car: string; carClass: string } | null {
  const q = words(question);
  const qWords = q.trim().split(" ");
  // « la NASCAR » = la Camaro (un nom de voiture), jamais toute la classe Innovative.
  const nascar = mentionsNascar(question);
  let best: { car: string; carClass: string; score: number } | null = null;
  let tie = false;
  for (const c of cars) {
    const nameHits = words(c.car)
      .trim()
      .split(" ")
      .filter((w) => w.length >= 2 && !/^\d+$/.test(w) && q.includes(` ${w} `)).length +
      (nascar && isNascarCar(c.car) ? 1 : 0);
    if (!nameHits) continue;
    // Chaque mot de classe cité compte : « lmp2 elms » départage les deux LMP2 (même nom de voiture).
    // Faute de frappe tolérée sur les mots de classe longs (« huypercar »).
    const classHit = classTokens(c.carClass).filter((w) => w && (q.includes(` ${w} `) || (w.length >= 5 && qWords.some((x) => x.length >= 5 && oneEditAway(x, w))))).length;
    const score = nameHits * 2 + classHit;
    if (!best || score > best.score) {
      best = { ...c, score };
      tie = false;
    } else if (score === best.score && !(sameCar(best.car, c.car) && classKey(best.carClass) === classKey(c.carClass))) tie = true;
  }
  return best && !tie ? { car: best.car, carClass: best.carClass } : null;
}

/**
 * Nom d'un setup neutre fourni par le jeu : `<CLASSE>_<VOITURE…>_Balanced_<Circuit>`,
 * sans suffixe de pilote (`…_Balanced_Monza_v2`, `… copie`). Comme `is_game_neutral_name` (Rust).
 */
export function isGameNeutralName(name: string): boolean {
  const parts = name.trim().replace(/\.svm$/i, "").split("_");
  // Avant-dernier mot : « Balanced » (GT3, GTE, Hypercar) ou le kit aéro seul, « HDF » /
  // « LDF » (LMP2 : `LMP2_Oreca07ELMS_HDF_LongBeach`, constaté dans le jeu).
  const i = parts.length - 2;
  return i >= 2 && /^(Balanced|[A-Z]DF)$/.test(parts[i]) && parts.every((x) => /^[A-Za-z0-9]+$/.test(x));
}

/** Base neutre retenue : un fichier du jeu sauvé tel quel, ou une base gardée par l'app. */
export interface CoachBase {
  kind: "file" | "captured";
  /** Nom du setup du jeu, sans `.svm`. */
  name: string;
  /** Dossier du circuit de la base. */
  circuit: string;
  /** Fichier en base (`kind: "file"`). */
  entry?: SetupEntry;
}

/**
 * Bases neutres de cette voiture, la meilleure d'abord : celle du circuit demandé,
 * puis la plus récente ailleurs. Pur (les listes sont déjà lues).
 */
export function neutralCandidates(
  car: string,
  circuit: string | null,
  entries: (Pick<SetupEntry, "car" | "circuit" | "name" | "updated_at"> & { content_json?: string | null })[],
  captured: Pick<NeutralBase, "car" | "circuit" | "name" | "captured_at" | "car_class">[],
  carClass?: string | null,
): { kind: "file" | "captured"; index: number; circuit: string; name: string; at: string }[] {
  // Même nom de voiture pour les deux LMP2 (WEC / ELMS) : jamais la base de l'autre version.
  const spec = carSpec(carClass);
  const fileSpec = (e: (typeof entries)[number]) => carSpec(svmOfEntry({ content_json: e.content_json ?? null })?.header.vehicle_class);
  const all = [
    ...entries.map((e, index) => ({ kind: "file" as const, index, circuit: e.circuit, name: e.name.replace(/\.svm$/i, ""), at: e.updated_at, car: e.car, spec: fileSpec(e) })),
    ...captured.map((b, index) => ({ kind: "captured" as const, index, circuit: b.circuit, name: b.name, at: b.captured_at, car: b.car, spec: carSpec(b.car_class) })),
  ].filter((x) => sameCar(x.car, car) && isGameNeutralName(x.name) && (!spec || !x.spec || x.spec === spec));
  const here = (x: { circuit: string }) => (circuit != null && x.circuit.toLowerCase() === circuit.toLowerCase() ? 1 : 0);
  return all.sort((a, b) => here(b) - here(a) || b.at.localeCompare(a.at)).map(({ car: _c, spec: _s, ...x }) => x);
}

/**
 * Version d'une voiture qui partage son nom avec une autre : LMP2 WEC (bridée,
 * faible appui) ou LMP2 ELMS (fort appui). `null` pour les autres classes.
 * Accepte une classe (« LMP2_ELMS ») ou un `VehicleClassSetting` complet.
 */
export function carSpec(carClass: string | null | undefined): "lmp2-elms" | "lmp2-wec" | null {
  const c = (carClass ?? "").toLowerCase();
  if (!c.includes("lmp2")) return null;
  return c.includes("elms") ? "lmp2-elms" : "lmp2-wec";
}

/** Catégories proposées à la validation (une par version de LMP2). */
export const COACH_CLASSES = ["Hypercar", "LMP2_WEC", "LMP2_ELMS", "LMP3", "GT3", "GTE", "Innovative"] as const;
export type CoachClass = (typeof COACH_CLASSES)[number];

/** Catégorie normalisée d'une classe (« LMGT3 », « hyper », « LMP2 ELMS »…), `null` si inconnue. */
export function classKey(carClass: string | null | undefined): CoachClass | null {
  if (isInnovativeClass(carClass)) return "Innovative";
  const c = (carClass ?? "").toLowerCase();
  if (/hyper|lmh|lmdh/.test(c)) return "Hypercar";
  if (c.includes("lmp2")) return c.includes("elms") ? "LMP2_ELMS" : "LMP2_WEC";
  if (c.includes("lmp3")) return "LMP3";
  if (c.includes("gte")) return "GTE";
  if (c.includes("gt3")) return "GT3";
  return null;
}

const CAR_NOISE = new Set(["lmgt3", "gt3", "gte", "lmh", "lmdh", "hypercar", "hyper", "lmp2", "lmp3", "elms", "wec", "nascar", "g56", "innovative"]);
const carWords = (s: string) =>
  words(s)
    .trim()
    .split(" ")
    .filter((w) => w && !CAR_NOISE.has(w));

/**
 * Même voiture sous deux noms : celui du catalogue (« BMW M Hybrid V8 », « Oreca 07 Gibson »)
 * et celui tiré des fichiers du jeu (« BMW M Hybrid », « Oreca 07 ») — les mots de l'un
 * sont tous dans l'autre (mots de classe ignorés).
 */
export function sameCar(a: string, b: string): boolean {
  const x = carWords(a);
  const y = carWords(b);
  if (!x.length || !y.length) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.every((w) => long.includes(w));
}

export interface CoachSetupChoices {
  cars: { car: string; carClass: CoachClass }[];
  circuits: string[];
}

/** Listes de la validation (catégorie → voiture, circuit) : catalogue du jeu + voitures des fichiers. */
export async function coachSetupChoices(): Promise<CoachSetupChoices> {
  const lmuPath = useAppStore.getState().lmuPath;
  const [groups, catalog, catalogCircuits, captured, folders, knownFolders] = await Promise.all([
    setupsApi.list().catch(() => []),
    getLmuCars().catch(() => []),
    getLmuCircuits().catch(() => [] as string[]),
    neutralSetups.list().catch(() => [] as NeutralBase[]),
    lmuPath ? setupsApi.trackFolders(lmuPath).catch(() => [] as string[]) : Promise.resolve([] as string[]),
    getLmuTrackFolders().catch(() => [] as string[]),
  ]);
  // Dossiers de circuits du jeu (là où le setup sera écrit), connus ou présents ; sinon le catalogue.
  const known = mergeTrackFolders(knownFolders, folders);
  const gameCircuits = known.length ? known : catalogCircuits;
  const cars: CoachSetupChoices["cars"] = [];
  for (const c of catalog) {
    // Le catalogue n'a qu'une LMP2 : elle existe en version WEC et ELMS.
    const keys: CoachClass[] = c.category === "lmp2" ? ["LMP2_WEC", "LMP2_ELMS"] : [classKey(c.category) ?? "GT3"];
    for (const k of keys) cars.push({ car: c.model, carClass: k });
  }
  for (const g of groups) {
    const k = classKey(g.car_class);
    if (k && !cars.some((c) => c.carClass === k && sameCar(c.car, g.car))) cars.push({ car: g.car, carClass: k });
  }
  const circuits = [...new Set([...gameCircuits, ...groups.flatMap((g) => g.tracks.map((t) => t.name)), ...captured.map((b) => b.circuit)])].sort((a, b) =>
    a.localeCompare(b),
  );
  return { cars, circuits };
}

export interface CoachSetupDraft {
  /** `ok` = setup prêt ; sinon la raison pour laquelle l'app ne peut pas le fabriquer. */
  status: "ok" | "noCar" | "noTrack" | "noBase";
  question: string;
  car: string | null;
  carClass: string | null;
  /** Dossier circuit du jeu (`Settings/<circuit>`). */
  circuit: string | null;
  profile: SetupProfile;
  /** Le profil a été cité dans la question (sinon : celui du style déclaré). */
  profileAsked: boolean;
  wet: boolean;
  base: CoachBase | null;
  baseSvm: SvmFile | null;
  bounds: RestSettingBound[] | null;
  table: NotchTable | undefined;
  /** Noms déjà pris dans le dossier du circuit cible (pas d'écrasement). */
  taken: string[];
}

export interface CoachSetupFallback {
  /** Voiture / circuit de la séance affichée (page d'une séance), si la question ne les cite pas. */
  car?: string;
  track?: string;
  /** Combo validé dans la carte : remplace ce que la question laisse deviner. */
  forced?: { car: string; carClass: string; circuit: string | null };
}

/** Dernière relecture du dossier des setups (promesse partagée quelques secondes). */
let scanCache: { at: number; groups: Promise<Awaited<ReturnType<typeof setupsApi.list>>> } | null = null;
const SCAN_TTL_MS = 5_000;

/**
 * Setups du jeu relus sur le disque : un préréglage « LM » sauvegardé au garage
 * pendant que l'app tourne n'est dans la base qu'après un scan (jusqu'ici fait
 * seulement à l'ouverture de la page Setups). Repli sur la liste en base.
 */
async function freshSetupGroups() {
  const now = Date.now();
  if (scanCache && now - scanCache.at < SCAN_TTL_MS) return scanCache.groups;
  const lmuPath = useAppStore.getState().lmuPath;
  const groups = (lmuPath ? setupsApi.scan(lmuPath) : Promise.reject(new Error("no lmuPath")))
    .catch(() => setupsApi.list())
    .catch(() => []);
  scanCache = { at: now, groups };
  return groups;
}

/**
 * Prépare le setup demandé (`null` si la question n'en demande pas). Ne jette
 * pas : une source indisponible donne un brouillon avec sa raison.
 */
export async function prepareCoachSetup(question: string, fallback: CoachSetupFallback = {}): Promise<CoachSetupDraft | null> {
  const forced = fallback.forced;
  if (!forced && !isSetupBuildRequest(question)) return null;
  const asked = profileFromQuestion(question);
  const style = await readDriverStyle().catch(() => "" as const);
  const draft: CoachSetupDraft = {
    status: "noCar",
    question,
    car: null,
    carClass: null,
    circuit: null,
    profile: asked.profile ?? profileForStyle(style),
    profileAsked: asked.profile != null,
    wet: asked.wet,
    base: null,
    baseSvm: null,
    bounds: null,
    table: undefined,
    taken: [],
  };

  const groups = await freshSetupGroups();
  const catalog = await getLmuCars().catch(() => []);
  // Voitures qui ont un fichier d'abord (base possible), puis le catalogue du jeu (pour la nommer).
  const known = [
    ...groups.map((g) => ({ car: g.car, carClass: g.car_class })),
    ...catalog.map((c) => ({ car: c.model, carClass: c.category })),
  ];
  const matched = forced
    ? { car: forced.car, carClass: forced.carClass }
    : (matchCar(question, groups.map((g) => ({ car: g.car, carClass: g.car_class })))
      ?? matchCar(question, known)
      ?? (fallback.car ? matchCar(fallback.car, known) : null));
  if (!matched) return draft;
  draft.car = matched.car;
  draft.carClass = matched.carClass;
  // Nom de la voiture dans les fichiers du jeu (le catalogue dit « BMW M Hybrid V8 », les fichiers « BMW M Hybrid »).
  const fileCar = groups.find((g) => sameCar(g.car, matched.car) && classKey(g.car_class) === classKey(matched.carClass))?.car ?? matched.car;
  const car = { car: fileCar, carClass: matched.carClass };

  const entries = (await setupsApi.entries(car.car).catch(() => [] as SetupEntry[])).filter((e) => svmOfEntry(e));
  const captured = await neutralSetups.list().catch(() => [] as NeutralBase[]);
  const circuits = [
    ...new Set([
      ...groups.flatMap((g) => g.tracks.map((t) => t.name)),
      ...captured.map((b) => b.circuit),
      ...(await getLmuCircuits().catch(() => [])),
    ]),
  ];
  const cited = tracksInQuestion(question, circuits);
  const fromFallback = !cited.length && fallback.track ? tracksInQuestion(fallback.track, circuits) : [];
  const candidates = cited.length ? cited : fromFallback;
  // Plusieurs dossiers pour un même circuit : celui où cette voiture a une base neutre.
  const hasBase = (c: string) => neutralCandidates(car.car, c, entries, captured, car.carClass).some((x) => x.circuit === c);
  const circuit = forced ? forced.circuit : (candidates.find(hasBase) ?? candidates[0] ?? null);
  draft.circuit = circuit;

  if (!circuit) {
    draft.status = "noTrack";
    return draft;
  }
  // Base : le préréglage neutre du jeu pour CE combo (voiture + circuit demandés), jamais une
  // config du pilote ni la base d'un autre circuit (décision du mainteneur, 2026-12-07).
  const best = neutralCandidates(car.car, circuit, entries, captured, car.carClass).find(
    (x) => x.circuit.toLowerCase() === circuit.toLowerCase(),
  );
  if (!best) {
    draft.status = "noBase";
    return draft;
  }
  if (best.kind === "file") {
    const entry = entries[best.index];
    draft.base = { kind: "file", name: best.name, circuit: entry.circuit, entry };
    draft.baseSvm = await setupsApi.getContent(entry.id).catch(() => svmOfEntry(entry));
  } else {
    const b = captured[best.index];
    draft.base = { kind: "captured", name: b.name, circuit: b.circuit };
    draft.baseSvm = b.svm;
  }
  if (!draft.baseSvm) {
    draft.status = "noBase";
    return draft;
  }
  draft.bounds = await garageBoundsFor(car.car, draft.baseSvm).catch(() => null);
  draft.table = await learnForCar(
    draft.baseSvm,
    learnableEntries(entries).map(svmOfEntry),
    draft.bounds,
    true,
  ).catch(() => undefined);
  const inTarget = await setupsApi.entries(null, circuit).catch(() => [] as SetupEntry[]);
  draft.taken = inTarget.map((e) => e.name);
  draft.status = "ok";
  return draft;
}

/**
 * La base neutre de ce combo est-elle disponible (préréglage « LM » du jeu pour cette
 * voiture sur CE circuit, fichier sauvé tel quel ou base gardée par l'app) ? Même
 * recherche que `prepareCoachSetup`, sans préparer le setup : sert à ne pas envoyer
 * au coach une demande qu'il ne pourrait pas satisfaire (fenêtre « Nouveau setup »).
 */
export async function hasNeutralBase(car: string, carClass: string, circuit: string): Promise<boolean> {
  const groups = await freshSetupGroups();
  const fileCar = groups.find((g) => sameCar(g.car, car) && classKey(g.car_class) === classKey(carClass))?.car ?? car;
  const entries = (await setupsApi.entries(fileCar).catch(() => [] as SetupEntry[])).filter((e) => svmOfEntry(e));
  const captured = await neutralSetups.list().catch(() => [] as NeutralBase[]);
  return neutralCandidates(fileCar, circuit, entries, captured, carClass).some((x) => x.circuit.toLowerCase() === circuit.toLowerCase());
}

/**
 * Circuits (dossiers, en minuscules) où la voiture a déjà son préréglage neutre « LM » :
 * même recherche que `hasNeutralBase`, pour tous les circuits d'un coup (liste de la
 * fenêtre « Nouveau setup »).
 */
export async function neutralBaseCircuits(car: string, carClass: string): Promise<Set<string>> {
  const groups = await freshSetupGroups();
  const fileCar = groups.find((g) => sameCar(g.car, car) && classKey(g.car_class) === classKey(carClass))?.car ?? car;
  const entries = (await setupsApi.entries(fileCar).catch(() => [] as SetupEntry[])).filter((e) => svmOfEntry(e));
  const captured = await neutralSetups.list().catch(() => [] as NeutralBase[]);
  return new Set(neutralCandidates(fileCar, null, entries, captured, carClass).map((x) => x.circuit.toLowerCase()));
}

/** Plan du brouillon pour un profil donné (bornes et table du brouillon). */
export function draftPlan(d: CoachSetupDraft, profile = d.profile, wet = d.wet): PlannedChange[] {
  return d.baseSvm ? planProfile(d.baseSvm, profile, wet, d.bounds, d.table, { circuit: d.circuit }) : [];
}

/** Sections à écrire pour un plan (crans réellement appliqués). */
export function draftPatches(plan: PlannedChange[]): SectionPatch[] {
  return profilePatches(plan);
}

/** Libellés utiles au texte du contexte (dans la langue de l'app). */
export interface CoachSetupLabels {
  profile: (p: SetupProfile) => string;
  profileDesc: (p: SetupProfile) => string;
  lever: (l: PlannedChange["lever"]) => string;
  why: (l: PlannedChange["lever"], up: boolean) => string;
  /** Adaptation à la voiture ou au circuit (facultatif). */
  note?: (n: NonNullable<PlannedChange["note"]>) => string;
}

/**
 * Bloc de contexte (en anglais, comme le reste) : ce que l'app a préparé, ou
 * pourquoi elle ne peut pas, et ce que le coach doit en dire.
 */
export function coachSetupContext(d: CoachSetupDraft, labels: CoachSetupLabels): string {
  const head = "## Complete setup requested — prepared by the app";
  const carTxt = d.car ? `${d.car}${d.carClass ? ` (${d.carClass})` : ""}` : "?";
  if (d.status === "noCar") {
    return [
      head,
      "The driver asked for a complete setup, but no car of the game matches the question.",
      "Answer in one or two short sentences, nothing else: ask which car (model and class, e.g. \"BMW M4 GT3\" or \"BMW M Hybrid Hypercar\"; for the LMP2, WEC or ELMS). Say that the app will then prepare a complete setup file from the game's neutral \"LM\" preset, to save in the game in one click.",
      "Do NOT give any setting change, direction or value meanwhile, and do NOT mention any setup file or other track.",
    ].join("\n");
  }
  if (d.status === "noBase") {
    return [
      head,
      `Car: ${carTxt}${d.circuit ? ` · Track: ${d.circuit}` : ""}.`,
      "The app has NO neutral base for this car yet. It builds a setup only from the game's own neutral \"Balanced\" setup of the car (never from one of the driver's setups, already tuned for a given use), and never invents a setup file from scratch: the file format, the settings present and their ranges come from the game's file.",
      "Answer in two or three short sentences, nothing else: say that the app has no neutral base for this car on this track yet, then how to get it: in LMU, on this track, open the garage with this car, load the game's \"LM\" preset (Available presets → LM) and either save it as is, or simply leave the pits once with the app open (nothing to save then: the app keeps a copy by itself); then ask again and the app will prepare the complete setup. No laps, telemetry or other data are needed.",
      "Do NOT give any setting change, direction or value, do NOT mention any other track, car or setup file (even one listed elsewhere in this context), and never suggest starting from one of the driver's own setups.",
    ].join("\n");
  }
  if (d.status === "noTrack") {
    return [
      head,
      `Car: ${carTxt}. No track of the game matches the question.`,
      "Answer in one or two short sentences, nothing else: ask which track. Say that the app will then prepare a complete setup file to save in the game in one click. Do NOT give any setting change or value meanwhile.",
    ].join("\n");
  }
  const plan = draftPlan(d);
  const moved = plan.filter((c) => c.applied !== 0);
  const lines = moved.map((c) => {
    const v = c.values[0];
    const after = Math.max(0, v.index + c.applied);
    const limited = c.applied !== c.wanted ? ` (limited by the car's range, ${Math.abs(c.wanted)} wanted)` : "";
    return `- ${labels.lever(c.lever)}: index ${v.index} → ${after} (${c.applied > 0 ? "+" : ""}${c.applied})${limited} — ${labels.why(c.lever, whyDir(c) === "up")}${c.note && labels.note ? ` (${labels.note(c.note)})` : ""}`;
  });
  const capped = plan.filter((c) => c.applied === 0).map((c) => labels.lever(c.lever));
  return [
    head,
    "The app — not you — builds the setup file. It starts from the game's own neutral \"Balanced\" setup of this car (not from one of the driver's setups) and moves a coherent set of settings by a bounded number of clicks, never past the car's known range (game index 0 to the highest known one). Every other setting keeps the neutral base's value (dampers, pressures, gearing, electronics not listed below).",
    `Car: ${carTxt} · Track: ${d.circuit}${d.wet ? " · Wet" : ""}`,
    // Toujours le circuit demandé : la sélection de la base le garantit (aucune
    // base d'un autre circuit n'est retenue, décision du 2026-12-07).
    `Neutral base: the game's "${d.base?.name}" setup (made by the game for this track)`,
    `Profile: ${labels.profile(d.profile)} — ${labels.profileDesc(d.profile)}${d.profileAsked ? "" : " (chosen from the driver's declared style: no profile named in the question)"}`,
    moved.length ? "Changes from the base (game index, before → after):" : "No change possible: every setting of the profile is already at the end of its range on the neutral base.",
    ...lines,
    capped.length ? `Already at the end of their range, unchanged: ${capped.join(", ")}.` : "",
    d.profile === "race" || d.profile === "qualif"
      ? `Once saved, the card also offers to create the ${d.profile === "race" ? "qualifying" : "race"} version from the same base in one click: mention it in one short sentence.`
      : "",
    "In your answer: say in one sentence what this setup is (car, track, profile, built from the game's neutral Balanced setup), then explain each change above in plain words, using only these changes; never invent other values, pressures or damper numbers. Say that the full setup is shown under your answer and that the button there saves it as a new file in the game (nothing is overwritten); then what to adjust first if the car is still not stable enough. Do not say you lack session data: none is needed for this.",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Rappel joint aux questions qui suivent une demande de setup restée en attente
 * (« tu ne peux pas le faire pour moi ? ») : ce que l'app sait faire et ce qui
 * manque, pour que le modèle n'invente ni réglages ni incapacité.
 */
export function coachSetupPendingNote(d: CoachSetupDraft): string {
  const what =
    d.status === "noBase"
      ? `the game's neutral "LM" preset of the ${d.car ?? "car"} on ${d.circuit ?? "this track"} is missing`
      : d.status === "noTrack"
        ? "the track is not chosen yet"
        : "the car is not chosen yet";
  return [
    "## Complete setup still pending — app status",
    `The app CAN create the complete setup file and save it in the game in one click (card under the previous answer, button "Create the setup"), but ${what}.`,
    "Neither you nor the app can load a preset in the game for the driver: in LMU, the driver opens the garage on that track with that car, loads the \"LM\" preset (Available presets → LM), then saves it as is or leaves the pits once with the app open, and clicks \"Create the setup\" in the card. In the card the driver can also check or change the category, car, track, setup type and wet option.",
    "Answer the driver's message in two or three short sentences with exactly this. Do NOT say you cannot create setup files, do NOT give any setting change, direction or value, and do NOT mention any other track, car or setup file.",
  ].join("\n");
}

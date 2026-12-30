/**
 * Référence de freinage par circuit pour le Coach IA.
 *
 * S'appuie sur `braking-guide-data.ts` (guide ApexPoints, freinages idéaux par
 * circuit × classe). Fournit le matching circuit/classe et la construction
 * d'une section de contexte compacte injectée dans le prompt du coach — au même
 * titre que la référence « alien » ohne_speed et la mémoire longitudinale.
 *
 * C'est une référence *macro* (repères de freinage génériques), à confronter au
 * pilotage réel ; ce n'est pas une vérité absolue (voiture/setup/conditions).
 */

import { BRAKING_GUIDE } from "./braking-guide-data";
import { isInnovativeClass, mentionsNascar } from "@/lib/staticData";
import { officialCornerGroups, officialNumberForName } from "./corner-numbering";

/**
 * Mots-clés de reconnaissance circuit → id du guide (nom DB ou layout). Un id
 * sans fiche dans `BRAKING_GUIDE` (ex. Sebring, retiré pour tracé erroné) donne
 * une section vide : le mot-clé reste prêt pour une future source fiable.
 */
const TRACK_KEYWORDS: Record<string, string[]> = {
  "le-mans": ["le mans", "sarthe"],
  monza: ["monza"],
  spa: ["spa", "francorchamps"],
  portimao: ["portimao", "algarve"],
  bahrain: ["bahrain", "sakhir"],
  // Nom écrit par le jeu : « Autodromo Enzo e Dino Ferrari » (sans « Imola »).
  imola: ["imola", "dino ferrari"],
  fuji: ["fuji"],
  sebring: ["sebring"],
  "paul-ricard": ["paul ricard", "castellet", "ricard"],
  // Nom écrit par le jeu : « Autodromo Jose Carlos Pace » (sans « Interlagos »).
  interlagos: ["interlagos", "paulo", "carlos pace"],
  "road-atlanta": ["road atlanta", "atlanta"],
  cota: ["cota", "americas", "austin"],
  // US Track Pass — le guide ApexPoints ne couvre pas (encore) ces circuits :
  // Daytona, Laguna Seca et Long Beach ont une référence manuelle approximative
  // (champ `source`) ; les autres restent vides tant que la donnée n'existe pas
  // (on ne fabrique pas de chiffres attribués à ApexPoints).
  daytona: ["daytona"],
  "laguna-seca": ["laguna", "seca"],
  "long-beach": ["long beach", "longbeach"],
  "watkins-glen": ["watkins", "glen"],
  indianapolis: ["indianapolis", "indy"],
};

/** Classe DB → classe du guide (hypercar / lmp2 / gt3). Ordre = priorité. */
const CLASS_RULES: { test: RegExp; id: string; label: string }[] = [
  { test: /hyper|lmh|lmdh|lmp1/i, id: "hypercar", label: "Hypercar" },
  { test: /p2/i, id: "lmp2", label: "LMP2" },
  { test: /gt3|lmgt3|gte|gt/i, id: "gt3", label: "GT3" },
];

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** id du circuit dans le guide, ou null si non couvert. */
export function matchBrakingTrackId(track: string, trackCourse?: string): string | null {
  const hay = norm(`${track ?? ""} ${trackCourse ?? ""}`);
  for (const [id, kws] of Object.entries(TRACK_KEYWORDS)) {
    if (kws.some((k) => hay.includes(k))) return id;
  }
  return null;
}

/** Mots-clés de reconnaissance d'un circuit (nom DB), [] s'il n'est pas connu. */
export function trackKeywords(track: string): string[] {
  const id = matchBrakingTrackId(track);
  return id ? TRACK_KEYWORDS[id] : [];
}

/** Classe du guide correspondant à la classe DB, ou null. */
export function matchBrakingClass(carClass: string): { id: string; label: string } | null {
  for (const r of CLASS_RULES) if (r.test.test(carClass)) return { id: r.id, label: r.label };
  return null;
}

/**
 * LMP3 et Innovative : le guide n'a aucune fiche pour elles. Celle de l'Hypercar leur donnait
 * des points de freinage d'une voiture bien plus rapide (A-14) : on ne donne rien.
 */
export function hasNoBrakingReference(carClass: string): boolean {
  return /p3/i.test(carClass) || isInnovativeClass(carClass) || mentionsNascar(carClass);
}

/**
 * Section de contexte « repères de freinage » pour le combo courant.
 * Renvoie "" si le circuit ou la classe n'est pas couvert par le guide.
 */
export function buildBrakingGuideText(args: {
  track: string;
  trackCourse?: string;
  carClass: string;
  lang?: string;
}): string {
  const { track, trackCourse, carClass, lang } = args;
  const tid = matchBrakingTrackId(track, trackCourse);
  if (!tid || hasNoBrakingReference(carClass)) return "";
  const gt = BRAKING_GUIDE.find((x) => x.id === tid);
  if (!gt) return "";

  const cls = matchBrakingClass(carClass);
  const clsId = cls?.id ?? "hypercar";
  const fr = (lang ?? "").slice(0, 2).toLowerCase() === "fr";

  const lines: string[] = [];
  // Classe inconnue : on montre la référence Hypercar, mais en le disant (sinon
  // l'IA prendrait ces chiffres pour ceux de la voiture du pilote).
  // GTE : fiche GT3 faute de mieux, mais sans ABS (audit 2026-12-22, C-08).
  const label = /gte/i.test(carClass)
    ? "GT3 values — the driver's GTE has NO ABS, expect different braking markers"
    : cls ? cls.label : "Hypercar values — the driver's class is unknown, use them only as a rough order";
  lines.push(`## Ideal braking reference — ${gt.name} (${label}) [source: ${gt.source ?? "ApexPoints"}]`);
  lines.push(
    "Per-corner reference braking markers (community guide). Compare with the driver's data; this is a generic macro reference, not absolute truth (depends on car/setup/conditions).",
  );
  // Les numéros du guide sont décalés par rapport aux numéros officiels : on ne
  // les écrit jamais, on retrouve le numéro officiel par le nom quand c'est sûr.
  lines.push(
    "Corners are named; a number in brackets is the OFFICIAL turn number. The guide's own turn numbers are wrong and are not given.",
  );
  const groups = officialCornerGroups(track, trackCourse ?? "");
  for (const c of gt.corners) {
    const b = c.braking[clsId] ?? c.braking.hypercar ?? Object.values(c.braking)[0];
    if (!b) continue;
    const tip = (fr ? b.tipFr || b.tip : b.tip) ?? "";
    const official = officialNumberForName(c.name, groups);
    const label = official ? `${c.name} (${official})` : c.name;
    lines.push(`- ${label}: ${b.marker}, ${b.speed}, ${b.gear}, ${b.pressure}. ${tip}`);
  }
  return lines.join("\n");
}

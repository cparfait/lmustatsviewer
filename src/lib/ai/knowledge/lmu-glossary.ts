/**
 * Lexique LMU joint aux questions générales (« c'est quoi l'énergie virtuelle ? »), D-138.
 *
 * Un modèle de langue comble un trou avec ce qu'il a le plus lu (Formule 1, autre jeu) : sans
 * fiche, il confondait l'énergie virtuelle et l'hybride. On ne met ici que des définitions
 * établies ou déjà vérifiées ailleurs dans l'app (`prompts/system.ts`, fiches de classe). Ce
 * qui n'est pas sûr dans LMU est écrit comme tel. Aucun chiffre.
 */

import { classExpertText, lmuClassOf, SETUP_DOCTRINE_TEXT } from "./lmu-expert";

interface Term {
  id: string;
  /** Sur la phrase normalisée (`normalize`), neuf langues. */
  rx: RegExp;
  text: string;
}

const TERMS: Term[] = [
  {
    id: "virtual energy",
    rx: / (?:(?:energie?|energia|energy) (?:virtu|wirtual)\w*|(?:virtu|wirtual)\w* (?:ener)\w*) /,
    text:
      "stint gauge from the endurance rules, in percent, on Hypercars and LMGT3 cars. It combines fuel and hybrid use, goes down as the car uses power, and is refilled at the pit stop. " +
      "The shorter of the two ranges, energy or fuel, ends the stint. It is NOT the hybrid battery and it deploys nothing.",
  },
  {
    id: "hybrid",
    rx: / (?:h[iy]br[iy]d\w*|gibrid\w*) /,
    text: "most Hypercars recover energy under braking into a battery and an electric motor gives it back. LMP2, LMP3, LMGT3 and GTE cars have none. Not the same thing as virtual energy.",
  },
  {
    id: "traction control",
    rx: / (?:tc|traction control|antipatin\w*|control de traccion|traktionskontroll\w*|controllo (?:di|della) trazione|controle de tracao|tractiecontrole|kontrol\w* trakcji|antibuks\w*|\w+ tyagi) /,
    text:
      "limits wheelspin on acceleration. Three separate settings on the cars that have them: TC = how early it steps in (higher = safer, less drive on exit), TC Cut = how much power it cuts, TC Slip = how much slip it tolerates.",
  },
  {
    id: "ABS",
    rx: / abs /,
    text: "stops the wheels from locking under hard braking. Always there on LMGT3, only on some Hypercars; LMP2, LMP3 and GTE have NO ABS.",
  },
  {
    id: "drive-through",
    rx: / drive through /,
    text: "penalty: drive through the pit lane at the pit speed limit without stopping at the pit box, then rejoin the race.",
  },
  {
    id: "stop and go",
    rx: / stop (?:and |n |et |& )?go /,
    text: "penalty: come in, stop at the pit box for the time given, then rejoin. Costs more than a drive-through.",
  },
  {
    id: "full course yellow",
    rx: / (?:full course yellow|fcy|safety car|voiture de securite|coche de seguridad) /,
    text:
      "the whole track is neutralised after an incident: slow down, no overtaking, hold your place until the restart. A pit stop then usually costs less time. With a safety car, the field lines up behind it.",
  },
  {
    id: "understeer",
    rx: / (?:sous vir\w*|understeer\w*|subviraje|untersteuer\w*|sottosterzo|subesterco|onderstuur\w*|podsterown\w*|nedostatochn\w* povorachivaemost\w*) /,
    text: "the front tyres lose grip first: the car turns less than the steering asks and runs wide.",
  },
  {
    id: "oversteer",
    rx: / (?:survir\w*|oversteer\w*|sobreviraje|ubersteuer\w*|sovrasterzo|sobre ?esterco|overstuur\w*|nadsterown\w*|izbytochn\w* povorachivaemost\w*) /,
    text: "the rear tyres lose grip first: the rear steps out and the car turns more than the steering asks.",
  },
  {
    id: "graining / blistering",
    rx: / (?:graining|blistering) /,
    text: "graining = small rubber shreds on the surface of a sliding tyre, less grip; blistering = bubbles from overheated rubber. Real-life tyre terms: whether LMU simulates them is not confirmed, say so.",
  },
  {
    id: "dry compounds",
    rx: / (?:medium|medio|hard|duro?|dura|soft|tendre|blando|macio) /,
    text: "Soft, Medium, Hard: the softer one warms up faster and grips more but wears faster; the harder one lasts longer and takes longer to warm up. The choice depends on the car and the event. In the wet: wet tyres, no compound.",
  },
  {
    id: "intermediate tyres",
    rx: / (?:intermedi\w* |inters |tussenband\w* |przejsciow\w* opon|opon\w* przejsciow|promezhutochn\w* (?:shin|rezin))/,
    text: "do NOT exist in LMU: only slicks (dry) and wet tyres. Between the two, the choice depends on how wet the racing line is.",
  },
  {
    id: "DRS",
    rx: / drs /,
    text: "does NOT exist in LMU: it is a Formula 1 device. Overtaking is done with slipstream, exits and traffic. Say there is no DRS here.",
  },
];

/**
 * Règles des catégories du jeu, tirées des fiches de classe (`lmu-expert.ts`). La « NASCAR »
 * est une seule voiture, la Camaro ZL1 du Garage 56 : ses aides ne sont pas vérifiées ici.
 */
const CATEGORIES = [
  "- Hypercar: top prototypes (LMH, LMDh), most of them hybrid, stint limited by virtual energy or fuel, performance balanced by the rules (BoP), traction control, ABS only on some cars.",
  "- LMP2: spec prototype, no hybrid, no virtual energy, no ABS.",
  "- LMP3: entry-level prototype, no hybrid, no virtual energy, no ABS.",
  "- LMGT3: production-based GT, no hybrid, stint limited by virtual energy or fuel, BoP, ABS and traction control always present.",
  "- GTE: older GT class, no hybrid, no ABS, traction control.",
  '- "NASCAR": one car only, the Chevrolet Camaro ZL1 of Garage 56 (Le Mans 2023), filed by the game in the Innovative class. Le Mans rules, not NASCAR Cup rules. Its driving aids: only what the live data shows.',
].join("\n");

/** Question sur l'ABS, dans une voiture qui n'en a pas. */
export function asksMissingAbs(norm: string, vehicleClass: string): boolean {
  return / abs /.test(` ${norm.trim()} `) && ["lmp2", "lmp3", "gte"].includes(lmuClassOf(vehicleClass) ?? "");
}

/** La réponse (`plain`) dit-elle déjà que la voiture n'en a pas ? Sinon l'app le dit (D-142). */
export function saysNoAbs(plainAnswer: string): boolean {
  return /\b(pas|aucun|sans|no|not|without|sin|kein\w*|ohne|nicht|non|senza|nao|sem|geen|niet|zonder|nie|bez|net)\b[^.]{0,25}\babs\b|n't\b[^.]{0,20}\babs\b|\babs\b[^.]{0,15}\b(nicht|niet|nie ma|net|no)\b/.test(plainAnswer);
}

/** Ce que l'app sait de sûr pour une question générale : lexique, réglages, classe conduite. */
export function knowledgeContext(norm: string, vehicleClass: string): string {
  const n = ` ${norm.trim()} `;
  const terms = TERMS.filter((t) => t.rx.test(n)).map((t) => `- ${t.id}: ${t.text}`);
  const cls = classExpertText(vehicleClass);
  // Dit d'avance : sans cette ligne, le modèle expliquait l'ABS à un pilote de LMP2 qui n'en a pas.
  if (asksMissingAbs(norm, vehicleClass)) {
    terms.push("- This driver's car has NO ABS: say that first, then what ABS does on the cars that have it.");
  }
  return [
    `## Setting effects (checked)\n${SETUP_DOCTRINE_TEXT}`,
    `## Categories of LMU (checked rules)\n${CATEGORIES}`,
    cls ? `## Car class notes (LMU)\n${cls}` : "",
    terms.length ? `## LMU glossary (checked, comes first)\n${terms.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Ressenti du pilote (« le train avant flotte », « the rear is sliding ») : ce qu'il décrit,
 * et ce que l'app a mesuré du même défaut (`chassis/measure.ts`). Module pur.
 */

import type { ChassisReport, MeasuredSymptom } from "@/lib/chassis/measure";
import type { Symptom } from "@/lib/setupAssistant";

export type Feel = "understeer" | "oversteer" | "bounce" | "lock";

const FRONT =
  / (avant|front|fronts|nose|delanter\w*|morro|vorderachse|vorderrad\w*|vorderreifen|vorne|anterior[ei]|avantreno|muso|dianteir\w*|frente|vooras|voorkant|voorwielen|voorbanden|voortrein|przod\w*|przedni\w*|pered|peredok|peredn\w+|morda) /;
const REAR =
  / (arriere|cul|rear|rears|back end|the back|tail|traser\w*|parte de atras|cola|hinterachse|hinterrad\w*|hinterreifen|heck|hinten|posterior[ei]|retrotreno|traseir\w*|achteras|achterkant|achterwielen|achterbanden|achtertrein|tyl|tylu|tyln\w*|zad|zadn\w+|korma) /;
const SLIDES =
  / (flotte|flottent|glisse|glissent|decroche|decrochent|derape|derapent|chasse|floats?|floating|slides?|sliding|slips?|slipping|washing|flotan?|flotando|deslizan?|deslizando|resbalan?|patinan?|schwimmt|schwimmen|rutscht|rutschen|galleggia|galleggiano|scivola|scivolano|slitta|slittano|flutua\w*|desliza\w*|escorrega\w*|zweeft|zweven|glijdt|glijden|schuift|schuiven|slizga\w*|plywa\w*|ucieka\w*|zarzuca|skolz\w+|plava\w+|plyv\w+|snosit|zanosit) /;
/** Mots qui ne disent « ça part » que de l'arrière. */
const LOOSE =
  / (instable|nerveux|nerveuse|loose|unstable|stepping out|snapping|suelt[oa]s?|inestable|bricht|instabil|instabile|instavel|solt[oa]s?|onrustig|breekt|niestabiln\w*|nestabil\w*|sryva\w*) /;
const LOCKS =
  / (bloque|bloquent|locks?|locking|locked|bloquean?|blockiert|blockieren|blocca|bloccano|trava|travam|travando|bloqueiam?|blokkeert|blokkeren|blokuj\w*|blokiru\w*) /;
const BOUNCES =
  / (sautille|rebondit|talonne|bounc(?:es|ing)|bottoming|bottoms|porpoising|rebotan?|rebotando|springt|hupft|setzt auf|saltella|rimbalza|quica\w*|pulando|stuitert|podskakuj\w*|prygaet|skachet) /;
const UNDER = / (sous ?vire|understeers?|understeering|subvira|untersteuert|sottosterza|sai de frente|onderstuurt) /;
const OVER = / (survire|oversteers?|oversteering|sobrevira|ubersteuert|sovrasterza|sai de traseira|overstuurt) /;
/** Question ou avis de réglage (à l'IA, aux fiches, aux conseils), défaut absent, autre voiture, piste. */
const NOT_FEEL =
  /^ (what|was|wie|come|como|que|quoi|hoe|jak|co|kak|chto|should|can|dois|est ce) | (pourquoi|comment|why|how|warum|perche|waarom|dlaczego|pochemu|por que|pas|plus|not|t|no|nicht|kein\w*|non|nao|niet|geen|nie|ne|celui|celle|quello|quella|leader|repartition|bias|balance|bremsbalance|tc|abs|setup|reglages?|piste|track|pista|strecke|baan|tor|trassa) | (car|voiture|coche|auto|macchina|carro) (?:de |in |d )?(?:devant|derriere|ahead|front|behind|davanti|dietro) /;

/** Ce que le pilote décrit, ou null si ce n'est pas un simple ressenti. */
export function parseFeel(norm: string): Feel | null {
  const n = ` ${norm} `;
  if (norm.split(" ").length > 10 || /\d/.test(norm) || NOT_FEEL.test(n)) return null;
  if (UNDER.test(n)) return "understeer";
  if (OVER.test(n)) return "oversteer";
  const front = FRONT.test(n);
  const rear = REAR.test(n);
  if (LOCKS.test(n)) return front || rear ? "lock" : null;
  if (BOUNCES.test(n)) return "bounce";
  if (front === rear) return null;
  if (SLIDES.test(n)) return front ? "understeer" : "oversteer";
  return rear && LOOSE.test(n) ? "oversteer" : null;
}

const SAME: Record<Exclude<Feel, "lock">, Symptom[]> = {
  understeer: ["understeer"],
  oversteer: ["oversteer", "brakeInstability"],
  bounce: ["bottoming", "kerbs"],
};

/** Tours mesurés avant de dire « je ne le vois pas ». */
export const FEEL_LAPS_MIN = 2;

export type FeelCheck =
  | { verdict: "unknown" }
  | { verdict: "clean"; laps: number }
  | { verdict: "seen"; symptom: MeasuredSymptom };

/** Le défaut décrit, cherché dans les mesures : le plus marqué d'abord. */
export function checkFeel(feel: Exclude<Feel, "lock">, report: Pick<ChassisReport, "laps" | "symptoms"> | null): FeelCheck {
  if (!report || report.laps < FEEL_LAPS_MIN) return { verdict: "unknown" };
  const hit = report.symptoms
    .filter((s) => SAME[feel].includes(s.symptom))
    .sort((a, b) => Number(b.severity === "strong") - Number(a.severity === "strong"))[0];
  return hit ? { verdict: "seen", symptom: hit } : { verdict: "clean", laps: report.laps };
}

/** Pneus de l'essieu en cause hors de leur plage de travail (°C), sinon null. */
export function feelTyres(feel: Feel, temps: readonly number[], window: readonly [number, number]): { front: boolean; cold: boolean; temp: number } | null {
  if (feel !== "understeer" && feel !== "oversteer") return null;
  const front = feel === "understeer";
  const axle = (front ? temps.slice(0, 2) : temps.slice(2, 4)).filter((x) => x > 0 && x < 250);
  if (axle.length < 2) return null;
  const temp = (axle[0] + axle[1]) / 2;
  if (temp >= window[0] && temp <= window[1]) return null;
  return { front, cold: temp < window[0], temp: Math.round(temp) };
}

/**
 * Événements du flux d'un fichier de résultats : à qui appartient une ligne
 * (module pur). Le jeu écrit le nom du pilote en tête de ligne :
 *
 *   `Cris Tof received Drive Thru penalty, 0s, 0laps for "Speeding". Result: …`
 *   `Cris Tof served 1st Drive Thru penalty, result: …`
 *   `Cris Tof finished before serving penalty, added 25 seconds to totalET`
 *   `Cris Tof received Time penalty, 10s, 0laps for Erratic driving. Result: …`
 *   `Disqualify` (sans nom)
 *   `Cris Tof(0) reported contact (1375.90) with Immovable`
 *   `Autre Pilote(3) reported contact (812.40) with another vehicle Cris Tof(0)`
 *
 * Chercher le nom n'importe où dans la ligne attribuait à « Tom » les lignes de
 * « Tommy » ou de « Tom Smith ».
 */

const PENALTY_VERB = /^(received|served|finished before) /;

/** Ligne `Penalty` qui concerne ce pilote. */
export function isPenaltyOf(text: string, driver: string): boolean {
  const name = driver.trim();
  const line = text.trimStart();
  if (!name || !line.startsWith(`${name} `)) return false;
  return PENALTY_VERB.test(line.slice(name.length + 1));
}

/** Ligne `Penalty` du jeu, découpée pour l'affichage. */
export type PenaltyEvent =
  | { kind: "received"; driver: string; penalty: string; seconds: number; reason: string }
  | { kind: "served"; driver: string; penalty: string }
  | { kind: "unserved"; driver: string; seconds: number }
  | { kind: "disqualified" };

const RECEIVED = /^(.+?) received (.+?) penalty, (-?\d+)s, -?\d+laps for "?(.*?)"?\. Result:/;
const SERVED = /^(.+?) served (?:\d+\w+ )?(.+?) penalty\b/;
const UNSERVED = /^(.+?) finished before serving penalty, added (\d+) seconds/;

/**
 * Découpe une ligne `Penalty` (formes relevées dans les fichiers du jeu, voir l'en-tête).
 * `null` pour une forme inconnue : l'appelant affiche alors le texte brut.
 */
export function parsePenalty(text: string): PenaltyEvent | null {
  const line = text.trim();
  if (line === "Disqualify") return { kind: "disqualified" };
  let m = RECEIVED.exec(line);
  if (m) return { kind: "received", driver: m[1].trim(), penalty: m[2].trim(), seconds: Number(m[3]), reason: m[4].replace(/\.$/, "").trim() };
  m = SERVED.exec(line);
  if (m) return { kind: "served", driver: m[1].trim(), penalty: m[2].trim() };
  m = UNSERVED.exec(line);
  if (m) return { kind: "unserved", driver: m[1].trim(), seconds: Number(m[2]) };
  return null;
}

/** Motifs de pénalité connus, communs à la page de séance (`sessionDetail.penReason_*`) et à la voix. */
export type PenaltyReasonKey =
  | "speeding"
  | "startSpeed"
  | "trackLimits"
  | "redLight"
  | "erratic"
  | "outOfPosition"
  | "tooSlow"
  | "jumpStart"
  | "illegalPass"
  | "energy";

/**
 * Motifs écrits par le jeu → clé de traduction. « Speeding » tout seul n'est pas la voie des
 * stands : sur 167 fichiers de résultats, il tombe toujours dans les 7 premières secondes de
 * course (départ lancé trop vite) ; les stands s'écrivent « Speeding In Pitlane »
 * (audit 2027-01-01, V-1).
 */
const REASON_KEYS: Record<string, PenaltyReasonKey> = {
  "speeding in pitlane": "speeding",
  speeding: "startSpeed",
  "track limits": "trackLimits",
  "exiting pits under red": "redLight",
  "erratic driving": "erratic",
  "out of position": "outOfPosition",
  "driving too slow": "tooSlow",
  "jumped the start": "jumpStart",
  "illegal pass": "illegalPass",
  // Le jeu écrit ce motif dans la langue du joueur.
  "exceeded energy allowance limit": "energy",
  "limite d'énergie autorisée dépassée": "energy",
  "erlaubtes energielimit überschritten": "energy",
  "limite di energia superato": "energy",
  "límite de energía permitida superado": "energy",
  "超出能量使用限制": "energy",
  "허용된 에너지 한도를 초과했습니다": "energy",
};

/** Clé de traduction d'un motif connu, sinon `null` (le motif s'affiche tel quel). */
export function penaltyReasonKey(reason: string): PenaltyReasonKey | null {
  return REASON_KEYS[reason.trim().replace(/[.。]$/, "").toLowerCase()] ?? null;
}

/** Type de pénalité du jeu → clé de traduction (`sessionDetail.penType_*`), sinon `null`. */
export function penaltyTypeKey(penalty: string): "driveThrough" | "stopGo" | "time" | null {
  const p = penalty.trim().toLowerCase();
  return p === "drive thru" ? "driveThrough" : p === "stop/go" ? "stopGo" : p === "time" ? "time" : null;
}

/** Ligne `Incident` du jeu, découpée pour l'affichage. */
export interface IncidentEvent {
  /** Pilote qui signale le contact. */
  driver: string;
  /** Force du choc relevée par le jeu. */
  force: number;
  /** Autre voiture touchée, sinon `null` (contact avec un objet). */
  other: string | null;
  /** Objet touché tel que le jeu l'écrit (`Immovable`, `Sign`, `Wing`…), sinon `null`. */
  object: string | null;
}

const INCIDENT = /^(.+?)\(\d+\) reported contact \(([\d.]+)\) with (?:another vehicle (.+?)\(\d+\)|(.+))$/;

/**
 * Découpe une ligne `Incident` :
 *   `Lucas Mason(7) reported contact (174.21) with another vehicle Jonathan Lourau(10)`
 *   `Cris Tof(3) reported contact (23.40) with Immovable`
 * `null` pour une forme inconnue : l'appelant affiche alors le texte brut.
 */
export function parseIncident(text: string): IncidentEvent | null {
  const m = INCIDENT.exec(text.trim());
  if (!m) return null;
  const force = Number(m[2]);
  if (!Number.isFinite(force)) return null;
  return { driver: m[1].trim(), force, other: m[3]?.trim() ?? null, object: m[3] ? null : m[4].trim() };
}

/** Objet touché → clé de traduction (`sessionDetail.incObj_*`), sinon `null`. */
export function incidentObjectKey(object: string): "immovable" | "sign" | "wing" | "post" | "wheel" | "cone" | null {
  const o = object.trim().toLowerCase();
  return o === "immovable" || o === "sign" || o === "wing" || o === "post" || o === "wheel" || o === "cone" ? o : null;
}

/** Ligne `Incident` où ce pilote est impliqué (il la signale, ou il est l'autre voiture). */
export function isContactOf(text: string, driver: string): boolean {
  const name = driver.trim();
  if (!name) return false;
  const line = text.trimStart();
  return line.startsWith(`${name}(`) || line.includes(` vehicle ${name}(`);
}

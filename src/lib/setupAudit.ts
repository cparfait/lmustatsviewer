/**
 * Audit du setup par le Coach IA (opt-in).
 *
 * L'IA lit **tous les réglages que le garage du jeu laisse vraiment modifier**
 * sur cette voiture (index, butée connue, sens d'un cran, crans voisins), le
 * ressenti du pilote et son style, puis répond **seulement** en JSON : quelques
 * changements, chacun = un réglage de la liste, un sens, un ou deux crans et
 * une raison courte. Le moteur valide tout (réglage présent et réglable, crans
 * bornés) ; l'IA ne pose jamais un chiffre elle-même.
 *
 * Sont écartés : ce qui est figé (« N/A », « Fixed », « Non-adjustable »), ce
 * qui n'a qu'un cran, la stratégie (carburant, arrêts : section GENERAL), les
 * pneus (gomme), les états d'équipement (TC/ABS « Available », boîte auto,
 * transmission) et les réglages dont rien ne prouve qu'ils bougent (cran 0 sans
 * borne connue : chasse, disques, plaquettes, hybride sur une GT3…).
 */

import type { RestSettingBound, SvmFile } from "@/lib/api";
import { dictLang } from "@/i18n/dicts";
import type { AIMessage } from "@/lib/ai/types";
import { LEVERS, leverState, restTop, applyChanges, type LeverId, type LeverValue, type SectionPatch } from "@/lib/setupAssistant";
import { FIXED, paramId, restTarget, topIndex, valueSlope, withResolvedIndices, type NotchTable } from "@/lib/setupNotches";
import { classExpertText, LMU_GARAGE_TEXT, SETUP_DOCTRINE_TEXT, SYMPTOM_GUIDE_TEXT, trackSetupText } from "@/lib/ai/knowledge/lmu-expert";

/** Réglage figé sur cette voiture. */

/** Texte d'un état d'équipement, pas d'un cran (« Detached » reste un cran pour une barre). */
const STATE = /^(standard|available|unavailable|detached|d[ée]tach[ée]|off|on|rwd|fwd|awd|none)$/i;
/** Pièce non montée (le texte suit la langue du jeu). */
const DETACHED = /^(detached|d[ée]tach[ée])$/i;
const INT = /^-?\d+$/;

/** Sections hors réglage de comportement : stratégie et réglages « de base ». */
const SKIP_SECTIONS = /^(GENERAL|BASIC)$/i;
/** Clés jamais proposées : gomme, disponibilité des aides, boîte auto, transmission, textes. */
const SKIP_KEYS = /^(Notes|Symmetric|CompoundSetting|TCSetting|ABSSetting|GearAuto(Up|Down)ShiftSetting|RearSplitSetting|RatioSetSetting)$/i;
/**
 * Réglages souvent présents avec un index mais figés sur bien des voitures :
 * gardés seulement si une borne (jeu ou table des crans) donne au moins deux
 * crans, ou si l'index n'est pas 0 (preuve qu'il bouge).
 */
const NEEDS_PROOF = /^(Left|Right)?Caster|^SteerLock|^RevLimit|^BrakeMigration|^BrakeDisc|^BrakePad|^FrontDiff|^RegenerationMap|^ElectricMotorMap|^EngineBoost|^FuelCapacity|^Tender|3rdTender|^SpringRubber|^ChassisAdj|^HandbrakePress/i;

/** Propulsion : « RWD », ou une répartition avant:arrière « 0:100 » (« 0.0:100.0 »). */
function isRwd(text: string): boolean {
  const s = text.trim();
  return /^rwd$/i.test(s) || /^0(?:[.,]0+)?\s*:\s*100(?:[.,]0+)?$/.test(s);
}

const WHEELS = /^(FRONT|REAR)(LEFT|RIGHT)$/i;

/**
 * Les deux sens d'un réglage, en mots (cran −1, cran +1), d'après la
 * convention des index du jeu. L'IA choisit un de ces mots plutôt qu'un signe :
 * un petit modèle écrit volontiers « +1 » en voulant dire « plus souple », il se
 * trompe beaucoup moins en choisissant le mot.
 */
const MOVES: [RegExp, string, string][] = [
  [/AntiSway/i, "softer", "stiffer"],
  [/^(FW|RW|FrontWing|RearWing)Setting$/i, "less wing", "more wing"],
  [/^RearBrakeSetting$/i, "bias forward", "bias rearward"],
  [/^BrakePressureSetting$/i, "less pressure", "more pressure"],
  [/^TractionControl(Map)?Setting$/i, "less TC", "more TC"],
  [/^TCPowerCutMapSetting$/i, "less cut", "more cut"],
  // Slip Angle : index plus haut = plus de glisse tolérée avant intervention (guides LMU).
  [/^TCSlipAngleMapSetting$/i, "TC acts earlier", "TC allows more slip"],
  [/^Diff(erential)?PreloadSetting$/i, "less preload", "more preload"],
  [/^Diff(erential)?(Power|Coast)Setting$/i, "less locking", "more locking"],
  [/Spring(Rate)?Setting$/i, "softer", "stiffer"],
  [/RideHeightSetting$/i, "lower", "higher"],
  [/PackerSetting$/i, "thinner", "thicker"],
  [/^PressureSetting$/i, "lower pressure", "higher pressure"],
  [/(Slow|Fast)(Bump|Rebound)Setting$/i, "softer", "stiffer"],
  [/^SteerLockSetting$/i, "less lock", "more lock"],
  [/CamberSetting$/i, "more negative camber", "less negative camber"],
  [/ToeInSetting$/i, "less toe-in", "more toe-in"],
  // Refroidissement : le cran 0 est « Open » / « 0% Closed » / « No tape », monter ferme.
  [/^BrakeDuct(Rear)?Setting$/i, "more open duct", "more closed duct"],
  [/^(Water|Oil)RadiatorSetting$/i, "more open radiator", "more closed radiator"],
];

/** Numéro de carte sans sens connu : l'IA ne doit pas deviner. */
const OPAQUE = /^(AntilockBrakeSystemMapSetting|EngineMixtureSetting|EngineBrakingMapSetting|RegenerationMapSetting|ElectricMotorMapSetting)$/i;
/** Valeur affichée numérique (« 136 kPa », « -1.5 deg », « 86 Nm ») : +1 la fait monter d'un pas. */
const NUMERIC = /^-?\d+(?:[.,]\d+)?\s*[a-z%°]*$/i;

/**
 * Réglages dont le sens d'index varie d'une voiture à l'autre (carrossage BMW Hypercar :
 * index plus haut = plus négatif) : le mot n'est sûr qu'avec la pente lue dans la table.
 */
const BY_VALUE = /(CamberSetting|ToeInSetting|(Slow|Fast)(Bump|Rebound)Setting)$/i;

/**
 * Mots des deux sens et sûreté du sens (`opaque` : effet inconnu). `slope` : sens réel
 * de la valeur sur cette voiture (`valueSlope`), pour les réglages `BY_VALUE`.
 */
function movesOf(key: string, display: string, slope: 1 | -1 | null = 1): { down: string; up: string; opaque: boolean } {
  const known = MOVES.find(([rx]) => rx.test(key));
  if (known && BY_VALUE.test(key)) {
    // Pente inconnue : l'IA ne doit pas choisir un sens qui peut être l'inverse.
    if (slope == null) return { down: "index down", up: "index up", opaque: true };
    return slope === -1 ? { down: known[2], up: known[1], opaque: false } : { down: known[1], up: known[2], opaque: false };
  }
  if (known) return { down: known[1], up: known[2], opaque: false };
  if (OPAQUE.test(key)) return { down: "map down", up: "map up", opaque: true };
  return NUMERIC.test(display.trim()) ? { down: "lower value", up: "higher value", opaque: false } : { down: "index down", up: "index up", opaque: true };
}

export interface AuditSetting {
  /** `SECTION.Clé`, ou `FRONT.Clé` / `REAR.Clé` pour une paire de roues au même cran. */
  id: string;
  key: string;
  /** Section (ou `FRONT` / `REAR` pour une paire). */
  zone: string;
  values: LeverValue[];
  top: number | null;
  inferred: boolean;
  /** Mot du cran −1 et du cran +1 (« softer » / « stiffer »…). */
  down: string;
  up: string;
  /** Effet d'un cran inconnu (numéro de carte, texte) : l'IA n'y touche que sur demande. */
  opaque: boolean;
  /** Texte du garage au cran du dessous / du dessus, quand la table le connaît. */
  below: string | null;
  above: string | null;
}

function leverOf(section: string, key: string): LeverId | null {
  for (const id of Object.keys(LEVERS) as LeverId[]) {
    if (LEVERS[id].match.some((m) => m.section.test(section) && m.key.test(key))) return id;
  }
  return null;
}

function topOf(svm: SvmFile, values: LeverValue[], bounds: RestSettingBound[] | null | undefined, table: NotchTable | undefined): number | null {
  const tops = values.map((v) => topIndex(table?.[paramId(v.section, v.key)])).filter((x): x is number => x != null);
  if (tops.length) return Math.min(...tops);
  for (const v of values) {
    const b = bounds?.find((x) => restTarget(x.key, svm) === paramId(v.section, v.key));
    const t = restTop(b);
    if (t != null) return t;
  }
  const lever = values.length ? leverOf(values[0].section, values[0].key) : null;
  return lever ? leverState(svm, lever, bounds, table).top : null;
}

/** Le garage laisse-t-il vraiment bouger ce réglage ? */
function adjustable(key: string, values: LeverValue[], top: number | null, svm: SvmFile): boolean {
  if (top === 0) return false; // un seul cran
  const shown = values.map((v) => v.display);
  if (shown.some((d) => FIXED.test(d))) return false;
  if (shown.some((d) => STATE.test(d)) && !(/AntiSway/i.test(key) && DETACHED.test(shown[0]))) {
    if (top == null) return false;
  }
  if (NEEDS_PROOF.test(key) && top == null && values.every((v) => v.index === 0)) return false;
  // Hybride : seulement sur une voiture qui en a.
  if (/^(RegenerationMap|ElectricMotorMap)/i.test(key) && !/hypercar|lmh|lmdh/i.test(svm.header.vehicle_class ?? "")) return false;
  return true;
}

/** Tous les réglages réglables au garage sur ce fichier (index retrouvés compris). */
export function auditSettings(svm: SvmFile, bounds?: RestSettingBound[] | null, table?: NotchTable): AuditSetting[] {
  const resolved = withResolvedIndices(svm, table);
  const rear = resolved.svm.sections.find((s) => /^DRIVELINE$/i.test(s.name))?.params.find((p) => p.key === "RearSplitSetting");
  const rwd = isRwd(rear?.comment ?? "");
  const groups = new Map<string, { zone: string; key: string; values: LeverValue[] }>();
  for (const sec of resolved.svm.sections) {
    if (SKIP_SECTIONS.test(sec.name)) continue;
    for (const p of sec.params) {
      if (SKIP_KEYS.test(p.key) || (rwd && /^FrontDiff/i.test(p.key))) continue;
      const v = p.value.trim();
      if (!INT.test(v)) continue;
      const value: LeverValue = { section: sec.name, key: p.key, index: Number(v), display: (p.comment ?? "").trim() };
      const w = WHEELS.exec(sec.name);
      const zone = w ? w[1].toUpperCase() : sec.name.toUpperCase();
      const gid = `${zone}.${p.key}`;
      const g = groups.get(gid) ?? { zone, key: p.key, values: [] };
      g.values.push(value);
      groups.set(gid, g);
    }
  }
  const out: AuditSetting[] = [];
  const push = (id: string, zone: string, key: string, values: LeverValue[]) => {
    const top = topOf(resolved.svm, values, bounds, table);
    if (!adjustable(key, values, top, resolved.svm)) return;
    const e = table?.[paramId(values[0].section, key)];
    const i = values[0].index;
    out.push({
      id,
      key,
      zone,
      values,
      top,
      inferred: values.some((x) => resolved.inferred.has(paramId(x.section, x.key))),
      ...movesOf(key, values[0].display, valueSlope(e)),
      below: e?.displays[String(i - 1)] ?? null,
      above: e?.displays[String(i + 1)] ?? null,
    });
  };
  for (const [gid, g] of groups) {
    // Paire de roues au même cran : un seul réglage (les deux bougent ensemble) ;
    // sinon chaque roue à part.
    if (g.values.length > 1 && !g.values.every((x) => x.index === g.values[0].index)) {
      for (const x of g.values) push(paramId(x.section, x.key), x.section.toUpperCase(), g.key, [x]);
    } else {
      push(g.values.length > 1 ? gid : paramId(g.values[0].section, g.key), g.values.length > 1 ? g.zone : g.values[0].section.toUpperCase(), g.key, g.values);
    }
  }
  return out;
}

/**
 * Lignes du fichier sans effet sur cette voiture (ids `SECTION.Clé`), pour la
 * vue « setup complet » : même règle que l'audit (cran unique, pièce absente,
 * rien ne prouve que ça bouge, hybride sur une non-hybride), plus le
 * différentiel avant d'une propulsion et les réglages d'un 3e ressort détaché.
 * Ce que l'audit ne juge pas (stratégie, gomme, aides, cran inconnu) n'est
 * jamais déclaré sans effet.
 */
export function inertParams(svm: SvmFile, bounds?: RestSettingBound[] | null, table?: NotchTable): Set<string> {
  const kept = new Set(auditSettings(svm, bounds, table).flatMap((s) => s.values.map((v) => paramId(v.section, v.key))));
  const resolved = withResolvedIndices(svm, table);
  const all = resolved.svm.sections.flatMap((sec) => sec.params.map((p) => ({ sec: sec.name, p })));
  const rwd = all.some(({ sec, p }) => /^DRIVELINE$/i.test(sec) && p.key === "RearSplitSetting" && isRwd(p.comment ?? ""));
  // 3e ressort détaché : ses amortisseurs et cales n'agissent sur rien.
  const loose = new Set(
    all
      .map(({ p }) => /^(Front|Rear)?(?:3rd|Third)Spring(?:Rate)?Setting$/i.exec(p.key) && DETACHED.test((p.comment ?? "").trim()) ? (/^(Front|Rear)/i.exec(p.key)?.[1] ?? "").toLowerCase() : null)
      .filter((x): x is string => x != null),
  );
  const out = new Set<string>();
  for (const { sec, p } of all) {
    const id = paramId(sec, p.key);
    if (FIXED.test((p.comment ?? "").trim())) continue; // déjà écarté par l'affichage
    if (rwd && /^FrontDiff/i.test(p.key)) {
      out.add(id);
      continue;
    }
    const third = /^(Front|Rear)?(?:3rd|Third)(.+)$/i.exec(p.key);
    if (third && !/^Spring/i.test(third[2]) && loose.has((third[1] ?? "").toLowerCase())) {
      out.add(id);
      continue;
    }
    if (SKIP_SECTIONS.test(sec) || SKIP_KEYS.test(p.key) || !INT.test(p.value.trim())) continue;
    if (!kept.has(id)) out.add(id);
  }
  return out;
}

export interface AuditChange {
  id: string;
  dir: 1 | -1;
  steps: 1 | 2;
  reason: string;
}

export interface AuditResult {
  summary: string;
  changes: AuditChange[];
}

/** Changements proposés au plus par l'IA. */
export const MAX_AUDIT_CHANGES = 8;
/** Sans ressenti du pilote (contrôle général) : seulement les améliorations nettes. */
export const MAX_GENERAL_CHANGES = 3;

const LANG_NAME: Record<string, string> = { fr: "French", en: "English", es: "Spanish", de: "German", it: "Italian", pt: "Brazilian Portuguese", "pt-PT": "European Portuguese", ru: "Russian", pl: "Polish", nl: "Dutch" };

const ZONE_NAME: Record<string, string> = {
  FRONT: "both front wheels",
  REAR: "both rear wheels",
  FRONTLEFT: "front-left wheel",
  FRONTRIGHT: "front-right wheel",
  REARLEFT: "rear-left wheel",
  REARRIGHT: "rear-right wheel",
};

function describe(s: AuditSetting): string {
  const v = s.values[0];
  const where = ZONE_NAME[s.zone] ? ` (${ZONE_NAME[s.zone]})` : "";
  const canDown = s.values.some((x) => x.index > 0);
  const canUp = s.top == null || s.values.some((x) => x.index < s.top!);
  const moves = [canDown ? `"${s.down}"${s.below ? ` (= ${s.below})` : ""}` : "", canUp ? `"${s.up}"${s.above ? ` (= ${s.above})` : ""}` : ""].filter(Boolean);
  const limit = !canDown ? " (at minimum)" : !canUp ? " (at maximum)" : "";
  const opaque = s.opaque ? "; effect unknown: only if the driver asks for it" : "";
  return `- ${s.id}${where}: now ${v.display || `index ${v.index}`}${limit}; moves: ${moves.join(" | ")}${opaque}`;
}

/** Messages de l'audit (système + utilisateur). */
export function buildAuditMessages(args: {
  settings: AuditSetting[];
  /** Classe ou `VehicleClassSetting` du fichier (« GT3 Mercedes_AMG_GT3 WEC2025 »). */
  carClass: string;
  car: string;
  track: string;
  complaint: string;
  style: string;
  lang: string;
  /** Contexte en plus (stratégie : carburant, etc.). */
  extra?: string;
}): AIMessage[] {
  const { settings, carClass, car, track, complaint, style, lang, extra } = args;
  const lng = LANG_NAME[dictLang(lang)] ?? LANG_NAME[lang.slice(0, 2)] ?? "English";
  const system = [
    "You are a senior race engineer for Le Mans Ultimate, expert in its car classes, its tracks and its garage. " +
      "You audit the driver's setup like a professional: read the driver's feedback (where on track, which corner phase: " +
      "braking / entry / mid-corner / exit, which speed: slow / fast), find the cause, then pick the settings that fix it on THIS car " +
      "and THIS track. Without feedback, do a general check for this track (compromise, obvious imbalance, settings at a limit) " +
      "and propose only clear improvements (3 at most).",
    LMU_GARAGE_TEXT,
    SETUP_DOCTRINE_TEXT,
    SYMPTOM_GUIDE_TEXT,
    "Rules:\n" +
      '- Use ONLY the adjustable settings listed, ids exactly as given. For each change, "move" is one of the words listed for that setting, ' +
      'copied exactly: pick the word that matches your reason (a reason that softens = "softer"). A setting at minimum or maximum only lists the move still possible.\n' +
      '- Each change is 1 or 2 notches ("steps"); 2 only for a clear, strong problem.\n' +
      "- Never touch a setting marked 'effect unknown' unless the driver asks for it.\n" +
      `- Up to ${MAX_AUDIT_CHANGES} changes, most effective first; usually 2 to 5 are enough. No two changes that cancel each other.\n` +
      "- Each reason states the mechanism in a few words (what it changes in the car and why it helps here), for this class and track. No invented numbers.\n" +
      "- If the setup already matches the feedback, return no change and say so in the summary.",
    "Reply with JSON ONLY, no text around it, exactly this shape: " +
      '{"summary":"one or two sentences: diagnosis and plan","changes":[{"id":"<id>","move":"<one of its words>","steps":1 or 2,"reason":"short reason"}]}. ' +
      `Write summary and reasons in ${lng}, in plain words a driver understands.`,
  ].join("\n\n");
  const user = [
    `Car: ${car || "unknown"}${carClass ? ` (${carClass})` : ""} — Track: ${track || "unknown"}`,
    classExpertText(`${carClass} ${car}`),
    trackSetupText(track),
    style ? `Driver style preference: ${style}` : "",
    complaint.trim() ? `Driver feedback: ${complaint.trim()}` : "Driver feedback: none given (general check for this track).",
    `Adjustable settings (id: current value; possible moves, with the value they give when known):\n${settings.map(describe).join("\n")}`,
    extra ?? "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** Premier objet JSON équilibré du texte (les modèles l'entourent parfois de ```json). */
export function firstJsonObject(raw: string): string | null {
  const start = raw.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < raw.length; i++) {
    const c = raw[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return raw.slice(start, i + 1);
  }
  return null;
}

/**
 * Réglage visé par un id : exact (casse ignorée) ; sinon l'id mal recopié par
 * un petit modèle (« SUSPENSION.FrontRideHeightSetting » pour
 * « FRONT.RideHeightSetting ») quand il ne désigne qu'un réglage.
 */
function findSetting(settings: AuditSetting[], byId: Map<string, AuditSetting>, raw: string): AuditSetting | undefined {
  const id = raw.trim().toUpperCase();
  const exact = byId.get(id);
  if (exact) return exact;
  const key = id.split(".").pop() ?? "";
  const axle = /^(FRONT|REAR)(.+)$/.exec(key);
  const hits = settings.filter(
    (s) => s.key.toUpperCase() === key || (axle && s.zone.startsWith(axle[1]) && s.key.toUpperCase() === axle[2]),
  );
  return hits.length === 1 ? hits[0] : undefined;
}

/** Sens d'un changement : le mot choisi (« softer ») d'abord, le signe (`dir`) en repli. */
function dirOf(s: AuditSetting, move: unknown, dir: unknown): number {
  const m = String(move ?? "").trim().toLowerCase();
  if (m) return m === s.up.toLowerCase() ? 1 : m === s.down.toLowerCase() ? -1 : 0;
  const d = Number(dir);
  return d === 1 || d === -1 ? d : 0;
}

/**
 * Lit et VALIDE la réponse : réglage de la liste et présent, sens donné par un des deux mots du réglage (ou ±1), 1 ou 2
 * crans, pas de butée franchie, un réglage une seule fois, `MAX_AUDIT_CHANGES`
 * au plus. `null` si la réponse n'est pas exploitable (le pilote voit une
 * erreur, rien n'est écrit).
 */
export function parseAuditReply(raw: string, settings: AuditSetting[], max = MAX_AUDIT_CHANGES): AuditResult | null {
  const json = firstJsonObject(raw);
  if (!json) return null;
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const o = v as { summary?: unknown; changes?: unknown };
  const byId = new Map(settings.map((s) => [s.id.toUpperCase(), s]));
  const seen = new Set<string>();
  const changes: AuditChange[] = [];
  for (const c of Array.isArray(o.changes) ? o.changes : []) {
    if (!c || typeof c !== "object") continue;
    const x = c as { id?: unknown; lever?: unknown; move?: unknown; dir?: unknown; steps?: unknown; reason?: unknown };
    const s = findSetting(settings, byId, String(x.id ?? x.lever ?? ""));
    const dir = s ? dirOf(s, x.move, x.dir) : 0;
    const steps = Math.round(Number(x.steps ?? 1));
    if (!s || seen.has(s.id) || (dir !== 1 && dir !== -1) || !(steps === 1 || steps === 2)) continue;
    const idx = s.values.map((val) => val.index);
    if (dir < 0 && idx.every((i) => i <= 0)) continue;
    if (dir > 0 && s.top != null && idx.every((i) => i >= s.top!)) continue;
    seen.add(s.id);
    changes.push({ id: s.id, dir, steps: steps as 1 | 2, reason: String(x.reason ?? "").trim().slice(0, 240) });
    if (changes.length >= max) break;
  }
  return { summary: String(o.summary ?? "").trim().slice(0, 400), changes };
}

/** Sections à écrire pour les changements gardés. */
export function auditPatches(settings: AuditSetting[], changes: AuditChange[]): SectionPatch[] {
  const byId = new Map(settings.map((s) => [s.id, s]));
  return applyChanges(
    changes.flatMap((c) => {
      const s = byId.get(c.id);
      return s ? [{ values: s.values, delta: c.dir * c.steps, max: s.top }] : [];
    }),
  );
}

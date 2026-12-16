/**
 * Analyse IA d'une comparaison de setups (page Comparaison, quand le Coach IA est
 * configuré). Module pur : construit les messages à partir des différences déjà
 * calculées par l'app (`compare_setups`). L'IA explique ce que changent les
 * écarts sur le comportement et quand préférer A ou B ; elle ne propose aucun
 * chiffre nouveau et ne modifie rien.
 */

import type { AIMessage } from "@/lib/ai/types";
import type { SetupDiffSection } from "@/lib/api";
import { formatTime } from "@/lib/utils";
import { compareByRules, isNeutralRule, ruleFor, THEMES } from "@/lib/setupCompareRules";
import lab from "@/i18n/lab";
import { LMU_GARAGE_TEXT } from "@/lib/ai/knowledge/lmu-expert";
import { expertProfileText } from "@/lib/ai/knowledge/track-knowledge";

export interface CompareSide {
  name: string;
  car: string;
  carClass: string;
  circuit: string;
  setupType: string;
  /** Meilleur tour de la session liée (s), si une session est liée. */
  bestLap: number | null;
  notes: string | null;
}

/** Au-delà, la liste est tronquée (le reste est résumé par un compte). Un vrai
 *  `.svm` a ~165 réglages : tous les écarts passent. */
export const MAX_DIFF_LINES = 200;

/** « full » : chaque écart expliqué ; « short » : synthèse de 250 mots (ancien mode). */
export type CompareDetail = "full" | "short";

const LANG_NAME: Record<string, string> = { fr: "French", en: "English", es: "Spanish", de: "German", it: "Italian", pt: "Brazilian Portuguese", ru: "Russian", pl: "Polish", nl: "Dutch" };

/**
 * Valeur à citer : celle qu'affiche le jeu (« P3 », « 7.0 deg »), seule, pour que
 * l'IA ne mélange pas index et valeur affichée. Le cran n'est ajouté que si le
 * texte n'a aucun chiffre (« Soft », « Detached » : le sens se lit alors sur le
 * cran), et sert seul (« notch 4 ») quand le jeu n'affiche rien.
 */
export function shownValue(value: string, comment: string | null): string {
  const c = (comment ?? "").trim();
  const v = value.trim();
  if (!c) return v ? `notch ${v}` : "(default)";
  if (!v) return `${c} (default notch)`;
  if (c === v || /\d/.test(c)) return c;
  return `${c} (notch ${v})`;
}

/** Libellé anglais d'un thème, tel qu'envoyé à l'IA (rubriques de la réponse). */
const THEME_LABEL: Record<string, string> = {
  aero: "aero",
  chassis: "chassis geometry",
  balance: "anti-roll bars (mechanical balance)",
  springs: "springs and packers",
  dampers: "dampers",
  ride: "ride height",
  tyres: "tyres (pressure, camber, toe)",
  brakes: "brakes",
  diff: "differential",
  electronics: "electronics (TC, ABS)",
  engine: "engine and hybrid",
  gearing: "gearing",
  fuel: "fuel and energy",
  cooling: "cooling",
  other: "other",
};

/** Réglages réellement différents (un même index des deux côtés n'en est pas un). */
function differing(diffs: SetupDiffSection[]) {
  const out: { section: string; p: SetupDiffSection["params"][number]; theme: string }[] = [];
  for (const s of diffs)
    for (const p of s.params) {
      if (!p.is_diff) continue;
      // Même index des deux côtés : seul le texte change (langue du jeu à la sauvegarde,
      // « Détaché » / « Detached ») — ce n'est pas un écart de réglage.
      if (p.value_a.trim() !== "" && p.value_a.trim() === p.value_b.trim()) continue;
      out.push({ section: s.name, p, theme: ruleFor(s.name, p.key)?.theme ?? "other" });
    }
  return out;
}

/** Lignes « thème | [SECTION] Clé : A → B » des seuls réglages qui diffèrent. */
export function diffLines(diffs: SetupDiffSection[]): { lines: string[]; total: number } {
  const all = differing(diffs);
  const lines = all
    .slice(0, MAX_DIFF_LINES)
    .map(({ section, p, theme }) => `${THEME_LABEL[theme] ?? theme} | [${section}] ${p.key}: A = ${shownValue(p.value_a, p.comment_a)} → B = ${shownValue(p.value_b, p.comment_b)}`);
  return { lines, total: all.length };
}

/** Thèmes (libellés anglais, ordre fixe) qui ont au moins un écart. */
export function diffThemes(diffs: SetupDiffSection[]): string[] {
  const present = new Set(differing(diffs).map((d) => d.theme));
  return THEMES.filter((t) => present.has(t)).map((t) => THEME_LABEL[t] ?? t);
}

/**
 * Phrase sur le périmètre : « comparaison limitée » seulement si la voiture ou le
 * circuit diffèrent vraiment, avec les noms ; sinon l'inverse est dit clairement
 * (un petit modèle recopie une consigne conditionnelle même quand elle ne s'applique pas).
 */
export function scopeText(a: CompareSide, b: CompareSide): string {
  const norm = (x: string) => x.trim().toLowerCase();
  const sameCar = norm(a.car) === norm(b.car);
  const sameTrack = norm(a.circuit) === norm(b.circuit);
  if (sameCar && sameTrack) return `Both setups are for the same car (${a.car}) on the same track (${a.circuit}): compare them directly, never say the comparison is limited.`;
  const what = (x: CompareSide) => [!sameCar ? x.car : "", !sameTrack ? x.circuit : ""].filter(Boolean).join(" on ");
  const diff = !sameCar && !sameTrack ? "car and track" : !sameCar ? "car" : "track";
  return `The two setups are NOT for the same ${diff}: A is for ${what(a)}, B is for ${what(b)}. Say this first, in one sentence, and that the comparison is therefore limited.`;
}

/**
 * Lexique de dynamique par langue cible : le petit modèle local traduit sinon mot
 * à mot (« sous-dérivation » pour understeer). Anglais : rien à imposer.
 */
const LEXICON: Record<string, string> = {
  fr:
    "understeer = sous-virage, oversteer = survirage, downforce = appui aérodynamique, drag = traînée, anti-roll bar = barre antiroulis, " +
    "ride height = hauteur de caisse, spring = ressort, damper = amortisseur, bump = compression, rebound = détente, camber = carrossage, " +
    "toe-in = pincement, toe-out = ouverture, brake bias = répartition de freinage, traction control = antipatinage (TC), " +
    "differential = différentiel, rear wing = aileron arrière, corner entry = entrée de virage, mid-corner = milieu de virage, " +
    "exit = sortie de virage, grip = adhérence, tyre pressure = pression des pneus, gear ratio = rapport de boîte",
  es:
    "understeer = subviraje, oversteer = sobreviraje, downforce = carga aerodinámica, drag = resistencia aerodinámica, anti-roll bar = barra estabilizadora, " +
    "ride height = altura de la carrocería, spring = muelle, damper = amortiguador, bump = compresión, rebound = extensión, camber = caída, " +
    "toe-in = convergencia, toe-out = divergencia, brake bias = reparto de frenada, traction control = control de tracción (TC), " +
    "differential = diferencial, rear wing = alerón trasero, corner entry = entrada de curva, mid-corner = paso por curva, " +
    "exit = salida de curva, grip = agarre, tyre pressure = presión de los neumáticos, gear ratio = relación de marchas",
  de:
    "understeer = Untersteuern, oversteer = Übersteuern, downforce = Abtrieb, drag = Luftwiderstand, anti-roll bar = Stabilisator, " +
    "ride height = Fahrzeughöhe, spring = Feder, damper = Stoßdämpfer, bump = Druckstufe, rebound = Zugstufe, camber = Sturz, " +
    "toe-in = Vorspur, toe-out = Nachspur, brake bias = Bremsbalance, traction control = Traktionskontrolle (TC), " +
    "differential = Differenzial, rear wing = Heckflügel, corner entry = Kurveneingang, mid-corner = Kurvenmitte, " +
    "exit = Kurvenausgang, grip = Grip, tyre pressure = Reifendruck, gear ratio = Übersetzung",
  it:
    "understeer = sottosterzo, oversteer = sovrasterzo, downforce = carico aerodinamico, drag = resistenza aerodinamica, anti-roll bar = barra antirollio, " +
    "ride height = altezza da terra, spring = molla, damper = ammortizzatore, bump = compressione, rebound = estensione, camber = campanatura, " +
    "toe-in = convergenza, toe-out = divergenza, brake bias = ripartizione di frenata, traction control = controllo di trazione (TC), " +
    "differential = differenziale, rear wing = alettone posteriore, corner entry = ingresso curva, mid-corner = centro curva, " +
    "exit = uscita curva, grip = aderenza, tyre pressure = pressione degli pneumatici, gear ratio = rapporto del cambio",
  pt:
    "understeer = subesterço, oversteer = sobre-esterço, downforce = pressão aerodinâmica, drag = arrasto, anti-roll bar = barra estabilizadora, " +
    "ride height = altura do carro, spring = mola, damper = amortecedor, bump = compressão, rebound = retorno, camber = cambagem, " +
    "toe-in = convergência, toe-out = divergência, brake bias = balanço de freio, traction control = controle de tração (TC), " +
    "differential = diferencial, rear wing = asa traseira, corner entry = entrada de curva, mid-corner = meio de curva, " +
    "exit = saída de curva, grip = aderência, tyre pressure = pressão dos pneus, gear ratio = relação de marcha",
  ru:
    "understeer = недостаточная поворачиваемость, oversteer = избыточная поворачиваемость, downforce = прижимная сила, drag = лобовое сопротивление, anti-roll bar = стабилизатор, " +
    "ride height = клиренс, spring = пружина, damper = амортизатор, bump = сжатие, rebound = отбой, camber = развал, " +
    "toe-in = положительное схождение, toe-out = отрицательное схождение, brake bias = баланс тормозов, traction control = трекшн-контроль (TC), " +
    "differential = дифференциал, rear wing = заднее антикрыло, corner entry = вход в поворот, mid-corner = середина поворота, " +
    "exit = выход из поворота, grip = сцепление, tyre pressure = давление в шинах, gear ratio = передаточное число",
  pl:
    "understeer = podsterowność, oversteer = nadsterowność, downforce = docisk aerodynamiczny, drag = opór aerodynamiczny, anti-roll bar = stabilizator, " +
    "ride height = prześwit, spring = sprężyna, damper = amortyzator, bump = kompresja, rebound = odbicie, camber = pochylenie koła, " +
    "toe-in = zbieżność, toe-out = rozbieżność, brake bias = balans hamulców, traction control = kontrola trakcji (TC), " +
    "differential = mechanizm różnicowy, rear wing = tylne skrzydło, corner entry = wejście w zakręt, mid-corner = środek zakrętu, " +
    "exit = wyjście z zakrętu, grip = przyczepność, tyre pressure = ciśnienie w oponach, gear ratio = przełożenie biegu",
  nl:
    "understeer = onderstuur, oversteer = overstuur, downforce = downforce, drag = luchtweerstand, anti-roll bar = stabilisatorstang, " +
    "ride height = rijhoogte, spring = veer, damper = demper, bump = ingaande demping, rebound = uitgaande demping, camber = camber, " +
    "toe-in = toespoor, toe-out = uitspoor, brake bias = rembalans, traction control = tractiecontrole (TC), " +
    "differential = differentieel, rear wing = achtervleugel, corner entry = insturen, mid-corner = midden van de bocht, " +
    "exit = uitkomen van de bocht, grip = grip, tyre pressure = bandendruk, gear ratio = overbrengingsverhouding",
};

export function lexiconText(lang: string): string {
  const l = LEXICON[lang.slice(0, 2)];
  return l ? `Use these exact vehicle-dynamics terms in ${LANG_NAME[lang.slice(0, 2)]}: ${l}. ` : "";
}

/**
 * Lecture de l'app par règles de dynamique (anglais) : sens et effet de chaque
 * écart mesurable, puis tendances nettes. Donnée à l'IA comme référence, pour
 * qu'elle ne contredise pas le sens d'un réglage (ex. répartition vers l'arrière).
 */
export function ruleFactsText(diffs: SetupDiffSection[]): string {
  const r = compareByRules(diffs);
  const en = lab.en as unknown as {
    cmp: { name: Record<string, string>; fx: Record<string, Record<string, string>>; axis: Record<string, Record<string, string>> };
    profiles: { why: Record<string, Record<string, string>> };
  };
  const lines = r.changes
    .filter((c) => c.dir !== 0 && !isNeutralRule(c.id))
    .map((c) => {
      const way = c.dir > 0 ? "up" : "down";
      const fx = en.profiles.why[c.id]?.[way] ?? en.cmp.fx[c.id]?.[way] ?? "";
      return `- ${en.cmp.name[c.id] ?? c.id}: ${c.a} → ${c.b}. ${fx}`;
    });
  const trends = r.trends.map((tr) => `- B ${en.cmp.axis[tr.axis]?.[tr.score > 0 ? "pos" : "neg"] ?? tr.axis} (score ${tr.score > 0 ? "+" : ""}${tr.score})`);
  if (!lines.length && !trends.length) return "";
  return [
    "App rule-based reading (vehicle dynamics; AUTHORITATIVE for the direction of each change, B compared with A):",
    ...lines,
    trends.length ? "Net tendencies of B compared with A:" : "",
    ...trends,
  ]
    .filter(Boolean)
    .join("\n");
}

function side(label: string, x: CompareSide): string {
  return [
    `Setup ${label}: "${x.name.replace(/\.svm$/i, "")}" — car ${x.car} (${x.carClass}), track folder ${x.circuit}, type ${x.setupType || "?"}`,
    x.bestLap != null && x.bestLap > 0 ? `  best lap of the linked session: ${formatTime(x.bestLap)}` : "  no linked session (no lap time known)",
    x.notes ? `  driver notes: ${x.notes.slice(0, 300)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildCompareMessages(args: { a: CompareSide; b: CompareSide; diffs: SetupDiffSection[]; lang: string; style?: string; detail?: CompareDetail }): AIMessage[] {
  const { a, b, diffs, lang, style, detail = "full" } = args;
  const lng = LANG_NAME[lang.slice(0, 2)] ?? "English";
  const { lines, total } = diffLines(diffs);
  const themes = diffThemes(diffs);
  const headings =
    total === 0
      ? "The two setups are identical: say so in one sentence, with no heading per theme. "
      : `Write a '## ' heading ONLY for these themes, which each have at least one change: ${themes.join(", ")}. ` +
        "Never write a heading or a bullet about a theme that has no change, and never write that something does not change. ";
  const system =
    "You are a race engineer for Le Mans Ultimate. The driver compares two car setups (A and B). " +
    "Explain what the differences do to the car's behaviour, grouped by theme, per corner phase when relevant " +
    "(braking, entry, mid-corner, exit, straights). Then say when to prefer A and when to prefer B. " +
    "Use ONLY the values given: never invent numbers, never claim a lap time that is not given. " +
    "Quote each value exactly as the game shows it in the list (e.g. 'P3', '7.0 deg'); never write an index or notch number " +
    "(a '(notch N)' after a word is for your reasoning only), except for a value written only 'notch N' (the game shows no value for it). " +
    LMU_GARAGE_TEXT +
    " Stiffness, wing angle, differential locking, ride height, packer thickness and aid level rise with the notch. " +
    scopeText(a, b) +
    " " +
    headings +
    "When an 'App rule-based reading' is given, follow it for the direction and effect of each change and never contradict it; " +
    "your job is to group, explain and conclude. " +
    (detail === "full"
      ? "Cover EVERY setting listed as different, each at least once (one short bullet: the change, its effect, the corner phase), " +
        "grouped by theme; group very similar changes (e.g. the four dampers of one axle) in one bullet. " +
        "Format: Markdown — a two-sentence summary, then the '## ' headings per theme (in the target language) with bullet points, " +
        "then a '## ' heading on when to prefer A and when to prefer B. At most 700 words. "
      : "Format: short Markdown — a one-sentence summary, then a few '## ' headings (in the target language) with " +
        "bullet points, at most 250 words. ") +
    "No setup advice beyond these two files. Follow-up questions from the driver are about these two setups: answer them briefly, same rules. " +
    lexiconText(lang) +
    `Write in ${lng}.`;
  const user = [
    side("A", a),
    side("B", b),
    expertProfileText(`${a.carClass} ${a.car}`, a.circuit),
    style ? `Driver preference: ${style}` : "",
    ruleFactsText(diffs),
    total === 0
      ? "The two setups are identical (no setting differs)."
      : `Settings that differ (${total}${total > lines.length ? `, first ${lines.length} shown` : ""}; format "theme | [section] key: A = shown value → B = shown value"):\n${lines.join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

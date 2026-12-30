/**
 * Unités du Coach IA (D-97, module pur). Les contextes sont écrits en métrique ; en impérial,
 * c'est l'app qui convertit les valeurs avant l'envoi — jamais le modèle, qui se trompe en
 * calculant — et une consigne finale donne les unités à employer.
 */
import { activeUnits, toUnit, unitDigits, unitName, type UnitKind, type Units } from "@/lib/units";
import type { AIMessage } from "./types";

type Rule = [kind: UnitKind, unit: string, name: string, scale?: number];

/** Unités écrites dans les contextes et les consignes ; « mm/s », « N/mm » et « 2 min » n'y sont pas. */
const RULES: Rule[] = [
  ["speed", "(?:km/h|км/ч)", "mph"],
  ["temp", "°C", "°F"],
  ["pressure", "kPa", "psi"],
  ["pressure", "bar", "psi", 100],
  ["mm", "mm(?!/)", "in"],
  ["km", "km(?!/)", "mi"],
  ["dist", "(?:m|м)(?![/²³])", "ft"],
  ["vol", "L", "gal"],
];

/**
 * Un nombre de °C suivi ou précédé de ces mots est un ÉCART, écrit sans signe (« 22 °C de plus »,
 * « inner edge 14°C hotter ») : converti sans le +32 (A-11). Contextes en anglais, consignes et
 * messages dans les 9 langues.
 */
const DIFF_AFTER =
  "(?:hotter|colder|warmer|cooler|higher|lower|more|less|above|below|apart|difference|gap|spread|off target" +
  "|de plus|de moins|plus (?:chaud|froid|haut|bas)|d['’]écart|de différence|au-dessus|au-dessous|en dessous" +
  "|más|menos|por encima|por debajo|de diferencia|mehr|weniger|wärmer|kälter|heißer|kühler|höher|niedriger|Unterschied" +
  "|in più|in meno|più|meno|sopra|sotto|di differenza|a mais|a menos|mais (?:quente|fri[ao])|acima|abaixo|de diferença" +
  "|meer|minder|kouder|heter|hoger|lager|verschil|więcej|mniej|cieplej|zimniej|goręcej|wyżej|niżej|powyżej|poniżej|różnicy" +
  "|больше|меньше|теплее|горячее|холоднее|выше|ниже|разницы)(?!\\p{L})";
const DIFF_BEFORE =
  "(?:écart|différence|difference|gap|spread|diferencia|differenza|scarto|diferença|Unterschied|Differenz|verschil|różnica|разница)(?: (?:of|de|di|von|van))? ?(?:: ?)?";

const NUM = "[-−+±~≈]?\\d+(?:[.,]\\d+)?";

function convertNum(raw: string, kind: UnitKind, scale: number, u: Units): string {
  const m = /^([-−+±~≈]?)(\d+)(?:([.,])(\d+))?$/.exec(raw);
  if (!m) return raw;
  const neg = m[1] === "-" || m[1] === "−";
  const v = toUnit(kind, Number(`${m[2]}.${m[4] ?? "0"}`) * scale * (neg ? -1 : 1), u);
  const digits = scale > 1 ? 1 : unitDigits(kind, m[4]?.length ?? 0, u);
  const text = Math.abs(v).toFixed(digits);
  return `${neg ? (v < 0 ? m[1] : "") : m[1]}${m[3] === "," ? text.replace(".", ",") : text}`;
}

/** Texte envoyé au modèle, valeurs converties (« 320→100 km/h » → « 199→62 mph »). */
export function aiUnitText(text: string, u: Units = activeUnits()): string {
  if (!u.mph && !u.imperial) return text;
  let out = text;
  // Écart signé (« +12°C vs avg ») : converti sans le +32 de la température absolue (U-7).
  if (u.imperial) out = out.replace(/(?<![\p{L}\d.,:])([+±])(\d+(?:[.,]\d+)?)(\s?)°C(?![\p{L}\d])/gu, (_a, sign: string, n: string, gap: string) => `${sign}${convertNum(n, "dtemp", 1, u)}${gap}°F`);
  if (u.imperial) {
    const gapF = (_a: string, n: string, gap: string) => `${convertNum(n, "dtemp", 1, u)}${gap}°F`;
    out = out.replace(new RegExp(`(?<![\\p{L}\\d.,:→–/])(?<!(?<!\\p{L})(?:at|à|bei|op) )(\\d+(?:[.,]\\d+)?)(\\s?)°C(?=\\s${DIFF_AFTER})`, "giu"), gapF);
    out = out.replace(new RegExp(`(?<=(?<!\\p{L})${DIFF_BEFORE})(\\d+(?:[.,]\\d+)?)(\\s?)°C(?![\\p{L}\\d])`, "giu"), gapF);
  }
  for (const [kind, unit, name, scale = 1] of RULES) {
    if (kind === "speed" ? !u.mph : !u.imperial) continue;
    // Nombre seul, ou suite (« 320→100 », « 25–50 ») qui partage l'unité.
    const rx = new RegExp(`(?<![\\p{L}\\d.,:])(${NUM}(?:\\s?(?:→|–|/)\\s?${NUM})*)(\\+?)(\\s?)${unit}(?![\\p{L}\\d])`, "gu");
    out = out.replace(rx, (all, nums: string, plus: string, gap: string) => {
      // « +2L » = deux tours d'écart ; les litres sont écrits avec une espace.
      if (kind === "vol" && !gap) return all;
      const conv = nums.replace(/([→–/]\s?)?([-−+±~≈]?\d+(?:[.,]\d+)?)/g, (_x, sep: string | undefined, n: string) => `${sep ?? ""}${convertNum(n, kind, scale, u)}`);
      return `${conv}${plus}${gap}${name}`;
    });
    // Unité nommée sans nombre (« speeds in km/h ») : vitesses et températures seulement.
    if (kind === "speed" || kind === "temp") out = out.replace(new RegExp(`(?<![\\p{L}/])${unit}(?![\\p{L}\\d])`, "gu"), name);
  }
  return out;
}

/** Consigne lue en dernier : quelles unités employer. `kept` : données laissées telles quelles. */
function unitsNote(u: Units, kept: boolean): string {
  const list = [
    unitName("speed", u),
    unitName("temp", u),
    unitName("dist", u),
    unitName("vol", u) === "gal" ? "US gallons" : "L",
    ...(u.imperial ? ["psi"] : []),
  ].join(", ");
  return kept
    ? `# Units\nThe driver reads ${list}. Give speeds, temperatures and distances in these units. Keep every setup value exactly as written in the data.`
    : `# Units\nThe driver uses ${list}. The data above is ALREADY in these units: use only them, never convert, never mention other units.`;
}

/**
 * Messages dans les unités du pilote. `kept` (réglages du garage) : les valeurs viennent du jeu
 * telles qu'il les affiche, on n'ajoute que la consigne.
 */
export function aiUnitMessages(messages: AIMessage[], kept = false, u: Units = activeUnits()): AIMessage[] {
  if (!u.mph && !u.imperial) return messages;
  const out = messages.map((m) => ({ ...m, content: kept ? m.content : aiUnitText(m.content, u) }));
  // Dans le prompt système : la fin du dernier message reste au rappel de langue.
  const sys = out.findIndex((m) => m.role === "system");
  const note = unitsNote(u, kept);
  if (sys >= 0) out[sys] = { ...out[sys], content: `${out[sys].content}\n\n${note}` };
  else if (out.length) out[0] = { ...out[0], content: `${note}\n\n${out[0].content}` };
  return out;
}

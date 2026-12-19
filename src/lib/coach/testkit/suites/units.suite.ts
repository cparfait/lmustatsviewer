/**
 * Suite « unités » (D-97) : conversions, réglage du jeu, phrases des dix langues, gallons dits
 * au stand, voix assemblée et texte envoyé au Coach IA. Chaque passage en impérial est remis en
 * métrique, l'état étant partagé avec les autres suites.
 */
import { section, ok, eq, approx } from "../assert";
import { formatGap } from "@/lib/utils";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";
import pt from "@/i18n/pt";
import ru from "@/i18n/ru";
import pl from "@/i18n/pl";
import nl from "@/i18n/nl";
import lab from "@/i18n/lab";
import { loadDict } from "@/i18n/dicts";
import { METRIC, fmtUnit, fromUnit, gameUnits, parseUnitChoice, resolveUnits, setUnits, toUnit, type UnitKind, type Units } from "@/lib/units";
import { UNIT_KEYS, unitKeyOf, unitPhrase, unitTemplate } from "@/lib/unitPhrases";
import { aiUnitMessages, aiUnitText } from "@/lib/ai/aiUnits";
import { checkVoiceAnswer } from "@/lib/ai/voiceGuard";
import { normalize } from "@/lib/engineer/router";
import { parsePitOrder } from "@/lib/engineer/pitRequest";
import { litresFromText } from "@/lib/racePlan/stopTime";
import { segmentTemplates, segmentTemplatesAllUnits } from "@/lib/voiceMessages";
import { factParams, type CareerFact } from "@/lib/careerFacts";

const IMP: Units = { mph: true, imperial: true };
const DICTS: Record<string, unknown> = { fr, en, es, de, it, pt, ru, pl, nl };

function flat(o: unknown, prefix = "", out: Record<string, string> = {}): Record<string, string> {
  for (const [k, v] of Object.entries((o ?? {}) as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[key] = v;
    else if (v && typeof v === "object") flat(v, key, out);
  }
  return out;
}

/** Dictionnaire de la langue, avec sa partie `lab.*` rangée à part. */
const dictOf = (lang: string, dict: unknown) => ({ ...flat((lab as Record<string, unknown>)[lang], "lab"), ...flat(dict) });

/** Variable suivie d'une unité métrique : la phrase affiche une mesure. */
const MEASURE =
  /\{\{\s*\w+\s*\}\}[\s\u00a0\u202f]?(?:km\/h|км\/ч|°C|kPa|кПа|km|км|mm|мм|m|м|L|л|litres?|liters?|litros?|litri|litro|Litern?|литр\p{L}*|litr\p{L}*|mètres?|metres?|meters?|metros?|metri|Metern?|метр\p{L}*|metr\p{L}*|kilom\p{L}*|километр\p{L}*)(?![\p{L}/'’])/u;

/** Phrases où l'unité est celle du choix proposé ou du jeu, jamais convertie. */
const KEPT = new Set<string>([]);

export async function run(): Promise<void> {
  section("Unités — conversions et réglage");
  eq(fmtUnit("speed", 212), "212 km/h", "métrique inchangé");
  eq(fmtUnit("speed", 212, 0, IMP), "132 mph", "212 km/h");
  eq(fmtUnit("temp", 30, 0, IMP), "86°F", "30 °C");
  eq(fmtUnit("dtemp", 5, 0, IMP), "9°F", "un écart de 5 °C n'est pas 41 °F");
  eq(fmtUnit("pressure", 172, 0, IMP), "24.9 psi", "pression au dixième");
  eq(fmtUnit("vol", 40, 1, IMP), "10.6 gal", "40 L, comme le jeu");
  eq(fmtUnit("perLap", 3.2, 2, IMP), "0.85 gal", "conso au centième");
  eq(toUnit("sayDist", 50, IMP), 160, "pieds dits à la dizaine");
  for (const k of ["speed", "dist", "km", "mm", "temp", "dtemp", "vol", "pressure"] as UnitKind[]) {
    approx(fromUnit(k, toUnit(k, 37.5, IMP), IMP), 37.5, 1e-9, `aller-retour ${k}`);
  }
  const ukGame = gameUnits({ speedKph: false, measurement: 0 }, METRIC);
  eq(`${ukGame.mph} ${ukGame.imperial}`, "true false", "jeu en mph, le reste en métrique");
  eq(gameUnits({ speedKph: null, measurement: null }, IMP).mph, true, "jeu illisible : dernières unités connues");
  eq(resolveUnits("game", "imperial", ukGame).imperial, true, "reste imposé, vitesse du jeu");
  eq(resolveUnits("metric", "game", ukGame).mph, false, "vitesse imposée en km/h");
  eq(resolveUnits("imperial", "metric", METRIC).imperial, false, "mph avec le reste en métrique");
  eq(parseUnitChoice("n'importe quoi"), "game", "réglage abîmé : celui du jeu");

  section("Unités — aucune phrase à unité oubliée, dix langues");
  for (const [lang, dict] of Object.entries(DICTS)) {
    const all = dictOf(lang, dict);
    const missed = Object.entries(all).filter(([k, v]) => MEASURE.test(v) && !unitKeyOf(k) && !KEPT.has(k)).map(([k]) => k);
    eq(missed.join(" "), "", `${lang} : phrases à unité hors de la liste`);
    // Plus aucune unité métrique dans une phrase convertie.
    const left = Object.entries(all)
      .filter(([k]) => unitKeyOf(k))
      .filter(([k, v]) => MEASURE.test(unitTemplate(v, lang, IMP, k.startsWith("live."))))
      .map(([k]) => k);
    eq(left.join(" "), "", `${lang} : unité métrique restée après conversion`);
  }
  const frFlat = dictOf("fr", fr);
  const unknown = Object.keys(UNIT_KEYS).filter((k) => !Object.keys(frFlat).some((f) => f === k || f.startsWith(`${k}_`)));
  eq(unknown.join(" "), "", "la liste ne cite que des phrases existantes");
  for (const [k, kinds] of Object.entries(UNIT_KEYS)) {
    const src = frFlat[k] ?? Object.entries(frFlat).find(([f]) => f.startsWith(`${k}_`))?.[1] ?? "";
    for (const v of Object.keys(kinds)) if (!["temp", "lo", "hi"].includes(v)) ok(src.includes(`{{${v}}}`), `${k} : variable « ${v} » présente`);
  }
  const later = (lang: string) => unitPhrase("live.vCmpBrakeLater", flat(DICTS[lang])["live.vCmpBrakeLater"], { m: 8 }, lang, IMP) ?? "";
  ok(/25/.test(later("fr")) && /pied/.test(later("fr")), `fr en pieds : ${later("fr")}`);
  ok(/25/.test(later("en")) && /feet|ft/.test(later("en")), `en en pieds : ${later("en")}`);
  eq(unitPhrase("live.vCmpBrakeLater", "{{m}} m", { m: 8 }, "fr", METRIC), null, "métrique : phrase laissée telle quelle");

  section("Unités — gallons dits au stand");
  const litres = (said: string, lang: string) => {
    const f = parsePitOrder(normalize(said, lang), lang)?.fuel;
    return f?.kind === "litres" ? f.value : null;
  };
  for (const [lang, said] of [
    ["fr", "mets 10 gallons"],
    ["en", "put 10 gallons"],
    ["es", "pon 10 galones"],
    ["de", "tank 10 gallonen"],
    ["it", "metti 10 galloni"],
    ["pt", "coloca 10 galões"],
  ] as const) {
    approx(litres(said, lang) ?? 0, 37.85, 0.02, `${lang} : « ${said} »`);
  }
  approx(litresFromText("10.6gal/18 laps") ?? 0, 40.1, 0.1, "menu du jeu en gallons");

  section("Unités — voix assemblée");
  for (const lang of ["fr", "en"]) {
    await loadDict(lang);
    const metric = segmentTemplates(lang);
    ok(metric.length > 0, `${lang} : phrases à assembler chargées`);
    setUnits(IMP);
    const imperial = segmentTemplates(lang);
    setUnits(METRIC);
    eq(imperial.length, metric.length, `${lang} : autant de morceaux`);
    ok(imperial.some((e, i) => e.text !== metric[i].text), `${lang} : morceaux réécrits en impérial`);
    const all = new Set(segmentTemplatesAllUnits(lang).map((e) => `${e.key}|${e.text}`));
    ok(imperial.every((e) => all.has(`${e.key}|${e.text}`)), `${lang} : les paquets préenregistrés couvrent les deux unités`);
  }

  section("Unités — Coach IA");
  const ai = (s: string, u = IMP) => aiUnitText(s, u);
  eq(ai("apex 90 km/h — your best here 95 km/h (-5 km/h)"), "apex 56 mph — your best here 59 mph (-3 mph)", "vitesses et écart");
  eq(ai("320→100 km/h"), "199→62 mph", "suite de vitesses");
  eq(ai("FL 85°C · rain 20%"), "FL 185°F · rain 20%", "températures");
  eq(ai("fuel 40.0 L, 3.20 L/lap"), "fuel 10.6 gal, 0.85 gal/lap", "carburant");
  eq(ai("lap 1:53.760, +2L, L7, P3, 45 laps"), "lap 1:53.760, +2L, L7, P3, 45 laps", "temps, tours et places intacts");
  eq(ai("stop in 2 min, damper 50 mm/s, 120 N/mm"), "stop in 2 min, damper 50 mm/s, 120 N/mm", "minutes et vitesses d'amortisseur intactes");
  eq(ai("braking point at 1.20 km, 15 m later"), "braking point at 0.75 mi, 49 ft later", "distances");
  eq(ai("speed 200 km/h, fuel 40 L", { mph: true, imperial: false }), "speed 124 mph, fuel 40 L", "vitesse seule en mph");
  const msgs = [
    { role: "system" as const, content: "Speeds in km/h." },
    { role: "user" as const, content: "apex 90 km/h" },
  ];
  ok(aiUnitMessages(msgs, false, METRIC) === msgs, "métrique : messages inchangés");
  const conv = aiUnitMessages(msgs, false, IMP);
  ok(conv[0].content.startsWith("Speeds in mph.") && /ALREADY/.test(conv[0].content), "consigne des unités dans le prompt système");
  eq(conv[1].content, "apex 56 mph", "contexte converti");
  eq(aiUnitMessages(msgs, true, IMP)[1].content, "apex 90 km/h", "réglages du garage : valeurs laissées");
  const ctx = "Tyre temp (carcass): FL 85°C · FR 85°C · RL 85°C · RR 85°C\napex 90 km/h";
  const guard = (answer: string) => checkVoiceAnswer({ answer, sources: `${ctx}\n${aiUnitText(ctx, IMP)}`, question: "my tyres?", lang: "en" });
  eq(guard("Your tyres are at 185 degrees."), null, "valeur convertie reconnue par le garde-fou");
  eq(guard("Your tyres are at 240 degrees.")?.reason, "number", "valeur inventée toujours refusée");

  section("Unités — audit du 2026-12-19 (U-1 à U-7)");
  const KMH_IMP: Units = { mph: false, imperial: true };
  eq(unitTemplate("à 100 km/h, 3 km plus loin", "fr", KMH_IMP), "à 100 km/h, 2 mi plus loin", "U-1 : vitesse laissée en km/h, « km » seul converti");
  eq(unitTemplate("100 километров в час", "ru", KMH_IMP, true), "100 километров в час", "U-1 : russe à la voix, vitesse laissée");
  eq(unitTemplate("above 200 km/h", "en", IMP), "above 124 mph", "U-2 : vitesse écrite en dur convertie une fois");
  const fact = (kind: CareerFact["kind"], value: number, value2: number) => ({ kind, value, value2, track: "", text: "", timestamp: 0 }) as unknown as CareerFact;
  eq(String(factParams(fact("distance", 12346, 10), "en", IMP).km), "7,671", "U-3 : distance convertie avant les milliers");
  eq(String(factParams(fact("distance", 12346, 10), "en", METRIC).km), "12,346", "U-3 : métrique inchangé");
  eq(ai("Fuel: 45.2 L / 90.0 L"), "Fuel: 11.9 gal / 23.8 gal", "U-4 : carburant à bord converti");
  eq(ai("hottest FL (+12°C vs avg)"), "hottest FL (+22°F vs avg)", "U-7 : écart de température sans le +32");
  ok(!/53/.test(ai("+12°C vs avg")), "U-7 : écart non traité en température absolue");
  section("Audit I-6 — retenue de minute");
  eq(formatGap(59.9996), "1:00.000", "59,9996 s : « 1:00.000 », jamais « 60.000s »");
  eq(formatGap(59.9994), "59.999s", "juste sous la minute");
}

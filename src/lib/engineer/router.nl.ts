/**
 * Lexique néerlandais du routeur (module pur). Les intentions s'écrivent en orthographe
 * normale (normalisées à l'assemblage, nombres compris) ; les motifs, déjà sans accents
 * (« één » → 1, « coëfficiënt » → « coefficient »), comme le texte qu'ils lisent.
 *
 * Même forme que les lexiques russe et polonais (`SlavicLex`), sauf les nombres : ici
 * l'unité précède la dizaine, soudée (« vijfentwintig ») ou non (« vijf en twintig »).
 */

import { cross, type LexDef, type SlavicLex } from "./router.slavic";

// ── Nombres ──────────────────────────────────────────────────────────────────

const UNITS = ["", "een", "twee", "drie", "vier", "vijf", "zes", "zeven", "acht", "negen"];
const TEENS = ["tien", "elf", "twaalf", "dertien", "veertien", "vijftien", "zestien", "zeventien", "achttien", "negentien"];
const TENS: Record<string, number> = { twintig: 20, dertig: 30, veertig: 40, vijftig: 50, zestig: 60, zeventig: 70, tachtig: 80, negentig: 90 };

/** Cardinaux de 0 à 999 tels qu'ils s'écrivent soudés, sans accents (« tweeentwintig »). */
function cardinals(): Record<string, number> {
  const out: Record<string, number> = {};
  UNITS.forEach((u, i) => i && (out[u] = i));
  TEENS.forEach((w, i) => (out[w] = 10 + i));
  for (const [t, tv] of Object.entries(TENS)) {
    out[t] = tv;
    UNITS.forEach((u, i) => i && (out[`${u}en${t}`] = tv + i));
  }
  const below = Object.entries(out);
  UNITS.forEach((u, i) => {
    if (i === 1) return;
    const head = `${u}honderd`;
    const base = 100 * Math.max(1, i);
    out[head] = base;
    for (const [w, v] of below) {
      out[head + w] = base + v;
      if (v < 13) out[`${head}en${w}`] = base + v;
    }
  });
  out.nul = 0;
  return out;
}

export const NL_CARDINALS: Record<string, number> = cardinals();

/** « Eerste » à « negenennegentigste », sans accents. */
function ordinals(): Map<string, number> {
  const out = new Map<string, number>();
  const small = ["", "eerste", "tweede", "derde", "vierde", "vijfde", "zesde", "zevende", "achtste", "negende", "tiende", "elfde", "twaalfde"];
  small.forEach((w, i) => i && out.set(w, i));
  TEENS.forEach((w, i) => i > 2 && out.set(`${w}de`, 10 + i));
  for (const [t, tv] of Object.entries(TENS)) {
    out.set(`${t}ste`, tv);
    UNITS.forEach((u, i) => i && out.set(`${u}en${t}ste`, tv + i));
  }
  out.set("honderdste", 100);
  return out;
}
const NL_ORD = ordinals();

/** Ordinaux restés en mots (1 à 9) : une place. « Tiende » est aussi un dixième. */
export const NL_ORDINALS: Record<string, number> = Object.fromEntries([...NL_ORD].filter(([, n]) => n <= 9));

/** Après un ordinal, ces mots en font un chiffre (« derde bocht » → « 3 bocht »). */
const AFTER_ORD = /^(ronde|bocht|plaats|plek|positie|sector|versnelling|chicane|stint)$/;

/** Diminutifs courants à la radio (« twintig litertjes », « twee rondjes »). */
const DIMINUTIVE: Record<string, string> = {
  uurtje: "uur", uurtjes: "uur", minuutje: "minuut", minuutjes: "minuten", secondje: "seconde", secondjes: "seconden",
  rondje: "ronde", rondjes: "ronden", litertje: "liter", litertjes: "liter", liters: "liter", bandjes: "banden", bandje: "band",
  bochtje: "bocht", stopje: "stop", tiendes: "tienden", percent: "procent",
};

/** Nombre lu à partir de `i` : [valeur, premier indice non lu], ou null. */
function numberAt(toks: string[], i: number): [number, number] | null {
  const v = Object.hasOwn(NL_CARDINALS, toks[i] ?? "") ? NL_CARDINALS[toks[i]] : undefined;
  if (v === undefined) return null;
  const unit = v >= 1 && v <= 9;
  // « Honderd vijf en twintig », « twee honderd ».
  const hundreds = unit && toks[i + 1] === "honderd" ? 100 * v : v >= 100 && v % 100 === 0 ? v : 0;
  if (hundreds) {
    const next = unit ? i + 2 : i + 1;
    const rest = numberAt(toks, toks[next] === "en" ? next + 1 : next);
    return rest && rest[0] > 0 && rest[0] < 100 ? [hundreds + rest[0], rest[1]] : [hundreds, next];
  }
  // L'unité avant la dizaine, en mots séparés (« vijf en twintig » = 25).
  if (unit && toks[i + 1] === "en" && TENS[toks[i + 2]] !== undefined) return [TENS[toks[i + 2]] + v, i + 3];
  return [v, i + 1];
}

/** Dictée ponctuée : virgule décimale (« 1,5 »). */
export const dutchDigits = (text: string): string => text.replace(/(\d),(\d)/g, "$1.$2");

/** Nombres et durées en lettres → chiffres, dans une suite de mots sans accents. */
export function foldDutch(raw: string[]): string[] {
  const toks = raw.map((w) => (Object.hasOwn(DIMINUTIVE, w) ? DIMINUTIVE[w] : w));
  const out: string[] = [];
  const isNum = (w: string | undefined) => !!w && /^\d+(\.\d+)?$/.test(w);
  /** « 2 en 1 » en fin de sortie, suivi d'un demi : l'entier, retiré de la sortie. */
  const takeWhole = (): number | null => {
    const at = out.length;
    if (out[at - 1] !== "1" || out[at - 2] !== "en" || !isNum(out[at - 3])) return null;
    const n = Number(out[at - 3]);
    out.length = at - 3;
    return n;
  };
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i];
    const next = toks[i + 1] ?? "";
    // « Een kwartier », « drie kwartier ».
    if (w === "kwartier") {
      out.push(String(15 * (isNum(out[out.length - 1]) ? Number(out.pop()) : 1)), "minuten");
      continue;
    }
    if (w === "halfuur" || ((w === "half" || w === "anderhalf") && next === "uur")) {
      if (w !== "halfuur") i++;
      const whole = w === "anderhalf" ? 1 : takeWhole();
      // « Een half uur » : l'article part avec lui.
      if (whole === null && out[out.length - 1] === "1") out.pop();
      out.push(String(60 * (whole ?? 0) + 30), "minuten");
      continue;
    }
    if (w === "half" || w === "halve") {
      const whole = takeWhole();
      if (whole !== null) {
        out.push(`${whole}.5`);
        continue;
      }
      if (next === "minuut" || next === "seconde") {
        if (out[out.length - 1] === "1") out.pop();
        out.push(...(next === "minuut" ? ["30", "seconden"] : ["0.5", "seconde"]));
        i++;
        continue;
      }
    }
    if (w === "anderhalve" || w === "anderhalf") {
      out.push("1.5");
      continue;
    }
    // « Derde bocht », « 25ste ronde », « vijf en twintigste ».
    const unit = numberAt(toks, i)?.[0] ?? 0;
    const tens = unit >= 1 && unit <= 9 && next === "en" ? NL_ORD.get(toks[i + 2] ?? "") : undefined;
    const split = tens !== undefined && tens >= 20 && tens < 100 && tens % 10 === 0 ? tens + unit : undefined;
    const typed = /^(\d{1,3})(?:e|de|ste)$/.exec(w);
    const ord = split ?? (typed ? Number(typed[1]) : NL_ORD.get(w));
    if (ord !== undefined) {
      if (split !== undefined) i += 2;
      if (AFTER_ORD.test(toks[i + 1] ?? "")) out.push(String(ord));
      // « Twee tiende » : des dixièmes, pas une place.
      else if ((ord <= 9 && !typed) || (w === "tiende" && isNum(out[out.length - 1]))) out.push(w);
      else out.push(`${ord}e`);
      continue;
    }
    const n = numberAt(toks, i);
    if (!n) {
      out.push(w);
      continue;
    }
    // « Een liter of twintig » : une vingtaine de litres, pas un litre.
    const thing = toks[n[1]] ?? "";
    const about = n[0] === 1 && toks[n[1] + 1] === "of" && /^(liter|minuut|ronde|seconde|procent)$/.test(thing) ? numberAt(toks, n[1] + 2) : null;
    if (about && about[0] > 1) {
      out.push(String(about[0]), thing === "minuut" ? "minuten" : thing.replace(/^(ronde|seconde)$/, "$1n"));
      i = about[1] - 1;
      continue;
    }
    out.push(String(n[0]));
    i = n[1] - 1;
  }
  return out;
}

// ── Intentions ───────────────────────────────────────────────────────────────

/** Formes équivalentes ajoutées à chaque tournure du lexique (elles se disent toutes). */
const SAME: [RegExp, string][] = [
  [/\bronden\b/g, "rondes"],
  [/\bpitstop(s?)\b/g, "pit stop$1"],
  [/\bmijn\b/g, "m'n"],
  [/\b(voor|achter|laat|help|geef|coach|maak) mij\b/g, "$1 me"],
  [/\bauto\b(?!')/g, "wagen"],
  [/\bauto's\b/g, "wagens"],
  [/\brijd ik\b/g, "rij ik"],
  [/\balleen (?=mijn|m'n|de|het|bij|voor|tijdens|als)/g, "enkel "],
];
function variants(list: string[]): string[] {
  let out = list;
  for (const [re, to] of SAME) out = out.flatMap((x) => [...new Set([x, x.replace(re, to)])]);
  return [...new Set(out)];
}

const TC = ["tc", "t c", "tee cee", "tractiecontrole", "tractie controle", "traction control"];
const ABS = ["abs", "a b s"];
const COME_IN = ["binnen", "binnenkomen", "binnen komen", "naar binnen", "naar binnen komen", "naar binnen gaan", "de pits in", "de pit in", "de box in", "naar de box", "stoppen", "pitten", "boxen", "een pitstop maken"];
const RIVAL_WHO = ["de leider", "de koploper", "hij", "de auto voor mij", "de auto achter mij", "mijn voorligger", "mijn achterligger", "mijn tegenstander", "mijn rivaal"];
const ALERTS = ["de waarschuwingen", "alle waarschuwingen", "de waarschuwing", "de meldingen", "alle meldingen", "de alarmen", "alle alarmen", "mijn alarmen", "het alarm"];
const ON_WHEEL = ["op het stuur", "aan het stuur", "op mijn stuur"];
const AS_BEFORE = ["zoals eerst", "zoals vroeger", "zoals altijd", "zoals voorheen", "zoals gewoonlijk"];

const BASE: LexDef[] = [
  { id: "status", family: "status", idioms: ["hoe sta ik ervoor", "hoe staan we ervoor", "hoe sta ik er voor", "hoe staan we er voor", "hoe staat het ervoor", "waar sta ik", "waar staan we", "samenvatting", "geef me een samenvatting", "stand van zaken", "wat is de situatie", "wat is de status", "situatie", "status", "overzicht", "geef me een overzicht", "hoe gaat het", "hoe loopt de race", "hoe gaat de race", "hoe ligt de race"] },
  { id: "ahead", family: "gap", idioms: [...cross(["wie"], ["is", "zit", "rijdt", "ligt", "heb ik"], ["", "er"], ["voor mij", "vlak voor mij"]), "voor mij", "auto voor mij", "rijder voor mij", "degene voor mij", "auto ervoor", "voorligger", "mijn voorligger", "wie is mijn voorligger", "mijn voorganger", "wie zit er voor", "wie rijdt er voor", "wie is er voor"] },
  { id: "behind", family: "gap", idioms: [...cross(["wie"], ["is", "zit", "rijdt", "ligt", "heb ik"], ["", "er"], ["achter mij", "vlak achter mij"]), "achter mij", "auto achter mij", "rijder achter mij", "degene achter mij", "auto erachter", "achterligger", "mijn achterligger", "wie volgt mij", "wie volgt me", "wie zit er in mijn nek", "wie duwt me", "wie jaagt op me", "wie zit er achter", "wie rijdt er achter", "wie is er achter"] },
  { id: "gap", family: "gap", idioms: ["wat is het gat", "hoe groot is het gat", "het gat", "wat is het verschil", "hoe groot is het verschil", "het verschil", "de verschillen", "wat zijn de verschillen", "mijn verschillen", "hoe groot is mijn voorsprong", "mijn voorsprong", "hoeveel voorsprong", "hoe groot is mijn achterstand", "mijn achterstand", "hoeveel achterstand", "hoeveel lig ik voor", "hoeveel lig ik achter", "hoeveel sta ik voor", "hoeveel sta ik achter", "hoe ver lig ik achter", "hoe ver lig ik voor", "hoe ver zit hij", "hoe ver is de leider", "hoe ver rijdt hij", "hoe ver achter", "gat naar voren", "gat naar achteren", "gat voor", "gat achter", "hoeveel seconden tot", "hoeveel seconden naar", "hoeveel seconden achter", "hoeveel seconden voor"], subjects: ["gat", "gaten", "verschil", "verschillen", "voorsprong", "achterstand", "afstand", "gap"], cues: ["hoe", "hoeveel", "wat", "welk", "welke", "voor", "achter", "met", "op", "naar", "tot", "tussen"] },
  { id: "closing", family: "rival", idioms: ["kom ik dichterbij", "kom ik dichter bij", "kom ik dichter", "ik kom dichterbij", "komt hij dichterbij", "komt hij dichter", "hij komt dichterbij", "komt hij eraan", "loop ik in", "loop ik op hem in", "ik loop in", "ik loop op hem in", "loopt hij in", "loopt hij op mij in", "loopt hij op me in", "hij loopt in", "rijdt hij weg", "rijdt hij van me weg", "hij rijdt weg", "loopt hij weg", "loopt hij uit", "loop ik uit", "rijd ik van hem weg", "haal ik hem bij", "win ik terrein", "win ik tijd op hem", "maak ik het gat dicht", "wordt het gat kleiner", "wordt het gat groter"] },
  { id: "rival", family: "rival", idioms: ["mijn rivaal", "mijn tegenstander", "mijn concurrent", "het gevecht", "mijn gevecht", "het duel", "mijn duel", "met wie vecht ik", "tegen wie vecht ik", "met wie ben ik in gevecht", "met wie strijd ik", "tegen wie rijd ik", "wie is mijn rivaal", "rivaal", "gevecht", "duel", "tegenstander"] },
  { id: "position", family: "position", idioms: ["welke positie", "op welke positie", "wat is mijn positie", "mijn positie", "welke plaats", "op welke plaats", "mijn plaats", "welke plek", "op welke plek", "hoeveelste ben ik", "hoeveelste lig ik", "hoeveelste sta ik", "hoeveelste zijn we", "hoeveelste liggen we", "mijn klassering", "waar sta ik in het klassement", "lig ik op kop", "liggen we op kop", "lig ik aan de leiding", "liggen we aan de leiding", "ga ik aan de leiding", "lig ik voorop", "liggen we voorop", "lig ik eerste", "liggen we eerste", "ben ik eerste", "zijn we eerste", "sta ik eerste"], subjects: ["positie", "plaats", "plek", "klassement"], cues: ["welke", "wat", "mijn", "waar"] },
  { id: "classLeader", family: "position", idioms: ["wie leidt", "wie leidt er", "wie is de leider", "de leider", "leider in", "eerste in", "de koploper", "wie is de koploper", "koploper", ...cross(["wie ligt", "wie rijdt", "wie gaat", "wie staat", "wie is"], ["", "er"], ["aan de leiding", "op kop", "voorop", "eerste", "bovenaan"]), "wie wint", "wie is er aan het winnen", "wie is aan het winnen"] },
  { id: "sessionBest", family: "pace", idioms: ["snelste ronde van de sessie", "snelste ronde van de race", "snelste ronde van het veld", "beste ronde van de sessie", "beste ronde van de race", "snelste tijd van de sessie", "beste tijd van de sessie", "snelste ronde", "wie is de snelste", "wie is er het snelst", "wie is het snelst", "wie rijdt het snelst", "wie rijdt er het snelst", "wie heeft de snelste ronde", "wie reed de snelste ronde"] },
  { id: "pace", family: "pace", idioms: ["mijn laatste ronde", "laatste ronde", "mijn vorige ronde", "vorige ronde", "mijn beste ronde", "beste ronde", "mijn snelste ronde", "mijn tempo", "mijn rondetijd", "mijn laatste rondetijd", "mijn gemiddelde", "wat was mijn tijd", "wat is mijn tijd", "wat is mijn beste tijd", "wat reed ik", "hoe snel was mijn ronde", "hoe snel was ik"], subjects: ["tempo", "racetempo", "rondetijd", "rondetijden"], cues: ["mijn", "wat", "welk", "welke", "hoe"] },
  { id: "stopsDone", family: "pit", idioms: [...cross(["hoeveel stops", "hoeveel pitstops"], ["heb ik", "hebben we"], ["al", "al gemaakt", "gemaakt", "al gedaan", "gedaan", "al gehad", "gehad", "er al op zitten"]), "hoeveel stops waren er al", ...cross(["hoe vaak", "hoeveel keer"], ["ben ik", "zijn we"], ["", "al"], ["gestopt", "binnen geweest", "binnengekomen", "in de pits geweest", "naar binnen gegaan"]), "gemaakte stops", "stops gemaakt"] },
  { id: "stops", family: "pit", idioms: ["hoeveel stops", "hoeveel pitstops", "hoeveel stops nog", "hoeveel stops moet ik nog", "aantal stops", "aantal pitstops", ...cross(["hoe vaak", "hoeveel keer"], ["moet ik", "moeten we"], ["", "nog"], ["binnen", "stoppen", "naar binnen", "binnenkomen"])] },
  {
    id: "pitWindow", family: "pit",
    idioms: [
      ...cross(["wanneer", "in welke ronde", "welke ronde"], ["moet ik", "moeten we", "mag ik", "kan ik", "ga ik", "gaan we", "moet ik nu", "moet ik precies"], COME_IN),
      ...cross(["wanneer", "in welke ronde", "welke ronde"], ["kom ik binnen", "komen we binnen", "stop ik", "stoppen we", "pit ik", "pitten we", "box ik", "boxen we"]),
      // Subordonnée (« zeg me wanneer ik moet stoppen »).
      ...cross(["wanneer", "in welke ronde"], ["ik moet", "we moeten", "ik best"], ["binnenkomen", "stoppen", "pitten", "boxen"]),
      ...cross(["wanneer", "in welke ronde"], ["ik", "we"], ["binnen", "naar binnen", "de pits in"], ["moet", "moeten", "mag", "kan"]),
      ...cross(["moet ik", "moeten we"], ["", "nu", "deze ronde", "nog"], COME_IN),
      ...cross(["kom ik", "komen we", "ga ik", "gaan we"], ["nu", "deze ronde", "volgende ronde"], ["binnen", "naar binnen", "de pits in"]),
      ...cross(["wanneer is"], ["", "mijn", "de"], ["pitstop", "stop", "volgende stop", "volgende pitstop"]),
      "wanneer de pits in", "wanneer naar binnen", "pitvenster", "pit venster", "het pitvenster", "pit window", "tot wanneer", "tot welke ronde", "ik kom wanneer binnen", "ik stop wanneer", "ik moet wanneer binnen",
    ],
  },
  {
    id: "pit", family: "pit",
    idioms: [
      ...cross(["als ik", "als we"], ["", "nu", "deze ronde"], ["binnenkom", "binnen kom", "binnenkomen", "naar binnen ga", "naar binnen gaan", "stop", "stoppen", "pit", "pitten"]),
      ...cross(["waar kom ik", "waar komen we"], ["terug", "terug op de baan", "weer op de baan", "eruit", "er uit", "buiten", "uit na de stop", "uit na de pitstop"]),
      ...cross(["op welke positie", "op welke plaats", "op welke plek"], ["kom ik terug", "kom ik eruit", "kom ik weer op de baan"]),
      ...cross(["waar lig ik", "waar zit ik", "waar rijd ik"], ["na de stop", "na de pitstop"]),
      ...cross(["hoeveel tijd verlies ik", "hoeveel verlies ik"], ["in de pits", "met een stop", "bij een stop", "met een pitstop", "bij een pitstop"]),
    ],
  },
  { id: "pit", family: "pit", exact: ["pitstop"] },
  { id: "pitWindow", family: "pit", exact: ["kom ik binnen", "ga ik naar binnen", "box ik"] },
  {
    id: "fuel", family: "fuel",
    idioms: [
      "hoeveel brandstof", "hoeveel benzine", "hoeveel liter", "ronden brandstof", "ronden benzine", "hoeveel ronden heb ik nog brandstof", "hoeveel ronden heb ik nog benzine",
      "genoeg brandstof", "genoeg benzine", ...cross(["genoeg brandstof", "genoeg benzine", "genoeg"], ["tot het einde", "tot de finish", "om te finishen", "voor de finish", "om het einde te halen", "om de finish te halen"]),
      "haal ik de finish", "halen we de finish", "haal ik het einde", "halen we het einde", "red ik het tot het einde", "redden we het tot het einde", "red ik het tot de finish", "kom ik aan de finish", "kom ik rond", "kom ik nog rond", "moet ik tanken", "moet ik nog tanken", "hoeveel moet ik tanken",
      "mijn verbruik", "wat is mijn verbruik", "hoeveel verbruik ik", "wat verbruik ik", "hoeveel zit er nog in de tank", "hoe ver kom ik met deze tank",
    ],
    subjects: ["brandstof", "benzine", "naft", "fuel", "tank", "liter", "gallon", "verbruik", "bereik"], cues: ["hoe", "hoeveel", "genoeg", "nog", "welk", "wat", "over", "haal", "resterend", "resterende"],
  },
  { id: "tyreTemp", family: "tyres", idioms: ["bandentemperatuur", "bandentemperaturen", "banden temperatuur", "temperatuur van de banden", "temperatuur van mijn banden", ...cross(["banden"], ["", "te"], ["koud", "warm", "heet"]), "banden op temperatuur", ...cross(["zijn de banden", "zijn mijn banden"], ["", "al", "te"], ["koud", "warm", "heet", "op temperatuur"]), ...cross(["hoe warm zijn", "hoe heet zijn", "hoe koud zijn"], ["de banden", "mijn banden"])] },
  { id: "tyres", family: "tyres", idioms: ["mijn banden", "bandenslijtage", "banden slijtage", ...cross(["slijtage van", "staat van", "toestand van", "conditie van"], ["de banden", "mijn banden"]), ...cross(["hoe zijn", "hoe staat het met", "hoe is het met", "hoe versleten zijn"], ["de banden", "mijn banden"]), "hoe staan de banden ervoor", "hoe houden de banden het", "hoe houden mijn banden het"], subjects: ["banden", "band", "slijtage", "rubber"], cues: ["hoe", "hoeveel", "staat", "toestand", "nog", "wat", "versleten"] },
  { id: "forecast", family: "weather", idioms: ["voorspelling", "weersvoorspelling", "weervoorspelling", "weerbericht", "weersverwachting", "wat is de voorspelling", "gaat het regenen", "gaat het nog regenen", "gaat het straks regenen", "gaat het zo regenen", "komt er regen", "komt er nog regen", "komt er regen aan", "krijgen we regen", "krijgen we nog regen", "wanneer gaat het regenen", "wanneer komt de regen", "wanneer begint het te regenen", "wordt er regen verwacht", "kans op regen", "regenkans", "regen op komst", "wordt het droog", "wanneer wordt het droog", "blijft het droog"] },
  { id: "weather", family: "weather", idioms: ["hoe is het weer", "wat voor weer is het", "het weer", "regent het", "regent het nu", "regent het nog", "baantemperatuur", "baan temperatuur", "asfalttemperatuur", "luchttemperatuur", "temperatuur van de baan", "temperatuur van het asfalt", "hoe warm is de baan", "hoe is de baan", "hoe nat is de baan", "is de baan nat", "is de baan droog", "natte baan", "droge baan", "staat van de baan", "toestand van de baan", "conditie van de baan"], subjects: ["regen", "bewolking"], cues: ["hoe", "wat", "is"] },
  { id: "traffic", family: "traffic", idioms: ["wanneer kom ik in het verkeer", "wanneer kom ik in verkeer", "wanneer kom ik verkeer tegen", "het verkeer", "verkeer", "is er verkeer", "is het druk", "hoe druk is het", "druk op de baan", "achterblijvers", "gedubbelden", "gelapte auto's", "langzamere auto's", "langzame auto's", "tragere auto's", "trage auto's"], subjects: ["verkeer", "achterblijvers"] },
  { id: "coachLess", family: "coach", idioms: ["minder tips", "minder coaching", "minder advies", "minder aanwijzingen", "laat mij rijden", "laat mij gewoon rijden"] },
  { id: "coachMore", family: "coach", idioms: ["meer tips", "meer coaching", "meer advies", "meer aanwijzingen"] },
  { id: "spotterOff", family: "spotter", idioms: ["spotter uit", "schakel de spotter uit", "spotter uitzetten", "spotter uitschakelen", "geen spotter", "geen spotter meer", "zonder spotter"] },
  { id: "spotterOn", family: "spotter", idioms: ["spotter aan", "spotter weer aan", "spotter terug aan", "schakel de spotter in", "schakel de spotter weer in", "spotter aanzetten", "spotter inschakelen"] },
  { id: "spotterStart", family: "spotter", idioms: ["spotter alleen bij de start", "spotter alleen voor de start", "spotter alleen tijdens de start"] },
  { id: "thanks", family: "thanks", exact: ["bedankt", "dank je", "dank je wel", "dankjewel", "dankje", "dank u", "dank u wel", "merci", "thanks", "hartelijk dank", "heel erg bedankt", "dat was het", "dat was alles", "dat is alles", "oké bedankt", "ok bedankt", "top bedankt", "super bedankt", "perfect bedankt"] },
  { id: "damage", family: "damage", idioms: ["heb ik schade", "hebben we schade", "is er schade", "mijn schade", "schade aan de auto", "schade aan mijn auto", "schaderapport", "schade rapport", "welke schade", "hoeveel schade", "hoe erg is de schade", "wat is de schade", "is de auto beschadigd", "is mijn auto beschadigd", "is de auto nog heel", "is er iets kapot", "wat is er kapot", "staat van de auto", "hoe is de auto", "hoe is het met de auto"] },
  { id: "lapsDone", family: "remaining", idioms: [...cross(["hoeveel ronden"], ["heb ik", "hebben we"], ["al", "gereden", "al gereden", "gedaan", "al gedaan"]), "hoeveel ronden reed ik", "in welke ronde", "in welke ronde zitten we", "in welke ronde zit ik", "welke ronde is het", "welke ronde is dit", "welke ronde zitten we", "hoeveelste ronde", "de hoeveelste ronde is dit", "gereden ronden", "ronden gereden"] },
  { id: "remaining", family: "remaining", idioms: ["hoeveel ronden", ...cross(["hoeveel ronden", "hoeveel tijd", "hoeveel minuten", "hoe lang"], ["nog", "heb ik nog", "hebben we nog", "zijn er nog", "is er nog", "moet ik nog", "moeten we nog", "te gaan", "nog te gaan", "nog te rijden", "duurt het nog"]), "ronden te gaan", "nog te gaan", "resterende ronden", "resterende tijd", "resterend", "hoelang nog", "hoeveel tijd", "hoeveel minuten", "wanneer is het afgelopen", "wanneer is de race afgelopen", "wanneer is de finish", "wanneer eindigt de race", "einde van de race", "is dit de laatste ronde", "is het de laatste ronde"] },
  { id: "battery", family: "battery", idioms: ["batterijniveau", "energieniveau", "niveau van de batterij", "stand van de batterij", "mijn batterij", "mijn accu", "virtuele energie", "mijn energie", "hoeveel energie", "hoeveel batterij", "hoeveel stroom", "hoe vol is de batterij", "ronden energie", "hoeveel ronden heb ik nog energie"], subjects: ["batterij", "accu", "hybride", "energie", "lading"], cues: ["hoe", "hoeveel", "wat", "welke", "stand", "niveau", "nog"] },
  { id: "brakeBias", family: "brakes", idioms: ["rembalans", "rem balans", "remverdeling", "rem verdeling", "remkrachtverdeling", "brake bias", "balans van de remmen"] },
  { id: "brakeTemp", family: "brakes", idioms: ["remtemperatuur", "remtemperaturen", "rem temperatuur", "schijftemperatuur", "temperatuur van de remmen", "temperatuur van mijn remmen", "temperatuur van de remschijven", ...cross(["remmen"], ["", "te"], ["heet", "warm", "koud"]), ...cross(["hoe warm zijn", "hoe heet zijn"], ["de remmen", "mijn remmen"]), "remmen oververhit", "oververhitten de remmen", "oververhitten mijn remmen", "raken de remmen oververhit"] },
  { id: "brakeWear", family: "brakes", idioms: ["remblokken", "remblokjes", "rem blokken", "mijn remblokken", "remslijtage", "slijtage van de remmen", "slijtage van de remblokken", "slijtage van mijn remblokken", "staat van de remmen", "mijn remmen", "hoe zijn de remmen", "hoe zijn mijn remmen", "hoe staat het met de remmen"] },
  {
    id: "rivalStops", family: "pit",
    idioms: [
      ...cross(["wanneer stopt", "wanneer pit"], RIVAL_WHO),
      ...cross(["wanneer komt", "wanneer gaat"], RIVAL_WHO, ["binnen", "naar binnen"]),
      ...cross(["is", "heeft"], RIVAL_WHO, ["gestopt", "al gestopt", "al binnen geweest"]),
      ...cross(["hoeveel stops heeft", "hoeveel pitstops heeft"], RIVAL_WHO, ["", "gemaakt", "al gemaakt", "nog"]),
      ...cross(["hoe vaak heeft", "hoe vaak is"], RIVAL_WHO, ["gestopt", "al gestopt"]),
      "stops van de leider", "stops van de koploper", "stops van de tegenstanders", "stops van de concurrenten", "stint van de leider",
    ],
  },
  {
    id: "tyreChange", family: "tyres",
    idioms: [
      "welke banden", "op welke banden", "welke band", "hoeveel banden", ...cross(["welke banden"], ["wisselen", "moet ik wisselen", "wisselen we", "moet ik nemen", "nemen we", "moeten erop", "raad je aan"]),
      "regenbanden of slicks", "slicks of regenbanden", "regen of slicks", "slicks of regen", "zacht of medium", "medium of zacht", "zacht of hard", "medium of hard", "hard of medium", "hard of zacht", "zachte of harde", "zachte of medium", "medium of harde",
      ...cross(["moet ik", "moeten we", "gaan we", "zal ik", "zullen we"], ["banden wisselen", "de banden wisselen", "nieuwe banden nemen", "van banden wisselen", "naar regenbanden", "op regenbanden", "naar slicks", "op slicks"]),
      "wisselen we banden", "wisselen we de banden", "wisselen we van banden", "heb ik nieuwe banden nodig", "zijn er nieuwe banden nodig",
    ],
  },
  { id: "stayOut", family: "command", idioms: ["ik blijf buiten", "we blijven buiten", "blijf buiten", "ik blijf nog buiten", "ik blijf op de baan", "we blijven op de baan", "ik kom niet binnen", "we komen niet binnen", "ik kom nog niet binnen", "ik ga niet naar binnen", "we gaan niet naar binnen", "ik stop niet", "ik stop nog niet", "we stoppen niet", "ik rijd door", "ik rij door", "negatief ik blijf buiten"] },
  { id: "watchCancel", family: "command", idioms: [...cross(["annuleer", "verwijder", "wis", "vergeet"], ALERTS), "waarschuwingen annuleren", "meldingen annuleren", "alarmen annuleren", "alle alarmen wissen", "waarschuwingen wissen"] },
  { id: "ackBox", family: "command", exact: ["begrepen", "roger", "ok", "oké", "okay", "helder", "duidelijk", "alles duidelijk", "ontvangen", "verstaan", "genoteerd", "in orde", "komt goed", "komt in orde", "gekopieerd", "copy", "ik kom binnen", "ik kom naar binnen", "ik kom erin", "box", "box box", "box box box"] },
  { id: "yes", family: "command", exact: ["ja", "jawel", "ja graag", "graag", "ja hoor", "ja klopt", "klopt", "dat klopt", "ok", "oké", "okay", "juist", "inderdaad", "precies", "correct", "bevestigd", "ik bevestig", "bevestig", "affirmatief", "doe maar", "ja doe maar", "doe dat", "ja doe dat", "akkoord", "goed", "is goed", "ja is goed", "prima", "ja prima", "perfect", "zeker", "absoluut", "tuurlijk", "natuurlijk", "toe maar", "in orde"] },
  { id: "no", family: "command", exact: ["nee", "neen", "negatief", "nee bedankt", "nee dank je", "annuleer", "annuleren", "nee annuleer", "laat maar", "nee laat maar", "vergeet het", "vergeet het maar", "liever niet", "nu niet", "niet nu", "nee niet nu", "niet doen", "nee niet doen", "doe maar niet", "doe het niet", "hoeft niet", "nee hoeft niet", "toch niet"] },
  { id: "radioBattle", family: "radio", idioms: ["ik ben in gevecht", "we zijn in gevecht", "ik zit in een gevecht", "ik zit in een duel", "ik vecht", "we vechten", "ik ben aan het vechten", "we zijn aan het vechten", "we zijn aan het duelleren", "gevechtsmodus", "duelmodus", "laat mij vechten"] },
  { id: "radioHome", family: "radio", idioms: ["breng de auto thuis", "breng de auto naar huis", "breng hem thuis", "we brengen de auto thuis", "we brengen de auto naar huis", "we brengen hem thuis", "de auto naar huis brengen", "de auto thuisbrengen", "de auto thuis brengen", "veilig naar de finish", "veilig naar het einde", "gewoon uitrijden", "rustig uitrijden", "we rijden hem uit"] },
  { id: "radioEssential", family: "radio", idioms: [...cross(["alleen"], ["het belangrijkste", "het essentiële", "het noodzakelijke", "het nodige", "als het belangrijk is"]), "praat minder", "minder praten", "minder radio", "minder berichten", "minder meldingen", "minder gepraat"] },
  { id: "radioQuiet", family: "radio", idioms: ["radiostilte", "stilte tot ronde", "stil tot ronde", "laat me met rust", "laat mij met rust", "praat niet tegen me", "praat niet tegen mij", "praat niet meer", "niet meer praten", "stop met praten", "geen meldingen meer", "geen berichten meer"] },
  { id: "radioNormal", family: "radio", idioms: [...cross(["je mag", "je kunt", "je kan"], ["weer praten", "terug praten", "opnieuw praten"]), "praat maar weer", "meldingen weer aan", "berichten weer aan", "terug naar normaal", "het gevecht is voorbij", "het gevecht is gedaan", "het duel is voorbij"] },
  { id: "lapPrefEvery", family: "lapPref", idioms: ["rondetijd elke ronde", "rondetijden elke ronde", "elke ronde de rondetijd", "elke ronde mijn rondetijd", "elke ronde mijn tijd", "elke rondetijd", "iedere rondetijd", "alle rondetijden", "iedere ronde mijn tijd"] },
  { id: "lapPrefEvery", family: "lapPref", exact: ["elke ronde", "iedere ronde"] },
  { id: "lapPrefBest", family: "lapPref", idioms: ["alleen mijn beste ronden", "alleen de beste ronden", "alleen mijn snelste ronden", "alleen mijn beste tijden", "alleen de beste tijden"] },
  { id: "lapPrefBest", family: "lapPref", exact: ["alleen de beste", "alleen mijn beste"] },
  { id: "lapPrefNone", family: "lapPref", idioms: ["geen rondetijden", "geen rondetijden meer", "geen tijden meer", "stop met rondetijden", "stop met de rondetijden"] },
  { id: "lapPrefNone", family: "lapPref", exact: ["geen", "geen enkele"] },
  { id: "lapPrefAuto", family: "lapPref", idioms: [...cross(["rondetijden"], AS_BEFORE), "normale rondetijden", "rondetijden weer normaal"] },
  { id: "lapPrefAuto", family: "lapPref", exact: AS_BEFORE },
  { id: "coachMe", family: "coach", idioms: ["coach mij", "help mij beter te worden", "help mij beter worden", "help mij sneller te worden", "help mij sneller worden", "help mij verbeteren", "maak mij sneller", "geef mij een rijtip", "geef mij een tip", "rijtip", "rijadvies", "hoe word ik sneller", "hoe word ik beter", "hoe kan ik sneller", "hoe kan ik sneller rijden", "hoe rijd ik sneller", "hoe ga ik sneller", "wat kan ik beter doen", "wat doe ik fout"] },
  { id: "whereLose", family: "coach", idioms: ["waar verlies ik", "waar verlies ik tijd", "waar verlies ik de meeste tijd", "waar laat ik tijd liggen", "waar kan ik tijd winnen", "mijn zwakke punt", "mijn zwakke punten", "in welke bocht verlies ik", "in welke bochten verlies ik", "in welke bocht verlies ik tijd"] },
  { id: "setupTrial", family: "coach", idioms: ["werkt de setup", "werkt de nieuwe setup", "is de nieuwe setup beter", "is de setup beter", "houden we deze setup", "houden we de setup", "hoe is de nieuwe setup", "werkt de afstelling", "is de nieuwe afstelling beter"] },
  { id: "pressures", family: "pressure", idioms: ["bandenspanning", "bandenspanningen", "bandendruk", "banden spanning", "mijn bandenspanning", ...cross(["druk", "spanning", "bandenspanning"], ["voor", "voorin", "vooraan", "achter", "achterin", "achteraan", "in de banden", "in mijn banden", "van de banden", "van mijn banden"]), "hoeveel druk", "hoeveel bar", "mijn druk", "de spanningen"], subjects: ["spanning", "spanningen", "bandenspanning", "bandendruk", "druk"], cues: ["hoeveel", "wat", "welke", "mijn"] },
  { id: "lapValid", family: "penalty", idioms: [...cross(["is", "was"], ["mijn ronde", "de ronde", "deze ronde"], ["geldig", "ongeldig", "geschrapt", "afgekeurd"]), ...cross(["telt"], ["mijn ronde", "de ronde", "deze ronde"]), "mijn ronde geschrapt", "mijn ronde afgekeurd", "ben ik mijn ronde kwijt"] },
  { id: "lapValid", family: "penalty", exact: ["ronde geldig", "ronde ongeldig", "ronde geschrapt"] },
  { id: "trackLimits", family: "penalty", idioms: ["track limits", "track limit", "baanlimieten", "baanlimiet", "baangrenzen", "limieten van de baan", "hoeveel waarschuwingen", "mijn waarschuwingen"] },
  { id: "topSpeed", family: "pace", idioms: ["topsnelheid", "top snelheid", "top speed", "topspeed", "maximumsnelheid", "maximale snelheid", "maximum snelheid", "hoogste snelheid", "vmax", "snelheid op het rechte stuk"] },
  { id: "trackRecord", family: "pace", idioms: ["mijn record", "mijn record hier", "record hier", "baanrecord", "persoonlijk record", "mijn persoonlijk record", "mijn beste tijd hier", "mijn beste ronde hier", "mijn snelste ronde hier", ...cross(["beste ronde", "beste tijd", "snelste ronde"], ["op dit circuit", "op deze baan", "ooit"])] },
  { id: "sectorsVs", family: "coach", idioms: [...cross(["waar verlies ik", "waar win ik"], ["op", "tegen", "tegenover", "ten opzichte van", "tijd op", "tijd tegen"]), "waar is hij sneller", "waar ben ik sneller", "mijn sectoren tegen", "sectoren tegen", "vergelijk de sectoren", "vergelijk mijn sectoren", "sectoren vergelijken", "sectoren vergeleken"] },
  { id: "penaltyStatus", family: "penalty", idioms: ["heb ik een straf", "hebben we een straf", "heb ik straf", "heb ik nog een straf", "heb ik nog straf", "krijg ik een straf", "mijn straf", "welke straf", "wat voor straf", "waarom heb ik een straf", ...cross(["heb ik", "hebben we", "is"], ["mijn straf", "de straf"], ["", "al"], ["uitgezeten", "ingelost"]), "straf uitgezeten", "straf ingelost", "moet ik een straf uitzitten", "moet ik een straf inlossen", "staat er een straf open"] },
  { id: "finishPosition", family: "position", idioms: ["waar eindig ik", "waar eindigen we", "waar ga ik eindigen", "waar finish ik", "waar kom ik aan", ...cross(["op welke plaats", "op welke positie", "op welke plek", "als hoeveelste", "hoeveelste"], ["eindig ik", "finish ik", "ga ik eindigen", "word ik"]), "eindpositie", "einduitslag", "verwachte positie"] },
  { id: "canPush", family: "advice", idioms: [...cross(["kan ik", "mag ik", "moet ik"], ["pushen", "aanvallen", "doorduwen", "doorpushen", "vol gas", "vol gas geven", "gas geven", "harder rijden", "versnellen", "nog harder", "harder"]), ...cross(["kan ik", "moet ik"], ["het tempo verhogen", "het tempo opvoeren"])] },
  { id: "paceVerdict", family: "advice", idioms: ["is mijn tempo goed", "is mijn tempo goed genoeg", "hoe is mijn tempo", "hoe vind je mijn tempo", "klopt mijn tempo", "mijn tempo goed", ...cross(["ben ik"], ["snel", "snel genoeg", "traag", "te traag", "langzaam", "te langzaam"]), "rijd ik goed", "rijd ik snel genoeg", "zit ik op tempo", "lig ik op tempo"] },
  { id: "extendStint", family: "advice", idioms: ["stint verlengen", "mijn stint verlengen", "de stint verlengen", "kan ik verlengen", "langer buiten blijven", "langer doorrijden", "langer doorgaan", "een ronde langer", "nog een ronde", "een ronde extra", "stop uitstellen", "de stop uitstellen", "pitstop uitstellen", "hoe ver kom ik", "hoe ver kan ik nog", ...cross(["hoe lang kan ik"], ["nog", "doorrijden", "nog doorrijden", "buiten blijven", "nog buiten blijven"]), ...cross(["kan ik", "moet ik"], ["buiten blijven", "nog buiten blijven", "doorrijden"]), "hoeveel ronden kan ik nog", "hoeveel ronden kan ik", "hoeveel ronden kunnen we", "hoeveel ronden haal ik", "hoeveel ronden red ik", "hoeveel ronden met wat ik nog heb"] },
  { id: "adviseTc", family: "advice", idioms: [...cross(["welke", "welke stand", "meer", "minder", "hogere", "lagere", "hoeveel"], TC), ...cross(TC, ["omhoog", "omlaag", "hoger", "lager", "verhogen", "verlagen", "stand", "instelling", "advies", "tip", "goed"]), "tractiecontrole", "traction control"] },
  { id: "adviseAbs", family: "advice", idioms: [...cross(["welke", "welk", "welke stand", "meer", "minder", "hogere", "lagere", "hoeveel"], ABS), ...cross(ABS, ["omhoog", "omlaag", "hoger", "lager", "verhogen", "verlagen", "stand", "instelling", "advies", "tip", "goed"])] },
  { id: "adviseBias", family: "advice", idioms: [...cross(["welke"], ["rembalans", "remverdeling", "balans"]), ...cross(["rembalans", "rem balans", "remverdeling", "balans"], ["naar voren", "naar achteren", "naar voor", "naar achter", "meer naar voren", "meer naar achteren", "aanpassen", "verstellen", "verschuiven", "advies"]), "is mijn rembalans goed", "is de rembalans goed"] },
  { id: "adviseMap", family: "advice", idioms: ["welke map", "welke motormap", "welke motor map", "welke mapping", "welke motormapping", "welke motorstand", "map wisselen", "van map wisselen", "map veranderen", "andere map", "zuinige map", "motormap", "motorstand"] },
  { id: "adviseWheel", family: "advice", idioms: [...cross(["wat moet ik"], ["veranderen", "aanpassen", "instellen", "verstellen"], ON_WHEEL), ...cross(["wat moet ik"], ON_WHEEL, ["veranderen", "aanpassen", "instellen", "verstellen"]), ...cross(["wat verander ik", "wat pas ik aan", "wat stel ik in"], ON_WHEEL), "wat moet ik aanpassen", "wat moet ik instellen", "wat moet ik verstellen", "stuurinstellingen", "stuur instellingen", "instellingen op het stuur", "instellingen van het stuur", "elektronica", "de elektronica"] },
  { id: "whyLock", family: "advice", idioms: ["waarom blokkeer ik", "waarom lock ik", "ik blokkeer", "ik blokkeer de wielen", "wielen blokkeren", "de wielen blokkeren", "mijn wielen blokkeren", "blokkerende wielen", "waarom blokkeren de wielen", "waarom blokkeren mijn wielen", "voorwielen blokkeren", "achterwielen blokkeren", "blokkeren", "mijn blokkades"] },
  { id: "canOvertake", family: "advice", idioms: ["kan ik hem inhalen", "kan ik inhalen", "mag ik hem inhalen", "mag ik inhalen", "moet ik hem inhalen", "ga ik hem inhalen", "haal ik hem in", "inhalen", "kan ik erlangs", "kan ik er langs", "kan ik er voorbij", "kan ik voorbij", "kan ik hem voorbij", "kan ik hem pakken", "krijg ik hem te pakken", "kom ik erlangs", "kom ik er langs", "kom ik er voorbij", "kom ik hem voorbij", "kan ik hem voorbijsteken", "kan ik voorbijsteken"] },
  { id: "undercut", family: "advice", idioms: ["undercut", "overcut", "under cut", "over cut", "de undercut", "de overcut", "werkt een undercut", "werkt de undercut", ...cross(["voor hem", "eerder dan hij"], ["binnenkomen", "binnen komen", "naar binnen", "stoppen", "pitten"]), "eerder binnenkomen dan hij", "eerder stoppen dan hij", "later stoppen dan hij", "langer buiten blijven dan hij"] },
  { id: "gearing", family: "advice", idioms: [...cross(["versnellingen", "versnellingsbak", "overbrenging", "overbrengingen", "verzet"], ["te lang", "te kort"]), "op de begrenzer", "in de begrenzer", "tegen de begrenzer", "begrenzer", "toerenbegrenzer", "toeren begrenzer", "mijn overbrenging", "mijn overbrengingen", "mijn versnellingen", "de versnellingsbak", "mijn versnellingsbak"] },
  { id: "repeat", family: "command", exact: ["herhaal", "herhalen", "herhaal dat", "herhaal even", "kun je dat herhalen", "kan je dat herhalen", "kun je herhalen", "nog een keer", "nogmaals", "nog eens", "zeg dat nog eens", "zeg nog eens", "opnieuw", "wat", "wat zei je", "wat zeg je", "wat was dat", "sorry", "pardon", "wablief", "niet verstaan", "ik heb je niet verstaan", "ik verstond je niet", "ik heb het niet verstaan"] },
  { id: "mute", family: "command", exact: ["stil", "stilte", "wees stil", "even stil", "hou je mond", "houd je mond", "mond dicht", "hou op", "zwijg", "zwijgen"] },
  { id: "rateUseful", family: "rate", exact: ["nuttig", "handig", "dat was nuttig", "heel nuttig", "erg nuttig", "goede info", "goede informatie", "bruikbaar"] },
  { id: "rateUseless", family: "rate", exact: ["nutteloos", "onnodig", "overbodig", "zinloos", "niet nuttig", "niet nodig", "dat was niet nodig", "daar heb ik niks aan", "daar heb ik niets aan"] },
  { id: "rateLate", family: "rate", exact: ["te laat", "veel te laat", "dat was te laat", "dat is te laat"] },
  { id: "rateWrong", family: "rate", exact: ["fout", "dat is fout", "dat was fout", "verkeerd", "dat is verkeerd", "klopt niet", "dat klopt niet", "niet waar", "dat is niet waar", "onjuist", "niet juist", "dat is niet juist"] },
];

const INTENTS: LexDef[] = BASE.map((d) => ({
  ...d,
  ...(d.idioms ? { idioms: variants(d.idioms) } : {}),
  ...(d.exact ? { exact: variants(d.exact) } : {}),
}));

// ── Alertes ──────────────────────────────────────────────────────────────────

const TRIGGERS = [
  // « Waarschuw me vijf minuten voor het einde » : sans conjonction.
  ...cross(["waarschuw", "verwittig"], ["me", "mij"]),
  ...cross(["zeg het me", "zeg het", "zeg me", "laat het me weten", "laat me weten"], ["elke keer", "altijd"]),
  ...cross(
    ["zeg", "zeg me", "zeg mij", "zeg het", "zeg het me", "zeg het mij", "waarschuw", "waarschuw me", "waarschuw mij", "verwittig me", "verwittig mij", "geef een seintje", "geef me een seintje", "geef mij een seintje", "geef een melding", "geef me een melding", "laat weten", "laat me weten", "laat het me weten", "laat het weten", "vertel me", "meld", "meld het", "meld me", "roep"],
    ["als", "wanneer", "zodra", "indien"],
  ),
];

// ── Motifs (sans accents) ────────────────────────────────────────────────────

const END = "(?:tot (?:aan )?(?:het (?:einde|eind)|de (?:finish|eindstreep|vlag))|om (?:het (?:einde|eind) |de finish )?te (?:halen|finishen)|om uit te rijden)";
const FUEL = "(?:brandstof|benzine|naft|fuel|energie)";
const FILL = "(?:tank|vul|gooi|doe|giet|geef|neem|laad|zet|voeg)";
const CHG = "(?:wissel|vervang|verander|zet|doe|geef|monteer|leg|steek|neem|pak|gooi)";
const FILLER = "(?: (?:me|mij|er|erop|maar|even|nu|alsjeblieft|dan|ook|de|mijn|m n|onze))*";
const TYRES = "(?:banden|rubber)";
const NEW = "(?:nieuwe|verse)";
const ON = "(?:wisselen|vervangen|erop|er op|eronder|er onder|monteren|nemen|zetten)";
const STOP = "(?:pit ?stop|stop|tankstop|bandenstop|pit|box|boxenstop)";
const WET = "(?:regenbanden|regen banden|natte banden|natweerbanden|wets|regens)";
const DRY = "(?:slicks|droogweerbanden|droge banden)";
const ORDER = "(?:opdracht|order|bevel|commando|wijziging|instelling|verandering)";
/** Verbes qui ouvrent une question devant « ik » ou « we » (« wisselen we de banden »). */
const ASK_VERB =
  "(?:ben|zijn|heb|hebben|had|hadden|was|waren|kom|komen|ga|gaan|haal|halen|red|redden|krijg|krijgen|doe|doen|neem|nemen|wissel|wisselen|tank|tanken|zet|zetten|pak|pakken|stop|stoppen|blijf|blijven|rijd|rij|rijden|vervang|vervangen|repareer|repareren|vul|vullen|gooi|gooien|verlies|verliezen|lig|liggen|sta|staan|zit|zitten|los|lossen)";

/** Négation du néerlandais : surtout après le verbe. « Vergeet niet te tanken » n'en est pas une. */
export const dutchNegated = (norm: string): boolean =>
  / (?:niet|geen|nooit|zonder) /.test(` ${norm} `) && !/ (?:vergeet (?:\w+ ){0,4}niet|niet (?:\w+ ){0,3}vergeten|niet alleen) /.test(` ${norm} `);

export const NL: Omit<SlavicLex, "numbers"> = {
  intents: INTENTS,
  triggers: TRIGGERS,
  notTrigger:
    / (?:wanneer|als|zodra) (?:ik|we|wij) (?:nu |dan |precies )*(?:(?:moet|moeten|mag|mogen|kan|kunnen|best|het best) |(?:naar binnen|binnen|de pits? in|de box in) (?!\d)|(?:binnenkom|binnenkomen) )/,
  entity: {
    classes: [
      ["Hypercar", / (hypercars?|hyper|lmh|lmdh) /],
      ["LMP2", / (lmp ?2|l m p ?2|el em pee ?2|elempe ?2) /],
      ["LMP3", / (lmp ?3|l m p ?3|el em pee ?3|elempe ?3) /],
      ["GT3", / (lm ?gt ?3|gt ?3|g t ?3|gee tee ?3) /],
      ["GTE", / (gte|g t e|gee tee ee) /],
      ["Innovative", / (innovative|nascars?|camaro|garage 56|stock ?cars?) /],
    ],
    overall: / (overall|algemeen|algemene (?:klassement|stand)|totaal|totaalklassement|alle klassen) /,
    pos: [/ (?:p|pee) ?(\d{1,2}) /, / (?:positie|plaats|plek) (\d{1,2}) /, / (\d{1,2}) (?:positie|plaats|plek) /, / (\d{1,2}) ?(?:e|de|ste) /],
    carNo: [
      / (?:nummer|startnummer|nr|auto|wagen|car|#) (\d{1,3}) (?!(?:ronden?|rondes|seconden?) )/,
      // « De 14 » : la voiture, pas « de 4 banden » ni « de 3 ronden ».
      / de (\d{1,3}) (?!(?:nieuwe |verse |zachte |harde |medium |andere |komende |volgende )?(?:banden|wielen|ronden?|rondes|minuten|minuut|seconden?|liter|procent|uur|stops?|auto|auto s|wagens?|bocht\w*|sector\w*|plaats|plek|positie|versnelling|chicane|stint|tienden?) )/,
    ],
    lap: [/ (?:ronde|rondenummer) (\d{1,3}) /, / (?:de|tot|in|na) (\d{1,3}) ronde /],
  },
  watch: {
    time: /(\d+) ?(minuten|minuut|min)(?= )/,
    laps: /(\d+) ?(ronden|rondes|ronde)(?= )/,
    secs: /(\d+(?:\.\d+)?) ?(seconden|seconde|sec)(?= )/,
    fuel: / (brandstof|benzine|naft|fuel|tank|bereik) /,
    // « Binnen 2 seconden » est un écart, pas une entrée aux stands.
    pit: / (stopt|stoppen|pit|pits|pitstop|pitstops|pitstraat|box|boxt|boxen|binnenkomt|binnenkomen|binnengaat|binnen(?! \d)) /,
    rain: / (regen|regent|regenen|regenbui|bui|buien|neerslag|druppelt|druppels|miezert) /,
    ahead: / (voor (?:mij|me|ons)|voorligger|voorganger|vooraan|voorop|ervoor|(?:auto|wagen|gat|verschil|rijder|degene|die) voor) /,
    behind: / (achter|achterligger|achteraan|erachter|achterop) /,
    leader: / (leider|koploper|eerste|op kop|aan de leiding) /,
    battery: / (batterij|accu|hybride|lading) /,
    energy: / (energie) /,
    below: / (?:onder|minder dan|lager dan|beneden|zakt tot|zakt naar|daalt tot|daalt naar|nog maar)(?: de| het)? (\d{1,3}) /,
    above: / (?:boven|meer dan|hoger dan|over|voorbij|stijgt tot|tot)(?: de| het)? (\d{1,3}) /,
    full: / (vol|volle|opgeladen|geladen) /,
    empty: / (leeg|lege|op is|bijna op) /,
    pct: / (procent) /,
    notCharge: / (banden|band|bandenslijtage|slijtage|rem|remmen|remblokken|schade|snelheid) /,
    gapWord: / (gat|verschil|voorsprong|achterstand|afstand|gap|seconden?|tienden?) /,
    less: / (minder dan|onder|binnen|kleiner dan|dichter dan) /,
    end: / (einde|eind|finish|slot|afgelopen) /,
    hours: / (?:(\d{1,2}) )?uur /,
  },
  route: {
    who: / (wie|waar (?:is|zit|rijdt|ligt|staat|blijft)|welke auto is|welke wagen is) /,
    gapTo: / (gat|verschil|voorsprong|achterstand|afstand|gap|hoe ver|hoeveel seconden) /,
    gapToNot: / (tienden?|honderdsten?|sector|sectoren|bocht|bochten|ronden?|rondes|finish|einde|pit ?stop|pits|box) /,
    judgment:
      / (waarom|hoe moet ik|hoe kan ik|zou ik|zouden we|beter om|is het beter|denk je|vind je|volgens jou|raad je|aanraden|adviseer|advies|strategie|heeft het zin|loont het|houden het|houdt het|houd ik het|hou ik het|redden het) /,
    less: /\b(minder)\b/,
    tyreChoice: / (of|welke|moet|moeten|zal|zullen|gaan) /,
    tyreCount: / [24] (?:de |mijn )?(?:banden|wielen) /,
    tyreWear: / (slijtage|bandenslijtage|versleten) /,
    tyreWord: / (banden|bandenslijtage|rubber) /,
    asking: new RegExp(
      "(^| )(?:hoe|hoeveel|wanneer|waarom|waar|wie|welke?|misschien|indien|als (?:ik|we|wij|het|de|er|hij)|of (?:ik|we|wij|het|de|er)" +
        "|wat (?:is|zijn|was|moet|moeten|kan|denk|vind|raad|doen|gaan|voor)" +
        "|(?:moet|moeten|kan|kunnen|mag|mogen|zal|zullen|zou|zouden|hoef|hoeven) (?:ik|we|wij|het|er|de)" +
        "|(?:denk|vind|raad|adviseer) (?:je|jij)|is (?:het|de|er|mijn|m n)|zijn (?:de|er|mijn|m n)" +
        "|(?:ik heb|we hebben)(?!.* nodig))( |$)" +
        `|^(?:(?:en|dus|nou|oke|ok|zeg|box|he) )*(?:${ASK_VERB} (?:ik|we|wij)|(?:is er |hebben we )?genoeg)( |$)`,
    ),
    statement:
      /(^| )(?:(?:de |het )?(?:regen|bui|brandstof|benzine|energie|tank) (?:komt|begint|valt|is|raakt|stopt|wordt|zit)|het (?:regent|begint te regenen|gaat regenen|is droog|wordt droog|is nat|wordt nat|miezert|druppelt)|er (?:komt|is|valt) (?:nog )?regen)( |$)/,
  },
  pit: [
    ["pitFuelEnd", new RegExp(`(^| )(?:${FILL} (?:.* )?${END}|${FUEL} ${END}|vol(?:tanken)? ${END})( |$)`)],
    ["pitFuelAdd", new RegExp(`(^| )(?:(?:tank|vul|gooi|doe|giet|voeg|zet|geef|neem)${FILLER} \\d+ ?(?:l|liter)|\\d+ ?(?:l|liter) (?:${FUEL} )?(?:erbij|er bij|bij|bijvullen|bijtanken|tanken|extra|erin|er in|toevoegen|meer))( |$)`)],
    ["pitEnergy", /(^| )(?:energie (?:op |naar |tot |aanvullen tot )\d+|(?:zet|doe|stel|laad|geef|vul)(?: \w+){0,3} \d{1,3} (?:procent )?(?:virtuele )?energie|(?:zet|stel|laad|vul)(?: \w+){0,3} energie(?: \w+){0,3} \d+)( |$)/],
    ["pitTyresNone", new RegExp(`(^| )(?:geen (?:${NEW} |andere )?(?:banden|bandenwissel)|zonder (?:${NEW} )?(?:banden|bandenwissel)(?: \\w+)?|${CHG}(?: \\w+){0,4} banden(?: \\w+)? niet|banden (?:niet (?:wisselen|vervangen)|laten zitten|laten staan|erop laten|houden)|niet van banden wisselen|(?:hou|houd|laat|behoud)${FILLER} (?:deze |zelfde |oude )?banden(?: \\w+)*|blijf op (?:deze|dezelfde) banden|zelfde banden)( |$)`)],
    ["pitTyresAll", new RegExp(`(^| )(?:${CHG}${FILLER} (?:alle )?(?:4 )?(?:de )?${NEW} ${TYRES}|${CHG}${FILLER} (?:alle 4|alle|4)(?: de| mijn)? ${TYRES}|${CHG}${FILLER} 1 (?:${NEW} )?set(?: ${NEW})? banden|${CHG}${FILLER} 1 ${NEW} set|(?:alle 4|alle|4)(?: de)? ${TYRES} ${ON}|(?:4 )?${NEW} ${TYRES} ${ON}|4 ${NEW} ${TYRES})( |$)`)],
    ["pitTyresFront", new RegExp(`(^| )(?:${CHG}${FILLER} (?:alleen |enkel )?(?:de )?(?:2 )?(?:${NEW} )?(?:voorbanden|banden (?:voor|vooraan|voorin))|(?:${NEW} )?voorbanden ${ON}|${NEW} voorbanden)( |$)`)],
    ["pitTyresRear", new RegExp(`(^| )(?:${CHG}${FILLER} (?:alleen |enkel )?(?:de )?(?:2 )?(?:${NEW} )?(?:achterbanden|banden (?:achter|achteraan|achterin))|(?:${NEW} )?achterbanden ${ON}|${NEW} achterbanden)( |$)`)],
    ["pitWet", new RegExp(`(^| )(?:${CHG}${FILLER} (?:${NEW} )?${WET}|(?:wissel|ga|schakel)(?: \\w+)? naar ${WET}|^(?:box )?naar ${WET}|${WET} ${ON})( |$)`)],
    ["pitDry", new RegExp(`(^| )(?:${CHG}${FILLER} (?:${NEW} )?${DRY}|(?:wissel|ga|schakel)(?: \\w+)? naar ${DRY}|^(?:box )?naar ${DRY}|${DRY} ${ON})( |$)`)],
    ["pitServePenalty", /(^| )(?:(?:de |mijn )?straf (?:inlossen|uitzitten|uitdienen|afhandelen)|(?:los|zit|dien) (?:de |mijn |m n )?straf (?:in|uit))( |$)/],
    ["pitUndo", new RegExp(`(^| )(?:(?:annuleer|vergeet|herroep|schrap) (?:de |het |mijn )?(?:laatste|vorige) ${ORDER}|(?:laatste|vorige) ${ORDER} (?:annuleren|ongedaan maken|terugdraaien|intrekken)|(?:maak|draai|trek) (?:de |het |mijn )?(?:laatste|vorige) ${ORDER} (?:ongedaan|terug|in))( |$)`)],
    ["pitPlan", /(^| )(?:pit ?plan|plan (?:voor|van|bij) (?:de |mijn |onze )?(?:volgende )?(?:pit ?stop|stop|box)|pit ?menu|menu van de pits|wat (?:doen we|gaan we doen|gebeurt er|moeten we doen) (?:in de (?:pits?|box)|bij de (?:volgende )?(?:pit ?stop|stop)|tijdens de (?:pit ?stop|stop)))( |$)/],
  ],
  // « Kun je zeggen of we wisselen » : une demande polie, mais de réponse.
  politeAsk: / (?:(?:kun|kan|wil|zou|wilt|kunt) (?:je|jij|u)(?!.* (?:zeggen|vertellen) )|alsjeblieft|alstublieft|graag) /,
  nextStop: {
    verb: / (bereid|voorbereiden|maak|klaarmaken|klaarzetten|klaarleggen|zet|stel|instellen|programmeer|programmeren|laad|laden|plan|inplannen|regel|regelen|configureer|configureren|pas|toepassen|voer|invoeren|organiseer|leg) /,
    noun: new RegExp(` (?:(?:volgende|eerstvolgende|komende|aankomende|geplande) ${STOP}|${STOP} (?:volgens|uit) (?:de |het |mijn |onze |ons )?(?:strategie|plan)) `),
    apply: new RegExp(` (?:(?:pas|gebruik|volg|laad|voer|activeer) (?:de |het |mijn |onze |ons )?(?:strategie|plan|pit ?plan|stintplan)|(?:strategie|plan|pit ?plan) (?:toepassen|volgen|laden|gebruiken|uitvoeren)|volgens (?:de |het |mijn |onze |ons )?(?:strategie|plan)|${STOP} (?:zoals|als) (?:gepland|afgesproken|voorzien)) `),
  },
  side: {
    side: / (links|rechts|naast (?:me|mij|ons)|ernaast|opzij|zijkant|binnenkant|buitenkant) /,
    who: / (iemand|niemand|auto|auto s|wagen|wagens|vrij|leeg|plek|plaats|ruimte|veilig|iets|alleen|wie) /,
    alone: / (ben ik alleen(?= $)|ben ik vrij|is het vrij(?= $)|is vrij(?= $)|alles vrij|(?:kan|mag) ik (?:weer |terug |nu )*(?:naar (?:links|rechts|de ideale lijn|de lijn)|opschuiven|insturen|invoegen)|(?:kan|mag) ik de deur dicht(?:doen|gooien)?) /,
    not: / (band|banden|linksvoor|rechtsvoor|linksachter|rechtsachter|voor|achter|vooraan|achteraan|wiel|wielen|schade|druk|spanning|rem|remmen|spiegels?|afstand|gat|verschil|ronden?|rondes|positie|klassement|vleugel|bocht|bochten|trekt|hangt|stuurt) /,
    whoOk: /^wie (?:is |zit |rijdt )?(?:er )?(?:(?:links|rechts)(?: van (?:me|mij))?|naast (?:me|mij))$/,
  },
  stopTime: {
    time: / (hoe lang|hoelang|hoeveel tijd|hoeveel seconden|hoeveel minuten|duur van|stilstand|standtijd|reparatietijd|duurt) /,
    what: / (reparatie\w*|repareren|herstelling\w*|herstellen|stop|pit ?stop|pits?|box|stil|stilstand|standtijd) /,
    not: / (tot|voor de (?:pit ?)?stop|nog|verlies|verliezen|verloren|wanneer|over|kan ik|als) /,
  },
  refuseFuel: /^(?!.* maar \d)(?!.* vergeet ).* (?:niet (?:vol)?(?:bij)?(?:tanken|vullen)|(?:tank|vul|doe|gooi|giet)(?: \w+){0,7} niet|geen (?:\w+ )?(?:brandstof|benzine|naft|liter)) /,
  alarm: /(^| )(maak (?:me|mij) wakker|wek (?:me|mij)|wekker|alarm|herinner (?:me|mij)|help (?:me|mij) herinneren)( |$)/,
  note: /(^notitie |(^| )(notitie (?:voor |bij |over )?(?:deze|de|die) bocht|(?:neem|maak) 1 notitie|noteer (?:voor|bij) (?:deze|de) bocht|spraaknotitie|spraakmemo)( |$))/,
  quiet:
    /\b(praat niet|meld (?:me |mij )?(?:geen|niets?)|waarschuw (?:me |mij )?niet|zeg (?:niks|niets)|niet(?: meer)? praten|praat minder|minder praten|niet(?: meer)? over|(?:wees|blijf|hou je|houd je|even) (?:even )?stil|^stil|stilte|radiostilte|zwijg|hou (?:je mond|op)|houd (?:je mond|op)|mond dicht|met rust|rust tot|genoeg over|stop met (?:praten|zeuren|de \w+|het \w+)|geen (?:\w+ )?(?:meldingen|berichten|updates|info|informatie)|minder (?:\w+ )?(?:meldingen|berichten|updates|info|informatie|radio|over))\b/,
};

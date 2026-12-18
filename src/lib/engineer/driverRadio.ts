/**
 * Ce que le PILOTE a dit à la radio pendant la séance, et ce qui a accroché.
 *
 * `radioFeedback` note les annonces de l'ingénieur ; ici, l'inverse : chaque prise de
 * parole (texte reconnu, confiance, réponse ou non), puis des drapeaux calculés sans IA
 * et 1 à 3 conseils au pilote sur sa façon de parler (revue d'après séance).
 *
 * Drapeaux :
 *  - `unsure`    : dictée douteuse (confiance < 0,6 sur plus de 2 mots) ;
 *  - `noAnswer`  : rien de compris ni répondu ;
 *  - `rephrase`  : même demande redite en moins de 30 s (moitié des mots utiles en commun) ;
 *  - `corrected` : l'énoncé suivant commence par « non » / « je voulais dire » ;
 *  - `cut`       : nouvel appui moins de 2,5 s après, réponse abandonnée ;
 *  - `vague`     : nombre sans unité ni cible (« mets-en vingt »), ou deux demandes liées.
 */

import { latinRx, latinize } from "@/lib/latinize";

export interface DriverUtterance {
  at: number;
  text: string;
  confidence: number | null;
  /** Route de la réponse (\`via\` de \`askEngineer\`), vide si rien. */
  via: string;
  answered: boolean;
  /** Une nouvelle question a rendu celle-ci caduque. */
  cancelled: boolean;
}

export type DriverFlag = "unsure" | "noAnswer" | "rephrase" | "corrected" | "cut" | "vague";

export type DriverTip = "waitBeep" | "holdButton" | "unitWithNumber" | "oneAtATime";

const MAX = 400;
const REPHRASE_MS = 30_000;
const CUT_MS = 2_500;

const STOPWORDS = new Set(
  "le la les un une des de du et a au aux en est je tu on il me te mon ma mes ton ta the a an of to is i you my your what how el los las que y de mi tu der die das und ich du mein il lo gli che e di o os as que eu voce meu mnie mne menya nie jest czy dla zeby chto eto moy moya moje moja mnoy tebe ty het een ik jij jouw mijn zijn naar".split(" "),
);

function words(t: string): string[] {
  return latinize(t)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
}

/** Au moins la moitié des mots utiles en commun (sur la plus courte des deux phrases). */
export function similar(a: string, b: string): boolean {
  const A = new Set(words(a));
  const B = new Set(words(b));
  if (A.size < 2 || B.size < 2) return false;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return common * 2 >= Math.min(A.size, B.size);
}

const CORRECTION = /^(non|no|nein|nao|je voulais dire|i meant|quise decir|ich meinte|volevo dire|eu quis dizer|pas ca|not that|nee|neen|ik bedoelde?|niet dat)\b/;
/** Russe et polonais : « но » (mais) et « no dobra » (d'accord) ne corrigent rien. */
const SLAVIC_CORRECTION = latinRx("^(нет|не то|я хотел\\w? сказать|я имел\\w? в виду|nie|chcial[ae]m powiedziec|mialem na mysli|mialam na mysli|chodzilo mi|to znaczy)\\b");
const NOT_CORRECTION = /^(но(?=[\s,]|$)|no[\s,]+(dobra|dobrze|tak|jasne|raczej|pewnie)(?=[\s,.!]|$))/i;
const NUM = "(\\d{1,3}|vingt|trente|quarante|cinquante|twenty|thirty|forty|fifty|veinte|treinta|zwanzig|dreissig|venti|trenta|vinte|trinta|dvadtsat|tridtsat|sorok|pyatdesyat|dwadziescia|trzydziesci|czterdziesci|piecdziesiat|twintig|dertig|veertig|vijftig)";
const BARE_NUMBER = new RegExp(`\\b${NUM}\\b`);
/** L'unité juste après le nombre, ou une cible (« la 7 », « P3 », « tour 12 »). */
const UNIT = new RegExp(
  `\\b${NUM} ?(litres?|liters?|l|gal|gall?ons?|gallone[ns]?|galloni|galones?|galao|galoes|galony|galonow|gallona|gallonov|tours?|laps?|vueltas?|runden?|giri|voltas?|%|pour ?cent|percent|crans?|clicks?|minutes?|min|secondes?|sec|litr|litra|litrov|litry|litrow|krug|kruga|krugov|okrazenie|okrazenia|okrazen|kolek|protsent|protsenta|protsentov|procent|schelchka|schelchkov|klika|klikov|kliki|klikow|minuty|minut|sekundy|sekund|bara|ronden?|rondes|rondjes|klik|klikken|graden|minuut)\\b|\\b(la|le|the|car|el|il|o|p|tour|lap|vuelta|runde|giro|volta|nomer|mashina|krug|pozitsiya|numer|auto|okrazenie|pozycja|bocht|ronde) ?\\d|\\b(?:met|naar|achter|voor|van|is|en) (?:de |auto |wagen |nummer )+\\d`,
);
const TWO_ASKS = /\b(et aussi|et puis|puis|and also|and then|y tambien|y luego|und auch|und dann|e anche|e poi|e tambem|e depois|i esche|a esche|a takzhe|i potom|i jeszcze|a takze|a potem|i potem|en ook|en dan|en daarna|en verder)\b/;

function plain(t: string): string {
  return latinize(t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9% ]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Formulation à risque : nombre sans unité ni cible, ou deux demandes enchaînées. */
export function vague(text: string): boolean {
  const n = plain(text);
  return (BARE_NUMBER.test(n) && !UNIT.test(n)) || TWO_ASKS.test(n);
}

/** Drapeaux d'un énoncé, vu le suivant. */
export function flagsOf(u: DriverUtterance, next: DriverUtterance | null): DriverFlag[] {
  const f: DriverFlag[] = [];
  const n = plain(u.text);
  if (u.confidence != null && u.confidence < 0.6 && n.split(" ").length > 2) f.push("unsure");
  if (!u.answered && !u.cancelled) f.push("noAnswer");
  if (u.cancelled && next && next.at - u.at <= CUT_MS) f.push("cut");
  if (next && next.at - u.at <= REPHRASE_MS) {
    const after = plain(next.text);
    if ((CORRECTION.test(after) || SLAVIC_CORRECTION.test(after)) && !NOT_CORRECTION.test(next.text.trim())) f.push("corrected");
    else if (similar(u.text, next.text)) f.push("rephrase");
  }
  if (vague(u.text)) f.push("vague");
  return f;
}

/** Réflexe conseillé pour chaque drapeau. */
const TIP_OF: Record<DriverFlag, DriverTip> = {
  unsure: "holdButton",
  noAnswer: "waitBeep",
  rephrase: "waitBeep",
  corrected: "holdButton",
  cut: "waitBeep",
  vague: "unitWithNumber",
};

export interface DriverReview {
  count: number;
  flagged: { u: DriverUtterance; flags: DriverFlag[] }[];
  tips: DriverTip[];
}

/** Revue d'une liste d'énoncés : échanges qui ont accroché et 1 à 3 conseils, les plus fréquents d'abord. */
export function reviewDriver(list: readonly DriverUtterance[]): DriverReview {
  const flagged: DriverReview["flagged"] = [];
  const score = new Map<DriverTip, number>();
  list.forEach((u, i) => {
    const flags = flagsOf(u, list[i + 1] ?? null);
    if (!flags.length) return;
    flagged.push({ u, flags });
    for (const fl of flags) {
      const tip = TIP_OF[fl];
      score.set(tip, (score.get(tip) ?? 0) + 1);
    }
    if (TWO_ASKS.test(plain(u.text))) score.set("oneAtATime", (score.get("oneAtATime") ?? 0) + 2);
  });
  const tips = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
  return { count: list.length, flagged, tips };
}

/** Journal de la séance en cours (vidé à chaque nouvelle séance). */
class DriverRadioLog {
  entries: DriverUtterance[] = [];
  private listeners = new Set<() => void>();

  record(u: DriverUtterance): void {
    if (!u.text.trim()) return;
    this.entries.push(u);
    if (this.entries.length > MAX) this.entries.splice(0, this.entries.length - MAX);
    for (const fn of this.listeners) fn();
  }

  reset(): void {
    this.entries = [];
    for (const fn of this.listeners) fn();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const driverRadio = new DriverRadioLog();

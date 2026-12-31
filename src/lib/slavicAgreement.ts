/**
 * Accord du nom avec le nombre dans ce que dit l'ingénieur en russe et en polonais (module pur).
 *
 * Les phrases de la radio insèrent des nombres tels quels (« осталось {{n}} кругов ») : avec 2,
 * il faut « круга », avec 1 « круг ». On corrige à la synthèse et à l'affichage des phrases
 * `live.*`, sur une liste fermée de noms, le mot placé juste après un nombre. Après une préposition du génitif (« около », « około »)
 * tout passe au génitif ; après une préposition de l'accusatif (« через », « za »), 1 prend
 * l'accusatif. Un nombre décimal demande le génitif singulier (« 1,5 круга », « 1,5 okrążenia »).
 */

/** [1 nominatif, 1 accusatif, génitif singulier, 2 à 4, 5 et plus (génitif pluriel)] */
type Forms = [string, string, string, string, string];

const NOUNS: Record<string, Forms[]> = {
  ru: [
    ["круг", "круг", "круга", "круга", "кругов"],
    ["минута", "минуту", "минуты", "минуты", "минут"],
    ["секунда", "секунду", "секунды", "секунды", "секунд"],
    ["час", "час", "часа", "часа", "часов"],
    ["литр", "литр", "литра", "литра", "литров"],
    ["галлон", "галлон", "галлона", "галлона", "галлонов"],
    ["фут", "фут", "фута", "фута", "футов"],
    ["миля", "милю", "мили", "мили", "миль"],
    ["градус", "градус", "градуса", "градуса", "градусов"],
    ["процент", "процент", "процента", "процента", "процентов"],
    ["десятая", "десятую", "десятой", "десятые", "десятых"],
    ["сотая", "сотую", "сотой", "сотые", "сотых"],
    ["позиция", "позицию", "позиции", "позиции", "позиций"],
    ["место", "место", "места", "места", "мест"],
    ["машина", "машину", "машины", "машины", "машин"],
    ["очко", "очко", "очка", "очка", "очков"],
    ["метр", "метр", "метра", "метра", "метров"],
    ["раз", "раз", "раза", "раза", "раз"],
    ["штраф", "штраф", "штрафа", "штрафа", "штрафов"],
    ["остановка", "остановку", "остановки", "остановки", "остановок"],
    ["отличие", "отличие", "отличия", "отличия", "отличий"],
    ["пит-стоп", "пит-стоп", "пит-стопа", "пит-стопа", "пит-стопов"],
  ],
  pl: [
    ["okrążenie", "okrążenie", "okrążenia", "okrążenia", "okrążeń"],
    ["minuta", "minutę", "minuty", "minuty", "minut"],
    ["sekunda", "sekundę", "sekundy", "sekundy", "sekund"],
    ["godzina", "godzinę", "godziny", "godziny", "godzin"],
    ["litr", "litr", "litra", "litry", "litrów"],
    ["galon", "galon", "galona", "galony", "galonów"],
    ["stopa", "stopę", "stopy", "stopy", "stóp"],
    ["mila", "milę", "mili", "mile", "mil"],
    ["stopień", "stopień", "stopnia", "stopnie", "stopni"],
    ["dziesiąta", "dziesiątą", "dziesiątej", "dziesiąte", "dziesiątych"],
    ["setna", "setną", "setnej", "setne", "setnych"],
    ["pozycja", "pozycję", "pozycji", "pozycje", "pozycji"],
    ["miejsce", "miejsce", "miejsca", "miejsca", "miejsc"],
    ["samochód", "samochód", "samochodu", "samochody", "samochodów"],
    ["punkt", "punkt", "punktu", "punkty", "punktów"],
    ["metr", "metr", "metra", "metry", "metrów"],
    ["raz", "raz", "raza", "razy", "razy"],
    ["kara", "karę", "kary", "kary", "kar"],
    ["różnica", "różnicę", "różnicy", "różnice", "różnic"],
    ["postój", "postój", "postoju", "postoje", "postojów"],
  ],
};

export const GENITIVE: Record<string, string[]> = {
  ru: ["около", "до", "без", "от", "из", "после", "меньше", "больше", "менее", "более"],
  pl: ["około", "do", "bez", "od", "z", "niż", "poniżej", "powyżej"],
};
const ACCUSATIVE: Record<string, string[]> = {
  ru: ["через", "за", "на", "в", "ещё", "еще"],
  pl: ["za", "przez", "o", "na", "w", "jeszcze"],
};

/**
 * Forme voulue pour un nombre entier ou décimal déjà écrit en chiffres. Après 1, un complément
 * d'objet déjà accordé reste tel quel : « ты теряешь 1 десятую » (V-5, audit du 31/12).
 */
function pick(f: Forms, num: string, lang: string, before: string, word: string): string {
  if (/[.,]/.test(num)) return f[2];
  const n = Number(num);
  const one = lang === "ru" ? n % 10 === 1 && n % 100 !== 11 : n === 1;
  if (GENITIVE[lang].includes(before)) return one ? f[2] : f[4];
  if (one) return ACCUSATIVE[lang].includes(before) || word === f[1] ? f[1] : f[0];
  const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
  return few ? f[3] : f[4];
}

const rules: Record<string, { rx: RegExp; byWord: Map<string, Forms> }> = {};

function ruleOf(lang: string) {
  if (rules[lang]) return rules[lang];
  const byWord = new Map<string, Forms>();
  for (const f of NOUNS[lang]) for (const w of f) if (!byWord.has(w)) byWord.set(w, f);
  // Formes longues d'abord : « кругов » avant « круг ».
  const words = [...byWord.keys()].sort((a, b) => b.length - a.length).join("|");
  const rx = new RegExp(`(?:(\\p{L}+)\\s+)?(?<![\\p{L}\\d.,:])(\\d+(?:[.,]\\d+)?)(\\s+)(${words})(?!\\p{L})`, "giu");
  return (rules[lang] = { rx, byWord });
}

/** Numéro de virage ou de secteur (« В повороте 2 машина… ») : une étiquette, rien à accorder. */
const LABEL_BEFORE = /^(?:поворот|zakręt|zakręc|сектор|sektor)/i;

/** Accorde les noms comptés ; les autres langues reviennent telles quelles. */
export function agreeCounts(text: string, lang: string): string {
  const l = (lang || "").slice(0, 2).toLowerCase();
  if (!NOUNS[l]) return text;
  const { rx, byWord } = ruleOf(l);
  return text.replace(rx, (_all, before: string | undefined, num: string, gap: string, word: string) => {
    const f = LABEL_BEFORE.test(before ?? "") ? undefined : byWord.get(word.toLowerCase());
    return `${before ? `${before} ` : ""}${num}${gap}${f ? pick(f, num, l, (before ?? "").toLowerCase(), word.toLowerCase()) : word}`;
  });
}

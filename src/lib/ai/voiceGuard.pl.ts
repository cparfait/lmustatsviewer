/**
 * Motifs polonais du contrôle des réponses vocales (`voiceGuard.ts`), écrits sans
 * accents comme le texte comparé (ą→a, ł→l, ż→z…).
 */

import type { GuardTable } from "./voiceGuard.types";

const w = (list: string) => new RegExp(`\\b(?:${list})\\b`);

const OBJ =
  "(?:setup\\w*|ustawieni\\w*|skrzydl\\w*|stabilizator\\w*|sprezyn\\w*|amortyzator\\w*|pochyleni\\w*|zbieznosc\\w*|cisnieni\\w*|opony|opon|oponach|paliw\\w*|zbiornik\\w*|tc|abs|hamulec|hamulc\\w*|balans\\w*|mape|mapa|przeswit\\w*|kontrol\\w* trakcji)";

const TYRES = "(?:opony|opon|ogumienie|gumy)";

/** Radicaux des ordinaux, de 1 à 20 (« na piątym okrążeniu »). */
const ORD =
  "pierwsz drug trzeci czwart piat szost siodm osm dziewiat dziesiat jedenast dwunast trzynast czternast pietnast szesnast siedemnast osiemnast dziewietnast dwudziest".split(" ");
const TENS: Record<string, number> = { dwudziest: 20, trzydziest: 30, czterdziest: 40, piecdziesiat: 50 };
const ORD_LAP = new RegExp(
  `\\b(?:(${Object.keys(TENS).join("|")})(?:e|ym|ego) )?(${ORD.join("|")})(?:e|ie|m|im|ym|ego|iego|go)? (?:okrazeni[eu]|kolk[ou])\\b`,
);
/** « na 5 okrążeniu », « 5. okrążenie », « okrążenie 5 » ; « 3 okrążenia straty » n'en est pas un. */
const LAP_DIGITS =
  /\b(?:okrazeni[eu]|kolk[ou]) (?:numer |nr )?(\d{1,3})(?!\d)|\b(\d{1,3})\.? (?:okrazeniu|kolku)\b|\b(\d{1,3})\. (?:okrazenie|kolko)\b/;

export const GUARD_PL: GuardTable = {
  promise: new RegExp(
    `(?<!\\bnie )\\b(?:ostrzege|uprzedze|powiadomie|dam (?:ci )?znac|powiem(?: ci)?,? (?:kiedy|gdy|jak tylko)|bede (?:cie |ci |to |na )?(?:informowa[cl]\\w*|obserwowa[cl]\\w*|pilnowa[cl]\\w*|sledzi[cl]\\w*|monitorowa[cl]\\w*|uwaza[cl]\\w*|ostrzega[cl]\\w*)|mam (?:to |go )?na oku|sledze|zapamietam|przypomne)\\b` +
      `|\\b(?:zmienie|ustawie|wyreguluje|obnize|podniose|zwieksze|zmniejsze|zaladuje|wczytam|zapisze|zaloze|zatankuje|przygotuje|zmienimy|ustawimy|wczytamy|zalozymy)\\b.{0,40}\\b${OBJ}\\b`,
  ),
  done: w("gotowe|zrobione|zalatwione|ustawione|zmienione"),
  doneObj: new RegExp(`\\b${OBJ}\\b`),
  doneIf: w("kiedy|gdy|jesli|jezeli|jak|po|powiedz"),
  ack: /^(?:przyjete|przyjalem|przyjelam|zrozumialem|zrozumialam|rozumiem|zrozumiano|jasne|dobra|dobrze|okej|w porzadku|zanotowane|zapisane|odebrano)\b[\s,.!-]*(?:[a-z]+)?[\s.!]*$/,
  questionStart:
    /^(?:jak|jaki|jaka|jakie|dlaczego|czemu|ile|co|gdzie|dokad|kiedy|kto|ktory|ktora|ktore|czy|mozesz|powinienem|powinnam|mam zjechac|wystarczy)\b/,
  demand: /^(?:powiedz|podaj|daj|wyjasnij|wytlumacz|pomoz|przypomnij|podpowiedz|doradz)\b/,
  problem: w(
    "podsterown\\w*|nadsterown\\w*|slizga\\w*|zarzuca|ucieka|blokuj\\w*|buksuj\\w*|niestabiln\\w*|nie skreca|nie hamuje|nie jedzie|nie ciagnie|zepsu\\w*|popsu\\w*|myszkuje|wypycha|plywa",
  ),
  where: w("wejsci\\w*|srodek|srodku|wyjsci\\w*|szczyt\\w*|apeks\\w*|wierzcholk\\w*|hamowani\\w*"),
  meta: [
    "(?:wedlug|na podstawie|zgodnie z|sadzac po|patrzac na|jak wynika z) (?:moich |moimi |tych |tymi |naszych |naszymi |twoich |dostepnych )?(?:danych|danymi|dane|liczb|liczbach|telemetrii|telemetria|telemetrie)",
    "z (?:moich |tych |naszych |twoich )?danych wynika,? ze",
    "w (?:moich |tych |naszych |twoich |dolaczonych )?danych",
    "dane (?:pokazuja|wskazuja|mowia|sugeruja|potwierdzaja)",
    "w kontekscie",
  ],
  noDamage: w(
    "brak (?:jakichkolwiek )?uszkodzen|bez (?:zadnych )?uszkodzen|nie (?:masz|ma|widze) (?:zadnych )?uszkodzen|zadnych uszkodzen|(?:auto|samochod|bolid) (?:jest )?(?:cale|caly|nieuszkodzon[ey]|sprawn[ey]|w porzadku)|nieuszkodzon[aey]|nic nie jest uszkodzone",
  ),
  noPenalty: w("brak kary|brak kar|bez kary|bez kar|nie (?:masz|ma) (?:zadnej |zadnych )?(?:kary|kar)|zadnej kary|zadnych kar"),
  coldTyres: w(`zimn\\w* ${TYRES}|${TYRES} (?:(?:masz|sa|jeszcze|wciaz|nadal|ciagle|za) )*(?:zimne|niedogrzane)|niedogrzan\\w* ${TYRES}`),
  hotTyres: w(`(?<!nie )przegrz\\w*|(?:goracych|gorace) ${TYRES}|${TYRES} (?:(?:masz|sa|juz|za|zbyt|bardzo) )*gorace`),
  causeAsk: w("przez(?! (?:ile|cal\\w*|\\d+|jak|ostatni\\w*|kilka))|z powodu|wina|winne|winny|dlatego ze|spowodowan\\w*"),
  causeShort: /^(?:czy to|to przez|to wina) [a-z-]+(?: [a-z-]+)?\s*\??$/,
  causeWords: {
    tyres: w("opona|opony|opon|oponach|oponami|ogumieni\\w*"),
    traffic: w("ruch|ruchu|ruchem|dublowan\\w*|maruder\\w*|tlok\\w*"),
    damage: w("uszkodze\\w*|awari\\w*"),
    fuel: w("paliw\\w*|benzyn\\w*"),
    brakes: w("hamulec|hamulc\\w*"),
    weather: w("deszcz\\w*|wiatr\\w*|pogod\\w*"),
    penalty: w("kara|kary|kare|karze"),
  },
  yesStart: /^(?:tak|no tak|dokladnie|zgadza sie|owszem|pewnie|oczywiscie|racja|zdecydowanie)\b/,
  askTime: w("ile (?:to )?(?:sekund|dziesiatych)|w sekundach|czasowo|roznic\\w* czasow\\w*"),
  askLaps: w("ile (?:jeszcze |zostalo |to )?(?:okrazen|kolek)|w okrazeniach"),
  timeIn:
    /\d:\d{2}|\d ?(?:s|sek|min|h|godz)\b|\b(?:sekund\w*|dziesiat[aey]|dziesiatych|setn[aey]|setnych|tysieczn\w*|minuta|minuty|minut|minute|godzin\w*)\b/,
  lapsIn: w("okrazen\\w*|kolko|kolka|kolek"),
  oneSecond: w("jedn[ae] sekund\\w*|pol sekundy"),
  carNo:
    /(?:^|[^a-z\d])(?:numer(?:u|em|owi|ze)?|nr\.?|samochod\w*|auto|auta|bolid\w*|zaloga|#) ?(\d{1,3})(?![.,:]?\d|\s?(?:%|s\b|sek|okraz|litr|km|procent|dziesiat|pozycj|miejsc|kolk|kolek))|^gdzie (?:jest )?(\d{1,3})\b/g,
  why: w("dlaczego|czemu|z jakiego powodu|skad"),
  lapNumber(p) {
    const m = p.match(LAP_DIGITS);
    if (m) return Number(m[1] ?? m[2] ?? m[3]);
    const o = p.match(ORD_LAP);
    return o ? (o[1] ? TENS[o[1]] : 0) + ORD.indexOf(o[2]) + 1 : null;
  },
};

/** Mots propres au polonais (jugement de langue). */
export const PL_STOP = [
  "nie", "jest", "sie", "masz", "jeszcze", "tylko", "przed", "ale", "dla", "przez", "teraz", "twoje", "twoj", "twoja", "opony", "opon",
  "okrazenie", "okrazenia", "okrazen", "okrazeniu", "sekundy", "sekund", "bez", "juz", "czy", "zeby", "moze", "jedz", "zostan", "trzymaj",
  "hamuj", "paliwa", "paliwo", "toru", "torze", "jak", "gdy", "lub", "oraz", "ktory", "strata", "przewaga", "dwa", "trzy", "konca",
];
/** Mots polonais qui existent aussi en portugais, en anglais ou en italien. */
export const PL_SHARED = ["na", "do", "to", "w", "z", "ze", "o", "i", "a", "po", "od", "za", "ci", "co"];
/** Lettres que seul le polonais emploie parmi les langues de l'app. */
export const PL_LETTERS = /[ąęłśżź]/gi;

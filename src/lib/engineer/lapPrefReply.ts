/**
 * Réponse du pilote à « tes chronos : à chaque tour, seulement les meilleurs, ou
 * aucun ? » (module pur).
 *
 * Hors contexte, « all lap times » ou « only my personal best » ne veulent rien dire de
 * sûr, et « best lap » est une vraie question : l'ingénieur lisait le meilleur temps au
 * lieu de retenir le choix. Tant que la question est ouverte (`questions.ts`,
 * « lapPref »), ces réponses sont rattachées à elle.
 *
 * Garde-fou : **tous** les mots de la phrase doivent être de ceux d'une réponse. « What's
 * my best lap », « my gap every lap » ou « change all tyres » gardent leur chemin.
 */

import { latinRx, latinize } from "@/lib/latinize";
import type { LapPref } from "./prefs";

const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

interface Words {
  /** Choix écarté (« pas à chaque tour ») : retiré avant de chercher le choix retenu. */
  not: RegExp;
  auto: RegExp;
  none: RegExp;
  best: RegExp;
  every: RegExp;
  /** Mots admis autour du choix : politesse, « tour », « chrono », « donne-moi »… */
  filler: string;
}

/** Phrases déjà normalisées : minuscules, sans accents ni apostrophes. */
const WORDS: Record<string, Words> = {
  fr: {
    not: /\bpas (?:a )?(?:(?:chaque|tous les) (?:tours?|fois)|(?:seulement |juste |que )(?:les |mes )?meilleurs?)\b/g,
    auto: /\bcomme (?:avant|d habitude|maintenant)\b/,
    none: /\b(?:aucuns?|aucune|rien|jamais|non merci|(?:pas|plus) (?:de|du|les|mes) (?:chronos?|temps|tours?|tout)|pas du tout)\b/,
    best: /\b(?:meilleurs?|meilleures?|records?|pb|perso)\b/,
    every: /\b(?:chaque|tous|tout|toutes|toute|chacun)\b/,
    filler: "oui ok non alors euh bah ben plutot juste seulement uniquement que a au le la les l mes mon ma tes ton de des du d je j veux voudrais prefere aimerais donne dis annonce moi sera ca tour tours chrono chronos temps fois s il te plait stp merci chef pour et en y personnel personnels",
  },
  en: {
    not: /\bnot (?:(?:every|each|all)(?: the)?(?: single)?(?: laps?| times?)*|(?:just|only)(?: my| the)?(?: personal)? bests?(?: ones?| laps?)?)\b/g,
    auto: /\b(?:as|like) (?:before|usual|now)\b/,
    none: /\b(?:none|nothing|never|neither|no thanks|no thank you|not at all|not any|no(?: more)?(?: lap)?(?: ?times?| laps?))\b/,
    best: /\b(?:bests?|fastest|quickest|pbs?|p bs?|records?)\b/,
    every: /\b(?:every|everyone|each|all|everything)\b/,
    filler: "yes yeah yep ok okay no uh um well so just only a an the my your of them those 1 one ones single lap laps laptime laptimes time times personal and i d ll want would like love prefer take have give tell say me please thanks thank you mate buddy for to in it on go with",
  },
  es: {
    not: /\bno (?:en |a )?(?:(?:cada|todas las) (?:vueltas?|vez)|(?:solo |solamente )(?:los |las |mis )?mejores)\b/g,
    auto: /\bcomo (?:antes|siempre|ahora)\b/,
    none: /\b(?:ningun|ninguno|ninguna|nada|nunca|no gracias|sin (?:tiempos?|vueltas?)|no mas (?:tiempos?|vueltas?))\b/,
    best: /\b(?:mejor|mejores|records?|pb)\b/,
    every: /\b(?:cada|todos|todas|todo|toda)\b/,
    filler: "si vale ok no pues eh solo solamente unicamente en a el la los las mi mis tus de yo quiero quisiera prefiero me da dame dime di tiempo tiempos vuelta vueltas vez crono cronos personal personales por favor gracias y para",
  },
  de: {
    not: /\bnicht (?:(?:jede|alle)(?: runden?)?|nur (?:die |meine )?besten?)\b/g,
    auto: /\bwie (?:vorher|immer|jetzt|bisher)\b/,
    none: /\b(?:keine|keinen|keins|nichts|nie|nein danke|gar nicht)\b/,
    best: /\b(?:beste|besten|bester|bestes|bestzeit|bestzeiten|schnellste|schnellsten|rekorde?|pb)\b/,
    every: /\b(?:jede|jeder|jedes|jeden|alle|alles|immer)\b/,
    filler: "ja ok okay nein also ah nur bloss die der das den meine mein meinen deine von ich will mochte hatte gern gerne lieber sag gib mir bitte danke runde runden rundenzeit rundenzeiten zeit zeiten mal personliche personlichen und fur mehr in",
  },
  it: {
    not: /\bnon (?:a |tutti i |(?:solo |soltanto )(?:i |i miei )?)?(?:ogni giro|giri|migliori)\b/g,
    auto: /\bcome (?:prima|al solito|sempre|adesso|ora)\b/,
    none: /\b(?:nessun|nessuno|nessuna|niente|nulla|mai|no grazie|(?:senza|basta) tempi)\b/,
    best: /\b(?:miglior|migliore|migliori|record|pb)\b/,
    every: /\b(?:ogni|tutti|tutte|tutto|ciascun|ciascuno)\b/,
    filler: "si ok no allora eh solo soltanto solamente a al i il le la gli miei mio tuoi di io voglio vorrei preferisco dammi dimmi mi giro giri tempo tempi volta personale personali per favore grazie e",
  },
  pt: {
    not: /\bnao (?:em |a )?(?:(?:cada|toda|todas as) voltas?|(?:so |apenas )(?:os |as |meus |minhas )?melhores)\b/g,
    auto: /\bcomo (?:antes|sempre|agora)\b/,
    none: /\b(?:nenhum|nenhuma|nada|nunca|nao obrigad[oa]|sem tempos?|chega de tempos?)\b/,
    best: /\b(?:melhor|melhores|recordes?|pb)\b/,
    every: /\b(?:cada|toda|todas|todo|todos|tudo)\b/,
    filler: "sim ok nao entao eh so somente apenas em a o as os meu meus minha minhas seus teus de eu quero queria prefiro me da diz dime fala tempo tempos volta voltas vez pessoal pessoais por favor obrigado obrigada e para",
  },
  ru: {
    not: latinRx("\\bне (?:на |после )?(?:(?:кажд\\w+|все) (?:круг\\w*|раз|времена)|(?:только )?(?:мои )?лучш\\w+)(?=\\s|$)", "g"),
    auto: latinRx("\\bкак (?:раньше|обычно|всегда|сейчас|прежде|было)\\b"),
    none: latinRx("\\b(?:никак\\w+|ничего|никогда|нисколько|нет спасибо|не (?:надо|нужно|говори|хочу)|вообще не (?:надо|нужно)|без (?:времени|времен))\\b"),
    best: latinRx("\\b(?:лучш\\w+|рекорд\\w*|pb|быстрейш\\w+|самый быстрый|самые быстрые)\\b"),
    every: latinRx("\\b(?:кажд\\w+|все|всех|любой)\\b"),
    filler: latinize(
      "да ок окей нет ну э так тогда лучше только лишь просто на в по после и мне мои мой мое моих моем твои я хочу хотел хотела бы давай говори скажи сообщай называй предпочитаю пусть будет это круг круга круге круги кругов время времена времен раз личный личные личных лично пожалуйста спасибо шеф а вообще для",
    ),
  },
  pl: {
    not: /\bnie (?:na |po |co )?(?:(?:kazd\w+|wszystkie|co) (?:okrazeni\w*|kolk\w+|czasy|raz\w*)|(?:tylko )?(?:moje )?najleps\w+)(?=\s|$)/g,
    auto: /\b(?:jak|tak jak) (?:wczesniej|zwykle|zawsze|teraz|dotychczas|przedtem|bylo)\b/,
    none: /\b(?:zadn\w+|nic|nigdy|wcale|nie dziekuje|nie dzieki|nie (?:chce|trzeba|podawaj|mow)|bez czasow)\b/,
    best: /\b(?:najleps\w+|rekord\w*|pb|najszybs\w+|zyciow\w+)\b/,
    every: /\b(?:kazd\w+|wszystkie|wszystko|co (?:okrazenie|kolko))\b/,
    filler:
      "tak ok okej nie no to wiec dobra tylko jedynie po prostu na w po i mi moje moj moja moich twoje ja chce chcialbym chcialabym wole poprosze podawaj mow daj powiedz niech bedzie okrazenie okrazenia okrazeniu okrazen kolko kolka kolku czas czasy czasow raz razem osobiste osobisty prosze dzieki dziekuje szefie a mnie dla",
  },
  nl: {
    not: /\bniet (?:na |in |bij )?(?:(?:elke|iedere|alle) (?:ronden?|rondes|rondjes?|keer|tijden)|(?:alleen |enkel )?(?:de |het |mijn )?beste?)\b/g,
    auto: /\b(?:zoals|net als) (?:eerder|anders|altijd|nu|voorheen|gewoonlijk|gewoon|vroeger|daarvoor|normaal)\b/,
    none: /\b(?:geen(?: enkele?)?|niks|niets|nooit|nee (?:bedankt|dank je|dankjewel)|helemaal niet|hoeft niet|niet nodig|zonder tijden)\b/,
    best: /\b(?:beste?|snelste|records?|pb|pr)\b/,
    every: /\b(?:elke?|iedere?|alle|allemaal|alles|altijd)\b/,
    filler:
      "ja oke ok okay nee neen nou uh eh dus dan maar alleen enkel slechts gewoon liever graag de het een 1 mijn mij me ik wil zou willen heb hebben geef zeg meld noem doe na in van bij op voor en om ronde ronden rondes rondje rondjes rondetijd rondetijden tijd tijden keer persoonlijke persoonlijk alsjeblieft aub bedankt dank je dankjewel maat hoor",
  },
};

/** Choix exprimé par la réponse, ou null si la phrase parle d'autre chose ou hésite. */
export function parseLapPrefReply(norm: string, lang: string): LapPref | null {
  if (!norm || norm.split(" ").length > 12) return null;
  const w = WORDS[lng(lang)] ?? WORDS.en;
  const kept = norm.replace(w.not, " ").replace(/\s+/g, " ").trim();
  const filler = new Set(w.filler.split(" "));
  const rest = [w.auto, w.none, w.best, w.every].reduce(
    (s, re) => s.replace(new RegExp(re.source, "g"), " "),
    kept,
  );
  if (rest.split(" ").some((x) => x && !filler.has(x))) return null;
  if (w.auto.test(kept)) return "auto";
  const none = w.none.test(kept);
  const best = w.best.test(kept);
  if (none) return best || w.every.test(kept) ? null : "none";
  // « All my best laps » : les meilleurs, « all » ne fait que les compter.
  if (best) return "best";
  return w.every.test(kept) ? "every" : null;
}

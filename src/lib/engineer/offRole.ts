/**
 * Demandes hors du rôle d'ingénieur (module pur) : « raconte-moi une blague »,
 * « écris-moi un poème », « qui va gagner la F1 », « quel temps fait-il à Paris ».
 *
 * Avant, elles partaient à l'IA (appel payant) pour une réponse hors sujet. Ici,
 * détection **prudente** : seuls des sujets clairement étrangers à la course sont
 * reconnus ; au moindre doute (météo de la piste, « qui va gagner la course »,
 * règlement, réglages), la phrase suit le chemin normal. L'appelant ne consulte ce
 * module que si le routeur n'a reconnu aucune intention.
 */

const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

// `normalize` change « une » / « una » / « uma »… en « 1 » : les deux formes sont admises.
const b = (alt: string) =>
  new RegExp(`(^| )(${alt.replace(/(^|[ |])(une|un|una|uma|um|uno|eine|einen|ein)(?= )/g, "$1(?:$2|1)")})( |$)`);

/** Sujets étrangers à la course, à eux seuls. */
const ALONE: Record<string, RegExp> = {
  fr: b(
    "raconte moi une blague|raconte une blague|dis moi une blague|fais moi une blague|tu connais une blague|une autre blague|des blagues|une histoire drole|fais moi rire|poeme|poesie|une chanson|chante moi|chante nous|raconte moi une histoire|politique|elections?|gouvernement|premier ministre|president de la republique|recette|recettes|cuisiner|horoscope|actualite|actualites|netflix",
  ),
  en: b(
    "tell me a joke|tell us a joke|tell a joke|know any jokes|another joke|make me laugh|poem|poetry|a song|sing me|sing a song|tell me a story|politics|political|elections?|government|prime minister|recipe|recipes|cook dinner|horoscope|headlines|world news|netflix|a movie|a tv show",
  ),
  es: b(
    "cuentame un chiste|dime un chiste|cuenta un chiste|otro chiste|hazme reir|poema|poesia|una cancion|cantame|cuentame un cuento|cuentame una historia|politica|elecciones|gobierno|presidente del gobierno|receta|recetas|cocinar|horoscopo|noticias del dia|netflix|una pelicula",
  ),
  de: b(
    "erzahl mir einen witz|erzahl einen witz|einen witz|noch einen witz|bring mich zum lachen|gedicht|ein lied|sing mir|erzahl mir eine geschichte|politik|wahlen|regierung|bundeskanzler|rezept|rezepte|horoskop|tagesschau|netflix",
  ),
  it: b(
    "raccontami una barzelletta|una barzelletta|dimmi una barzelletta|barzellette|fammi ridere|poesia|una canzone|cantami|raccontami una storia|politica|elezioni|governo|presidente del consiglio|ricetta|ricette|cucinare|oroscopo|telegiornale|netflix",
  ),
  pt: b(
    "conta uma piada|me conta uma piada|conta piada|outra piada|piadas|anedota|me faz rir|faz me rir|poema|poesia|uma musica|uma cancao|canta pra mim|conta uma historia|me conta uma historia|politica|eleicao|eleicoes|governo|presidente da republica|receita|receitas|cozinhar|horoscopo|noticias do dia|netflix",
  ),
};

/** Autres sports : seulement avec un pronostic, un score ou un résultat. */
const SPORT = b(
  "f1|formule 1|formula 1|formula one|football|soccer|basket|basketball|nba|nfl|tennis|rugby|ligue des champions|champions league|motogp|moto gp|super bowl|tour de france|fussball|bundesliga|calcio|serie a|futebol|futbol|liga|nascar cup|indycar|wrc|rallye",
);
const SPORT_ASK = b(
  "gagner|gagne|gagnera|champion|score|match|resultat|resultats|win|wins|won|winner|result|results|ganar|gana|ganara|ganador|resultado|gewinnen|gewinnt|sieger|ergebnis|vincere|vince|vincitore|risultato|ganhar|ganha|vencer|vencedor|placar",
);

/** Météo d'une ville (pas un circuit) : mot météo + ville connue hors calendrier. */
const WEATHER = b("meteo|temps fait|fait il|pleut|weather|tiempo hace|clima|wetter|meteo|che tempo|tempo faz|previsao do tempo|temperatura");
const CITY = b(
  "paris|londres|london|new york|tokyo|berlin|madrid|rome|roma|lisbonne|lisboa|lisbon|bruxelles|brussels|marseille|lyon|toulouse|lille|bordeaux|nantes|strasbourg|munich|munchen|hambourg|hamburg|milan|milano|naples|napoli|rio|moscou|moscow|pekin|beijing|sydney|chez moi|a la maison|at home|en casa|zu hause|a casa|em casa|chez toi",
);

export type OffRole = "topic" | "sport" | "city";

/** La demande sort clairement du rôle d'ingénieur de course (et pourquoi). Doute → null. */
export function offRole(norm: string, lang: string): OffRole | null {
  if (!norm) return null;
  if ((ALONE[lng(lang)] ?? ALONE.en).test(norm)) return "topic";
  if (SPORT.test(norm) && SPORT_ASK.test(norm)) return "sport";
  return WEATHER.test(norm) && CITY.test(norm) ? "city" : null;
}

/**
 * Intentions locales qu'une demande hors rôle peut détourner : « quel temps fait-il à
 * Paris » est lu « météo » par le routeur, « qui va gagner la F1 » « qui mène ».
 */
const OVERRIDE: Record<OffRole, readonly string[]> = {
  topic: [],
  sport: ["classLeader", "finishPosition", "position", "rival"],
  city: ["weather", "forecast"],
};

/** Refuser localement : hors rôle, et le routeur n'a rien reconnu (ou un sujet détourné). */
export function isOffRole(norm: string, lang: string, intent: string | null = null): boolean {
  const kind = offRole(norm, lang);
  return !!kind && (!intent || OVERRIDE[kind].includes(intent));
}

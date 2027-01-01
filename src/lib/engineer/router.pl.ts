/**
 * Lexique polonais du routeur (module pur). Les intentions s'écrivent en orthographe
 * normale (normalisées à l'assemblage, nombres compris) ; les motifs, déjà sans accents
 * (« okrążenie » → « okrazenie », « ł » → « l »), comme le texte qu'ils lisent.
 */

import { cross, type LexDef, type NumberLex, type Ordinal, type SlavicLex } from "./router.slavic";

// ── Nombres (formes déjà sans accents) ───────────────────────────────────────

const CARD: [number, string][] = [
  [0, "zero zera zeru"],
  [1, "jeden jedna jedno jednego jednej jednym jednemu"],
  [2, "dwa dwie dwoch dwom dwoma dwiema dwaj"],
  [3, "trzy trzech trzem trzema"],
  [4, "cztery czterech czterem czterema"],
  [5, "piec pieciu piecioma"],
  [6, "szesc szesciu szescioma"],
  [7, "siedem siedmiu siedmioma"],
  [8, "osiem osmiu osmioma"],
  [9, "dziewiec dziewieciu dziewiecioma"],
  [10, "dziesiec dziesieciu dziesiecioma"],
  [11, "jedenascie jedenastu jedenastoma"],
  [12, "dwanascie dwunastu dwunastoma"],
  [13, "trzynascie trzynastu trzynastoma"],
  [14, "czternascie czternastu czternastoma"],
  [15, "pietnascie pietnastu pietnastoma"],
  [16, "szesnascie szesnastu szesnastoma"],
  [17, "siedemnascie siedemnastu siedemnastoma"],
  [18, "osiemnascie osiemnastu osiemnastoma"],
  [19, "dziewietnascie dziewietnastu dziewietnastoma"],
  [20, "dwadziescia dwudziestu dwudziestoma"],
  [30, "trzydziesci trzydziestu trzydziestoma"],
  [40, "czterdziesci czterdziestu czterdziestoma"],
  [50, "piecdziesiat piecdziesieciu piecdziesiecioma"],
  [60, "szescdziesiat szescdziesieciu szescdziesiecioma"],
  [70, "siedemdziesiat siedemdziesieciu siedemdziesiecioma"],
  [80, "osiemdziesiat osiemdziesieciu osiemdziesiecioma"],
  [90, "dziewiecdziesiat dziewiecdziesieciu dziewiecdziesiecioma"],
  [100, "sto stu"],
  [200, "dwiescie dwustu"],
  [300, "trzysta trzystu"],
];

/** Radicaux des ordinaux durs (« drugi », « trzeci » à part). */
const ORD: [number, string][] = [
  [1, "pierwsz"], [4, "czwart"], [5, "piat"], [6, "szost"], [7, "siodm"], [8, "osm"], [9, "dziewiat"], [10, "dziesiat"],
  [11, "jedenast"], [12, "dwunast"], [13, "trzynast"], [14, "czternast"], [15, "pietnast"], [16, "szesnast"], [17, "siedemnast"],
  [18, "osiemnast"], [19, "dziewietnast"], [20, "dwudziest"], [30, "trzydziest"], [40, "czterdziest"], [50, "piecdziesiat"],
  [60, "szescdziesiat"], [70, "siedemdziesiat"], [80, "osiemdziesiat"], [90, "dziewiecdziesiat"], [100, "setn"],
];

function ordinals(): Map<string, Ordinal> {
  const out = new Map<string, Ordinal>();
  const put = (ws: string[], n: number, g: Ordinal["g"]) => ws.forEach((w) => out.set(w, { n, g }));
  for (const [n, s] of ORD) {
    put(["y", "ego", "emu", "ym", "e"].map((e) => s + e), n, "m");
    put(["a", "ej"].map((e) => s + e), n, "f");
  }
  put(["drugi", "drugiego", "drugiemu", "drugim", "drugie"], 2, "m");
  put(["druga", "drugiej"], 2, "f");
  put(["trzeci", "trzeciego", "trzeciemu", "trzecim", "trzecie"], 3, "m");
  put(["trzecia", "trzeciej"], 3, "f");
  return out;
}

/** « Czternastka », « siódemka » : la voiture n° 14, n° 7. */
const CAR_NOUN: [number, string][] = [
  [1, "jedyn"], [2, "dwoj"], [3, "troj"], [4, "czwor"], [5, "piat"], [6, "szost"], [7, "siodem"], [8, "osem"], [9, "dziewiat"], [10, "dziesiat"],
  [11, "jedenast"], [12, "dwunast"], [13, "trzynast"], [14, "czternast"], [15, "pietnast"], [16, "szesnast"], [17, "siedemnast"],
  [18, "osiemnast"], [19, "dziewietnast"], [20, "dwudziest"], [30, "trzydziest"], [40, "czterdziest"], [50, "piecdziesiat"],
  [60, "szescdziesiat"], [70, "siedemdziesiat"], [80, "osiemdziesiat"], [90, "dziewiecdziesiat"],
];

const NUMBERS: NumberLex = {
  cardinals: new Map(CARD.flatMap(([n, ws]) => ws.split(" ").map((w) => [w, n] as [string, number]))),
  ordinals: ordinals(),
  // Accusatif et instrumental (« ę », « ą ») se confondent sans accents avec « -e », « -a ».
  carNouns: new Map(CAR_NOUN.flatMap(([n, s]) => ["ka", "ki", "ce", "ke"].map((e) => [s + e, n] as [string, number]))),
  numberWord: "numer",
  after: /^(okrazen|kolk|kolek|zakre|zakrec|miejsc|pozycj|sektor|bieg|minut|sekund|godzin|numer|stint|szykan)/,
  before: /^(okrazenie|okrazeniu|okrazenia|kolko|kolku|zakret|zakrecie|zakretu|miejsce|miejscu|miejsca|pozycja|pozycji|pozycje|numer|bieg|biegu|sektor|sektorze)$/,
  preps: new Set(["do", "od", "z", "ze", "za", "przed", "dla"]),
  inWord: "w",
  hourWord: "o",
};

// ── Intentions ───────────────────────────────────────────────────────────────

const TC = ["tc", "te ce", "ti si", "kontrola trakcji", "kontrolę trakcji", "trakcję"];
const ABS = ["abs", "abs u", "absu", "abees", "a b s"];
const BIAS = ["balans hamulców", "balans", "rozkład hamowania", "bias", "balans hamowania"];
const MAP = ["mapę", "mapę silnika", "tryb silnika"];
const TURN = ["zwiększyć", "podnieść", "podkręcić", "dodać", "zmniejszyć", "obniżyć", "zmienić", "ruszyć", "ustawić", "zwiększam", "zmniejszam"];
const setting = (names: string[]) => [
  ...cross(["jaki", "jakie", "jaka", "jaką", "ile", "co z", "porada", "rada co do", "ustawienie", "więcej", "mniej", "mój", "moje", "jaki ustawić", "jakie ustawić"], names),
  ...cross(TURN, names),
  ...cross(names, ["jest ok", "jest dobry", "jest dobre", "w porządku", "wyżej", "niżej", "w górę", "w dół", "jakie", "jaki"]),
];

const INTENTS: LexDef[] = [
  { id: "status", family: "status", idioms: ["jak sytuacja", "jaka sytuacja", "jaka jest sytuacja", "sytuacja", "co u nas", "jak nam idzie", "jak mi idzie", "podsumowanie", "raport", "status", "daj raport", "gdzie jestem", "jak stoimy", "jak wyglądamy", "jak wygląda sytuacja", "jak wygląda wyścig", "podsumuj", "co się dzieje"] },
  { id: "ahead", family: "gap", idioms: ["kto jest przede mną", "kto przede mną", "kto jedzie przede mną", "kto jest z przodu", "kto z przodu", "kto przed nami", "kto jest przed nami", "kto przed mną", "kto jest przed mną", "samochód przede mną", "auto przede mną", "kierowca przede mną", "rywal przede mną", "przede mną", "samochód z przodu", "auto z przodu", "za kim jadę"] },
  { id: "behind", family: "gap", idioms: ["kto jest za mną", "kto za mną", "kto jedzie za mną", "kto jest z tyłu", "kto z tyłu", "kto za nami", "kto jest za nami", "samochód za mną", "auto za mną", "kierowca za mną", "rywal za mną", "za mną", "samochód z tyłu", "auto z tyłu", "kto mnie goni", "kto mnie ściga", "kto mnie naciska"] },
  {
    id: "gap", family: "gap",
    idioms: ["jaka strata", "jaka jest strata", "jaką mam stratę", "jaka przewaga", "jaka jest przewaga", "jaką mam przewagę", "ile mam przewagi", "ile mam straty", "ile tracę", "ile tracę do", "ile straty", "ile przewagi", "moja strata", "moja przewaga", "jaka różnica", "jaka jest różnica", "różnica z przodu", "różnica z tyłu", "strata do", "przewaga nad", "jaki odstęp", "jaki jest odstęp", "ile do auta z przodu", "ile do samochodu z przodu", "ile do auta przede mną", "ile do niego", "jaki gap", ...cross(["ile", "ile mam", "ile sekund"], ["do lidera", "do auta za mną", "do auta przede mną", "do auta z tyłu", "do auta z przodu", "do tego za mną", "do tego przede mną"])],
    subjects: ["strat*", "przewag*", "różnic*", "odstęp*", "dystans*", "gap", "gapy"],
    cues: ["ile", "jaka", "jaki", "jaką", "przodu", "tyłu", "do", "nad", "mam", "moja", "podaj", "przede", "za"],
  },
  { id: "closing", family: "rival", idioms: ["doganiam go", "czy go doganiam", "doganiam", "czy doganiam", "zbliżam się", "czy się zbliżam", "zmniejszam stratę", "odrabiam", "odrabiam stratę", "czy odrabiam", "dogania mnie", "on mnie dogania", "czy mnie dogania", "zbliża się", "czy on się zbliża", "ucieka mi", "czy mi ucieka", "odjeżdża mi", "oddala się", "uciekam mu", "doganiamy go", "doganiamy"] },
  { id: "rival", family: "rival", idioms: ["mój rywal", "mój przeciwnik", "mój główny rywal", "z kim walczę", "z kim walczymy", "moja walka", "nasza walka", "pojedynek", "rywal", "opowiedz o rywalu", "co z rywalem"] },
  {
    id: "position", family: "position",
    idioms: ["jaka pozycja", "jaka jest moja pozycja", "jaką mam pozycję", "moja pozycja", "na której jestem pozycji", "na jakiej jestem pozycji", "na jakiej pozycji jestem", "na której pozycji jestem", "które miejsce", "które mam miejsce", "na którym jestem miejscu", "na którym miejscu jestem", "na jakim miejscu jestem", "na jakim jestem miejscu", "który jestem", "która jestem", "którzy jesteśmy", "prowadzę", "prowadzimy", "czy prowadzimy", "jestem pierwszy", "jestem pierwsza", "jesteśmy pierwsi", "gdzie jestem w klasyfikacji", "moje miejsce", "na którym miejscu jesteśmy", "jesteśmy na czele"],
    subjects: ["pozycj*", "miejsce", "miejscu", "klasyfikacj*"], cues: ["jaka", "jaką", "jakiej", "która", "której", "które", "którym", "moja", "moje", "mam", "jestem"],
  },
  { id: "classLeader", family: "position", idioms: ["kto prowadzi", "kto jest pierwszy", "kto pierwszy", "kto jest liderem", "kto wygrywa", "lider klasy", "lider w", "pierwszy w", "kto na czele", "kto jest na czele", "kto jest na pierwszym miejscu", "lider wyścigu"] },
  { id: "sessionBest", family: "pace", idioms: ["najlepsze okrążenie sesji", "najlepszy czas sesji", "najlepsze okrążenie w sesji", "najlepszy czas w sesji", "najszybsze okrążenie", "najszybsze okrążenie wyścigu", "najlepsze okrążenie wyścigu", "kto jest najszybszy", "kto najszybszy", "rekord sesji", "najszybszy na torze", "kto ma najlepsze okrążenie", "najszybsze kółko"] },
  {
    id: "pace", family: "pace",
    idioms: ["moje ostatnie okrążenie", "ostatnie okrążenie", "moje najlepsze okrążenie", "najlepsze okrążenie", "ostatnie kółko", "najlepsze kółko", "moje tempo", "jakie mam tempo", "jakie tempo", "czas okrążenia", "mój czas", "jaki czas", "jaki mam czas", "mój czas okrążenia", "jaki był mój czas", "czas ostatniego okrążenia", "mój najlepszy czas", "moja średnia", "średni czas"],
    subjects: ["tempo", "tempa", "tempem"], cues: ["moje", "jakie", "jak", "mam", "ile"],
  },
  { id: "stopsDone", family: "pit", idioms: ["ile pit stopów zrobiłem", "ile pit stopów zrobiłam", "ile zrobiłem pit stopów", "ile już zrobiłem pit stopów", "ile pit stopów już zrobiłem", "ile pit stopów już zrobiliśmy", "ile pit stopów zrobiliśmy", "ile pit stopów mam za sobą", "ile mam za sobą pit stopów", "ile było pit stopów", "ile pit stopów było", "ile razy zjeżdżałem", "ile razy zjechałem", "ile razy zjeżdżałam", "ile razy byłem w boksach", "ile razy byłem w boksie", "ile razy byłam w boksach", "ile razy się zatrzymałem", "ile razy się zatrzymałam", "ile postojów zrobiłem", "ile postojów już było", "wykonane pit stopy", "zrobione pit stopy", "ile stopów zrobiłem"] },
  { id: "stops", family: "pit", idioms: ["ile pit stopów", "ile jeszcze pit stopów", "ile pit stopów zostało", "ile zostało pit stopów", "ile postojów", "ile jeszcze postojów", "ile postojów zostało", "ile stopów", "ile zjazdów", "ile zjazdów zostało", "liczba pit stopów", "liczba postojów", "ile razy mam zjechać", "ile razy zjeżdżam", "ile razy jeszcze zjeżdżam", "ile razy muszę zjechać"] },
  { id: "pitWindow", family: "pit", idioms: ["kiedy zjeżdżam", "kiedy mam zjechać", "kiedy zjechać", "kiedy zjeżdżamy", "kiedy do boksu", "kiedy do boksów", "kiedy pit stop", "kiedy mój pit stop", "kiedy następny pit stop", "kiedy postój", "kiedy następny postój", "kiedy muszę zjechać", "kiedy powinienem zjechać", "kiedy powinnam zjechać", "kiedy się zatrzymujemy", "kiedy się zatrzymać", "okno pit stopu", "okno na pit stop", "okno postoju", "okno serwisowe", "na którym okrążeniu zjeżdżam", "na którym okrążeniu zjechać", "na którym okrążeniu pit stop", "na którym okrążeniu mam zjechać", "do którego okrążenia", "do kiedy", "do kiedy mogę jechać", "mam zjechać", "czy mam zjechać", "czy muszę zjechać", "mam zjeżdżać", "czy czas na pit stop", "mam jechać do boksu", "czy mam jechać do boksu", "mam zjechać do boksu", "czy zjeżdżać", "zjeżdżam kiedy", "zjechać kiedy", "zjeżdżamy kiedy"] },
  { id: "pit", family: "pit", idioms: ["jeśli zjadę", "jeśli zjadę teraz", "jak zjadę", "jak zjadę teraz", "gdybym zjechał", "gdybym zjechała", "gdybym teraz zjechał", "jeśli zjedziemy", "jeśli się zatrzymam", "jeżeli zjadę", "co jeśli zjadę", "gdzie wyjadę", "gdzie wrócę", "gdzie wrócę na tor", "gdzie wyjedziemy", "na jakiej pozycji wyjadę", "na której pozycji wyjadę", "na którym miejscu wyjadę", "który wyjadę", "gdzie będę po pit stopie", ...cross(["ile", "ile czasu", "ile sekund"], ["stracę"], ["na pit stopie", "w boksie", "w boksach", "jeśli zjadę"])] },
  {
    id: "fuel", family: "fuel",
    idioms: ["ile paliwa", "ile mam paliwa", "ile zostało paliwa", "ile paliwa zostało", "ile mi zostało paliwa", "ile benzyny", "ile mam benzyny", "ile jeszcze paliwa", "na ile okrążeń paliwa", "na ile okrążeń mam paliwa", "na ile okrążeń starczy paliwa", "na ile okrążeń wystarczy paliwa", "na ile starczy paliwa", "na ile wystarczy paliwa", "czy starczy paliwa", "czy wystarczy paliwa", "starczy paliwa", "wystarczy paliwa", "paliwa starczy", "paliwa wystarczy", "starczy do końca", "wystarczy do końca", "starczy do mety", "wystarczy do mety", "czy starczy do końca", "czy wystarczy do końca", "starczy paliwa do końca", "wystarczy paliwa do końca", "czy starczy paliwa do końca", "czy wystarczy paliwa do końca", "czy wystarczy mi paliwa do mety", "czy starczy mi paliwa", "czy wystarczy mi paliwa", "moje zużycie", "jakie zużycie", "jakie mam zużycie", "zużycie paliwa", "zużycie na okrążenie", "ile palę", "ile spalam", "spalanie", "jakie spalanie", "co z paliwem", "jak paliwo", "jak z paliwem", "stan paliwa", "poziom paliwa", "ile litrów", "dojadę do mety", "czy dojadę do mety", "dojadę do końca"],
    subjects: ["paliw*", "benzyn*", "spalani*", "zbiornik*", "baku", "litrów", "galonów"], cues: ["ile", "jaki", "jakie", "zostało", "stan", "poziom", "starczy", "wystarczy", "jak", "co", "mam", "moje"],
  },
  { id: "tyreTemp", family: "tyres", idioms: ["temperatura przednich opon", "temperatura tylnych opon", "temperatura opon", "temperatury opon", "jaka temperatura opon", "jaka jest temperatura opon", "temperatura moich opon", "opony ciepłe", "opony są ciepłe", "ciepłe opony", "opony gorące", "opony są gorące", "gorące opony", "opony zimne", "opony są zimne", "zimne opony", "opony rozgrzane", "opony są rozgrzane", "czy opony są rozgrzane", "czy opony są dogrzane", "opony dogrzane", "opony się przegrzewają", "opony przegrzane", "przegrzewam opony", "opony w oknie", "rozgrzanie opon"] },
  {
    id: "tyres", family: "tyres",
    idioms: ["moje opony", "jak opony", "jak moje opony", "jak tam opony", "jak się mają opony", "stan opon", "zużycie opon", "jakie zużycie opon", "co z oponami", "w jakim stanie są opony", "w jakim stanie opony", "ile wytrzymają opony", "ile jeszcze wytrzymają opony", "na ile starczy opon", "na ile wystarczy opon", "jak wyglądają opony", "jak gumy", "stan gum"],
    subjects: ["opon*", "gumy", "ogumieni*"], cues: ["jak", "jaki", "jakie", "ile", "stan", "stanie", "co", "zużycie", "wytrzymają"],
  },
  { id: "forecast", family: "weather", idioms: ["prognoza", "prognoza pogody", "jaka prognoza", "jaka jest prognoza", "będzie padać", "czy będzie padać", "będzie padało", "czy będzie padało", "będzie deszcz", "czy będzie deszcz", "kiedy będzie padać", "kiedy zacznie padać", "kiedy zacznie lać", "będzie lać", "za ile deszcz", "za ile zacznie padać", "kiedy deszcz", "kiedy będzie deszcz", "czy spadnie deszcz", "spadnie deszcz", "nadchodzi deszcz", "czy idzie deszcz", "deszcz w prognozie", "ryzyko deszczu", "szansa na deszcz", "szanse na deszcz", "zbiera się na deszcz", "zanosi się na deszcz"] },
  {
    id: "weather", family: "weather",
    idioms: ["jaka pogoda", "jaka jest pogoda", "jak pogoda", "co z pogodą", "pogoda", "czy pada", "pada deszcz", "pada teraz", "temperatura toru", "temperatura asfaltu", "temperatura nawierzchni", "temperatura powietrza", "stan toru", "warunki na torze", "tor suchy", "tor jest suchy", "tor mokry", "tor jest mokry", "suchy tor", "mokry tor", "tor przesycha", "jaki jest tor"],
    subjects: ["pogod*", "deszcz", "deszczu", "niebo"], cues: ["jaka", "jaki", "jak", "co", "pada", "mocny", "teraz"],
  },
  { id: "traffic", family: "traffic", idioms: ["kiedy ruch", "kiedy dogonię ruch", "ruch na torze", "jaki ruch", "jest ruch", "czy jest ruch", "ruch z przodu", "ruch przede mną", "co z ruchem", "jak ruch", "trafik", "dublowani", "dublowani przede mną", "dublowani z przodu", "maruderzy", "wolniejsze auta", "wolniejsze samochody", "wolne auta", "kiedy dogonię"], subjects: ["ruch", "ruchem", "dublowanych", "maruderów"], cues: [] },
  { id: "coachLess", family: "coach", idioms: ["mniej porad", "mniej rad", "mniej wskazówek", "mniej podpowiedzi", "mniej mnie ucz", "nie ucz mnie", "daj mi jechać", "daj mi po prostu jechać", "mniej coachingu"] },
  { id: "coachMore", family: "coach", idioms: ["więcej porad", "więcej rad", "więcej wskazówek", "więcej podpowiedzi", "podpowiadaj więcej", "podpowiadaj częściej", "więcej coachingu"] },
  { id: "spotterOff", family: "spotter", idioms: [...cross(["wyłącz", "odłącz", "zatrzymaj", "bez", "wycisz"], ["spotter", "spottera", "spotera"]), "spotter off", "spotter wyłącz"] },
  { id: "spotterOn", family: "spotter", idioms: [...cross(["włącz", "przywróć", "uruchom", "aktywuj", "włącz znowu", "włącz z powrotem"], ["spotter", "spottera", "spotera"]), "spotter on", "spotter włącz"] },
  { id: "spotterStart", family: "spotter", idioms: [...cross(["spotter", "spottera", "spoter"], ["tylko na starcie", "tylko na start", "tylko przy starcie", "tylko podczas startu"]), "tylko na starcie spotter"] },
  { id: "thanks", family: "thanks", exact: ["dzięki", "dziękuję", "dzięki wielkie", "wielkie dzięki", "bardzo dziękuję", "dziękuję bardzo", "dzięki bardzo", "ok dzięki", "okej dzięki", "super dzięki", "dobra dzięki", "dobrze dziękuję", "to wszystko", "to tyle", "to wszystko dzięki", "dzięki to wszystko", "tyle dzięki"] },
  { id: "damage", family: "damage", idioms: ["mam uszkodzenia", "czy mam uszkodzenia", "czy mam jakieś uszkodzenia", "jakieś uszkodzenia", "są uszkodzenia", "czy są uszkodzenia", "jakie uszkodzenia", "jakie mam uszkodzenia", "moje uszkodzenia", "uszkodzenia auta", "uszkodzenia samochodu", "raport uszkodzeń", "stan auta", "stan samochodu", "co z autem", "co z samochodem", "auto jest uszkodzone", "czy auto jest uszkodzone", "auto uszkodzone", "samochód jest uszkodzony", "czy auto jest całe", "coś się zepsuło", "coś uszkodziłem", "coś uszkodziłam", "jak duże uszkodzenia", "jak poważne uszkodzenia"], subjects: ["uszkodze*"], cues: ["jakie", "mam", "są", "ile", "co", "duże"] },
  { id: "lapsDone", family: "remaining", idioms: ["ile okrążeń zrobiłem", "ile okrążeń zrobiłam", "ile okrążeń przejechałem", "ile okrążeń przejechałam", "ile przejechałem okrążeń", "ile zrobiłem okrążeń", "ile okrążeń zrobiliśmy", "ile okrążeń za mną", "ile mam okrążeń za sobą", "ile okrążeń mam za sobą", "ile okrążeń już", "które okrążenie", "które to okrążenie", "które jest okrążenie", "na którym jestem okrążeniu", "na którym okrążeniu jestem", "na którym jesteśmy okrążeniu", "na którym okrążeniu jesteśmy", "jakie okrążenie", "przejechane okrążenia", "które kółko", "ile kółek zrobiłem"] },
  { id: "remaining", family: "remaining", idioms: ["ile okrążeń", "ile okrążeń zostało", "ile zostało okrążeń", "ile jeszcze okrążeń", "ile okrążeń do końca", "ile okrążeń do mety", "ile zostało", "ile jeszcze", ...cross(["ile"], ["zostało", "okrążeń zostało", "zostało okrążeń", "czasu zostało", "zostało czasu", "minut zostało"], ["do końca", "do mety"]), "ile mam jeszcze czasu", "ile jeszcze czasu", "ile do końca", "ile do mety", "ile czasu", "ile czasu zostało", "ile zostało czasu", "ile czasu do końca", "ile czasu do mety", "ile minut", "ile minut zostało", "ile zostało minut", "pozostałe okrążenia", "pozostały czas", "kiedy koniec", "kiedy koniec wyścigu", "kiedy meta", "koniec wyścigu", "długo jeszcze", "ile kółek", "ile kółek zostało"] },
  {
    id: "battery", family: "battery",
    idioms: ["poziom baterii", "stan baterii", "moja bateria", "jak bateria", "ile baterii", "ile mam baterii", "ile zostało baterii", "energia wirtualna", "wirtualna energia", "moja energia", "ile energii", "na ile okrążeń energii", "na ile okrążeń mam energii", "na ile okrążeń starczy energii", "na ile starczy energii", "czy starczy energii", "czy wystarczy energii", "ile mam energii", "ile zostało energii", "ile energii zostało", "ile wirtualnej energii", "ile energii wirtualnej", "poziom energii", "stan energii", "co z baterią", "co z energią", "poziom naładowania", "stan naładowania"],
    subjects: ["bateri*", "energi*", "hybryd*", "akumulator*"], cues: ["ile", "jaki", "jaka", "poziom", "stan", "zostało", "jak", "co", "starczy", "wystarczy"],
  },
  { id: "brakeBias", family: "brakes", idioms: ["balans hamulców", "balans hamowania", "jaki balans hamulców", "jaki mam balans", "jaki mam balans hamulców", "rozkład hamowania", "rozkład siły hamowania", "rozkład hamulców", "brake bias", "bias", "jaki balans", "mój balans hamulców"] },
  { id: "brakeTemp", family: "brakes", idioms: ["temperatura hamulców", "temperatury hamulców", "jaka temperatura hamulców", "temperatura moich hamulców", "temperatura tarcz", "temperatura tarcz hamulcowych", "hamulce gorące", "hamulce są gorące", "gorące hamulce", "hamulce zimne", "hamulce są zimne", "zimne hamulce", "hamulce ciepłe", "hamulce się przegrzewają", "hamulce przegrzane", "przegrzewam hamulce", "hamulce się grzeją", "hamulce są rozgrzane"] },
  { id: "brakeWear", family: "brakes", idioms: ["klocki", "moje klocki", "klocki hamulcowe", "zużycie klocków", "zużycie hamulców", "stan klocków", "stan hamulców", "jak hamulce", "jak klocki", "moje hamulce", "jak moje hamulce", "jak tam hamulce", "co z hamulcami", "na ile starczy klocków", "na ile starczy hamulców", "ile zostało klocków"], subjects: ["klock*", "hamulce", "hamulców"], cues: ["jak", "stan", "zużycie", "ile", "starczy", "wytrzymają"] },
  { id: "rivalStops", family: "pit", idioms: ["pit stopy lidera", "postoje lidera", "pit stopy rywali", "pit stopy rywala", "postoje rywali", "stint lidera", "ile pit stopów ma lider", "ile pit stopów zrobił lider", "ile pit stopów zostało liderowi", "ile postojów ma lider", "kiedy zjeżdża lider", "kiedy zjedzie lider", "kiedy lider zjeżdża", "kiedy lider zjedzie", "kiedy lider ma pit stop", "kiedy lider się zatrzyma", "czy lider zjechał", "czy lider już zjechał", "lider już zjechał", "czy lider był w boksach", "czy lider był w boksie", "pit stopy auta z przodu", "pit stopy auta z tyłu", "kiedy zjedzie auto z przodu", "kiedy zjedzie auto przede mną", "kiedy zjedzie auto za mną", "kiedy auto przede mną zjedzie", "kiedy auto za mną zjedzie", "kiedy zjedzie samochód przede mną", "kiedy zjedzie samochód za mną", "ile pit stopów ma auto przede mną", "ile pit stopów ma auto za mną", "ile pit stopów ma auto z przodu", "kiedy zjeżdżają rywale", "czy auto przede mną zjechało", "czy auto za mną zjechało"] },
  { id: "tyreChange", family: "tyres", idioms: ["które opony zmienić", "jakie opony zmienić", "jakie opony założyć", "jakie opony", "które opony założyć", "jakie opony wziąć", "ile opon", "ile opon zmienić", "zmieniać opony", "czy zmieniać opony", "czy zmienić opony", "mam zmienić opony", "czy mam zmienić opony", "czy trzeba zmienić opony", "deszczowe czy slicki", "slicki czy deszczowe", "deszczówki czy slicki", "slicki czy deszczówki", "deszczowe albo slicki", "miękkie czy pośrednie", "pośrednie czy miękkie", "pośrednie czy twarde", "twarde czy pośrednie", "miękkie czy twarde", "przejść na deszczowe", "przejść na slicki", "czas na deszczowe", "czas na slicki", "czy potrzebuję nowych opon", "potrzebuję nowych opon", "czy brać nowe opony"] },
  { id: "stayOut", family: "command", idioms: ["zostaję na torze", "zostajemy na torze", "zostaję", "nie zjeżdżam", "nie zjeżdżamy", "jadę dalej", "jeszcze nie zjeżdżam", "nie zjadę", "nie jadę do boksu", "nie jadę do boksów", "nie zatrzymuję się", "negatywnie zostaję"] },
  { id: "watchCancel", family: "command", idioms: [...cross(["anuluj", "usuń", "skasuj", "odwołaj", "wyczyść", "zapomnij", "wyłącz"], ["", "wszystkie", "moje"], ["alerty", "powiadomienia", "ostrzeżenia", "przypomnienia", "alarmy"]), "anuluj alert", "anuluj powiadomienie", "anuluj ostrzeżenie", "przestań pilnować", "zapomnij o alertach", "nie pilnuj już"] },
  { id: "ackBox", family: "command", exact: ["zrozumiałem", "zrozumiałam", "zrozumiano", "przyjąłem", "przyjęłam", "przyjęto", "jasne", "ok", "okej", "okay", "dobra", "odebrałem", "odebrałam", "zjeżdżam", "boks boks", "boks", "boks boks boks", "box box", "box", "rozumiem", "kumam", "wiem", "przyjąłem zjeżdżam"] },
  { id: "yes", family: "command", exact: ["tak", "no", "no tak", "tak tak", "oczywiście", "pewnie", "jasne", "tak jasne", "potwierdzam", "tak potwierdzam", "potwierdzone", "ok", "okej", "okay", "dobrze", "dobra", "tak dobrze", "dawaj", "tak dawaj", "zrób to", "tak zrób to", "rób", "tak rób", "zgoda", "zgadza się", "zgadzam się", "dokładnie", "poprawnie", "tak poproszę", "tak proszę", "poproszę", "tak dziękuję", "super", "świetnie", "śmiało", "jedziemy", "może być"] },
  { id: "no", family: "command", exact: ["nie", "nie nie", "nie dziękuję", "nie dzięki", "nie trzeba", "nie potrzeba", "anuluj", "nie anuluj", "anuluj to", "odwołaj", "odwołuję", "zapomnij", "zapomnij o tym", "nie teraz", "później", "lepiej nie", "w żadnym wypadku", "pod żadnym pozorem", "negatywnie", "źle", "nie to źle", "nie tak", "zostaw", "zostaw to", "zostaw jak jest", "stop anuluj", "nieprawda"] },
  { id: "radioBattle", family: "radio", idioms: ["walczymy", "walczę", "jestem w walce", "jesteśmy w walce", "tryb walki", "daj mi walczyć", "daj powalczyć", "toczę walkę", "trwa walka"] },
  { id: "radioHome", family: "radio", idioms: ["dowieźmy auto do mety", "dowieźć auto do mety", "dowieźmy auto", "dowozimy auto", "dowozimy do mety", "byle do mety", "oby do mety", "spokojnie do mety", "oszczędzamy auto", "dowieźmy to", "dowozimy wynik"] },
  { id: "radioEssential", family: "radio", idioms: ["tylko najważniejsze", "tylko najważniejsze rzeczy", "tylko ważne", "tylko ważne rzeczy", "tylko to co ważne", "mów mniej", "mniej mów", "mniej gadaj", "mniej komunikatów", "mniej gadania", "mniej wiadomości", "tylko konkrety"] },
  { id: "radioQuiet", family: "radio", idioms: ["cisza radiowa", "cisza w eterze", "cisza w radiu", "cisza do", "nie mów do mnie", "nie odzywaj się", "nie gadaj do mnie", "daj mi spokój", "zostaw mnie w spokoju", "przestań mówić", "przestań gadać", "koniec komunikatów", "bez komunikatów", "daj mi ciszę"] },
  { id: "radioNormal", family: "radio", idioms: ["możesz mówić", "możesz znów mówić", "możesz już mówić", "możesz znowu mówić", "mów dalej", "mów znowu", "mów normalnie", "wznów komunikaty", "przywróć komunikaty", "normalne komunikaty", "tryb normalny", "wróć do normy", "koniec walki", "walka skończona", "po walce", "możesz się odzywać"] },
  { id: "lapPrefEvery", family: "lapPref", idioms: ["czasy okrążeń co okrążenie", "czas co okrążenie", "czasy co okrążenie", "czas każdego okrążenia", "czasy każdego okrążenia", "czas na każdym okrążeniu", "podawaj każdy czas", "podawaj czas co okrążenie", "podawaj każde okrążenie", "wszystkie moje czasy", "wszystkie czasy okrążeń", "mów mi każdy czas", "każdy czas okrążenia"] },
  { id: "lapPrefEvery", family: "lapPref", exact: ["co okrążenie", "każde okrążenie", "na każdym okrążeniu", "co kółko"] },
  { id: "lapPrefBest", family: "lapPref", idioms: ["tylko moje najlepsze okrążenia", "tylko najlepsze okrążenia", "tylko moje rekordy", "tylko rekordy", "tylko najlepsze czasy", "tylko moje najlepsze czasy", "tylko moje najlepsze"] },
  { id: "lapPrefBest", family: "lapPref", exact: ["najlepsze", "tylko najlepsze"] },
  { id: "lapPrefNone", family: "lapPref", idioms: ["bez czasów", "bez czasów okrążeń", "nie podawaj czasów", "nie podawaj czasów okrążeń", "nie mów mi czasów", "nie mów czasów okrążeń", "żadnych czasów", "żadnych czasów okrążeń", "koniec z czasami", "przestań podawać czasy"] },
  { id: "lapPrefNone", family: "lapPref", exact: ["żadne", "żadnych", "żaden", "wcale"] },
  { id: "lapPrefAuto", family: "lapPref", idioms: ["czasy jak wcześniej", "czasy jak dotąd", "czasy jak zwykle", "czasy okrążeń jak wcześniej", "czasy okrążeń jak zwykle", "czasy normalnie", "normalne czasy"] },
  { id: "lapPrefAuto", family: "lapPref", exact: ["jak wcześniej", "jak teraz", "jak zwykle", "jak dotąd", "jak było"] },
  { id: "coachMe", family: "coach", idioms: ["trenuj mnie", "poprowadź mnie", "pomóż mi się poprawić", "pomóż mi jechać szybciej", "pomóż mi być szybszym", "jak jechać szybciej", "jak mam jechać szybciej", "jak być szybszym", "jak być szybszą", "co poprawić", "co mam poprawić", "daj mi wskazówkę", "daj mi radę", "porada dotycząca jazdy", "rada co do jazdy", "naucz mnie"] },
  { id: "coachMe", family: "coach", exact: ["pomóż mi", "pomóż", "podpowiedz", "podpowiedz mi", "daj radę"] },
  { id: "whereLose", family: "coach", idioms: ["gdzie tracę", "gdzie tracę czas", "gdzie ja tracę", "gdzie ja tracę czas", "gdzie najwięcej tracę", "gdzie tracę najwięcej", "w którym zakręcie tracę", "na którym zakręcie tracę", "w jakim zakręcie tracę", "w których zakrętach tracę", "w którym miejscu tracę", "mój słaby punkt", "moja słaba strona", "mój najsłabszy sektor", "gdzie jestem wolny", "gdzie jestem wolna"] },
  { id: "setupTrial", family: "coach", idioms: ["setup działa", "nowy setup działa", "nowy setup jest lepszy", "setup jest lepszy", "zostawiamy ten setup", "zostawiamy setup", "ustawienia działają", "nowe ustawienia są lepsze", "jak nowy setup"] },
  { id: "pressures", family: "pressure", idioms: ["ciśnienie", "ciśnienia", "ciśnienie w przednich oponach", "ciśnienie w tylnych oponach", "ciśnienie opon", "ciśnienia opon", "ciśnienie w oponach", "ciśnienia w oponach", "moje ciśnienia", "moje ciśnienie", "jakie ciśnienie", "jakie ciśnienia", "jakie mam ciśnienia", "jakie mam ciśnienie", "ciśnienia z przodu", "ciśnienie z przodu", "ciśnienia z tyłu", "ciśnienie z tyłu", "przednie ciśnienia", "tylne ciśnienia", "co z ciśnieniem", "jak ciśnienia"], subjects: ["ciśnieni*"], cues: ["jakie", "jak", "ile", "co", "podaj", "mam"] },
  { id: "lapValid", family: "penalty", idioms: ["czy moje okrążenie jest ważne", "moje okrążenie jest ważne", "okrążenie jest ważne", "czy okrążenie jest ważne", "okrążenie ważne", "czy to okrążenie jest ważne", "to okrążenie się liczy", "czy to okrążenie się liczy", "okrążenie się liczy", "czy okrążenie się liczy", "okrążenie zaliczone", "czy okrążenie zaliczone", "czy zaliczą mi okrążenie", "okrążenie anulowane", "okrążenie jest anulowane", "moje okrążenie anulowane", "okrążenie unieważnione", "czy moje okrążenie jest unieważnione", "okrążenie skasowane", "czy skasowali mi okrążenie", "skasowali mi okrążenie"] },
  { id: "trackLimits", family: "penalty", idioms: ["limity toru", "limit toru", "track limits", "track limity", "przekroczenia limitów", "ile przekroczeń", "ile ostrzeżeń", "ile mam ostrzeżeń", "moje ostrzeżenia", "ile ścięć", "moje ścięcia", "ile wyjazdów poza tor", "wyjazdy poza tor", "ile naruszeń", "limitów toru"] },
  { id: "topSpeed", family: "pace", idioms: ["prędkość maksymalna", "maksymalna prędkość", "moja prędkość maksymalna", "jaka prędkość maksymalna", "jaka jest moja prędkość maksymalna", "najwyższa prędkość", "prędkość na prostej", "vmax", "v max", "top speed", "jaki vmax"] },
  { id: "trackRecord", family: "pace", idioms: ["mój rekord", "jaki mój rekord", "jaki jest mój rekord", "jaki mam rekord", "mój rekord życiowy", "rekord życiowy", "życiówka", "moja życiówka", "rekord tutaj", "rekord toru", "mój rekord tutaj", "mój rekord na tym torze", "rekord na tym torze", "mój najlepszy czas tutaj", "moje najlepsze okrążenie tutaj", "moje najlepsze okrążenie na tym torze", "najlepsze okrążenie na tym torze", "mój najlepszy czas na tym torze", "najlepszy czas na tym torze"] },
  { id: "sectorsVs", family: "coach", idioms: ["gdzie tracę do niego", "gdzie tracę do", "gdzie do niego tracę", "gdzie tracę w porównaniu", "gdzie tracę względem", "gdzie tracę do lidera", "gdzie zyskuję", "gdzie zyskuję nad", "gdzie zyskuję względem", "gdzie on jest szybszy", "gdzie jest szybszy", "gdzie jestem szybszy", "gdzie jestem szybsza", "gdzie są szybsi", "porównaj sektory", "porównaj moje sektory", "moje sektory kontra", "moje sektory względem", "sektory w porównaniu", "sektory względem", "sektory kontra"] },
  { id: "penaltyStatus", family: "penalty", idioms: ["czy mam karę", "mam karę", "mam jakąś karę", "czy mam jakąś karę", "jest kara", "czy jest kara", "moja kara", "jaka kara", "jaką mam karę", "jaka to kara", "co to za kara", "czy kara odbyta", "kara odbyta", "czy odbyłem karę", "czy odbyłam karę", "odbyłem karę", "czy kara jest odbyta", "kara wisi", "czy mam jeszcze karę", "czy mam kary", "ile kar"], subjects: ["kara", "karę", "kary"], cues: ["jaka", "jaką", "mam", "jakie", "moja", "czy"] },
  { id: "finishPosition", family: "position", idioms: ["na którym miejscu dojadę", "na którym miejscu skończę", "na jakim miejscu skończę", "na jakiej pozycji skończę", "na jakim miejscu dojadę", "na której pozycji dojadę", "na której pozycji skończę", "gdzie skończę", "gdzie dojadę", "który dojadę", "który będę na mecie", "gdzie będę na mecie", "pozycja na mecie", "miejsce na mecie", "pozycja końcowa", "końcowa pozycja", "przewidywana pozycja", "gdzie skończymy"] },
  { id: "canPush", family: "advice", idioms: ["mogę atakować", "czy mogę atakować", "mogę cisnąć", "czy mogę cisnąć", "mogę docisnąć", "czy mogę docisnąć", "mogę przyspieszyć", "czy mogę przyspieszyć", "mogę przycisnąć", "czy mogę przycisnąć", "mogę pushować", "czy mogę pushować", "mam cisnąć", "czy mam cisnąć", "mam atakować", "czy mam atakować", "mam przyspieszyć", "czy mam przyspieszyć", "mogę jechać szybciej", "czy mogę jechać szybciej", "mogę podkręcić tempo", "czy mogę podkręcić tempo", "mogę podnieść tempo", "można cisnąć", "cisnę", "cisnąć", "możemy cisnąć", "powinienem cisnąć"] },
  { id: "paceVerdict", family: "advice", idioms: ["czy moje tempo jest dobre", "moje tempo jest dobre", "mam dobre tempo", "czy mam dobre tempo", "tempo jest dobre", "tempo jest ok", "dobre tempo", "jak moje tempo", "jak tam moje tempo", "jak tempo", "jestem szybki", "czy jestem szybki", "jestem szybka", "czy jestem szybka", "jestem wolny", "czy jestem wolny", "jestem wolna", "jestem dość szybki", "jadę dość szybko", "czy jadę dość szybko", "czy jadę wystarczająco szybko", "jadę szybko", "czy jadę szybko", "jadę dobrze", "czy jadę dobrze", "jestem w tempie", "jak jadę", "jak mi idzie tempo"], subjects: ["tempo"] },
  { id: "extendStint", family: "advice", idioms: ["wydłuż stint", "dwa okrążenia więcej", "jeszcze dwa okrążenia", "dwa kółka więcej", "wydłużyć stint", "czy mogę wydłużyć stint", "mogę wydłużyć stint", "przedłużyć stint", "przedłuż stint", "przeciągnąć stint", "zostać dłużej na torze", "zostać na torze dłużej", "zostać dłużej", "mogę zostać na torze", "czy mogę zostać na torze", "jak długo mogę zostać", "jak długo mogę zostać na torze", "jeszcze jedno okrążenie", "jedno okrążenie więcej", "jeszcze jedno kółko", "ile jeszcze mogę jechać", "ile jeszcze mogę przejechać", "jak długo mogę jeszcze jechać", "opóźnić pit stop", "opóźnić postój", "przesunąć pit stop", "jak daleko dojadę", "ile okrążeń mogę przejechać", "ile okrążeń mogę zrobić", "ile okrążeń mogę jeszcze", "ile okrążeń jeszcze mogę", "ile jeszcze okrążeń mogę"] },
  { id: "adviseTc", family: "advice", idioms: setting(TC) },
  { id: "adviseAbs", family: "advice", idioms: setting(ABS) },
  {
    id: "adviseBias", family: "advice",
    idioms: [
      ...cross(["jaki balans", "jaki balans hamulców", "jaki bias", "jaki rozkład hamowania"], ["ustawić", "mam ustawić", "polecasz", "proponujesz", "dać"]),
      ...cross(["przesunąć", "przestawić", "zmienić", "ruszyć", "ustawić", "przesuwam"], BIAS),
      ...cross(BIAS, ["do przodu", "do tyłu", "na przód", "na tył", "jest dobry", "jest ok", "w porządku", "zmienić", "przesunąć"]),
      "porada balans hamulców", "co z balansem hamulców", "co z balansem",
    ],
  },
  { id: "adviseMap", family: "advice", idioms: ["jaka mapa", "jaką mapę", "która mapa", "którą mapę", "jaka mapa silnika", "jaką mapę silnika", "jaką mapę ustawić", "jaki tryb silnika", "mapa silnika", "tryb silnika", "porada mapa", "oszczędna mapa", "oszczędny tryb", "mocna mapa", ...cross(["zmienić", "zmieniać", "przełączyć", "zmieniam"], MAP)] },
  { id: "adviseWheel", family: "advice", idioms: ["co zmienić na kierownicy", "co mam zmienić na kierownicy", "co ustawić na kierownicy", "co mam ustawić na kierownicy", "co przestawić na kierownicy", "co ruszyć na kierownicy", "co pokręcić na kierownicy", "ustawienia kierownicy", "ustawienia na kierownicy", "elektronika", "co z elektroniką", "ustawienia elektroniki", "co zmienić w elektronice", "co ustawić w elektronice", "co mam ustawić", "co mam wyregulować"] },
  { id: "whyLock", family: "advice", idioms: ["dlaczego blokuję", "czemu blokuję", "dlaczego blokuję koła", "czemu blokuję koła", "blokuję koła", "blokuję przód", "blokuję tył", "blokuje przód", "blokuje tył", "ciągle blokuję", "blokują się koła", "koła się blokują", "dlaczego koła się blokują", "czemu koła się blokują", "blokuje się przód", "blokuje się tył", "przód się blokuje", "tył się blokuje", "dlaczego się blokują", "moje blokady", "blokady kół", "blokowanie kół", "blokuję na hamowaniu", "blokuję przy hamowaniu"] },
  { id: "canOvertake", family: "advice", idioms: ["mogę go wyprzedzić", "czy mogę go wyprzedzić", "mogę wyprzedzić", "czy mogę wyprzedzić", "mogę wyprzedzać", "czy mogę wyprzedzać", "dam radę go wyprzedzić", "czy dam radę go wyprzedzić", "wyprzedzę go", "czy go wyprzedzę", "mogę go minąć", "czy mogę go minąć", "mogę go łyknąć", "mam go wyprzedzać", "wyprzedzanie", "da się go wyprzedzić", "czy da się go wyprzedzić", "jest do wyprzedzenia", "atakować go"] },
  { id: "undercut", family: "advice", idioms: ["undercut", "overcut", "czy undercut zadziała", "czy overcut zadziała", "undercut zadziała", "podcięcie", "zjechać przed nim", "zjechać wcześniej niż on", "zatrzymać się przed nim", "zostać dłużej niż on", "zostać na torze dłużej niż on", "zjechać po nim"] },
  { id: "gearing", family: "advice", idioms: ["biegi za długie", "biegi za krótkie", "za długie biegi", "za krótkie biegi", "biegi są za długie", "biegi są za krótkie", "zbyt długie biegi", "zbyt krótkie biegi", "przełożenia za długie", "przełożenia za krótkie", "skrzynia za długa", "skrzynia za krótka", "skrzynia jest za długa", "skrzynia jest za krótka", "uderzam w ogranicznik", "wpadam na ogranicznik", "dobijam do ogranicznika", "dobijam do odcinki", "odcinka", "ogranicznik", "ogranicznik obrotów", "przełożenia", "moje przełożenia", "moje biegi", "moja skrzynia", "jak skrzynia"] },
  { id: "repeat", family: "command", exact: ["powtórz", "powtórz proszę", "możesz powtórzyć", "jeszcze raz", "powiedz jeszcze raz", "co", "słucham", "co mówisz", "co powiedziałeś", "co powiedziałaś", "nie zrozumiałem", "nie zrozumiałam", "nie słyszałem", "nie słyszałam", "nie dosłyszałem", "nie dosłyszałam", "że co", "proszę powtórzyć"] },
  { id: "mute", family: "command", exact: ["cisza", "cicho", "ucisz się", "bądź cicho", "zamilcz", "zamknij się", "wycisz", "ani słowa", "milcz"] },
  { id: "rateUseful", family: "rate", exact: ["przydatne", "to przydatne", "bardzo przydatne", "to było przydatne", "dobra informacja", "dobre info", "pomocne", "użyteczne"] },
  { id: "rateUseless", family: "rate", exact: ["bezużyteczne", "to bezużyteczne", "nieprzydatne", "to nieprzydatne", "niepotrzebne", "zbędne", "nic nie wnosi", "bez sensu"] },
  { id: "rateLate", family: "rate", exact: ["za późno", "to za późno", "trochę za późno", "spóźnione", "spóźniłeś się", "spóźniłaś się", "z opóźnieniem"] },
  { id: "rateWrong", family: "rate", exact: ["to błąd", "błąd", "źle", "to źle", "błędne", "to nieprawda", "nieprawda", "fałsz", "to nie tak", "pomyłka", "mylisz się", "niepoprawne", "to niepoprawne"] },
];

// ── Alertes ──────────────────────────────────────────────────────────────────

const TRIGGERS = [
  ...cross(["uprzedź", "uprzedź mnie", "ostrzeż", "ostrzeż mnie", "daj znać", "daj mi znać", "zawiadom", "zawiadom mnie", "powiadom", "powiadom mnie", "krzyknij", "poinformuj", "poinformuj mnie", "zaalarmuj mnie"], ["kiedy", "gdy", "jak", "jak tylko", "jeśli", "jeżeli", "gdyby", "na"]),
  ...cross(["powiedz", "powiedz mi", "przypomnij", "przypomnij mi"], ["kiedy", "gdy", "jak tylko"]),
  ...cross(["ostrzegaj mnie", "uprzedzaj mnie", "mów mi", "informuj mnie"], ["za każdym razem", "zawsze", "kiedy", "gdy"]),
];

// ── Motifs (sans accents) ────────────────────────────────────────────────────

const TYRES = "(?:opon\\w*|gum|gumy|kola|kol|ogumieni\\w*)";
const CHANGE = "(?:zmien|zmiencie|zmieniamy|wymien|wymieniamy|zaloz|zalozcie|zakladamy|daj|wez|bierzemy|wrzuc)";
const FIT = "(?:zaloz|zalozcie|zakladamy|daj|wrzuc|(?:zmien|zmieniamy|przejdz|przechodzimy|wymien) (?:opony )?na)";
const STOP = "(?:pit ?stop\\w*|pit|stop|stopu|postoj\\w*|zjazd\\w*|tankowani\\w*|boks\\w*|serwis\\w*)";
const FILL = "(?:zatankuj|zatankujcie|tankuj|tankujemy|dolej|nalej|wlej|dotankuj)";
const PUT = "(?:ustaw|daj|zaladuj|naladuj|zatankuj|dodaj|wrzuc)";

export const PL: SlavicLex = {
  numbers: NUMBERS,
  intents: INTENTS,
  triggers: TRIGGERS,
  notTrigger:
    / (?:kiedy|gdy) (?:mam |moge |musze |powinienem |powinnam |trzeba |nalezy |jest |bedzie |nastepny |moj |nasz |najlepiej |do )*(?:zjechac|zjezdzac|zjezdzam|zjezdzamy|zatrzymac|boksu|boksow|pit ?stop|postoj|zmienic|zmieniac|koniec|meta|deszcz|cisnac|atakowac|wyprzedzac) /,
  entity: {
    classes: [
      ["Hypercar", / (hypercar\w*|hyper|hiperkar\w*|hipersamoch\w*|lmh|lmdh) /],
      ["LMP2", / (lmp ?2|el em pe 2|elempe ?2|elempe dwojk\w*) /],
      ["LMP3", / (lmp ?3|el em pe 3|elempe ?3) /],
      ["GT3", / ((?:lm ?)?gt ?3|gie te 3|gete 3|dzi ti 3) /],
      ["GTE", / (gte|gie te e|dzi ti i) /],
      ["Innovative", / (innovative|nascar\w*|camaro|garage 56|garaz 56|stock ?car\w*) /],
    ],
    overall: / (w generalce|generalka|generalce|klasyfikacji generalnej|klasyfikacja generalna|w ogolnej|overall) /,
    pos: [
      / (?:p|pe) ?(\d{1,2}) /,
      / (?:pozycj\w*|miejsc\w*) (\d{1,2}) /,
      / (\d{1,2}) (?:pozycj\w*|miejsc\w*) /,
    ],
    carNo: [
      / (?:numer\w*|aut\w+|samochod\w*|bolid\w*|zalog\w*|woz|wozu|nr|#) (\d{1,3}) /,
      / (\d{1,3}) (?:numer|auto|samochod|zaloga) /,
    ],
    lap: [/ (?:okrazen\w*|kolk\w*) (\d{1,3}) /, / (?:na|do|od) (\d{1,3}) (?:okrazeniu|okrazenia|kolku|kolka) /],
  },
  watch: {
    time: /(\d+) ?(minut\w*|min)(?= )/,
    laps: /(\d+) ?(okrazen\w*|kolk\w*|kolek)/,
    secs: /(\d+(?:\.\d+)?) ?(sekund\w*|sek)(?= )/,
    fuel: / (paliw\w*|benzyn\w*|bak|baku|zbiornik\w*) /,
    pit: / (zjedzie|zjezdza|zjezdzaja|zjada|zjechal\w*|zatrzyma|zatrzymuje|boks\w*|box\w*|pit|pity|pitu|pit ?stop\w*|alei|serwis\w*) /,
    // Pas « spadnie » : « gdy bateria spadnie poniżej 30% ».
    rain: / (deszcz|deszczu|deszczem|pada|padac|popada|pokropi|kropi|leje|lac|opad\w*|mzawk\w*) /,
    ahead: / (przede|przed mna|przed nami|z przodu|na przodzie|przodzie) /,
    behind: / (za mna|za nami|z tylu|na tylach) /,
    leader: / (lider\w*|prowadzac\w*|pierwszy|pierwszego|pierwszemu) /,
    battery: / (bateri\w*|akumulator\w*|hybryd\w*|naladowani\w*) /,
    energy: / (energi\w*) /,
    below: / (?:ponizej|mniej niz|nizej niz|pod|spadnie do|zejdzie do|dojdzie do|zostanie)(?: mi)? (\d{1,3}) /,
    above: / (?:powyzej|wiecej niz|ponad|wzrosnie do|osiagnie|przekroczy|naladuje sie do|podniesie sie do) (\d{1,3}) /,
    full: / (peln\w*|naladowan\w*|naladuje) /,
    empty: / (pust\w*|rozladowan\w*|rozladuje|wyczerpan\w*|wyczerpie|skonczy) /,
    pct: / (procent\w*) /,
    notCharge: / (opon\w*|gumy|zuzyci\w*|hamulc\w*|klock\w*|uszkodz\w*|predkos\w*) /,
    gapWord: / (strat\w*|przewag\w*|roznic\w*|odstep\w*|dystans\w*|gap|sekund\w*) /,
    less: / (mniej|ponizej|blizej|w granicach) /,
    end: / (koniec|konca|koncem|koncu|meta|mety|mecie|finisz\w*) /,
    hours: / (?:(\d{1,2}) )?godzin(?:a|e|y)? /,
    halfHour: / pol godziny /,
  },
  route: {
    who: / (kto|kogo|czyje|co to za auto|co to za kierowca|ktore auto|gdzie (?:jest |teraz |jedzie |znajduje sie |sa )*(?:p\d+|numer|auto|samochod|bolid|\d+|pierwszy|drugi|trzeci|czwarty|piaty|szosty|siodmy|osmy|dziewiaty|dziesiaty)) /,
    gapTo: / (strat\w*|przewag\w*|roznic\w*|odstep\w*|dystans\w*|gap|ile (?:sekund )?(?:trace )?(?:do|od|nad)|ile mam (?:do|nad)) /,
    gapToNot: / (dziesiatych|dziesiate|setnych|sektor\w*|zakre\w*|okrazen\w*|mety|konca|pit ?stop\w*|postoju|boksu|boksow) /,
    judgment: / (dlaczego|czemu|jak mam|jak najlepiej|co lepsze|lepiej|czy warto|warto|powinienem|powinnam|powinnismy|wytrzyma\w*|dociagn\w*|do konca|do mety|myslisz|twoim zdaniem|sadzisz|radzisz|polecasz|doradz\w*|rada|porada|strategi\w*|ma sens|oplaca sie) /,
    less: /\b(mniej|rzadziej)\b/,
    tyreChoice: / (czy|albo|lub|jakie|ktore) /,
    tyreCount: / [24] (opon\w*|kola|gumy) /,
    tyreWear: / (zuzyci\w*|zuzyt\w*|starte|starcie) /,
    tyreWord: / (opon\w*|gumy|ogumieni\w*) /,
    // « Czy », « mam » + infinitif, mot interrogatif, conditionnel : jamais un ordre.
    asking:
      /(^| )(czy|kiedy|ile|jaki|jaka|jakie|ktory|ktora|ktore|jakich|dlaczego|czemu|po co|kto|gdzie|czyzby|moze|mozna|warto|lepiej|powinienem|powinnam|powinnismy|jesli|jezeli|gdyby\w*|wystarczy|starczy|dojade|dojedziemy|mam|mamy|moge|mozemy|musze|musimy|trzeba|potrzebuje|potrzeba|myslisz|odbylem|odbylam|zmienilem|zmienilam|zrobilem|zrobilam)( |$)/,
    statement:
      /(^| )((?:deszcz|paliwo|paliwa|benzyna|benzyny|energia|energii) (?:idzie|nadchodzi|pada|zaczyna|bedzie|zbliza|konczy|skonczylo|skonczyla|malo|zostalo|blisko)|(?:idzie|nadchodzi|pada|zaczyna|bedzie|zbliza sie|konczy sie|zostalo|malo) (?:deszcz|padac|paliwo|paliwa|benzyna|benzyny|energia|energii))( |$)/,
  },
  pit: [
    ["pitFuelEnd", new RegExp(`(^| )(?:${FILL}|daj|wez|dodaj) (?:.* )?(?:do (?:samego )?(?:konca|mety)|zeby (?:dojechac|starczylo|wystarczylo)(?: do (?:konca|mety))?)( |$)`)],
    ["pitFuelAdd", new RegExp(`(^| )(?:${FILL}|dodaj|daj|dorzuc|plus) (?:mi |jeszcze |paliwa |benzyny )*\\d+ ?(?:l|litr|litry|litrow|litra)( |$)`)],
    ["pitEnergy", new RegExp(`(^| )(?:${PUT} (?:.* )?energi\\w* .*\\d+|${PUT} (?:.* )?\\d+ .*energi\\w*)`)],
    ["pitTyresAll", new RegExp(`(^| )(?:${CHANGE} (?:mi )?(?:wszystkie 4|wszystkie|4|komplet) (?:nowe |nowych |swieze )?${TYRES}|4 now(?:e|ych) ${TYRES}|${CHANGE} (?:mi )?(?:nowe|swieze) ${TYRES}|${CHANGE} (?:mi )?(?:nowy|caly|swiezy) komplet)( |$)`)],
    ["pitTyresNone", new RegExp(`(^| )(?:bez (?:zmiany|wymiany) ${TYRES}|${TYRES} bez zmian|nie (?:zmieniaj|zmieniajcie|zmieniamy|zmieniac|wymieniaj|wymieniamy|ruszaj) ${TYRES}|(?:zostaw|zostawcie|zostawiamy) (?:te |te same |stare |obecne )?${TYRES}|bez nowych ${TYRES}|${TYRES} (?:zostaw|zostaja|nie zmieniaj))( |$)`)],
    ["pitTyresFront", new RegExp(`(^| )${CHANGE} (?:mi )?(?:tylko )?(?:nowe |2 )?(?:przednie ${TYRES}|${TYRES} (?:przednie|z przodu))( |$)`)],
    ["pitTyresRear", new RegExp(`(^| )${CHANGE} (?:mi )?(?:tylko )?(?:nowe |2 )?(?:tylne ${TYRES}|${TYRES} (?:tylne|z tylu))( |$)`)],
    ["pitWet", new RegExp(`^(?:boks )?${FIT} (?:mi )?(?:opony )?(?:deszczowe|deszczowki|deszczowek|na deszcz|na mokre)(?: ${TYRES})?( |$)`)],
    ["pitDry", new RegExp(`^(?:boks )?${FIT} (?:mi )?(?:opony )?(?:slicki|slick|slickow|suche|na sucho|na suche)(?: ${TYRES})?( |$)`)],
    ["pitServePenalty", /^(?:boks )?(?:odbadz|odbywamy|odbywam|odbede|odbedziemy|odrob|odrabiamy) (?:moja |te |nasza )?kare( |$)/],
    ["pitUndo", /(^| )(?:anuluj|cofnij|odwolaj|wycofaj|zapomnij) (?:moje |moja |moj |to |te |ten )?ostatni\w* (?:polecenie|polecenia|rozkaz\w*|zmian\w*|ustawieni\w*|komend\w*|zamowieni\w*)( |$)/],
    ["pitPlan", /(^| )(?:plan (?:na )?(?:pit ?stopu|pit ?stop|pit ?stopow|postoju|postojow|postoj|zjazdu)|co robimy (?:w boksie|w boksach|na pit ?stopie|na postoju|w alei)|co bedziemy robic (?:w boksie|w boksach)|menu (?:boksu|boksow|pit ?stopu|serwisu)|ustawienia (?:pit ?stopu|postoju))( |$)/],
  ],
  politeAsk: / (mozesz|mozecie|moglbys|moglabys|prosze) /,
  nextStop: {
    verb: / (przygotuj|przygotujcie|przygotowac|szykuj|ustaw|ustawcie|zaprogramuj|zaplanuj|zaladuj|wczytaj|zastosuj|zorganizuj|zrob|wprowadz|skonfiguruj|wpisz) /,
    noun: new RegExp(` (?:(?:nastepn\\w*|kolejn\\w*|najblizsz\\w*|nadchodzac\\w*|zaplanowan\\w*|planowan\\w*) ${STOP}|${STOP} (?:wedlug|zgodnie z|z) (?:naszej |naszym |moja |nasza )?(?:strategii|strategia|planu|planem)) `),
    apply: new RegExp(` (?:(?:zastosuj|zastosowac|stosuj|trzymaj sie|zaladuj|wczytaj|uzyj|uruchom|wykonaj|realizuj) (?:te |ta |moja |nasza |naszej |naszego |moj |nasz )?(?:strategi\\w*|plan|planu)|${STOP} (?:scisle )?(?:wedlug|zgodnie z) (?:naszej |naszym )?(?:strategii|strategia|planu|planem)|${STOP} (?:tak )?jak (?:planowalismy|planowano|zaplanowano|ustalilismy|w planie)|(?:rob|robimy|jedziemy|dzialaj|dzialamy) (?:wszystko )?(?:wedlug|zgodnie z) (?:strategii|strategia|planu|planem)) `),
  },
  side: {
    side: / (z lewej|z prawej|po lewej|po prawej|na lewo|na prawo|lewa strona|prawa strona|z boku|po bokach|obok|obok mnie|kolo mnie|przy mnie|burta w burte) /,
    who: / (ktos|nikt|nikogo|jest kto|auto|auta|samochod|samochody|rywal|wolne|wolna|wolno|czysto|czysta|pusto|miejsce|zajete|kto z lewej|kto z prawej|kto po lewej|kto po prawej|kto obok) /,
    alone: / (jestem sam(?= $)|jestem sama(?= $)|jestem tu sam(?= $)|jestem sam na torze|(?:jest |tam |juz |teraz )(?:czysto|wolne)(?= $)|(?:moge|czy moge|mozna) (?:zjechac|zjezdzac)(?= $)|(?:moge|czy moge|mozna) (?:zjechac |wrocic )(?:na linie|na tor jazdy|do srodka|na lewo|na prawo|w lewo|w prawo)|(?:moge|czy moge|mozna) (?:zamknac drzwi|zamknac linie|zamknac)) /,
    not: / (opon\w*|kolo w|kola|uszkodz\w*|cisnieni\w*|hamulc\w*|skrzydl\w*|przedni\w*|tyln\w*|luster\w*|lusterk\w*|prosta|prostej|strat\w*|przewag\w*|okrazen\w*|pozycj\w*|klasyfikacj\w*|z przodu|z tylu|zawieszeni\w*|zakre\w*|boks\w*|toru) /,
    whoOk: /^kto (?:z|po|jest z|jest po|jest obok|obok)(?: (?:lewej|prawej|mnie))?$/,
  },
  stopTime: {
    time: / (ile czasu|ile sekund|jak dlugo|dlugo|ile potrwa|ile trwa|ile zajmie|ile bedzie trwal\w*|ile stoimy|ile postoimy|ile bedziemy stac|czas (?:naprawy|postoju|pit ?stopu|stania)) /,
    what: / (napraw\w*|reperacj\w*|pit ?stop\w*|stop|postoj\w*|stoimy|postoimy|stac|stania|w boksie|w boksach) /,
    not: / (do|przed|zostalo|zostaje|strac\w*|trac\w*|kiedy|za) /,
  },
  refuseFuel: / nie (?:trzeba )?(?:tankuj\w*|dolewaj\w*|nalewaj\w*|wlewaj\w*|dodawaj\w*|dolej|zatankuj) /,
  alarm: /(^| )(obudz|zbudz|budzik|przypomnij)( |$)/,
  note: /(^notatka |(^| )(notatk\w* (?:do |o |dla |na )?(?:tego|tym|ten) zakre\w*|zapisz notatke|zrob notatke|nagraj notatke|notatka glosowa|notatke glosowa)( |$))/,
  quiet:
    /\b(nie mow|nie ostrzegaj|nie zglaszaj|nie gadaj|nie informuj|nie podawaj|nie odzywaj|przestan|przestancie|cisza|cicho|ciszej|milcz|zamilcz|ucisz sie|dosc (?:gadania|mowienia|o|z)|koniec (?:z|komunikatow|gadania)|(?:mniej|rzadziej) (?:mow|gadaj|komunikat\w*|informacj\w*|wiadomosci|o|na temat)|zadnych|ani slowa|zamknij sie)\b/,
};

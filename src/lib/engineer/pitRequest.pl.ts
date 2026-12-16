/**
 * Ordres au stand en polonais (tables de `pitRequest.ts`), écrits sans accents comme le texte
 * normalisé. « nie » nie le verbe qui suit ; entre deux gommes ou deux nombres, c'est une
 * correction (« miękkie, nie, twarde »). Question, condition ou constat : aucun ordre.
 */
import type { SlavicPit } from "./pitRequest";

const N = "(\\d{1,3}(?:\\.\\d+)?)";
const W = (src: string) => new RegExp(`(^| )(${src})( |$)`);
/** Quantités : seul le nombre est capturé (`numberIn`). */
const WN = (src: string) => new RegExp(`(^| )(?:${src})( |$)`);

const TY = "(?:opon(?:y|e|a)?|gum(?:y|e)?|kol(?:a|o)?|ogumieni(?:e|a))";
const FIT =
  "(?:zmien(?:cie|ic|iamy|iaj|iajcie|my)?|wymien(?:cie|ic|iamy|iaj|my)?|zaloz(?:cie|yc|my)?|zakladaj(?:cie)?|zakladamy|zakladac|zamontuj(?:cie)?|montuj|wrzuc(?:cie|ic)?|wstaw(?:cie|ic)?|daj(?:cie)?|dawaj(?:cie)?|bierz|bierzemy|biore|wez(?:cie|my)?|chce|podmien|przygotuj(?:cie)?|szykuj(?:cie)?|potrzebuje)";
const SOFT = "miekk(?:ie|ich|a|iej)|soft\\w*";
const MEDIUM = "(?:posredni|sredni)(?:e|ch)(?! (?:tempo|temperatur|predkosc))|medium\\w*";
const HARD = "tward(?:e|ych|a|ej)|hard\\w*";
const RAIN = "(?:opon\\w*|gum\\w*|kola) na (?:deszcz|mokre|mokro)|deszczow(?:e|ych|a|ki|ek)|mokre|wet(?:y|ow|s)?|przejsciow(?:e|ych|ki|ek)|inter(?:y|ow|s|mediate)?";
const DRY = "(?:opon\\w*|gum\\w*|kola) na (?:such\\w+)|slick\\w*|slik\\w*|suche";
const COMP = `(?:${SOFT}|${MEDIUM}|${HARD}|${RAIN}|${DRY})`;
const NOT_FIT =
  "nie (?:zmieniaj(?:cie)?|zmieniamy|zmieniac|wymieniaj(?:cie)?|wymieniamy|wymieniac|zakladaj|zakladamy|ruszaj(?:cie)?|ruszamy|dotykaj|dawaj|bierz|bierzemy|chce|trzeba|potrzeba|potrzebuje|potrzebujemy)";

const FUEL = "(?:paliw(?:o|a|em)|benzyn(?:a|y|e)|energi(?:a|i|e)|wach(?:a|y|e))";
const FILL = "(?:zatankuj(?:cie)?|zatankowac|tankuj(?:cie)?|tankujemy|tankowanie|dotankuj|dolej(?:cie)?|dolac|dolewaj|dolewamy|lej|wlej|nalej|zalej|dodaj)";

const FIX = "(?:naprawi(?:c|ac|aj|ajcie|amy)|napraw(?:cie|my)?|zreperuj(?:cie)?|reperuj|zreperowac)";
/** « Nie naprawiaj auta », « bez napraw » (génitif) : pas une réparation. */
const NOT_BEFORE = `(?<!(?:^| )(?:nie|bez|zadnych|nie trzeba|nie musisz|nie chce|nie potrzebuje|bez ${TY} i) )`;
const WING = `(?<!${FIX}(?: \\w+)? )`;

const DUCT = "(?:(?:wlot\\w*|kanal\\w*|chwyt\\w*)(?: powietrza)?(?: do)? hamulcow|chlodzeni\\w+ hamulcow)";

const STATE =
  "przegrz\\w+|grzej\\w+|zimn\\w+|gorac\\w+|zuzyci\\w+|zuzyt\\w+|zuzywa\\w*|zdart\\w+|starte|skoncz\\w+|koncz(?:y|a)|slizga\\w*|blokuj\\w+|trzyma(?:ja)?|zostal\\w*|przebit\\w+|przebil\\w+|pekl\\w+|padly|martwe|lyse|jade na|jedziemy na|jestem na|jestesmy na|mam|mamy|sa|jest|temperatur\\w+|spalanie|spalam|cisne|gonie|atakuje|hamulec|hamulce|pali|dymi|brakuje|brak|malo|dzieki za|dziekuje za";
const ORDER_VERB = `(?:${FIT}|${FIX}|${FILL}|podnies|obniz|opusc|zwieksz|zmniejsz|otworz|zamknij|dopompuj|spusc|zostaw)`;

/** Mots de correction entre deux valeurs. */
const FIXUP = "nie|przepraszam|sorry|znaczy|to znaczy|raczej|lepiej|jednak|czekaj|stop|wroc";
const OTHER: Record<string, string> = { przedni: "tylne", tyln: "przednie", lew: "prawe", praw: "lewe" };
const other = (_: string, lead: string, stem: string) => `${lead}tylko ${OTHER[stem]}`;

const prep = (s: string) =>
  s
    // « nie zapomnij zmienić opon » : un ordre, pas une négation.
    .replace(/(^| )nie (?:zapomnij|zapomnijcie|zapominaj)(?: o)?(?= )/g, "$1")
    .replace(/(^| )(?:bo|poniewaz|dlatego ze|gdyz) .*$/, "")
    .replace(/(^| )poltora (?=bar)/g, "$11.5 ")
    // « wszystkie oprócz przednich », « nie zmieniaj przednich, tylko tylne » : l'autre essieu ou côté.
    .replace(/(^| )(?:wszystkie |wszystko )?(?:oprocz|poza|procz) (przedni|tyln|lew|praw)\w+(?: opon| oponami| kol)?(?= |$)/g, other)
    .replace(new RegExp(`(^| )${NOT_FIT} (?:przedni|tyln|lew|praw)\\w+ (?:opon |a |i |zmien |wymien )*(?=tylko (?:przedni|tyln|lew|praw))`, "g"), "$1")
    // « nie dolewaj 20 litrów », « nie tankuj do końca » : la quantité refusée n'est pas un ordre.
    .replace(new RegExp(`(^| )nie (?:trzeba |musisz )?${FILL} (?:${FUEL} )?(?:na )?(?:\\d{1,3}(?:\\.\\d+)? \\w+|do (?:samego |samej )?(?:konca|mety)|pol ?baku|polowy(?: baku)?)(?= |$)`, "g"), "$1")
    // « 20 litrów, nie, 30 » : l'unité n'est pas redite.
    .replace(new RegExp(`(^| )\\d{1,3} (litr\\w*|procent\\w*|okraze\\w*) (?:${FIXUP})(?: (?:${FIXUP}))* (\\d{1,3})(?!\\d| \\w)`, "g"), "$1$3 $2")
    // « 25 a nie 20 litrów », « nie 20 a 25 litrów ».
    .replace(/(\d) (\w+ )?(?:a )nie \d{1,3}(?:\.\d+)?(?= |$)/g, "$1 $2")
    .replace(/(^| )nie \d{1,3}(?:\.\d+)?( \w+)? (?:a|tylko|ale) (\d{1,3}(?:\.\d+)?)(?!\d|\.| \w)/g, "$1$3$2")
    .replace(/(^| )nie \d{1,3}(?:\.\d+)?( \w+)? (?:a|tylko|ale) (?=\d)/g, "$1")
    // « średnie, a nie miękkie » garde la première ; « średnie… nie, miękkie » la dernière.
    .replace(new RegExp(`(${COMP}) a nie (?:na )?${COMP}(?= |$)`, "g"), "$1")
    .replace(new RegExp(`(^| )${COMP} nie (?=${COMP}(?: |$))`, "g"), "$1")
    // « Nie, do pełna » : le refus de la relecture, puis le bon ordre.
    .replace(new RegExp(`^nie (?=(?:do pelna|pelny bak|pelen bak|${COMP}|\\d)(?: |$))`), "")
    // « Zostaw miękkie », « zostajemy na miękkich » : on garde.
    .replace(new RegExp(`(^| )(?:zostaw(?:cie|iamy)?|zostajemy na) (?:te |tych |stare |starych )?${COMP}(?= |$)`, "g"), "$1nie zmieniaj opon")
    .replace(/\s+/g, " ")
    .trim();

export const PIT_PL: SlavicPit = {
  prep,
  breaks: new Set(["i", "a", "oraz", "ale", "potem", "nastepnie", "takze", "~"]),
  clause: /^(?:i|a|oraz|ale|potem|nastepnie|~|opon\w*|gum\w*|kola|paliw\w+|benzyn\w+|bak\w*|napraw\w*|uszkodzenia)$/,
  neg: /^(?:nie|bez|nigdy|zadnych|zadnego|zadnej)$/,
  carry: new RegExp(`^(?:${FIT}|${FILL}|zaklad\\w+|montowa\\w+|montuj\\w*|instal\\w+|uzywa\\w+|wrzuca\\w+|wklada\\w+|rusza\\w+|dotyka\\w+|dawac|brac|trzeba|potrzeba|potrzebujemy|chcemy|musisz|bedziemy|mi|nam|na|do|wszystkich|nowych|nowe|swiezych|tych|zadnych|juz|teraz)$`),
  cancel: /^(?:anuluj|anulowac|anulujemy|odwolaj|zapomnij|skasuj|odpusc)$/,
  remove: /^(?:zdejmij|zdejmuj|zdjac|sciagnij|sciagaj|usun)$/,
  fuelWord: new RegExp(`(^| )(?:${FUEL}|${FILL}|bak(?:u|a)?|litr\\w*)( |$)`),
  lex: {
    notOrder: new RegExp(
      `(^| )(?:czy|jak(?! (?:najszybciej|zwykle))|jaki|jaka|jakie|jakich|ile|iloma|kiedy|dlaczego|czemu|gdzie|kto|co|jezeli|jesli|jakby|gdy|gdyby|zalezy|albo|lub|moze|chyba|mysle|warto|powin\\w+|mam \\w+c|lider\\w*|ktos|za mna|przede mna|kolega|rywal\\w*|ostatnio|poprzednio|on|ona|oni|one|ma|maja|wystarczy|starczy|wytrzyma\\w*|dojad\\w+|dojedzie\\w*|(?:zmieni|wymieni|zalozy|zatankowa|tankowa|naprawi|zjecha|zjezdza|wzia|wzie|bra|dosta|by|mia|mie|zrobi|dola|wybra)l\\w*|(?!mozesz|slyszysz|widzisz|wiesz)\\w+(?:isz|ysz|esz))( |$)` +
        `|^(?!(?:.* )?${ORDER_VERB}(?: |$)).*(?:^| )(?:${STATE})(?: |$)`,
    ),
    correction: FIXUP,
    full: W(
      `do pelna|peln(?:y|ego|ym) bak(?:u|iem)?|pelen bak|bak (?:na full|na maksa|pod korek)|${FILL} (?:na full|na maksa|pod korek|calosc|caly bak|maksymalnie|maksimum)|pod korek|pelne (?:do)?tankowanie|maksimum ${FUEL}|pelna energia|pelna energie`,
    ),
    end: new RegExp(
      `(?<=(?:paliw|benzyn|energi|tankuj|tankow|tankuj|dolej|lej|bak|wach)\\w*(?: \\w+)*)( )do (?:samego |samej )?(?:konca|mety)(?! (?:stintu|okrazenia|sesji|godziny))( |$)` +
        `|^(?:tylko )?do (?:samego |samej )?(?:konca|mety)(?: wyscigu)?$` +
        `|(^| )(?:(?:tyle )?zeby (?:starczylo|wystarczylo|dojechac|skonczyc)(?: do (?:konca|mety))?|na caly wyscig|ile trzeba do (?:konca|mety))( |$)`,
    ),
    none: W(
      `bez (?:${FUEL}|(?:do)?tankowania|dolewki|dolewania)|nie (?:tankuj(?:cie)?|tankujemy|tankowac|dotankowuj|dolewaj(?:cie)?|dolewamy|dolewac|lej|dodawaj)(?: ${FUEL})?|nie (?:ruszaj|trzeba|potrzeba|potrzebuje|potrzebujemy|chce) (?:${FUEL}|tankowac|tankowania|dolewac|dolewki)|(?:${FUEL}|tankowani(?:e|a)|peln(?:y|ego) baku?) nie (?:trzeba|potrzeba|ruszaj|dolewaj|tankuj|potrzebuje|chce|lej)|(?:0|zero) (?:litrow|${FUEL})|zadnego (?:paliwa|tankowania)|ani kropli(?: paliwa)?`,
    ),
    litres: WN(`${N} (?:l|litr(?:y|ow|a|ach)?)|litrow ${N}`),
    pct: WN(`${N} procent(?:a|ow)?`),
    laps: WN(`na ${N} (?:okrazeni(?:e|a)|okrazen|kolk(?:o|a)|kolek|rund(?:y)?)|okrazen na ${N}|${N} (?:okrazeni(?:e|a)|okrazen|kolek) ${FUEL}`),
    fractions: [
      [W("pol ?baku|polow(?:a|e|y) baku|do polowy(?: baku)?|polowe|bak do polowy"), 50],
      [W("(?:3|trzy) czwarte(?: baku)?"), 75],
      [W("(?:2|dwie) trzecie(?: baku)?"), 67],
      [W("cwierc(?: baku)?|(?:1|jedna) czwarta(?: baku)?"), 25],
      [W("(?:1|jedna) trzecia(?: baku)?"), 33],
    ],
    change: W(
      `${FIT} (?:mi |nam |na |wszystkie |4 |2 |obie |nowe |nowy |swieze |swiezy |inne |cale |kierowce i |znowu )*(?:${TY}|komplet)|${TY} (?:wszystkie )?${FIT}|(?:wszystkie )?4 (?:nowe |nowych |swieze |swiezych )?${TY}|now(?:e|ych|a) ${TY}|swiez(?:e|ych) ${TY}|(?:nowy|swiezy) komplet|(?:pelna )?(?:zmiana|wymiana) ${TY}|komplet (?:nowych |swiezych )?opon`,
    ),
    front: W(
      `przedni(?:e|ch) ${TY}|${TY} (?:z przodu|na przod|przednie)|tylko (?:przednie|przednich|przod|z przodu)|${FIT} (?:mi |2 |obie |nowe )*(?:przednie|przod)|obie przednie|przednia os|przednie ${COMP}|${COMP} (?:na przod|z przodu)`,
    ),
    rear: W(
      `tyln(?:e|ych) ${TY}|${TY} (?:z tylu|na tyl|tylne)|tylko (?:tylne|tylnych|tyl|z tylu)|${FIT} (?:mi |2 |obie |nowe )*(?:tylne|tyl)|obie tylne|tylna os|tylne ${COMP}|${COMP} (?:na tyl|z tylu)`,
    ),
    left: W(`lew(?:e|ych) ${TY}|${TY} (?:z lewej(?: strony)?|po lewej(?: stronie)?|lewe)|tylko (?:lewe|z lewej(?: strony)?|lewa(?: strona| strone)?|po lewej)|${FIT} (?:2 |obie |nowe )*(?:lewe|lewa strone)|obie lewe`),
    right: W(`praw(?:e|ych) ${TY}|${TY} (?:z prawej(?: strony)?|po prawej(?: stronie)?|prawe)|tylko (?:prawe|z prawej(?: strony)?|prawa(?: strona| strone)?|po prawej)|${FIT} (?:2 |obie |nowe )*(?:prawe|prawa strone)|obie prawe`),
    wheels: [
      ["fl", W("przedni\\w* lew\\w+|lew\\w+ (?:przedni\\w*|przod\\w*)|przod z lewej")],
      ["fr", W("przedni\\w* praw\\w+|praw\\w+ (?:przedni\\w*|przod\\w*)|przod z prawej")],
      ["rl", W("tyln\\w+ lew\\w+|lew\\w+ (?:tyln\\w+|tyl\\w?)|tyl z lewej")],
      ["rr", W("tyln\\w+ praw\\w+|praw\\w+ (?:tyln\\w+|tyl\\w?)|tyl z prawej")],
    ],
    keep: W(
      `bez (?:zmiany |wymiany |nowych )?${TY}|${NOT_FIT} (?:mi |tych |zadnych |nowych |zmieniac |wymieniac )*${TY}|${NOT_FIT} (?:mi |tylko )*(?:przedni|tyln|lew|praw)(?:ch|ych|e)|nie zmieniaj ich|(?:nowe |nowych |${COMP} )?(?:${TY}|${COMP}) ${NOT_FIT}|zostaw(?:cie|iamy|ic)? (?:mi )?(?:te |te same |stare |moje |obecne )*${TY}|zostaja (?:te |stare )?${TY}|${TY} (?:zostaw|zostaja|zostawiamy|bez zmian)|(?:na )?(?:te same|tych samych) (?:${TY}|oponach|gumach)|zostajemy na (?:tych|starych|tych samych)(?: (?:oponach|gumach))?`,
    ),
    compounds: [
      ["soft", W(SOFT)],
      ["medium", W(MEDIUM)],
      ["hard", W(HARD)],
      ["wet", W(RAIN)],
      ["dry", W(DRY)],
    ],
    repairAll: new RegExp(
      `(^| )${NOT_BEFORE}(?:${FIX} (?:mi |nam )?(?:wszystko|wszystkie uszkodzenia|auta|samochodu|uszkodzen|auto|samochod|bolid|woz|uszkodzenia|calosc|to|zawieszenie|silnik|skrzynie|cale auto|caly samochod)|(?:wszystko|auto|samochod|uszkodzenia|zawieszenie) ${FIX}|${FIX}(?= (?:i|a|oraz|potem|~)(?: |$)|$)|peln(?:a|e) napraw(?:a|e|y)|(?:zrob|rob|robimy) (?:pelna |pelne |wszystkie )?napraw(?:e|y)|z naprawa|tylko naprawa)( |$)`,
    ),
    repairBody: new RegExp(
      `(^| )${NOT_BEFORE}(?:${FIX} (?:mi )?(?:tylko |sama )?(?:przednie |tylne )?(?:karoserie|nadwozie|aerodynamike|aero|skrzydlo|poszycie)|tylko (?:karoseri(?:a|e)|nadwozie|aerodynamik(?:a|e)|aero)|(?:karoserie|nadwozie) (?:tylko|napraw)|naprawa (?:tylko )?(?:karoserii|nadwozia|aerodynamiki))( |$)`,
    ),
    repairNone: W(
      `(?:nic |niczego )?nie (?:trzeba |musisz |chce )?(?:${FIX}|reperowac)(?: nic| niczego)?|bez (?:${TY} i )?(?:napraw(?:y|iania)?|reperowania)|nie (?:trzeba|potrzeba|potrzebuje|chce|rob) napraw(?:y)?|zadnych napraw|zadnej naprawy|napraw(?:y|e)? nie (?:trzeba|rob|chce|potrzeba)|zostaw uszkodzenia|uszkodzenia zostaw|(?:odpusc|pomin) napraw(?:y|e)`,
    ),
    penalty: W("(?:odbadz|odbyc|odbywam|odbywamy|odbede|odsiedz|odrob|wykonaj) (?:moja |te |nasza )?kare|kare (?:odbadz|odbyc|odbywam|odbywamy|odrob)"),
    except: W(
      `wszystko (?:oprocz|poza|procz|z wyjatkiem|bez|tylko nie) (?:${FUEL}|paliwem|benzyna|(?:do)?tankowani(?:a|em)|opon|oponami|opony|gum|gumami|kol|kolami|napraw(?:y|a|ami)?)`,
    ),
    exceptFuel: /paliw|benzyn|energi|wach|tankow/,
    exceptTyres: /opon|gum|kol/,
    box: new RegExp(
      `^(?!(?:.* )?(?:za \\d+|nie (?:zjezdzam|zjade|wjezdzam|jade|staje))(?: |$))(?:.* )?(?:zjezdzam(?! (?:z|ze|na (?:lewo|prawo)))|zjezdzamy|zjade|wjezdzam|(?:jade|jedziemy|wjade) do (?:boksu|boksow|alei)|(?:boks|box|pit|staje|zatrzymuje sie) (?:na |w )?(?:tym|nastepnym|kolejnym) okrazeniu|(?:boks|box) (?:to|nastepne) okrazenie|boks boks|box box|boks teraz)(?: |$)`,
    ),
    parts: [
      ["frontWing", W(`${WING}przedni\\w* (?:skrzydl\\w+|spojler\\w*|spoiler\\w*|splitter\\w*)`)],
      ["wing", W(`${WING}(?:(?:tyln\\w+ )?(?:skrzydl\\w+|spojler\\w*|spoiler\\w*)|docisk\\w*)`)],
      ["grille", W("(?:kratk\\w+|grill\\w*|oslon\\w+|tasm\\w+ na|zaslon\\w+)(?: chlodnic\\w+)?|chlodnic\\w+")],
      ["ductsFront", W(`przedni\\w* ${DUCT}|${DUCT} (?:z przodu|przednich)|chlodzeni\\w+ przednich hamulcow`)],
      ["ductsRear", W(`tyln\\w+ ${DUCT}|${DUCT} (?:z tylu|tylnych)|chlodzeni\\w+ tylnych hamulcow`)],
      ["ducts", W(DUCT)],
      ["ratio", W(`ratio|wspolczynnik\\w*(?: ${FUEL})?|proporcj\\w+(?: ${FUEL})?|stosun\\w+ ${FUEL}`)],
    ],
    up: W("dodaj|doloz|wiecej|zwieksz(?:yc)?|podnies(?:c)?|podnosimy|podbij|wyzej|plus|zamknij|przymknij|zaslon|zaklej|dopompuj|podpompuj|napompuj"),
    down: W("zmniejsz(?:yc)?|mniej|obniz(?:yc)?|opusc(?:ic)?|ujmij|odejmij|zdejmij|zabierz|nizej|minus|otworz|uchyl|odslon|odklej|spusc(?:ic)?|upusc"),
    steps: /(^| )(\d{1,2}) (?:klik\w*|krok\w*|stopni\w*|stopien|pozycj\w+|oczk\w+|oczek|zabk\w+|punkt\w*)( |$)/,
    advised: W("zalecan\\w+|rekomendowan\\w+|zmierzon\\w+|wlasciw\\w+|prawidlow\\w+|sugerowan\\w+"),
    press: W("cisnieni\\w+|dopompuj|podpompuj|napompuj|spusc(?:ic)?|upusc|kpa|kilopaskal\\w*|bar(?:y|a|ow)?|psi"),
    pressFront: W("przedni\\w*|przod|przodu|przodzie"),
    pressRear: W("tyln\\w+|tyl|tylu"),
    pressTo: /^do$/,
    pressState: W("sa|jest|byly|bylo|rosna|rosnie|spada|spadaja|spadlo|przypomnij|za wysokie|za niskie|za duze|za male|w normie|minut\\w*|sekund\\w*|okrazen\\w*|maja"),
  },
};

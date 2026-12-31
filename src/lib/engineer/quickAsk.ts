/**
 * Questions et ordres courts que les mots-clés lisaient de travers (module pur) : « combien
 * de temps je perds aux stands » donnait le temps de course, « c'est le dernier tour ? » le
 * chrono du dernier tour. Phrases entières seulement, sur le texte normalisé du routeur.
 */

export type QuickIntent = "classLeader" | "pitLoss" | "remaining" | "pitWindow" | "fuel" | "pitsOpen" | "stayOut" | "pitTyresNone" | "carInfo";

/** Mots de liaison sans effet en tête et en fin de phrase. */
const LEAD: Record<string, string> = {
  fr: "(?:et |dis moi |dis |alors )?",
  en: "(?:and |tell me |so )?",
  es: "(?:y |dime )?",
  de: "(?:und |sag mir )?",
  it: "(?:e |dimmi )?",
  pt: "(?:e |me diz |me fala )?",
  ru: "(?:i |a |skazhi )?",
  pl: "(?:i |a |powiedz )?",
  nl: "(?:en |zeg )?",
};
/** « … ou pas ? », « … ouverts ou fermés ? » : la même question. Pas après un ordre. */
const OR_NOT =
  "(?: (?:ou|or|o|oder|ili|czy|of) (?:pas|non|not|no|nicht|nein|nao|net|nie|niet|ouverte?s?|fermee?s?|open|closed|abiert[oa]s?|cerrad[oa]s?|offen|zu|geschlossen|apert[oaie]|chius[oaie]|abert[oa]s?|fechad[oa]s?|otkryt[oy]?|zakryt[oy]?|otwart[aey]|zamkniet[aey]|dicht|gesloten))?";
const ORDERS: ReadonlySet<QuickIntent> = new Set(["stayOut", "pitTyresNone"]);
const TAIL = "(?: (?:s il te plait|please|por favor|bitte|per favore|pozhaluysta|prosze|alsjeblieft))?";

const L: Record<string, [QuickIntent, string][]> = {
  fr: [
    ["classLeader", "(?:(?:c est )?(?:quel|quoi)(?: est)?(?: mon| l| notre)? |(?:mon |l |notre )?|(?:il y a )?combien d |donne moi l )(?:ecart|retard)(?: est de combien)? (?:avec|sur|au|du|par rapport au) (?:le )?(?:leader|premier|1er|tete de course)|(?:le leader|le premier) est (?:a combien|ou|loin)|combien (?:sur|derriere|avec) le (?:leader|premier)"],
    ["pitLoss", "(?:combien(?: de temps| de secondes)?|quel temps)(?: est ce)?(?: que)? (?:je perds|on perd|je vais perdre|on va perdre|ca coute|ca me coute|coute) (?:(?:aux?|dans les|en passant aux?) stands?|un arret|l arret|a l arret|un pit ?stop|de m arreter|si je (?:m arrete|rentre))|(?:combien (?:me )?coute (?:un|l) arret)|(?:c est quoi |quelle est )?(?:la )?perte (?:au|aux) stands?"],
    ["remaining", "(?:c est|est ce(?: que c est)?|on est dans|c est bien|la c est) (?:le|mon|notre) dernier tour(?: la)?|dernier tour ou pas"],
    ["pitWindow", "(?:c est quoi|quelle est|c est quoi deja|on fait quoi comme|donne moi|rappelle moi|on a quoi comme) (?:la |notre |ma )?strategie|(?:la )?strategie"],
    ["fuel", "(?:(?:est ce que )?(?:je peux|on peut|je vais|on va|je pourrai|ca va) )(?:tenir|aller|finir)(?: comme ca)? (?:jusqu a la fin|jusqu au bout|jusqu a l arrivee|jusqu au drapeau)|(?:je|on|ca) (?:tiens|tient|vais|va) (?:jusqu a la fin|jusqu au bout|jusqu a l arrivee)"],
    ["pitsOpen", "(?:est ce que )?(?:les stands|la voie des stands|la pit ?lane|les pits)(?: ils| elle)? (?:sont|est)(?: ils| elle)?(?: deja| encore)? (?:ouverte?s?|fermee?s?)|(?:stands|pit ?lane) (?:ouverte?s?|fermee?s?)"],
    ["stayOut", "(?:annule|oublie|laisse tomber|on annule|j annule) (?:l |mon |notre |cet |le |ce )?(?:arret|arret prevu|pit ?stop|passage aux stands)"],
    ["pitTyresNone", "(?:juste|que|seulement|uniquement|mets juste|fais juste|on fait juste) (?:de l |de |du |l |le |d )?(?:essence|carburant|plein|energie)|(?:de l |du )(?:essence|carburant) (?:seulement|uniquement|c est tout)|(?:decoche|enleve la coche des) (?:les |tous les )?pneus"],
    ["carInfo", "(?:la |le )?(?:numero )?(\\d{1,3}) (?:est|elle est|il est) (?:a combien(?: de moi| de nous)?|ou|loin)|(?:a combien|ou) est (?:la |le )?(?:numero )?(\\d{1,3})"],
  ],
  en: [
    ["classLeader", "(?:what s |what is )?(?:the |my |our )?gap (?:to|with|from) (?:the )?(?:leader|first|p1|lead)|how far (?:is|away is|ahead is) the leader"],
    ["pitLoss", "how much(?: time)? (?:do|will|would|does) (?:i|we|it|a stop|a pit ?stop)(?: cost me| cost)? ?(?:lose|cost)?(?: in the pits| at a stop| in the pit ?lane| by pitting| if i (?:pit|box|stop)| to (?:pit|stop|box))?(?<=pits|stop|lane|pitting|pit|box|cost)|(?:what s |what is )?(?:the )?pit ?(?:stop |lane )?loss"],
    ["remaining", "(?:is (?:this|it)|this is|are we on) (?:the |my |our )?(?:last|final) lap(?: or not)?"],
    ["pitWindow", "(?:what s|what is|remind me of|give me) (?:the |our |my )?strategy|strategy"],
    ["fuel", "(?:can|will|do|could) (?:i|we) (?:make it|make|get|go|last|run)(?: it)? (?:to the (?:end|finish|flag)|until the end)"],
    ["pitsOpen", "(?:are|is) the (?:pits|pit ?lane|pit) (?:open|closed)(?: yet| now)?|(?:pits|pit ?lane) (?:open|closed)"],
    ["stayOut", "(?:cancel|forget|scrap|abort) (?:the |my |our |that )?(?:stop|pit ?stop|planned stop|box call)"],
    ["pitTyresNone", "(?:just|only) (?:the )?(?:fuel|petrol|gas|energy)|(?:fuel|petrol|gas|energy) only|(?:uncheck|untick) (?:the |all )?(?:tyres|tires)"],
    ["carInfo", "(?:where s|where is|how far is|how far s) (?:the |car |number )?(\\d{1,3})(?: car)?"],
  ],
  es: [
    ["classLeader", "(?:cual es |que )?(?:la |mi )?(?:diferencia|distancia|ventaja) (?:con|al|del|sobre) (?:el )?(?:lider|primero)|a cuanto (?:esta|estoy) (?:el lider|del lider|el primero|del primero)"],
    ["pitLoss", "cuanto(?: tiempo)? (?:pierdo|perdemos|se pierde|voy a perder|cuesta) (?:en (?:los )?(?:boxes|pits)|en la parada|una parada|la parada|si paro|parando)"],
    ["remaining", "(?:es|esta es|estamos en) (?:la |mi )?ultima vuelta"],
    ["pitWindow", "(?:cual es|que|dime|recuerdame) (?:la |nuestra |mi )?estrategia|(?:la )?estrategia"],
    ["fuel", "(?:puedo |podemos |voy a |vamos a )?(?:llego|llegamos|llegar|aguanto|aguantar) (?:hasta el final|a la meta|al final|hasta la meta)"],
    ["pitsOpen", "(?:estan |esta )?(?:abiertos?|abierta|cerrados?|cerrada) (?:los boxes|el pit ?lane|la calle de boxes)|(?:los boxes|el pit ?lane|la calle de boxes) (?:estan|esta) (?:abiertos?|abierta|cerrados?|cerrada)"],
    ["stayOut", "(?:cancela|anula|olvida) (?:la |mi |esa )?parada(?: en boxes| prevista)?"],
    ["pitTyresNone", "(?:solo|solamente) (?:la )?(?:gasolina|combustible|energia)|(?:desmarca|quita la marca de) (?:los )?neumaticos"],
    ["carInfo", "a cuanto esta (?:el |la )?(?:numero )?(\\d{1,3})|(?:el |la )?(\\d{1,3}) (?:a cuanto esta|donde esta)"],
  ],
  de: [
    ["classLeader", "(?:wie (?:gross|viel) ist |was ist )?(?:der |mein )?(?:abstand|ruckstand) (?:zum|auf den|zur|auf die) (?:fuhrenden|ersten|spitze|leader)|wie weit (?:ist|weg ist) (?:der fuhrende|der erste|die spitze)(?: weg)?"],
    ["pitLoss", "wie ?viel(?: zeit| sekunden)? (?:verliere ich|verlieren wir|verliert man|kostet)(?: mich)? (?:an der box|in der box|beim stopp|beim boxenstopp|(?:ein|der) (?:stopp|boxenstopp))"],
    ["remaining", "(?:ist )?(?:das|es) (?:ist )?(?:die |meine |unsere )?letzte runde|ist (?:das|es|jetzt) (?:die )?letzte runde"],
    ["pitWindow", "(?:was ist|wie ist|wie lautet) (?:die |unsere |meine )?strategie|(?:die )?strategie"],
    ["fuel", "(?:schaffe ich es|schaffen wir es|komme ich|kommen wir|halte ich|reicht es) (?:bis )?(?:zum ende|ins ziel|bis zum schluss|zum schluss)(?: durch)?"],
    ["pitsOpen", "(?:ist |sind )(?:die )?(?:box|boxen|boxengasse) (?:offen|geoffnet|zu|geschlossen)|(?:box|boxen|boxengasse) (?:offen|zu|geschlossen)"],
    ["stayOut", "(?:den |unseren )?(?:stopp|boxenstopp) (?:abbrechen|streichen|vergessen|absagen)|vergiss den (?:stopp|boxenstopp)"],
    ["pitTyresNone", "nur (?:sprit|benzin|kraftstoff|energie|tanken)|(?:den )?haken bei (?:den )?reifen (?:weg|raus)"],
    ["carInfo", "wie weit ist (?:die |der |nummer )?(\\d{1,3})(?: weg| entfernt)?|wo ist (?:die |der )?(\\d{1,3})"],
  ],
  it: [
    ["classLeader", "(?:qual e |che |quanto e )?(?:il |mio |il mio )?(?:distacco|ritardo|gap) (?:dal|sul|con il|col) (?:leader|primo)|a quanto e il (?:leader|primo)|quanto (?:e lontano|dista) il (?:leader|primo)"],
    ["pitLoss", "quanto(?: tempo)? (?:perdo|perdiamo|si perde|costa) (?:ai box|in pit ?lane|con la sosta|una sosta|la sosta|se mi fermo|fermandomi)"],
    ["remaining", "(?:e|questo e|siamo all) ?(?:l )?ultimo giro"],
    ["pitWindow", "(?:qual e|che|dimmi|ricordami) (?:la |nostra |la nostra )?strategia(?: abbiamo)?|(?:la )?strategia"],
    ["fuel", "(?:posso |possiamo |riesco ad |riesco a )?(?:arrivo|arriviamo|arrivare|tengo|teniamo) (?:fino alla fine|fino al traguardo|al traguardo|alla fine)"],
    ["pitsOpen", "(?:i box|la pit ?lane|la corsia box) (?:sono|e) (?:aperti|aperta|chiusi|chiusa)|(?:sono |e )?(?:aperti|aperta|chiusi|chiusa) (?:i box|la pit ?lane)"],
    ["stayOut", "(?:annulla|cancella|lascia perdere|dimentica) (?:la |quella )?sosta(?: prevista)?"],
    ["pitTyresNone", "(?:solo|soltanto) (?:la |il )?(?:benzina|carburante|energia)|(?:togli la spunta (?:alle|dalle)|deseleziona le) gomme"],
    ["carInfo", "a quanto e (?:la |il )?(?:numero )?(\\d{1,3})|(?:la |il )?(\\d{1,3}) a quanto e|quanto dista (?:la |il )?(\\d{1,3})"],
  ],
  pt: [
    ["classLeader", "(?:qual e |qual )?(?:a |minha |a minha )?(?:diferenca|distancia|desvantagem) (?:para|pro|pra|ao|do|com) (?:o )?(?:lider|primeiro)|a quanto (?:esta|ta) o (?:lider|primeiro)"],
    ["pitLoss", "quanto(?: tempo)?(?: que)? (?:eu |a gente )?(?:perco|perde|vou perder|custa) (?:nas?|nos?|em uma|numa|com a|uma|a|se eu) (?:box|boxes|pit|pits|pit ?stop|parada|paragem|parar)"],
    ["remaining", "(?:e|esta e|essa e|estamos na) (?:a |minha )?ultima volta"],
    ["pitWindow", "(?:qual e|qual|me diz|me lembra) (?:a |nossa |a nossa )?estrategia|(?:a )?estrategia"],
    ["fuel", "(?:da (?:para|pra) (?:ir|chegar|aguentar)|consigo (?:ir|chegar)|eu chego|chego|aguento|a gente chega) (?:ate o (?:fim|final)|no final|na chegada|ate a chegada)"],
    ["pitsOpen", "(?:os boxes|o box|o pit ?lane|os pits) (?:estao|esta|tao|ta) (?:abertos?|fechados?)|(?:estao|esta|tao|ta) (?:abertos?|fechados?) (?:os boxes|o box|o pit ?lane)"],
    ["stayOut", "(?:cancela|esquece|anula) (?:a |minha |essa )?(?:parada|paragem)(?: prevista)?"],
    ["pitTyresNone", "(?:so|somente|apenas) (?:o |a )?(?:combustivel|gasolina|energia)|desmarca (?:os )?pneus"],
    ["carInfo", "a quanto (?:esta|ta) (?:o |a )?(?:numero )?(\\d{1,3})|(?:o |a )?(\\d{1,3}) (?:esta|ta) a quanto"],
  ],
  ru: [
    ["classLeader", "(?:kakoy |kakoe )?(?:moy |moe )?(?:otryv|otstavanie|razryv) (?:ot|do|s) (?:lidera|pervogo|liderom)|(?:kak daleko|skolko do|gde) (?:lider|lidera|pervogo)"],
    ["pitLoss", "skolko(?: vremeni| sekund)? (?:ya |my )?(?:teryayu|teryaem|poteryayu|poteryaem|teryaetsya|stoit) (?:na |v )?(?:pit ?stop(?:e|)|boks(?:e|akh)|ostanovk[ae])"],
    ["remaining", "(?:eto|seychas) (?:moy |uzhe )?posledniy krug"],
    ["pitWindow", "(?:kakaya|kakova|napomni) (?:u nas |nasha )?strategiy[au]|strategiya"],
    ["pitsOpen", "(?:pit ?leyn|boksy|pity) (?:otkryt|otkryty|zakryt|zakryty)|(?:otkryt|otkryty|zakryt|zakryty)(?: li)? (?:pit ?leyn|boksy|pity)"],
    ["stayOut", "(?:otmeni|otmena|zabud pro|otmenyay) (?:ostanovku|ostanovki|pit ?stop(?:a|))"],
    ["pitTyresNone", "tolko (?:toplivo|benzin|energiyu|energiya)|snimi galochku s shin"],
    ["carInfo", "(?:kak daleko|gde) (?:nomer )?(\\d{1,3})"],
  ],
  pl: [
    ["classLeader", "(?:jaka jest |ile wynosi )?(?:moja )?(?:strata|roznica|odstep) (?:do|od) (?:lidera|pierwszego)|(?:jak daleko(?: jest)?|gdzie jest) (?:lider|do lidera|pierwszy)"],
    ["pitLoss", "ile(?: czasu| sekund)? (?:trace|tracimy|strace|stracimy|kosztuje)(?: mnie)? (?:w boksie|w boksach|na postoju|na pit ?stopie|w alei|(?:pit ?stop|postoj))"],
    ["remaining", "(?:czy )?(?:to|to jest|jest to) (?:moje |juz )?ostatnie okrazenie"],
    ["pitWindow", "(?:jaka jest|jaka mamy|przypomnij) (?:nasza )?strategi[aę]|strategia"],
    ["pitsOpen", "(?:czy )?(?:boksy|pit ?lane|aleja(?: serwisowa)?) (?:sa|jest) (?:otwarte|otwarta|otwarty|zamkniete|zamknieta|zamkniety)"],
    ["stayOut", "(?:anuluj|odwolaj|zapomnij o) (?:postoj|postoju|pit ?stop(?:ie|)|zjazd|zjezdzie)"],
    ["pitTyresNone", "tylko (?:paliwo|energia|energie|benzyna|tankowanie)|odznacz opony"],
    ["carInfo", "(?:jak daleko|gdzie)(?: jest)? (?:numer )?(\\d{1,3})"],
  ],
  nl: [
    ["classLeader", "(?:wat is |hoe groot is )?(?:het |mijn |de )?(?:verschil|gat|achterstand) (?:met|naar|op|tot) (?:de |nummer )?(?:leider|eerste|1|een)|hoe ver (?:is|zit) de (?:leider|eerste)(?: voor)?"],
    ["pitLoss", "hoeveel(?: tijd| seconden)? (?:verlies ik|verliezen we|kost)(?: mij| me)? (?:in de pits?|(?:bij|met) een (?:stop|pitstop)|een (?:stop|pitstop)|de stop)"],
    ["remaining", "(?:is )?(?:dit|het) (?:is )?(?:de |mijn |onze )?laatste ronde"],
    ["pitWindow", "(?:wat is|hoe is|vertel) (?:de |onze |mijn )?strategie|(?:de )?strategie"],
    ["pitsOpen", "(?:zijn|is) de (?:pits?|pitstraat|pitlane) (?:open|dicht|gesloten)|(?:pits|pitstraat|pitlane) (?:open|dicht)"],
    ["stayOut", "(?:annuleer|schrap|vergeet) (?:de |mijn |die )?(?:stop|pitstop)"],
    ["pitTyresNone", "(?:alleen|enkel) (?:maar )?(?:brandstof|benzine|energie|tanken)|(?:vink de banden uit|banden uitvinken)"],
    ["carInfo", "waar (?:is|zit) (?:de |nummer )?(\\d{1,3})"],
  ],
};

const RX = new Map<string, [QuickIntent, RegExp][]>();

function lexFor(lang: string): [QuickIntent, RegExp][] {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  const key = L[l] ? l : "en";
  let rx = RX.get(key);
  if (!rx) {
    // Le routeur écrit « un arrêt » « 1 arret ».
    rx = L[key].map(([id, src]) => [id, new RegExp(`^${LEAD[key]}(?:${src.replace(/\b(un|una|uma|ein|een|a)\b(?= )/g, "(?:$1|1)")})${ORDERS.has(id) ? "" : OR_NOT}${TAIL}$`)]);
    RX.set(key, rx);
  }
  return rx;
}

/** Question ou ordre court reconnu en entier, avec le numéro de voiture cité ; null sinon. */
export function quickAsk(norm: string, lang: string): { intent: QuickIntent; carNo?: string } | null {
  for (const [intent, re] of lexFor(lang)) {
    const m = re.exec(norm.trim());
    if (!m) continue;
    const carNo = intent === "carInfo" ? m.slice(1).find(Boolean) : undefined;
    return { intent, ...(carNo ? { carNo } : {}) };
  }
  return null;
}

/** « Et change les pneus » : la phrase complète l'ordre qui attend, elle ne le remplace pas. */
const AND: Record<string, RegExp> = {
  fr: /^(?:et|puis|et puis|et aussi|aussi|ajoute aussi) /,
  en: /^(?:and|also|then|plus) /,
  es: /^(?:y|tambien|luego) /,
  de: /^(?:und|auch|dann|dazu) /,
  it: /^(?:e|anche|poi) /,
  pt: /^(?:e|tambem|depois) /,
  ru: /^(?:i|a takzhe|takzhe|eshche) /,
  pl: /^(?:i|oraz|a takze|takze|jeszcze) /,
  nl: /^(?:en|ook|dan) /,
};
export function addsToOrder(norm: string, lang: string | undefined): boolean {
  return (AND[(lang || "en").slice(0, 2).toLowerCase()] ?? AND.en).test(norm.trim());
}

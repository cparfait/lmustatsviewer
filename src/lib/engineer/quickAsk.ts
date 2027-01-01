/**
 * Questions et ordres courts que les mots-clés lisaient de travers (module pur) : « combien
 * de temps je perds aux stands » donnait le temps de course, « c'est le dernier tour ? » le
 * chrono du dernier tour. Phrases entières seulement, sur le texte normalisé du routeur.
 */

export type QuickIntent = "classLeader" | "pitLoss" | "remaining" | "pitWindow" | "fuel" | "forecast" | "pitsOpen" | "stayOut" | "pitTyresNone" | "carInfo";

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

/**
 * « … jusqu'à la fin », pour la pluie. « Il pleut jusqu'à la fin ? » était lu « essence jusqu'à
 * la fin », et « la pluie va durer ? » « pneus pluie » (audit 01/01, Q-5).
 */
const TO_END: Record<string, string> = {
  fr: "(?:jusqu (?:a la fin|au bout|a l arrivee|au drapeau)(?: de la (?:course|session|seance))?|toute la (?:course|session|seance))",
  en: "(?:(?:to|until|till|til) the (?:end|finish|flag)(?: of the (?:race|session))?|(?:for )?the (?:whole|rest of the) (?:race|session))",
  es: "(?:hasta (?:el final|el fin|la meta|la bandera)(?: de la (?:carrera|sesion))?|toda la (?:carrera|sesion))",
  de: "(?:bis (?:zum|ans|ins) (?:ende|schluss|ziel)(?: des rennens| der session)?|das ganze rennen)",
  it: "(?:fino (?:alla fine|al traguardo|in fondo|alla bandiera)(?: della (?:gara|sessione))?|tutta la (?:gara|sessione))",
  pt: "(?:ate (?:ao|o|a) (?:fim|final|chegada|bandeira|meta)(?: da (?:corrida|sessao|prova))?|a (?:corrida|prova|sessao) (?:toda|inteira))",
  ru: "(?:do (?:kontsa|finisha)(?: gonki| sessii)?|vsyu gonku)",
  pl: "(?:do (?:konca|mety)(?: wyscigu| sesji)?|przez caly wyscig)",
  nl: "(?:tot (?:het einde|het eind|de finish|de vlag)(?: van de (?:race|wedstrijd|sessie))?|de hele (?:race|wedstrijd))",
};

const L: Record<string, [QuickIntent, string][]> = {
  fr: [
    ["classLeader", "(?:(?:c est )?(?:quel|quoi)(?: est)?(?: mon| l| notre)? |(?:mon |l |notre )?|(?:il y a )?combien d |donne moi l )(?:ecart|retard)(?: est de combien)? (?:avec|sur|au|du|par rapport au) (?:le )?(?:leader|premier|1er|tete de course)|(?:le leader|le premier) est (?:a combien|ou|loin)|combien (?:sur|derriere|avec) le (?:leader|premier)"],
    ["pitLoss", "(?:combien(?: de temps| de secondes)?|quel temps)(?: est ce)?(?: que)? (?:je perds|on perd|je vais perdre|on va perdre|ca coute|ca me coute|coute) (?:(?:aux?|dans les|en passant aux?) stands?|un arret|l arret|a l arret|un pit ?stop|de m arreter|si je (?:m arrete|rentre))|(?:combien (?:me )?coute (?:un|l) arret)|(?:c est quoi |quelle est )?(?:la )?perte (?:au|aux) stands?"],
    ["remaining", "(?:c est|est ce(?: que c est)?|on est dans|c est bien|la c est) (?:le|mon|notre) dernier tour(?: la)?|dernier tour ou pas"],
    ["pitWindow", "(?:c est quoi|quelle est|c est quoi deja|on fait quoi comme|donne moi|rappelle moi|on a quoi comme) (?:la |notre |ma )?strategie|(?:la )?strategie"],
    ["fuel", "(?:(?:est ce que )?(?:je peux|on peut|je vais|on va|je pourrai|ca va) )(?:tenir|aller|finir)(?: comme ca)? (?:jusqu a la fin|jusqu au bout|jusqu a l arrivee|jusqu au drapeau)|(?:je|on|ca) (?:tiens|tient|vais|va) (?:jusqu a la fin|jusqu au bout|jusqu a l arrivee)"],
    ["forecast", `(?:est ce que? )?(?:il|ca) (?:pleut|pleuvra|va pleuvoir|(?:va )?continuer? (?:a|de) pleuvoir) (?:encore )?(?:longtemps|${TO_END.fr})|(?:est ce que? )?(?:il|ca) (?:va )?(?:continuer? (?:a|de)|(?:s )?arreter? de) pleuvoir(?: bientot| quand| avant la fin)?|(?:est ce que )?(?:la|cette) pluie (?:va |peut )?(?:durer?|continuer?|rester?|tenir|tient|tomber?|s arreter?|se calmer?|cesser?|passer?)(?: encore)?(?: longtemps| bientot| quand| combien de temps)?(?: ${TO_END.fr}| avant (?:la fin|l arrivee|le drapeau))?|la pluie ${TO_END.fr}|quand (?:est ce que? )?(?:la pluie (?:va )?(?:s arreter?|cesser?)|s arrete la pluie|(?:il|ca) (?:va )?(?:s )?arreter? de pleuvoir)|(?:combien de temps|jusqu a quand) (?:est ce que? )?(?:(?:la pluie )?(?:va )?durer?(?: la pluie)?|(?:il )?va pleuvoir|il pleut)`],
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
    ["forecast", `(?:is it|it s|it is|will it) (?:going to |gonna )?(?:keep )?rain(?:ing)? (?:much longer|for long|${TO_END.en})|(?:will|does|is) it (?:going to |gonna )?(?:keep|continue|stop) raining(?: soon| for long| much longer| before the (?:end|finish|flag))?|(?:will|does|is) (?:the|this) rain (?:going to |gonna )?(?:last(?:ing)?|keep (?:going|falling|up)|continue|stay(?:ing)?|hold|stop(?:ping)?|ease(?: off| up)?|go away|clear(?: up)?)(?: soon| long| for long| much longer)?(?: ${TO_END.en}| before the (?:end|finish|flag))?|the rain ${TO_END.en}|when (?:will|does|is) (?:the rain (?:going to )?(?:stop|end|ease)|it (?:going to )?stop raining)|how long (?:will|does|is) (?:(?:the|this) rain (?:going to )?(?:last|stay|continue)|it (?:going to )?(?:keep )?rain(?:ing)?)(?: for)?`],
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
    ["forecast", `(?:llueve|llovera|va a llover|esta lloviendo|(?:va a seguir|seguira|sigue) lloviendo) (?:mucho(?: tiempo| mas)?|${TO_END.es})|(?:(?:va a seguir|seguira|sigue) lloviendo|(?:va a parar|va a dejar|deja|para) de llover)(?: pronto| antes del final)?|(?:(?:la|esta) lluvia (?:va a )?(?:(?:durar|dura|durara|seguir|sigue|seguira|continuar|continua|continuara|parar|parara|cesar|cesa|acabar|acaba|terminar|termina)|para|se queda|aguanta)|(?:va a )?(?:durar|dura|durara|seguir|sigue|seguira|continuar|continua|continuara|parar|parara|cesar|cesa|acabar|acaba|terminar|termina) la lluvia)(?: mucho(?: tiempo| mas)?| pronto| cuando)?(?: ${TO_END.es}| antes del final)?|la lluvia ${TO_END.es}|cuando (?:(?:va a )?(?:para|parar|parara|termina|acaba) (?:la lluvia|de llover)|(?:deja|va a dejar) de llover)|cuanto(?: tiempo)? (?:va a )?(?:dura|durar|durara|sigue|seguira) (?:la lluvia|lloviendo)`],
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
    ["forecast", `(?:regnet es|es regnet) (?:noch )?(?:lange|weiter|${TO_END.de})(?: weiter)?|wird es (?:noch )?(?:(?:lange|weiter|${TO_END.de}) regnen|weiterregnen)(?: ${TO_END.de})?|(?:(?:halt|dauert|bleibt|hort|geht|zieht) (?:der|dieser) regen|der regen (?:halt|dauert|bleibt|hort|geht|zieht))(?: noch)?(?: bald| lange| vor dem (?:ende|ziel)| ${TO_END.de})?(?: (?:an|auf|durch|vorbei|weiter|weg))?(?: ${TO_END.de})?|der regen ${TO_END.de}|wann hort (?:der regen auf|es auf zu regnen)|wie lange (?:regnet es|(?:dauert|halt|bleibt) der regen)(?: noch)?(?: an)?`],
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
    ["forecast", `(?:piove|piovera|sta piovendo|(?:continua|continuera) a piovere) (?:ancora )?(?:(?:per )?molto|a lungo|${TO_END.it})|(?:(?:continua|continuera) a|(?:smette|smettera) di) piovere(?: presto| prima della fine)?|(?:(?:la|questa) pioggia (?:dura|durera|continua|continuera|resta|restera|rimane|smette|smettera|finisce|finira|si ferma|passa)|(?:dura|durera|continua|continuera|resta|restera|rimane|smette|smettera|finisce|finira|si ferma|passa) la pioggia)(?: ancora)?(?: molto| a lungo| presto| quando)?(?: ${TO_END.it}| prima della fine)?|(?:la|c e) pioggia ${TO_END.it}|quando (?:(?:smette|smettera) (?:di piovere|la pioggia)|(?:finisce|finira) la pioggia)|quanto (?:dura|durera) (?:ancora )?la pioggia`],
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
    ["forecast", `(?:chove|chovera|vai chover|(?:esta|ta) chovendo|esta a chover|(?:continua|vai continuar) (?:a chover|chovendo)) (?:muito(?: tempo)?|${TO_END.pt})|(?:(?:continua|vai continuar) (?:a chover|chovendo)|(?:para|vai parar) de chover)(?: logo| em breve| antes do (?:fim|final))?|(?:(?:a|essa|esta) chuva (?:vai )?(?:(?:durar|dura|continuar|continua|parar|ficar|fica|passar|passa|acabar|acaba)|para)|(?:vai )?(?:durar|dura|continuar|continua|parar|ficar|fica|passar|passa|acabar|acaba) a chuva)(?: muito(?: tempo)?| logo| em breve| quando)?(?: ${TO_END.pt}| antes do (?:fim|final))?|a chuva ${TO_END.pt}|quando (?:a chuva (?:vai )?(?:para|parar|acaba|acabar|passa|passar)|(?:para|vai parar) (?:a chuva|de chover))|(?:quanto tempo|ate quando) (?:(?:a chuva )?(?:vai )?(?:dura|durar)(?: a chuva)?|vai chover)`],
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
    ["forecast", `(?:budet li )?dozhd (?:budet )?(?:eshche )?(?:idti )?(?:nadolgo|dolgo|${TO_END.ru})|budet(?: li)? (?:idti )?dozhd ${TO_END.ru}|(?:dolgo|skolko) (?:eshche )?budet (?:idti )?dozhd|dozhd (?:skoro )?(?:zakonchitsya|prekratitsya|konchitsya|proydet|prodolzhitsya)(?: skoro| do finisha)?|(?:(?:skoro|kogda) )?(?:zakonchitsya|prekratitsya|konchitsya|proydet)(?: li)? dozhd(?: do finisha)?`],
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
    ["forecast", `(?:czy )?(?:bedzie |wciaz |nadal )?(?:padac|padalo|pada) (?:jeszcze )?(?:dlugo|${TO_END.pl})|(?:czy )?deszcz (?:sie )?(?:utrzyma|skonczy|potrwa|przejdzie|ustanie|przestanie padac)(?: sie)?(?: jeszcze)?(?: dlugo| wkrotce| niedlugo)?(?: ${TO_END.pl}| przed koncem)?|(?:czy )?deszcz ${TO_END.pl}|(?:czy |kiedy )?(?:przestanie padac|skonczy sie deszcz|ustanie deszcz)(?: wkrotce| niedlugo| przed koncem)?|jak dlugo (?:jeszcze )?(?:bedzie (?:padac|padalo)|potrwa deszcz)`],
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
    ["forecast", `(?:regent het|het regent|blijft het regenen|het blijft regenen|gaat het regenen) (?:nog )?(?:lang|${TO_END.nl})|blijft het regenen|(?:stopt het|houdt het op) (?:snel )?met regenen(?: voor het einde)?|(?:(?:blijft|duurt|stopt|houdt) de regen|de regen (?:blijft|duurt|stopt|houdt))(?: nog)?(?: lang| snel| voor het einde| ${TO_END.nl})?(?: (?:aan|op|hangen))?(?: ${TO_END.nl})?|de regen ${TO_END.nl}|wanneer (?:stopt de regen|houdt de regen op|stopt het met regenen)|hoe lang (?:duurt de regen|blijft het regenen|regent het)(?: nog)?`],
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

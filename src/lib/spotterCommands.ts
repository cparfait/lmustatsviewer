/**
 * Spotter Couche 2 — grammaire fermée + mapping intentions.
 *
 * Le vocabulaire reconnu vit **ici** (proche du moteur Vosk), par langue. Chaque
 * intention a une liste de phrases/synonymes courts ; `buildGrammar` en fait la
 * liste plate passée à Vosk (qui contraint sa sortie à ce vocabulaire), et
 * `matchIntent` retrouve l'intention depuis le texte reconnu.
 *
 * L'utilisateur peut **lister/modifier** ces phrases depuis la Config : les
 * overrides sont persistés par langue (`spotter_commands` JSON) et fusionnés
 * par-dessus les défauts (`getPhrases`). Édition de la langue active uniquement.
 *
 * Les **réponses** correspondantes sont construites dans `spotter.ts::buildAnswer`
 * à partir de `LiveData`. `repeat`/`mute` sont des commandes de contrôle gérées
 * directement par le hook (`useSpotter`).
 */

import { config } from "@/lib/api";

export type Intent =
  | "status"
  | "gap"
  | "fuel"
  | "tyres"
  | "position"
  | "pace"
  | "remaining"
  | "weather"
  | "pit"
  | "rival"
  | "ahead"
  | "behind"
  | "classLeader"
  | "closing"
  | "traffic"
  | "forecast"
  | "tyreTemp"
  | "brakeBias"
  | "brakeTemp"
  | "brakeWear"
  | "rivalStops"
  | "tyreChange"
  | "battery"
  | "sessionBest"
  | "pitWindow"
  | "stops"
  | "stopsDone"
  | "ackBox"
  | "stayOut"
  | "yes"
  | "no"
  | "watchCancel"
  | "repeat"
  | "mute";

/** Phrases reconnues par intention, pour chaque langue (codes 2 lettres). */
const GRAMMAR: Record<string, Record<Intent, string[]>> = {
  fr: {
    status: ["statut", "résumé", "situation", "point", "où j'en suis"],
    gap: ["écart", "quel écart", "gap", "devant", "derrière"],
    fuel: ["carburant", "essence", "fuel", "combien d'essence", "autonomie"],
    tyres: ["pneus", "gommes", "état des pneus", "usure"],
    position: ["position", "quelle position", "classement", "leader"],
    pace: ["rythme", "mon rythme", "dernier tour", "meilleur tour", "chrono"],
    remaining: ["restant", "combien de tours", "temps restant", "il reste"],
    weather: ["météo", "pluie", "temps", "température"],
    pit: ["stand", "aux stands", "si je rentre", "arrêt", "si je m'arrête", "pit"],
    rival: ["rival", "bagarre", "bataille", "adversaire", "duel"],
    ahead: ["qui est devant", "voiture devant", "pilote devant"],
    behind: ["qui est derrière", "voiture derrière", "pilote derrière"],
    classLeader: ["qui mène", "qui est premier", "leader de ma classe", "premier de ma classe"],
    closing: ["je reviens", "est-ce que je reviens", "je rattrape", "il revient"],
    traffic: ["trafic", "retardataires", "quand je rattrape le trafic"],
    forecast: ["prévisions", "prévision météo", "va-t-il pleuvoir"],
    tyreTemp: ["température des pneus", "température pneus"],
    brakeBias: ["répartition", "répartition de freinage"],
    brakeTemp: ["température des freins", "freins chauds", "freins froids"],
    brakeWear: ["plaquettes", "mes plaquettes", "usure des plaquettes", "état des plaquettes", "usure des freins", "état des freins"],
    rivalStops: ["arrêts du leader", "arrêts des rivaux", "relais du leader"],
    tyreChange: ["quels pneus changer", "pneus pluie ou slicks"],
    battery: ["batterie", "énergie", "hybride"],
    sessionBest: ["meilleur tour de la session", "meilleur temps de la session"],
    pitWindow: ["quand m'arrêter", "quand je m'arrête", "fenêtre d'arrêt", "jusqu'à quand"],
    stopsDone: ["combien d'arrêts j'ai fait", "combien de fois je me suis arrêté", "arrêts déjà faits"],
    stops: ["combien d'arrêts", "nombre d'arrêts"],
    ackBox: ["compris", "reçu", "bien reçu", "je rentre"],
    stayOut: ["je reste dehors", "on reste dehors"],
    yes: ["oui", "ouais", "affirmatif"],
    no: ["non", "négatif"],
    watchCancel: ["annule les alertes", "oublie les alertes"],
    repeat: ["répète", "répéter", "redis", "quoi"],
    mute: ["silence", "tais-toi", "mute", "coupe", "active le son"],
  },
  en: {
    status: ["status", "summary", "where am i", "situation"],
    gap: ["gap", "what's the gap", "ahead", "behind"],
    fuel: ["fuel", "how much fuel", "petrol", "range"],
    tyres: ["tyres", "tires", "tyre", "wear", "tyre status"],
    position: ["position", "what position", "standings", "leader"],
    pace: ["pace", "my pace", "last lap", "best lap", "lap time"],
    remaining: ["remaining", "how many laps", "time left", "laps left"],
    weather: ["weather", "rain", "temperature", "is it raining"],
    pit: ["pit", "pit stop", "if i pit", "box", "should i pit", "pit now"],
    rival: ["rival", "battle", "who am i racing", "fight", "duel"],
    ahead: ["who is ahead", "car ahead", "who's in front"],
    behind: ["who is behind", "car behind"],
    classLeader: ["who is leading", "class leader", "who is first"],
    closing: ["am i catching", "am i closing", "is he catching"],
    traffic: ["traffic", "backmarkers", "slower cars"],
    forecast: ["forecast", "weather forecast", "will it rain"],
    tyreTemp: ["tyre temperature", "tire temperature", "tyre temps"],
    brakeBias: ["brake bias", "brake balance"],
    brakeTemp: ["brake temperature", "brake temps", "brakes hot"],
    brakeWear: ["brake pads", "my pads", "pad wear", "brake wear"],
    rivalStops: ["leader stops", "rival stops", "leader stint"],
    tyreChange: ["which tyres", "wets or slicks"],
    battery: ["battery", "energy", "hybrid"],
    sessionBest: ["session best", "fastest lap", "best lap of the session"],
    pitWindow: ["when do i pit", "pit window", "when should i pit"],
    stopsDone: ["how many stops have i made", "how many times have i pitted", "stops so far"],
    stops: ["how many stops", "number of stops"],
    ackBox: ["copy", "copy that", "understood", "roger"],
    stayOut: ["staying out", "i'm staying out", "stay out"],
    yes: ["yes", "yeah", "affirmative"],
    no: ["no", "nope", "negative"],
    watchCancel: ["cancel alerts", "clear alerts"],
    repeat: ["repeat", "say again", "what", "again"],
    mute: ["mute", "quiet", "shut up", "silence", "unmute"],
  },
  es: {
    status: ["estado", "resumen", "situación", "dónde estoy"],
    gap: ["diferencia", "distancia", "delante", "detrás"],
    fuel: ["combustible", "gasolina", "cuánto combustible", "autonomía"],
    tyres: ["neumáticos", "gomas", "desgaste", "estado neumáticos"],
    position: ["posición", "qué posición", "clasificación", "líder"],
    pace: ["ritmo", "mi ritmo", "última vuelta", "mejor vuelta", "tiempo"],
    remaining: ["restante", "cuántas vueltas", "tiempo restante", "quedan"],
    weather: ["clima", "lluvia", "tiempo", "temperatura"],
    pit: ["boxes", "entrar a boxes", "parada", "si entro", "pit"],
    rival: ["rival", "batalla", "pelea", "adversario", "duelo"],
    ahead: ["quién va delante", "coche de delante"],
    behind: ["quién va detrás", "coche de detrás"],
    classLeader: ["quién lidera", "quién va primero", "líder de mi clase"],
    closing: ["le estoy alcanzando", "me acerco", "se acerca"],
    traffic: ["tráfico", "doblados", "coches lentos"],
    forecast: ["pronóstico", "va a llover", "previsión"],
    tyreTemp: ["temperatura de neumáticos", "temperatura neumáticos"],
    brakeBias: ["reparto de frenada", "reparto de frenos"],
    brakeTemp: ["temperatura de frenos", "frenos calientes"],
    brakeWear: ["pastillas", "mis pastillas", "desgaste de pastillas", "desgaste de frenos"],
    rivalStops: ["paradas del líder", "paradas de los rivales"],
    tyreChange: ["qué neumáticos cambio", "lluvia o slicks"],
    battery: ["batería", "energía", "híbrido"],
    sessionBest: ["mejor vuelta de la sesión", "vuelta rápida"],
    pitWindow: ["cuándo paro", "ventana de parada", "cuándo entro"],
    stopsDone: ["cuántas paradas he hecho", "cuántas paradas llevo", "cuántas veces he parado"],
    stops: ["cuántas paradas", "número de paradas"],
    ackBox: ["entendido", "recibido", "copiado"],
    stayOut: ["me quedo fuera", "sigo en pista"],
    yes: ["sí", "si", "claro", "afirmativo"],
    no: ["no", "negativo"],
    watchCancel: ["cancela las alertas", "borra las alertas"],
    repeat: ["repite", "repetir", "otra vez", "qué"],
    mute: ["silencio", "cállate", "calla", "activa el sonido"],
  },
  de: {
    status: ["status", "zusammenfassung", "lage", "wo stehe ich"],
    gap: ["abstand", "lücke", "vorne", "hinten"],
    fuel: ["sprit", "benzin", "kraftstoff", "wie viel sprit", "reichweite"],
    tyres: ["reifen", "verschleiß", "reifenstatus"],
    position: ["position", "welche position", "platzierung", "führung"],
    pace: ["tempo", "mein tempo", "letzte runde", "beste runde", "rundenzeit"],
    remaining: ["restlich", "wie viele runden", "restzeit", "verbleibend"],
    weather: ["wetter", "regen", "temperatur"],
    pit: ["box", "boxenstopp", "wenn ich reinkomme", "boxen", "pit"],
    rival: ["rivale", "duell", "kampf", "gegner"],
    ahead: ["wer ist vor mir", "auto vor mir"],
    behind: ["wer ist hinter mir", "auto hinter mir"],
    classLeader: ["wer führt", "wer ist erster", "klassenführer"],
    closing: ["hole ich auf", "komme ich ran", "holt er auf"],
    traffic: ["verkehr", "überrundete", "langsamere autos"],
    forecast: ["vorhersage", "wettervorhersage", "wird es regnen"],
    tyreTemp: ["reifentemperatur", "temperatur der reifen"],
    brakeBias: ["bremsbalance", "bremsverteilung"],
    brakeTemp: ["bremstemperatur", "bremsen heiß"],
    brakeWear: ["bremsbeläge", "beläge", "belagverschleiß", "bremsverschleiß"],
    rivalStops: ["stopps des führenden", "stopps der gegner"],
    tyreChange: ["welche reifen", "regen oder slicks"],
    battery: ["batterie", "energie", "hybrid"],
    sessionBest: ["schnellste runde", "bestzeit der session"],
    pitWindow: ["wann komme ich rein", "boxenfenster", "wann muss ich rein"],
    stopsDone: ["wie viele stopps habe ich gemacht", "wie oft war ich in der box", "wie oft war ich an der box"],
    stops: ["wie viele stopps", "anzahl der stopps"],
    ackBox: ["verstanden", "roger", "kopiert"],
    stayOut: ["ich bleibe draußen", "bleibe draußen"],
    yes: ["ja", "jawohl"],
    no: ["nein", "negativ"],
    watchCancel: ["alarme löschen", "alarme abbrechen"],
    repeat: ["wiederhole", "noch mal", "was"],
    mute: ["stumm", "ruhe", "halt den mund", "ton an"],
  },
  // Italien : mots courants uniquement (vocabulaire du modèle Vosk small-it),
  // sans apostrophe (« c'è », « l'ultimo ») ni anglicisme douteux. « tempo »
  // seul est évité (temps au tour ET météo : l'inclusion le prendrait pour la météo).
  it: {
    status: ["stato", "riepilogo", "situazione", "dove sono", "a che punto sono"],
    gap: ["distacco", "quale distacco", "davanti", "dietro"],
    fuel: ["benzina", "carburante", "quanta benzina", "autonomia", "consumo"],
    tyres: ["gomme", "pneumatici", "usura", "stato delle gomme"],
    position: ["posizione", "che posizione", "classifica", "leader"],
    pace: ["passo", "il mio passo", "ultimo giro", "miglior giro", "tempo sul giro"],
    remaining: ["rimanente", "quanti giri", "quanto manca", "tempo rimanente", "giri rimanenti"],
    weather: ["meteo", "pioggia", "che tempo fa", "temperatura"],
    pit: ["box", "ai box", "se rientro", "sosta", "se mi fermo"],
    rival: ["rivale", "battaglia", "avversario", "duello"],
    ahead: ["chi ho davanti", "chi è davanti", "macchina davanti"],
    behind: ["chi ho dietro", "chi è dietro", "macchina dietro"],
    classLeader: ["chi è in testa", "chi è primo", "primo della mia classe"],
    closing: ["lo sto prendendo", "sto recuperando", "mi sto avvicinando", "si avvicina"],
    traffic: ["traffico", "doppiati", "macchine lente"],
    forecast: ["previsioni", "previsioni meteo", "pioverà"],
    tyreTemp: ["temperatura gomme", "temperatura delle gomme", "temperatura pneumatici"],
    brakeBias: ["ripartizione", "ripartizione di frenata", "bilanciamento freni"],
    brakeTemp: ["temperatura dei freni", "freni caldi"],
    brakeWear: ["pastiglie", "le mie pastiglie", "usura pastiglie", "usura dei freni", "usura freni"],
    rivalStops: ["soste del leader", "soste degli avversari"],
    tyreChange: ["quali gomme cambio", "pioggia o slick"],
    battery: ["batteria", "energia", "ibrido"],
    sessionBest: ["miglior giro della sessione", "giro più veloce", "miglior tempo della sessione"],
    pitWindow: ["quando devo rientrare", "quando rientro", "quando mi fermo", "finestra di sosta", "fino a quando"],
    stopsDone: ["quante soste ho fatto", "quante volte mi sono fermato", "soste fatte"],
    stops: ["quante soste", "numero di soste", "quante fermate"],
    ackBox: ["ricevuto", "capito", "copiato", "va bene"],
    stayOut: ["resto fuori", "rimango fuori", "resto in pista"],
    yes: ["sì", "si", "certo", "affermativo"],
    no: ["no", "negativo"],
    watchCancel: ["annulla gli avvisi", "cancella gli avvisi"],
    repeat: ["ripeti", "ripetere", "di nuovo", "cosa"],
    mute: ["silenzio", "zitto", "stai zitto", "muto", "attiva il suono"],
  },
  // Portugais (Brésil) : écrit comme le modèle Vosk pt (minuscules, accents). « tempo »
  // seul est évité, comme en italien (temps au tour ET météo).
  pt: {
    status: ["resumo", "situação", "como estou", "como estamos"],
    gap: ["diferença", "qual a diferença", "gap", "frente", "atrás"],
    fuel: ["combustível", "gasolina", "quanto combustível", "autonomia", "consumo"],
    tyres: ["pneus", "desgaste", "estado dos pneus", "meus pneus"],
    position: ["posição", "qual minha posição", "classificação", "colocação"],
    pace: ["ritmo", "meu ritmo", "última volta", "melhor volta", "tempo de volta"],
    remaining: ["quantas voltas", "quanto falta", "tempo restante", "voltas restantes"],
    weather: ["clima", "chuva", "como está o tempo", "temperatura"],
    pit: ["box", "boxes", "se eu parar", "parada", "se eu entrar"],
    rival: ["rival", "briga", "adversário", "duelo"],
    ahead: ["quem está na frente", "quem tá na frente", "carro da frente"],
    behind: ["quem está atrás", "quem tá atrás", "carro de trás"],
    classLeader: ["quem lidera", "quem está em primeiro", "líder da categoria"],
    closing: ["estou chegando", "tô chegando", "estou me aproximando", "ele está chegando"],
    traffic: ["tráfego", "retardatários", "carros lentos"],
    forecast: ["previsão", "previsão do tempo", "vai chover"],
    tyreTemp: ["temperatura dos pneus", "temperatura pneus"],
    brakeBias: ["balanço de freio", "distribuição de freio"],
    brakeTemp: ["temperatura dos freios", "freios quentes"],
    brakeWear: ["pastilhas", "minhas pastilhas", "desgaste das pastilhas", "desgaste dos freios"],
    rivalStops: ["paradas do líder", "paradas dos adversários"],
    tyreChange: ["quais pneus troco", "chuva ou seco"],
    battery: ["bateria", "energia", "híbrido"],
    sessionBest: ["melhor volta da sessão", "volta mais rápida", "melhor tempo da sessão"],
    pitWindow: ["quando eu paro", "quando devo parar", "quando entro no box", "janela de parada", "até quando"],
    stopsDone: ["quantas paradas eu fiz", "quantas paradas já fiz", "quantas vezes eu parei"],
    stops: ["quantas paradas", "número de paradas"],
    ackBox: ["recebido", "entendido", "copiado", "beleza"],
    stayOut: ["fico na pista", "vou ficar na pista", "não vou parar"],
    yes: ["sim", "claro", "afirmativo", "positivo"],
    no: ["não", "negativo"],
    watchCancel: ["cancela os avisos", "cancela os alertas"],
    repeat: ["repete", "repita", "de novo", "o quê"],
    mute: ["silêncio", "quieto", "cala a boca", "mudo", "liga o som"],
  },
  // Russe et polonais : mots du modèle Vosk (minuscules, « ё », accents polonais), jamais
  // latinisés. Les questions au nominatif et aux cas dits (« шины », « износ шин »).
  ru: {
    status: ["ситуация", "сводка", "как дела", "обстановка", "статус"],
    gap: ["отрыв", "какой отрыв", "отставание", "разрыв", "интервал"],
    fuel: ["топливо", "бензин", "сколько топлива", "расход топлива", "хватит топлива"],
    tyres: ["шины", "резина", "состояние шин", "износ шин", "мои шины"],
    position: ["позиция", "какая позиция", "какое место", "моя позиция"],
    pace: ["темп", "мой темп", "последний круг", "лучший круг", "время круга"],
    remaining: ["сколько кругов", "сколько осталось", "сколько времени осталось", "до финиша"],
    weather: ["погода", "какая погода", "идёт дождь", "температура трассы"],
    pit: ["пит стоп", "если я заеду", "если заехать", "где я выеду"],
    rival: ["соперник", "мой соперник", "борьба", "дуэль"],
    ahead: ["кто впереди", "машина впереди", "кто передо мной"],
    behind: ["кто сзади", "машина сзади", "кто за мной"],
    classLeader: ["кто лидирует", "кто лидер", "кто первый", "лидер класса"],
    closing: ["я догоняю", "я приближаюсь", "он догоняет", "он приближается"],
    traffic: ["трафик", "круговые", "медленные машины"],
    forecast: ["прогноз", "прогноз погоды", "будет дождь", "будет ли дождь"],
    tyreTemp: ["температура шин", "температура резины"],
    brakeBias: ["баланс тормозов", "тормозной баланс"],
    brakeTemp: ["температура тормозов", "тормоза горячие"],
    brakeWear: ["колодки", "мои колодки", "износ колодок", "износ тормозов", "состояние тормозов"],
    rivalStops: ["остановки лидера", "пит стопы лидера", "остановки соперников"],
    tyreChange: ["какие шины ставить", "какие шины менять", "дождевые или сухие"],
    battery: ["батарея", "энергия", "заряд батареи", "уровень заряда"],
    sessionBest: ["лучший круг сессии", "лучшее время сессии", "самый быстрый круг"],
    pitWindow: ["когда заезжать", "когда мне заезжать", "когда пит стоп", "когда в боксы", "окно пит стопа"],
    stopsDone: ["сколько пит стопов я сделал", "сколько остановок я сделал", "сколько раз я заезжал"],
    stops: ["сколько пит стопов", "сколько остановок"],
    ackBox: ["понял", "принял", "принято", "понятно"],
    stayOut: ["остаюсь на трассе", "я остаюсь", "не заезжаю"],
    yes: ["да", "конечно", "подтверждаю"],
    no: ["нет", "отмена"],
    watchCancel: ["отмени оповещения", "отмени предупреждения"],
    repeat: ["повтори", "ещё раз", "повтори пожалуйста"],
    mute: ["тишина", "тихо", "помолчи", "замолчи", "включи звук"],
  },
  pl: {
    status: ["sytuacja", "jaka sytuacja", "podsumowanie", "raport", "jak stoimy"],
    gap: ["strata", "przewaga", "jaka strata", "jaka przewaga", "różnica"],
    fuel: ["paliwo", "benzyna", "ile paliwa", "zużycie paliwa", "starczy paliwa"],
    tyres: ["opony", "stan opon", "zużycie opon", "moje opony"],
    position: ["pozycja", "jaka pozycja", "które miejsce", "moja pozycja"],
    pace: ["tempo", "moje tempo", "ostatnie okrążenie", "najlepsze okrążenie", "czas okrążenia"],
    remaining: ["ile okrążeń", "ile zostało", "ile czasu zostało", "ile do końca"],
    weather: ["pogoda", "jaka pogoda", "czy pada", "temperatura toru"],
    pit: ["pit stop", "jeśli zjadę", "jak zjadę", "jeśli zjeżdżam", "zjazd do boksu", "gdzie wyjadę"],
    rival: ["rywal", "mój rywal", "walka", "pojedynek"],
    ahead: ["kto przede mną", "kto jest przede mną", "auto przede mną", "kto z przodu"],
    behind: ["kto za mną", "kto jest za mną", "auto za mną", "kto z tyłu"],
    classLeader: ["kto prowadzi", "kto jest liderem", "kto jest pierwszy", "lider klasy"],
    closing: ["doganiam go", "zbliżam się", "dogania mnie", "zbliża się"],
    traffic: ["ruch na torze", "dublowani", "dublowanie", "wolniejsze auta"],
    forecast: ["prognoza", "prognoza pogody", "będzie padać", "będzie deszcz"],
    tyreTemp: ["temperatura opon", "temperatury opon"],
    brakeBias: ["balans hamulców", "rozkład hamowania"],
    brakeTemp: ["temperatura hamulców", "hamulce gorące"],
    brakeWear: ["klocki", "moje klocki", "zużycie klocków", "zużycie hamulców", "stan hamulców"],
    rivalStops: ["postoje lidera", "pit stopy lidera", "postoje rywali"],
    tyreChange: ["jakie opony", "które opony zmienić", "deszczowe czy suche"],
    battery: ["bateria", "energia", "poziom baterii", "ile energii"],
    sessionBest: ["najlepsze okrążenie sesji", "najlepszy czas sesji", "najszybsze okrążenie"],
    pitWindow: ["kiedy zjeżdżam", "kiedy mam zjechać", "kiedy do boksu", "kiedy pit stop", "okno postoju"],
    stopsDone: ["ile pit stopów zrobiłem", "ile postojów zrobiłem", "ile razy zjeżdżałem", "ile razy zjechałem"],
    stops: ["ile pit stopów", "ile postojów", "liczba postojów"],
    ackBox: ["zrozumiałem", "przyjąłem", "rozumiem", "przyjęte"],
    stayOut: ["zostaję na torze", "zostaję", "nie zjeżdżam"],
    yes: ["tak", "jasne", "oczywiście", "potwierdzam"],
    no: ["nie", "anuluj"],
    watchCancel: ["anuluj alerty", "anuluj powiadomienia"],
    repeat: ["powtórz", "jeszcze raz", "powtórz proszę"],
    mute: ["cisza", "cicho", "bądź cicho", "ucisz się", "włącz dźwięk"],
  },
  // Néerlandais : mots du modèle Vosk small-nl. Il ignore la plupart des composés du
  // métier (« bandentemperatuur », « rembalans ») : dits en morceaux, ils y sont tous.
  nl: {
    status: ["status", "samenvatting", "situatie", "stand van zaken", "hoe sta ik ervoor"],
    gap: ["verschil", "wat is het verschil", "het gat", "voorsprong", "achterstand"],
    fuel: ["brandstof", "benzine", "hoeveel brandstof", "genoeg brandstof", "verbruik"],
    tyres: ["banden", "mijn banden", "staat van de banden", "slijtage van de banden"],
    position: ["positie", "welke positie", "mijn positie", "op welke plaats"],
    pace: ["tempo", "mijn tempo", "laatste ronde", "beste ronde", "rondetijd"],
    remaining: ["hoeveel ronden", "hoeveel rondes", "hoe lang nog", "resterende tijd", "nog te gaan"],
    weather: ["hoe is het weer", "het weer", "regent het", "temperatuur van de baan"],
    pit: ["pitstop", "als ik nu stop", "als ik binnenkom", "waar kom ik terug"],
    rival: ["rivaal", "mijn rivaal", "gevecht", "duel", "tegenstander"],
    ahead: ["wie rijdt voor mij", "wie zit voor me", "auto voor mij"],
    behind: ["wie rijdt achter mij", "wie zit achter me", "auto achter mij"],
    classLeader: ["wie leidt", "wie is de leider", "wie is eerste", "koploper"],
    closing: ["loop ik in", "kom ik dichterbij", "loopt hij in", "komt hij dichterbij"],
    traffic: ["verkeer", "achterblijvers", "langzamere auto's", "tragere auto's"],
    forecast: ["voorspelling", "weerbericht", "gaat het regenen", "komt er regen"],
    tyreTemp: ["temperatuur van de banden", "zijn de banden warm"],
    brakeBias: ["balans van de remmen", "rem balans"],
    brakeTemp: ["temperatuur van de remmen", "remmen te heet"],
    brakeWear: ["remblokken", "mijn remblokken", "slijtage van de remmen", "staat van de remmen"],
    rivalStops: ["stops van de leider", "stops van de tegenstanders"],
    tyreChange: ["welke banden", "regenbanden of slicks", "slicks of regenbanden"],
    battery: ["batterij", "energie", "hybride", "hoeveel energie"],
    sessionBest: ["snelste ronde", "beste ronde van de sessie", "beste tijd van de sessie"],
    pitWindow: ["wanneer moet ik binnenkomen", "wanneer kom ik binnen", "wanneer stoppen we", "tot wanneer"],
    stopsDone: ["hoeveel stops heb ik gemaakt", "hoe vaak ben ik gestopt", "hoe vaak ben ik binnen geweest"],
    stops: ["hoeveel stops", "hoeveel pitstops", "aantal stops"],
    ackBox: ["begrepen", "ontvangen", "duidelijk", "roger"],
    stayOut: ["ik blijf buiten", "blijf buiten", "ik kom niet binnen"],
    yes: ["ja", "zeker", "akkoord", "klopt"],
    no: ["nee", "negatief", "annuleer"],
    watchCancel: ["annuleer de waarschuwingen", "wis de waarschuwingen", "annuleer de meldingen"],
    repeat: ["herhaal", "nog een keer", "zeg dat nog eens", "nogmaals"],
    mute: ["stil", "stilte", "wees stil", "hou je mond", "geluid aan"],
  },
};

/** Ordre de test : intentions spécifiques d'abord (évite qu'un mot court masque). */
const INTENT_ORDER: Intent[] = [
  "watchCancel",
  "stayOut",
  "ackBox",
  "yes",
  "no",
  "sessionBest",
  "pitWindow",
  "stopsDone",
  "rivalStops",
  "tyreChange",
  "stops",
  "tyreTemp",
  "forecast",
  "classLeader",
  "closing",
  "traffic",
  "battery",
  "brakeTemp",
  "brakeWear",
  "brakeBias",
  "ahead",
  "behind",
  "remaining",
  "weather",
  "pit",
  "rival",
  "position",
  "tyres",
  "fuel",
  "pace",
  "gap",
  "repeat",
  "mute",
  "status",
];

/** Ordre d'affichage dans l'UI (du plus utile au contrôle). */
export const INTENTS: Intent[] = [
  "status",
  "gap",
  "fuel",
  "tyres",
  "position",
  "pace",
  "remaining",
  "weather",
  "pit",
  "rival",
  "ahead",
  "behind",
  "classLeader",
  "closing",
  "traffic",
  "pitWindow",
  "stops",
  "stopsDone",
  "forecast",
  "tyreTemp",
  "brakeBias",
  "brakeTemp",
  "brakeWear",
  "rivalStops",
  "tyreChange",
  "battery",
  "sessionBest",
  "ackBox",
  "stayOut",
  "yes",
  "no",
  "watchCancel",
  "repeat",
  "mute",
];

/**
 * Énoncé entier seulement : « no » ou « si » se retrouvent dans trop de mots (« now »,
 * « posición »), et une commande qui agit ne doit jamais partir d'un mot pris dans une
 * phrase. « Le moteur coupe » coupait l'ingénieur, « je rentre quand » valait « reçu »,
 * « what's the strategy » répétait la dernière annonce (audit du 28/12, R-1, R-2, R-18).
 */
const EXACT_ONLY = new Set<Intent>(["yes", "no", "ackBox", "stayOut", "watchCancel", "repeat", "mute"]);

/** Politesses tolérées autour d'une commande (« tais-toi s'il te plaît », « repeat please »). */
const POLITE: Record<string, string[]> = {
  fr: ["s il te plait", "s il vous plait", "stp", "svp", "merci", "un peu", "maintenant", "ok"],
  en: ["please", "thanks", "thank you", "now", "ok", "okay", "be", "can you", "could you"],
  es: ["por favor", "gracias", "ahora", "ya", "vale", "ok", "puedes"],
  de: ["bitte", "danke", "jetzt", "ok", "okay", "kannst du"],
  it: ["per favore", "per piacere", "grazie", "adesso", "ora", "ok", "puoi"],
  pt: ["por favor", "se faz favor", "obrigado", "obrigada", "agora", "ok", "pode", "podes"],
  ru: ["пожалуйста", "спасибо", "сейчас", "ок"],
  pl: ["prosze", "dzieki", "teraz", "ok"],
  nl: ["alsjeblieft", "alstublieft", "bedankt", "graag", "nu", "even", "ok"],
};

/** Minuscules, sans accents ni ponctuation : « Tais-toi, s'il te plaît ! » → « tais toi s il te plait ». */
const flat = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Texte sans les politesses de la langue (comparé ensuite à une phrase entière). */
function withoutPolite(text: string, lang: string): string {
  let s = ` ${flat(text)} `;
  for (const w of POLITE[norm(lang)] ?? POLITE.en) s = s.split(` ${flat(w)} `).join("  ");
  return s.replace(/\s+/g, " ").trim();
}

const norm = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

function defaultTable(lang: string): Record<Intent, string[]> {
  return GRAMMAR[norm(lang)] ?? GRAMMAR.en;
}

// ── Moteur d'overrides (phrases personnalisées par langue) ────────────────────

/** lang → intention → phrases personnalisées (remplacent les défauts). */
type OverrideMap = Record<string, Partial<Record<Intent, string[]>>>;
let overrides: OverrideMap = {};

/** Normalise une liste de phrases : trim, minuscule, sans vides, dédupliquée. */
function clean(phrases: string[]): string[] {
  const seen = new Set<string>();
  for (const p of phrases) {
    const v = p.trim().toLowerCase();
    if (v) seen.add(v);
  }
  return [...seen];
}

/** Vrai si deux listes de phrases sont équivalentes (même ensemble). */
function sameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sb = new Set(b);
  return a.every((x) => sb.has(x));
}

/** Phrases par défaut (bundle) d'une commande. */
export function defaultPhrases(lang: string, intent: Intent): string[] {
  return defaultTable(lang)[intent] ?? [];
}

/** Phrases courantes (personnalisées si présentes, sinon défaut). */
export function getPhrases(lang: string, intent: Intent): string[] {
  const ov = overrides[norm(lang)]?.[intent];
  return ov && ov.length ? ov : defaultPhrases(lang, intent);
}

/** Charge les overrides persistés. À appeler une fois au démarrage (store). */
export function initCommandOverrides(raw?: string | null) {
  overrides = {};
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") overrides = parsed as OverrideMap;
    } catch {
      /* JSON corrompu — on repart des défauts */
    }
  }
}

async function persist() {
  for (const l of Object.keys(overrides)) {
    if (Object.keys(overrides[l]).length === 0) delete overrides[l];
  }
  await config.set("spotter_commands", JSON.stringify(overrides));
}

/**
 * Enregistre des phrases personnalisées pour une commande. Une liste vide ou
 * équivalente au défaut équivaut à une réinitialisation (évite une grammaire
 * trouée ou un override inutile).
 */
export async function setCommandOverride(
  lang: string,
  intent: Intent,
  phrases: string[],
) {
  const lng = norm(lang);
  const value = clean(phrases);
  if (value.length === 0 || sameSet(value, defaultPhrases(lang, intent))) {
    if (overrides[lng]) delete overrides[lng][intent];
  } else {
    overrides[lng] ??= {};
    overrides[lng][intent] = value;
  }
  await persist();
}

/** Réinitialise une commande à ses phrases par défaut. */
export async function resetCommandOverride(lang: string, intent: Intent) {
  const lng = norm(lang);
  if (overrides[lng]) delete overrides[lng][intent];
  await persist();
}

/** Réinitialise toutes les commandes de la langue. */
export async function resetAllCommandOverrides(lang: string) {
  delete overrides[norm(lang)];
  await persist();
}

/** Vrai si la commande a été personnalisée pour la langue. */
export function isCommandOverridden(lang: string, intent: Intent): boolean {
  const ov = overrides[norm(lang)]?.[intent];
  return !!ov && ov.length > 0;
}

// ── Réparations au stand ──────────────────────────────────────────────────────

export type RepairIntent = "pitRepairAll" | "pitRepairBody" | "pitRepairNone";

/**
 * Ordres de réparation ajoutés à la liste fermée. Sans eux, « répare tout », mal entendu
 * par la dictée libre (« elle est partout »), était lu « répartition » par la liste et
 * recevait la répartition de freinage (séance de Cris du 2026-12-31). Pas modifiables :
 * l'ordre est toujours relu, rien n'est écrit sans un « oui ».
 */
export const REPAIR_PHRASES: Record<string, Record<RepairIntent, string[]>> = {
  fr: { pitRepairAll: ["répare tout", "tout réparer", "répare la voiture"], pitRepairBody: ["répare la carrosserie"], pitRepairNone: ["ne répare rien", "ne répare pas"] },
  en: { pitRepairAll: ["repair everything", "fix everything", "repair the car"], pitRepairBody: ["repair the bodywork"], pitRepairNone: ["no repairs", "don't repair"] },
  es: { pitRepairAll: ["repara todo", "repara el coche"], pitRepairBody: ["repara la carrocería"], pitRepairNone: ["no reparar nada", "sin reparaciones"] },
  de: { pitRepairAll: ["alles reparieren", "repariere alles", "repariere das auto"], pitRepairBody: ["karosserie reparieren"], pitRepairNone: ["nichts reparieren", "nicht reparieren"] },
  it: { pitRepairAll: ["ripara tutto", "ripara la macchina"], pitRepairBody: ["ripara la carrozzeria"], pitRepairNone: ["non riparare niente", "non riparare"] },
  pt: { pitRepairAll: ["repara tudo", "conserta tudo", "repara o carro"], pitRepairBody: ["repara a carroceria"], pitRepairNone: ["não repara nada", "sem reparos"] },
  nl: { pitRepairAll: ["repareer alles", "repareer de auto"], pitRepairBody: ["repareer de carrosserie"], pitRepairNone: ["niets repareren", "geen reparaties"] },
  pl: { pitRepairAll: ["napraw wszystko", "napraw auto"], pitRepairBody: ["napraw karoserię"], pitRepairNone: ["nic nie naprawiaj", "bez naprawy"] },
  ru: { pitRepairAll: ["почини всё", "почини машину"], pitRepairBody: ["почини кузов"], pitRepairNone: ["ничего не чини", "без ремонта"] },
};

/** Lecture de la liste fermée → ordre de réparation (phrase entière seulement). */
export function repairIntent(text: string, lang: string): RepairIntent | null {
  const hay = text.trim().toLowerCase();
  const table = REPAIR_PHRASES[norm(lang)];
  if (!hay || !table) return null;
  return (Object.keys(table) as RepairIntent[]).find((k) => table[k].includes(hay)) ?? null;
}

// ── Grammaire + matching (utilisent les phrases courantes) ────────────────────

/** Liste plate de toutes les phrases d'une langue (grammaire passée à Vosk). */
export function buildGrammar(lang: string): string[] {
  const set = new Set<string>();
  for (const intent of INTENTS) {
    for (const p of getPhrases(lang, intent)) set.add(p.toLowerCase());
  }
  for (const list of Object.values(REPAIR_PHRASES[norm(lang)] ?? {})) for (const p of list) set.add(p);
  return [...set];
}

/** Texte reconnu → intention (null si rien ne correspond). */
export function matchIntent(text: string, lang: string, exactOnly = false): Intent | null {
  const hay = text.trim().toLowerCase();
  if (!hay) return null;
  // 1) Correspondance exacte (le texte EST une phrase connue).
  for (const intent of INTENT_ORDER) {
    if (getPhrases(lang, intent).some((p) => p === hay)) return intent;
  }
  // … aux politesses près pour les commandes.
  const bare = withoutPolite(hay, lang);
  if (bare)
    for (const intent of INTENT_ORDER) {
      if (EXACT_ONLY.has(intent) && getPhrases(lang, intent).some((p) => flat(p) === bare)) return intent;
    }
  if (exactOnly) return null;
  // 2) Inclusion (la phrase apparaît dans le texte reconnu).
  for (const intent of INTENT_ORDER) {
    if (!EXACT_ONLY.has(intent) && getPhrases(lang, intent).some((p) => hay.includes(p))) return intent;
  }
  return null;
}

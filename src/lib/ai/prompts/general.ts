/**
 * Consigne du « Bilan complet » de la page Coach (hors séance) : rapport sur tout
 * l'historique du pilote, rubriques titrées pour l'affichage en cartes colorées
 * (forces, axes de progrès, secteurs/circuits, stratégie de progression,
 * recommandations).
 */

const REPORT: Record<string, string> = {
  fr: `Fais-moi un bilan complet de mon pilotage à partir de tout mon historique. Rubriques titrées, dans cet ordre :
## Points forts — circuits, voitures et classes où je suis le plus performant (places en classe, régularité), chiffres à l'appui.
## Points d'amélioration — où je stagne ou régresse, et le défaut récurrent s'il y en a un.
## Circuits — progression par circuit (premières vs dernières séances), du plus encourageant au plus faible.
## Voitures — quelle voiture me réussit le mieux par classe, et pourquoi d'après les données.
## Recommandations — 3 priorités concrètes pour mes prochaines séances.
Une ou deux lignes par point, toujours avec un chiffre tiré des données. N'invente rien : si une donnée manque, dis-le.`,
  en: `Give me a full review of my driving from my whole history. Titled sections, in this order:
## Strengths — tracks, cars and classes where I perform best (class positions, consistency), with figures.
## Areas to improve — where I plateau or regress, and the recurring weakness if there is one.
## Tracks — progress per track (first vs latest sessions), from most encouraging to weakest.
## Cars — which car suits me best in each class, and why according to the data.
## Recommendations — 3 concrete priorities for my next sessions.
One or two lines per point, always with a figure from the data. Do not invent anything: if data is missing, say so.`,
  es: `Hazme un balance completo de mi pilotaje a partir de todo mi historial. Secciones con título, en este orden:
## Puntos fuertes — circuitos, coches y clases donde rindo mejor (posiciones en la clase, regularidad), con cifras.
## Puntos a mejorar — dónde me estanco o retrocedo, y el defecto recurrente si lo hay.
## Circuitos — progresión por circuito (primeras vs últimas sesiones), del más alentador al más flojo.
## Coches — qué coche me va mejor en cada clase, y por qué según los datos.
## Recomendaciones — 3 prioridades concretas para mis próximas sesiones.
Una o dos líneas por punto, siempre con una cifra de los datos. No inventes nada: si falta un dato, dilo.`,
  de: `Erstelle mir eine vollständige Bilanz meines Fahrens aus meiner gesamten Historie. Abschnitte mit Titel, in dieser Reihenfolge:
## Stärken — Strecken, Autos und Klassen, in denen ich am besten bin (Klassenplatzierungen, Konstanz), mit Zahlen.
## Verbesserungspunkte — wo ich stagniere oder mich verschlechtere, und die wiederkehrende Schwäche, falls vorhanden.
## Strecken — Fortschritt pro Strecke (erste vs. letzte Sitzungen), vom ermutigendsten zum schwächsten.
## Autos — welches Auto mir in jeder Klasse am besten liegt, und warum laut den Daten.
## Empfehlungen — 3 konkrete Prioritäten für meine nächsten Sitzungen.
Ein bis zwei Zeilen pro Punkt, immer mit einer Zahl aus den Daten. Erfinde nichts: Fehlen Daten, sag es.`,
  it: `Fammi un bilancio completo della mia guida a partire da tutto il mio storico. Sezioni con titolo, in quest'ordine:
## Punti di forza — circuiti, auto e classi in cui rendo meglio (posizioni di classe, costanza), con cifre.
## Punti da migliorare — dove ristagno o regredisco, e il difetto ricorrente se c'è.
## Circuiti — progressione per circuito (prime vs ultime sessioni), dal più incoraggiante al più debole.
## Auto — quale auto mi si addice di più in ogni classe, e perché secondo i dati.
## Raccomandazioni — 3 priorità concrete per le mie prossime sessioni.
Una o due righe per punto, sempre con una cifra presa dai dati. Non inventare nulla: se un dato manca, dillo.`,
  pt: `Faça um balanço completo da minha pilotagem a partir de todo o meu histórico. Seções com título, nesta ordem:
## Pontos fortes — circuitos, carros e classes onde eu rendo melhor (posições na classe, regularidade), com números.
## Pontos a melhorar — onde eu estagno ou regrido, e o defeito recorrente se houver.
## Circuitos — evolução por circuito (primeiras vs últimas sessões), do mais animador ao mais fraco.
## Carros — qual carro combina mais comigo em cada classe, e por quê segundo os dados.
## Recomendações — 3 prioridades concretas para as minhas próximas sessões.
Uma ou duas linhas por ponto, sempre com um número tirado dos dados. Não invente nada: se faltar um dado, diga.`,
  ru: `Сделай полный обзор моего пилотажа по всей моей истории. Разделы с заголовками, в этом порядке:
## Сильные стороны — трассы, машины и классы, где результат лучше всего (места в классе, стабильность), с цифрами.
## Что улучшить — где нет прогресса или есть откат, и повторяющаяся ошибка, если она есть.
## Трассы — прогресс по каждой трассе (первые и последние сессии), от самого обнадёживающего к самому слабому.
## Машины — какая машина подходит мне лучше всего в каждом классе и почему, судя по данным.
## Рекомендации — 3 конкретных приоритета на ближайшие сессии.
Одна-две строки на пункт, всегда с цифрой из данных. Ничего не выдумывай: если данных нет, скажи об этом.`,
  pl: `Zrób pełny bilans mojej jazdy na podstawie całej mojej historii. Sekcje z tytułami, w tej kolejności:
## Mocne strony — tory, samochody i klasy, w których idzie mi najlepiej (miejsca w klasie, regularność), z liczbami.
## Do poprawy — gdzie stoję w miejscu albo się cofam, i powtarzająca się słabość, jeśli jest.
## Tory — postęp na każdym torze (pierwsze i ostatnie sesje), od najbardziej obiecującego do najsłabszego.
## Samochody — który samochód najbardziej mi pasuje w każdej klasie i dlaczego, według danych.
## Zalecenia — 3 konkretne priorytety na następne sesje.
Jedna lub dwie linie na punkt, zawsze z liczbą z danych. Niczego nie wymyślaj: jeśli brakuje danych, powiedz to.`,
  nl: `Maak een volledige balans van mijn rijden op basis van mijn hele historie. Secties met een titel, in deze volgorde:
## Sterke punten — circuits, auto's en klassen waar ik het best presteer (posities in de klasse, regelmaat), met getallen.
## Verbeterpunten — waar ik stilsta of achteruitga, en de terugkerende zwakte als die er is.
## Circuits — vooruitgang per circuit (eerste tegenover laatste sessies), van het meest bemoedigende naar het zwakste.
## Auto's — welke auto mij in elke klasse het best ligt, en waarom volgens de data.
## Aanbevelingen — 3 concrete prioriteiten voor mijn volgende sessies.
Een of twee regels per punt, altijd met een getal uit de data. Verzin niets: ontbreekt er data, zeg dat dan.`,
};

export function generalReportPrompt(lang: string): string {
  return REPORT[lang.slice(0, 2).toLowerCase()] ?? REPORT.en;
}

/** Budget de sortie du bilan complet (5 rubriques chiffrées). */
export const GENERAL_REPORT_MAX_TOKENS = 3000;

const COMMUNITY: Record<string, string> = {
  fr: `Compare mes records à ceux de la communauté. Appuie-toi sur le « Combo table » calculé par l'app : son ordre et ses marques [STRONGEST] / [WEAKEST] sont définitifs, ne reclasse rien. « top X % » : plus c'est petit, mieux c'est.
Rubriques titrées, dans cet ordre, le titre seul sur sa ligne :
## Points forts
Les combos [STRONGEST] : rang et top %, puis ce qui marche (écart au palier au-dessus, secteur le moins coûteux, résultat obtenu en peu de séances…).
## Points d'amélioration
Les combos [WEAKEST] : écart à la médiane et au palier au-dessus, et la part de cet écart récupérable par la seule régularité (meilleur tour − tour idéal).
## Secteurs
Pour chaque combo [WEAKEST] : le secteur le plus coûteux face au palier au-dessus, combien il coûte, et sa part de l'écart total.
## Recommandations
3 objectifs concrets, un par ligne : combo, temps cible (tour idéal ou palier au-dessus, le plus proche), secteur à travailler. Peu de séances sur un combo : dis que rouler davantage peut suffire.
Chaque point avec au moins deux chiffres tirés des données. Jamais un combo [WEAKEST] en point fort, ni l'inverse. Si la référence communautaire est indisponible, dis-le et n'invente rien.`,
  en: `Compare my records with the community. Rely on the app-computed "Combo table": its order and its [STRONGEST] / [WEAKEST] tags are final, never re-rank. "top X%": smaller is better.
Titled sections, in this order, the title alone on its line:
## Strengths
The [STRONGEST] combos: rank and top %, then what works (gap to the next step, cheapest sector, result reached in few sessions…).
## Areas to improve
The [WEAKEST] combos: gap to the median and to the next step, and how much of it consistency alone gives back (best lap − ideal lap).
## Sectors
For each [WEAKEST] combo: the costliest sector against the next step, how much it costs, and its share of the total gap.
## Recommendations
3 concrete goals, one per line: combo, target time (ideal lap or next step, whichever is closer), sector to work on. Few sessions on a combo: say that more laps may be enough.
Every point with at least two figures from the data. Never a [WEAKEST] combo as a strength, nor the reverse. If the community reference is unavailable, say so and invent nothing.`,
  es: `Compara mis récords con la comunidad. Apóyate en la «Combo table» calculada por la app: su orden y sus marcas [STRONGEST] / [WEAKEST] son definitivos, no reordenes nada. «top X %»: cuanto más pequeño, mejor.
Secciones con título, en este orden, el título solo en su línea:
## Puntos fuertes
Los combos [STRONGEST]: puesto y top %, y lo que funciona (diferencia con el escalón superior, sector que menos cuesta, resultado logrado en pocas sesiones…).
## Puntos a mejorar
Los combos [WEAKEST]: diferencia con la mediana y con el escalón superior, y la parte recuperable solo con regularidad (mejor vuelta − vuelta ideal).
## Sectores
Para cada combo [WEAKEST]: el sector que más cuesta frente al escalón superior, cuánto cuesta y su parte de la diferencia total.
## Recomendaciones
3 objetivos concretos, uno por línea: combo, tiempo objetivo (vuelta ideal o escalón superior, el más cercano), sector a trabajar. Pocas sesiones en un combo: di que rodar más puede bastar.
Cada punto con al menos dos cifras de los datos. Nunca un combo [WEAKEST] como punto fuerte, ni al revés. Si la referencia de la comunidad no está disponible, dilo y no inventes nada.`,
  de: `Vergleiche meine Rekorde mit der Community. Stütze dich auf die von der App berechnete „Combo table“: Reihenfolge und Markierungen [STRONGEST] / [WEAKEST] sind endgültig, sortiere nichts um. „top X %“: je kleiner, desto besser.
Abschnitte mit Titel, in dieser Reihenfolge, der Titel allein in seiner Zeile:
## Stärken
Die [STRONGEST]-Kombos: Rang und Top %, dann was funktioniert (Abstand zur nächsten Stufe, günstigster Sektor, Ergebnis mit wenigen Sessions…).
## Verbesserungspunkte
Die [WEAKEST]-Kombos: Abstand zum Median und zur nächsten Stufe, und wie viel davon allein durch Konstanz zurückkommt (beste Runde − Idealrunde).
## Sektoren
Für jede [WEAKEST]-Kombo: der teuerste Sektor gegenüber der nächsten Stufe, wie viel er kostet und sein Anteil am Gesamtabstand.
## Empfehlungen
3 konkrete Ziele, eines pro Zeile: Kombo, Zielzeit (Idealrunde oder nächste Stufe, was näher liegt), zu übender Sektor. Wenige Sessions auf einer Kombo: sag, dass mehr Runden reichen könnten.
Jeder Punkt mit mindestens zwei Zahlen aus den Daten. Nie eine [WEAKEST]-Kombo als Stärke, und umgekehrt. Ist die Community-Referenz nicht verfügbar, sag es und erfinde nichts.`,
  it: `Confronta i miei record con la community. Basati sulla «Combo table» calcolata dall'app: il suo ordine e i segni [STRONGEST] / [WEAKEST] sono definitivi, non riordinare nulla. «top X %»: più è piccolo, meglio è.
Sezioni con titolo, in quest'ordine, il titolo da solo sulla sua riga:
## Punti di forza
Le combo [STRONGEST]: posizione e top %, poi cosa funziona (distacco dal gradino superiore, settore meno costoso, risultato ottenuto in poche sessioni…).
## Punti da migliorare
Le combo [WEAKEST]: distacco dalla mediana e dal gradino superiore, e quanto si recupera con la sola costanza (giro migliore − giro ideale).
## Settori
Per ogni combo [WEAKEST]: il settore più costoso rispetto al gradino superiore, quanto costa e la sua parte del distacco totale.
## Raccomandazioni
3 obiettivi concreti, uno per riga: combo, tempo obiettivo (giro ideale o gradino superiore, il più vicino), settore da lavorare. Poche sessioni su una combo: di' che girare di più può bastare.
Ogni punto con almeno due cifre prese dai dati. Mai una combo [WEAKEST] come punto di forza, né il contrario. Se il riferimento della community non è disponibile, dillo e non inventare nulla.`,
  pt: `Compare os meus recordes com a comunidade. Baseie-se na «Combo table» calculada pelo app: a ordem e as marcas [STRONGEST] / [WEAKEST] são definitivas, não reordene nada. «top X %»: quanto menor, melhor.
Seções com título, nesta ordem, o título sozinho na sua linha:
## Pontos fortes
Os combos [STRONGEST]: posição e top %, e o que funciona (diferença para o degrau acima, setor que menos custa, resultado obtido em poucas sessões…).
## Pontos a melhorar
Os combos [WEAKEST]: diferença para a mediana e para o degrau acima, e quanto se recupera só com regularidade (melhor volta − volta ideal).
## Setores
Para cada combo [WEAKEST]: o setor que mais custa frente ao degrau acima, quanto custa e a sua parte da diferença total.
## Recomendações
3 objetivos concretos, um por linha: combo, tempo-alvo (volta ideal ou degrau acima, o mais próximo), setor a trabalhar. Poucas sessões num combo: diga que rodar mais pode bastar.
Cada ponto com pelo menos dois números dos dados. Nunca um combo [WEAKEST] como ponto forte, nem o contrário. Se a referência da comunidade não estiver disponível, diga e não invente nada.`,
  ru: `Сравни мои рекорды с сообществом. Опирайся на «Combo table», рассчитанную приложением: её порядок и метки [STRONGEST] / [WEAKEST] окончательны, ничего не переставляй. «top X %»: чем меньше, тем лучше.
Разделы с заголовками, в этом порядке, заголовок отдельно на своей строке:
## Сильные стороны
Комбинации [STRONGEST]: место и top %, затем что получается (отставание от следующей ступени, самый дешёвый сектор, результат за несколько сессий…).
## Что улучшить
Комбинации [WEAKEST]: отставание от медианы и от следующей ступени, и какую его часть вернёт одна только стабильность (лучший круг − идеальный круг).
## Секторы
Для каждой комбинации [WEAKEST]: самый дорогой сектор относительно следующей ступени, сколько он стоит и какова его доля в общем отставании.
## Рекомендации
3 конкретные цели, по одной на строку: комбинация, целевое время (идеальный круг или следующая ступень, что ближе), сектор для работы. Мало сессий в комбинации: скажи, что может хватить просто большего числа кругов.
В каждом пункте не меньше двух цифр из данных. Никогда не называй комбинацию [WEAKEST] сильной стороной, и наоборот. Если эталон сообщества недоступен, скажи об этом и ничего не выдумывай.`,
  pl: `Porównaj moje rekordy ze społecznością. Oprzyj się na „Combo table” obliczonej przez aplikację: jej kolejność i oznaczenia [STRONGEST] / [WEAKEST] są ostateczne, niczego nie przestawiaj. „top X %”: im mniej, tym lepiej.
Sekcje z tytułami, w tej kolejności, tytuł sam w swojej linii:
## Mocne strony
Kombinacje [STRONGEST]: miejsce i top %, potem to, co działa (strata do następnego progu, najtańszy sektor, wynik osiągnięty w kilku sesjach…).
## Do poprawy
Kombinacje [WEAKEST]: strata do mediany i do następnego progu oraz jaką jej część odda sama regularność (najlepsze okrążenie − okrążenie idealne).
## Sektory
Dla każdej kombinacji [WEAKEST]: najdroższy sektor względem następnego progu, ile kosztuje i jaki ma udział w całej stracie.
## Zalecenia
3 konkretne cele, po jednym na linię: kombinacja, czas docelowy (okrążenie idealne albo następny próg, co bliżej), sektor do pracy. Mało sesji w kombinacji: powiedz, że może wystarczyć więcej okrążeń.
Każdy punkt z co najmniej dwiema liczbami z danych. Nigdy nie podawaj kombinacji [WEAKEST] jako mocnej strony ani odwrotnie. Jeśli wzorzec społeczności jest niedostępny, powiedz to i niczego nie wymyślaj.`,
  nl: `Vergelijk mijn records met de community. Baseer je op de “Combo table” die de app heeft berekend: de volgorde en de markeringen [STRONGEST] / [WEAKEST] staan vast, verander niets aan de rangschikking. “top X %”: hoe kleiner, hoe beter.
Secties met een titel, in deze volgorde, de titel alleen op zijn regel:
## Sterke punten
De combinaties met [STRONGEST]: plaats en top %, daarna wat goed gaat (gat naar de volgende trede, goedkoopste sector, resultaat in weinig sessies…).
## Verbeterpunten
De combinaties met [WEAKEST]: gat naar de mediaan en naar de volgende trede, en hoeveel daarvan je alleen al met regelmaat terugwint (snelste ronde − ideale ronde).
## Sectoren
Voor elke combinatie met [WEAKEST]: de duurste sector tegenover de volgende trede, hoeveel die kost en welk deel van het totale gat dat is.
## Aanbevelingen
3 concrete doelen, één per regel: combinatie, doeltijd (ideale ronde of volgende trede, wat het dichtst bij ligt), sector om aan te werken. Weinig sessies met een combinatie: zeg dat meer ronden rijden al genoeg kan zijn.
Elk punt met minstens twee getallen uit de data. Nooit een combinatie met [WEAKEST] als sterk punt, en ook niet andersom. Is de referentie van de community niet beschikbaar, zeg dat dan en verzin niets.`,
};

/** Consigne de « Comparer à la communauté » (page Coach). */
export function communityComparePrompt(lang: string): string {
  return COMMUNITY[lang.slice(0, 2).toLowerCase()] ?? COMMUNITY.en;
}

/** Budget de sortie de la comparaison communauté. */
export const COMMUNITY_COMPARE_MAX_TOKENS = 2500;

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
};

export function generalReportPrompt(lang: string): string {
  return REPORT[lang.slice(0, 2).toLowerCase()] ?? REPORT.en;
}

/** Budget de sortie du bilan complet (5 rubriques chiffrées). */
export const GENERAL_REPORT_MAX_TOKENS = 3000;

const COMMUNITY: Record<string, string> = {
  fr: `Compare mes records à ceux de la communauté sur mes combos les plus roulés. Rubriques titrées, dans cet ordre :
## Points forts — les combos où je suis le mieux classé (rang, top %), chiffres à l'appui.
## Points d'amélioration — les combos où l'écart à la médiane ou au palier au-dessus est le plus grand.
## Secteurs — pour chaque combo faible, le secteur qui coûte le plus face aux pilotes juste devant moi.
## Recommandations — 3 objectifs concrets et atteignables (temps cible du palier au-dessus).
Une ou deux lignes par point, toujours avec un chiffre tiré des données. Si la référence communautaire est indisponible, dis-le et n'invente rien.`,
  en: `Compare my records with the community on my most-driven combos. Titled sections, in this order:
## Strengths — the combos where I rank best (rank, top %), with figures.
## Areas to improve — the combos with the biggest gap to the median or to the next step.
## Sectors — for each weak combo, the sector that costs the most against the drivers just ahead of me.
## Recommendations — 3 concrete, reachable goals (target time of the next step).
One or two lines per point, always with a figure from the data. If the community reference is unavailable, say so and invent nothing.`,
  es: `Compara mis récords con los de la comunidad en mis combos más rodados. Secciones con título, en este orden:
## Puntos fuertes — los combos donde mejor me clasifico (puesto, top %), con cifras.
## Puntos a mejorar — los combos con mayor diferencia con la mediana o con el escalón superior.
## Sectores — para cada combo flojo, el sector que más me cuesta frente a los pilotos justo delante.
## Recomendaciones — 3 objetivos concretos y alcanzables (tiempo objetivo del escalón superior).
Una o dos líneas por punto, siempre con una cifra de los datos. Si la referencia de la comunidad no está disponible, dilo y no inventes nada.`,
  de: `Vergleiche meine Rekorde mit der Community auf meinen meistgefahrenen Kombos. Abschnitte mit Titel, in dieser Reihenfolge:
## Stärken — die Kombos, auf denen ich am besten platziert bin (Rang, Top %), mit Zahlen.
## Verbesserungspunkte — die Kombos mit dem größten Abstand zum Median oder zur nächsten Stufe.
## Sektoren — für jede schwache Kombo der Sektor, der gegen die Fahrer direkt vor mir am meisten kostet.
## Empfehlungen — 3 konkrete, erreichbare Ziele (Zielzeit der nächsten Stufe).
Ein bis zwei Zeilen pro Punkt, immer mit einer Zahl aus den Daten. Ist die Community-Referenz nicht verfügbar, sag es und erfinde nichts.`,
  it: `Confronta i miei record con quelli della community sulle mie combo più guidate. Sezioni con titolo, in quest'ordine:
## Punti di forza — le combo in cui sono classificato meglio (posizione, top %), con cifre.
## Punti da migliorare — le combo con il distacco maggiore dalla mediana o dal gradino superiore.
## Settori — per ogni combo debole, il settore che costa di più rispetto ai piloti appena davanti.
## Raccomandazioni — 3 obiettivi concreti e raggiungibili (tempo obiettivo del gradino superiore).
Una o due righe per punto, sempre con una cifra presa dai dati. Se il riferimento della community non è disponibile, dillo e non inventare nulla.`,
  pt: `Compare os meus recordes com os da comunidade nos combos que eu mais rodo. Seções com título, nesta ordem:
## Pontos fortes — os combos onde estou mais bem classificado (posição, top %), com números.
## Pontos a melhorar — os combos com a maior diferença para a mediana ou para o degrau acima.
## Setores — para cada combo fraco, o setor que mais custa em relação aos pilotos logo à minha frente.
## Recomendações — 3 objetivos concretos e alcançáveis (tempo-alvo do degrau acima).
Uma ou duas linhas por ponto, sempre com um número tirado dos dados. Se a referência da comunidade não estiver disponível, diga e não invente nada.`,
};

/** Consigne de « Comparer à la communauté » (page Coach). */
export function communityComparePrompt(lang: string): string {
  return COMMUNITY[lang.slice(0, 2).toLowerCase()] ?? COMMUNITY.en;
}

/** Budget de sortie de la comparaison communauté. */
export const COMMUNITY_COMPARE_MAX_TOKENS = 2000;

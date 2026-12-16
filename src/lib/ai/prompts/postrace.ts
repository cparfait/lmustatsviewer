/**
 * Prompts utilisateur post-race : analyse rapide (≈300 tokens) et complète
 * (≈1000 tokens), 9 langues. La question est suivie du contexte de données
 * (`context/postrace-context.ts`).
 */

export type PostRaceMode = "quick" | "full";

const QUICK: Record<string, string> = {
  fr: `Analyse rapide de ma session. Donne-moi 3 points : mon point fort principal, mon point faible principal, et LA priorité n°1 pour ma prochaine session sur ce combo. Une donnée chiffrée par point. Sois direct.`,
  en: `Quick analysis of my session. Give me 3 points: my main strength, my main weakness, and THE #1 priority for my next session on this combo. One data point per item. Be direct.`,
  es: `Análisis rápido de mi sesión. Dame 3 puntos: mi punto fuerte principal, mi punto débil principal y LA prioridad nº1 para mi próxima sesión en este combo. Un dato por punto. Sé directo.`,
  de: `Schnellanalyse meiner Session. Gib mir 3 Punkte: meine größte Stärke, meine größte Schwäche und DIE Priorität Nr. 1 für meine nächste Session auf dieser Kombination. Eine Kennzahl pro Punkt. Sei direkt.`,
  it: `Analisi rapida della mia sessione. Dammi 3 punti: il mio principale punto di forza, il mio principale punto debole e LA priorità n°1 per la mia prossima sessione su questa combinazione. Un dato numerico per ogni punto. Sii diretto.`,
  pt: `Análise rápida da minha sessão. Me dê 3 pontos: meu principal ponto forte, meu principal ponto fraco e A prioridade nº 1 para a minha próxima sessão neste combo. Um dado numérico por ponto. Seja direto.`,
  ru: `Быстрый анализ моей сессии. Дай мне 3 пункта: моя главная сильная сторона, моя главная слабая сторона и ГЛАВНЫЙ приоритет на следующую сессию в этой комбинации. Одна цифра на пункт. Говори прямо.`,
  pl: `Szybka analiza mojej sesji. Podaj mi 3 punkty: moją główną mocną stronę, moją główną słabą stronę i NAJWAŻNIEJSZY priorytet na następną sesję w tej kombinacji. Jedna liczba na punkt. Mów wprost.`,
  nl: `Snelle analyse van mijn sessie. Geef me 3 punten: mijn belangrijkste sterke punt, mijn belangrijkste zwakke punt en DE prioriteit nummer 1 voor mijn volgende sessie met deze combinatie. Eén getal per punt. Wees direct.`,
};

const FULL: Record<string, string> = {
  fr: `Analyse complète de ma session en 5 parties, chiffrée :
1. Forces — ce que j'ai bien fait (secteurs forts, régularité, gestion).
2. Points d'amélioration — où j'ai perdu du temps (secteurs faibles, incohérences).
3. Analyse sectorielle — S1/S2/S3 vs ma référence et vs la classe.
4. Stratégie — gestion carburant / pneus / arrêts.
5. Recommandations — 3 conseils concrets et chiffrés pour la prochaine session.`,
  en: `Full analysis of my session in 5 parts, with numbers:
1. Strengths — what I did well (strong sectors, consistency, management).
2. Areas to improve — where I lost time (weak sectors, inconsistencies).
3. Sector analysis — S1/S2/S3 vs my reference and vs the class.
4. Strategy — fuel / tyre / pit management.
5. Recommendations — 3 concrete, quantified tips for next session.`,
  es: `Análisis completo de mi sesión en 5 partes, con cifras:
1. Puntos fuertes — lo que hice bien (sectores fuertes, regularidad, gestión).
2. Puntos a mejorar — dónde perdí tiempo (sectores débiles, incoherencias).
3. Análisis sectorial — S1/S2/S3 vs mi referencia y vs la clase.
4. Estrategia — gestión de combustible / neumáticos / paradas.
5. Recomendaciones — 3 consejos concretos y cuantificados para la próxima sesión.`,
  de: `Vollständige Analyse meiner Session in 5 Teilen, mit Zahlen:
1. Stärken — was ich gut gemacht habe (starke Sektoren, Konstanz, Management).
2. Verbesserungsbereiche — wo ich Zeit verloren habe (schwache Sektoren, Inkonsistenzen).
3. Sektoranalyse — S1/S2/S3 vs. meine Referenz und vs. die Klasse.
4. Strategie — Kraftstoff- / Reifen- / Boxenmanagement.
5. Empfehlungen — 3 konkrete, mit Zahlen belegte Tipps für die nächste Session.`,
  it: `Analisi completa della mia sessione in 5 parti, con i numeri:
1. Punti di forza — cosa ho fatto bene (settori forti, costanza, gestione).
2. Margini di miglioramento — dove ho perso tempo (settori deboli, incoerenze).
3. Analisi per settori — S1/S2/S3 rispetto al mio riferimento e alla classe.
4. Strategia — gestione di carburante / gomme / soste.
5. Raccomandazioni — 3 consigli concreti e quantificati per la prossima sessione.`,
  pt: `Análise completa da minha sessão em 5 partes, com números:
1. Pontos fortes — o que eu fiz bem (setores fortes, regularidade, gestão).
2. Pontos a melhorar — onde perdi tempo (setores fracos, inconsistências).
3. Análise por setor — S1/S2/S3 vs a minha referência e vs a classe.
4. Estratégia — gestão de combustível / pneus / paradas.
5. Recomendações — 3 conselhos concretos e quantificados para a próxima sessão.`,
  ru: `Полный анализ моей сессии в 5 частях, с цифрами:
1. Сильные стороны — что получилось хорошо (сильные секторы, стабильность, управление ресурсами).
2. Что улучшить — где теряется время (слабые секторы, нестабильность).
3. Анализ по секторам — S1/S2/S3 относительно моего эталона и относительно класса.
4. Стратегия — управление топливом / шинами / пит-стопами.
5. Рекомендации — 3 конкретных совета с цифрами на следующую сессию.`,
  pl: `Pełna analiza mojej sesji w 5 częściach, z liczbami:
1. Mocne strony — co poszło dobrze (mocne sektory, regularność, zarządzanie).
2. Do poprawy — gdzie ucieka czas (słabe sektory, brak regularności).
3. Analiza sektorów — S1/S2/S3 względem mojego wzorca i względem klasy.
4. Strategia — zarządzanie paliwem / oponami / pit stopami.
5. Zalecenia — 3 konkretne wskazówki z liczbami na następną sesję.`,
  nl: `Volledige analyse van mijn sessie in 5 delen, met getallen:
1. Sterke punten — wat ik goed heb gedaan (sterke sectoren, regelmaat, management).
2. Verbeterpunten — waar ik tijd heb verloren (zwakke sectoren, wisselvalligheid).
3. Sectoranalyse — S1/S2/S3 tegenover mijn referentie en tegenover de klasse.
4. Strategie — management van brandstof / banden / pitstops.
5. Aanbevelingen — 3 concrete tips met getallen voor de volgende sessie.`,
};

/**
 * Consigne de sortie structurée (mode complet uniquement) : objectifs
 * mesurables en JSON, parsés par `CoachPanel` et rendus en cartes épinglables.
 * Clés en anglais (stables pour le parseur), valeurs dans la langue de la
 * réponse. Le bloc est retiré du texte affiché/lu.
 */
const OBJECTIVES_JSON = `

At the very end of your answer, append a fenced \`\`\`json block (nothing after it) of the form:
{"objectives":[{"title":"...","metric":"...","current":"...","target":"..."}]}
1 to 3 objectives max, written in the same language as the rest of your answer, each measurable against the provided data.`;

export function postRacePrompt(mode: PostRaceMode, lang: string): string {
  const code = lang.slice(0, 2).toLowerCase();
  const table = mode === "quick" ? QUICK : FULL;
  const base = table[code] ?? table.en;
  return mode === "full" ? base + OBJECTIVES_JSON : base;
}

/** Budget de tokens de sortie par mode. Complet : large, pour que l'analyse en
 *  5 parties + le bloc d'objectifs JSON aillent au bout sans être tronqués. */
export const POST_RACE_MAX_TOKENS: Record<PostRaceMode, number> = {
  quick: 400,
  // 3000 coupait une analyse complète détaillée avant la fin (retour du mainteneur,
  // OpenRouter + DeepSeek, 2026-12-05). Plafond, pas cible.
  // 8000 (décision du mainteneur) : la facturation porte sur les jetons écrits, pas sur le
  // plafond ; avec Ollama, la fenêtre de 16 384 jetons reste la vraie limite.
  full: 8000,
};

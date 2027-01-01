/**
 * Release notes for LMU Stats Viewer.
 *
 * Le contenu peut être soit une chaîne anglaise simple (anciennes versions,
 * traduisibles à la volée via le bouton « Traduire »), soit un texte localisé
 * `{ en, fr, es, de, it, pt }` affiché directement dans la langue de l'app (versions
 * récentes — pas besoin du bouton). Les libellés d'UI passent par i18n.
 */

export type ChangelogSectionKind =
  | "added"
  | "improved"
  | "fixed"
  | "changed"
  | "removed";

/** Texte localisé : chaîne (EN seul) ou variantes par langue (`en` requis). */
export type LocalizedText =
  | string
  | { en: string; fr?: string; es?: string; de?: string; it?: string; pt?: string };

/**
 * Un item de changelog : un texte (localisé ou non), éventuellement enrichi
 * d'un flag `featured` pour mettre une nouveauté majeure « en avant ».
 */
export type ChangelogItem =
  | LocalizedText
  | { text: LocalizedText; featured?: boolean; /** Thème imposé (sinon déduit du texte, cf. `changelogView.itemTheme`). */ theme?: string };

export interface ChangelogSection {
  kind: ChangelogSectionKind;
  items: ChangelogItem[];
}

export interface ChangelogEntry {
  version: string;
  date: string;
  /** Version encore en développement (badge distinct). */
  dev?: boolean;
  /** Version corrective (D-98) : la fenêtre des nouveautés n'en montre que les corrections, et
   *  seulement au joueur déjà passé par la version complète qui précède ; les autres voient celle-ci. */
  patch?: boolean;
  /** Entrée déjà traduite dans les langues de l'app → masque le bouton « Traduire ». */
  localized?: boolean;
  /** Titre court de la version (« La radio au bon moment »), en tête de la fenêtre
   *  des nouveautés et de la carte du journal. Facultatif. */
  headline?: LocalizedText;
  /** Une ou deux phrases d'accroche sous le titre. Facultatif. */
  intro?: LocalizedText;
  sections: ChangelogSection[];
}

/** Résout un texte localisé pour la langue courante (repli sur l'anglais). */
export function pickLang(text: LocalizedText, lang: string): string {
  if (typeof text === "string") return text;
  const key = lang.slice(0, 2) as "en" | "fr" | "es" | "de" | "it" | "pt";
  return text[key] ?? text.en;
}

/** Normalise un item en `{ text, featured }`. */
export function normalizeItem(item: ChangelogItem): {
  text: LocalizedText;
  featured: boolean;
} {
  if (typeof item === "string") return { text: item, featured: false };
  if ("text" in item)
    return { text: item.text, featured: item.featured ?? false };
  return { text: item, featured: false };
}

// Réexportée pour les modules qui lisent déjà le journal ; les autres la prennent
// dans `appVersion.ts`, sans charger le journal.
export { APP_VERSION } from "./appVersion";

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "1.2.2",
    date: "2026-12-22",
    dev: true,
    patch: true,
    localized: true,
    headline: {
      en: "Safer calls, right to the flag",
      fr: "Des conseils plus sûrs, jusqu'au drapeau",
      es: "Consejos más seguros, hasta la bandera",
      de: "Sicherere Ansagen bis zur Zielflagge",
      it: "Consigli più sicuri, fino alla bandiera",
      pt: "Conselhos mais seguros, até a bandeira",
    },
    intro: {
      en: "A full check of the calculations, the race engineer and the AI Coach.",
      fr: "Une vérification complète des calculs, de l'ingénieur et du Coach IA.",
      es: "Una revisión completa de los cálculos, del ingeniero y del Coach IA.",
      de: "Eine vollständige Prüfung der Berechnungen, des Renningenieurs und des KI-Coachs.",
      it: "Una verifica completa dei calcoli, dell'ingegnere e del Coach IA.",
      pt: "Uma verificação completa dos cálculos, do engenheiro e do Coach IA.",
    },
    sections: [
      {
        kind: "added",
        items: [
          {
            theme: "voice",
            text: {
              en: "Beep volume has its own slider, and the pit wall has its ambience: distant cars, wheel gun, never on urgent alerts. Both in Engineer / spotter › Sound and radio effect. Nina speaks as a woman.",
              fr: "Les bips ont leur curseur de volume, et le stand son ambiance : voitures au loin, pistolet à roues, jamais sur l'urgent. Dans Ingénieur / spotter › Son et effet radio. Nina parle au féminin.",
              es: "Los pitidos tienen su propio volumen y el muro su ambiente: coches a lo lejos, pistola de ruedas, nunca en lo urgente. En Ingeniero / spotter › Sonido y efecto de radio. Nina habla en femenino.",
              de: "Eigener Lautstärkeregler für Pieptöne und Boxenmauer-Atmosphäre: ferne Autos, Schlagschrauber, nie bei Dringendem. Unter Ingenieur / Spotter › Klang und Funkeffekt. Nina spricht als Frau.",
              it: "I bip hanno il loro volume e il muretto la sua atmosfera: auto in lontananza, pistola per le ruote, mai sull'urgente. In Ingegnere / spotter › Suono ed effetto radio. Nina parla al femminile.",
              pt: "Os bipes têm seu próprio volume e o pit wall seu ambiente: carros ao longe, pistola de rodas, nunca no urgente. Em Engenheiro / spotter › Som e efeito de rádio. Nina fala no feminino.",
            },
          },
          {
            theme: "overlays",
            text: {
              en: "Overlays: one new look. Standings by class and relative: number, brand, tyre, energy, tick what you want. Sectors: time gained or lost, live. Laps of energy left stay right after a safety car.",
              fr: "Overlays : nouveau style. Classement par classe et relatif : numéro, marque, gomme, énergie, coche ce que tu veux. Secteurs : temps gagné ou perdu en direct. Énergie juste après un safety car.",
              es: "Overlays: nuevo estilo. Clasificación por clase y relativo: número, marca, neumático, energía, marca lo que quieras. Sectores: tiempo ganado o perdido en directo. Energía correcta tras un safety car.",
              de: "Overlays: neuer Look. Klassenwertung und Relative: Nummer, Marke, Reifen, Energie, frei wählbar. Sektoren: Zeitgewinn oder -verlust live. Energiereichweite stimmt auch nach dem Safety-Car.",
              it: "Overlay: nuovo stile. Classifica per classe e relativo: numero, marca, gomma, energia, scegli tu. Settori: tempo guadagnato o perso in diretta. Energia residua giusta anche dopo una safety car.",
              pt: "Overlays: novo estilo. Classificação por classe e relativo: número, marca, pneu, energia, marque o que quiser. Setores: tempo ganho ou perdido ao vivo. Energia certa mesmo após um safety car.",
            },
          },
        ],
      },
      {
        kind: "changed",
        items: [
          {
            theme: "app",
            featured: true,
            text: {
              en: "Window: the header replaces the title bar; hold right-click to move it. Updates every 6 h, never during a game. Tools opened with LMU (OBS, TinyPedal…) are found. Several screens: less video memory.",
              fr: "Fenêtre : l'en-tête remplace la barre Windows, clic droit tenu pour la déplacer. Mises à jour toutes les 6 h, jamais en jeu. Outils (OBS, TinyPedal…) reconnus. Multi-écran : moins de mémoire vidéo.",
              es: "Ventana: la cabecera sustituye la barra de Windows; clic derecho mantenido para moverla. Actualizaciones cada 6 h, nunca en juego. Reconoce OBS, TinyPedal… Varias pantallas: menos memoria de vídeo.",
              de: "Fenster: Kopfzeile statt Titelleiste, mit rechter Maustaste verschieben. Updates alle 6 Std., nie im Spiel. Tools wie OBS, TinyPedal werden erkannt. Mehrere Bildschirme: weniger Grafikspeicher.",
              it: "Finestra: l'intestazione sostituisce la barra di Windows; tasto destro premuto per spostarla. Aggiornamenti ogni 6 ore, mai in gioco. Riconosce OBS, TinyPedal… Più schermi: meno memoria video.",
              pt: "Janela: o cabeçalho substitui a barra do Windows; botão direito pressionado para movê-la. Atualizações a cada 6 h, nunca em jogo. Reconhece OBS, TinyPedal… Várias telas: menos memória de vídeo.",
            },
          },
          {
            theme: "community",
            text: {
              en: "OhneSpeed levels: OhneSpeed times again by default, after your community position. Community times in Settings › Display › Driver levels: titles then say so.",
              fr: "Niveaux OhneSpeed : temps OhneSpeed par défaut, après ta position communautaire. Temps communautaires dans Configuration › Affichage › Niveaux des pilotes, titres à l'appui.",
              es: "Niveles OhneSpeed: tiempos OhneSpeed por defecto, tras tu posición. Tiempos de la comunidad en Configuración › Visualización › Niveles de pilotos, con su título.",
              de: "OhneSpeed-Stufen: wieder OhneSpeed-Zeiten, nach deiner Community-Position. Community-Zeiten unter Einstellungen › Anzeige › Fahrerniveaus, mit passendem Titel.",
              it: "Livelli OhneSpeed: tempi OhneSpeed predefiniti, dopo la tua posizione. Tempi della community in Configurazione › Visualizzazione › Livelli dei piloti, col titolo giusto.",
              pt: "Níveis OhneSpeed: tempos OhneSpeed por padrão, após sua posição. Tempos da comunidade em Configuração › Exibição › Níveis de piloto, com o título certo.",
            },
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            theme: "coach",
            text: {
              en: "After the race: places gained or lost at the start, in the pits and on track, stops compared with your class. The AI reads every stint and shows corner speed. New: LMP3, GTE, six tracks.",
              fr: "Après la course : places gagnées ou perdues au départ, aux stands, en piste, et arrêts comparés à ta classe. L'IA lit chaque relais et montre la vitesse en virage. Fiches LMP3, GTE, 6 circuits.",
              es: "Tras la carrera: puestos ganados o perdidos en salida, boxes y pista, y paradas frente a tu clase. La IA lee cada relevo y muestra la velocidad en curva. Fichas LMP3, GTE, 6 circuitos.",
              de: "Nach dem Rennen: Plätze gewonnen oder verloren bei Start, Box und Strecke, Stopps im Klassenvergleich. Die KI liest jeden Stint und zeigt das Kurventempo. Neu: LMP3, GTE, 6 Strecken.",
              it: "Dopo la gara: posizioni guadagnate o perse in partenza, ai box e in pista, soste rispetto alla tua classe. L'IA legge ogni stint e mostra la velocità in curva. Schede LMP3, GTE, 6 circuiti.",
              pt: "Após a corrida: posições ganhas ou perdidas na largada, nos boxes e na pista, paradas frente à sua classe. A IA lê cada stint e mostra a velocidade em curva. Fichas LMP3, GTE, 6 pistas.",
            },
          },
          {
            theme: "engineer",
            text: {
              en: "“Two more laps and I box”, “where am I in the community?”: understood. “How do I warm my tyres?”: the AI explains. Misheard, he repeats what he got. Missed questions: a list, sent if you want.",
              fr: "« Encore 2 tours et je box », « je suis combien dans la communauté ? » : compris. « Comment chauffer mes pneus ? » : l'IA explique. Mal entendu, il te le redit. Questions ratées : envoyées si tu veux.",
              es: "«Dos vueltas más y entro», «¿qué puesto tengo en la comunidad?»: entendido. «¿Cómo caliento los neumáticos?»: la IA explica. Si oye mal, repite lo que entendió. Preguntas falladas: las envías tú.",
              de: "„Noch zwei Runden, dann Box“, „wo stehe ich in der Community?“: verstanden. „Wie wärme ich die Reifen auf?“: Die KI erklärt. Falsch gehört? Er sagt, was ankam. Verpasste Fragen: Liste.",
              it: "«Ancora due giri e rientro», «che posizione ho nella community?»: capito. «Come scaldo le gomme?»: l'IA spiega. Se sente male, ripete cosa ha capito. Domande mancate: una lista, la invii tu.",
              pt: "“Mais duas voltas e eu paro”, “qual minha posição na comunidade?”: entendido. “Como aqueço os pneus?”: a IA explica. Se ouviu mal, repete o que entendeu. Perguntas perdidas: uma lista.",
            },
          },
          {
            theme: "setups",
            text: {
              en: "Setup assistant: packers and 3rd element against bottoming, radiator and ducts for top speed. Box report: front share of load transfer. A setup trial now needs a clear gap.",
              fr: "Réglages : butées et 3ᵉ élément contre le talonnage, radiateur et écopes pour la vitesse. Bilan au box : transfert de charge à l'avant. Un essai n'est jugé que si l'écart est net.",
              es: "Reglajes: topes y 3.er elemento contra los toques de fondo, radiador y tomas para la velocidad. En el box: transferencia de carga delantera. Una prueba exige una diferencia clara.",
              de: "Setup: Anschläge und 3. Element gegen Aufsetzen, Kühler und Belüftung für Topspeed. In der Box: Lastverlagerung vorn. Ein Setup-Test braucht jetzt einen klaren Abstand.",
              it: "Assetto: tamponi e 3° elemento contro i colpi sul fondo, radiatore e prese per la velocità. Al box: trasferimento di carico anteriore. Una prova richiede una differenza netta.",
              pt: "Acertos: batentes e 3º elemento contra o fundo batendo, radiador e dutos para a velocidade. No box: transferência de carga dianteira. Um teste exige uma diferença clara.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            theme: "sessions",
            text: {
              en: "Retirements: a breakdown or crash on a lap ending in the pits counts as one again, not as a driver swap. Comparison: consistency on clean laps only. The database is copied every week.",
              fr: "Abandons : une panne ou un accident sur un tour fini au stand recompte comme un abandon, pas comme un relais. Comparaison : régularité sur les tours propres. Base copiée chaque semaine.",
              es: "Abandonos: una avería o un accidente en una vuelta terminada en boxes vuelve a contar como abandono, no como relevo. Comparación: regularidad en vueltas limpias. Base copiada cada semana.",
              de: "Ausfälle: Defekt oder Unfall in einer an der Box beendeten Runde zählt wieder als Ausfall, nicht als Fahrerwechsel. Vergleich: Konstanz nur auf sauberen Runden. Datenbank wöchentlich kopiert.",
              it: "Ritiri: un guasto o un incidente in un giro concluso ai box torna a contare come ritiro, non come cambio pilota. Confronto: costanza sui giri puliti. Database copiato ogni settimana.",
              pt: "Abandonos: uma quebra ou batida numa volta terminada nos boxes volta a contar como abandono, não como troca. Comparação: regularidade nas voltas limpas. Base copiada toda semana.",
            },
          },
          {
            theme: "engineer",
            text: {
              en: "Pit stops: no wrong “box” on the last lap or with the pits closed. Position after a stop and rivals are right, in multi-class too. “Should I go to slicks?” gets advice, no longer an order.",
              fr: "Arrêts : plus de « box » à tort au dernier tour ou stands fermés. Place au retour et rivaux justes, même en multi-classes. « Je passe en slicks ? » : un conseil, plus un ordre.",
              es: "Paradas: sin «box» por error en la última vuelta o con boxes cerrados. Puesto al volver y rivales correctos, también en multiclase. «¿Pongo slicks?»: un consejo, ya no una orden.",
              de: "Stopps: kein falsches „Box“ in der letzten Runde oder bei geschlossener Box. Platz danach und Gegner stimmen, auch Multiclass. „Soll ich auf Slicks wechseln?“: Rat statt Befehl.",
              it: "Soste: niente «box» per errore all'ultimo giro o a box chiusi. Posizione al rientro e rivali giusti, anche in multiclasse. «Metto le slick?»: un consiglio, non più un ordine.",
              pt: "Paradas: nada de “box” errado na última volta ou com boxes fechados. Posição na volta e rivais certos, também em multiclasse. “Coloco slicks?”: um conselho, não mais uma ordem.",
            },
          },
          {
            theme: "engineer",
            text: {
              en: "Engineer: range counts virtual energy when it runs out first, and rain until the finish is announced. Rain tyres or slicks offered before the start; later, such a stop only if it pays off.",
              fr: "Ingénieur : l'autonomie compte l'énergie quand elle limite, et la pluie jusqu'à l'arrivée est dite. Pneus pluie ou slicks proposés avant le départ ; ensuite, seulement si l'arrêt se rembourse.",
              es: "Ingeniero: la autonomía cuenta la energía cuando se acaba antes, y avisa si llueve hasta el final. Lluvia o slicks propuestos antes de la salida; después, solo si la parada compensa.",
              de: "Ingenieur: Die Reichweite zählt die Energie, wenn sie zuerst ausgeht; Regen bis ins Ziel wird angesagt. Regenreifen oder Slicks vor dem Start, später nur, wenn sich der Stopp lohnt.",
              it: "Ingegnere: l'autonomia conta l'energia quando finisce prima, e la pioggia fino all'arrivo è annunciata. Gomme da pioggia o slick proposte prima del via; poi solo se la sosta conviene.",
              pt: "Engenheiro: a autonomia conta a energia quando ela acaba antes, e a chuva até o fim é avisada. Pneus de chuva ou slicks propostos antes da largada; depois, só se a parada compensar.",
            },
          },
          {
            theme: "voice",
            text: {
              en: "Radio: on an overloaded PC the engineer keeps talking and Live shows no false pause. Cut answers are repeated, the wake word no longer misses your questions. “You can talk again” restores the voice.",
              fr: "Radio : PC surchargé, l'ingénieur parle toujours et Live n'affiche plus de fausse pause. Réponse coupée : redite. Mot déclencheur : plus de question perdue. « Tu peux reparler » rallume la voix.",
              es: "Radio: con el PC saturado, el ingeniero sigue hablando y Live no muestra falsas pausas. Respuesta cortada: se repite. La palabra de activación ya no falla. «Ya puedes hablar» reactiva la voz.",
              de: "Funk: Bei überlastetem PC spricht der Ingenieur weiter, Live zeigt keine falsche Pause. Unterbrochenes wird wiederholt, das Aktivierungswort überhört nichts. „Du kannst wieder reden“ schaltet ein.",
              it: "Radio: con il PC sovraccarico l'ingegnere parla sempre e Live non mostra false pause. Risposta interrotta: ripetuta. La parola di attivazione non perde domande. «Puoi riparlare» riattiva la voce.",
              pt: "Rádio: com o PC sobrecarregado, o engenheiro segue falando e o Live não mostra falsa pausa. Resposta cortada: repetida. A palavra de ativação não falha mais. “Pode voltar a falar” religa a voz.",
            },
          },
          {
            theme: "sessions",
            text: {
              en: "Sessions: races driven with the app closed appear at launch, and the gap to the leader is right even after an untimed lap. Records: sector lines show again. Profile: opens on your last season.",
              fr: "Sessions : les courses roulées app fermée sont là dès le lancement, l'écart au leader est juste même après un tour sans chrono. Records : courbes des secteurs de retour. Profil : ta dernière saison.",
              es: "Sesiones: las carreras corridas con la app cerrada aparecen al abrirla, y la diferencia con el líder es correcta. Récords: vuelven las curvas de sectores. Perfil: se abre en tu última temporada.",
              de: "Sessions: Rennen bei geschlossener App erscheinen beim Start, der Abstand zum Führenden stimmt. Rekorde: Die Sektorkurven sind wieder da. Profil: öffnet mit deiner letzten Saison.",
              it: "Sessioni: le gare corse ad app chiusa compaiono all'avvio, e il distacco dal leader è giusto. Record: tornano le curve dei settori. Profilo: si apre sulla tua ultima stagione.",
              pt: "Sessões: corridas feitas com o app fechado aparecem ao abrir, e a diferença para o líder fica certa. Recordes: as curvas dos setores voltaram. Perfil: abre na sua última temporada.",
            },
          },
          {
            theme: "strategy",
            text: {
              en: "Strategy: laps and stops right from the start in timed races, with this track's own pit loss. “Two more laps?”: the engineer gives the fuel or energy to aim for. Wet fuel use is kept apart.",
              fr: "Stratégie : en course au temps, tours et arrêts justes dès le départ, avec la perte au stand du circuit. « Deux tours de plus ? » : l'ingénieur donne la conso à viser. Conso sous la pluie à part.",
              es: "Estrategia: en carreras por tiempo, vueltas y paradas correctas desde la salida, con la pérdida en boxes del circuito. «¿Dos vueltas más?»: te da el consumo objetivo. Consumo en lluvia aparte.",
              de: "Strategie: In Zeitrennen stimmen Runden und Stopps ab dem Start, mit dem Boxenverlust der Strecke. „Zwei Runden mehr?“: Der Ingenieur nennt den Zielverbrauch. Regenverbrauch getrennt.",
              it: "Strategia: nelle gare a tempo giri e soste giusti dalla partenza, con la perdita ai box del circuito. «Due giri in più?»: l'ingegnere dà il consumo da tenere. Consumo sul bagnato a parte.",
              pt: "Estratégia: em provas por tempo, voltas e paradas certas desde a largada, com a perda nos boxes da pista. “Mais duas voltas?”: o engenheiro dá o consumo a mirar. Consumo na chuva à parte.",
            },
          },
          {
            theme: "engineer",
            text: {
              en: "Pit stop: “yes, ok” confirms, “cancel” drops it, “keep the tyres and put 25” corrects it, always read back. “If it rains, wet tyres”: kept, then asked again. “Will the rain last?” is a question.",
              fr: "Arrêt : « oui, ok » valide, « annule » l'oublie, « garde les pneus et mets-en 25 » le corrige, et il relit. « S'il pleut, pneus pluie » : noté, puis redemandé. « La pluie va durer ? » : une question.",
              es: "Parada: «sí, vale» confirma, «cancela» la quita, «mantén los neumáticos y pon 25» la corrige y la relee. «Si llueve, neumáticos de lluvia»: lo guarda y lo repite. «¿Va a durar la lluvia?»: pregunta.",
              de: "Stopp: „ja, ok“ bestätigt, „abbrechen“ löscht, „Reifen behalten und mach 25“ korrigiert, immer vorgelesen. „Wenn es regnet, Regenreifen“: gemerkt, dann gefragt. „Hält der Regen an?“: eine Frage.",
              it: "Sosta: «sì, ok» conferma, «annulla» la toglie, «tieni le gomme e mettine 25» la corregge e la rilegge. «Se piove, gomme da pioggia»: lo ricorda e lo richiede. «La pioggia dura?»: una domanda.",
              pt: "Parada: «sim, ok» confirma, «cancela» desfaz, «mantém os pneus e coloca 25» corrige e ele relê. «Se chover, pneus de chuva»: guardado e perguntado na hora. «A chuva vai durar?»: uma pergunta.",
            },
          },
          {
            theme: "setups",
            text: {
              en: "Setups: a file damaged or locked by the game is never overwritten, sharing sends the version on disk, and stiffer third springs give the right effect in the comparison.",
              fr: "Setups : un fichier abîmé ou verrouillé n'est jamais écrasé, le partage envoie la version du disque, et un 3ᵉ élément plus raide donne le bon effet dans la comparaison.",
              es: "Setups: un archivo dañado o bloqueado nunca se sobrescribe, al compartir se envía la versión del disco, y un tercer muelle más duro da el efecto correcto al comparar.",
              de: "Setups: Eine beschädigte oder gesperrte Datei wird nie überschrieben, geteilt wird die Version auf der Festplatte, und ein steiferes drittes Federelement zeigt im Vergleich die richtige Wirkung.",
              it: "Setup: un file danneggiato o bloccato non viene mai sovrascritto, la condivisione invia la versione su disco, e un terzo elemento più rigido dà l'effetto giusto nel confronto.",
              pt: "Setups: um arquivo danificado ou bloqueado nunca é sobrescrito, o compartilhamento envia a versão do disco, e uma terceira mola mais rígida dá o efeito certo na comparação.",
            },
          },
          {
            theme: "coach",
            text: {
              en: "Live coach: silent in traffic, no more “brake later” or “brake earlier” without reason. A mistake repeated every lap is flagged, a contact no longer silences it, rain is not taken for a mistake.",
              fr: "Coach en direct : muet en plein trafic, plus de « freine plus tard » sans raison. Une erreur refaite à chaque tour est signalée, un contact ne le fait plus taire, la pluie n'est plus une faute.",
              es: "Coach en directo: callado en pleno tráfico, sin «frena más tarde» ni «antes» sin motivo. Un error repetido en cada vuelta se señala, un contacto ya no lo calla y la lluvia no es una falta.",
              de: "Live-Coach: still im Verkehr, kein „später bremsen“ oder „früher bremsen“ ohne Grund. Ein in jeder Runde wiederholter Fehler wird gemeldet, ein Kontakt macht ihn nicht stumm, Regen ist kein Fehler.",
              it: "Coach in diretta: zitto nel traffico, niente «frena più tardi» o «prima» senza motivo. Un errore ripetuto a ogni giro è segnalato, un contatto non lo zittisce più e la pioggia non è un errore.",
              pt: "Coach ao vivo: calado no tráfego, nada de “freie mais tarde” ou “antes” sem motivo. Um erro repetido a cada volta é apontado, um toque não o cala mais e a chuva não é erro.",
            },
          },
          {
            theme: "coach",
            text: {
              en: "AI Coach: setup explains everything, costs included. Usage day by day: tokens, cost, free requests left. Made-up figures removed, correct ones kept, in °F and mph too. Free: Groq recommended.",
              fr: "Coach IA : l'activation explique tout, coût compris. Utilisation par jour : tokens, coût, reste gratuit. Chiffres inventés retirés, les justes gardés, aussi en °F et en mph. Gratuit : Groq conseillé.",
              es: "Coach IA: la activación lo explica todo, coste incluido. Uso por día: tokens, coste, gratis restante. Cifras inventadas eliminadas, las correctas se quedan, también en °F y mph. Gratis: Groq.",
              de: "KI-Coach: Die Einrichtung erklärt alles, Kosten inklusive. Nutzung pro Tag: Tokens, Kosten, freier Rest. Erfundene Zahlen entfernt, richtige bleiben, auch in °F und mph. Gratis: Groq empfohlen.",
              it: "Coach IA: l'attivazione spiega tutto, costi compresi. Uso per giorno: token, costo, richieste gratis rimaste. Cifre inventate tolte, quelle giuste restano, anche in °F e mph. Gratis: Groq.",
              pt: "Coach IA: a ativação explica tudo, custo incluído. Uso por dia: tokens, custo, saldo grátis. Números inventados removidos, os certos ficam, também em °F e mph. Grátis: Groq recomendado.",
            },
          },
          {
            theme: "telemetry",
            text: {
              en: "Telemetry: a file opens on your best full lap, and the AI reads the same one. Time lost goes to the right corner, lifting early included. The list opens at once after the first time.",
              fr: "Télémétrie : un fichier s'ouvre sur ton meilleur tour entier, et l'IA lit le même. Le temps perdu va au bon virage, lever de pied compris. La liste s'ouvre tout de suite après la première fois.",
              es: "Telemetría: un archivo se abre en tu mejor vuelta completa, y la IA lee la misma. El tiempo perdido va a la curva correcta, incluso al levantar antes. La lista se abre al instante.",
              de: "Telemetrie: Eine Datei öffnet mit deiner besten vollen Runde, die KI liest dieselbe. Der Zeitverlust landet in der richtigen Kurve, auch bei frühem Lupfen. Die Liste öffnet sofort.",
              it: "Telemetria: un file si apre sul tuo miglior giro completo, e l'IA legge lo stesso. Il tempo perso va alla curva giusta, anche se alzi prima. La lista si apre subito.",
              pt: "Telemetria: um arquivo abre na sua melhor volta completa, e a IA lê a mesma. O tempo perdido vai para a curva certa, mesmo ao aliviar antes. A lista abre na hora.",
            },
          },
          {
            theme: "telemetry",
            text: {
              en: "3D Studio: new look, one colour per lap, lines and braking points painted on the track, up to four laps compared, gaps in metres in every corner, and the track's relief.",
              fr: "Studio 3D : nouvel habillage, une couleur par tour, lignes et freinages peints sur la piste, jusqu'à quatre tours comparés, écarts en mètres à chaque virage, et relief du circuit.",
              es: "Studio 3D: nuevo aspecto, un color por vuelta, trazadas y frenadas pintadas en la pista, hasta cuatro vueltas comparadas, diferencias en metros en cada curva y relieve del circuito.",
              de: "3D-Studio: neuer Look, eine Farbe pro Runde, Linien und Bremspunkte auf der Strecke, bis zu vier Runden im Vergleich, Abstände in Metern in jeder Kurve und Höhenprofil.",
              it: "Studio 3D: nuovo aspetto, un colore per giro, traiettorie e frenate dipinte sulla pista, fino a quattro giri a confronto, distacchi in metri a ogni curva e rilievo del circuito.",
              pt: "Studio 3D: novo visual, uma cor por volta, traçados e frenagens pintados na pista, até quatro voltas comparadas, diferenças em metros em cada curva e relevo da pista.",
            },
          },
          {
            theme: "voice",
            text: {
              en: "“Stop telling me about stopped cars” mutes only that. “Speak slower” slows the voice. “What position will I finish?” counts stops to come. “The rear is sliding”: he asks where, then gives a tip.",
              fr: "« Ne me parle plus des voitures arrêtées » ne coupe que ça. « Parle moins vite » ralentit la voix. « Je finis combien ? » compte les arrêts à venir. « Je survire » : il demande où, puis conseille.",
              es: "«No me hables de los coches parados» calla solo eso. «Habla más despacio» frena la voz. «¿En qué puesto termino?» cuenta las paradas. «El coche sobrevira»: pregunta dónde y da un consejo.",
              de: "„Keine Ansagen über stehende Autos“ schaltet nur das ab. „Sprich langsamer“ bremst die Stimme. „Auf welchem Platz lande ich?“ zählt Stopps mit. „Das Heck rutscht“: Er fragt wo, dann ein Tipp.",
              it: "«Non parlarmi delle auto ferme» toglie solo quello. «Parla più lentamente» rallenta la voce. «In che posizione finisco?» conta le soste. «La macchina sovrasterza»: chiede dove, poi consiglia.",
              pt: "«Não fala mais dos carros parados» tira só isso. «Fala mais devagar» desacelera a voz. “Em que lugar acabo?” conta as paradas. «A traseira escorrega»: ele pergunta onde e dá uma dica.",
            },
          },
          {
            theme: "telemetry",
            text: {
              en: "Corner numbers: Le Mans, Silverstone ELMS and Paul Ricard 1A now follow the official WEC and ELMS maps. Le Mans goes up to 33: Tertre Rouge is turn 8, Arnage turn 22.",
              fr: "Numéros de virages : Le Mans, Silverstone ELMS et Paul Ricard 1A suivent les cartes officielles WEC et ELMS. Le Mans va jusqu'à 33 : Tertre Rouge est le virage 8, Arnage le 22.",
              es: "Números de curva: Le Mans, Silverstone ELMS y Paul Ricard 1A siguen los mapas oficiales WEC y ELMS. Le Mans llega a 33: Tertre Rouge es la curva 8 y Arnage la 22.",
              de: "Kurvennummern: Le Mans, Silverstone ELMS und Paul Ricard 1A folgen den offiziellen WEC- und ELMS-Karten. Le Mans geht bis 33: Tertre Rouge ist Kurve 8, Arnage Kurve 22.",
              it: "Numeri delle curve: Le Mans, Silverstone ELMS e Paul Ricard 1A seguono le mappe ufficiali WEC ed ELMS. Le Mans arriva a 33: Tertre Rouge è la curva 8, Arnage la 22.",
              pt: "Números das curvas: Le Mans, Silverstone ELMS e Paul Ricard 1A seguem os mapas oficiais WEC e ELMS. Le Mans vai até 33: Tertre Rouge é a curva 8, Arnage a 22.",
            },
          },
          {
            theme: "community",
            text: {
              en: "Community: two PCs on one Steam account each keep their access, and deleting your data from one deletes it all. Going anonymous gives a new tag. The Discord link opens the right server.",
              fr: "Communauté : deux PC sur un compte Steam gardent chacun leur accès, et supprimer tes données depuis l'un efface tout. Passer en anonyme donne un nouveau repère. Lien Discord corrigé.",
              es: "Comunidad: dos PC con una cuenta de Steam conservan su acceso, y borrar tus datos desde uno lo borra todo. Pasar a anónimo da una nueva etiqueta. El enlace de Discord abre el servidor correcto.",
              de: "Community: Zwei PCs mit einem Steam-Konto behalten beide ihren Zugang, Löschen auf einem löscht alles. Wer anonym wird, bekommt ein neues Kürzel. Der Discord-Link öffnet den richtigen Server.",
              it: "Community: due PC con un account Steam mantengono entrambi l'accesso, e cancellare i dati da uno cancella tutto. In anonimo ricevi una nuova sigla. Il link Discord apre il server giusto.",
              pt: "Comunidade: dois PCs na mesma conta Steam mantêm o acesso, e apagar seus dados em um apaga tudo. Ficar anônimo dá uma nova etiqueta. O link do Discord abre o servidor certo.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.2.1",
    date: "2026-12-19",
    dev: false,
    patch: true,
    localized: true,
    headline: {
      en: "Good figures from the first lap",
      fr: "Les bons chiffres dès le premier tour",
      es: "Los datos correctos desde la primera vuelta",
      de: "Die richtigen Werte ab der ersten Runde",
      it: "I dati giusti dal primo giro",
      pt: "Os dados certos desde a primeira volta",
    },
    intro: {
      en: "Your races, your practice and the community help the engineer before anything has been measured.",
      fr: "Tes courses, tes essais et la communauté aident l'ingénieur avant même la première mesure.",
      es: "Tus carreras, tus entrenos y la comunidad ayudan al ingeniero antes de la primera medición.",
      de: "Deine Rennen, dein Training und die Community helfen dem Ingenieur schon vor der ersten Messung.",
      it: "Le tue gare, le tue prove e la community aiutano l'ingegnere prima ancora della prima misura.",
      pt: "Suas corridas, seus treinos e a comunidade ajudam o engenheiro antes mesmo da primeira medição.",
    },
    sections: [
      {
        kind: "added",
        items: [
          {
            theme: "app",
            text: {
              en: "Metric or imperial: mph, feet, °F, gallons and psi in every page, the overlays, the radio and the AI Coach. Follows the game, or pick it in Settings › Display.",
              fr: "Métrique ou impérial : mph, pieds, °F, gallons et psi dans les pages, les overlays, la radio et le Coach IA. Suit le jeu, ou au choix dans Configuration › Affichage.",
              es: "Métrico o imperial: mph, pies, °F, galones y psi en las páginas, los overlays, la radio y el Coach IA. Sigue al juego, o elígelo en Configuración › Pantalla.",
              de: "Metrisch oder imperial: mph, Fuß, °F, Gallonen und psi auf allen Seiten, in Overlays, Funk und KI-Coach. Wie im Spiel oder wählbar in den Einstellungen › Anzeige.",
              it: "Metrico o imperiale: mph, piedi, °F, galloni e psi in pagine, overlay, radio e Coach IA. Segue il gioco, oppure scegli in Configurazione › Schermo.",
              pt: "Métrico ou imperial: mph, pés, °F, galões e psi nas páginas, nos overlays, no rádio e no Coach IA. Segue o jogo, ou escolha em Configuração › Tela.",
            },
          },
          {
            theme: "telemetry",
            text: {
              en: "Community braking zones: on the site, a map of where drivers brake. The app sends a few figures from your best lap if you share.",
              fr: "Zones de freinage de la communauté : sur le site, la carte des freinages. L'app envoie quelques chiffres de ton meilleur tour si tu partages.",
              es: "Zonas de frenada de la comunidad: en la web, un mapa de las frenadas. La app envía unos datos de tu mejor vuelta si compartes.",
              de: "Bremszonen der Community: auf der Website eine Karte der Bremspunkte. Die App sendet ein paar Werte deiner besten Runde, wenn du teilst.",
              it: "Zone di frenata della community: sul sito, la mappa delle frenate. L'app invia pochi dati del tuo giro migliore se condividi.",
              pt: "Zonas de frenagem da comunidade: no site, um mapa das frenagens. O app envia alguns dados da sua melhor volta se você compartilhar.",
            },
          },
          {
            theme: "engineer",
            text: {
              en: "Corner names: Tosa, Arnage… else the number. “Where am I losing?” now gives the cause and says when traffic hides it. Also understood: “who’s that ahead”, “quiet until further notice”.",
              fr: "Noms de virages : Tosa, Arnage… sinon le numéro. « Où je perds ? » donne la cause et dit si c'est le trafic. Compris aussi : « c'est qui devant », « silence jusqu'à nouvel ordre ».",
              es: "Nombres de curvas: Tosa, Arnage… o el número. «¿Dónde pierdo?» da la causa y avisa si es el tráfico. También entiende «quién es el de delante», «silencio hasta nuevo aviso».",
              de: "Kurvennamen: Tosa, Arnage… sonst die Nummer. „Wo verliere ich?“ nennt die Ursache und sagt, wenn der Verkehr stört. Neu verstanden: „wer ist das vor mir“, „Ruhe bis auf Weiteres“.",
              it: "Nomi delle curve: Tosa, Arnage… altrimenti il numero. «Dove perdo?» dà la causa e dice se è il traffico. Capisce anche «chi è quello davanti», «silenzio fino a nuovo ordine».",
              pt: "Nomes das curvas: Tosa, Arnage… ou o número. “Onde eu perco?” dá a causa e avisa se é o tráfego. Também entende “quem é esse na frente”, “silêncio até nova ordem”.",
            },
          },
          {
            theme: "strategy",
            text: {
              en: "Community race data: pit loss, fuel and tyre wear from other drivers when you have none yet. Sent with leaderboard sharing.",
              fr: "Données de course de la communauté : perte au stand, conso et usure des autres pilotes si tu n'as rien. Envoyées avec le partage de classement.",
              es: "Datos de carrera de la comunidad: pérdida en boxes, consumo y desgaste de otros pilotos si no tienes. Se envían al compartir la clasificación.",
              de: "Renndaten der Community: Boxenverlust, Verbrauch und Verschleiß anderer Fahrer, wenn du noch keine hast. Gesendet mit dem Ranglisten-Teilen.",
              it: "Dati di gara della community: perdita ai box, consumi e usura degli altri piloti se non ne hai. Inviati con la condivisione della classifica.",
              pt: "Dados de corrida da comunidade: perda no pit, consumo e desgaste de outros pilotos se você não tem. Enviados com o ranking compartilhado.",
            },
          },
          {
            theme: "engineer",
            text: {
              en: "Fuel, energy and tyre questions answered from the first lap: your practice, else the community, and the engineer says which. One tyre cliff everywhere: 20 % (22 soft, 18 hard).",
              fr: "Carburant, énergie et pneus : l'ingénieur répond dès le premier tour avec tes essais, sinon la communauté, et dit d'où vient le chiffre. Falaise des pneus unique : 20 % (22 tendre, 18 dur).",
              es: "Combustible, energía y neumáticos: respuesta desde la primera vuelta con tus entrenos o la comunidad, y el ingeniero dice cuál. Límite de neumático único: 20 % (22 blando, 18 duro).",
              de: "Sprit, Energie und Reifen: Antworten ab der ersten Runde aus deinem Training, sonst aus der Community, und der Ingenieur sagt, woher. Eine Reifenklippe: 20 % (22 weich, 18 hart).",
              it: "Carburante, energia e gomme: risposta dal primo giro con le tue prove, altrimenti la community, e l'ingegnere dice la fonte. Un solo limite gomme: 20 % (22 morbida, 18 dura).",
              pt: "Combustível, energia e pneus: resposta desde a primeira volta com seus treinos ou a comunidade, e o engenheiro diz a origem. Um só limite de pneu: 20 % (22 macio, 18 duro).",
            },
          },
          {
            theme: "coach",
            text: {
              en: "AI Coach after a race, with sharing on: your fuel use, tyre wear and pit stops compared with other drivers in the same car.",
              fr: "Coach IA après une course, si tu partages : ta conso, ton usure et tes arrêts comparés aux autres pilotes sur la même voiture.",
              es: "Coach IA tras una carrera, si compartes: tu consumo, tu desgaste y tus paradas comparados con otros pilotos del mismo coche.",
              de: "KI-Coach nach dem Rennen, bei aktivem Teilen: Verbrauch, Reifenverschleiß und Stopps im Vergleich mit anderen Fahrern im gleichen Auto.",
              it: "Coach IA dopo la gara, se condividi: consumi, usura e soste confrontati con gli altri piloti sulla stessa auto.",
              pt: "Coach IA após a corrida, se você compartilha: seu consumo, desgaste e paradas comparados com outros pilotos no mesmo carro.",
            },
          },
          {
            theme: "setups",
            text: {
              en: "Setup trials: after a setup change in practice, the engineer says if it is faster on your best laps, with the effect on the car (bottoming, kerb bounce). Ask \"is the new setup better?\".",
              fr: "Essais de réglage : après un changement de setup en essais, l'ingénieur dit si c'est mieux sur tes meilleurs tours, avec l'effet sur la voiture (talonnage, rebonds). « Le réglage marche ? »",
              es: "Pruebas de reglaje: tras un cambio de setup en entrenos, el ingeniero dice si vas más rápido en tus mejores vueltas, con el efecto en el coche (toques, rebotes). «¿El reglaje funciona?»",
              de: "Setup-Tests: Nach einer Setup-Änderung im Training sagt der Ingenieur, ob deine besten Runden schneller sind, mit dem Effekt (Aufsetzen, Springen). „Ist das neue Setup besser?“",
              it: "Prove di setup: dopo un cambio di setup in prova, l'ingegnere dice se vai più forte sui giri migliori, con l'effetto sull'auto (tocchi a terra, rimbalzi). «Il nuovo setup funziona?»",
              pt: "Testes de acerto: após mudar o setup no treino, o engenheiro diz se ficou mais rápido nas melhores voltas, com o efeito no carro (toques no chão, pulos). «O novo acerto é melhor?»",
            },
          },
        ],
      },
      {
        kind: "changed",
        items: [
          {
            theme: "setups",
            text: {
              en: "Setup sharing: on as soon as leaderboard sharing is on, no separate switch. Nothing is published until you click Share.",
              fr: "Partage de setups : actif dès que le partage de classement l'est, plus d'option à part. Rien ne part sans ton clic sur Partager.",
              es: "Compartir setups: activo en cuanto lo está la clasificación compartida, sin opción aparte. Nada se publica sin tu clic en Compartir.",
              de: "Setups teilen: aktiv, sobald das Ranglisten-Teilen aktiv ist, ohne eigenen Schalter. Nichts wird ohne deinen Klick auf Teilen veröffentlicht.",
              it: "Condivisione setup: attiva appena lo è la classifica condivisa, senza opzione a parte. Nulla parte senza il tuo clic su Condividi.",
              pt: "Compartilhar setups: ativo assim que o ranking compartilhado estiver, sem opção separada. Nada é publicado sem seu clique em Compartilhar.",
            },
          },
          {
            theme: "overlays",
            text: {
              en: "Overlays page: the toolbar (filters, profile, Appearance, Place on screen) stays at the top while you scroll.",
              fr: "Page Overlays : la barre d'outils (filtres, profil, Apparence, Placer à l'écran) reste en haut quand tu fais défiler.",
              es: "Página Overlays: la barra de herramientas (filtros, perfil, Apariencia, Colocar en pantalla) se queda arriba al desplazarte.",
              de: "Overlays-Seite: Die Werkzeugleiste (Filter, Profil, Aussehen, Auf dem Bildschirm platzieren) bleibt beim Scrollen oben.",
              it: "Pagina Overlay: la barra strumenti (filtri, profilo, Aspetto, Posiziona sullo schermo) resta in alto quando scorri.",
              pt: "Página Overlays: a barra de ferramentas (filtros, perfil, Aparência, Posicionar na tela) fica no topo ao rolar.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            theme: "engineer",
            text: {
              en: "Damage: the engineer no longer says “100%” after a small hit. He says light or significant, and tells you if a part came off.",
              fr: "Dégâts : l'ingénieur n'annonce plus « 100 % » après un petit choc. Il dit léger ou net, et signale un élément arraché.",
              es: "Daños: el ingeniero ya no dice «100 %» tras un golpe pequeño. Dice leve o claro, y avisa si se ha soltado una pieza.",
              de: "Schäden: Der Ingenieur meldet nach einem kleinen Treffer nicht mehr „100 %“, sondern leicht oder deutlich, und sagt, ob ein Teil fehlt.",
              it: "Danni: l'ingegnere non dice più «100 %» dopo un piccolo urto. Dice leggero o evidente, e avvisa se si è staccato un pezzo.",
              pt: "Danos: o engenheiro não diz mais “100%” após uma batida leve. Diz leve ou claro, e avisa se uma peça se soltou.",
            },
          },
          {
            theme: "telemetry",
            text: {
              en: "Corner numbers: the same in telemetry, on the Live map and from the engineer. Official numbers on 16 tracks, now including Indianapolis.",
              fr: "Numéros de virages : les mêmes en télémétrie, sur la carte Live et à la radio. Numéros officiels sur 16 circuits, dont Indianapolis.",
              es: "Números de curva: los mismos en telemetría, en el mapa Live y por radio. Números oficiales en 16 circuitos, incluido Indianápolis.",
              de: "Kurvennummern: gleich in Telemetrie, Live-Karte und Funk. Offizielle Nummern auf 16 Strecken, jetzt auch Indianapolis.",
              it: "Numeri delle curve: gli stessi in telemetria, sulla mappa Live e via radio. Numeri ufficiali su 16 circuiti, tra cui Indianapolis.",
              pt: "Números das curvas: os mesmos na telemetria, no mapa Live e no rádio. Números oficiais em 16 pistas, incluindo Indianápolis.",
            },
          },
          {
            theme: "strategy",
            text: {
              en: "Pit loss: known from your past races at the track, then learned on every stop, even back-to-back.",
              fr: "Perte au stand : connue dès l'arrivée grâce à tes courses passées, puis apprise à chaque arrêt, même enchaînés.",
              es: "Pérdida en boxes: conocida desde tus carreras anteriores en el circuito y aprendida en cada parada, incluso seguidas.",
              de: "Boxenverlust: aus deinen früheren Rennen auf der Strecke bekannt, dann bei jedem Stopp gelernt, auch direkt hintereinander.",
              it: "Perdita ai box: nota dalle tue gare passate sul circuito, poi appresa a ogni sosta, anche consecutive.",
              pt: "Perda no pit: conhecida pelas suas corridas anteriores na pista e aprendida em cada parada, mesmo seguidas.",
            },
          },
          {
            theme: "strategy",
            text: {
              en: "Lap-count races: the lap in progress no longer counts in full for fuel, auto energy or pit stops, so no false “Box box” near the end.",
              fr: "Course au nombre de tours : le tour en cours ne compte plus en entier, ni pour l'essence, ni pour l'énergie automatique, ni pour les arrêts. Plus de faux « Box box ».",
              es: "Carreras por vueltas: la vuelta en curso ya no cuenta entera para gasolina, energía automática ni paradas. Sin falso «Box box» al final.",
              de: "Rennen nach Runden: Die laufende Runde zählt nicht mehr ganz für Sprit, Auto-Energie und Stopps. Kein falsches „Box box“ kurz vor Schluss.",
              it: "Gare a giri: il giro in corso non conta più intero per benzina, energia automatica e soste. Niente falso «Box box» nel finale.",
              pt: "Corridas por voltas: a volta em andamento não conta mais inteira para combustível, energia automática e paradas. Sem falso “Box box” no final.",
            },
          },
          {
            theme: "strategy",
            text: {
              en: "Fuel: no more “you need X litres” while no stop is needed. Below your reserve, the engineer says it makes it and to lift. The AI Coach now judges energy too.",
              fr: "Carburant : plus de « il te faut X litres » quand aucun arrêt n'est nécessaire. Sous ta réserve, l'ingénieur dit que ça passe et de lever le pied. Le Coach IA juge aussi l'énergie.",
              es: "Combustible: ya no dice «te faltan X litros» si no hace falta parar. Bajo tu reserva, el ingeniero dice que llegas y que levantes. El Coach IA juzga también la energía.",
              de: "Sprit: kein „dir fehlen X Liter“ mehr, wenn kein Stopp nötig ist. Unter deiner Reserve sagt der Ingenieur, dass es reicht, und lupfen. Der KI-Coach prüft auch die Energie.",
              it: "Carburante: niente più «ti servono X litri» se non serve fermarsi. Sotto la riserva, l'ingegnere dice che arrivi e di alzare il piede. Il Coach IA valuta anche l'energia.",
              pt: "Combustível: não diz mais “faltam X litros” quando não é preciso parar. Abaixo da reserva, o engenheiro diz que dá e para aliviar. O Coach IA avalia também a energia.",
            },
          },
          {
            theme: "engineer",
            text: {
              en: "Pit window: stops left and last lap counted in whole laps, calls and answers give the same lap, and “Box box” says energy when energy is short.",
              fr: "Fenêtre d'arrêt : arrêts restants et dernier tour en tours entiers, annonces et réponses sur le même tour, et « Box box » dit « énergie » quand c'est elle qui manque.",
              es: "Ventana de parada: paradas restantes y última vuelta en vueltas enteras, avisos y respuestas con la misma vuelta, y «Box box» dice energía cuando falta energía.",
              de: "Boxenfenster: verbleibende Stopps und letzte Runde in ganzen Runden, Ansagen und Antworten mit derselben Runde, und „Box box“ nennt die Energie, wenn sie fehlt.",
              it: "Finestra di sosta: soste rimanenti e ultimo giro in giri interi, avvisi e risposte con lo stesso giro, e «Box box» dice energia quando manca l'energia.",
              pt: "Janela de pit: paradas restantes e última volta em voltas inteiras, avisos e respostas com a mesma volta, e “Box box” diz energia quando falta energia.",
            },
          },
          {
            theme: "overlays",
            text: {
              en: "Damage and Aids overlays: bodywork damage is no longer 100 times too high (AI Coach too), and step labels (“50kW”, “P4”) show without opening the Live page.",
              fr: "Overlays Dégâts et Aides : la carrosserie n'est plus multipliée par 100 (Coach IA aussi), et les textes des crans (« 50kW », « P4 ») s'affichent sans ouvrir la page Live.",
              es: "Overlays Daños y Ayudas: la carrocería ya no sale multiplicada por 100 (Coach IA también) y los textos de los pasos («50kW», «P4») aparecen sin abrir la página Live.",
              de: "Overlays Schaden und Hilfen: Karosserieschaden nicht mehr 100-fach zu hoch (auch im KI-Coach), Stufentexte („50kW“, „P4“) ohne die Live-Seite zu öffnen.",
              it: "Overlay Danni e Aiuti: la carrozzeria non è più moltiplicata per 100 (anche nel Coach IA) e i testi dei livelli («50kW», «P4») compaiono senza aprire la pagina Live.",
              pt: "Overlays Danos e Ajudas: a carroceria não aparece mais multiplicada por 100 (Coach IA também) e os textos dos níveis (“50kW”, “P4”) aparecem sem abrir a página Live.",
            },
          },
          {
            theme: "sessions",
            text: {
              en: "Debrief: back-to-back stops no longer counted twice, a stop with no lap time measured. Consistency on clean laps only, the same everywhere (session, share card, career facts).",
              fr: "Débrief : arrêts enchaînés plus comptés en double, arrêt sans temps de tour mesuré. Régularité sur les tours propres seuls, la même partout (séance, carte partagée, anecdotes).",
              es: "Debrief: paradas seguidas ya no cuentan doble, y se mide una parada sin tiempo de vuelta. Regularidad solo con vueltas limpias, la misma en todas partes (sesión, tarjeta, anécdotas).",
              de: "Debrief: Stopps direkt hintereinander zählen nicht doppelt, Stopp ohne Rundenzeit gemessen. Konstanz nur aus sauberen Runden, überall gleich (Sitzung, Teilen-Karte, Karriere-Fakten).",
              it: "Debrief: soste consecutive non più contate due volte, sosta senza tempo misurata. Costanza solo sui giri puliti, uguale ovunque (sessione, scheda condivisa, curiosità).",
              pt: "Debriefing: paradas seguidas não contam mais em dobro, parada sem tempo de volta medida. Regularidade só nas voltas limpas, a mesma em todo lugar (sessão, cartão, curiosidades).",
            },
          },
          {
            theme: "telemetry",
            text: {
              en: "Telemetry: a partial lap at the start of a recording no longer passes for the best lap. Distances and curves line up, lockups seen on all four wheels.",
              fr: "Télémétrie : un bout de tour au début de l'enregistrement ne passe plus pour le meilleur tour. Distances et courbes alignées, blocages vus sur les 4 roues.",
              es: "Telemetría: un trozo de vuelta al inicio de la grabación ya no pasa por la mejor vuelta. Distancias y curvas alineadas, bloqueos en las 4 ruedas.",
              de: "Telemetrie: Ein Rundenstück am Aufnahmebeginn gilt nicht mehr als beste Runde. Distanzen und Kurven passen, Blockierer an allen 4 Rädern.",
              it: "Telemetria: un pezzo di giro all'inizio della registrazione non passa più per il giro migliore. Distanze e curve allineate, bloccaggi su 4 ruote.",
              pt: "Telemetria: um pedaço de volta no início da gravação não passa mais pela melhor volta. Distâncias e curvas alinhadas, travamentos nas 4 rodas.",
            },
          },
          {
            theme: "overlays",
            text: {
              en: "Fuel and Relative overlays: distance left counted from your position, a lap joined mid-way no longer used for consumption, lapped cars shown in seconds.",
              fr: "Overlays Carburant et Relatif : distance qui reste comptée depuis ta position, tour pris en route ignoré pour la conso, retardataires affichés en secondes.",
              es: "Overlays Combustible y Relativo: distancia restante desde tu posición, vuelta empezada a medias ignorada en el consumo, doblados en segundos.",
              de: "Overlays Sprit und Relativ: Restdistanz ab deiner Position, angefangene Runde zählt nicht zum Verbrauch, Überrundete in Sekunden.",
              it: "Overlay Carburante e Relativo: distanza residua dalla tua posizione, giro preso a metà ignorato nei consumi, doppiati in secondi.",
              pt: "Overlays Combustível e Relativo: distância restante a partir da sua posição, volta pega no meio ignorada no consumo, retardatários em segundos.",
            },
          },
          {
            theme: "overlays",
            text: {
              en: "G-force overlay: lateral force is no longer mirrored, and the dot now shows the force you feel (braking up, left turn to the right). Car acceleration as an option.",
              fr: "Overlay Force G : force latérale remise dans le bon sens, et le point suit la force ressentie (freinage en haut, virage à gauche à droite). Accélération de la voiture en option.",
              es: "Overlay Fuerza G: fuerza lateral ya no invertida, y el punto sigue la fuerza percibida (frenada arriba, curva a la izquierda a la derecha). Aceleración del coche como opción.",
              de: "Overlay G-Kraft: Querkraft nicht mehr gespiegelt, der Punkt zeigt die gefühlte Kraft (Bremsen oben, Linkskurve rechts). Fahrzeugbeschleunigung als Option.",
              it: "Overlay Forza G: forza laterale non più a specchio, e il punto segue la forza percepita (frenata in alto, curva a sinistra a destra). Accelerazione dell'auto come opzione.",
              pt: "Overlay Força G: força lateral não está mais espelhada, e o ponto segue a força sentida (frenagem para cima, curva à esquerda para a direita). Aceleração do carro como opção.",
            },
          },
          {
            theme: "sessions",
            text: {
              en: "Race results: online starting fuel shows — instead of a fake 50 %. Only the game's DNF counts as a retirement, not a DQ or a driver swap.",
              fr: "Résultats de course : carburant de départ en ligne affiché « — » au lieu d'un faux 50 %. Seul le DNF du jeu compte comme abandon, pas une DQ ni un relais.",
              es: "Resultados: el combustible de salida online se muestra « — » en vez de un falso 50 %. Solo el DNF del juego cuenta como abandono, no una DQ ni un relevo.",
              de: "Rennergebnisse: Startsprit online zeigt „—“ statt falscher 50 %. Nur das DNF des Spiels zählt als Ausfall, keine DQ und kein Fahrerwechsel.",
              it: "Risultati di gara: carburante di partenza online mostrato « — » invece di un falso 50 %. Solo il DNF del gioco conta come ritiro, non una DQ né un cambio pilota.",
              pt: "Resultados: combustível de largada online mostrado « — » em vez de um falso 50 %. Só o DNF do jogo conta como abandono, não uma DQ nem uma troca de piloto.",
            },
          },
          {
            theme: "community",
            text: {
              en: "Community leaderboard: your rank counts your own time, wet sessions are judged against wet laps, the class filter ranks every driver, purple sectors cover all drivers (AI Coach too).",
              fr: "Classement de la communauté : ton rang compte ton propre temps, la pluie est jugée avec la pluie, le filtre de classe classe tout le monde, secteurs violets sur tous les pilotes (Coach IA aussi).",
              es: "Clasificación de la comunidad: tu puesto cuenta tu tiempo, el mojado se juzga con mojado, el filtro de clase clasifica a todos y sectores morados de todos los pilotos (Coach IA también).",
              de: "Community-Rangliste: Dein Platz zählt deine Zeit, Nässe wird mit Nässe verglichen, der Klassenfilter wertet alle Fahrer, violette Sektoren über alle Fahrer (auch KI-Coach).",
              it: "Classifica della community: il tuo posto conta il tuo tempo, il bagnato si confronta col bagnato, il filtro classe classifica tutti, settori viola su tutti i piloti (anche Coach IA).",
              pt: "Ranking da comunidade: sua posição conta o seu tempo, chuva é comparada com chuva, o filtro de classe classifica todos e setores roxos de todos os pilotos (Coach IA também).",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-12-17",
    localized: true,
    headline: {
      en: "Your engineer has found his voice",
      fr: "Ton ingénieur a trouvé sa voix",
      es: "Tu ingeniero ha encontrado su voz",
      de: "Dein Ingenieur hat seine Stimme gefunden",
      it: "Il tuo ingegnere ha trovato la sua voce",
      pt: "Seu engenheiro encontrou a própria voz",
    },
    intro: {
      en: "Natural voices, pit stops by voice, and a whole new look.",
      fr: "Des voix naturelles, les arrêts au stand à la voix, et une app qui fait peau neuve.",
      es: "Voces naturales, paradas en boxes por voz y un aspecto totalmente nuevo.",
      de: "Natürliche Stimmen, Boxenstopps per Sprache und ein ganz neuer Look.",
      it: "Voci naturali, soste ai box a voce e un look tutto nuovo.",
      pt: "Vozes naturais, paradas nos boxes por voz e um visual totalmente novo.",
    },
    sections: [
      {
        kind: "added",
        items: [
          {
            featured: true,
            theme: "engineer",
            text: {
              en: "Pit stop by voice: give your order, the engineer reads it back, say “yes”.",
              fr: "Arrêt au stand à la voix : donne ton ordre, l'ingénieur le relit, dis « oui ».",
              es: "Parada en boxes por voz: da tu orden, el ingeniero la repite, di «sí».",
              de: "Boxenstopp per Sprache: Gib deine Anweisung, der Ingenieur wiederholt sie, sag „Ja“.",
              it: "Sosta ai box a voce: dai l'ordine, l'ingegnere lo rilegge, di' «sì».",
              pt: "Parada nos boxes por voz: dê a ordem, o engenheiro repete, diga “sim”.",
            },
          },
          {
            theme: "engineer",
            text: {
              en: "Engineer: understands far more questions, new calls (contacts, damage, yellow flags), and you choose what he says.",
              fr: "Ingénieur : il comprend bien plus de questions, fait de nouvelles annonces (contacts, dégâts, drapeaux jaunes), et tu choisis ce qu'il dit.",
              es: "Ingeniero: entiende muchas más preguntas, da nuevos avisos (contactos, daños, banderas amarillas) y tú eliges lo que dice.",
              de: "Ingenieur: versteht viel mehr Fragen, macht neue Ansagen (Kontakte, Schäden, gelbe Flaggen), und du wählst, was er sagt.",
              it: "Ingegnere: capisce molte più domande, fa nuovi annunci (contatti, danni, bandiere gialle) e scegli tu cosa dice.",
              pt: "Engenheiro: entende muito mais perguntas, dá novos avisos (contatos, danos, bandeiras amarelas) e você escolhe o que ele diz.",
            },
          },
          {
            featured: true,
            theme: "voice",
            text: {
              en: "Derek and Nina: two natural engineer voices, on your PC, no internet needed. They replace the Windows voice.",
              fr: "Derek et Nina : deux voix d'ingénieur naturelles, sur ton PC, sans internet. Elles remplacent la voix de Windows.",
              es: "Derek y Nina: dos voces de ingeniero naturales, en tu PC, sin internet. Sustituyen a la voz de Windows.",
              de: "Derek und Nina: zwei natürliche Ingenieurstimmen, auf deinem PC, ohne Internet. Sie ersetzen die Windows-Stimme.",
              it: "Derek e Nina: due voci naturali per l'ingegnere, sul tuo PC, senza internet. Sostituiscono la voce di Windows.",
              pt: "Derek e Nina: duas vozes naturais de engenheiro, no seu PC, sem internet. Elas substituem a voz do Windows.",
            },
          },
          {
            featured: true,
            theme: "coach",
            text: {
              en: "AI Coach (beta): it builds a complete setup, saved in the game in one click, and coaches you live corner by corner.",
              fr: "Coach IA (bêta) : il crée un setup complet, enregistré dans le jeu en un clic, et te conseille en direct virage par virage.",
              es: "Coach IA (beta): crea un setup completo, guardado en el juego con un clic, y te aconseja en directo curva a curva.",
              de: "KI-Coach (Beta): Er erstellt ein komplettes Setup, mit einem Klick im Spiel gespeichert, und berät dich live Kurve für Kurve.",
              it: "Coach IA (beta): crea un setup completo, salvato nel gioco con un clic, e ti consiglia dal vivo curva per curva.",
              pt: "Coach de IA (beta): cria um setup completo, salvo no jogo com um clique, e te orienta ao vivo curva a curva.",
            },
          },
          {
            theme: "telemetry",
            text: {
              en: "Telemetry: 3D Studio with track relief and your reference lap as a ghost, plus MoTeC i2 export.",
              fr: "Télémétrie : Studio 3D avec le relief du circuit et ton tour de référence en fantôme, et export MoTeC i2.",
              es: "Telemetría: Studio 3D con el relieve del circuito y tu vuelta de referencia como fantasma, y exportación a MoTeC i2.",
              de: "Telemetrie: 3D-Studio mit Streckenrelief und deiner Referenzrunde als Geist, dazu MoTeC-i2-Export.",
              it: "Telemetria: Studio 3D con il rilievo del circuito e il giro di riferimento come fantasma, ed esportazione MoTeC i2.",
              pt: "Telemetria: Studio 3D com o relevo da pista e sua volta de referência como fantasma, e exportação para MoTeC i2.",
            },
          },
          {
            theme: "strategy",
            text: {
              en: "Strategy: stint-by-stint table, with the expected tyre wear at the end of each stint.",
              fr: "Stratégie : tableau relais par relais, avec l'usure des pneus prévue à la fin de chaque relais.",
              es: "Estrategia: tabla relevo a relevo, con el desgaste previsto de los neumáticos al final de cada relevo.",
              de: "Strategie: Tabelle Stint für Stint, mit dem erwarteten Reifenverschleiß am Ende jedes Stints.",
              it: "Strategia: tabella stint per stint, con l'usura prevista delle gomme alla fine di ogni stint.",
              pt: "Estratégia: tabela stint a stint, com o desgaste previsto dos pneus no fim de cada stint.",
            },
          },
          {
            featured: true,
            theme: "setups",
            text: {
              en: "Setups: one click loads a setup into the game's garage.",
              fr: "Setups : un clic charge un setup dans le garage du jeu.",
              es: "Setups: un clic carga un setup en el garaje del juego.",
              de: "Setups: Ein Klick lädt ein Setup in die Garage des Spiels.",
              it: "Setup: un clic carica un setup nel garage del gioco.",
              pt: "Setups: um clique carrega um setup na garagem do jogo.",
            },
          },
          {
            featured: true,
            theme: "overlays",
            text: {
              en: "Overlays reworked: new widgets, and OBS scenes created in one click.",
              fr: "Overlays refondus : nouveaux widgets, et scènes OBS créées en un clic.",
              es: "Overlays renovados: nuevos widgets y escenas de OBS creadas con un clic.",
              de: "Overlays überarbeitet: neue Widgets und OBS-Szenen mit einem Klick.",
              it: "Overlay rinnovati: nuovi widget e scene OBS create con un clic.",
              pt: "Overlays reformulados: novos widgets e cenas do OBS criadas com um clique.",
            },
          },
          {
            theme: "tablet",
            text: {
              en: "Tablet dashboard: a Pit screen with large buttons, also on a phone.",
              fr: "Régie tablette : un écran Stand à gros boutons, aussi sur téléphone.",
              es: "Panel para tableta: una pantalla de boxes con botones grandes, también en el móvil.",
              de: "Tablet-Dashboard: ein Boxen-Bildschirm mit großen Tasten, auch am Handy.",
              it: "Pannello per tablet: una schermata Box con grandi pulsanti, anche su telefono.",
              pt: "Painel do tablet: uma tela de boxes com botões grandes, também no celular.",
            },
          },
          {
            featured: true,
            theme: "sessions",
            text: {
              en: "Game replays: watch them from the app and jump from one incident to the next.",
              fr: "Replays du jeu : regarde-les depuis l'app et saute d'un incident à l'autre.",
              es: "Repeticiones del juego: míralas desde la app y salta de un incidente a otro.",
              de: "Replays des Spiels: Sieh sie über die App an und spring von Vorfall zu Vorfall.",
              it: "Replay del gioco: guardali dall'app e passa da un incidente all'altro.",
              pt: "Replays do jogo: assista pelo app e pule de um incidente para outro.",
            },
          },
          {
            theme: "sessions",
            text: {
              en: "Debrief: a map of your contacts and a safety score out of 100.",
              fr: "Débrief : une carte de tes contacts et un score de sécurité sur 100.",
              es: "Debrief: un mapa de tus contactos y una puntuación de seguridad sobre 100.",
              de: "Debrief: eine Karte deiner Kontakte und eine Sicherheitswertung bis 100.",
              it: "Debrief: una mappa dei tuoi contatti e un punteggio di sicurezza su 100.",
              pt: "Debrief: um mapa dos seus contatos e uma nota de segurança de 0 a 100.",
            },
          },
          {
            featured: true,
            theme: "app",
            text: {
              en: "Languages and units: Dutch, Polish, Portuguese, Russian, and metric or imperial (mph, °F, gallons, psi) like in the game.",
              fr: "Langues et unités : néerlandais, polonais, portugais, russe, et métrique ou impérial (mph, °F, gallons, psi) comme dans le jeu.",
              es: "Idiomas y unidades: neerlandés, polaco, portugués, ruso, y métrico o imperial (mph, °F, galones, psi) como en el juego.",
              de: "Sprachen und Einheiten: Niederländisch, Polnisch, Portugiesisch, Russisch, und metrisch oder imperial (mph, °F, Gallonen, psi) wie im Spiel.",
              it: "Lingue e unità: olandese, polacco, portoghese, russo, e metrico o imperiale (mph, °F, galloni, psi) come nel gioco.",
              pt: "Idiomas e unidades: neerlandês, polonês, português, russo, e métrico ou imperial (mph, °F, galões, psi) como no jogo.",
            },
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            featured: true,
            theme: "app",
            text: {
              en: "New look: clearer tables, four theme families, and Ctrl+K to reach any page or setting.",
              fr: "Nouveau look : tableaux plus lisibles, quatre familles de thèmes, et Ctrl+K pour aller à n'importe quelle page ou réglage.",
              es: "Nuevo aspecto: tablas más legibles, cuatro familias de temas y Ctrl+K para ir a cualquier página o ajuste.",
              de: "Neuer Look: besser lesbare Tabellen, vier Themenfamilien und Strg+K für jede Seite oder Einstellung.",
              it: "Nuovo look: tabelle più leggibili, quattro famiglie di temi e Ctrl+K per raggiungere qualsiasi pagina o impostazione.",
              pt: "Visual novo: tabelas mais legíveis, quatro famílias de temas e Ctrl+K para ir a qualquer página ou ajuste.",
            },
          },
        ],
      },
      {
        kind: "changed",
        items: [
          {
            theme: "app",
            text: {
              en: "Off until you turn them on: AI Coach, tablet dashboard, and writing to the game (pit stops by voice, setup loading).",
              fr: "Éteints tant que tu ne les actives pas : Coach IA, régie tablette, et écritures dans le jeu (stand à la voix, chargement des setups).",
              es: "Apagados hasta que los actives: Coach IA, panel para tableta y escritura en el juego (boxes por voz, carga de setups).",
              de: "Aus, bis du sie einschaltest: KI-Coach, Tablet-Dashboard und Schreiben ins Spiel (Boxenstopp per Sprache, Setups laden).",
              it: "Spenti finché non li attivi: Coach IA, pannello per tablet e scrittura nel gioco (box a voce, caricamento dei setup).",
              pt: "Desligados até você ativá-los: Coach de IA, painel do tablet e escrita no jogo (boxes por voz, carregar setups).",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            theme: "engineer",
            text: {
              en: "Engineer: fewer repeated calls, and pit orders better understood, even when the game is not in English.",
              fr: "Ingénieur : moins d'annonces répétées, et des ordres au stand mieux compris, même si le jeu n'est pas en anglais.",
              es: "Ingeniero: menos avisos repetidos y órdenes en boxes mejor entendidas, aunque el juego no esté en inglés.",
              de: "Ingenieur: weniger wiederholte Ansagen, und Boxenanweisungen werden besser verstanden, auch wenn das Spiel nicht auf Englisch ist.",
              it: "Ingegnere: meno annunci ripetuti e ordini ai box capiti meglio, anche se il gioco non è in inglese.",
              pt: "Engenheiro: menos avisos repetidos e ordens nos boxes mais bem entendidas, mesmo com o jogo em outro idioma.",
            },
          },
          {
            theme: "app",
            text: {
              en: "Installation: the old 0.9.3 version is now detected, and the installer offers to uninstall it.",
              fr: "Installation : l'ancienne version 0.9.3 est maintenant détectée, et l'installeur propose de la désinstaller.",
              es: "Instalación: ahora se detecta la antigua versión 0.9.3 y el instalador propone desinstalarla.",
              de: "Installation: Die alte Version 0.9.3 wird jetzt erkannt, und das Setup bietet an, sie zu deinstallieren.",
              it: "Installazione: la vecchia versione 0.9.3 ora viene rilevata e il programma di installazione propone di disinstallarla.",
              pt: "Instalação: a antiga versão 0.9.3 agora é detectada e o instalador propõe desinstalá-la.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.0.10",
    date: "2026-12-04",
    localized: true,
    headline: {
      en: "Our biggest update yet",
      fr: "Notre plus grosse mise à jour",
      es: "Nuestra mayor actualización",
      de: "Unser bisher größtes Update",
      it: "Il nostro aggiornamento più grande",
      pt: "Nossa maior atualização até agora",
    },
    intro: {
      en: "Telemetry Studio, a sharper race engineer with a natural voice, setup comparison without AI, a debrief for every race, tablet race control and overlays for VR and OBS.",
      fr: "Télémétrie Studio, un ingénieur plus précis à la voix naturelle, comparaison de setups sans IA, débrief de chaque course, régie sur tablette et overlays pour la VR et OBS.",
      es: "Telemetría Studio, un ingeniero más preciso con voz natural, comparación de setups sin IA, debrief de cada carrera, panel en tablet y overlays para VR y OBS.",
      de: "Telemetrie-Studio, ein genauerer Renningenieur mit natürlicher Stimme, Setup-Vergleich ohne KI, Debrief für jedes Rennen, Tablet-Anzeige und Overlays für VR und OBS.",
      it: "Telemetria Studio, un ingegnere più preciso con voce naturale, confronto setup senza IA, debrief di ogni gara, pannello su tablet e overlay per VR e OBS.",
      pt: "Telemetria Studio, um engenheiro mais preciso e com voz natural, comparação de setups sem IA, debrief de cada corrida, painel no tablet e overlays para VR e OBS.",
    },
    sections: [
      {
        kind: "added",
        items: [
          {
            featured: true,
            theme: "engineer",
            text: {
              en: "Race and race control: the engineer calls the safety car, your penalties with their cause, and your track limits.",
              fr: "Course et direction de course : l'ingénieur annonce la voiture de sécurité, tes pénalités avec leur cause et tes limites de piste.",
              es: "Carrera y dirección de carrera: el ingeniero avisa del coche de seguridad, de tus sanciones con su causa y de tus límites de pista.",
              de: "Rennen und Rennleitung: Der Ingenieur meldet das Safety-Car, deine Strafen mit Grund und deine Track Limits.",
              it: "Gara e direzione gara: l'ingegnere annuncia la safety car, le tue penalità con la causa e i tuoi limiti di pista.",
              pt: "Corrida e direção de prova: o engenheiro avisa sobre o safety car, suas punições com a causa e seus limites de pista.",
            },
          },
          {
            featured: true,
            theme: "engineer",
            text: {
              en: "Talking to the engineer: with a key or a wheel button, offline and with no AI to set up. Dictation is faster and more accurate.",
              fr: "Parler à l'ingénieur : avec une touche ou un bouton du volant, hors ligne et sans IA à configurer. La dictée est plus précise et plus rapide.",
              es: "Hablar con el ingeniero: con una tecla o un botón del volante, sin conexión y sin configurar una IA. El dictado es más preciso y rápido.",
              de: "Mit dem Ingenieur sprechen: per Taste oder Lenkradknopf, offline und ohne KI-Einrichtung. Die Spracherkennung ist genauer und schneller.",
              it: "Parlare con l'ingegnere: con un tasto o un pulsante del volante, offline e senza configurare un'IA. La dettatura è più precisa e veloce.",
              pt: "Falar com o engenheiro: com uma tecla ou um botão do volante, offline e sem configurar IA. O ditado está mais preciso e rápido.",
            },
          },
          {
            theme: "engineer",
            text: {
              en: "Spotter (beta): “car left”, “car right”, “three wide”, “clear”.",
              fr: "Spotter (bêta) : « voiture à gauche », « à droite », « trois de front », « libre ».",
              es: "Spotter (beta): «coche a la izquierda», «a la derecha», «tres en paralelo», «libre».",
              de: "Spotter (Beta): „Auto links“, „rechts“, „drei nebeneinander“, „frei“.",
              it: "Spotter (beta): «auto a sinistra», «a destra», «tre affiancate», «libero».",
              pt: "Spotter (beta): “carro à esquerda”, “à direita”, “três lado a lado”, “livre”.",
            },
          },
          {
            theme: "voice",
            text: {
              en: "Engineer's voice: a natural voice you download once, played on your PC with no network and no cost. An online voice is still possible with your own key.",
              fr: "Voix de l'ingénieur : une voix naturelle à télécharger une fois, lue sur ton PC, sans réseau ni coût. Une voix en ligne reste possible avec ta propre clé.",
              es: "Voz del ingeniero: una voz natural que se descarga una vez y suena en tu PC, sin red ni coste. También puedes usar una voz en línea con tu propia clave.",
              de: "Stimme des Ingenieurs: eine natürliche Stimme, einmal laden, läuft auf deinem PC ohne Netz und Kosten. Eine Online-Stimme geht weiterhin mit eigenem Schlüssel.",
              it: "Voce dell'ingegnere: una voce naturale da scaricare una volta, riprodotta sul tuo PC senza rete né costi. Resta possibile una voce online con la tua chiave.",
              pt: "Voz do engenheiro: uma voz natural para baixar uma vez, reproduzida no seu PC, sem rede nem custo. Uma voz online continua possível com a sua chave.",
            },
          },
          {
            featured: true,
            theme: "coach",
            text: {
              en: "Debrief: a new tab in every session with your result, stops, pace, consistency and what to work on.",
              fr: "Débrief : nouvel onglet dans chaque session, avec ton résultat, tes arrêts, ton rythme, ta régularité et les points à travailler.",
              es: "Debrief: nueva pestaña en cada sesión con tu resultado, tus paradas, tu ritmo, tu regularidad y lo que debes trabajar.",
              de: "Debrief: neuer Tab in jeder Session mit Ergebnis, Stopps, Tempo, Konstanz und dem, woran du arbeiten solltest.",
              it: "Debrief: nuova scheda in ogni sessione con risultato, soste, ritmo, costanza e punti su cui lavorare.",
              pt: "Debrief: nova aba em cada sessão com seu resultado, suas paradas, seu ritmo, sua regularidade e o que trabalhar.",
            },
          },
          {
            featured: true,
            theme: "coach",
            text: {
              en: "Free AI coach: a “Free providers” section, some needing no account or key. If a limit is reached, the app switches to another one.",
              fr: "Coach IA gratuit : une section « Fournisseurs gratuits », dont certains sans compte ni clé. Si une limite est atteinte, l'app passe à un autre.",
              es: "Coach IA gratis: sección «Proveedores gratuitos», algunos sin cuenta ni clave. Si se alcanza un límite, la app pasa a otro.",
              de: "Kostenloser KI-Coach: Bereich „Kostenlose Anbieter“, einige ohne Konto oder Schlüssel. Ist ein Limit erreicht, wechselt die App zu einem anderen.",
              it: "Coach IA gratuito: sezione «Fornitori gratuiti», alcuni senza account né chiave. Se si raggiunge un limite, l'app passa a un altro.",
              pt: "Coach IA grátis: seção “Provedores gratuitos”, alguns sem conta nem chave. Se um limite for atingido, o app passa para outro.",
            },
          },
          {
            featured: true,
            theme: "telemetry",
            text: {
              en: "Telemetry: new Studio view. The track fills the screen, the camera follows the car, and your lap is compared with the reference corner by corner.",
              fr: "Télémétrie : nouvelle vue Studio. La piste en plein écran, la caméra suit la voiture, et ton tour est comparé à la référence virage par virage.",
              es: "Telemetría: nueva vista Studio. La pista a pantalla completa, la cámara sigue al coche y tu vuelta se compara con la referencia curva a curva.",
              de: "Telemetrie: neue Studio-Ansicht. Die Strecke füllt den Bildschirm, die Kamera folgt dem Auto, und deine Runde wird Kurve für Kurve mit der Referenz verglichen.",
              it: "Telemetria: nuova vista Studio. La pista a tutto schermo, la telecamera segue l'auto e il tuo giro è confrontato con il riferimento curva per curva.",
              pt: "Telemetria: nova visão Studio. A pista em tela cheia, a câmera segue o carro e sua volta é comparada com a referência curva a curva.",
            },
          },
          {
            theme: "telemetry",
            text: {
              en: "Weak spots of the lap: the corners where you lose the most time, with something to try.",
              fr: "Points faibles du tour : les virages où tu perds le plus de temps, avec une piste à essayer.",
              es: "Puntos débiles de la vuelta: las curvas donde más tiempo pierdes, con una idea para probar.",
              de: "Schwachstellen der Runde: die Kurven, in denen du am meisten Zeit verlierst, mit einem Vorschlag zum Ausprobieren.",
              it: "Punti deboli del giro: le curve dove perdi più tempo, con un'idea da provare.",
              pt: "Pontos fracos da volta: as curvas onde você perde mais tempo, com uma ideia para testar.",
            },
          },
          {
            theme: "strategy",
            text: {
              en: "Strategy: a new page in three steps, practice, race plan and race. The engineer also tracks your rivals' stops and tyres.",
              fr: "Stratégie : une nouvelle page en trois étapes, essais, plan de course et course. L'ingénieur suit aussi les arrêts et les pneus de tes rivaux.",
              es: "Estrategia: nueva página en tres pasos, prácticas, plan de carrera y carrera. El ingeniero también sigue las paradas y los neumáticos de tus rivales.",
              de: "Strategie: neue Seite in drei Schritten, Training, Rennplan und Rennen. Der Ingenieur verfolgt auch Stopps und Reifen deiner Rivalen.",
              it: "Strategia: nuova pagina in tre fasi, prove, piano di gara e gara. L'ingegnere segue anche soste e gomme dei tuoi rivali.",
              pt: "Estratégia: nova página em três etapas, treinos, plano de corrida e corrida. O engenheiro também acompanha as paradas e os pneus dos rivais.",
            },
          },
          {
            featured: true,
            theme: "setups",
            text: {
              en: "Setup comparison: the effect of each difference is explained without AI. Pick A or B setting by setting and save the result.",
              fr: "Comparaison de setups : l'effet de chaque écart est expliqué sans IA. Choisis A ou B réglage par réglage et enregistre le résultat.",
              es: "Comparación de setups: el efecto de cada diferencia se explica sin IA. Elige A o B ajuste por ajuste y guarda el resultado.",
              de: "Setup-Vergleich: Die Wirkung jedes Unterschieds wird ohne KI erklärt. Wähle je Einstellung A oder B und speichere das Ergebnis.",
              it: "Confronto setup: l'effetto di ogni differenza è spiegato senza IA. Scegli A o B regolazione per regolazione e salva il risultato.",
              pt: "Comparação de setups: o efeito de cada diferença é explicado sem IA. Escolha A ou B ajuste por ajuste e salve o resultado.",
            },
          },
          {
            theme: "setups",
            text: {
              en: "Setup assistant: describe what the car does and it suggests settings to try.",
              fr: "Assistant setup : décris ce que fait la voiture, il propose les réglages à essayer.",
              es: "Asistente de setup: describe lo que hace el coche y te propone ajustes para probar.",
              de: "Setup-Assistent: Beschreibe, was das Auto macht, und er schlägt Einstellungen zum Testen vor.",
              it: "Assistente setup: descrivi cosa fa l'auto e ti propone le regolazioni da provare.",
              pt: "Assistente de setup: descreva o que o carro faz e ele propõe ajustes para testar.",
            },
          },
          {
            theme: "setups",
            text: {
              en: "Setup sharing: publish yours and download other drivers' setups. Off by default, in Settings › Setups.",
              fr: "Partage de setups : publie les tiens et télécharge ceux des autres pilotes. Désactivé par défaut, dans Config › Setups.",
              es: "Compartir setups: publica los tuyos y descarga los de otros pilotos. Desactivado por defecto, en Configuración › Setups.",
              de: "Setups teilen: Veröffentliche deine und lade die anderer Fahrer. Standardmäßig aus, in Einstellungen › Setups.",
              it: "Condivisione setup: pubblica i tuoi e scarica quelli degli altri piloti. Disattivata di default, in Configurazione › Setup.",
              pt: "Compartilhar setups: publique os seus e baixe os de outros pilotos. Desativado por padrão, em Configurações › Setups.",
            },
          },
          {
            featured: true,
            theme: "overlays",
            text: {
              en: "Overlays: each widget can open on its own with a transparent background, for VR, OBS or a second screen.",
              fr: "Overlays : chaque widget peut s'ouvrir seul sur fond transparent, pour la VR, OBS ou un 2ᵉ écran.",
              es: "Overlays: cada widget puede abrirse solo con fondo transparente, para VR, OBS o una segunda pantalla.",
              de: "Overlays: Jedes Widget lässt sich einzeln mit transparentem Hintergrund öffnen, für VR, OBS oder einen zweiten Bildschirm.",
              it: "Overlay: ogni widget può aprirsi da solo su sfondo trasparente, per VR, OBS o un secondo schermo.",
              pt: "Overlays: cada widget pode abrir sozinho com fundo transparente, para VR, OBS ou uma segunda tela.",
            },
          },
          {
            theme: "overlays",
            text: {
              en: "Overlay display: hidden until you are driving, and shown per practice, qualifying or race if you like.",
              fr: "Affichage des overlays : masqués tant que tu ne roules pas, et au choix selon les essais, la qualif ou la course.",
              es: "Visualización de overlays: ocultos mientras no ruedas y, si quieres, según prácticas, clasificación o carrera.",
              de: "Overlay-Anzeige: ausgeblendet, solange du nicht fährst, und wahlweise je nach Training, Qualifying oder Rennen.",
              it: "Visualizzazione overlay: nascosti finché non guidi e, se vuoi, in base a prove, qualifica o gara.",
              pt: "Exibição dos overlays: ocultos enquanto você não está pilotando e, se quiser, conforme treino, classificação ou corrida.",
            },
          },
          {
            featured: true,
            theme: "tablet",
            text: {
              en: "Tablet race control: follow your race on a tablet, phone or second screen on your network, with a screen of your choice on each device.",
              fr: "Régie tablette : suis ta course sur une tablette, un téléphone ou un 2ᵉ écran de ton réseau, avec un écran au choix par appareil.",
              es: "Panel en tablet: sigue tu carrera en una tablet, un teléfono o una segunda pantalla de tu red, con la pantalla que elijas en cada dispositivo.",
              de: "Tablet-Anzeige: Verfolge dein Rennen auf Tablet, Handy oder zweitem Bildschirm in deinem Netzwerk, mit wählbarer Ansicht je Gerät.",
              it: "Pannello tablet: segui la gara su un tablet, un telefono o un secondo schermo della tua rete, con una schermata a scelta per ogni dispositivo.",
              pt: "Painel no tablet: acompanhe sua corrida em um tablet, celular ou segunda tela da sua rede, com a tela que você escolher em cada aparelho.",
            },
          },
          {
            featured: true,
            theme: "community",
            text: {
              en: "Leaderboards: compare yourself with another driver sector by sector and open all their times. Three optional tabs, including the Car index.",
              fr: "Classements : compare-toi à un autre pilote secteur par secteur et ouvre tous ses temps. Trois onglets en option, dont l'Index voitures.",
              es: "Clasificaciones: compárate con otro piloto sector a sector y abre todos sus tiempos. Tres pestañas opcionales, entre ellas el Índice de coches.",
              de: "Bestenlisten: Vergleiche dich Sektor für Sektor mit einem anderen Fahrer und öffne alle seine Zeiten. Drei optionale Tabs, darunter der Auto-Index.",
              it: "Classifiche: confrontati con un altro pilota settore per settore e apri tutti i suoi tempi. Tre schede opzionali, tra cui l'Indice auto.",
              pt: "Classificações: compare-se com outro piloto setor por setor e abra todos os tempos dele. Três abas opcionais, incluindo o Índice de carros.",
            },
          },
          {
            theme: "sessions",
            text: {
              en: "Live map: see where you gain or lose time, and find your contacts, track limits and off-tracks.",
              fr: "Carte Live : vois où tu gagnes ou perds du temps, et retrouve tes contacts, limites de piste et sorties.",
              es: "Mapa Live: mira dónde ganas o pierdes tiempo y encuentra tus contactos, límites de pista y salidas.",
              de: "Live-Karte: Sieh, wo du Zeit gewinnst oder verlierst, und finde deine Kontakte, Track Limits und Ausritte.",
              it: "Mappa Live: vedi dove guadagni o perdi tempo e ritrova contatti, limiti di pista e uscite.",
              pt: "Mapa Live: veja onde você ganha ou perde tempo e encontre seus contatos, limites de pista e saídas.",
            },
          },
          {
            theme: "app",
            text: {
              en: "First launch: the assistant sets up the essentials, and a spoken guided tour presents each menu.",
              fr: "Premier lancement : l'assistant règle l'essentiel, et une visite guidée parlée présente chaque menu.",
              es: "Primer inicio: el asistente ajusta lo esencial y una visita guiada con voz presenta cada menú.",
              de: "Erster Start: Der Assistent richtet das Wichtigste ein, und eine gesprochene Tour stellt jedes Menü vor.",
              it: "Primo avvio: l'assistente imposta l'essenziale e una visita guidata a voce presenta ogni menu.",
              pt: "Primeira abertura: o assistente ajusta o essencial e um tour guiado com voz apresenta cada menu.",
            },
          },
          {
            theme: "app",
            text: {
              en: "Launch LMU: one button starts the game, and your other tools can start with it.",
              fr: "Lancer LMU : un bouton démarre le jeu, et tes autres outils peuvent se lancer avec lui.",
              es: "Iniciar LMU: un botón arranca el juego y tus otras herramientas pueden arrancar con él.",
              de: "LMU starten: Ein Knopf startet das Spiel, und deine anderen Tools können mitstarten.",
              it: "Avvia LMU: un pulsante avvia il gioco e gli altri tuoi strumenti possono partire con lui.",
              pt: "Iniciar LMU: um botão abre o jogo, e suas outras ferramentas podem abrir junto.",
            },
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            theme: "engineer",
            text: {
              en: "Radio: shorter, less repetitive and well timed, never while you are braking or turning.",
              fr: "Radio : plus courte, moins répétitive et dite au bon moment, jamais pendant que tu freines ou tournes.",
              es: "Radio: más corta, menos repetitiva y en el momento justo, nunca mientras frenas o giras.",
              de: "Funk: kürzer, weniger Wiederholungen und im richtigen Moment, nie beim Bremsen oder Einlenken.",
              it: "Radio: più breve, meno ripetitiva e al momento giusto, mai mentre freni o curvi.",
              pt: "Rádio: mais curto, menos repetitivo e na hora certa, nunca enquanto você freia ou faz curva.",
            },
          },
          {
            theme: "coach",
            text: {
              en: "AI Coach: more reliable. The app works out the numbers itself, and the AI says when it doesn't know.",
              fr: "Coach IA : plus fiable. L'app calcule les chiffres elle-même, et l'IA dit quand elle ne sait pas.",
              es: "Coach IA: más fiable. La app calcula las cifras y la IA dice cuándo no lo sabe.",
              de: "KI-Coach: zuverlässiger. Die App berechnet die Zahlen selbst, und die KI sagt, wenn sie etwas nicht weiß.",
              it: "Coach IA: più affidabile. L'app calcola i numeri da sola e l'IA dice quando non sa.",
              pt: "Coach IA: mais confiável. O app calcula os números sozinho, e a IA avisa quando não sabe.",
            },
          },
          {
            featured: true,
            theme: "app",
            text: {
              en: "Settings reorganised: an overview, a search box and nine clear menus. Hover over any option for an explanation.",
              fr: "Configuration réorganisée : une vue d'ensemble, une recherche et neuf menus clairs. Chaque option s'explique au survol.",
              es: "Configuración reorganizada: una vista general, un buscador y nueve menús claros. Cada opción se explica al pasar el ratón.",
              de: "Einstellungen neu geordnet: Übersicht, Suche und neun klare Menüs. Jede Option wird beim Darüberfahren erklärt.",
              it: "Configurazione riorganizzata: una panoramica, una ricerca e nove menu chiari. Ogni opzione si spiega al passaggio del mouse.",
              pt: "Configurações reorganizadas: uma visão geral, uma busca e nove menus claros. Cada opção é explicada ao passar o mouse.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.0.9",
    date: "2026-10-05",
    dev: false,
    localized: true,
    headline: {
      en: "The app now speaks Italian",
      fr: "L'application parle italien",
      es: "La aplicación habla italiano",
      de: "Die App spricht jetzt Italienisch",
      it: "L'app parla italiano",
      pt: "O app agora fala italiano",
    },
    intro: {
      en: "A 5th language, fuller leaderboards and several telemetry figures corrected.",
      fr: "Une 5ᵉ langue, des classements plus complets et plusieurs chiffres de télémétrie corrigés.",
      es: "Un 5.º idioma, clasificaciones más completas y varias cifras de telemetría corregidas.",
      de: "Eine 5. Sprache, vollständigere Bestenlisten und mehrere korrigierte Telemetriewerte.",
      it: "Una 5ª lingua, classifiche più complete e diversi dati di telemetria corretti.",
      pt: "Um 5º idioma, classificações mais completas e vários números de telemetria corrigidos.",
    },
    sections: [
      {
        kind: "added",
        items: [
          {
            featured: true,
            theme: "app",
            text: {
              en: "Italian: the whole interface, the engineer's calls, voice commands and the AI coach.",
              fr: "Italien : toute l'interface, les annonces de l'ingénieur, les commandes vocales et le coach IA.",
              es: "Italiano: toda la interfaz, los avisos del ingeniero, los comandos de voz y el coach IA.",
              de: "Italienisch: die ganze Oberfläche, die Ansagen des Ingenieurs, Sprachbefehle und der KI-Coach.",
              it: "Italiano: tutta l'interfaccia, gli annunci dell'ingegnere, i comandi vocali e il coach IA.",
              pt: "Italiano: toda a interface, os avisos do engenheiro, os comandos de voz e o coach IA.",
            },
          },
          {
            theme: "community",
            text: {
              en: "Your profile: your country and Steam avatar appear next to your name, except in anonymous mode.",
              fr: "Ton profil : ton pays et ton avatar Steam s'affichent à côté de ton nom, sauf en mode anonyme.",
              es: "Tu perfil: tu país y tu avatar de Steam aparecen junto a tu nombre, salvo en modo anónimo.",
              de: "Dein Profil: Dein Land und dein Steam-Avatar stehen neben deinem Namen, außer im anonymen Modus.",
              it: "Il tuo profilo: il tuo Paese e l'avatar Steam compaiono accanto al nome, tranne in modalità anonima.",
              pt: "Seu perfil: seu país e seu avatar do Steam aparecem ao lado do nome, exceto no modo anônimo.",
            },
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            theme: "community",
            text: {
              en: "Leaderboards: every community leaderboard is listed, even on tracks you have not driven. One click opens the full ranking.",
              fr: "Classements : tous ceux de la communauté sont listés, même sur les circuits que tu n'as pas roulés. Un clic ouvre le classement complet.",
              es: "Clasificaciones: aparecen todas las de la comunidad, incluso en circuitos que no has rodado. Un clic abre la clasificación completa.",
              de: "Bestenlisten: Alle der Community sind aufgeführt, auch auf Strecken, die du nicht gefahren bist. Ein Klick öffnet die ganze Liste.",
              it: "Classifiche: ci sono tutte quelle della comunità, anche sui circuiti che non hai guidato. Un clic apre la classifica completa.",
              pt: "Classificações: todas as da comunidade aparecem, mesmo em pistas em que você não andou. Um clique abre a classificação completa.",
            },
          },
          {
            theme: "sessions",
            text: {
              en: "Multi-class: your position in class now comes first, in Live, the overlays and the AI coach.",
              fr: "Multiclasse : ta position dans ta classe passe en premier, dans le Live, les overlays et le coach IA.",
              es: "Multiclase: tu posición en tu clase va primero, en Live, los overlays y el coach IA.",
              de: "Mehrklassen-Rennen: Deine Position in der Klasse steht jetzt vorn, in Live, den Overlays und beim KI-Coach.",
              it: "Multiclasse: la tua posizione di classe viene per prima, nel Live, negli overlay e nel coach IA.",
              pt: "Multiclasse: sua posição na classe vem primeiro, no Live, nos overlays e no coach IA.",
            },
          },
          {
            theme: "sessions",
            text: {
              en: "Filters: they are kept when you change page.",
              fr: "Filtres : ils sont conservés quand tu changes de page.",
              es: "Filtros: se conservan al cambiar de página.",
              de: "Filter: Sie bleiben beim Seitenwechsel erhalten.",
              it: "Filtri: restano impostati quando cambi pagina.",
              pt: "Filtros: são mantidos quando você muda de página.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            theme: "coach",
            text: {
              en: "AI coach: it now reads brake bias the right way round and no longer gives inverted advice.",
              fr: "Coach IA : il lit la répartition de freinage dans le bon sens et ne donne plus de conseils inversés.",
              es: "Coach IA: lee el reparto de frenada en el sentido correcto y ya no da consejos invertidos.",
              de: "KI-Coach: Er liest die Bremsbalance richtig herum und gibt keine verdrehten Tipps mehr.",
              it: "Coach IA: legge la ripartizione di frenata nel verso giusto e non dà più consigli invertiti.",
              pt: "Coach IA: lê o balanço de freio no sentido certo e não dá mais conselhos invertidos.",
            },
          },
          {
            theme: "telemetry",
            text: {
              en: "Telemetry: graphs now cover the whole lap, and sector 2 and 3 times are correct.",
              fr: "Télémétrie : courbes complètes sur tout le tour, et temps des secteurs 2 et 3 corrigés.",
              es: "Telemetría: curvas completas en toda la vuelta y tiempos de los sectores 2 y 3 corregidos.",
              de: "Telemetrie: Kurven über die ganze Runde und korrigierte Zeiten für Sektor 2 und 3.",
              it: "Telemetria: grafici completi su tutto il giro e tempi dei settori 2 e 3 corretti.",
              pt: "Telemetria: gráficos completos na volta inteira e tempos dos setores 2 e 3 corrigidos.",
            },
          },
          {
            theme: "app",
            text: {
              en: "OhneSpeed levels: each track layout has its own reference, and the level shown is the right one.",
              fr: "Niveaux OhneSpeed : chaque variante de circuit a sa propre référence, et le niveau affiché est le bon.",
              es: "Niveles OhneSpeed: cada variante de circuito tiene su propia referencia y el nivel mostrado es el correcto.",
              de: "OhneSpeed-Stufen: Jede Streckenvariante hat ihre eigene Referenz, und die angezeigte Stufe stimmt.",
              it: "Livelli OhneSpeed: ogni variante di circuito ha il proprio riferimento e il livello mostrato è quello giusto.",
              pt: "Níveis OhneSpeed: cada variante de pista tem sua própria referência, e o nível exibido é o certo.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.0.8",
    date: "2026-09-27",
    dev: false,
    localized: true,
    sections: [
      {
        kind: "fixed",
        items: [
          {
            theme: "community",
            text: {
              en: "Leaderboards: position, gap and record holder show everywhere, even with few drivers. Tracks with several layouts get one section per layout.",
              fr: "Classements : position, écart et pilote du record s'affichent partout, même avec peu de pilotes. Les circuits à plusieurs tracés ont une section par tracé.",
              es: "Clasificaciones: posición, diferencia y autor del récord aparecen siempre, incluso con pocos pilotos. Los circuitos con varios trazados tienen una sección por trazado.",
              de: "Bestenlisten: Position, Rückstand und Rekordhalter erscheinen überall, auch bei wenigen Fahrern. Strecken mit mehreren Layouts haben je Layout einen Abschnitt.",
              it: "Classifiche: posizione, distacco e autore del record compaiono ovunque, anche con pochi piloti. I circuiti con più tracciati hanno una sezione per tracciato.",
              pt: "Classificações: posição, diferença e dono do recorde aparecem em todas, mesmo com poucos pilotos. Pistas com vários traçados têm uma seção por traçado.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.0.7",
    date: "2026-09-27",
    dev: false,
    localized: true,
    headline: {
      en: "Community leaderboards are here",
      fr: "Les classements de la communauté arrivent",
      es: "Llegan las clasificaciones de la comunidad",
      de: "Die Community-Bestenlisten sind da",
      it: "Arrivano le classifiche della comunità",
      pt: "Chegaram as classificações da comunidade",
    },
    intro: {
      en: "Your position among other drivers, and an engineer who talks and answers much more during a race.",
      fr: "Ta position parmi les autres pilotes, et un ingénieur qui parle et répond beaucoup plus en course.",
      es: "Tu posición entre los demás pilotos y un ingeniero que habla y responde mucho más en carrera.",
      de: "Deine Position unter den anderen Fahrern und ein Ingenieur, der im Rennen viel mehr spricht und antwortet.",
      it: "La tua posizione tra gli altri piloti e un ingegnere che in gara parla e risponde molto di più.",
      pt: "Sua posição entre os outros pilotos e um engenheiro que fala e responde muito mais na corrida.",
    },
    sections: [
      {
        kind: "added",
        items: [
          {
            featured: true,
            theme: "community",
            text: {
              en: "Leaderboards: your position on every track and class, the gap to the fastest and the drivers around you, even without sharing your laps.",
              fr: "Classements : ta position sur chaque circuit et chaque classe, l'écart au plus rapide et les pilotes autour de toi, même sans partager tes tours.",
              es: "Clasificaciones: tu posición en cada circuito y clase, la diferencia con el más rápido y los pilotos a tu alrededor, incluso sin compartir tus vueltas.",
              de: "Bestenlisten: deine Position auf jeder Strecke und in jeder Klasse, der Rückstand zum Schnellsten und die Fahrer um dich herum, auch ohne deine Runden zu teilen.",
              it: "Classifiche: la tua posizione su ogni circuito e classe, il distacco dal più veloce e i piloti intorno a te, anche senza condividere i tuoi giri.",
              pt: "Classificações: sua posição em cada pista e classe, a diferença para o mais rápido e os pilotos ao seu redor, mesmo sem compartilhar suas voltas.",
            },
          },
          {
            theme: "community",
            text: {
              en: "Sharing your laps: optional, through Steam, with no password in the app. You can stay anonymous and delete everything.",
              fr: "Partager ses tours : c'est facultatif et ça passe par Steam, sans mot de passe dans l'app. Tu peux rester anonyme et tout supprimer.",
              es: "Compartir tus vueltas: es opcional y pasa por Steam, sin contraseña en la app. Puedes seguir anónimo y borrarlo todo.",
              de: "Runden teilen: freiwillig und über Steam, ohne Passwort in der App. Du kannst anonym bleiben und alles löschen.",
              it: "Condividere i giri: è facoltativo e passa da Steam, senza password nell'app. Puoi restare anonimo e cancellare tutto.",
              pt: "Compartilhar suas voltas: é opcional e passa pelo Steam, sem senha no app. Você pode ficar anônimo e apagar tudo.",
            },
          },
          {
            featured: true,
            theme: "engineer",
            text: {
              en: "New calls: catching the car ahead, the car behind closing in, upcoming traffic and your pit window.",
              fr: "Nouvelles annonces : voiture devant rattrapée, voiture derrière qui revient, trafic à venir et fenêtre d'arrêt.",
              es: "Nuevos avisos: alcanzas al coche de delante, el de detrás se acerca, tráfico próximo y tu ventana de parada.",
              de: "Neue Ansagen: Du holst das Auto vor dir ein, das hinter dir kommt näher, Verkehr voraus und dein Boxenfenster.",
              it: "Nuovi annunci: raggiungi l'auto davanti, quella dietro si avvicina, traffico in arrivo e finestra di sosta.",
              pt: "Novos avisos: você alcança o carro da frente, o de trás se aproxima, tráfego à frente e sua janela de parada.",
            },
          },
          {
            theme: "engineer",
            text: {
              en: "Voice questions: gaps, fuel, tyres, traffic, weather. The answer is instant, exact and needs no AI.",
              fr: "Questions à la voix : écarts, carburant, pneus, trafic, météo. La réponse est immédiate, exacte et sans IA.",
              es: "Preguntas por voz: diferencias, combustible, neumáticos, tráfico, meteorología. Respuesta inmediata, exacta y sin IA.",
              de: "Fragen per Sprache: Abstände, Sprit, Reifen, Verkehr, Wetter. Die Antwort kommt sofort, genau und ohne KI.",
              it: "Domande a voce: distacchi, carburante, gomme, traffico, meteo. La risposta è immediata, esatta e senza IA.",
              pt: "Perguntas por voz: diferenças, combustível, pneus, tráfego, clima. A resposta é imediata, exata e sem IA.",
            },
          },
          {
            theme: "engineer",
            text: {
              en: "Alerts on request: “tell me when it rains”, “when the car ahead pits”, “when ten minutes are left”.",
              fr: "Alertes à la demande : « préviens-moi quand il pleut », « quand la voiture devant s'arrête », « quand il reste dix minutes ».",
              es: "Alertas a petición: «avísame cuando llueva», «cuando pare el coche de delante», «cuando queden diez minutos».",
              de: "Hinweise auf Wunsch: „Sag mir, wenn es regnet“, „wenn das Auto vor mir stoppt“, „wenn zehn Minuten übrig sind“.",
              it: "Avvisi su richiesta: «avvisami quando piove», «quando l'auto davanti si ferma», «quando mancano dieci minuti».",
              pt: "Alertas sob pedido: “me avise quando chover”, “quando o carro da frente parar”, “quando faltarem dez minutos”.",
            },
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            theme: "engineer",
            text: {
              en: "Engineer: he talks whatever page is open, even with the app minimised, with a new radio effect.",
              fr: "Ingénieur : il parle quelle que soit la page affichée, même app réduite, avec un nouvel effet radio.",
              es: "Ingeniero: habla sea cual sea la página abierta, incluso con la app minimizada, y con un nuevo efecto de radio.",
              de: "Ingenieur: Er spricht auf jeder Seite, auch bei minimierter App, und mit neuem Funkeffekt.",
              it: "Ingegnere: parla qualunque pagina sia aperta, anche con l'app ridotta a icona, e con un nuovo effetto radio.",
              pt: "Engenheiro: fala em qualquer página, mesmo com o app minimizado, e com um novo efeito de rádio.",
            },
          },
          {
            theme: "coach",
            text: {
              en: "US Track Pass: the coach knows Daytona, Laguna Seca, Long Beach and Road Atlanta, with video guides.",
              fr: "US Track Pass : le coach connaît Daytona, Laguna Seca, Long Beach et Road Atlanta, avec des guides vidéo.",
              es: "US Track Pass: el coach conoce Daytona, Laguna Seca, Long Beach y Road Atlanta, con guías en vídeo.",
              de: "US Track Pass: Der Coach kennt Daytona, Laguna Seca, Long Beach und Road Atlanta, mit Videoguides.",
              it: "US Track Pass: il coach conosce Daytona, Laguna Seca, Long Beach e Road Atlanta, con guide video.",
              pt: "US Track Pass: o coach conhece Daytona, Laguna Seca, Long Beach e Road Atlanta, com guias em vídeo.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            theme: "coach",
            text: {
              en: "Braking points: wrong ones removed on seven tracks, and Imola and Interlagos get their guide back.",
              fr: "Repères de freinage : les erreurs sont retirées sur sept circuits, et Imola et Interlagos retrouvent leur guide.",
              es: "Referencias de frenada: se eliminan las erróneas en siete circuitos, e Imola e Interlagos recuperan su guía.",
              de: "Bremspunkte: Falsche Angaben auf sieben Strecken entfernt, und Imola und Interlagos haben ihren Guide zurück.",
              it: "Riferimenti di frenata: tolti quelli sbagliati su sette circuiti, e Imola e Interlagos ritrovano la loro guida.",
              pt: "Pontos de frenagem: os errados foram removidos em sete pistas, e Imola e Interlagos recuperaram seu guia.",
            },
          },
          {
            theme: "app",
            text: {
              en: "First launch: your driver name is found reliably, never an AI driver's name again.",
              fr: "Premier lancement : ton nom de pilote est trouvé de façon fiable, plus jamais celui d'une IA.",
              es: "Primer inicio: tu nombre de piloto se detecta de forma fiable, nunca más el de una IA.",
              de: "Erster Start: Dein Fahrername wird zuverlässig erkannt, nie mehr der eines KI-Fahrers.",
              it: "Primo avvio: il tuo nome pilota è trovato in modo affidabile, mai più quello di un'IA.",
              pt: "Primeira abertura: seu nome de piloto é encontrado com segurança, nunca mais o de uma IA.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.0.6",
    date: "2026-09-22",
    dev: false,
    localized: true,
    sections: [
      {
        kind: "added",
        items: [
          {
            featured: true,
            theme: "overlays",
            text: {
              en: "Overlays: place them on any of your screens by dragging them in Edit Mode.",
              fr: "Overlays : place-les sur n'importe lequel de tes écrans, en les faisant glisser dans le Mode Édition.",
              es: "Overlays: colócalos en cualquiera de tus pantallas arrastrándolos en el Modo Edición.",
              de: "Overlays: Platziere sie auf jedem deiner Bildschirme, per Ziehen im Bearbeitungsmodus.",
              it: "Overlay: posizionali su qualsiasi schermo trascinandoli in Modalità Modifica.",
              pt: "Overlays: coloque-os em qualquer uma das suas telas, arrastando no Modo Edição.",
            },
          },
          {
            theme: "sessions",
            text: {
              en: "New tracks: Long Beach and Road Atlanta, with their map from your first session.",
              fr: "Nouveaux circuits : Long Beach et Road Atlanta, avec leur carte dès ta première session.",
              es: "Nuevos circuitos: Long Beach y Road Atlanta, con su mapa desde tu primera sesión.",
              de: "Neue Strecken: Long Beach und Road Atlanta, mit Karte ab deiner ersten Session.",
              it: "Nuovi circuiti: Long Beach e Road Atlanta, con la mappa dalla prima sessione.",
              pt: "Novas pistas: Long Beach e Road Atlanta, com o mapa desde a sua primeira sessão.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            theme: "sessions",
            text: {
              en: "Sessions and Records: both pages update by themselves after a session.",
              fr: "Sessions et Records : les deux pages se mettent à jour toutes seules après une session.",
              es: "Sesiones y Récords: ambas páginas se actualizan solas después de una sesión.",
              de: "Sessions und Rekorde: Beide Seiten aktualisieren sich nach einer Session von selbst.",
              it: "Sessioni e Record: le due pagine si aggiornano da sole dopo una sessione.",
              pt: "Sessões e Recordes: as duas páginas se atualizam sozinhas depois de uma sessão.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.0.5",
    date: "2026-09-20",
    localized: true,
    headline: {
      en: "Mostly fixes",
      fr: "Surtout des correctifs",
      es: "Sobre todo correcciones",
      de: "Vor allem Korrekturen",
      it: "Soprattutto correzioni",
      pt: "Principalmente correções",
    },
    intro: {
      en: "Things that were quietly broken, and one that stopped some people from using half the app.",
      fr: "Des choses cassées en silence, et une qui empêchait certains d'utiliser la moitié de l'app.",
      es: "Cosas rotas en silencio, y una que impedía a algunos usar media app.",
      de: "Dinge, die still kaputt waren, und eine Sache, die manche an der halben App gehindert hat.",
      it: "Cose rotte in silenzio, e una che impediva ad alcuni di usare metà dell'app.",
      pt: "Coisas quebradas em silêncio, e uma que impedia alguns de usar metade do app.",
    },
    sections: [
      {
        kind: "added",
        items: [
          {
            theme: "app",
            text: {
              en: "Welcome screen: you can skip it and look around the app without the game installed.",
              fr: "Écran d'accueil : tu peux le passer et découvrir l'app sans le jeu installé.",
              es: "Pantalla de inicio: puedes saltarla y descubrir la app sin tener el juego instalado.",
              de: "Startbildschirm: Du kannst ihn überspringen und die App ohne installiertes Spiel ansehen.",
              it: "Schermata iniziale: puoi saltarla e scoprire l'app senza il gioco installato.",
              pt: "Tela inicial: você pode pulá-la e conhecer o app sem o jogo instalado.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            featured: true,
            theme: "app",
            text: {
              en: "Drop-down menus: they open again everywhere, on every PC.",
              fr: "Menus déroulants : ils s'ouvrent à nouveau partout, sur tous les PC.",
              es: "Menús desplegables: vuelven a abrirse en todas partes y en todos los PC.",
              de: "Auswahlmenüs: Sie öffnen sich wieder überall und auf jedem PC.",
              it: "Menu a tendina: si aprono di nuovo ovunque, su tutti i PC.",
              pt: "Menus suspensos: voltam a abrir em todo lugar, em todos os PCs.",
            },
          },
          {
            featured: true,
            theme: "sessions",
            text: {
              en: "Purging empty sessions: it can no longer delete your whole history.",
              fr: "Purge des sessions vides : elle ne peut plus effacer tout ton historique.",
              es: "Purga de sesiones vacías: ya no puede borrar todo tu historial.",
              de: "Leere Sessions löschen: Dabei kann nicht mehr dein ganzer Verlauf verloren gehen.",
              it: "Pulizia delle sessioni vuote: non può più cancellare tutto il tuo storico.",
              pt: "Limpeza de sessões vazias: não pode mais apagar todo o seu histórico.",
            },
          },
          {
            featured: true,
            theme: "setups",
            text: {
              en: "Setups: saved safely, with a backup copy, and export asks where to put them.",
              fr: "Setups : ils sont enregistrés sans risque, avec une copie de secours, et l'export demande où les ranger.",
              es: "Setups: se guardan sin riesgo, con copia de seguridad, y la exportación pregunta dónde guardarlos.",
              de: "Setups: werden sicher gespeichert, mit Sicherungskopie, und der Export fragt nach dem Ort.",
              it: "Setup: salvati senza rischi, con una copia di riserva, e l'esportazione chiede dove metterli.",
              pt: "Setups: salvos com segurança, com cópia de reserva, e a exportação pergunta onde guardá-los.",
            },
          },
          {
            featured: true,
            theme: "coach",
            text: {
              en: "Wheelspin and lock-ups: now measured on each wheel, no longer guessed.",
              fr: "Patinage et blocage : ils sont maintenant mesurés sur chaque roue, plus devinés.",
              es: "Patinaje y bloqueo: ahora se miden en cada rueda, ya no se adivinan.",
              de: "Durchdrehen und Blockieren: werden jetzt an jedem Rad gemessen, nicht mehr geschätzt.",
              it: "Pattinamento e bloccaggio: ora misurati su ogni ruota, non più indovinati.",
              pt: "Patinagem e travamento: agora medidos em cada roda, não mais adivinhados.",
            },
          },
          {
            featured: true,
            theme: "coach",
            text: {
              en: "Voice coach: it no longer talks over your braking, or goes silent when you are alone or the session changes.",
              fr: "Coach vocal : il ne parle plus pendant tes freinages et ne devient plus muet quand tu es seul ou que la session change.",
              es: "Coach de voz: ya no habla mientras frenas ni se queda mudo cuando estás solo o cambia la sesión.",
              de: "Sprachcoach: Er redet nicht mehr in deine Bremsphasen und verstummt nicht mehr, wenn du allein bist oder die Session wechselt.",
              it: "Coach vocale: non parla più mentre freni e non resta più muto quando sei solo o cambia la sessione.",
              pt: "Coach por voz: não fala mais durante suas frenagens nem fica mudo quando você está sozinho ou a sessão muda.",
            },
          },
          {
            featured: true,
            theme: "coach",
            text: {
              en: "AI analyses: long answers are no longer cut off after a minute, and errors are shown clearly.",
              fr: "Analyses IA : les longues réponses ne sont plus coupées au bout d'une minute, et les erreurs s'affichent clairement.",
              es: "Análisis con IA: las respuestas largas ya no se cortan al cabo de un minuto y los errores se muestran con claridad.",
              de: "KI-Analysen: Lange Antworten brechen nicht mehr nach einer Minute ab, und Fehler werden klar angezeigt.",
              it: "Analisi IA: le risposte lunghe non si interrompono più dopo un minuto e gli errori sono mostrati chiaramente.",
              pt: "Análises com IA: respostas longas não são mais cortadas após um minuto, e os erros aparecem com clareza.",
            },
          },
          {
            theme: "telemetry",
            text: {
              en: "Telemetry: opening an incomplete recording no longer closes the app.",
              fr: "Télémétrie : ouvrir un enregistrement incomplet ne ferme plus l'app.",
              es: "Telemetría: abrir una grabación incompleta ya no cierra la app.",
              de: "Telemetrie: Eine unvollständige Aufzeichnung schließt die App nicht mehr.",
              it: "Telemetria: aprire una registrazione incompleta non chiude più l'app.",
              pt: "Telemetria: abrir uma gravação incompleta não fecha mais o app.",
            },
          },
          {
            theme: "overlays",
            text: {
              en: "Overlays: no more in-game stutter after closing one.",
              fr: "Overlays : plus de saccades en jeu après en avoir fermé un.",
              es: "Overlays: se acabaron los tirones en el juego tras cerrar uno.",
              de: "Overlays: keine Ruckler im Spiel mehr, nachdem du eines geschlossen hast.",
              it: "Overlay: niente più scatti in gioco dopo averne chiuso uno.",
              pt: "Overlays: sem mais travadinhas no jogo depois de fechar um.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.0.4",
    date: "2026-09-01",
    dev: false,
    localized: true,
    sections: [
      {
        kind: "fixed",
        items: [
          {
            theme: "sessions",
            text: {
              en: "Records: the page opens again from a session, with no white screen.",
              fr: "Records : la page s'ouvre de nouveau depuis une session, sans écran blanc.",
              es: "Récords: la página vuelve a abrirse desde una sesión, sin pantalla en blanco.",
              de: "Rekorde: Die Seite öffnet sich wieder aus einer Session, ohne weißen Bildschirm.",
              it: "Record: la pagina si apre di nuovo da una sessione, senza schermata bianca.",
              pt: "Recordes: a página volta a abrir a partir de uma sessão, sem tela branca.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.0.3",
    date: "2026-08-24",
    dev: false,
    localized: true,
    headline: {
      en: "An AI coach that is easier to set up",
      fr: "Un coach IA plus simple à régler",
      es: "Un coach IA más fácil de configurar",
      de: "Ein KI-Coach, der leichter einzurichten ist",
      it: "Un coach IA più facile da configurare",
      pt: "Um coach IA mais fácil de configurar",
    },
    intro: {
      en: "Each AI provider has its own card, one button tests the whole chain, and recent models work.",
      fr: "Chaque fournisseur d'IA a sa carte, un bouton teste toute la chaîne, et les modèles récents fonctionnent.",
      es: "Cada proveedor de IA tiene su tarjeta, un botón prueba toda la cadena y los modelos recientes funcionan.",
      de: "Jeder KI-Anbieter hat seine Karte, ein Knopf testet die ganze Kette, und neue Modelle funktionieren.",
      it: "Ogni fornitore di IA ha la sua scheda, un pulsante prova tutta la catena e i modelli recenti funzionano.",
      pt: "Cada provedor de IA tem seu cartão, um botão testa toda a cadeia, e os modelos recentes funcionam.",
    },
    sections: [
      {
        kind: "added",
        items: [
          {
            featured: true,
            theme: "coach",
            text: {
              en: "AI providers: one card per provider, with its encrypted key, a status light and an up-to-date list of models.",
              fr: "Fournisseurs d'IA : une carte par fournisseur, avec sa clé chiffrée, un voyant d'état et la liste à jour de ses modèles.",
              es: "Proveedores de IA: una tarjeta por proveedor, con su clave cifrada, un indicador de estado y su lista de modelos al día.",
              de: "KI-Anbieter: eine Karte je Anbieter, mit verschlüsseltem Schlüssel, Statusanzeige und aktueller Modellliste.",
              it: "Fornitori di IA: una scheda per fornitore, con chiave cifrata, spia di stato ed elenco aggiornato dei modelli.",
              pt: "Provedores de IA: um cartão por provedor, com chave criptografada, indicador de estado e lista atualizada de modelos.",
            },
          },
          {
            theme: "coach",
            text: {
              en: "Test the AI: your engineer answers out loud, using your real statistics.",
              fr: "Tester l'IA : ton ingénieur te répond à la voix, à partir de tes vraies statistiques.",
              es: "Probar la IA: tu ingeniero te responde de viva voz con tus estadísticas reales.",
              de: "KI testen: Dein Ingenieur antwortet dir laut, mit deinen echten Statistiken.",
              it: "Prova l'IA: il tuo ingegnere ti risponde a voce, a partire dalle tue vere statistiche.",
              pt: "Testar a IA: seu engenheiro responde em voz alta, com suas estatísticas reais.",
            },
          },
          {
            theme: "coach",
            text: {
              en: "US Track Pass: video guides and braking points for Daytona and Laguna Seca.",
              fr: "US Track Pass : guides vidéo et repères de freinage pour Daytona et Laguna Seca.",
              es: "US Track Pass: guías en vídeo y referencias de frenada para Daytona y Laguna Seca.",
              de: "US Track Pass: Videoguides und Bremspunkte für Daytona und Laguna Seca.",
              it: "US Track Pass: guide video e riferimenti di frenata per Daytona e Laguna Seca.",
              pt: "US Track Pass: guias em vídeo e pontos de frenagem para Daytona e Laguna Seca.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            theme: "coach",
            text: {
              en: "Recent models: Google's and OpenAI's work again, with no empty answers.",
              fr: "Modèles récents : ceux de Google et d'OpenAI fonctionnent à nouveau, sans réponse vide.",
              es: "Modelos recientes: los de Google y OpenAI vuelven a funcionar, sin respuestas vacías.",
              de: "Neue Modelle: Die von Google und OpenAI funktionieren wieder, ohne leere Antworten.",
              it: "Modelli recenti: quelli di Google e OpenAI funzionano di nuovo, senza risposte vuote.",
              pt: "Modelos recentes: os do Google e da OpenAI voltaram a funcionar, sem respostas vazias.",
            },
          },
          {
            theme: "voice",
            text: {
              en: "Voice: positions, lap times, units and classes are pronounced correctly.",
              fr: "Voix : positions, temps au tour, unités et catégories sont prononcés correctement.",
              es: "Voz: posiciones, tiempos por vuelta, unidades y categorías se pronuncian bien.",
              de: "Stimme: Positionen, Rundenzeiten, Einheiten und Klassen werden richtig ausgesprochen.",
              it: "Voce: posizioni, tempi sul giro, unità e categorie sono pronunciati correttamente.",
              pt: "Voz: posições, tempos de volta, unidades e categorias são pronunciados corretamente.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.0.2",
    date: "2026-08-12",
    dev: false,
    localized: true,
    sections: [
      {
        kind: "improved",
        items: [
          {
            theme: "voice",
            text: {
              en: "Call volume: it starts at 100% and can go up to 200%.",
              fr: "Volume des annonces : il démarre à 100 % et peut monter à 200 %.",
              es: "Volumen de los avisos: empieza al 100 % y puede subir al 200 %.",
              de: "Lautstärke der Ansagen: startet bei 100 % und geht bis 200 %.",
              it: "Volume degli annunci: parte dal 100% e può salire al 200%.",
              pt: "Volume dos avisos: começa em 100% e pode ir até 200%.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            theme: "voice",
            text: {
              en: "Voice coach: no more black window over the game, and no stutter when it talks.",
              fr: "Coach vocal : plus de fenêtre noire par-dessus le jeu ni de saccades quand il parle.",
              es: "Coach de voz: se acabó la ventana negra sobre el juego y los tirones cuando habla.",
              de: "Sprachcoach: kein schwarzes Fenster mehr über dem Spiel und keine Ruckler, wenn er spricht.",
              it: "Coach vocale: niente più finestra nera sopra il gioco né scatti quando parla.",
              pt: "Coach por voz: sem janela preta sobre o jogo nem travadinhas quando ele fala.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.0.1",
    date: "2026-08-09",
    dev: false,
    localized: true,
    sections: [
      {
        kind: "improved",
        items: [
          {
            theme: "app",
            text: {
              en: "Installer: it offers to remove an old 0.9.x version if it finds one.",
              fr: "Installeur : il propose de supprimer une ancienne version 0.9.x s'il en trouve une.",
              es: "Instalador: propone eliminar una antigua versión 0.9.x si la encuentra.",
              de: "Installer: Er bietet an, eine alte Version 0.9.x zu entfernen, falls er eine findet.",
              it: "Installer: propone di rimuovere una vecchia versione 0.9.x se ne trova una.",
              pt: "Instalador: propõe remover uma versão antiga 0.9.x se encontrar uma.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "1.0.0",
    date: "2026-08-09",
    dev: false,
    localized: true,
    headline: {
      en: "First stable version",
      fr: "Première version stable",
      es: "Primera versión estable",
      de: "Erste stabile Version",
      it: "Prima versione stabile",
      pt: "Primeira versão estável",
    },
    intro: {
      en: "The app has been rebuilt from the ground up: native to Windows, fast and in four languages.",
      fr: "L'application a été entièrement reconstruite : native pour Windows, rapide et en quatre langues.",
      es: "La aplicación se ha reconstruido por completo: nativa para Windows, rápida y en cuatro idiomas.",
      de: "Die App wurde komplett neu gebaut: nativ für Windows, schnell und in vier Sprachen.",
      it: "L'applicazione è stata ricostruita da zero: nativa per Windows, veloce e in quattro lingue.",
      pt: "O aplicativo foi refeito por completo: nativo para Windows, rápido e em quatro idiomas.",
    },
    sections: [
      {
        kind: "added",
        items: [
          {
            featured: true,
            theme: "engineer",
            text: {
              en: "Race engineer: flags, fuel, tyres, damage and positions called out loud. Ask him questions, with no internet.",
              fr: "Ingénieur de course : drapeaux, carburant, pneus, dégâts et positions annoncés à la voix. Pose-lui tes questions, sans internet.",
              es: "Ingeniero de carrera: banderas, combustible, neumáticos, daños y posiciones por voz. Hazle preguntas, sin internet.",
              de: "Renningenieur: Flaggen, Sprit, Reifen, Schäden und Positionen per Stimme. Stell ihm Fragen, ohne Internet.",
              it: "Ingegnere di gara: bandiere, carburante, gomme, danni e posizioni annunciati a voce. Fagli domande, senza internet.",
              pt: "Engenheiro de corrida: bandeiras, combustível, pneus, danos e posições por voz. Faça perguntas, sem internet.",
            },
          },
          {
            featured: true,
            theme: "coach",
            text: {
              en: "AI Coach: a clear analysis of your race, and answers to your telemetry questions.",
              fr: "Coach IA : une analyse claire de ta course, et des réponses à tes questions sur ta télémétrie.",
              es: "Coach IA: un análisis claro de tu carrera y respuestas a tus preguntas sobre la telemetría.",
              de: "KI-Coach: eine klare Analyse deines Rennens und Antworten auf deine Fragen zur Telemetrie.",
              it: "Coach IA: un'analisi chiara della tua gara e risposte alle tue domande sulla telemetria.",
              pt: "Coach IA: uma análise clara da sua corrida e respostas às suas perguntas sobre a telemetria.",
            },
          },
          {
            featured: true,
            theme: "coach",
            text: {
              en: "Corner by corner: the coach compares each corner with your reference lap and tells you what to fix as you drive.",
              fr: "Virage par virage : le coach compare chaque virage à ton tour de référence et te dit quoi corriger, en roulant.",
              es: "Curva a curva: el coach compara cada curva con tu vuelta de referencia y te dice qué corregir mientras ruedas.",
              de: "Kurve für Kurve: Der Coach vergleicht jede Kurve mit deiner Referenzrunde und sagt dir beim Fahren, was du ändern solltest.",
              it: "Curva per curva: il coach confronta ogni curva con il tuo giro di riferimento e ti dice cosa correggere mentre guidi.",
              pt: "Curva a curva: o coach compara cada curva com sua volta de referência e diz o que corrigir enquanto você pilota.",
            },
          },
          {
            featured: true,
            theme: "telemetry",
            text: {
              en: "Telemetry: compare two laps, and see your best theoretical lap and where you gain or lose time.",
              fr: "Télémétrie : compare deux tours, vois ton meilleur tour théorique et où tu gagnes ou perds du temps.",
              es: "Telemetría: compara dos vueltas y mira tu mejor vuelta teórica y dónde ganas o pierdes tiempo.",
              de: "Telemetrie: Vergleiche zwei Runden und sieh deine beste theoretische Runde und wo du Zeit gewinnst oder verlierst.",
              it: "Telemetria: confronta due giri, vedi il tuo miglior giro teorico e dove guadagni o perdi tempo.",
              pt: "Telemetria: compare duas voltas, veja sua melhor volta teórica e onde você ganha ou perde tempo.",
            },
          },
          {
            featured: true,
            theme: "overlays",
            text: {
              en: "Overlays: more than twenty widgets to show over the game, placed and set up the way you want.",
              fr: "Overlays : plus de vingt widgets à afficher par-dessus le jeu, à placer et à régler comme tu veux.",
              es: "Overlays: más de veinte widgets sobre el juego, que colocas y ajustas como quieras.",
              de: "Overlays: über zwanzig Widgets über dem Spiel, frei platzierbar und einstellbar.",
              it: "Overlay: oltre venti widget da mostrare sopra il gioco, da posizionare e regolare come vuoi.",
              pt: "Overlays: mais de vinte widgets sobre o jogo, para posicionar e ajustar como quiser.",
            },
          },
          {
            theme: "setups",
            text: {
              en: "Garage: a complete setup editor, with duplication, export and comparison.",
              fr: "Garage : un éditeur de setups complet, avec duplication, export et comparaison.",
              es: "Garaje: un editor de setups completo, con duplicado, exportación y comparación.",
              de: "Garage: ein vollständiger Setup-Editor mit Duplizieren, Export und Vergleich.",
              it: "Garage: un editor di setup completo, con duplicazione, esportazione e confronto.",
              pt: "Garagem: um editor de setups completo, com duplicação, exportação e comparação.",
            },
          },
          {
            theme: "sessions",
            text: {
              en: "Sessions and Records: all your races to filter and sort, with results, laps, stops, incidents and progress.",
              fr: "Sessions et Records : toutes tes courses à filtrer et trier, avec résultats, tours, arrêts, incidents et progression.",
              es: "Sesiones y Récords: todas tus carreras para filtrar y ordenar, con resultados, vueltas, paradas, incidentes y progresión.",
              de: "Sessions und Rekorde: alle deine Rennen zum Filtern und Sortieren, mit Ergebnissen, Runden, Stopps, Vorfällen und Fortschritt.",
              it: "Sessioni e Record: tutte le tue gare da filtrare e ordinare, con risultati, giri, soste, incidenti e progressi.",
              pt: "Sessões e Recordes: todas as suas corridas para filtrar e ordenar, com resultados, voltas, paradas, incidentes e progresso.",
            },
          },
          {
            theme: "sessions",
            text: {
              en: "Live: full standings, telemetry and track map in real time.",
              fr: "Live : classement complet, télémétrie et carte du circuit en temps réel.",
              es: "Live: clasificación completa, telemetría y mapa del circuito en tiempo real.",
              de: "Live: vollständige Rangliste, Telemetrie und Streckenkarte in Echtzeit.",
              it: "Live: classifica completa, telemetria e mappa del circuito in tempo reale.",
              pt: "Live: classificação completa, telemetria e mapa da pista em tempo real.",
            },
          },
          {
            featured: true,
            theme: "sessions",
            text: {
              en: "References: OhneSpeed times for each track and class, with your own level on each.",
              fr: "Références : les temps OhneSpeed par circuit et catégorie, avec ton niveau sur chacun.",
              es: "Referencias: los tiempos OhneSpeed por circuito y categoría, con tu nivel en cada uno.",
              de: "Referenzen: OhneSpeed-Zeiten je Strecke und Klasse, mit deiner Stufe auf jeder.",
              it: "Riferimenti: i tempi OhneSpeed per circuito e categoria, con il tuo livello su ognuno.",
              pt: "Referências: os tempos OhneSpeed por pista e categoria, com seu nível em cada uma.",
            },
          },
          {
            theme: "app",
            text: {
              en: "Getting started: guided tour, built-in help and menus you can hide if you don't use them.",
              fr: "Prise en main : visite guidée, aide intégrée et menus à masquer si tu ne t'en sers pas.",
              es: "Primeros pasos: visita guiada, ayuda integrada y menús que puedes ocultar si no los usas.",
              de: "Einstieg: geführte Tour, eingebaute Hilfe und Menüs, die du ausblenden kannst, wenn du sie nicht nutzt.",
              it: "Primi passi: visita guidata, aiuto integrato e menu da nascondere se non li usi.",
              pt: "Primeiros passos: tour guiado, ajuda integrada e menus que você pode ocultar se não usar.",
            },
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            theme: "app",
            text: {
              en: "Much faster start: only new or changed results are read.",
              fr: "Démarrage bien plus rapide : seuls les résultats nouveaux ou modifiés sont lus.",
              es: "Arranque mucho más rápido: solo se leen los resultados nuevos o modificados.",
              de: "Viel schnellerer Start: Nur neue oder geänderte Ergebnisse werden gelesen.",
              it: "Avvio molto più rapido: si leggono solo i risultati nuovi o modificati.",
              pt: "Início bem mais rápido: só os resultados novos ou alterados são lidos.",
            },
          },
        ],
      },
    ],
  },
  {
    version: "0.9.5",
    date: "2026-04-11",
    sections: [
      {
        kind: "added",
        items: [
          "SQLite cache — sessions load faster; only new or modified files are re-parsed on each start.",
          "Personal Records page — click the icon on any best-lap row to view the full progression history for a track / car combo, with an interactive chart.",
          "Dynamic Steam path detection — the configuration page now suggests your LMU results folder automatically.",
          "Live telemetry — circuit layout on the live page is now drawn from real car positions during a session.",
          "In-app changelog — version history readable directly from the app (Configuration → Release Notes).",
        ],
      },
      {
        kind: "improved",
        items: [
          "Update checker — version check result is cached for 1 hour; no more repeated requests on every page load.",
          "Responsive layout — the configuration page is fully usable on narrow screens.",
        ],
      },
      {
        kind: "fixed",
        items: [
          "Lamborghini Huracan steering wheel image was never displayed.",
          "Several translation keys were silently duplicated, causing some labels to show the wrong text.",
        ],
      },
    ],
  },
  {
    version: "0.9.4",
    date: "2026-04-02",
    sections: [
      {
        kind: "added",
        items: [
          "Automatic update checker — notifies and links to the latest release on GitHub / Overtake.gg.",
          "Car brand logos: Genesis GMR-001, Duqueine D09 P3.",
          "Circuit flags: Barcelona-Catalunya.",
          "Circuit layouts: Paul Ricard, Silverstone.",
          "Automatic update download & install from the in-app update page.",
          "System tray icon — right-click menu to open the app, access config, check for updates or quit.",
          "Launcher auto-start at Windows boot (InnoSetup option).",
          "Multi-language installer (FR / EN / ES / DE).",
          "First-launch redirect — automatically opens the configuration page on fresh install.",
        ],
      },
      {
        kind: "improved",
        items: [
          "Single source of truth for version number (version.txt).",
          "InnoSetup script: AppId, support URLs, installer icon.",
        ],
      },
    ],
  },
  {
    version: "0.9.3",
    date: "2025-09-23",
    sections: [
      {
        kind: "added",
        items: [
          "GTE class table.",
          "Race car summary.",
          "LMP3 support *(thanks @Antotitus22)*.",
          "LMP2 ELMS support *(thanks @Antotitus22)*.",
          "Driver comparison — overlay lap time curves for any two drivers.",
          "Game version display.",
        ],
      },
      {
        kind: "fixed",
        items: [
          "My Laps lap display bug.",
          "Finish position display bug in best laps table.",
        ],
      },
      {
        kind: "changed",
        items: [
          "Graphics improvements, code cleanup, translation fixes.",
        ],
      },
    ],
  },
  {
    version: "0.9.2",
    date: "",
    sections: [
      {
        kind: "fixed",
        items: [
          "Update checker not working.",
        ],
      },
    ],
  },
  {
    version: "0.9.1",
    date: "",
    sections: [
      {
        kind: "added",
        items: [
          "Automatic update availability check.",
          "Automatic refresh after update.",
        ],
      },
    ],
  },
  {
    version: "0.9",
    date: "",
    sections: [
      {
        kind: "added",
        items: [
          "Dark theme.",
          "Circuit layout support *(thanks @Tontonjp)*.",
          "New config.json system with driver name suggestion and log path detection.",
          "GTE class colour *(thanks @h55d)*.",
        ],
      },
      {
        kind: "changed",
        items: [
          "CSS colours for best sectors and optimal time — improved readability.",
          "CSS hover colours preserved.",
          "Purge session system reworked.",
        ],
      },
    ],
  },
  {
    version: "0.8",
    date: "",
    sections: [
      {
        kind: "fixed",
        items: [
          "Spa sector 2 times (missing minutes).",
          "German translation *(thanks @Texas-Edelweis)*.",
        ],
      },
    ],
  },
  {
    version: "0.7",
    date: "",
    sections: [
      {
        kind: "added",
        items: [
          "Strategy tab (tyres & fuel).",
          "Fuel at start / finish in race details ranking.",
          "Filters on the details table (sectors, V-max...).",
        ],
      },
      {
        kind: "changed",
        items: [
          "Best times ranking *(thanks @astroremucho)*.",
        ],
      },
    ],
  },
  {
    version: "0.6",
    date: "",
    sections: [
      {
        kind: "added",
        items: [
          "Class-based ranking for multi-class races.",
          "Class ranking column and class display in details.",
          "Long session support *(thanks @Botmeister)*.",
          "Incident types table.",
          "Car brand logos.",
        ],
      },
      {
        kind: "fixed",
        items: [
          "Invalid lap when a sector is missing *(thanks @Botmeister)*.",
        ],
      },
      {
        kind: "changed",
        items: [
          "Authorized Vehicles field value by class type.",
          "Session ranking order *(thanks @Botmeister)*.",
          "CSS updates.",
        ],
      },
    ],
  },
  {
    version: "0.5",
    date: "",
    sections: [
      {
        kind: "added",
        items: [
          "Gap to leader in details tables.",
          "Finishing position in best laps table on details page.",
          "V-max in race results table.",
          "Race date on details page.",
          "Gear icon link to configuration page.",
          "Button to purge sessions without lap times.",
          "Button to delete the cache file in %APPDATA% (bug recovery).",
          "Chat tab in race details.",
          "My Laps button on Race Details tab *(thanks @pcFiNCH85)*.",
        ],
      },
      {
        kind: "changed",
        items: [
          "Header CSS *(thanks @Botmeister)*.",
          "Translations updated.",
        ],
      },
    ],
  },
  {
    version: "0.4",
    date: "",
    sections: [
      {
        kind: "added",
        items: [
          "Online / offline filter.",
          "Filter on details page to quickly find your name in race laps.",
        ],
      },
    ],
  },
  {
    version: "0.3",
    date: "",
    sections: [
      {
        kind: "added",
        items: [
          "Filter to display only best times since LMU v1 *(thanks @Pillot69)*.",
          "Peugeot 9x8: differentiated 2023 vs 2024/25 variants *(thanks @Pillot69)*.",
        ],
      },
      {
        kind: "fixed",
        items: [
          "Cache not displaying new sessions.",
        ],
      },
    ],
  },
  {
    version: "0.2",
    date: "",
    sections: [
      {
        kind: "fixed",
        items: [
          "Configuration not saving the log path.",
        ],
      },
    ],
  },
];

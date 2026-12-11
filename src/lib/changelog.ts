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
    version: "1.0.11",
    date: "2026-12-08",
    dev: true,
    localized: true,
    sections: [
      {
        kind: "added",
        items: [
          {
            en: "Engineer advice without AI: ask “can I push?”, “is my pace good?” or “can I extend the stint?” and get an answer worked out from your fuel, tyres, rivals and class pace.",
            fr: "Conseils de l'ingénieur sans IA : demande « je peux pousser ? », « mon rythme est bon ? » ou « je peux allonger le relais ? » et il répond d'après ton essence, tes pneus, tes rivaux et le rythme de ta classe.",
            es: "Consejos del ingeniero sin IA: pregunta «¿puedo apretar?», «¿mi ritmo es bueno?» o «¿puedo alargar el stint?» y responde según tu combustible, tus neumáticos, tus rivales y el ritmo de tu clase.",
            de: "Renningenieur-Ratschläge ohne KI: Frag „Kann ich pushen?“, „Ist mein Tempo gut?“ oder „Kann ich den Stint verlängern?“ und er antwortet anhand von Sprit, Reifen, Gegnern und dem Tempo deiner Klasse.",
            it: "Consigli dell'ingegnere senza IA: chiedi «posso spingere?», «il mio passo è buono?» o «posso allungare lo stint?» e risponde in base a benzina, gomme, rivali e passo della tua classe.",
            pt: "Conselhos do engenheiro sem IA: pergunte «posso acelerar?», «meu ritmo está bom?» ou «posso esticar o stint?» e ele responde com base no combustível, nos pneus, nos rivais e no ritmo da sua classe.",
          },
          {
            en: "Portuguese (Brazil): the app, the engineer's radio and the website now speak Portuguese, with three Piper voices.",
            fr: "Portugais (Brésil) : l'app, la radio de l'ingénieur et le site parlent désormais portugais, avec trois voix Piper.",
            es: "Portugués (Brasil): la app, la radio del ingeniero y la web ya hablan portugués, con tres voces Piper.",
            de: "Portugiesisch (Brasilien): App, Funk des Ingenieurs und Website sprechen jetzt Portugiesisch, mit drei Piper-Stimmen.",
            it: "Portoghese (Brasile): l'app, la radio dell'ingegnere e il sito ora parlano portoghese, con tre voci Piper.",
            pt: "Português (Brasil): o app, o rádio do engenheiro e o site agora falam português, com três vozes Piper.",
          },
          {
            en: "Portuguese (Portugal): new language in the app, with its own texts, a European Portuguese engineer and the Piper voice Tugão.",
            fr: "Portugais (Portugal) : nouvelle langue de l'app, avec ses propres textes, un ingénieur qui parle portugais européen et la voix Piper Tugão.",
            es: "Portugués (Portugal): nuevo idioma de la app, con sus propios textos, un ingeniero que habla portugués europeo y la voz Piper Tugão.",
            de: "Portugiesisch (Portugal): neue Sprache der App, mit eigenen Texten, einem Ingenieur auf europäischem Portugiesisch und der Piper-Stimme Tugão.",
            it: "Portoghese (Portogallo): nuova lingua dell'app, con testi propri, un ingegnere che parla portoghese europeo e la voce Piper Tugão.",
            pt: "Português (Portugal): nova língua da app, com textos próprios, um engenheiro que fala português europeu e a voz Piper Tugão.",
          },
          {
            en: "Piper voice: it speaks again in every language when an antivirus stops it from writing its sound files.",
            fr: "Voix Piper : elle parle de nouveau dans toutes les langues quand un antivirus l'empêche d'écrire ses fichiers son.",
            es: "Voz Piper: vuelve a hablar en todos los idiomas cuando un antivirus le impide escribir sus archivos de sonido.",
            de: "Piper-Stimme: Sie spricht wieder in allen Sprachen, wenn ein Virenschutz das Schreiben ihrer Audiodateien verhindert.",
            it: "Voce Piper: torna a parlare in tutte le lingue quando un antivirus le impedisce di scrivere i file audio.",
            pt: "Voz Piper: volta a falar em todas as línguas quando um antivírus a impede de gravar os arquivos de som.",
          },
          {
            en: "Piper voice: one voice per language, downloaded automatically when missing. Italian now has a male voice, and Portuguese from Portugal its own (Tugão).",
            fr: "Voix Piper : une seule voix par langue, téléchargée d'office si elle manque. L'italien a maintenant une voix d'homme, et le portugais du Portugal la sienne (Tugão).",
            es: "Voz Piper: una sola voz por idioma, descargada automáticamente si falta. El italiano tiene ahora una voz masculina y el portugués de Portugal la suya (Tugão).",
            de: "Piper-Stimme: eine Stimme pro Sprache, automatisch heruntergeladen, wenn sie fehlt. Italienisch hat jetzt eine Männerstimme, Portugiesisch aus Portugal eine eigene (Tugão).",
            it: "Voce Piper: una sola voce per lingua, scaricata automaticamente se manca. L'italiano ha ora una voce maschile e il portoghese del Portogallo la sua (Tugão).",
            pt: "Voz Piper: uma só voz por língua, baixada automaticamente se faltar. O italiano agora tem voz masculina, e o português de Portugal a sua (Tugão).",
          },
          {
            en: "Derek voice in Portuguese: the natural voice is Felipe in Brazilian Portuguese and Tiago in European Portuguese, already speaking on the first-launch screens without any download.",
            fr: "Voix Derek en portugais : la voix naturelle est Felipe en portugais du Brésil et Tiago en portugais du Portugal, qui parlent dès les écrans du premier lancement, sans rien télécharger.",
            es: "Voz Derek en portugués: la voz natural es Felipe en portugués de Brasil y Tiago en portugués de Portugal, que ya hablan en las pantallas del primer inicio sin descargar nada.",
            de: "Derek-Stimme auf Portugiesisch: Die natürliche Stimme ist Felipe auf brasilianischem und Tiago auf europäischem Portugiesisch, die schon beim ersten Start ohne Download sprechen.",
            it: "Voce Derek in portoghese: la voce naturale è Felipe in portoghese brasiliano e Tiago in portoghese europeo, che parlano già nelle schermate del primo avvio senza scaricare nulla.",
            pt: "Voz Derek em português: a voz natural é o Felipe em português do Brasil e o Tiago em português de Portugal, que já falam nas telas do primeiro início sem baixar nada.",
          },
          {
            en: "Guided tour: a little race driver now presents each step next to the bubble, and talks while the voice reads.",
            fr: "Visite guidée : un petit pilote présente chaque étape à côté de la bulle, et parle pendant que la voix lit.",
            es: "Visita guiada: un pequeño piloto presenta cada paso junto a la burbuja y habla mientras la voz lee.",
            de: "Geführte Tour: Ein kleiner Rennfahrer stellt jeden Schritt neben der Sprechblase vor und spricht, während die Stimme vorliest.",
            it: "Visita guidata: un piccolo pilota presenta ogni passo accanto al fumetto e parla mentre la voce legge.",
          },
          {
            en: "Radio: many more ways of saying things, up to 8 for the most frequent calls, in all 5 languages. With the Derek voice, only the ones it knows are used.",
            fr: "Radio : beaucoup plus de formulations, jusqu'à 8 pour les annonces les plus fréquentes, dans les 5 langues. Avec la voix Derek, seules celles qu'elle connaît sont dites.",
            es: "Radio: muchas más formas de decir las cosas, hasta 8 para los avisos más frecuentes, en los 5 idiomas. Con la voz Derek, solo se usan las que conoce.",
            de: "Funk: viel mehr Formulierungen, bis zu 8 für die häufigsten Ansagen, in allen 5 Sprachen. Mit der Derek-Stimme nur die, die sie kennt.",
            it: "Radio: molte più formulazioni, fino a 8 per gli annunci più frequenti, in tutte e 5 le lingue. Con la voce Derek, solo quelle che conosce.",
            pt: "Rádio: muito mais formas de dizer as coisas, até 8 para os avisos mais frequentes. Com a voz Derek, só as que ela conhece.",
          },
          {
            en: "Track welcome: the engineer tells you how far your record is from the community's best time in your class.",
            fr: "Accueil au circuit : l'ingénieur dit à combien ton record est du meilleur temps de la communauté dans ta classe.",
            es: "Bienvenida al circuito: el ingeniero te dice a cuánto está tu récord del mejor tiempo de la comunidad en tu clase.",
            de: "Begrüßung an der Strecke: Der Ingenieur sagt, wie weit dein Rekord von der besten Community-Zeit deiner Klasse entfernt ist.",
            it: "Benvenuto al circuito: l'ingegnere ti dice a quanto è il tuo record dal miglior tempo della community nella tua classe.",
            pt: "Boas-vindas à pista: o engenheiro diz a quanto o seu recorde está do melhor tempo da comunidade na sua classe.",
          },
          {
            en: "Live timing without the memory plugin: when it is not installed, the app now reads LMU's own shared memory (session, standings, telemetry). The game's message centre and track rules still need the plugin.",
            fr: "Direct sans le plugin mémoire : quand il n'est pas installé, l'app lit désormais la mémoire partagée native de LMU (séance, classement, télémétrie). Les messages du jeu et les règles de piste restent liés au plugin.",
            es: "Directo sin el plugin de memoria: si no está instalado, la app lee ahora la memoria compartida nativa de LMU (sesión, clasificación, telemetría). El centro de mensajes del juego y las reglas de pista siguen necesitando el plugin.",
            de: "Live ohne Speicher-Plugin: Ist es nicht installiert, liest die App jetzt LMUs eigenen Shared Memory (Session, Wertung, Telemetrie). Die Meldungszentrale des Spiels und die Streckenregeln brauchen weiterhin das Plugin.",
            it: "Diretta senza il plugin di memoria: se non è installato, l'app legge ora la memoria condivisa nativa di LMU (sessione, classifica, telemetria). Il centro messaggi del gioco e le regole di pista richiedono ancora il plugin.",
          },
          {
            en: "Plugin guide: “Enable the plugin” (writes the activation into the game's file, game closed, with a backup) and “Open the folder”. On the Live page, a banner warns when live timing reads LMU's native memory without the plugin: the game's messages and pit speed limit are not announced.",
            fr: "Guide du plugin : « Activer le plugin » (écrit l'activation dans le fichier du jeu, jeu fermé, avec sauvegarde) et « Ouvrir le dossier ». Sur la page Live, un bandeau prévient quand le direct lit la mémoire native sans plugin : les messages du jeu et la vitesse des stands ne sont pas annoncés.",
            es: "Guía del plugin: «Activar el plugin» (escribe la activación en el archivo del juego, con el juego cerrado y una copia de seguridad) y «Abrir la carpeta». En la página Directo, un aviso avisa cuando el directo lee la memoria nativa sin plugin: los mensajes del juego y el límite del pit no se anuncian.",
            de: "Plugin-Anleitung: „Plugin aktivieren“ (schreibt die Aktivierung bei geschlossenem Spiel in die Spieldatei, mit Sicherung) und „Ordner öffnen“. Auf der Live-Seite warnt ein Banner, wenn der Live-View den nativen Speicher ohne Plugin liest: Meldungen des Spiels und Boxengassen-Tempolimit werden nicht angesagt.",
            it: "Guida del plugin: «Attiva il plugin» (scrive l'attivazione nel file del gioco, a gioco chiuso e con backup) e «Apri la cartella». Nella pagina Diretta, un avviso segnala quando la diretta legge la memoria nativa senza plugin: i messaggi del gioco e il limite ai box non vengono annunciati.",
          },
          {
            en: "Plugin guide: the real state is shown (DLL installed or not, activation on or off) and refreshes after each button, so you see immediately whether it worked and that the game must be restarted.",
            fr: "Guide du plugin : l'état réel s'affiche (DLL installée ou non, activation activée ou non) et se met à jour après chaque bouton — on voit tout de suite si ça a marché, et qu'il faut relancer le jeu.",
            es: "Guía del plugin: se muestra el estado real (DLL instalada o no, activación activada o no) y se actualiza tras cada botón, para ver al instante si funcionó y que hay que reiniciar el juego.",
            de: "Plugin-Anleitung: Der echte Zustand wird angezeigt (DLL installiert oder nicht, Aktivierung an oder aus) und aktualisiert sich nach jedem Knopf — man sieht sofort, ob es geklappt hat und dass das Spiel neu gestartet werden muss.",
            it: "Guida del plugin: viene mostrato lo stato reale (DLL installata o no, attivazione attiva o no) e si aggiorna dopo ogni pulsante, così si vede subito se ha funzionato e che il gioco va riavviato.",
          },
          {
            en: "Overlays: click ⚙ on a widget in Edit mode to change its settings right there, without going back to the app. The panel always opens where you can see it.",
            fr: "Overlays : en Mode Édition, le ⚙ d'un widget ouvre ses réglages directement sur l'écran, sans revenir dans l'app. Le panneau s'ouvre toujours là où il reste visible.",
            es: "Overlays: en el modo Edición, el ⚙ de un widget abre sus ajustes directamente en pantalla, sin volver a la app. El panel siempre se abre donde se ve.",
            de: "Overlays: Im Bearbeitungsmodus öffnet das ⚙ eines Widgets seine Einstellungen direkt auf dem Bildschirm, ohne zurück in die App. Das Fenster öffnet sich immer dort, wo es sichtbar bleibt.",
            it: "Overlay: in modalità Modifica, il ⚙ di un widget apre le sue impostazioni direttamente sullo schermo, senza tornare nell'app. Il pannello si apre sempre dove resta visibile.",
          },
          {
            en: "Wake word: say the word on its own and the engineer answers “I'm listening” (a different phrase each time) before you ask your question.",
            fr: "Mot déclencheur : dit seul, l'ingénieur répond « je t'écoute » (une phrase différente à chaque fois) avant que tu poses ta question.",
            es: "Palabra de activación: dicha sola, el ingeniero responde «te escucho» (una frase distinta cada vez) antes de que hagas tu pregunta.",
            de: "Aktivierungswort: allein gesagt, antwortet der Ingenieur „Ich höre“ (jedes Mal ein anderer Satz), bevor du deine Frage stellst.",
            it: "Parola di attivazione: detta da sola, l'ingegnere risponde «ti ascolto» (una frase diversa ogni volta) prima che tu faccia la domanda.",
          },
          {
            en: "Settings overview: the lines under each card (tools, tablets, voices) are aligned left, without a frame.",
            fr: "Configuration, vue d'ensemble : les lignes sous chaque carte (outils, tablettes, voix) sont alignées à gauche, sans cadre.",
            es: "Ajustes, vista general: las líneas bajo cada tarjeta (herramientas, tabletas, voces) quedan alineadas a la izquierda, sin marco.",
            de: "Einstellungen, Übersicht: Die Zeilen unter jeder Karte (Tools, Tablets, Stimmen) sind linksbündig und ohne Rahmen.",
            it: "Impostazioni, panoramica: le righe sotto ogni scheda (strumenti, tablet, voci) sono allineate a sinistra, senza cornice.",
          },
          {
            en: "Settings: the “Race engineer” section is now called “Engineer / spotter”.",
            fr: "Configuration : la rubrique « Ingénieur radio » s'appelle désormais « Ingénieur / spotter ».",
            es: "Ajustes: la sección «Ingeniero de radio» ahora se llama «Ingeniero / spotter».",
            de: "Einstellungen: Der Bereich „Renningenieur“ heißt jetzt „Ingenieur / Spotter“.",
            it: "Impostazioni: la sezione «Ingegnere radio» ora si chiama «Ingegnere / spotter».",
          },
          {
            en: "Website: pages opened from the app now use your app theme for as long as the tab stays open. The light/dark button returns to the site's own colours.",
            fr: "Site web : les pages ouvertes depuis l'app prennent ton thème de l'app tant que l'onglet reste ouvert. Le bouton clair/sombre revient aux couleurs du site.",
            es: "Sitio web: las páginas abiertas desde la app usan tu tema de la app mientras la pestaña siga abierta. El botón claro/oscuro vuelve a los colores del sitio.",
            de: "Website: Aus der App geöffnete Seiten übernehmen dein App-Design, solange der Tab offen bleibt. Der Hell/Dunkel-Knopf kehrt zu den Farben der Website zurück.",
            it: "Sito web: le pagine aperte dall'app usano il tuo tema dell'app finché la scheda resta aperta. Il pulsante chiaro/scuro torna ai colori del sito.",
          },
          {
            en: "Website: the Leaderboards banner now counts the game's circuits and their layouts separately (20 circuits, 38 layouts), without modded tracks.",
            fr: "Site web : le bandeau des Classements compte à part les circuits du jeu et leurs tracés (20 circuits, 38 tracés), sans les circuits de mods.",
            es: "Sitio web: el encabezado de Clasificaciones cuenta por separado los circuitos del juego y sus trazados (20 circuitos, 38 trazados), sin circuitos de mods.",
            de: "Website: Das Banner der Ranglisten zählt die Strecken des Spiels und ihre Varianten getrennt (20 Strecken, 38 Varianten), ohne Mod-Strecken.",
            it: "Sito web: l'intestazione delle Classifiche conta a parte i circuiti del gioco e i loro tracciati (20 circuiti, 38 tracciati), senza i circuiti mod.",
          },
          {
            en: "Website: a Setups page is now in the menu. Setup sharing between drivers is coming soon; the page fills up with the first published setups.",
            fr: "Site web : une page Setups rejoint le menu. Le partage de setups entre pilotes arrive bientôt ; la page se remplira avec les premiers setups publiés.",
            es: "Sitio web: una página Setups llega al menú. Compartir setups entre pilotos llega pronto; la página se llenará con los primeros setups publicados.",
            de: "Website: Eine Seite „Setups“ ist jetzt im Menü. Setups unter Fahrern teilen kommt bald; die Seite füllt sich mit den ersten veröffentlichten Setups.",
            it: "Sito web: una pagina Setup entra nel menu. La condivisione dei setup tra piloti arriva presto; la pagina si riempirà con i primi setup pubblicati.",
            pt: "Site: uma página Setups entra no menu. O compartilhamento de setups entre pilotos chega em breve; a página será preenchida com os primeiros setups publicados.",
          },
          {
            en: "Pit stop by voice: change one side or chosen wheels (“left side”, “front right”), add or remove wing, close or open the radiator cover and brake ducts, and set the fuel ratio (“the recommended ratio”).",
            fr: "Arrêt au stand à la voix : changer un côté ou des roues précises (« côté gauche », « avant droit »), ajouter ou enlever de l'aileron, fermer ou ouvrir la grille et les écopes de freins, et régler le ratio d'essence (« le ratio conseillé »).",
            es: "Parada en boxes por voz: cambia un lado o ruedas concretas («lado izquierdo», «delantero derecho»), pon o quita alerón, cierra o abre la tapa del radiador y los conductos de freno, y ajusta el ratio de combustible («el ratio recomendado»).",
            de: "Boxenstopp per Sprache: eine Seite oder einzelne Räder wechseln („linke Seite“, „vorne rechts“), mehr oder weniger Flügel, Kühlerabdeckung und Bremsbelüftung zu oder auf, und das Kraftstoffverhältnis einstellen („das empfohlene Verhältnis“).",
            it: "Sosta ai box a voce: cambia un lato o ruote precise («lato sinistro», «anteriore destra»), aggiungi o togli alettone, chiudi o apri la copertura del radiatore e le prese dei freni, e imposta il rapporto carburante («il rapporto consigliato»).",
          },
          {
            en: "Strategy: choose the tyres of each stop (four, none, front, rear, left or right side), with a button to change one side per stop. Say “set the next stop” and the race engineer prepares it from your plan.",
            fr: "Stratégie : choisis les pneus de chaque arrêt (quatre, aucun, avant, arrière, côté gauche ou droit), avec un bouton pour changer un côté par arrêt. Dis « prépare le prochain arrêt » et l'ingénieur le règle d'après ton plan.",
            es: "Estrategia: elige los neumáticos de cada parada (cuatro, ninguno, delante, detrás, lado izquierdo o derecho), con un botón para cambiar un lado por parada. Di «prepara la próxima parada» y el ingeniero la ajusta según tu plan.",
            de: "Strategie: Wähle die Reifen jedes Stopps (vier, keine, vorne, hinten, linke oder rechte Seite), mit einer Schaltfläche für eine Seite pro Stopp. Sag „nächsten Stopp vorbereiten“ und der Renningenieur stellt ihn nach deinem Plan ein.",
            it: "Strategia: scegli le gomme di ogni sosta (quattro, nessuna, anteriori, posteriori, lato sinistro o destro), con un pulsante per cambiare un lato a ogni sosta. Di' «prepara la prossima sosta» e l'ingegnere la imposta secondo il tuo piano.",
          },
          {
            en: "Pit stop by voice: the race engineer now always reads your order back and only sets it after your “yes”. The “Read the order back” option is gone.",
            fr: "Arrêt au stand à la voix : l'ingénieur relit toujours ton ordre et ne le règle qu'après ton « oui ». L'option « Relire l'ordre » disparaît.",
            es: "Parada en boxes por voz: el ingeniero siempre repite tu orden y solo la ajusta después de tu «sí». La opción «Repetir la orden» desaparece.",
            de: "Boxenstopp per Sprache: Der Renningenieur wiederholt deinen Befehl jetzt immer und stellt ihn erst nach deinem „Ja“ ein. Die Option „Befehl wiederholen“ entfällt.",
            it: "Sosta ai box a voce: l'ingegnere ripete sempre il tuo ordine e lo imposta solo dopo il tuo «sì». L'opzione «Rileggi l'ordine» sparisce.",
          },
          {
            en: "Pit stop by voice: “change the front tyres” / “rear tyres” is understood in more forms (“the two front tyres”, “wets at the front”…).",
            fr: "Arrêt au stand à la voix : « les deux pneus de devant », « les pneus de derrière », « des pluies devant » sont compris.",
            es: "Parada en boxes por voz: se entiende mejor pedir solo los neumáticos delanteros o traseros.",
            de: "Boxenstopp per Sprache: Nur vordere oder hintere Reifen zu verlangen wird besser verstanden.",
            it: "Sosta ai box a voce: chiedere solo le gomme anteriori o posteriori viene capito meglio.",
          },
          {
            en: "Pit stop by voice: the engineer no longer reads out an estimated stop time, and says the tyres in plain words (“new wet tyres” instead of the game's “New Wet”).",
            fr: "Arrêt au stand à la voix : l'ingénieur ne lit plus de durée d'arrêt estimée, et dit la gomme en français (« des pneus pluie neufs », « des pneus tendres usés ») au lieu de « Neuf Mouillé ».",
            es: "Parada en boxes por voz: el ingeniero ya no lee una duración estimada de la parada y nombra los neumáticos con palabras normales («neumáticos de lluvia nuevos» en vez de «Nuevos de lluvia»).",
            de: "Boxenstopp per Sprache: Der Ingenieur nennt keine geschätzte Standzeit mehr und sagt die Reifen in normalen Worten („neue Regenreifen“ statt „Neue Regenreifen“).",
            it: "Sosta ai box a voce: l'ingegnere non legge più una durata stimata della sosta e nomina le gomme con parole normali («gomme da pioggia nuove» invece di «Nuove da pioggia»).",
          },
          {
            en: "Prepared voice: pit stop read-backs and confirmations (“I'll set new wet tyres. Say yes to confirm”) can now be spoken in the prepared voice, with the next voice pack update.",
            fr: "Voix préparée : la relecture et la confirmation des ordres du stand (« Je mets des pneus pluie neufs. Dis oui pour confirmer ») pourront être dites avec la voix préparée, dès la prochaine mise à jour du paquet de voix.",
            es: "Voz preparada: la relectura y la confirmación de las órdenes de boxes («Pongo neumáticos de lluvia nuevos. Di sí para confirmar») podrán decirse con la voz preparada, con la próxima actualización del paquete de voz.",
            de: "Vorbereitete Stimme: Rücklesen und Bestätigen der Boxenbefehle („Ich stelle neue Regenreifen ein. Sag ja zum Bestätigen“) können mit dem nächsten Sprachpaket in der vorbereiteten Stimme gesprochen werden.",
            it: "Voce preparata: la rilettura e la conferma degli ordini ai box («Imposto gomme da pioggia nuove. Di' sì per confermare») potranno essere dette con la voce preparata, dal prossimo aggiornamento del pacchetto voce.",
          },
          {
            en: "Track welcome and race debrief: lap records are read to the thousandth, as on screen (1:33.922 instead of 1:33.9).",
            fr: "Accueil au circuit et bilan de course : les records sont dits au millième, comme à l'écran (1:33.922 au lieu de 1:33.9).",
            es: "Bienvenida al circuito y balance de carrera: los récords se dicen a la milésima, como en pantalla (1:33.922 en vez de 1:33.9).",
            de: "Streckenbegrüßung und Rennbilanz: Rekorde werden auf die Tausendstel genannt, wie auf dem Bildschirm (1:33.922 statt 1:33.9).",
            it: "Benvenuto in pista e bilancio di gara: i record sono letti al millesimo, come sullo schermo (1:33.922 invece di 1:33.9).",
          },
          {
            en: "Overlays page: the AI Coach preview shows a sample question and answer instead of an empty frame.",
            fr: "Page Overlays : l'aperçu du Coach IA montre une question et une réponse d'exemple au lieu d'un cadre vide.",
            es: "Página Overlays: la vista previa del Coach IA muestra una pregunta y una respuesta de ejemplo en lugar de un marco vacío.",
            de: "Seite Overlays: Die Vorschau des KI-Coachs zeigt eine Beispielfrage mit Antwort statt eines leeren Rahmens.",
            it: "Pagina Overlay: l'anteprima del Coach IA mostra una domanda e una risposta d'esempio invece di un riquadro vuoto.",
          },
          {
            en: "Race control tablet, Pit screen: redesigned for phones — large buttons per section (tyres, fuel, repairs, aero, driver), then large buttons for each choice.",
            fr: "Régie, écran Stand : refait pour le téléphone — de gros boutons par rubrique (pneus, carburant, réparations, aéro, pilote), puis un gros bouton par choix.",
            es: "Control de carrera, pantalla Boxes: rediseñada para el móvil — botones grandes por sección (neumáticos, combustible, reparaciones, aero, piloto) y un botón grande por opción.",
            de: "Regie, Box-Bildschirm: für das Handy neu gestaltet — große Schaltflächen je Bereich (Reifen, Kraftstoff, Reparaturen, Aero, Fahrer), dann eine große Schaltfläche je Auswahl.",
            it: "Regia, schermata Box: ridisegnata per il telefono — grandi pulsanti per sezione (gomme, carburante, riparazioni, aero, pilota), poi un grande pulsante per ogni scelta.",
          },
          {
            en: "Race control tablet, Pit screen: settings have readable names (“Front left tyre” instead of “FL TIRE”), and choices the game marks as invalid are hidden.",
            fr: "Régie, écran Stand : les réglages ont des noms lisibles (« Pneu avant gauche » au lieu de « FL TIRE »), et les choix que le jeu marque « INVALID » sont masqués.",
            es: "Control de carrera, pantalla Boxes: los ajustes tienen nombres legibles («Neumático delantero izquierdo» en vez de «FL TIRE») y se ocultan las opciones que el juego marca como no válidas.",
            de: "Regie, Box-Bildschirm: Die Einstellungen haben lesbare Namen („Reifen vorne links“ statt „FL TIRE“), und vom Spiel als ungültig markierte Optionen werden ausgeblendet.",
            it: "Regia, schermata Box: le regolazioni hanno nomi leggibili («Gomma anteriore sinistra» invece di «FL TIRE») e le scelte che il gioco segna come non valide sono nascoste.",
          },
          {
            en: "Race control tablet: the pit stop confirmation now shows large, in the middle of the screen.",
            fr: "Régie : la confirmation de l'arrêt au stand s'affiche en grand, au centre de l'écran.",
            es: "Control de carrera: la confirmación de la parada en boxes se muestra en grande, en el centro de la pantalla.",
            de: "Regie: Die Bestätigung des Boxenstopps erscheint groß in der Bildschirmmitte.",
            it: "Regia: la conferma della sosta ai box appare in grande, al centro dello schermo.",
          },
          {
            en: "Pit stop by voice: more ways to name the compound are understood (“softs”, “rain tyres”, “inters”…). If the car has no such tyre, the engineer says so.",
            fr: "Arrêt au stand à la voix : plus de façons de nommer la gomme sont comprises (« souples », « tendres », « pneus pluie », « inters », « durs »…). Si la voiture n'a pas cette gomme, l'ingénieur le dit.",
            es: "Parada en boxes por voz: se entienden más formas de nombrar el compuesto («blandos», «de lluvia», «intermedios»…). Si el coche no tiene ese neumático, el ingeniero lo dice.",
            de: "Boxenstopp per Sprache: Mehr Bezeichnungen für die Mischung werden verstanden („weiche“, „Regenreifen“, „Nassreifen“…). Hat das Auto diese Reifen nicht, sagt es der Ingenieur.",
            it: "Sosta ai box a voce: più modi di indicare la mescola vengono capiti («morbide», «da pioggia», «intermedie»…). Se l'auto non ha quella gomma, l'ingegnere lo dice.",
          },
          {
            en: "Pit stop by voice, more reliable: your “yes” is understood much better, the engineer no longer goes quiet when you speak while he's still answering, and an order he doesn't understand gets an example of what to say. Tyre changes are checked a little longer before being reported as not confirmed.",
            fr: "Arrêt au stand à la voix, plus fiable : ton « oui » est bien mieux compris, l'ingénieur ne reste plus muet si tu parles pendant qu'il répond encore, et un ordre qu'il ne comprend pas reçoit un exemple de phrase. Les changements de pneus sont vérifiés un peu plus longtemps avant d'être déclarés non confirmés.",
            es: "Parada en boxes por voz, más fiable: tu «sí» se entiende mucho mejor, el ingeniero ya no se queda callado si hablas mientras aún responde, y una orden que no entiende recibe un ejemplo de frase. Los cambios de neumáticos se comprueban un poco más antes de darse por no confirmados.",
            de: "Boxenstopp per Sprache, zuverlässiger: Dein „ja“ wird viel besser verstanden, der Ingenieur bleibt nicht mehr stumm, wenn du sprichst, während er noch antwortet, und bei einem unverstandenen Befehl nennt er ein Beispiel. Reifenwechsel werden etwas länger geprüft, bevor sie als nicht bestätigt gelten.",
            it: "Sosta ai box a voce, più affidabile: il tuo «sì» viene capito molto meglio, l'ingegnere non resta più in silenzio se parli mentre sta ancora rispondendo, e per un ordine non capito propone un esempio. I cambi gomme vengono verificati un po' più a lungo prima di risultare non confermati.",
          },
          {
            en: "Pit stop by voice: the read-back now sounds like a person (“I'll set new wet tyres, 26 laps. Say yes to confirm”), a badly transcribed “yes” (“where”, “yeah”) still confirms the order, and repairs can be asked in more ways (“I need repairs”, “can you repair?”, “repair the suspension”, “no repairs please”).",
            fr: "Arrêt au stand à la voix : la relecture parle comme un humain (« Je mets des pneus pluie neufs, 26 tours. Dis oui pour confirmer »), un « oui » mal transcrit (« où », « ouais ») valide quand même l'ordre, et les réparations se demandent avec plus de tournures (« il faut réparer », « tu peux réparer ? », « répare la suspension », « sans réparer »).",
            es: "Parada en boxes por voz: la relectura suena natural («Pongo neumáticos de lluvia nuevos, 26 vueltas. Di sí para confirmar»), un «sí» mal transcrito («donde», «sí sí») confirma igualmente la orden, y las reparaciones se piden de más formas («hay que reparar», «¿puedes reparar?», «repara la suspensión», «sin reparar»).",
            de: "Boxenstopp per Sprache: Das Rücklesen klingt jetzt wie ein Mensch („Ich stelle neue Regenreifen ein, 26 Runden. Sag ja zum Bestätigen“), ein schlecht erkanntes „Ja“ („wo“, „ja ja“) bestätigt den Befehl trotzdem, und Reparaturen lassen sich vielfältiger verlangen („es muss repariert werden“, „kannst du reparieren?“, „repariere die Aufhängung“, „ohne Reparatur“).",
            it: "Sosta ai box a voce: la rilettura suona naturale («Imposto gomme da pioggia nuove, 26 giri. Di' sì per confermare»), un «sì» trascritto male («dove», «sì sì») conferma comunque l'ordine, e le riparazioni si chiedono in più modi («bisogna riparare», «puoi riparare?», «ripara le sospensioni», «senza riparare»).",
          },
          {
            en: "Tablet: a device that signed in once stays signed in, even after the app restarts (no more code to type). “Sign out all devices” in Config if needed. A help in the tablet settings explains how to add it to the home screen.",
            fr: "Régie tablette : un appareil déjà connecté le reste, même après un redémarrage de l'app (plus de code à retaper). « Déconnecter tous les appareils » dans la Config si besoin. Une aide dans les réglages de la tablette explique comment l'ajouter à l'écran d'accueil.",
            es: "Tableta: un dispositivo ya conectado sigue conectado, incluso tras reiniciar la app (sin volver a escribir el código). «Desconectar todos los dispositivos» en la Config si hace falta. Una ayuda en los ajustes de la tableta explica cómo añadirla a la pantalla de inicio.",
            de: "Tablet: Ein bereits angemeldetes Gerät bleibt angemeldet, auch nach einem Neustart der App (kein Code mehr). Bei Bedarf „Alle Geräte abmelden“ in der Config. Eine Hilfe in den Tablet-Einstellungen erklärt, wie man es zum Startbildschirm hinzufügt.",
            it: "Tablet: un dispositivo già collegato resta collegato, anche dopo un riavvio dell'app (niente più codice da reinserire). «Disconnetti tutti i dispositivi» nella Config se serve. Un aiuto nelle impostazioni del tablet spiega come aggiungerlo alla schermata Home.",
          },
          {
            en: "Tablet: a new Pit screen shows the voice order waiting for your “yes” (with Confirm / Cancel) and lets you change the pit menu by hand. Every confirmed change shows as a banner for a few seconds. The tablet page now reloads by itself after an app update.",
            fr: "Régie tablette : un nouvel écran Stand montre l'ordre vocal qui attend ton « oui » (avec Valider / Annuler) et permet de régler le menu des stands à la main. Chaque changement validé s'affiche quelques secondes dans un bandeau. La page de la tablette se recharge d'elle-même après une mise à jour de l'app.",
            es: "Tableta: una nueva pantalla Boxes muestra la orden por voz que espera tu «sí» (con Confirmar / Cancelar) y permite ajustar el menú de boxes a mano. Cada cambio confirmado aparece unos segundos en un aviso. La página de la tableta se recarga sola tras una actualización de la app.",
            de: "Tablet: Ein neuer Box-Bildschirm zeigt den Sprachbefehl, der auf dein „ja“ wartet (mit Bestätigen / Abbrechen), und erlaubt, das Boxenmenü von Hand einzustellen. Jede bestätigte Änderung erscheint einige Sekunden als Banner. Die Tablet-Seite lädt nach einem App-Update von selbst neu.",
            it: "Tablet: una nuova schermata Box mostra l'ordine vocale in attesa del tuo «sì» (con Conferma / Annulla) e permette di regolare il menu box a mano. Ogni modifica confermata appare per qualche secondo in un banner. La pagina del tablet si ricarica da sola dopo un aggiornamento dell'app.",
          },
          {
            en: "Pit stop by voice: after the engineer reads your order back, just say “yes” without the wake word (a beep tells you he's listening). “OK”, “confirm”, “go ahead”, “cancel” also work.",
            fr: "Arrêt au stand à la voix : après la relecture de l'ordre, dis simplement « oui », sans « ingénieur » (un bip indique qu'il écoute). « OK », « je confirme », « vas-y », « annule » marchent aussi.",
            es: "Parada en boxes por voz: tras repetir la orden, di simplemente «sí», sin la palabra de activación (un pitido indica que escucha). «Vale», «confirmo», «adelante», «cancela» también valen.",
            de: "Boxenstopp per Sprache: Nach dem Vorlesen des Befehls einfach „ja“ sagen, ohne Aktivierungswort (ein Piepton zeigt, dass er zuhört). „Okay“, „bestätige“, „mach das“, „abbrechen“ gehen auch.",
            it: "Sosta ai box a voce: dopo la rilettura dell'ordine, di' semplicemente «sì», senza la parola di attivazione (un bip indica che ascolta). «Va bene», «confermo», «vai», «annulla» funzionano anche.",
          },
          {
            en: "Pit stop by voice: more ways to ask for repairs are understood (“fix it all”, “repair the car”, “don't fix anything”…).",
            fr: "Arrêt au stand à la voix : plus de façons de demander les réparations sont comprises (« réparer tout », « répare-moi tout », « répare la voiture », « ne répare rien »…).",
            es: "Parada en boxes por voz: se entienden más formas de pedir las reparaciones («arréglalo todo», «repara el coche», «no repares nada»…).",
            de: "Boxenstopp per Sprache: Mehr Formulierungen für Reparaturen werden verstanden („repariere alles“, „nichts reparieren“…).",
            it: "Sosta ai box a voce: più modi di chiedere le riparazioni vengono capiti («riparami tutto», «ripara la macchina», «non riparare niente»…).",
          },
          {
            en: "Retirements ahead: the race engineer tells you when a car ahead of you retires or is disqualified, and that you gain a place.",
            fr: "Abandons devant : l'ingénieur te prévient quand une voiture devant toi abandonne ou est disqualifiée, et que tu gagnes une place.",
            es: "Abandonos delante: el ingeniero te avisa cuando un coche delante de ti abandona o es descalificado, y de que ganas un puesto.",
            de: "Ausfälle vor dir: Der Renningenieur sagt dir, wenn ein Auto vor dir ausfällt oder disqualifiziert wird und du einen Platz gewinnst.",
            it: "Ritiri davanti: l'ingegnere ti avvisa quando un'auto davanti a te si ritira o è squalificata, e che guadagni una posizione.",
          },
          {
            en: "Invalidated lap: outside the race, the race engineer tells you when the game cancels your lap, and the AI Coach no longer uses that lap as a reference.",
            fr: "Tour annulé : hors course, l'ingénieur te prévient quand le jeu annule ton tour, et le Coach IA ne s'en sert plus comme référence.",
            es: "Vuelta anulada: fuera de carrera, el ingeniero te avisa cuando el juego anula tu vuelta, y el Coach IA ya no la usa como referencia.",
            de: "Gestrichene Runde: Außerhalb des Rennens sagt dir der Renningenieur, wenn das Spiel deine Runde streicht, und der KI-Coach nutzt sie nicht mehr als Referenz.",
            it: "Giro annullato: fuori gara l'ingegnere ti avvisa quando il gioco annulla il giro, e il Coach IA non lo usa più come riferimento.",
          },
          {
            en: "Aids overlay: engine map, brake migration and anti-roll bars set from the wheel; the TC and ABS chips light up when they actually intervene.",
            fr: "Overlay Aides : carto moteur, migration de freinage et barres antiroulis réglées au volant ; les puces TC et ABS s'allument quand elles interviennent vraiment.",
            es: "Overlay de ayudas: mapa motor, migración de frenada y barras estabilizadoras ajustadas desde el volante; los indicadores TC y ABS se encienden cuando intervienen de verdad.",
            de: "Overlay Fahrhilfen: Motormapping, Bremsmigration und Stabilisatoren vom Lenkrad; die TC- und ABS-Anzeigen leuchten, wenn sie wirklich eingreifen.",
            it: "Overlay aiuti: mappa motore, migrazione freni e barre antirollio regolate dal volante; gli indicatori TC e ABS si accendono quando intervengono davvero.",
          },
          {
            en: "Race director: full course yellow warning with a “three, two, one” before slowing down, formation-lap countdown at 30 and 10 seconds, chequered flag with “bring it back to the pit lane”, and slippery then wet track.",
            fr: "Direction de course : préavis de full course yellow avec « trois, deux, un » avant de ralentir, décompte du tour de formation à 30 et 10 secondes, drapeau à damier avec « rentre au stand », et piste glissante puis mouillée.",
            es: "Dirección de carrera: aviso de full course yellow con «tres, dos, uno» antes de frenar, cuenta atrás de la vuelta de formación a 30 y 10 segundos, bandera a cuadros con «vuelve al box» y pista resbaladiza y luego mojada.",
            de: "Rennleitung: Vorwarnung zum Full Course Yellow mit „drei, zwei, eins“ vor dem Verlangsamen, Countdown zur Einführungsrunde bei 30 und 10 Sekunden, Zielflagge mit „zurück in die Boxengasse“ sowie rutschige, dann nasse Strecke.",
            it: "Direzione gara: preavviso di full course yellow con «tre, due, uno» prima di rallentare, conto alla rovescia del giro di formazione a 30 e 10 secondi, bandiera a scacchi con «rientra ai box» e pista scivolosa e poi bagnata.",
          },
          {
            en: "Penalties: seven new reasons are recognised and explained (contact, unsafe rejoin, virtual energy, yellow flags, safety car, dangerous driving, unsafe release).",
            fr: "Pénalités : sept nouvelles causes reconnues et expliquées (contact, retour en piste dangereux, énergie virtuelle, drapeaux jaunes, voiture de sécurité, conduite dangereuse, sortie de stand dangereuse).",
            es: "Penalizaciones: siete nuevas causas reconocidas y explicadas (contacto, reincorporación peligrosa, energía virtual, banderas amarillas, coche de seguridad, conducción peligrosa, salida de box peligrosa).",
            de: "Strafen: sieben neue Gründe werden erkannt und erklärt (Kontakt, gefährliches Zurückkehren, virtuelle Energie, gelbe Flaggen, Safety Car, gefährliches Fahren, unsichere Boxenausfahrt).",
            it: "Penalità: sette nuove cause riconosciute e spiegate (contatto, rientro pericoloso, energia virtuale, bandiere gialle, safety car, guida pericolosa, uscita dai box pericolosa).",
          },
          {
            en: "Heavy damage: when the car can no longer race, the race engineer stops calling traffic, the spotter and gaps, and keeps only pits, damage, flags and penalties until the car is repaired or back at speed.",
            fr: "Gros dégâts : quand la voiture ne peut plus se battre, l'ingénieur coupe le trafic, le spotter et les écarts, et ne garde que les stands, les dégâts, les drapeaux et les pénalités jusqu'à la réparation ou le retour au rythme.",
            es: "Daños graves: cuando el coche ya no puede competir, el ingeniero deja de anunciar el tráfico, el spotter y las diferencias, y solo mantiene boxes, daños, banderas y penalizaciones hasta la reparación o la vuelta al ritmo.",
            de: "Schwere Schäden: Wenn das Auto nicht mehr kämpfen kann, schweigt der Renningenieur zu Verkehr, Spotter und Abständen und meldet nur noch Box, Schäden, Flaggen und Strafen, bis repariert ist oder du wieder schnell fährst.",
            it: "Danni gravi: quando l'auto non può più lottare, l'ingegnere smette di annunciare traffico, spotter e distacchi e tiene solo box, danni, bandiere e penalità fino alla riparazione o al ritorno al ritmo.",
          },
          {
            en: "Race engineer: he calls a yellow in the sector where a car has stopped or is crawling on track, then says when the sector is clear, and warns when a car ahead is going the wrong way. You now hear these calls even when LMU doesn't send them.",
            fr: "Ingénieur de course : il annonce un jaune dans le secteur où une voiture est arrêtée ou au ralenti en piste, puis quand le secteur est dégagé, et prévient quand une voiture roule à contresens devant toi. Ces annonces arrivent même quand LMU ne les transmet pas.",
            es: "Ingeniero de carrera: anuncia una amarilla en el sector donde un coche se ha parado en pista, luego cuando el sector está despejado, y avisa cuando un coche circula en sentido contrario delante de ti. Estos avisos llegan aunque LMU no los envíe.",
            de: "Renningenieur: Er meldet Gelb in dem Sektor, in dem ein Auto auf der Strecke steht, danach, wenn der Sektor frei ist, und warnt, wenn vor dir ein Auto in falscher Richtung fährt. Diese Ansagen kommen auch, wenn LMU sie nicht liefert.",
            it: "Ingegnere di pista: annuncia una gialla nel settore dove un'auto è ferma in pista, poi quando il settore è libero, e avvisa quando un'auto procede contromano davanti a te. Questi annunci arrivano anche quando LMU non li trasmette.",
          },
          {
            en: "Driver profile: a banner warns when your LMU driver profile is empty or has another name, since your new sessions would no longer be credited to you.",
            fr: "Profil pilote : un bandeau prévient quand ton profil LMU est vide ou porte un autre nom, car tes nouvelles séances ne te seraient plus attribuées.",
            es: "Perfil de piloto: un aviso indica cuando tu perfil de LMU está vacío o tiene otro nombre, porque tus nuevas sesiones ya no se te atribuirían.",
            de: "Fahrerprofil: Ein Hinweis erscheint, wenn dein LMU-Profil leer ist oder anders heißt, da dir neue Sessions sonst nicht mehr zugeordnet würden.",
            it: "Profilo pilota: un avviso compare quando il tuo profilo LMU è vuoto o ha un altro nome, perché le nuove sessioni non ti verrebbero più attribuite.",
          },
          {
            en: "Innovative class: the Chevrolet Camaro ZL1 (NASCAR Garage 56) from LMU 1.5 is recognised under its game class (colour, filters, rankings, setups, race engineer), and the coach understands “NASCAR” as this car.",
            fr: "Classe Innovative : la Chevrolet Camaro ZL1 (NASCAR Garage 56) de LMU 1.5 est reconnue sous sa classe du jeu (couleur, filtres, classements, setups, ingénieur de course), et le coach comprend « NASCAR » comme cette voiture.",
            es: "Clase Innovative: el Chevrolet Camaro ZL1 (NASCAR Garage 56) de LMU 1.5 se reconoce con su clase del juego (color, filtros, clasificaciones, setups, ingeniero de carrera), y el coach entiende «NASCAR» como este coche.",
            de: "Klasse Innovative: Der Chevrolet Camaro ZL1 (NASCAR Garage 56) aus LMU 1.5 wird unter seiner Spielklasse erkannt (Farbe, Filter, Ranglisten, Setups, Renningenieur), und der Coach versteht „NASCAR“ als dieses Auto.",
            it: "Classe Innovative: la Chevrolet Camaro ZL1 (NASCAR Garage 56) di LMU 1.5 è riconosciuta con la sua classe del gioco (colore, filtri, classifiche, setup, ingegnere di pista), e il coach capisce «NASCAR» come questa auto.",
          },
          {
            en: "Race engineer: he checks the fuel ratio against your actual use, counts down to your pit box, tells you to wait before rejoining when a car is coming, and says on which side a faster class will pass you. He also warns when a lap is cancelled and when the tyres are up to temperature.",
            fr: "Ingénieur de course : il vérifie le ratio carburant face à ta conso réelle, compte jusqu'à ton emplacement aux stands, te dit d'attendre avant de repartir quand une voiture arrive et de quel côté une classe plus rapide va te passer. Il signale aussi un tour annulé et des pneus à température.",
            es: "Ingeniero de carrera: comprueba el ratio de combustible frente a tu consumo real, cuenta hasta tu plaza en boxes, te pide esperar antes de volver a pista si llega un coche y dice por qué lado te pasará una clase más rápida. También avisa de una vuelta anulada y de neumáticos a temperatura.",
            de: "Renningenieur: Er prüft das Kraftstoffverhältnis gegen deinen echten Verbrauch, zählt bis zu deinem Boxenplatz herunter, sagt dir zu warten, bevor du bei nahendem Auto zurückfährst, und auf welcher Seite eine schnellere Klasse überholt. Er meldet auch eine gestrichene Runde und Reifen auf Temperatur.",
            it: "Ingegnere di pista: controlla il rapporto carburante rispetto al consumo reale, conta fino alla tua piazzola ai box, ti dice di aspettare prima di rientrare se arriva un'auto e da che lato ti passerà una classe più veloce. Segnala anche un giro annullato e gomme in temperatura.",
          },
          {
            en: "Race engineer: he reports your hard contacts, your rivals' big hits and driver swaps, how many new tyres they took, your remaining new tyres, the sector where you gain or lose on the nearest rival, and gives a brief on the grid (tight fuel, unsaved or qualifying setup, low tyre).",
            fr: "Ingénieur de course : il annonce tes contacts appuyés, les gros chocs et les changements de pilote de tes rivaux, les pneus neufs qu'ils ont pris, tes pneus neufs restants, le secteur où tu gagnes ou perds sur le rival le plus proche, et fait un point sur la grille (essence juste, setup non enregistré ou de qualif, pneu sous-gonflé).",
            es: "Ingeniero de carrera: anuncia tus contactos fuertes, los golpes fuertes y cambios de piloto de tus rivales, los neumáticos nuevos que montaron, tus neumáticos nuevos restantes, el sector donde ganas o pierdes con el rival más cercano, y hace un repaso en parrilla (combustible justo, setup sin guardar o de clasificación, neumático bajo).",
            de: "Renningenieur: Er meldet deine harten Kontakte, heftige Einschläge und Fahrerwechsel deiner Rivalen, wie viele neue Reifen sie genommen haben, deine verbleibenden neuen Reifen, den Sektor, in dem du auf den nächsten Rivalen gewinnst oder verlierst, und gibt in der Startaufstellung einen Überblick (knapper Sprit, ungespeichertes oder Quali-Setup, Reifen mit zu wenig Druck).",
            it: "Ingegnere di pista: annuncia i tuoi contatti duri, i colpi forti e i cambi pilota dei rivali, le gomme nuove che hanno montato, le tue gomme nuove rimaste, il settore dove guadagni o perdi sul rivale più vicino, e fa il punto in griglia (carburante al limite, setup non salvato o da qualifica, gomma sgonfia).",
          },
          {
            en: "Race engineer: a message that would not end before the next braking point waits for the straight. Asking for the stops also tells you if a little saving avoids one, “undo the last order” restores the pit menu, and the debrief says why you stopped.",
            fr: "Ingénieur de course : une phrase qui ne finirait pas avant le prochain freinage attend la ligne droite. Demander les arrêts dit aussi si un peu d'économie en évite un, « annule le dernier ordre » remet le menu des stands, et le débrief dit pourquoi tu t'es arrêté.",
            es: "Ingeniero de carrera: una frase que no acabaría antes de la siguiente frenada espera a la recta. Preguntar por las paradas también dice si ahorrar un poco evita una, «anula la última orden» restaura el menú de boxes y el resumen dice por qué paraste.",
            de: "Renningenieur: Eine Meldung, die vor dem nächsten Bremspunkt nicht fertig wäre, wartet auf die Gerade. Die Frage nach den Stopps sagt auch, ob etwas Sparen einen vermeidet, „mach den letzten Befehl rückgängig“ stellt das Boxenmenü wieder her, und die Nachbesprechung sagt, warum du gestoppt hast.",
            it: "Ingegnere di pista: una frase che non finirebbe prima della prossima frenata aspetta il rettilineo. Chiedere le soste dice anche se un po' di risparmio ne evita una, «annulla l'ultimo ordine» ripristina il menu dei box e il debriefing dice perché ti sei fermato.",
          },
          {
            en: "Race engineer: give your pit orders in one sentence (fuel, tyres, compound, repairs, corrections, “everything but”). He says what it means (enough to finish, one more stop, how long the stop takes, new tyres left), warns when it's too late, and asks the AI when he doesn't understand (that order is read back before it is set).",
            fr: "Ingénieur de course : donne tes ordres de stand en une phrase (essence, pneus, gomme, réparation, corrections, « tout sauf »). Il dit ce que ça implique (de quoi finir, arrêt de plus, durée de l'arrêt, pneus neufs restants), prévient quand c'est trop tard et demande à l'IA s'il ne comprend pas (cet ordre-là est relu avant d'être réglé).",
            es: "Ingeniero de carrera: da tus órdenes de boxes en una frase (combustible, neumáticos, compuesto, reparación, correcciones, «todo menos»). Dice lo que implica (suficiente para terminar, una parada más, duración de la parada, neumáticos nuevos restantes), avisa cuando es demasiado tarde y pregunta a la IA si no entiende (esa orden se repite antes de ajustarse).",
            de: "Renningenieur: Gib deine Boxenbefehle in einem Satz (Sprit, Reifen, Mischung, Reparatur, Korrekturen, „alles außer“). Er sagt, was das bedeutet (reicht bis ins Ziel, ein Stopp mehr, Dauer des Stopps, verbleibende neue Reifen), warnt, wenn es zu spät ist, und fragt die KI, wenn er nichts versteht (dieser Befehl wird vor dem Einstellen vorgelesen).",
            it: "Ingegnere di pista: dai i tuoi ordini ai box in una frase (benzina, gomme, mescola, riparazioni, correzioni, «tutto tranne»). Dice cosa comporta (basta per finire, una sosta in più, durata della sosta, gomme nuove rimaste), avvisa quando è troppo tardi e chiede all'IA se non capisce (quell'ordine viene riletto prima di essere impostato).",
          },
          {
            en: "Race engineer: after “be quiet” he still says “wait” when a car is coming as you rejoin, says “go” at the end of the pit service, and a long answer asked under braking comes after the corner, updated.",
            fr: "Ingénieur de course : après « tais-toi », il dit encore « attends » si une voiture arrive quand tu repars, dit « go » à la fin du service au stand, et une longue réponse demandée au freinage arrive après le virage, mise à jour.",
            es: "Ingeniero de carrera: tras «cállate» sigue diciendo «espera» si llega un coche cuando vuelves a pista, dice «go» al final del servicio en boxes, y una respuesta larga pedida en la frenada llega tras la curva, actualizada.",
            de: "Renningenieur: Nach „sei still“ sagt er weiterhin „warte“, wenn beim Zurückfahren ein Auto kommt, sagt „go“ am Ende des Boxenservice, und eine lange Antwort, die beim Bremsen gefragt wird, kommt aktualisiert nach der Kurve.",
            it: "Ingegnere di pista: dopo «stai zitto» dice ancora «aspetta» se arriva un'auto quando rientri, dice «vai» alla fine del servizio ai box, e una risposta lunga chiesta in frenata arriva dopo la curva, aggiornata.",
          },
          {
            en: "Setups: pick a setup per session (practice, qualifying, warm-up, race, rain) on its page; the game loads it in the garage when the session changes.",
            fr: "Setups : choisis un setup par séance (essais, qualif, warm-up, course, pluie) sur sa fiche ; le jeu le charge au garage au changement de séance.",
            es: "Setups: elige un setup por sesión (libres, clasificación, warm-up, carrera, lluvia) en su ficha; el juego lo carga en el garaje al cambiar de sesión.",
            de: "Setups: Wähle auf der Setup-Seite ein Setup pro Session (Training, Qualifying, Warm-up, Rennen, Regen); das Spiel lädt es beim Sessionwechsel in der Garage.",
            it: "Setup: scegli un setup per sessione (prove, qualifica, warm-up, gara, pioggia) nella sua scheda; il gioco lo carica ai box al cambio di sessione.",
          },
          {
            en: "Setups: a “Load in game” button loads the setup in LMU's garage.",
            fr: "Setups : un bouton « Charger dans le jeu » charge le setup dans le garage de LMU.",
            es: "Setups: un botón «Cargar en el juego» carga el setup en el garaje de LMU.",
            de: "Setups: Eine Schaltfläche „Im Spiel laden“ lädt das Setup in die Garage von LMU.",
            it: "Setup: un pulsante «Carica nel gioco» carica il setup nel garage di LMU.",
          },
          {
            en: "Setup assistant: a “Measured on track” panel reads the current session's telemetry (understeer or oversteer per corner, wheelspin and lock-ups per lap, bottoming, kerbs). It says when a fault comes from driving rather than the setup, and gives the verdict of a setup change after 3 laps on each side. The AI Coach gets the same measurements.",
            fr: "Assistant setup : un panneau « Mesuré en piste » lit la télémétrie de la séance (sous-virage ou survirage par virage, patinages et blocages par tour, talonnage, vibreurs). Il signale quand un défaut vient du pilotage plutôt que du setup, et donne le verdict d'un changement de réglage après 3 tours de chaque côté. Le Coach IA reçoit les mêmes mesures.",
            es: "Asistente de setup: un panel «Medido en pista» lee la telemetría de la sesión (subviraje o sobreviraje por curva, patinajes y bloqueos por vuelta, golpes de fondo, pianos). Indica cuándo un fallo viene de la conducción y no del setup, y da el veredicto de un cambio de reglaje tras 3 vueltas de cada lado. El Coach IA recibe las mismas medidas.",
            de: "Setup-Assistent: Ein Feld „Auf der Strecke gemessen“ liest die Telemetrie der Session (Unter- oder Übersteuern pro Kurve, Durchdrehen und Blockieren pro Runde, Aufsetzen, Randsteine). Es zeigt, wenn ein Fehler vom Fahren statt vom Setup kommt, und bewertet eine Setup-Änderung nach je 3 Runden. Der KI-Coach erhält dieselben Messungen.",
            it: "Assistente setup: un pannello «Misurato in pista» legge la telemetria della sessione (sottosterzo o sovrasterzo per curva, pattinamenti e bloccaggi per giro, talonamento, cordoli). Segnala quando un difetto viene dalla guida e non dal setup, e dà il verdetto di una modifica dopo 3 giri per parte. Il Coach IA riceve le stesse misure.",
          },
          {
            en: "Measured on track: the panel also shows the aero platform, bumps, damper speeds, stint degradation, your corner-by-corner ranking against the field and where you overtake. The AI Coach gets them too.",
            fr: "Mesuré en piste : le panneau montre aussi la plateforme aéro, les bosses, les vitesses d'amortisseur, la dégradation du relais, ton classement virage par virage face au plateau et où tu dépasses. Le Coach IA les reçoit aussi.",
            es: "Medido en pista: el panel muestra también la plataforma aero, los baches, las velocidades de amortiguador, la degradación del relevo, tu clasificación curva a curva frente al resto y dónde adelantas. El Coach IA también las recibe.",
            de: "Auf der Strecke gemessen: Das Feld zeigt auch die Aero-Plattform, Bodenwellen, Dämpfergeschwindigkeiten, den Reifenabbau im Stint, deine Platzierung Kurve für Kurve gegenüber dem Feld und wo du überholst. Der KI-Coach erhält sie ebenfalls.",
            it: "Misurato in pista: il pannello mostra anche la piattaforma aero, gli avvallamenti, le velocità degli ammortizzatori, il degrado dello stint, la tua posizione curva per curva rispetto al gruppo e dove sorpassi. Anche il Coach IA le riceve.",
          },
          {
            en: "Race engineer: he tells you when the tyres drop off, why you spun, when a requested tyre was not changed, where you lose time to your direct rival and when the rain should stop. Rain is no longer forecast under a clear sky.",
            fr: "Ingénieur de course : il annonce quand les pneus décrochent, la cause d'un tête-à-queue, un pneu demandé mais pas changé, la zone où tu perds sur ton rival direct et la fin de la pluie. Plus de pluie annoncée sous un ciel dégagé.",
            es: "Ingeniero de carrera: avisa cuando los neumáticos caen, la causa de un trompo, un neumático pedido pero no cambiado, la zona donde pierdes con tu rival directo y el fin de la lluvia. Ya no se anuncia lluvia con el cielo despejado.",
            de: "Renningenieur: Er meldet, wenn die Reifen abbauen, warum du dich gedreht hast, einen angeforderten, aber nicht gewechselten Reifen, wo du auf deinen direkten Rivalen verlierst und wann der Regen aufhört. Bei klarem Himmel wird kein Regen mehr angesagt.",
            it: "Ingegnere di pista: avvisa quando le gomme calano, la causa di un testacoda, una gomma richiesta ma non cambiata, dove perdi sul tuo rivale diretto e quando smetterà di piovere. Niente più pioggia annunciata a cielo sereno.",
          },
          {
            en: "Live: when your car runs unsaved changes, the loaded setup bar lists which settings changed.",
            fr: "Live : quand la voiture roule avec des modifications non enregistrées, le bandeau du setup chargé liste les réglages changés.",
            es: "Live: cuando el coche rueda con cambios sin guardar, la barra del setup cargado lista los ajustes cambiados.",
            de: "Live: Fährt das Auto mit nicht gespeicherten Änderungen, listet die Leiste des geladenen Setups die geänderten Einstellungen auf.",
            it: "Live: quando l'auto gira con modifiche non salvate, la barra del setup caricato elenca le regolazioni cambiate.",
          },
          {
            en: "AI Coach: once a race or qualifying setup is saved, one click creates the other version from the same base.",
            fr: "Coach IA : une fois un setup course ou qualif enregistré, un clic crée l'autre version à partir de la même base.",
            es: "Coach IA: una vez guardado un setup de carrera o de clasificación, un clic crea la otra versión a partir de la misma base.",
            de: "KI-Coach: Ist ein Renn- oder Quali-Setup gespeichert, erstellt ein Klick die andere Version aus derselben Basis.",
            it: "Coach IA: una volta salvato un setup gara o qualifica, un clic crea l'altra versione dalla stessa base.",
          },
          {
            en: "Strategy: each stop's duration follows the fuel and tyres it takes, using the game's own pit rules for the car (energy included), instead of a fixed loss.",
            fr: "Stratégie : la durée de chaque arrêt suit le carburant et les pneus qu'il demande, selon les règles d'arrêt du jeu pour la voiture (énergie comprise), au lieu d'une perte fixe.",
            es: "Estrategia: la duración de cada parada sigue el combustible y los neumáticos que pide, según las reglas de parada del juego para el coche (energía incluida), en lugar de una pérdida fija.",
            de: "Strategie: Die Dauer jedes Stopps folgt Sprit und Reifen, die er braucht, nach den Boxenstopp-Regeln des Spiels für das Auto (Energie inklusive), statt eines festen Verlusts.",
            it: "Strategia: la durata di ogni sosta segue carburante e gomme richiesti, secondo le regole di sosta del gioco per l'auto (energia inclusa), invece di una perdita fissa.",
          },
          {
            en: "Car images: a car without a bundled picture (new DLC) now shows the game's own render, fetched while LMU is running and then kept on your PC.",
            fr: "Images des voitures : une voiture sans image livrée (nouveau DLC) affiche désormais le rendu du jeu, récupéré quand LMU tourne puis gardé sur ton PC.",
            es: "Imágenes de coches: un coche sin imagen incluida (nuevo DLC) muestra ahora el render del juego, obtenido con LMU abierto y guardado después en tu PC.",
            de: "Fahrzeugbilder: Ein Auto ohne mitgeliefertes Bild (neuer DLC) zeigt jetzt das Bild aus dem Spiel, geladen während LMU läuft und danach auf deinem PC gespeichert.",
            it: "Immagini delle auto: un'auto senza immagine inclusa (nuovo DLC) mostra ora il render del gioco, scaricato con LMU aperto e poi conservato sul tuo PC.",
          },
          {
            en: "Tyre wear: the estimate starts from the wear measured in practice and refines itself lap after lap.",
            fr: "Usure des pneus : l'estimation part de l'usure mesurée en essais et s'affine tour après tour.",
            es: "Desgaste de neumáticos: la estimación parte del desgaste medido en entrenamientos y se afina vuelta a vuelta.",
            de: "Reifenverschleiß: Die Schätzung startet mit dem im Training gemessenen Verschleiß und verfeinert sich Runde für Runde.",
            it: "Usura gomme: la stima parte dall'usura misurata nelle prove e si affina giro dopo giro.",
          },
          {
            en: "Race engineer: when a pit stop is requested, a “Three, two, limiter!” countdown helps you hit the pit limiter on the entry line.",
            fr: "Ingénieur de course : quand un arrêt est demandé, un décompte « Trois, deux, limiteur ! » aide à enclencher le limiteur pile à la ligne d'entrée des stands.",
            es: "Ingeniero de carrera: cuando se pide una parada, una cuenta atrás «Tres, dos, ¡limitador!» ayuda a activar el limitador justo en la línea de entrada a boxes.",
            de: "Renningenieur: Ist ein Boxenstopp angefordert, hilft ein Countdown „Drei, zwei, Limiter!“, den Limiter genau an der Boxeneinfahrt zu aktivieren.",
            it: "Ingegnere di pista: quando è richiesta una sosta, un conto alla rovescia «Tre, due, limitatore!» aiuta ad attivare il limitatore proprio sulla linea d'ingresso ai box.",
          },
          {
            en: "AI Coach: ask for a complete setup (“make me a setup for Spa in the BMW GT3, beginner, very stable”) and the app prepares it from the game's neutral “LM” preset of that car on that track (kept by the app when you load it in the garage); you check the category, car and track, each change explained and within the car's ranges. One click saves it as a new file in the game, without overwriting anything.",
            fr: "Coach IA : demande un setup complet (« fais-moi un setup pour Spa en BMW GT3, débutant, très stable ») et l'app le prépare à partir du préréglage neutre « LM » du jeu pour cette voiture sur ce circuit (gardé par l'app quand tu le charges au garage) ; tu valides la catégorie, la voiture et le circuit, chaque changement expliqué et dans les plages de la voiture. Un clic l'enregistre comme nouveau fichier dans le jeu, sans rien écraser.",
            es: "Coach IA: pide un setup completo («hazme un setup para Spa con el BMW GT3, principiante, muy estable») y la app lo prepara a partir del preajuste neutro «LM» del juego para ese coche en ese circuito (guardado por la app cuando lo cargas en el garaje); tú validas la categoría, el coche y el circuito, cada cambio explicado y dentro de los rangos del coche. Un clic lo guarda como un archivo nuevo en el juego, sin sobrescribir nada.",
            de: "KI-Coach: Bitte um ein komplettes Setup („mach mir ein Setup für Spa im BMW GT3, Anfänger, sehr stabil“), und die App bereitet es aus dem neutralen „LM“-Preset des Spiels für dieses Auto auf dieser Strecke vor (von der App behalten, wenn du es in der Garage lädst); du bestätigst Kategorie, Auto und Strecke, jede Änderung erklärt und innerhalb der Bereiche des Autos. Ein Klick speichert es als neue Datei im Spiel, ohne etwas zu überschreiben.",
            it: "Coach IA: chiedi un setup completo («fammi un setup per Spa con la BMW GT3, principiante, molto stabile») e l'app lo prepara dal preset neutro «LM» del gioco per quella vettura su quel circuito (conservato dall'app quando lo carichi nel garage); confermi categoria, vettura e circuito, ogni modifica spiegata e negli intervalli della vettura. Un clic lo salva come nuovo file nel gioco, senza sovrascrivere nulla.",
          },
          {
            en: "New setup: when the AI Coach is set up, the window offers to have the coach prepare it. You pick the car and the track; if the game's “LM” preset for that combo is missing, the window says how to get it instead of opening the coach.",
            fr: "Nouveau setup : quand le Coach IA est configuré, la fenêtre propose de le faire préparer par le coach. Tu choisis la voiture et le circuit ; s'il manque le préréglage « LM » du jeu pour ce combo, la fenêtre dit comment l'obtenir au lieu d'ouvrir le coach.",
            es: "Nuevo setup: cuando el Coach IA está configurado, la ventana propone que lo prepare el coach. Eliges el coche y el circuito; si falta el preajuste «LM» del juego para ese combo, la ventana explica cómo obtenerlo en lugar de abrir el coach.",
            de: "Neues Setup: Ist der KI-Coach eingerichtet, bietet das Fenster an, es vom Coach vorbereiten zu lassen. Du wählst Auto und Strecke; fehlt das „LM“-Preset des Spiels für diese Kombination, erklärt das Fenster, wie du es bekommst, statt den Coach zu öffnen.",
            it: "Nuovo setup: quando il Coach IA è configurato, la finestra propone di farlo preparare dal coach. Scegli l'auto e il circuito; se manca il preset «LM» del gioco per quella combinazione, la finestra spiega come ottenerlo invece di aprire il coach.",
          },
          {
            en: "Setup profiles and AI Coach setups adapt to the car and the track: traction control (onboard TC, Power cut, Slip Angle), brake bias and, depending on the class, ABS (GT3), brake migration and regeneration (Hypercar). Fast tracks keep their top speed, street tracks get more traction, bumpy tracks softer springs. The most important settings come first, each with its reason; a setting is only changed when it helps. Camber, toe and dampers follow vehicle-engineering rules (more negative front camber in qualifying, more rear toe-in for stability, softer in the wet), only on cars whose settings direction is known.",
            fr: "Profils de setup et setups du Coach IA s'adaptent à la voiture et au circuit : antipatinage (TC à bord, Power cut, Slip Angle), répartition de freinage et, selon la catégorie, ABS (GT3), migration de freinage et régénération (Hypercar). Les circuits rapides gardent leur vitesse de pointe, les circuits urbains gagnent en motricité, les circuits bosselés en souplesse. Les réglages les plus importants viennent en premier, chacun avec sa raison ; un réglage n'est changé que s'il apporte quelque chose. Carrossage, pincement et amortisseurs suivent les règles d'ingénierie (carrossage avant plus négatif en qualif, plus de pincement arrière pour la stabilité, plus de souplesse sous la pluie), seulement sur les voitures dont le sens des réglages est connu.",
            es: "Los perfiles de setup y los setups del Coach IA se adaptan al coche y al circuito: control de tracción (TC a bordo, Power cut, Slip Angle), reparto de frenada y, según la categoría, ABS (GT3), migración de frenada y regeneración (Hypercar). Los circuitos rápidos conservan la velocidad punta, los urbanos ganan tracción y los bacheados suavidad. Los ajustes más importantes van primero, cada uno con su motivo; solo se cambia un ajuste si aporta algo. Caída, convergencia y amortiguadores siguen las reglas de ingeniería (más caída delantera negativa en clasificación, más convergencia trasera para estabilidad, más suavidad en lluvia), solo en coches cuyo sentido de ajuste se conoce.",
            de: "Setup-Profile und Setups des KI-Coachs passen sich Auto und Strecke an: Traktionskontrolle (TC an Bord, Power cut, Slip Angle), Bremsbalance und je nach Klasse ABS (GT3), Bremsmigration und Rekuperation (Hypercar). Schnelle Strecken behalten ihre Höchstgeschwindigkeit, Stadtkurse bekommen mehr Traktion, wellige Strecken weichere Federn. Die wichtigsten Einstellungen kommen zuerst, jede mit Begründung; geändert wird nur, was etwas bringt. Sturz, Spur und Dämpfer folgen den Regeln der Fahrzeugtechnik (mehr negativer Sturz vorne im Qualifying, mehr Vorspur hinten für Stabilität, weicher bei Regen), nur bei Autos, deren Einstellrichtung bekannt ist.",
            it: "I profili di setup e i setup del Coach IA si adattano all'auto e al circuito: controllo di trazione (TC a bordo, Power cut, Slip Angle), ripartizione di frenata e, a seconda della categoria, ABS (GT3), migrazione di frenata e rigenerazione (Hypercar). I circuiti veloci mantengono la velocità di punta, quelli cittadini guadagnano trazione, quelli sconnessi morbidezza. Le regolazioni più importanti vengono prima, ognuna con il suo motivo; una regolazione cambia solo se porta qualcosa. Campanatura, convergenza e ammortizzatori seguono le regole dell'ingegneria (campanatura anteriore più negativa in qualifica, più convergenza posteriore per la stabilità, più morbidezza sotto la pioggia), solo sulle auto di cui si conosce il verso delle regolazioni.",
          },
          {
            en: "AI Coach and online AI voice: before turning on a paid online service, a window reminds you that every question or line is billed by the provider to your account, and points to the free options (Ollama, local voice).",
            fr: "Coach IA et voix IA en ligne : avant d'activer un service en ligne payant, une fenêtre rappelle que chaque question ou phrase est facturée par le fournisseur sur ton compte, et indique les options gratuites (Ollama, voix locale).",
            es: "Coach IA y voz IA en línea: antes de activar un servicio en línea de pago, una ventana recuerda que cada pregunta o frase la factura el proveedor en tu cuenta, e indica las opciones gratuitas (Ollama, voz local).",
            de: "KI-Coach und KI-Stimme online: Bevor du einen kostenpflichtigen Online-Dienst aktivierst, erinnert ein Fenster daran, dass jede Frage oder jeder Satz vom Anbieter über dein Konto abgerechnet wird, und nennt die kostenlosen Optionen (Ollama, lokale Stimme).",
            it: "Coach IA e voce IA online: prima di attivare un servizio online a pagamento, una finestra ricorda che ogni domanda o frase viene addebitata dal fornitore sul tuo account e indica le opzioni gratuite (Ollama, voce locale).",
          },
          {
            en: "Setup profiles: new “Aggressive” profile (sharp on entry, less assistance), also offered in the AI Coach setup card with the wet option.",
            fr: "Profils de setup : nouveau profil « Agressif » (pointu à l'entrée, moins d'aide), proposé aussi dans la carte de setup du Coach IA avec l'option pluie.",
            es: "Perfiles de setup: nuevo perfil «Agresivo» (incisivo en la entrada, menos ayudas), también en la tarjeta de setup del Coach IA con la opción de lluvia.",
            de: "Setup-Profile: neues Profil „Aggressiv“ (spitz beim Einlenken, weniger Hilfen), auch in der Setup-Karte des KI-Coachs mit der Regen-Option.",
            it: "Profili di setup: nuovo profilo «Aggressivo» (incisivo in inserimento, meno aiuti), proposto anche nella scheda setup del Coach IA con l'opzione pioggia.",
          },
          {
            en: "AI voice: new “Local (this PC)” provider, for a voice server you run on your own computer (Chatterbox, Kokoro…): enter its address. Free and with no key; the text never leaves the PC.",
            fr: "Voix IA : nouveau fournisseur « Local (ce PC) », pour un serveur de voix que tu lances sur ton ordinateur (Chatterbox, Kokoro…) : il suffit d'indiquer son adresse. Gratuit et sans clé, le texte ne sort pas du PC.",
            es: "Voz IA: nuevo proveedor «Local (este PC)», para un servidor de voz que ejecutas en tu ordenador (Chatterbox, Kokoro…): basta con indicar su dirección. Gratis y sin clave; el texto no sale del PC.",
            de: "KI-Stimme: neuer Anbieter „Lokal (dieser PC)“ für einen Sprachserver, den du auf deinem eigenen Rechner startest (Chatterbox, Kokoro …): einfach seine Adresse eintragen. Kostenlos und ohne Schlüssel; der Text verlässt den PC nicht.",
            it: "Voce IA: nuovo fornitore «Locale (questo PC)», per un server vocale che avvii sul tuo computer (Chatterbox, Kokoro…): basta indicarne l'indirizzo. Gratuito e senza chiave; il testo non esce dal PC.",
          },
          {
            en: "Settings overview: the Tablet Race Control card lists the connected tablets, one per line, with the screen each one shows: change it from the list, or turn a tablet's screen off and on with its switch. Tablets already seen stay listed when they are off.",
            fr: "Vue d'ensemble de Configuration : la carte Régie tablette liste les tablettes connectées, une par ligne, avec l'écran affiché par chacune : on le change dans la liste, et un interrupteur coupe ou rallume l'écran de la tablette. Les tablettes déjà vues restent dans la liste quand elles sont éteintes.",
            es: "Vista general de Configuración: la tarjeta Dirección en tableta lista las tabletas conectadas, una por línea, con la pantalla que muestra cada una: se cambia en la lista, y un interruptor apaga o enciende la pantalla de la tableta. Las tabletas ya vistas siguen en la lista cuando están apagadas.",
            de: "Einstellungsübersicht: Die Karte Rennleitung auf Tablet listet die verbundenen Tablets zeilenweise mit dem jeweils angezeigten Bildschirm: In der Liste änderbar, ein Schalter schaltet den Bildschirm des Tablets aus und wieder ein. Bereits gesehene Tablets bleiben ausgeschaltet in der Liste.",
            it: "Panoramica delle impostazioni: la scheda Direzione gara su tablet elenca i tablet collegati, uno per riga, con lo schermo mostrato da ciascuno: si cambia dalla lista, e un interruttore spegne o riaccende lo schermo del tablet. I tablet già visti restano nell'elenco quando sono spenti.",
          },
          {
            en: "Choice cards (engineer's voice, race type, coach presence…): the selected option is now green in every theme.",
            fr: "Cartes de choix (voix de l'ingénieur, type de course, présence du coach…) : l'option retenue est désormais en vert dans tous les thèmes.",
            es: "Tarjetas de elección (voz del ingeniero, tipo de carrera, presencia del coach…): la opción elegida ahora aparece en verde en todos los temas.",
            de: "Auswahlkarten (Stimme des Ingenieurs, Rennart, Coach-Präsenz …): Die gewählte Option ist jetzt in allen Themes grün.",
            it: "Schede di scelta (voce dell'ingegnere, tipo di gara, presenza del coach…): l'opzione scelta ora è verde in tutti i temi.",
          },
          {
            en: "Settings overview: a coloured dot in front of each tablet shows whether it is on (green) or off (red).",
            fr: "Vue d'ensemble de Configuration : une pastille devant chaque tablette indique si elle est allumée (vert) ou éteinte (rouge).",
            es: "Vista general de Configuración: un punto de color delante de cada tableta indica si está encendida (verde) o apagada (rojo).",
            de: "Einstellungsübersicht: Ein farbiger Punkt vor jedem Tablet zeigt, ob es an (grün) oder aus (rot) ist.",
            it: "Panoramica delle impostazioni: un pallino colorato davanti a ogni tablet indica se è acceso (verde) o spento (rosso).",
          },
          {
            en: "AI Coach: automatic reading of answers (🎧) uses Allan when he is the engineer's voice, including the local voice, instead of switching to Henri.",
            fr: "Coach IA : la lecture automatique des réponses (🎧) se fait avec Allan quand c'est la voix de l'ingénieur, voix locale comprise, au lieu de passer à Henri.",
            es: "Coach IA: la lectura automática de las respuestas (🎧) usa a Allan cuando es la voz del ingeniero, incluida la voz local, en lugar de pasar a Henri.",
            de: "KI-Coach: Das automatische Vorlesen der Antworten (🎧) nutzt Allan, wenn er die Stimme des Ingenieurs ist, auch die lokale Stimme, statt zu Henri zu wechseln.",
            it: "Coach IA: la lettura automatica delle risposte (🎧) usa Allan quando è la voce dell'ingegnere, voce locale compresa, invece di passare a Henri.",
          },
          {
            en: "Tablet race control: the tablet page shows the app's new logo.",
            fr: "Régie tablette : la page de la tablette affiche le nouveau logo de l'app.",
            es: "Dirección en tableta: la página de la tableta muestra el nuevo logotipo de la app.",
            de: "Rennleitung auf Tablet: Die Tablet-Seite zeigt das neue Logo der App.",
            it: "Direzione gara su tablet: la pagina del tablet mostra il nuovo logo dell'app.",
          },
          {
            en: "Choice cards: their description shows one sentence per line.",
            fr: "Cartes de choix : leur description s'affiche avec une phrase par ligne.",
            es: "Tarjetas de elección: su descripción muestra una frase por línea.",
            de: "Auswahlkarten: Die Beschreibung zeigt einen Satz pro Zeile.",
            it: "Schede di scelta: la descrizione mostra una frase per riga.",
          },
          {
            en: "On/off switches are green when on, in every theme. In the Settings overview they are red when off, on the cards as on the tool and tablet rows.",
            fr: "Les interrupteurs on/off sont verts quand ils sont actifs, dans tous les thèmes. Dans la vue d'ensemble de Configuration, ils sont rouges quand ils sont coupés, sur les cartes comme sur les lignes des outils et des tablettes.",
            es: "Los interruptores son verdes cuando están activos, en todos los temas. En la vista general de Configuración son rojos cuando están apagados, en las tarjetas y en las líneas de herramientas y tabletas.",
            de: "Ein/Aus-Schalter sind in allen Themes grün, wenn sie an sind. In der Einstellungsübersicht sind sie rot, wenn sie aus sind – auf den Karten wie in den Zeilen der Tools und Tablets.",
            it: "Gli interruttori sono verdi quando sono attivi, in tutti i temi. Nella panoramica delle impostazioni sono rossi quando sono spenti, sulle schede come sulle righe di strumenti e tablet.",
          },
          {
            en: "Launch animation: shows the new logo on a plain background, without the halo or the kerb strip at the bottom.",
            fr: "Animation au lancement : elle affiche le nouveau logo sur un fond uni, sans le halo ni la bande de vibreur en bas.",
            es: "Animación de inicio: muestra el nuevo logotipo sobre un fondo liso, sin el halo ni la franja de piano de abajo.",
            de: "Startanimation: zeigt das neue Logo auf schlichtem Hintergrund, ohne Lichthof und ohne den Randsteinstreifen unten.",
            it: "Animazione di avvio: mostra il nuovo logo su uno sfondo uniforme, senza l'alone né la striscia del cordolo in basso.",
          },
          {
            en: "My tools appears before Tablet Race Control in the Settings overview. Each configured tool has a button to launch it on demand.",
            fr: "Mes outils passe avant Régie tablette dans la vue d’ensemble de Configuration. Un bouton permet de lancer chaque outil configuré à la demande.",
            es: "Mis herramientas aparece antes de Dirección en tableta en la vista general de Configuración. Cada herramienta configurada tiene un botón para abrirla manualmente.",
            de: "Meine Tools steht in der Einstellungsübersicht vor Rennleitung auf Tablet. Jedes konfigurierte Tool lässt sich per Schaltfläche manuell starten.",
            it: "I miei strumenti precede Direzione gara su tablet nella panoramica delle impostazioni. Ogni strumento configurato si può avviare con un pulsante.",
          },
          {
            en: "My tools: each tool has its own switch to open it with LMU or not. A switched-off tool stays in the list and can still be launched by hand.",
            fr: "Mes outils : chaque outil a son interrupteur pour s'ouvrir ou non avec LMU. Un outil coupé reste dans la liste et se lance toujours à la main.",
            es: "Mis herramientas: cada herramienta tiene su interruptor para abrirse o no con LMU. Una herramienta desactivada sigue en la lista y se puede abrir a mano.",
            de: "Meine Tools: Jedes Tool hat einen eigenen Schalter, um es mit LMU zu öffnen oder nicht. Ein ausgeschaltetes Tool bleibt in der Liste und lässt sich weiter manuell starten.",
            it: "I miei strumenti: ogni strumento ha il suo interruttore per aprirsi o no con LMU. Uno strumento spento resta nell'elenco e si può sempre avviare a mano.",
          },
          {
            en: "US Track Pack 3 ready: Watkins Glen and Indianapolis get their flag and their sunrise and sunset times in the race plan. Daytona and Laguna Seca get them too.",
            fr: "US Track Pack 3 prêt : Watkins Glen et Indianapolis ont leur drapeau et leurs heures de lever et de coucher du soleil dans le plan de course. Daytona et Laguna Seca les reçoivent aussi.",
            es: "US Track Pack 3 listo: Watkins Glen e Indianápolis tienen su bandera y sus horas de salida y puesta del sol en el plan de carrera. Daytona y Laguna Seca también.",
            de: "US Track Pack 3 bereit: Watkins Glen und Indianapolis haben ihre Flagge sowie Sonnenauf- und -untergang im Rennplan. Daytona und Laguna Seca ebenfalls.",
            it: "US Track Pack 3 pronto: Watkins Glen e Indianapolis hanno la loro bandiera e gli orari di alba e tramonto nel piano gara. Anche Daytona e Laguna Seca.",
          },
          {
            en: "New Coach page: talk to the AI Coach outside any session (progress, tracks, cars). Name a track and it gets your whole history there.",
            fr: "Nouvelle page Coach : parle au Coach IA hors séance (progression, circuits, voitures). Cite un circuit et il reçoit tout ton historique dessus.",
            es: "Nueva página Coach: habla con el Coach IA fuera de una sesión (progreso, circuitos, coches). Nombra un circuito y recibirá todo tu historial en él.",
            de: "Neue Coach-Seite: Sprich außerhalb einer Sitzung mit dem KI-Coach (Fortschritt, Strecken, Autos). Nenne eine Strecke, und er erhält deine ganze Historie dort.",
            it: "Nuova pagina Coach: parla con il Coach IA fuori da una sessione (progressi, circuiti, auto). Nomina un circuito e riceverà tutto il tuo storico lì.",
          },
          {
            en: "Coach page: a “Full review” button writes a report on your whole history, a “Compare with the community” button ranks your most-driven combos against other drivers, and naming a track adds that comparison too.",
            fr: "Page Coach : un bouton « Bilan complet » rédige un rapport sur tout ton historique, un bouton « Comparer à la communauté » situe tes combos les plus roulés face aux autres pilotes, et citer un circuit ajoute aussi cette comparaison.",
            es: "Página Coach: un botón «Balance completo» redacta un informe sobre todo tu historial, un botón «Comparar con la comunidad» sitúa tus combos más rodados frente a otros pilotos, y nombrar un circuito también añade esa comparación.",
            de: "Coach-Seite: Ein Button „Vollständige Bilanz“ schreibt einen Bericht über deine gesamte Historie, ein Button „Mit der Community vergleichen“ ordnet deine meistgefahrenen Kombos gegenüber anderen Fahrern ein, und eine genannte Strecke fügt diesen Vergleich ebenfalls hinzu.",
            it: "Pagina Coach: un pulsante «Bilancio completo» scrive un rapporto su tutto il tuo storico, un pulsante «Confronta con la community» colloca le tue combo più guidate rispetto agli altri piloti, e nominare un circuito aggiunge anche questo confronto.",
          },
          {
            en: "AI Coach: a “New chat” button clears the conversation, and a class you don't have (e.g. GT2) is no longer swapped for another: the coach says so and offers yours.",
            fr: "Coach IA : un bouton « Nouvelle discussion » vide le fil, et une classe que tu n'as pas (ex. GT2) n'est plus remplacée par une autre : le coach le dit et te propose les tiennes.",
            es: "Coach IA: un botón «Nueva conversación» vacía el hilo, y una clase que no tienes (p. ej. GT2) ya no se sustituye por otra: el coach lo dice y te propone las tuyas.",
            de: "KI-Coach: Ein Button „Neues Gespräch“ leert den Verlauf, und eine Klasse, die du nicht hast (z. B. GT2), wird nicht mehr durch eine andere ersetzt: Der Coach sagt es und schlägt deine vor.",
            it: "Coach IA: un pulsante «Nuova conversazione» svuota il filo, e una classe che non hai (es. GT2) non viene più sostituita da un'altra: il coach lo dice e ti propone le tue.",
          },
          {
            en: "AI Coach: tracks named in answers show their flag, and the community time links to that combo's leaderboard.",
            fr: "Coach IA : les circuits cités dans les réponses ont leur drapeau, et le temps de la communauté renvoie au classement du combo.",
            es: "Coach IA: los circuitos citados en las respuestas muestran su bandera, y el tiempo de la comunidad lleva a la clasificación del combo.",
            de: "KI-Coach: In Antworten genannte Strecken zeigen ihre Flagge, und die Community-Zeit führt zur Rangliste der Kombo.",
            it: "Coach IA: i circuiti citati nelle risposte mostrano la loro bandiera, e il tempo della community porta alla classifica della combo.",
          },
          {
            en: "Coach page: ask for a setup and the coach starts from your saved setup for that car (or the game default), with changes step by step.",
            fr: "Page Coach : demande un setup et le coach part de ton setup enregistré pour cette voiture (ou du setup par défaut du jeu), avec les changements cran par cran.",
            es: "Página Coach: pide un setup y el coach parte de tu setup guardado para ese coche (o del setup por defecto del juego), con los cambios paso a paso.",
            de: "Coach-Seite: Frag nach einem Setup, und der Coach geht von deinem gespeicherten Setup für dieses Auto aus (oder vom Standard-Setup des Spiels), mit den Änderungen Stufe für Stufe.",
            it: "Pagina Coach: chiedi un setup e il coach parte dal tuo setup salvato per quell'auto (o dal setup predefinito del gioco), con le modifiche scatto per scatto.",
          },
          {
            en: "AI with Ollama: the local model is loaded before every request (coach, radio engineer, setup analyses), so a cold model no longer causes errors. The setup analyses show the same “model not loaded” banner as the coach.",
            fr: "IA avec Ollama : le modèle local est chargé avant chaque requête (coach, ingénieur radio, analyses de setup), un modèle pas encore chargé ne provoque plus d'erreur. Les analyses de setup affichent le même bandeau « modèle pas chargé » que le coach.",
            es: "IA con Ollama: el modelo local se carga antes de cada petición (coach, ingeniero de radio, análisis de setup), un modelo aún no cargado ya no provoca errores. Los análisis de setup muestran el mismo aviso «modelo no cargado» que el coach.",
            de: "KI mit Ollama: Das lokale Modell wird vor jeder Anfrage geladen (Coach, Renningenieur, Setup-Analysen), ein noch nicht geladenes Modell verursacht keine Fehler mehr. Die Setup-Analysen zeigen denselben Hinweis „Modell nicht geladen“ wie der Coach.",
            it: "IA con Ollama: il modello locale viene caricato prima di ogni richiesta (coach, ingegnere radio, analisi del setup), un modello non ancora caricato non causa più errori. Le analisi del setup mostrano lo stesso avviso «modello non caricato» del coach.",
          },
          {
            en: "AI Coach: answers listing several cars or tracks come as a bulleted list.",
            fr: "Coach IA : les réponses qui énumèrent plusieurs voitures ou circuits arrivent en liste à puces.",
            es: "Coach IA: las respuestas que enumeran varios coches o circuitos llegan en lista con viñetas.",
            de: "KI-Coach: Antworten, die mehrere Autos oder Strecken aufzählen, kommen als Aufzählung.",
            it: "Coach IA: le risposte che elencano più auto o circuiti arrivano come elenco puntato.",
          },
          {
            en: "AI Coach: outside a session, your push-to-talk (key or wheel button) dictates your question to the coach on screen. On track, it still talks to the engineer.",
            fr: "Coach IA : hors séance, ton push-to-talk (touche ou bouton du volant) dicte ta question au coach affiché. En piste, il parle toujours à l'ingénieur.",
            es: "Coach IA: fuera de sesión, tu push-to-talk (tecla o botón del volante) dicta tu pregunta al coach en pantalla. En pista, sigue hablando con el ingeniero.",
            de: "KI-Coach: Außerhalb einer Sitzung diktiert dein Push-to-Talk (Taste oder Lenkradknopf) deine Frage an den angezeigten Coach. Auf der Strecke spricht er weiter mit dem Ingenieur.",
            it: "Coach IA: fuori sessione, il tuo push-to-talk (tasto o pulsante del volante) detta la domanda al coach a schermo. In pista parla sempre con l'ingegnere.",
          },
          {
            en: "Coach page: questions about the community's cars (most used, fastest in a class) get the community car index.",
            fr: "Page Coach : les questions sur les voitures de la communauté (les plus utilisées, les plus rapides d'une classe) reçoivent l'index des voitures de la communauté.",
            es: "Página Coach: las preguntas sobre los coches de la comunidad (los más usados, los más rápidos de una clase) reciben el índice de coches de la comunidad.",
            de: "Coach-Seite: Fragen zu den Autos der Community (meistgenutzt, schnellste einer Klasse) erhalten den Community-Autoindex.",
            it: "Pagina Coach: le domande sulle auto della community (le più usate, le più veloci di una classe) ricevono l'indice delle auto della community.",
          },
          {
            en: "AI Coach: answers can include a chart (bars or lines) to compare tracks, cars or laps.",
            fr: "Coach IA : les réponses peuvent contenir un graphique (barres ou courbes) pour comparer circuits, voitures ou tours.",
            es: "Coach IA: las respuestas pueden incluir un gráfico (barras o líneas) para comparar circuitos, coches o vueltas.",
            de: "KI-Coach: Antworten können ein Diagramm (Balken oder Linien) enthalten, um Strecken, Autos oder Runden zu vergleichen.",
            it: "Coach IA: le risposte possono contenere un grafico (barre o linee) per confrontare circuiti, auto o giri.",
          },
          {
            en: "Coach page: “who is fastest at Spa in Hypercar?” gets the community leaderboard and the OhneSpeed times, even without a lap of yours there. Your records are also placed against the OhneSpeed tiers.",
            fr: "Page Coach : « qui est le plus rapide à Spa en Hypercar ? » reçoit le classement communautaire et les temps OhneSpeed, même sans tour de ta part. Tes records sont aussi situés par rapport aux paliers OhneSpeed.",
            es: "Página Coach: «¿quién es el más rápido en Spa en Hypercar?» recibe la clasificación de la comunidad y los tiempos OhneSpeed, aunque no tengas vueltas allí. Tus récords también se sitúan frente a los niveles OhneSpeed.",
            de: "Coach-Seite: „Wer ist in Spa im Hypercar am schnellsten?“ erhält die Community-Rangliste und die OhneSpeed-Zeiten, auch ohne eigene Runde dort. Deine Rekorde werden auch an den OhneSpeed-Stufen gemessen.",
            it: "Pagina Coach: «chi è il più veloce a Spa in Hypercar?» riceve la classifica della community e i tempi OhneSpeed, anche senza un tuo giro lì. I tuoi record sono anche confrontati con i livelli OhneSpeed.",
          },
          {
            en: "Coach page: the community leader is highlighted (country, avatar), with their sectors, and compared with your time on the same combo. With no lap there, the coach estimates your time from your pace in that class.",
            fr: "Page Coach : le leader de la communauté est mis en avant (pays, avatar), avec ses secteurs, et comparé à ton temps sur le même combo. Sans tour dessus, le coach estime ton temps d'après ton rythme dans cette classe.",
            es: "Página Coach: el líder de la comunidad aparece destacado (país, avatar), con sus sectores, y comparado con tu tiempo en el mismo combo. Sin vueltas allí, el coach estima tu tiempo según tu ritmo en esa clase.",
            de: "Coach-Seite: Der Community-Leader wird hervorgehoben (Land, Avatar), mit seinen Sektoren, und mit deiner Zeit auf derselben Kombo verglichen. Ohne Runde dort schätzt der Coach deine Zeit nach deinem Tempo in dieser Klasse.",
            it: "Pagina Coach: il leader della community è in evidenza (paese, avatar), con i suoi settori, e confrontato con il tuo tempo sulla stessa combo. Senza un giro lì, il coach stima il tuo tempo dal tuo ritmo in quella classe.",
          },
          {
            en: "AI Coach with Ollama: it tells you when the local model is not loaded yet, and a button loads it before your first question.",
            fr: "Coach IA avec Ollama : il signale quand le modèle local n'est pas encore chargé, et un bouton le charge avant ta première question.",
            es: "Coach IA con Ollama: avisa cuando el modelo local aún no está cargado, y un botón lo carga antes de tu primera pregunta.",
            de: "KI-Coach mit Ollama: Er zeigt an, wenn das lokale Modell noch nicht geladen ist, und ein Knopf lädt es vor deiner ersten Frage.",
            it: "Coach IA con Ollama: segnala quando il modello locale non è ancora caricato, e un pulsante lo carica prima della tua prima domanda.",
          },
          {
            en: "Shared setups: on the website, “Open in the app” saves the setup straight into the right game folder. Before saving, in the app or from the site, you can rename the file.",
            fr: "Setups partagés : sur le site, « Ouvrir dans l'app » enregistre le setup directement dans le bon dossier du jeu. Avant l'enregistrement, dans l'app comme depuis le site, tu peux renommer le fichier.",
            es: "Setups compartidos: en la web, «Abrir en la app» guarda el setup directamente en la carpeta correcta del juego. Antes de guardarlo, en la app o desde la web, puedes renombrar el archivo.",
            de: "Geteilte Setups: Auf der Website speichert „In der App öffnen“ das Setup direkt im richtigen Spielordner. Vor dem Speichern kannst du die Datei umbenennen, in der App wie von der Website aus.",
            it: "Setup condivisi: sul sito, «Apri nell'app» salva il setup direttamente nella cartella giusta del gioco. Prima del salvataggio, nell'app come dal sito, puoi rinominare il file.",
          },
          {
            en: "Launching the app a second time brings the open window back to the front instead of starting a second copy.",
            fr: "Relancer l'app alors qu'elle est déjà ouverte ramène sa fenêtre au premier plan, au lieu d'en ouvrir une seconde.",
            es: "Volver a abrir la app cuando ya está abierta trae su ventana al frente, en lugar de abrir una segunda.",
            de: "Ein erneuter Start der bereits geöffneten App holt ihr Fenster nach vorn, statt eine zweite zu öffnen.",
            it: "Riaprire l'app quando è già aperta riporta la sua finestra in primo piano, invece di aprirne una seconda.",
          },
          {
            en: "Overlays: new “Stint laps” widget listing your lap times since you left the pits, with the gap to the stint best, the average and your previous stints.",
            fr: "Overlays : nouveau widget « Tours du relais » qui liste tes chronos depuis la sortie des stands, avec l'écart au meilleur du relais, la moyenne et tes relais précédents.",
            es: "Overlays: nuevo widget «Vueltas del relevo» que lista tus tiempos desde la salida de boxes, con la diferencia a la mejor del relevo, la media y tus relevos anteriores.",
            de: "Overlays: neues Widget „Stint-Runden“ mit deinen Rundenzeiten seit der Boxenausfahrt, dem Abstand zur besten Stint-Runde, dem Schnitt und deinen früheren Stints.",
            it: "Overlay: nuovo widget «Giri dello stint» che elenca i tuoi tempi dall'uscita dai box, con il distacco dal migliore dello stint, la media e gli stint precedenti.",
          },
          {
            en: "Overlays: new “Game chat” widget showing the game's text chat wherever you want on screen. Read-only.",
            fr: "Overlays : nouveau widget « Chat du jeu » qui affiche le chat texte du jeu où tu veux à l'écran. Lecture seule.",
            es: "Overlays: nuevo widget «Chat del juego» que muestra el chat de texto del juego donde quieras en pantalla. Solo lectura.",
            de: "Overlays: neues Widget „Spiel-Chat“, das den Text-Chat des Spiels dort zeigt, wo du willst. Nur lesen.",
            it: "Overlay: nuovo widget «Chat del gioco» che mostra la chat di testo del gioco dove vuoi sullo schermo. Sola lettura.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            en: "Radio button: a beep now sounds when the mic opens and when your sentence is sent; you can turn it off in Configuration.",
            fr: "Bouton radio : un bip sonne désormais à l'ouverture du micro et à l'envoi de ta phrase ; il se coupe dans la Configuration.",
            es: "Botón de radio: ahora suena un pitido al abrir el micro y al enviar tu frase; se puede desactivar en la Configuración.",
            de: "Funktaste: Ein Piepton ertönt jetzt beim Öffnen des Mikros und beim Senden deines Satzes; abschaltbar in der Konfiguration.",
            it: "Pulsante radio: ora un bip suona all'apertura del microfono e all'invio della frase; si disattiva nella Configurazione.",
            pt: "Botão de rádio: agora um bipe soa ao abrir o microfone e ao enviar a frase; pode ser desligado na Configuração.",
          },
          {
            en: "Engineer: a lone “uh” or a phantom sentence made up from noise no longer gets an answer.",
            fr: "Ingénieur : un « euh » seul ou une phrase fantôme inventée sur un bruit ne reçoit plus de réponse.",
            es: "Ingeniero: un «eh» suelto o una frase fantasma inventada a partir de un ruido ya no recibe respuesta.",
            de: "Renningenieur: Ein einzelnes „äh“ oder ein aus Geräusch erfundener Phantomsatz bekommt keine Antwort mehr.",
            it: "Ingegnere: un «ehm» isolato o una frase fantasma inventata da un rumore non riceve più risposta.",
            pt: "Engenheiro: um «hã» sozinho ou uma frase fantasma inventada a partir de um ruído não recebe mais resposta.",
          },
          {
            en: "Corner coach: 6 hand-written phrasings per tip instead of 3. The “Varied wording (via AI)” option is gone.",
            fr: "Coach par virage : 6 formulations écrites à la main par conseil au lieu de 3. L'option « Phrases variées (via IA) » disparaît.",
            es: "Coach por curva: 6 formulaciones escritas a mano por consejo en lugar de 3. Desaparece la opción «Frases variadas (vía IA)».",
            de: "Kurven-Coach: 6 handgeschriebene Formulierungen pro Tipp statt 3. Die Option „Variierte Ansagen (via KI)“ entfällt.",
            it: "Coach per curva: 6 formulazioni scritte a mano per consiglio invece di 3. L'opzione «Frasi variate (tramite IA)» scompare.",
          },
          {
            en: "Penalties: the engineer gives the type and the reason, without explaining how to serve it.",
            fr: "Pénalités : l'ingénieur annonce le type et la cause, sans expliquer comment la purger.",
            es: "Penalizaciones: el ingeniero anuncia el tipo y la causa, sin explicar cómo cumplirla.",
            de: "Strafen: Der Ingenieur nennt Art und Grund, ohne zu erklären, wie man sie absitzt.",
            it: "Penalità: l'ingegnere annuncia il tipo e la causa, senza spiegare come scontarla.",
          },
          {
            en: "Race control: each screen in the tablet list now has its icon, the same as on the tablet.",
            fr: "Régie : chaque écran de la liste des tablettes a maintenant son icône, la même que sur la tablette.",
            es: "Dirección de carrera: cada pantalla de la lista de tabletas tiene ahora su icono, el mismo que en la tableta.",
            de: "Rennleitung: Jeder Bildschirm in der Tablet-Liste hat jetzt sein Symbol, dasselbe wie auf dem Tablet.",
            it: "Direzione gara: ogni schermata nell'elenco dei tablet ha ora la sua icona, la stessa del tablet.",
          },
          {
            en: "Setups page: the search and type filter start empty again when you come back to the page from the menu.",
            fr: "Page Setups : la recherche et le filtre de type repartent à vide quand on revient sur la page par le menu.",
            es: "Página Setups: la búsqueda y el filtro de tipo vuelven a estar vacíos al volver a la página desde el menú.",
            de: "Seite Setups: Suche und Typfilter sind wieder leer, wenn du die Seite über das Menü erneut öffnest.",
            it: "Pagina Setups: la ricerca e il filtro per tipo ripartono vuoti quando si torna alla pagina dal menu.",
          },
          {
            en: "Community leaderboard: the link to the online leaderboard now sits on the right of the page header.",
            fr: "Classement communauté : le lien vers le classement en ligne est désormais à droite de l'en-tête.",
            es: "Clasificación de la comunidad: el enlace a la clasificación en línea está ahora a la derecha del encabezado.",
            de: "Community-Rangliste: Der Link zur Online-Rangliste steht jetzt rechts in der Kopfzeile.",
            it: "Classifica della community: il link alla classifica online è ora a destra dell'intestazione.",
          },
          {
            en: "AI voice: the paid-service notice now explains that “Prepare the voice” pays for the usual phrases once, then replays them for free.",
            fr: "Voix IA : l'avertissement de service payant explique que « Préparer la voix » paie une fois les phrases habituelles, puis les rejoue gratuitement.",
            es: "Voz IA: el aviso de servicio de pago explica que «Preparar la voz» paga una sola vez las frases habituales y luego las reproduce gratis.",
            de: "KI-Stimme: Der Hinweis zum kostenpflichtigen Dienst erklärt, dass „Stimme vorbereiten“ die üblichen Sätze einmal bezahlt und sie danach kostenlos abspielt.",
            it: "Voce IA: l'avviso di servizio a pagamento spiega che «Prepara la voce» paga una sola volta le frasi abituali e poi le riproduce gratis.",
          },
          {
            en: "Overlays: opacity now only fades the widget background. Text and graphs stay fully visible.",
            fr: "Overlays : l'opacité ne rend plus transparent que le fond des widgets. Le texte et les graphiques restent bien lisibles.",
            es: "Overlays: la opacidad ahora solo vuelve transparente el fondo de los widgets. El texto y los gráficos siguen bien visibles.",
            de: "Overlays: Die Deckkraft macht jetzt nur noch den Hintergrund der Widgets transparent. Text und Grafiken bleiben gut lesbar.",
            it: "Overlay: l'opacità ora rende trasparente solo lo sfondo dei widget. Testo e grafici restano ben leggibili.",
          },
          {
            en: "Overlays: a “Disable all” button next to the Active filter turns every widget off at once. Your active widgets now also show up when the app starts, without going through the Overlays page.",
            fr: "Overlays : un bouton « Tout désactiver » à côté du filtre Actifs coupe tous les widgets d'un coup. Tes widgets actifs s'affichent aussi dès le démarrage de l'app, sans passer par la page Overlays.",
            es: "Overlays: un botón «Desactivar todo» junto al filtro Activos apaga todos los widgets de golpe. Tus widgets activos también aparecen al iniciar la app, sin pasar por la página Overlays.",
            de: "Overlays: Ein Button „Alle deaktivieren“ neben dem Filter Aktiv schaltet alle Widgets auf einmal aus. Deine aktiven Widgets erscheinen jetzt auch beim App-Start, ohne Umweg über die Overlays-Seite.",
            it: "Overlay: un pulsante «Disattiva tutto» accanto al filtro Attivi spegne tutti i widget in un colpo. I tuoi widget attivi compaiono anche all'avvio dell'app, senza passare dalla pagina Overlay.",
          },
          {
            en: "Overlay profiles: picking “— Profile —” turns the current profile off. The “Start with a ready-made profile” block is gone; ready-made profiles stay in the “New profile” window. Use the disk button to “Save as profile…”.",
            fr: "Profils d'overlays : choisir « — Profil — » désactive le profil en cours. Le bloc « Démarrer avec un profil tout fait » disparaît ; les profils tout faits restent dans la fenêtre « Nouveau profil ». La disquette propose « Enregistrer comme profil… ».",
            es: "Perfiles de overlays: elegir «— Perfil —» desactiva el perfil actual. El bloque «Empezar con un perfil predefinido» desaparece; los perfiles predefinidos siguen en la ventana «Nuevo perfil». El disquete ofrece «Guardar como perfil…».",
            de: "Overlay-Profile: „— Profil —“ wählen schaltet das aktuelle Profil aus. Der Block „Mit einem fertigen Profil starten“ entfällt; fertige Profile bleiben im Fenster „Neues Profil“. Die Diskette bietet „Als Profil speichern…“.",
            it: "Profili overlay: scegliere «— Profilo —» disattiva il profilo attuale. Il blocco «Inizia con un profilo pronto» sparisce; i profili pronti restano nella finestra «Nuovo profilo». Il dischetto propone «Salva come profilo…».",
          },
          {
            en: "Widgets by address: the “second screen” option is gone, it was not needed. Addresses are for OBS; for dual or triple screens, place the widget on the screen you want in Edit mode.",
            fr: "Widgets par adresse : l'option « 2ᵉ écran » disparaît, elle ne servait pas. Les adresses sont pour OBS ; en double ou triple écran, place le widget sur l'écran voulu en Mode Édition.",
            es: "Widgets por dirección: la opción «2.ª pantalla» desaparece, no hacía falta. Las direcciones son para OBS; con doble o triple pantalla, coloca el widget en la pantalla que quieras en Modo Edición.",
            de: "Widgets per Adresse: Die Option „2. Bildschirm“ entfällt, sie war unnötig. Adressen sind für OBS; bei Doppel- oder Dreifachbildschirm platzierst du das Widget im Bearbeitungsmodus auf dem gewünschten Bildschirm.",
            it: "Widget per indirizzo: l'opzione «2º schermo» sparisce, non serviva. Gli indirizzi sono per OBS; con doppio o triplo schermo, posiziona il widget sullo schermo voluto in Modalità Modifica.",
          },
          {
            en: "Settings: the switch that turns on your engineer's voice is now at the top right of the “Engineer / spotter” page.",
            fr: "Configuration : l'interrupteur qui allume la voix de ton ingénieur est maintenant en haut à droite de la page « Ingénieur / spotter ».",
            es: "Ajustes: el interruptor que activa la voz de tu ingeniero está ahora arriba a la derecha de la página «Ingeniero / spotter».",
            de: "Einstellungen: Der Schalter für die Stimme deines Ingenieurs sitzt jetzt oben rechts auf der Seite „Ingenieur / Spotter“.",
            it: "Impostazioni: l'interruttore che attiva la voce del tuo ingegnere ora è in alto a destra nella pagina «Ingegnere / spotter».",
          },
          {
            en: "Settings overview: reorder My tools and your tablets by dragging the handle (or with the ↑ ↓ keys). Tools open with LMU in this order.",
            fr: "Vue d'ensemble de la Config : classe Mes outils et tes tablettes en glissant la poignée (ou avec les flèches ↑ ↓). Les outils s'ouvrent avec LMU dans cet ordre.",
            es: "Resumen de ajustes: ordena Mis herramientas y tus tabletas arrastrando el asa (o con las flechas ↑ ↓). Las herramientas se abren con LMU en este orden.",
            de: "Einstellungsübersicht: Sortiere Meine Tools und deine Tablets, indem du den Griff ziehst (oder mit ↑ ↓). Die Tools starten in dieser Reihenfolge mit LMU.",
            it: "Panoramica impostazioni: ordina I miei strumenti e i tuoi tablet trascinando la maniglia (o con le frecce ↑ ↓). Gli strumenti si aprono con LMU in quest'ordine.",
          },
          {
            en: "AI coach: the setting for the AI that answers your questions in the race is explained more clearly.",
            fr: "Coach IA : le réglage de l'IA qui répond à tes questions en course est expliqué plus clairement.",
            es: "Coach IA: el ajuste de la IA que responde a tus preguntas en carrera se explica con más claridad.",
            de: "KI-Coach: Die Einstellung der KI, die deine Fragen im Rennen beantwortet, ist jetzt klarer erklärt.",
            it: "Coach IA: l'impostazione dell'IA che risponde alle tue domande in gara è spiegata in modo più chiaro.",
          },
          {
            en: "Overlays: ready-made profiles now lay out their widgets around the screen edges, without stacking them on top of each other.",
            fr: "Overlays : les profils tout faits rangent leurs widgets sur les bords de l'écran, sans les empiler les uns sur les autres.",
            es: "Overlays: los perfiles predefinidos colocan sus widgets en los bordes de la pantalla, sin apilarlos unos sobre otros.",
            de: "Overlays: Fertige Profile ordnen ihre Widgets an den Bildschirmrändern an, ohne sie übereinander zu stapeln.",
            it: "Overlay: i profili pronti dispongono i widget sui bordi dello schermo, senza sovrapporli.",
          },
          {
            en: "Overlays: a simpler page with ready-made profiles (race, endurance, qualifying, stream) and widgets sorted by theme. Four duplicate widgets are merged into others: 22 widgets instead of 26, your layouts are kept.",
            fr: "Overlays : page plus simple, avec des profils tout faits (course, endurance, qualif, stream) et des widgets rangés par thème. Quatre widgets en double sont fusionnés dans d'autres : 22 widgets au lieu de 26, tes dispositions sont conservées.",
            es: "Overlays: página más sencilla, con perfiles listos (carrera, resistencia, clasificación, stream) y widgets ordenados por tema. Cuatro widgets duplicados se fusionan con otros: 22 widgets en lugar de 26, se conservan tus disposiciones.",
            de: "Overlays: einfachere Seite mit fertigen Profilen (Rennen, Langstrecke, Qualifying, Stream) und nach Thema sortierten Widgets. Vier doppelte Widgets sind in andere eingegangen: 22 statt 26 Widgets, deine Anordnungen bleiben erhalten.",
            it: "Overlay: pagina più semplice, con profili pronti (gara, endurance, qualifica, stream) e widget ordinati per tema. Quattro widget doppi sono stati uniti ad altri: 22 widget invece di 26, le tue disposizioni restano.",
          },
          {
            en: "Overlays: more information in the widgets — class-only standings and penalties, lapped cars in the relative, rival trend, virtual energy and pit window, tyre wear per lap, time left and stint in Session.",
            fr: "Overlays : plus d'infos dans les widgets — classement par classe et pénalités, voitures à un tour dans le relatif, tendance du rival, énergie virtuelle et fenêtre d'arrêt, usure des pneus par tour, temps restant et relais dans Séance.",
            es: "Overlays: más información en los widgets — clasificación por clase y penalizaciones, coches doblados en el relativo, tendencia del rival, energía virtual y ventana de parada, desgaste por vuelta, tiempo restante y relevo en Sesión.",
            de: "Overlays: mehr Infos in den Widgets — Wertung nach Klasse und Strafen, überrundete Autos im Relativ, Trend zum Rivalen, virtuelle Energie und Boxenfenster, Reifenverschleiß pro Runde, Restzeit und Stint in Session.",
            it: "Overlay: più informazioni nei widget — classifica per classe e penalità, auto doppiate nel relativo, tendenza del rivale, energia virtuale e finestra di sosta, usura gomme per giro, tempo restante e stint in Sessione.",
          },
          {
            en: "Engineer: the welcome to the track is now also said before a race with no practice or qualifying, up to the formation lap.",
            fr: "Ingénieur : l'accueil au circuit est aussi dit avant une course sans essais ni qualifs, jusqu'au tour de formation.",
            es: "Ingeniero: la bienvenida al circuito también se dice antes de una carrera sin libres ni clasificación, hasta la vuelta de formación.",
            de: "Ingenieur: Die Begrüßung an der Strecke kommt jetzt auch vor einem Rennen ohne Training und Qualifying, bis zur Formationsrunde.",
            it: "Ingegnere: il benvenuto al circuito arriva anche prima di una gara senza prove né qualifiche, fino al giro di formazione.",
          },
          {
            en: "Live: the plugin tutorial only appears when the game is not detected, and opens by itself if the plugin is installed but disabled in the game.",
            fr: "Live : le tutoriel du plugin n'apparaît plus que si le jeu n'est pas détecté, et s'ouvre tout seul si le plugin est installé mais désactivé dans le jeu.",
            es: "Live: el tutorial del plugin solo aparece si no se detecta el juego, y se abre solo si el plugin está instalado pero desactivado en el juego.",
            de: "Live: Die Plugin-Anleitung erscheint nur noch, wenn das Spiel nicht erkannt wird, und öffnet sich von selbst, wenn das Plugin installiert, aber im Spiel deaktiviert ist.",
            it: "Live: il tutorial del plugin appare solo se il gioco non viene rilevato, e si apre da solo se il plugin è installato ma disattivato nel gioco.",
          },
          {
            en: "Live tab: it no longer lights up red while the game is running unless you have opened it.",
            fr: "Onglet Live : il ne s'allume plus en rouge quand le jeu tourne tant que tu ne l'as pas ouvert.",
            es: "Pestaña Live: ya no se ilumina en rojo con el juego en marcha mientras no la abras.",
            de: "Live-Tab: Er leuchtet bei laufendem Spiel nicht mehr rot, solange du ihn nicht geöffnet hast.",
            it: "Scheda Live: non si accende più di rosso a gioco avviato finché non la apri.",
          },
          {
            en: "Pit orders by voice: “say yes to confirm” now really listens, even without a wake word. Press nothing, just answer.",
            fr: "Ordres du stand à la voix : « dis oui pour confirmer » écoute vraiment, même sans mot déclencheur. Rien à presser, il suffit de répondre.",
            es: "Órdenes de boxes por voz: «di sí para confirmar» ahora escucha de verdad, incluso sin palabra de activación. No hay que pulsar nada, basta con responder.",
            de: "Boxenanweisungen per Stimme: „Sag Ja zum Bestätigen“ hört jetzt wirklich zu, auch ohne Aktivierungswort. Nichts zu drücken, einfach antworten.",
            it: "Ordini ai box a voce: «dì sì per confermare» ora ascolta davvero, anche senza parola di attivazione. Niente da premere, basta rispondere.",
          },
          {
            en: "Radio a bit more reactive: the “pit lane” sound treatment is rendered once per phrase instead of on every playback, both speech recognitions run at the same time, and pre-synthesis stops as soon as a real call is waiting.",
            fr: "Radio un peu plus réactive : l'habillage « radio stand » n'est rendu qu'une fois par phrase au lieu de chaque lecture, les deux reconnaissances vocales tournent en même temps, et la pré-synthèse s'arrête dès qu'une vraie annonce attend.",
            es: "Radio algo más reactiva: el efecto «radio de boxes» se renderiza una vez por frase en lugar de en cada reproducción, los dos reconocimientos de voz van a la vez y la presíntesis se detiene en cuanto espera un aviso real.",
            de: "Funk etwas reaktiver: Der „Boxenfunk“-Klang wird einmal pro Satz statt bei jeder Wiedergabe gerendert, beide Spracherkennungen laufen gleichzeitig, und die Vor-Synthese stoppt, sobald eine echte Ansage wartet.",
            it: "Radio un po' più reattiva: l'effetto «radio dei box» viene reso una volta per frase invece che a ogni lettura, i due riconoscimenti vocali girano insieme e la pre-sintesi si ferma appena un annuncio vero è in attesa.",
          },
          {
            en: "Settings: “How does it work?” for the AI Coach and the Engineer / spotter now sits in the page title, next to the on/off switch, instead of taking a line of its own.",
            fr: "Réglages : « Comment ça marche ? » du Coach IA et de l'Ingénieur / spotter passe dans le titre de la page, à côté de l'interrupteur, au lieu de prendre une ligne à lui seul.",
            es: "Ajustes: «¿Cómo funciona?» del Coach IA y del Ingeniero / spotter pasa al título de la página, junto al interruptor, en lugar de ocupar una línea propia.",
            de: "Einstellungen: „Wie funktioniert das?“ beim KI-Coach und bei Ingenieur / Spotter steht jetzt im Seitentitel neben dem Schalter, statt eine eigene Zeile zu belegen.",
            it: "Impostazioni: «Come funziona?» del Coach IA e dell'Ingegnere / spotter passa nel titolo della pagina, accanto all'interruttore, invece di occupare una riga a sé.",
          },
          {
            en: "Settings: the open step of Engineer / spotter and the unfolded “Launch my tools with LMU” list stand out better, with a thicker, brighter frame and no coloured background behind the title.",
            fr: "Réglages : l'étape ouverte d'Ingénieur / spotter et la liste dépliée de « Lancer mes outils avec LMU » ressortent mieux, avec un cadre plus épais et plus vif, sans fond coloré derrière le titre.",
            es: "Ajustes: el paso abierto de Ingeniero / spotter y la lista desplegada de «Abrir mis herramientas con LMU» destacan mejor, con un marco más grueso y vivo, sin fondo de color tras el título.",
            de: "Einstellungen: Der geöffnete Schritt von Ingenieur / Spotter und die aufgeklappte Liste „Meine Tools mit LMU starten“ heben sich besser ab, mit einem dickeren, kräftigeren Rahmen und ohne farbigen Hintergrund hinter dem Titel.",
            it: "Impostazioni: il passo aperto di Ingegnere / spotter e l'elenco aperto di «Avvia i miei strumenti con LMU» risaltano meglio, con una cornice più spessa e più viva, senza sfondo colorato dietro il titolo.",
          },
          {
            en: "Derek voice: when a new version of the voice pack comes with an app update, it now downloads on its own in the background at launch, without a click. The old voice is used until it is replaced.",
            fr: "Voix Derek : quand une mise à jour de l'app apporte une nouvelle version du paquet de voix, celle-ci se télécharge toute seule en arrière-plan au lancement, sans clic. L'ancienne voix sert jusqu'au remplacement.",
            es: "Voz Derek: cuando una actualización de la app trae una nueva versión del paquete de voz, se descarga sola en segundo plano al iniciar, sin clic. La voz anterior se usa hasta que se sustituye.",
            de: "Stimme Derek: Bringt ein App-Update eine neue Version des Sprachpakets mit, lädt sie sich beim Start von selbst im Hintergrund herunter, ohne Klick. Bis zum Austausch wird die alte Stimme verwendet.",
            it: "Voce Derek: quando un aggiornamento dell'app porta una nuova versione del pacchetto vocale, si scarica da sola in background all'avvio, senza clic. La voce precedente resta in uso fino alla sostituzione.",
          },
          {
            en: "Faster cars coming: the race engineer only says the class (“Hypercar behind”), no longer the side, which changed too quickly.",
            fr: "Voitures plus rapides qui arrivent : l'ingénieur ne dit plus que la classe (« Hypercar derrière »), plus le côté, qui changeait trop vite.",
            es: "Coches más rápidos que llegan: el ingeniero solo dice la clase («Hypercar detrás»), ya no el lado, que cambiaba demasiado rápido.",
            de: "Schnellere Autos von hinten: Der Renningenieur nennt nur noch die Klasse („Hypercar von hinten“), nicht mehr die Seite, die zu schnell wechselte.",
            it: "Auto più veloci in arrivo: l'ingegnere dice solo la classe («Hypercar dietro»), non più il lato, che cambiava troppo in fretta.",
          },
          {
            en: "“Car coming, wait” after a stop now says when: before you rejoin the track, or before you get going again.",
            fr: "« Voiture qui arrive, attends » après un arrêt précise maintenant : avant de retourner sur la piste, ou avant de te relancer.",
            es: "«Viene un coche, espera» tras una parada ahora precisa: antes de volver a la pista, o antes de arrancar.",
            de: "„Auto kommt, warte“ nach einem Stillstand sagt jetzt, wann: bevor du auf die Strecke zurückfährst oder wieder losfährst.",
            it: "«Arriva una macchina, aspetta» dopo una sosta in pista ora precisa: prima di rientrare in pista, o prima di ripartire.",
          },
          {
            en: "No more duplicates: penalties, disqualification are left to LMU's race director when it is on, and track limits warnings too when it is set to full. The app keeps what it alone says: how to serve a penalty, that it is served, and the cut pace.",
            fr: "Plus de doublons : pénalités, disqualification sont laissés au directeur de course de LMU quand il est actif, et les avertissements de limites de piste aussi quand il est réglé sur « complet ». L'app garde ce qu'elle dit seule : comment purger une pénalité, sa purge, et le rythme des coupures.",
            es: "Sin duplicados: las penalizaciones, la descalificación quedan en manos del director de carrera de LMU cuando está activo, y los avisos de límites de pista también si está en «completo». La app mantiene lo que dice sola: cómo cumplir una penalización, su cumplimiento y el ritmo de los cortes.",
            de: "Keine Doppelansagen mehr: Strafen, Disqualifikation überlässt die App dem LMU-Rennleiter, wenn er aktiv ist, Track-Limits-Warnungen auch, wenn er auf „voll“ steht. Sie behält, was nur sie sagt: wie eine Strafe abzusitzen ist, dass sie abgesessen ist, und den Rhythmus der Streckenkürzungen.",
            it: "Niente più doppioni: penalità, squalifica restano al direttore di gara di LMU quando è attivo, e anche gli avvisi sui limiti della pista se è su «completo». L'app tiene ciò che dice da sola: come scontare una penalità, l'avvenuto sconto e il ritmo dei tagli.",
          },
          {
            en: "Le Mans Ultimate's voices: the option and the warning banner are gone. The app follows the game's settings: race director or spotter on in LMU, it leaves them their calls; off, it speaks instead.",
            fr: "Voix de Le Mans Ultimate : l'option et le bandeau d'avertissement disparaissent. L'app suit les réglages du jeu : directeur de course ou spotter activé dans LMU, elle lui laisse ses annonces ; coupé, elle parle à sa place.",
            es: "Voces de Le Mans Ultimate: la opción y el aviso desaparecen. La app sigue los ajustes del juego: director de carrera o spotter activado en LMU, le deja sus avisos; desactivado, habla en su lugar.",
            de: "Stimmen von Le Mans Ultimate: Option und Warnbanner entfallen. Die App folgt den Spieleinstellungen: Rennleiter oder Spotter in LMU an, lässt sie ihnen ihre Ansagen; aus, spricht sie selbst.",
            it: "Voci di Le Mans Ultimate: l'opzione e il banner di avviso spariscono. L'app segue le impostazioni del gioco: direttore di gara o spotter attivo in LMU, gli lascia i suoi annunci; disattivato, parla al suo posto.",
          },
          {
            en: "Derek's voice: when the race engineer adds your first name (“Chris, formation lap…”), Derek says the message without it instead of switching to the local voice.",
            fr: "Voix de Derek : quand l'ingénieur ajoute ton prénom (« Chris, tour de formation… »), Derek dit le message sans lui au lieu de passer à la voix locale.",
            es: "Voz de Derek: cuando el ingeniero añade tu nombre («Chris, vuelta de formación…»), Derek dice el mensaje sin él en lugar de pasar a la voz local.",
            de: "Dereks Stimme: Wenn der Renningenieur deinen Vornamen hinzufügt („Chris, Formationsrunde …“), sagt Derek die Meldung ohne ihn, statt zur lokalen Stimme zu wechseln.",
            it: "Voce di Derek: quando l'ingegnere aggiunge il tuo nome («Chris, giro di formazione…»), Derek dice il messaggio senza di esso invece di passare alla voce locale.",
          },
          {
            en: "Proximity spotter: no more settings to fill in. It uses each car's class from the game to know its length (Hypercar, LMP2, GT…), and the other values are fixed.",
            fr: "Spotter de proximité : plus aucun réglage à remplir. Il prend la classe de chaque voiture dans le jeu pour connaître sa longueur (Hypercar, LMP2, GT…), et les autres valeurs sont fixes.",
            es: "Spotter de proximidad: ya no hay ajustes que rellenar. Usa la clase de cada coche del juego para conocer su longitud (Hypercar, LMP2, GT…), y los demás valores son fijos.",
            de: "Nahbereichs-Spotter: keine Einstellungen mehr auszufüllen. Er nimmt die Klasse jedes Autos aus dem Spiel, um seine Länge zu kennen (Hypercar, LMP2, GT…), die übrigen Werte sind fest.",
            it: "Spotter di prossimità: niente più impostazioni da compilare. Usa la classe di ogni auto presa dal gioco per conoscerne la lunghezza (Hypercar, LMP2, GT…), e gli altri valori sono fissi.",
          },
          {
            en: "Track welcome: it is no longer lost when another rule holds it back at that moment; it is tried again for 30 seconds.",
            fr: "Accueil au circuit : il n'est plus perdu quand une autre règle le retient à ce moment-là ; il est retenté pendant 30 secondes.",
            es: "Bienvenida al circuito: ya no se pierde cuando otra regla la retiene en ese momento; se reintenta durante 30 segundos.",
            de: "Begrüßung an der Strecke: Sie geht nicht mehr verloren, wenn eine andere Regel sie gerade zurückhält; sie wird 30 Sekunden lang erneut versucht.",
            it: "Benvenuto al circuito: non va più perso quando un'altra regola lo trattiene in quel momento; viene riprovato per 30 secondi.",
          },
          {
            en: "Derek's voice: a repeated message (“I repeat: …”) and the replies to your pit orders are now said in Derek's voice, no longer the local voice.",
            fr: "Voix de Derek : un message répété (« Je répète : … ») et les réponses à tes ordres au stand sont dits avec la voix de Derek, plus avec la voix locale.",
            es: "Voz de Derek: un mensaje repetido («Repito: …») y las respuestas a tus órdenes de boxes se dicen con la voz de Derek, ya no con la voz local.",
            de: "Dereks Stimme: Eine wiederholte Meldung („Ich wiederhole: …“) und die Antworten auf deine Boxenbefehle kommen jetzt mit Dereks Stimme, nicht mehr mit der lokalen Stimme.",
            it: "Voce di Derek: un messaggio ripetuto («Ripeto: …») e le risposte ai tuoi ordini ai box sono detti con la voce di Derek, non più con la voce locale.",
          },
          {
            en: "Live: the gaps ahead and behind are now to the positions ahead and behind in the standings, as given by the game, not to a car you are lapping.",
            fr: "Live : les écarts devant et derrière sont maintenant ceux des places au classement, donnés par le jeu, et non plus ceux d'une voiture que tu prends un tour.",
            es: "Live: las diferencias delante y detrás son ahora las de las posiciones en la clasificación, dadas por el juego, y no las de un coche al que doblas.",
            de: "Live: Die Abstände nach vorn und hinten gelten jetzt den Plätzen in der Wertung, wie vom Spiel geliefert, nicht mehr einem überrundeten Auto.",
            it: "Live: i distacchi davanti e dietro sono ora quelli delle posizioni in classifica, forniti dal gioco, e non più di un'auto che stai doppiando.",
          },
          {
            en: "AI Coach: it knows your car model and class, and the settings you change from the wheel (brake migration, anti-roll bars).",
            fr: "Coach IA : il connaît le modèle et la classe de ta voiture, et les réglages faits au volant (migration de freinage, barres antiroulis).",
            es: "Coach IA: conoce el modelo y la clase de tu coche, y los ajustes hechos desde el volante (migración de frenada, barras estabilizadoras).",
            de: "KI-Coach: Er kennt Modell und Klasse deines Autos und die Einstellungen vom Lenkrad (Bremsmigration, Stabilisatoren).",
            it: "Coach IA: conosce modello e classe della tua auto e le regolazioni fatte dal volante (migrazione freni, barre antirollio).",
          },
          {
            en: "Menu: the Config tab shows its name next to the icon, and the Coach's “AI” badge is no longer coloured.",
            fr: "Menu : l'onglet Config affiche son nom à côté de l'icône, et le badge « IA » du Coach n'est plus en couleur.",
            es: "Menú: la pestaña Config muestra su nombre junto al icono, y la insignia «IA» del Coach ya no va en color.",
            de: "Menü: Der Reiter Config zeigt seinen Namen neben dem Symbol, und das „KI“-Abzeichen des Coachs ist nicht mehr farbig.",
            it: "Menu: la scheda Config mostra il suo nome accanto all'icona, e il badge «IA» del Coach non è più colorato.",
          },
          {
            en: "Setups: the garage screen adapts to the car: on a Hypercar, regeneration and the electric motor appear in “Basic”; on the NASCAR, Ackermann is named as in the game and shown in “Basic”.",
            fr: "Setups : l'écran du garage s'adapte à la voiture : sur une Hypercar, la recharge et le moteur électrique apparaissent dans « Basique » ; sur la NASCAR, l'Ackermann porte son nom du jeu et figure dans « Basique ».",
            es: "Setups: la pantalla del garaje se adapta al coche: en un Hypercar, la regeneración y el motor eléctrico aparecen en «Básico»; en el NASCAR, el Ackermann lleva su nombre del juego y aparece en «Básico».",
            de: "Setups: Der Garagen-Bildschirm passt sich dem Auto an: Beim Hypercar erscheinen Rekuperation und Elektromotor unter „Basis“; beim NASCAR heißt Ackermann wie im Spiel und steht unter „Basis“.",
            it: "Setup: la schermata del garage si adatta all'auto: su una Hypercar, recupero e motore elettrico compaiono in «Base»; sulla NASCAR, l'Ackermann ha il suo nome del gioco e compare in «Base».",
          },
          {
            en: "Setups: the setup sheet now looks like the game's garage: a “Basic” screen with the car seen from above and each tyre at its wheel, one row per setting with left / third spring / right columns, ‹ › arrows to edit and a help panel per tab.",
            fr: "Setups : la fiche setup ressemble au garage du jeu : un écran « Basique » avec la voiture vue de dessus et chaque pneu à sa roue, une ligne par réglage avec des colonnes gauche / 3e ressort / droite, des flèches ‹ › pour modifier et une aide par onglet.",
            es: "Setups: la ficha del setup se parece al garaje del juego: una pantalla «Básico» con el coche visto desde arriba y cada neumático en su rueda, una fila por ajuste con columnas izquierda / tercer muelle / derecha, flechas ‹ › para modificar y una ayuda por pestaña.",
            de: "Setups: Das Setup-Blatt sieht aus wie die Garage des Spiels: ein „Basis“-Bildschirm mit dem Auto von oben und jedem Reifen an seinem Rad, eine Zeile pro Einstellung mit Spalten links / dritte Feder / rechts, Pfeile ‹ › zum Ändern und eine Hilfe pro Tab.",
            it: "Setup: la scheda del setup somiglia al garage del gioco: una schermata «Base» con l'auto vista dall'alto e ogni pneumatico alla sua ruota, una riga per regolazione con colonne sinistra / terzo elemento / destra, frecce ‹ › per modificare e un aiuto per scheda.",
          },
          {
            en: "Complete setup prepared by the app: the count now shows only the settings that really act on the car; lines with no effect are greyed out at the bottom.",
            fr: "Setup complet préparé par l'app : le total ne compte plus que les réglages qui agissent vraiment sur la voiture ; les lignes sans effet sont grisées en bas de liste.",
            es: "Setup completo preparado por la app: el total solo cuenta los ajustes que influyen de verdad en el coche; las líneas sin efecto aparecen en gris al final.",
            de: "Komplettes Setup der App: Die Zahl zählt nur noch Einstellungen, die wirklich auf das Auto wirken; Zeilen ohne Wirkung stehen ausgegraut am Ende.",
            it: "Setup completo preparato dall'app: il totale conta solo le regolazioni che agiscono davvero sulla vettura; le righe senza effetto sono in grigio in fondo.",
          },
          {
            en: "Tyre pressures: the unit can follow the game (metric: kPa, imperial: psi), now the default choice. Derek's voice also covers wheel lock-ups, penalties with their reason and penalty explanations once the voice pack is updated.",
            fr: "Pressions des pneus : l'unité peut suivre celle du jeu (métrique : kPa, impérial : psi), désormais le choix par défaut. La voix de Derek couvre aussi les blocages de roue, les pénalités avec leur cause et leurs explications, une fois le paquet de voix mis à jour.",
            es: "Presiones de neumáticos: la unidad puede seguir la del juego (métrico: kPa, imperial: psi), ahora la opción por defecto. La voz de Derek cubre también los bloqueos de rueda, las penalizaciones con su causa y sus explicaciones, una vez actualizado el paquete de voz.",
            de: "Reifendrücke: Die Einheit kann der des Spiels folgen (metrisch: kPa, imperial: psi), jetzt die Standardwahl. Dereks Stimme deckt auch Radblockaden, Strafen mit Grund und deren Erklärungen ab, sobald das Sprachpaket aktualisiert ist.",
            it: "Pressioni gomme: l'unità può seguire quella del gioco (metrico: kPa, imperiale: psi), ora la scelta predefinita. La voce di Derek copre anche i bloccaggi delle ruote, le penalità con la causa e le spiegazioni, una volta aggiornato il pacchetto voce.",
          },
          {
            en: "Penalties: after a penalty, the race engineer explains how to serve it and how to avoid the next one, for example turning the limiter on before the pit entry line.",
            fr: "Pénalités : après une pénalité, l'ingénieur explique comment la purger et comment éviter la suivante, par exemple mettre le limiteur avant la ligne d'entrée des stands.",
            es: "Penalizaciones: tras una penalización, el ingeniero explica cómo cumplirla y cómo evitar la siguiente, por ejemplo activar el limitador antes de la línea de entrada a boxes.",
            de: "Strafen: Nach einer Strafe erklärt der Renningenieur, wie du sie absitzt und wie du die nächste vermeidest, etwa den Limiter vor der Boxeneinfahrtslinie einschalten.",
            it: "Penalità: dopo una penalità, l'ingegnere spiega come scontarla e come evitare la prossima, per esempio inserire il limitatore prima della linea d'ingresso ai box.",
          },
          {
            en: "Game voices: the warning banner now flashes in a bright colour so you see it before you drive.",
            fr: "Voix du jeu : le bandeau d'avertissement clignote maintenant dans une couleur vive, pour le voir avant de rouler.",
            es: "Voces del juego: el aviso ahora parpadea en un color vivo, para verlo antes de salir a pista.",
            de: "Spielstimmen: Der Warnhinweis blinkt jetzt in einer kräftigen Farbe, damit du ihn vor der Fahrt siehst.",
            it: "Voci del gioco: l'avviso ora lampeggia con un colore vivace, per vederlo prima di guidare.",
          },
          {
            en: "Main menu: each page has its icon and the current one is underlined in red. The Live tab lights up with a red dot while LMU is running, and Settings becomes a gear icon.",
            fr: "Menu principal : chaque page a son icône et celle où tu es est soulignée en rouge. L'onglet Live s'allume avec un point rouge quand LMU tourne, et Config devient une icône d'engrenage.",
            es: "Menú principal: cada página tiene su icono y la actual aparece subrayada en rojo. La pestaña Live se ilumina con un punto rojo cuando LMU está en marcha, y Config pasa a ser un icono de engranaje.",
            de: "Hauptmenü: Jede Seite hat ihr Symbol, die aktuelle ist rot unterstrichen. Der Live-Tab leuchtet mit einem roten Punkt, solange LMU läuft, und Config wird zu einem Zahnrad-Symbol.",
            it: "Menu principale: ogni pagina ha la sua icona e quella attuale è sottolineata in rosso. La scheda Live si accende con un punto rosso quando LMU è in esecuzione, e Config diventa un'icona a ingranaggio.",
          },
          {
            en: "Setups: the side panel groups the settings as in the garage: brakes (balance with a gauge, pressure, migration), electronics (TC, TC cut, TC slip, ABS, engine map, hybrid) then aero and energy.",
            fr: "Setups : le panneau de droite range les réglages comme au garage : freins (répartition avec une jauge, pression, migration), électronique (TC, TC cut, TC slip, ABS, carto moteur, hybride) puis aéro et énergie.",
            es: "Setups: el panel lateral ordena los reglajes como en el garaje: frenos (reparto con un indicador, presión, migración), electrónica (TC, TC corte, TC deslizamiento, ABS, mapa motor, híbrido) y luego aero y energía.",
            de: "Setups: Das Seitenfeld ordnet die Einstellungen wie in der Garage: Bremsen (Balance mit Anzeige, Druck, Migration), Elektronik (TC, TC Schnitt, TC Schlupf, ABS, Motorkennfeld, Hybrid), dann Aero und Energie.",
            it: "Setup: il pannello laterale ordina le regolazioni come nel garage: freni (ripartizione con un indicatore, pressione, migrazione), elettronica (TC, TC taglio, TC slittamento, ABS, mappa motore, ibrido) poi aero ed energia.",
          },
          {
            en: "Aids overlay: brake migration and regeneration are shown as in the game's garage, for cars that have them (read while driving).",
            fr: "Overlay Aides : la migration de freinage et la régénération s'affichent comme au garage du jeu, sur les voitures qui les règlent (lues en roulant).",
            es: "Overlay Ayudas: la migración de frenada y la regeneración se muestran como en el garaje del juego, en los coches que las tienen (leídas en pista).",
            de: "Overlay Hilfen: Bremsmigration und Rekuperation werden wie in der Garage des Spiels angezeigt, bei Autos, die sie haben (während der Fahrt gelesen).",
            it: "Overlay Aiuti: migrazione di frenata e rigenerazione appaiono come nel garage del gioco, sulle auto che le hanno (lette in pista).",
          },
          {
            en: "Setups: the “By car” and “By circuit” views are easier to read. Each setup is a row with its type, laps driven, best lap and date, the first one opens straight away in the side panel, and classes follow the usual order. The side panel fits without scrolling: key settings first, the rest under “Show more”.",
            fr: "Setups : les vues « Par voiture » et « Par circuit » se lisent mieux. Chaque setup tient sur une ligne avec son type, ses tours roulés, son meilleur tour et sa date, le premier s'ouvre d'emblée dans le panneau de droite, et les classes suivent l'ordre habituel. Le panneau tient sans défiler : l'essentiel d'abord, le reste sous « Afficher plus ».",
            es: "Setups: las vistas «Por coche» y «Por circuito» se leen mejor. Cada setup ocupa una fila con su tipo, vueltas rodadas, mejor vuelta y fecha, el primero se abre directamente en el panel lateral y las clases siguen el orden habitual. El panel cabe sin desplazarse: lo esencial primero, el resto en «Mostrar más».",
            de: "Setups: Die Ansichten „Nach Auto“ und „Nach Strecke“ sind übersichtlicher. Jedes Setup steht in einer Zeile mit Typ, gefahrenen Runden, bester Runde und Datum, das erste öffnet sich sofort im Seitenfeld, und die Klassen folgen der üblichen Reihenfolge. Das Seitenfeld passt ohne Scrollen: das Wichtigste zuerst, der Rest unter „Mehr anzeigen“.",
            it: "Setup: le viste «Per auto» e «Per circuito» si leggono meglio. Ogni setup sta su una riga con tipo, giri percorsi, giro migliore e data, il primo si apre subito nel pannello laterale e le classi seguono l'ordine abituale. Il pannello sta senza scorrere: l'essenziale prima, il resto sotto «Mostra di più».",
          },
          {
            en: "Setups: a setting changed by the AI Coach now shows “click 13” until the game shows its value, instead of a bare “13”.",
            fr: "Setups : un réglage modifié par le Coach IA affiche « cran 13 » tant que le jeu n'a pas donné sa valeur, au lieu d'un « 13 » seul.",
            es: "Setups: un ajuste cambiado por el Coach IA muestra «clic 13» hasta que el juego da su valor, en lugar de un «13» suelto.",
            de: "Setups: Eine vom KI-Coach geänderte Einstellung zeigt „Klick 13“, bis das Spiel ihren Wert liefert, statt einer bloßen „13“.",
            it: "Setup: una regolazione cambiata dal Coach IA mostra «scatto 13» finché il gioco non ne dà il valore, invece di un «13» da solo.",
          },
          {
            en: "AI Coach overlay: it now only appears when you talk to the engineer, with your request then the answer (option “Hide when no request”, on by default).",
            fr: "Overlay Coach IA : il n'apparaît plus que quand tu parles à l'ingénieur, avec ta demande puis la réponse (option « Masquer hors demande », active par défaut).",
            es: "Overlay Coach IA: ahora solo aparece cuando hablas con el ingeniero, con tu petición y luego la respuesta (opción «Ocultar sin petición», activa por defecto).",
            de: "Overlay KI-Coach: erscheint nur noch, wenn du mit dem Ingenieur sprichst, mit deiner Anfrage und dann der Antwort (Option „Ohne Anfrage ausblenden“, standardmäßig an).",
            it: "Overlay Coach IA: compare solo quando parli all'ingegnere, con la tua richiesta e poi la risposta (opzione «Nascondi senza richiesta», attiva di default).",
          },
          {
            en: "Aids overlay: the Mixture, Turbo and DRS / flap options are gone; they did nothing on LMU.",
            fr: "Overlay Aides : les options Richesse, Turbo et DRS / volet disparaissent, elles n'affichaient rien sur LMU.",
            es: "Overlay Ayudas: desaparecen las opciones Mezcla, Turbo y DRS / alerón, no mostraban nada en LMU.",
            de: "Overlay Hilfen: Die Optionen Gemisch, Turbo und DRS / Klappe entfallen, sie zeigten in LMU nichts an.",
            it: "Overlay Aiuti: spariscono le opzioni Miscela, Turbo e DRS / flap, non mostravano nulla su LMU.",
          },
          {
            en: "New setup: a wider window, class badges and a dot in the class colour for each car, one entry per car (the Evo version), and in the circuit list, with the AI Coach, whether the game's “LM” base for that car is already there.",
            fr: "Nouveau setup : fenêtre plus large, pastilles de catégorie et pastille de couleur devant chaque voiture, une seule entrée par voiture (la version Evo), et dans la liste des circuits, avec le Coach IA, si la base « LM » du jeu pour cette voiture est déjà là.",
            es: "Nuevo setup: ventana más ancha, distintivos de categoría y un punto de su color delante de cada coche, una sola entrada por coche (la versión Evo) y, en la lista de circuitos, con el Coach IA, si la base «LM» del juego para ese coche ya está.",
            de: "Neues Setup: breiteres Fenster, Klassen-Badges und ein Punkt in der Klassenfarbe vor jedem Auto, ein Eintrag pro Auto (die Evo-Version) und in der Streckenliste mit dem KI-Coach, ob die „LM“-Basis des Spiels für dieses Auto schon da ist.",
            it: "Nuovo setup: finestra più larga, badge di categoria e un pallino del suo colore davanti a ogni vettura, una sola voce per vettura (la versione Evo) e, nell'elenco dei circuiti, con il Coach IA, se la base «LM» del gioco per quella vettura c'è già.",
          },
          {
            en: "Live, plugin installation guide: larger text, full paths, and once opened it takes the whole screen without the “No session” message.",
            fr: "Live, guide d'installation du plugin : texte plus grand, chemins affichés en entier, et une fois ouvert il prend tout l'écran sans le message « Aucune session en cours ».",
            es: "Live, guía de instalación del plugin: texto más grande, rutas completas y, una vez abierta, ocupa toda la pantalla sin el mensaje «Ninguna sesión en curso».",
            de: "Live, Anleitung zur Plugin-Installation: größere Schrift, vollständige Pfade, und geöffnet nimmt sie den ganzen Bildschirm ohne die Meldung „Keine laufende Session“ ein.",
            it: "Live, guida all'installazione del plugin: testo più grande, percorsi completi e, una volta aperta, occupa tutto lo schermo senza il messaggio «Nessuna sessione in corso».",
          },
          {
            en: "Navigation: a page opened from the menu starts from its base view (no car, circuit or plan already selected, page 1 of tables); table filters are kept.",
            fr: "Navigation : une page ouverte depuis le menu repart de sa vue de base (pas de voiture, de circuit ou de plan déjà choisi, page 1 des tableaux) ; les filtres des tableaux sont gardés.",
            es: "Navegación: una página abierta desde el menú vuelve a su vista base (sin coche, circuito ni plan ya elegido, página 1 de las tablas); se conservan los filtros de las tablas.",
            de: "Navigation: Eine über das Menü geöffnete Seite startet in ihrer Grundansicht (kein vorgewähltes Auto, keine Strecke, kein Plan, Seite 1 der Tabellen); Tabellenfilter bleiben erhalten.",
            it: "Navigazione: una pagina aperta dal menu riparte dalla vista di base (nessuna auto, circuito o piano già scelto, pagina 1 delle tabelle); i filtri delle tabelle restano.",
          },
          {
            en: "AI providers: the green light now means tested and available; a provider that responds but was never tested shows amber.",
            fr: "Fournisseurs IA : le voyant vert veut maintenant dire testé et disponible ; un fournisseur qui répond mais n'a jamais été testé est orange.",
            es: "Proveedores IA: la luz verde ahora significa probado y disponible; un proveedor que responde pero nunca se ha probado aparece en naranja.",
            de: "KI-Anbieter: Grün heißt jetzt getestet und verfügbar; ein Anbieter, der antwortet, aber nie getestet wurde, ist orange.",
            it: "Provider IA: la spia verde ora significa testato e disponibile; un provider che risponde ma non è mai stato testato è arancione.",
          },
          {
            en: "Configuration, AI Coach: the on/off switch moves to the top right of the page, next to the title, and the repeated “AI Coach” heading is gone, to save space.",
            fr: "Configuration, Coach IA : l'interrupteur d'activation passe en haut à droite de la page, à côté du titre, et le sous-titre « Coach IA » en double disparaît, pour gagner de la place.",
            es: "Configuración, Coach IA: el interruptor de activación pasa arriba a la derecha de la página, junto al título, y desaparece el subtítulo «Coach IA» repetido, para ganar espacio.",
            de: "Konfiguration, KI-Coach: Der Ein/Aus-Schalter sitzt jetzt oben rechts neben dem Titel, und die doppelte Überschrift „KI-Coach“ entfällt, um Platz zu sparen.",
            it: "Configurazione, Coach IA: l'interruttore di attivazione passa in alto a destra della pagina, accanto al titolo, e il sottotitolo «Coach IA» ripetuto sparisce, per guadagnare spazio.",
          },
          {
            en: "Setups: settings are named and grouped like in the game's garage (Powertrain, Wheels & Brakes, Suspension, Dampers, Chassis & Aero) instead of the raw file keys, in the setup sheet, the comparison and the AI Coach.",
            fr: "Setups : les réglages portent les noms et les rubriques du garage du jeu (Groupe motopropulseur, Roues et freins, Suspension, Amortisseurs, Châssis et aérodynamisme) au lieu des clés brutes du fichier, dans la fiche, la comparaison et le Coach IA.",
            es: "Setups: los reglajes llevan los nombres y apartados del garaje del juego (Tren motriz, Ruedas y frenos, Suspensión, Amortiguadores, Chasis y aerodinámica) en lugar de las claves del archivo, en la ficha, la comparación y el Coach IA.",
            de: "Setups: Die Einstellungen tragen die Namen und Rubriken der Garage des Spiels (Antriebsstrang, Räder & Bremsen, Fahrwerk, Dämpfer, Chassis & Aero) statt der rohen Dateischlüssel, im Setup-Blatt, im Vergleich und im KI-Coach.",
            it: "Setup: le regolazioni hanno i nomi e le sezioni del garage del gioco (Gruppo propulsore, Ruote e freni, Sospensioni, Ammortizzatori, Telaio e aerodinamica) invece delle chiavi grezze del file, nella scheda, nel confronto e nel Coach IA.",
          },
          {
            en: "Appearance: a dropdown groups light and dark themes in Settings and in the first-run assistant.",
            fr: "Affichage : la liste déroulante regroupe les thèmes clairs et sombres dans Configuration et dans l’assistant de premier lancement.",
            es: "Pantalla: un menú desplegable agrupa los temas claros y oscuros en Configuración y en el asistente inicial.",
            de: "Anzeige: Ein Auswahlmenü gruppiert helle und dunkle Designs in den Einstellungen und im Einrichtungsassistenten.",
            it: "Aspetto: un menu a tendina raggruppa i temi chiari e scuri nelle impostazioni e nell’assistente di primo avvio.",
          },
          {
            en: "First run: the assistant detects installed tools, reads out how to confirm the driver name, and installs the default local voice for the selected language. After you enable the race engineer, it shows the same three voice options as Settings and indicates whether Derek is already installed.",
            fr: "Premier lancement : l’assistant détecte les outils installés, explique à voix haute comment confirmer le nom du pilote et installe la voix locale de la langue choisie. Une fois l’ingénieur activé, il propose les mêmes trois voix que Configuration et indique si Derek est déjà installé.",
            es: "Primer inicio: el asistente detecta las herramientas instaladas, explica en voz alta cómo confirmar el nombre del piloto e instala la voz local del idioma elegido. Tras activar el ingeniero, muestra las mismas tres voces que Configuración e indica si Derek ya está instalado.",
            de: "Erster Start: Der Assistent erkennt installierte Tools, liest vor, wie der Fahrername bestätigt wird, und installiert die lokale Stimme für die gewählte Sprache. Nach dem Aktivieren des Renningenieurs erscheinen dieselben drei Stimmen wie in den Einstellungen und ein Hinweis, ob Derek bereits installiert ist.",
            it: "Primo avvio: l’assistente rileva gli strumenti installati, spiega a voce come confermare il nome del pilota e installa la voce locale della lingua scelta. Dopo l’attivazione dell’ingegnere mostra le stesse tre voci delle impostazioni e indica se Derek è già installato.",
          },
          {
            en: "The guided tour follows the visible menu, introduces sharing setups with the community, and includes updated Cartesia narration. The Launch LMU button turns green in every theme when the game is running.",
            fr: "La visite guidée suit le menu affiché, présente le partage de setups avec la communauté et inclut des narrations Cartesia actualisées. Le bouton Lancer LMU devient vert dans tous les thèmes quand le jeu tourne.",
            es: "La visita guiada sigue el menú visible, presenta cómo compartir setups con la comunidad e incluye narraciones de Cartesia actualizadas. El botón Iniciar LMU se pone verde en todos los temas cuando el juego está en marcha.",
            de: "Die geführte Tour folgt dem sichtbaren Menü, erklärt das Teilen von Setups mit der Community und enthält aktualisierte Cartesia-Aufnahmen. Die Schaltfläche LMU starten wird in jedem Design grün, sobald das Spiel läuft.",
            it: "La visita guidata segue il menu visibile, illustra la condivisione dei setup con la community e include narrazioni Cartesia aggiornate. Il pulsante Avvia LMU diventa verde in tutti i temi quando il gioco è in esecuzione.",
          },
          {
            en: "The race engineer recognises more swear words and insults in all five app languages.",
            fr: "L’ingénieur radio reconnaît davantage de jurons et d’insultes dans les cinq langues de l’application.",
            es: "El ingeniero de radio reconoce más palabrotas e insultos en los cinco idiomas de la aplicación.",
            de: "Der Renningenieur erkennt mehr Schimpfwörter und Beleidigungen in allen fünf App-Sprachen.",
            it: "L’ingegnere radio riconosce più parolacce e insulti in tutte e cinque le lingue dell’app.",
          },
          {
            en: "Credits now thank the LMU drivers who test the app and share their feedback.",
            fr: "Les Crédits remercient les pilotes LMU qui testent l’application et partagent leurs retours.",
            es: "Los Créditos agradecen a los pilotos de LMU que prueban la aplicación y comparten sus comentarios.",
            de: "Im Abspann wird den LMU-Fahrern gedankt, die die App testen und Rückmeldungen geben.",
            it: "I Crediti ringraziano i piloti di LMU che provano l’app e condividono i loro commenti.",
          },
          {
            en: "First-run assistant: Back is hidden on the first step. Allan requires an API key to continue, and Henri’s card shows the installed Piper voice used for testing.",
            fr: "Assistant de premier lancement : Retour disparaît à la première étape. Allan exige une clé API pour continuer et la carte Henri indique la voix Piper utilisée pour le test.",
            es: "Asistente inicial: Atrás se oculta en el primer paso. Allan requiere una clave API para continuar y la tarjeta de Henri muestra la voz Piper usada en la prueba.",
            de: "Einrichtungsassistent: Im ersten Schritt wird Zurück ausgeblendet. Allan benötigt zum Fortfahren einen API-Schlüssel, und Henris Karte zeigt die Piper-Stimme für den Test.",
            it: "Assistente di primo avvio: Indietro è nascosto al primo passaggio. Allan richiede una chiave API per proseguire e la scheda di Henri mostra la voce Piper usata nel test.",
          },
          {
            en: "Setups now appears directly below AI Coach in Settings.",
            fr: "Setups se trouve désormais juste sous Coach IA dans Configuration.",
            es: "Setups aparece justo debajo de Coach IA en Configuración.",
            de: "Setups steht in den Einstellungen jetzt direkt unter KI-Coach.",
            it: "Setup si trova ora subito sotto Coach IA nelle impostazioni.",
          },
          {
            en: "The guided tour highlights Live and the Launch LMU button in the header, and explains how the game can start with your tools.",
            fr: "La visite guidée met en évidence Live et le bouton Lancer LMU dans l’en-tête, et explique comment lancer le jeu avec tes outils.",
            es: "La visita guiada destaca Live y el botón Iniciar LMU en la cabecera y explica cómo iniciar el juego junto con tus herramientas.",
            de: "Die Führung hebt Live und die Schaltfläche LMU starten in der Kopfzeile hervor und erklärt, wie das Spiel zusammen mit deinen Tools gestartet wird.",
            it: "La visita guidata evidenzia Live e il pulsante Avvia LMU nell’intestazione e spiega come avviare il gioco insieme ai tuoi strumenti.",
          },
          {
            en: "Every guided tour step has a Cartesia recording and follows the radio audio settings. The race engineer step highlights its own Settings entry, and the French tour corrects how it says “setups”, “overlays” and “Le Mans”.",
            fr: "Toutes les étapes de la visite guidée ont une piste Cartesia et suivent les réglages audio de la radio. L’étape Ingénieur radio met en évidence son entrée dans Configuration et la visite corrige la prononciation française de « setups », « overlays » et « Le Mans ».",
            es: "Cada paso de la visita guiada tiene una grabación de Cartesia y sigue los ajustes de audio de la radio. El paso del ingeniero de carrera destaca su entrada en Configuración y se corrige la pronunciación francesa de « setups », « overlays » y « Le Mans ».",
            de: "Für jeden Schritt der Führung gibt es eine Cartesia-Aufnahme, die den Funkeinstellungen folgt. Der Schritt zum Renningenieur markiert seinen Eintrag in den Einstellungen. Die französische Aussprache von « setups », « overlays » und « Le Mans » wurde korrigiert.",
            it: "Ogni tappa della visita guidata ha una registrazione Cartesia e segue le impostazioni audio della radio. La tappa dell’ingegnere di gara evidenzia la sua voce nelle impostazioni e corregge la pronuncia francese di « setups », « overlays » e « Le Mans ».",
          },
          {
            en: "The radio test suggests only race questions. The French “Coucou” reply flows without a pause after “je”, and Derek’s recordings cover fixed lines that contain numbers.",
            fr: "Le test radio suggère uniquement des questions de course. La réponse « Coucou » enchaîne « je te reçois » sans pause, et les enregistrements de Derek couvrent les phrases fixes qui contiennent des chiffres.",
            es: "La prueba de radio solo sugiere preguntas de carrera. La respuesta francesa a « Coucou » enlaza « je te reçois » sin pausa y las grabaciones de Derek incluyen frases fijas con números.",
            de: "Der Funktest schlägt nur Rennfragen vor. Die französische Antwort auf « Coucou » spricht « je te reçois » ohne Pause, und Dereks Aufnahmen decken auch feste Sätze mit Zahlen ab.",
            it: "Il test radio suggerisce solo domande di gara. La risposta francese a « Coucou » pronuncia « je te reçois » senza pausa e le registrazioni di Derek includono le frasi fisse con numeri.",
          },
          {
            en: "The first-run radio test has prerecorded Cartesia answers for greetings, introductions and radio checks. It explains when the AI Coach is needed. French speech now pronounces “je” with the vowel in “jeu”.",
            fr: "Le test radio du premier lancement propose des réponses Cartesia préenregistrées aux salutations, aux présentations et aux essais radio. Il indique quand une question demande le Coach IA. La synthèse française prononce le pronom « je » avec le son de « jeu ».",
            es: "La prueba de radio inicial incluye respuestas de Cartesia pregrabadas para saludos, presentaciones y pruebas de radio. Indica cuándo hace falta el Coach IA. La síntesis en francés pronuncia « je » con la vocal de « jeu ».",
            de: "Beim ersten Funktest gibt es voraufgezeichnete Cartesia-Antworten für Begrüßungen, Vorstellungen und Funkproben. Bei Bedarf verweist der Test auf den KI-Coach. Die französische Sprachausgabe spricht « je » mit dem Vokal von « jeu » aus.",
            it: "Il test radio del primo avvio include risposte Cartesia preregistrate per saluti, presentazioni e prove radio. Indica quando serve il Coach IA. La sintesi francese pronuncia « je » con la vocale di « jeu ».",
          },
          {
            en: "French Piper voice: Pierre (UPMC) is selected by default.",
            fr: "Voix Piper française : Pierre (UPMC) est sélectionné par défaut.",
            es: "Voz Piper en francés: Pierre (UPMC) se selecciona de forma predeterminada.",
            de: "Französische Piper-Stimme: Pierre (UPMC) ist standardmäßig ausgewählt.",
            it: "Voce Piper in francese: Pierre (UPMC) è selezionato per impostazione predefinita.",
          },
          {
            en: "Website: the developer’s character opens the developer’s note from the footer.",
            fr: "Site : le personnage ouvre le mot du développeur depuis le pied de page.",
            es: "Sitio web: el personaje abre la nota del desarrollador desde el pie de página.",
            de: "Website: Die Figur öffnet die Nachricht des Entwicklers in der Fußzeile.",
            it: "Sito: il personaggio apre il messaggio dello sviluppatore dal piè di pagina.",
          },
          {
            en: "Guided tour: a wider window and larger text make each step easier to read.",
            fr: "Visite guidée : une fenêtre plus large et un texte agrandi facilitent la lecture des étapes.",
            es: "Visita guiada: una ventana más ancha y un texto más grande facilitan la lectura de cada paso.",
            de: "Geführte Tour: Ein breiteres Fenster und größere Schrift machen die Schritte leichter lesbar.",
            it: "Visita guidata: una finestra più ampia e un testo più grande facilitano la lettura delle tappe.",
          },
          {
            en: "Voice selection: the Test button stays inside the card on narrow screens. The French voice pronounces Le Mans Ultimate with the corrected pronunciation.",
            fr: "Choix de la voix : le bouton Tester reste dans la carte sur les écrans étroits. La prononciation française de Le Mans Ultimate a été corrigée.",
            es: "Selección de voz: el botón Probar cabe dentro de la tarjeta en pantallas estrechas. Se corrigió la pronunciación francesa de Le Mans Ultimate.",
            de: "Stimmauswahl: Die Schaltfläche Testen bleibt auf schmalen Bildschirmen innerhalb der Karte. Die französische Aussprache von Le Mans Ultimate wurde korrigiert.",
            it: "Scelta della voce: il pulsante Prova resta nella scheda sugli schermi stretti. È stata corretta la pronuncia francese di Le Mans Ultimate.",
          },
          {
            en: "Radio test: replies show the written driver name. In the first-run assistant, the engineer answers locally and explains when a question needs the AI Coach.",
            fr: "Test radio : les réponses affichent le prénom tel qu’il est écrit. Dans l’assistant, l’ingénieur répond en local et indique quand une question demande le Coach IA.",
            es: "Prueba de radio: las respuestas muestran el nombre escrito del piloto. En el asistente, el ingeniero responde en local e indica cuándo una pregunta necesita el Coach IA.",
            de: "Funktest: Antworten zeigen den geschriebenen Fahrernamen. Im Einrichtungsassistenten antwortet der Renningenieur lokal und erklärt, wann eine Frage den KI-Coach erfordert.",
            it: "Test radio: le risposte mostrano il nome del pilota come è scritto. Nell’assistente l’ingegnere risponde in locale e indica quando una domanda richiede il Coach IA.",
          },
          {
            en: "Settings: related sections are grouped together, with Appearance near the top and shortcuts to driving tools next.",
            fr: "Configuration : Affichage rejoint les réglages de base et les rubriques de pilotage sont regroupées dans le menu.",
            es: "Configuración: Pantalla se agrupa con los ajustes básicos y las secciones de pilotaje aparecen juntas en el menú.",
            de: "Einstellungen: Anzeige steht bei den Grundeinstellungen, und die Bereiche fürs Fahren sind im Menü zusammengefasst.",
            it: "Configurazione: Aspetto è tra le impostazioni di base e le sezioni di guida sono riunite nel menu.",
          },
          {
            en: "Leaderboards: track names, layouts and column headings are easier to read in the six new themes. Layout headings have a neutral background, while your lap times stand out in blue.",
            fr: "Classements : les noms de circuits, les tracés et les titres de colonnes sont plus lisibles dans les six nouveaux thèmes. Les bandeaux de tracé ont un fond neutre et vos chronos se détachent en bleu.",
            es: "Clasificaciones: los nombres de circuitos, los trazados y los encabezados se leen mejor en los seis temas nuevos. Los trazados tienen un fondo neutro y tus tiempos destacan en azul.",
            de: "Rangliste: Streckennamen, Layouts und Spaltenüberschriften sind in den sechs neuen Designs besser lesbar. Layoutüberschriften haben einen neutralen Hintergrund, deine Rundenzeiten heben sich blau ab.",
            it: "Classifiche: i nomi dei circuiti, i tracciati e le intestazioni delle colonne sono più leggibili nei sei nuovi temi. Le intestazioni dei tracciati hanno uno sfondo neutro e i tuoi tempi sul giro risaltano in blu.",
          },
          {
            en: "The new LMU Stats Viewer logo appears in the app and website headers and on the welcome screen, with colours that adapt to the selected theme.",
            fr: "Le nouveau logo LMU Stats Viewer apparaît dans l’en-tête de l’application et du site ainsi que sur l’écran de bienvenue, avec des couleurs adaptées au thème sélectionné.",
            es: "El nuevo logotipo de LMU Stats Viewer aparece en la cabecera de la aplicación y del sitio y en la pantalla de bienvenida, con colores que se adaptan al tema elegido.",
            de: "Das neue LMU-Stats-Viewer-Logo erscheint in der Kopfzeile der App und der Website sowie auf dem Willkommensbildschirm. Seine Farben passen sich dem gewählten Design an.",
            it: "Il nuovo logo di LMU Stats Viewer compare nell’intestazione dell’app e del sito e nella schermata di benvenuto, con colori che si adattano al tema selezionato.",
          },
          {
            en: "Leaderboards: a button beside the title opens the online leaderboard. The Sessions shared card shows the sharing status and count together.",
            fr: "Classements : un bouton à côté du titre ouvre le classement en ligne. La carte Sessions partagées réunit l’état du partage et le compteur.",
            es: "Clasificaciones: un botón junto al título abre la clasificación en línea. La tarjeta Sesiones compartidas reúne el estado y el contador.",
            de: "Rangliste: Ein Button neben dem Titel öffnet die Online-Rangliste. Die Karte für geteilte Sessions zeigt den Freigabestatus und die Anzahl zusammen.",
            it: "Classifiche: un pulsante accanto al titolo apre la classifica online. La scheda Sessioni condivise riunisce lo stato della condivisione e il conteggio.",
          },
          {
            en: "Appearance: LMU Light and LMU Dark bring the game's red and blue to Stats Viewer, with readable selected filters and highlighted lap times.",
            fr: "Affichage : Clair LMU et Sombre LMU reprennent le rouge et le bleu du jeu, avec des filtres sélectionnés faciles à lire et des chronos mis en évidence.",
            es: "Pantalla: Claro LMU y Oscuro LMU llevan el rojo y el azul del juego a Stats Viewer, con filtros seleccionados legibles y tiempos destacados.",
            de: "Anzeige: LMU Hell und LMU Dunkel bringen das Rot und Blau des Spiels in den Stats Viewer. Ausgewählte Filter sind gut lesbar, Rundenzeiten hervorgehoben.",
            it: "Aspetto: Chiaro LMU e Scuro LMU portano il rosso e il blu del gioco in Stats Viewer, con filtri selezionati leggibili e tempi sul giro in evidenza.",
          },
          {
            en: "Appearance: try four new themes, Higher Contrast Dark and Light, Graphite Dark and Ivory Light. Settings and selected filters are easier to read, and your lap time stands out in the leaderboards.",
            fr: "Affichage : essaie quatre nouveaux thèmes, Sombre contrasté, Clair contrasté, Sombre graphite et Clair ivoire. Les réglages et filtres sélectionnés sont plus lisibles et ton chrono ressort dans les classements.",
            es: "Pantalla: prueba cuatro temas nuevos, oscuro y claro de mayor contraste, oscuro grafito y claro marfil. Los ajustes y filtros seleccionados se leen mejor y tu tiempo destaca en las clasificaciones.",
            de: "Anzeige: Probiere vier neue Designs aus, Hell und Dunkel mit mehr Kontrast, Dunkel in Graphit und Hell in Elfenbein. Einstellungen und ausgewählte Filter sind leichter zu lesen, und deine Rundenzeit hebt sich in der Rangliste ab.",
            it: "Aspetto: prova quattro nuovi temi, scuro e chiaro più contrastati, scuro grafite e chiaro avorio. Impostazioni e filtri selezionati sono più leggibili e il tuo tempo sul giro risalta nelle classifiche.",
          },
          {
            en: "AI coach overlay: the answer is now white, with lap times in the widget colour, gaps in red or green and sectors as badges.",
            fr: "Overlay du coach IA : la réponse s'affiche en blanc, avec les temps à la couleur du widget, les écarts en rouge ou vert et les secteurs en pastille.",
            es: "Overlay del coach IA: la respuesta se muestra en blanco, con los tiempos en el color del widget, las diferencias en rojo o verde y los sectores en etiqueta.",
            de: "KI-Coach-Overlay: Die Antwort erscheint jetzt weiß, mit Rundenzeiten in der Widget-Farbe, Abständen in Rot oder Grün und Sektoren als Marke.",
            it: "Overlay del coach IA: la risposta è ora bianca, con i tempi nel colore del widget, i distacchi in rosso o verde e i settori in etichetta.",
          },
          {
            en: "Setups page: a loading failure now shows a message with a Retry button instead of an empty list.",
            fr: "Page Setups : un échec de chargement affiche désormais un message avec un bouton Réessayer, au lieu d'une liste vide.",
            es: "Página Setups: un fallo de carga muestra ahora un mensaje con un botón Reintentar, en lugar de una lista vacía.",
            de: "Setups-Seite: Ein Ladefehler zeigt jetzt eine Meldung mit der Schaltfläche „Erneut versuchen“ statt einer leeren Liste.",
            it: "Pagina Setups: un errore di caricamento mostra ora un messaggio con il pulsante Riprova, invece di un elenco vuoto.",
          },
          {
            en: "AI coach: a suggested question is now placed in the input box instead of being sent, so you can complete it. The Coach page has its own questions, with the track to fill in.",
            fr: "Coach IA : une idée de question se place dans la zone de saisie au lieu d'être envoyée, pour pouvoir la compléter. La page Coach a ses propres questions, avec le circuit à préciser.",
            es: "Coach IA: una pregunta sugerida se coloca en el cuadro de texto en lugar de enviarse, para poder completarla. La página Coach tiene sus propias preguntas, con el circuito por indicar.",
            de: "KI-Coach: Ein Fragevorschlag wird jetzt ins Eingabefeld gesetzt statt gesendet, damit du ihn ergänzen kannst. Die Coach-Seite hat eigene Fragen, bei denen die Strecke einzutragen ist.",
            it: "Coach IA: una domanda suggerita viene inserita nella casella di testo invece di essere inviata, così puoi completarla. La pagina Coach ha le proprie domande, con il circuito da indicare.",
          },
          {
            en: "AI coach charts: bars were shown as black blocks with no axes. They now use the app colours, with the value above each bar, and a chart with no readable data is no longer drawn.",
            fr: "Graphiques du coach IA : les barres s'affichaient en blocs noirs, sans axes. Elles prennent maintenant les couleurs de l'app, avec la valeur au-dessus de chaque barre, et un graphique sans données lisibles n'est plus dessiné.",
            es: "Gráficos del coach IA: las barras aparecían como bloques negros, sin ejes. Ahora usan los colores de la app, con el valor encima de cada barra, y un gráfico sin datos legibles ya no se dibuja.",
            de: "Diagramme des KI-Coachs: Die Balken erschienen als schwarze Blöcke ohne Achsen. Sie nutzen jetzt die App-Farben, mit dem Wert über jedem Balken, und ein Diagramm ohne lesbare Daten wird nicht mehr gezeichnet.",
            it: "Grafici del coach IA: le barre apparivano come blocchi neri, senza assi. Ora usano i colori dell'app, con il valore sopra ogni barra, e un grafico senza dati leggibili non viene più disegnato.",
          },
          {
            en: "AI coach: driver names from the leaderboard now stand out in colour in the answers.",
            fr: "Coach IA : les noms des pilotes du classement ressortent désormais en couleur dans les réponses.",
            es: "Coach IA: los nombres de los pilotos de la clasificación destacan ahora en color en las respuestas.",
            de: "KI-Coach: Die Namen der Fahrer aus der Rangliste heben sich in den Antworten jetzt farbig ab.",
            it: "Coach IA: i nomi dei piloti della classifica ora risaltano a colori nelle risposte.",
          },
          {
            en: "AI coach: a new Question ideas button offers ready-made questions sorted by theme; one click sends the question.",
            fr: "Coach IA : un nouveau bouton « Idées de questions » propose des questions toutes prêtes classées par thème ; un clic envoie la question.",
            es: "Coach IA: un nuevo botón «Ideas de preguntas» propone preguntas ya hechas ordenadas por tema; un clic envía la pregunta.",
            de: "KI-Coach: Ein neuer Button „Fragenideen“ bietet fertige Fragen nach Themen sortiert; ein Klick sendet die Frage.",
            it: "Coach IA: un nuovo pulsante «Idee di domande» propone domande già pronte ordinate per tema; un clic invia la domanda.",
          },
          {
            en: "AI answers: gaps without a sign, positions, ranks and percentages now stand out, and a semicolon starts a new point.",
            fr: "Réponses de l'IA : les écarts sans signe, les positions, les rangs et les pourcentages ressortent désormais, et un point-virgule ouvre un nouveau point.",
            es: "Respuestas de la IA: las diferencias sin signo, las posiciones, los puestos y los porcentajes destacan ahora, y un punto y coma abre un nuevo punto.",
            de: "KI-Antworten: Abstände ohne Vorzeichen, Positionen, Ränge und Prozentwerte heben sich jetzt ab, und ein Semikolon beginnt einen neuen Punkt.",
            it: "Risposte dell'IA: i distacchi senza segno, le posizioni, i posti e le percentuali ora risaltano, e un punto e virgola apre un nuovo punto.",
          },
          {
            en: "AI coach: detailed answers use a wider choice of sections (leaderboard, setup, tyres, fuel, strategy, incidents...) and show only the ones the question concerns.",
            fr: "Coach IA : les réponses détaillées disposent d'un choix plus large de rubriques (classement, réglages, pneus, carburant, stratégie, incidents…) et n'affichent que celles que la question concerne.",
            es: "Coach IA: las respuestas detalladas disponen de más apartados (clasificación, reglajes, neumáticos, combustible, estrategia, incidentes…) y solo muestran los que la pregunta concierne.",
            de: "KI-Coach: Ausführliche Antworten haben eine größere Auswahl an Abschnitten (Rangliste, Setup, Reifen, Kraftstoff, Strategie, Zwischenfälle …) und zeigen nur die zur Frage passenden.",
            it: "Coach IA: le risposte dettagliate dispongono di più sezioni (classifica, assetto, gomme, carburante, strategia, incidenti…) e mostrano solo quelle che la domanda riguarda.",
          },
          {
            en: "AI coach: every position now says what it refers to, this session (online or offline) or the community leaderboard.",
            fr: "Coach IA : chaque position précise désormais son cadre, cette séance (en ligne ou hors ligne) ou le classement de la communauté.",
            es: "Coach IA: cada posición indica ahora a qué se refiere, esta sesión (en línea o sin conexión) o la clasificación de la comunidad.",
            de: "KI-Coach: Jede Platzierung nennt jetzt ihren Bezug, diese Session (online oder offline) oder die Community-Rangliste.",
            it: "Coach IA: ogni posizione indica ora a cosa si riferisce, questa sessione (online o offline) o la classifica della comunità.",
          },
          {
            en: "AI answers: a dense paragraph is now split into a lead sentence followed by separate points.",
            fr: "Réponses de l'IA : un paragraphe compact est désormais découpé en une phrase d'en-tête suivie de points séparés.",
            es: "Respuestas de la IA: un párrafo denso se divide ahora en una frase inicial seguida de puntos separados.",
            de: "KI-Antworten: Ein dichter Absatz wird jetzt in einen Leitsatz und einzelne Punkte aufgeteilt.",
            it: "Risposte dell'IA: un paragrafo denso viene ora diviso in una frase iniziale seguita da punti separati.",
          },
          {
            en: "AI answers: the same readable layout everywhere, including setup comparison, setup audit and the \"Test the AI\" button.",
            fr: "Réponses de l'IA : la même mise en forme lisible partout, y compris la comparaison de réglages, l'audit de réglage et le bouton « Tester l'IA ».",
            es: "Respuestas de la IA: el mismo formato legible en todas partes, incluida la comparación de reglajes, la auditoría de reglaje y el botón «Probar la IA».",
            de: "KI-Antworten: überall dieselbe gut lesbare Darstellung, auch im Setup-Vergleich, in der Setup-Prüfung und beim Button „KI testen“.",
            it: "Risposte dell'IA: la stessa formattazione leggibile ovunque, compresi il confronto degli assetti, l'audit dell'assetto e il pulsante «Prova l'IA».",
          },
          {
            en: "AI coach: easier to read. Tables are drawn as tables, lap times stand out, rankings get numbered badges and every section has a colour.",
            fr: "Coach IA : lecture plus facile. Les tableaux sont dessinés en tableaux, les temps ressortent, les classements ont des pastilles numérotées et chaque rubrique a une couleur.",
            es: "Coach IA: lectura más fácil. Las tablas se dibujan como tablas, los tiempos destacan, las clasificaciones llevan insignias numeradas y cada apartado tiene un color.",
            de: "KI-Coach: besser lesbar. Tabellen werden als Tabellen dargestellt, Zeiten stechen hervor, Ranglisten haben nummerierte Marken und jeder Abschnitt hat eine Farbe.",
            it: "Coach IA: lettura più facile. Le tabelle sono disegnate come tabelle, i tempi risaltano, le classifiche hanno badge numerati e ogni sezione ha un colore.",
          },
          {
            en: "AI coach: every answer now sits in a card, and an answer that goes into detail is split into coloured sections.",
            fr: "Coach IA : toute réponse s'affiche dans une carte, et une réponse qui se développe est découpée en rubriques colorées.",
            es: "Coach IA: toda respuesta se muestra en una tarjeta, y una respuesta que se desarrolla se divide en apartados de color.",
            de: "KI-Coach: Jede Antwort steht jetzt in einer Karte, und eine ausführlichere Antwort wird in farbige Abschnitte gegliedert.",
            it: "Coach IA: ogni risposta appare in una scheda, e una risposta più approfondita viene divisa in sezioni colorate.",
          },
          {
            en: "AI coach: it now knows who leads the leaderboard of the session's combo, and asks you to clarify a question that is too vague.",
            fr: "Coach IA : il sait maintenant qui est en tête du classement sur le combo de la session, et demande une précision quand la question est trop vague.",
            es: "Coach IA: ahora sabe quién lidera la clasificación del combo de la sesión y pide una precisión cuando la pregunta es demasiado vaga.",
            de: "KI-Coach: Er weiß jetzt, wer die Rangliste der Kombination der Session anführt, und bittet um eine Präzisierung, wenn die Frage zu vage ist.",
            it: "Coach IA: ora sa chi è in testa alla classifica della combinazione della sessione e chiede una precisazione quando la domanda è troppo vaga.",
          },
          {
            en: "OhneSpeed references: the \"My combos\" button, the same as on the leaderboards, shows your level and lists only the combos you have driven.",
            fr: "Références OhneSpeed : le bouton « Mes combos », le même que sur les classements, affiche votre niveau et ne liste que les combos que vous avez roulés.",
            es: "Referencias OhneSpeed: el botón «Mis combos», el mismo que en las clasificaciones, muestra tu nivel y solo lista los combos que has rodado.",
            de: "OhneSpeed-Referenzen: Die Schaltfläche „Meine Kombos“, dieselbe wie in den Ranglisten, zeigt dein Niveau und listet nur die Kombinationen, die du gefahren bist.",
            it: "Riferimenti OhneSpeed: il pulsante «Le mie combo», lo stesso delle classifiche, mostra il tuo livello ed elenca solo le combinazioni che hai guidato.",
          },
          {
            en: "Settings overview: the value of a feature that is on and set up is shown in green.",
            fr: "Vue d'ensemble des réglages : la valeur d'une fonction allumée et réglée s'affiche en vert.",
            es: "Resumen de ajustes: el valor de una función activada y configurada se muestra en verde.",
            de: "Einstellungsübersicht: Der Wert einer eingeschalteten und eingerichteten Funktion wird grün angezeigt.",
            it: "Panoramica delle impostazioni: il valore di una funzione attiva e configurata è mostrato in verde.",
          },
          {
            en: "Startup: the app now loads only your language instead of all five, so its startup file is about a quarter lighter.",
            fr: "Démarrage : l'app ne charge plus que votre langue au lieu des cinq, son fichier de démarrage est allégé d'un quart environ.",
            es: "Arranque: la app solo carga tu idioma en lugar de los cinco; su archivo de arranque es aproximadamente una cuarta parte más ligero.",
            de: "Start: Die App lädt nur noch deine Sprache statt aller fünf; ihre Startdatei ist etwa ein Viertel leichter.",
            it: "Avvio: l'app carica solo la tua lingua invece di tutte e cinque; il suo file di avvio è più leggero di circa un quarto.",
          },
          {
            en: "Setup comparison: a line under “Compare” explains how to build a new setup from both, and leads to the settings to pick.",
            fr: "Comparaison de setups : une ligne sous « Comparer » explique comment créer un nouveau setup à partir des deux, et mène aux réglages à choisir.",
            es: "Comparación de setups: una línea bajo «Comparar» explica cómo crear un nuevo setup a partir de los dos y lleva a los ajustes que elegir.",
            de: "Setup-Vergleich: Eine Zeile unter „Vergleichen“ erklärt, wie man aus beiden ein neues Setup macht, und führt zu den Einstellungen zur Auswahl.",
            it: "Confronto di setup: una riga sotto «Confronta» spiega come creare un nuovo setup dai due e porta alle regolazioni da scegliere.",
          },
          {
            en: "Shared setups: “Compare to mine” compares an online setup with one of yours (differences, rule-based reading, AI) without downloading it.",
            fr: "Setups partagés : « Comparer au mien » compare un setup en ligne à un des tiens (écarts, lecture par règles, IA) sans le télécharger.",
            es: "Setups compartidos: «Comparar con el mío» compara un setup en línea con uno de los tuyos (diferencias, lectura por reglas, IA) sin descargarlo.",
            de: "Geteilte Setups: „Mit meinem vergleichen“ vergleicht ein Online-Setup mit einem deiner Setups (Unterschiede, regelbasierte Auswertung, KI), ohne es herunterzuladen.",
            it: "Setup condivisi: «Confronta con il mio» confronta un setup online con uno dei tuoi (differenze, lettura per regole, IA) senza scaricarlo.",
          },
          {
            en: "AI Coach: it now knows the character of each class (Hypercar, LMP2, LMGT3) and of each track in the game, and names the corners in post-race and telemetry analyses.",
            fr: "Coach IA : il connaît désormais le caractère de chaque classe (Hypercar, LMP2, LMGT3) et de chaque circuit du jeu, et nomme les virages dans les analyses d'après-course et de télémétrie.",
            es: "Coach IA: ahora conoce el carácter de cada clase (Hypercar, LMP2, LMGT3) y de cada circuito del juego, y nombra las curvas en los análisis de después de la carrera y de telemetría.",
            de: "KI-Coach: Er kennt jetzt den Charakter jeder Klasse (Hypercar, LMP2, LMGT3) und jeder Strecke im Spiel und nennt die Kurven in den Analysen nach dem Rennen und der Telemetrie.",
            it: "Coach IA: ora conosce il carattere di ogni classe (Hypercar, LMP2, LMGT3) e di ogni circuito del gioco, e nomina le curve nelle analisi post-gara e di telemetria.",
          },
          {
            en: "AI audit of a setup: it now reviews every setting the garage lets you change (aero, cooling, brakes, electronics, differential, suspension, dampers, tyres), and each suggestion has its own Apply button.",
            fr: "Audit IA d'un setup : il relit désormais tous les réglages modifiables au garage (aéro, refroidissement, freins, électronique, différentiel, suspension, amortisseurs, pneus), et chaque proposition a son bouton Appliquer.",
            es: "Auditoría IA de un setup: ahora revisa todos los ajustes modificables en el garaje (aero, refrigeración, frenos, electrónica, diferencial, suspensión, amortiguadores, neumáticos), y cada propuesta tiene su botón Aplicar.",
            de: "KI-Audit eines Setups: Es prüft jetzt alle in der Garage änderbaren Einstellungen (Aero, Kühlung, Bremsen, Elektronik, Differenzial, Fahrwerk, Dämpfer, Reifen), und jeder Vorschlag hat seinen eigenen Übernehmen-Knopf.",
            it: "Audit IA di un setup: ora rilegge tutte le regolazioni modificabili ai box (aero, raffreddamento, freni, elettronica, differenziale, sospensioni, ammortizzatori, gomme), e ogni proposta ha il suo pulsante Applica.",
          },
          {
            en: "Setup assistant and AI audit: while a version made by the app has not been driven, new changes go into it instead of creating a new version on every click.",
            fr: "Assistant et audit IA des setups : tant qu'une version créée par l'app n'a pas roulé, les nouveaux changements s'y ajoutent au lieu de créer une version à chaque clic.",
            es: "Asistente y auditoría IA de setups: mientras una versión creada por la app no se haya rodado, los nuevos cambios se añaden a ella en lugar de crear una versión en cada clic.",
            de: "Setup-Assistent und KI-Audit: Solange eine von der App erstellte Version nicht gefahren wurde, kommen neue Änderungen in sie, statt bei jedem Klick eine neue Version anzulegen.",
            it: "Assistente e audit IA dei setup: finché una versione creata dall'app non è stata guidata, le nuove modifiche vi si aggiungono invece di creare una versione a ogni clic.",
          },
          {
            en: "AI audit of a setup with a local model (Ollama): the analysis no longer fails with “unreadable answer”.",
            fr: "Audit IA d'un setup avec un modèle local (Ollama) : l'analyse n'échoue plus sur « réponse illisible ».",
            es: "Auditoría IA de un setup con un modelo local (Ollama): el análisis ya no falla con «respuesta ilegible».",
            de: "KI-Audit eines Setups mit einem lokalen Modell (Ollama): Die Analyse scheitert nicht mehr an „unlesbarer Antwort“.",
            it: "Audit IA di un setup con un modello locale (Ollama): l'analisi non fallisce più con «risposta illeggibile».",
          },
          {
            en: "Setups, All setups: the list is grouped by track, with flag and count, like on the home page. Each track folds away with one click.",
            fr: "Setups, Tous les setups : la liste est regroupée par circuit, avec drapeau et compteur, comme sur l'accueil. Chaque circuit se replie d'un clic.",
            es: "Setups, Todos los setups: la lista se agrupa por circuito, con bandera y contador, como en la página de inicio. Cada circuito se pliega con un clic.",
            de: "Setups, Alle Setups: Die Liste ist nach Strecke gruppiert, mit Flagge und Anzahl, wie auf der Startseite. Jede Strecke lässt sich mit einem Klick einklappen.",
            it: "Setup, Tutti i setup: l'elenco è raggruppato per circuito, con bandiera e conteggio, come nella home. Ogni circuito si chiude con un clic.",
          },
          {
            en: "AI Coach: the analysis window is wider and adapts to the window size. Each part of the quick or full analysis gets its own coloured card; time lost shows in red, time gained in green.",
            fr: "Coach IA : la fenêtre d'analyse est plus large et s'adapte à la taille de la fenêtre. Chaque partie de l'analyse rapide ou complète a sa carte colorée ; le temps perdu s'affiche en rouge, le temps gagné en vert.",
            es: "Coach IA: la ventana de análisis es más ancha y se adapta al tamaño de la ventana. Cada parte del análisis rápido o completo tiene su tarjeta de color; el tiempo perdido aparece en rojo, el ganado en verde.",
            de: "KI-Coach: Das Analysefenster ist breiter und passt sich der Fenstergröße an. Jeder Teil der Schnell- oder Vollanalyse hat eine eigene farbige Karte; verlorene Zeit erscheint rot, gewonnene grün.",
            it: "Coach IA: la finestra di analisi è più larga e si adatta alla dimensione della finestra. Ogni parte dell'analisi rapida o completa ha la sua scheda colorata; il tempo perso appare in rosso, quello guadagnato in verde.",
          },
          {
            en: "Telemetry, Studio view: the charts panel is now narrow by default, so the whole track stays visible. One click widens or narrows it.",
            fr: "Télémétrie, vue Studio : le panneau des courbes est désormais réduit par défaut, pour voir le circuit en entier. Un clic l'agrandit ou le réduit.",
            es: "Telemetría, vista Studio: el panel de curvas ahora es estrecho por defecto, para ver el circuito entero. Un clic lo amplía o lo reduce.",
            de: "Telemetrie, Studio-Ansicht: Das Kurvenpanel ist jetzt standardmäßig schmal, damit die ganze Strecke sichtbar bleibt. Ein Klick verbreitert oder verkleinert es.",
            it: "Telemetria, vista Studio: il pannello dei grafici ora è stretto per impostazione predefinita, per vedere l'intero circuito. Un clic lo allarga o lo riduce.",
          },
          {
            en: "Telemetry: the map now frames the whole track, centred, even when the selected lap is incomplete. The Studio view opens on the full-track overview, which you can zoom with the wheel and drag.",
            fr: "Télémétrie : la carte cadre désormais le circuit entier, centré, même quand le tour choisi est incomplet. La vue Studio s'ouvre sur la vue d'ensemble du circuit, qui se zoome à la molette et se déplace à la souris.",
            es: "Telemetría: el mapa ahora encuadra el circuito entero, centrado, aunque la vuelta elegida esté incompleta. La vista Studio se abre con la vista general del circuito, que se amplía con la rueda y se arrastra.",
            de: "Telemetrie: Die Karte zeigt jetzt die ganze Strecke, zentriert, auch wenn die gewählte Runde unvollständig ist. Die Studio-Ansicht öffnet mit der Gesamtübersicht der Strecke, die sich per Mausrad zoomen und ziehen lässt.",
            it: "Telemetria: la mappa ora inquadra l'intero circuito, centrato, anche quando il giro scelto è incompleto. La vista Studio si apre sulla panoramica del circuito, che si ingrandisce con la rotella e si trascina.",
          },
          {
            en: "AI Coach: the analysis now waits for the community times of your combo before starting, so it can place your pace against other drivers.",
            fr: "Coach IA : l'analyse attend désormais les temps de la communauté sur ton combo avant de partir, pour situer ton rythme face aux autres pilotes.",
            es: "Coach IA: el análisis ahora espera los tiempos de la comunidad de tu combo antes de empezar, para situar tu ritmo frente a otros pilotos.",
            de: "KI-Coach: Die Analyse wartet jetzt auf die Community-Zeiten deiner Kombination, bevor sie startet, um dein Tempo gegenüber anderen Fahrern einzuordnen.",
            it: "Coach IA: l'analisi ora attende i tempi della community sulla tua combo prima di partire, per collocare il tuo passo rispetto agli altri piloti.",
          },
          {
            en: "AI Coach: while the analysis is being prepared, the \"Analysing\" message now shows large in the centre of the window.",
            fr: "Coach IA : pendant la préparation de l'analyse, le message « Analyse en cours » s'affiche désormais en grand au centre de la fenêtre.",
            es: "Coach IA: mientras se prepara el análisis, el mensaje «Análisis en curso» aparece ahora en grande en el centro de la ventana.",
            de: "KI-Coach: Während die Analyse vorbereitet wird, erscheint die Meldung „Analyse läuft“ jetzt groß in der Fenstermitte.",
            it: "Coach IA: durante la preparazione dell'analisi, il messaggio «Analisi in corso» appare ora in grande al centro della finestra.",
          },
          {
            en: "Telemetry: each recording in the list now starts with the eye icon, as in the sessions list.",
            fr: "Télémétrie : chaque enregistrement de la liste commence désormais par l'icône œil, comme dans la liste des séances.",
            es: "Telemetría: cada grabación de la lista empieza ahora con el icono del ojo, como en la lista de sesiones.",
            de: "Telemetrie: Jede Aufzeichnung in der Liste beginnt jetzt mit dem Augensymbol, wie in der Sitzungsliste.",
            it: "Telemetria: ogni registrazione dell'elenco inizia ora con l'icona dell'occhio, come nell'elenco delle sessioni.",
          },
          {
            en: "Your first name: it now sits in Config › The game and me and is asked at first launch or after this update. The radio engineer says it and the AI Coach uses it in its analyses; without a first name, they use your player name.",
            fr: "Ton prénom : il se règle maintenant dans Config › Le jeu et moi et est demandé au premier lancement ou après cette mise à jour. L'ingénieur radio le dit et le Coach IA l'emploie dans ses analyses ; sans prénom, ils utilisent ton nom de joueur.",
            es: "Tu nombre: ahora se ajusta en Config › El juego y yo y se pide en el primer inicio o tras esta actualización. El ingeniero de radio lo dice y el Coach IA lo usa en sus análisis; sin nombre, usan tu nombre de jugador.",
            de: "Dein Vorname: Er steht jetzt unter Einstellungen › Das Spiel und ich und wird beim ersten Start oder nach diesem Update abgefragt. Der Renningenieur sagt ihn und der KI-Coach verwendet ihn in seinen Analysen; ohne Vornamen nutzen sie deinen Spielernamen.",
            it: "Il tuo nome: ora si imposta in Config › Il gioco e io e viene chiesto al primo avvio o dopo questo aggiornamento. L'ingegnere radio lo dice e il Coach IA lo usa nelle sue analisi; senza nome usano il tuo nome giocatore.",
          },
          {
            en: "First name pronunciation: if the voice mispronounces your first name, write how it should be said next to your first name (Config › The game and me) or in the Radio engineer settings. Your written first name stays unchanged.",
            fr: "Prononciation du prénom : si la voix écorche ton prénom, écris comment le dire à côté du prénom (Config › Le jeu et moi) ou dans les réglages de l'Ingénieur radio. Ton prénom écrit ne change pas.",
            es: "Pronunciación del nombre: si la voz pronuncia mal tu nombre, escribe cómo decirlo junto al nombre (Config › El juego y yo) o en los ajustes del Ingeniero de radio. Tu nombre escrito no cambia.",
            de: "Aussprache des Vornamens: Spricht die Stimme deinen Vornamen falsch aus, schreib neben dem Vornamen (Einstellungen › Das Spiel und ich) oder in den Einstellungen des Renningenieurs, wie er klingen soll. Der geschriebene Vorname bleibt unverändert.",
            it: "Pronuncia del nome: se la voce pronuncia male il tuo nome, scrivi come dirlo accanto al nome (Config › Il gioco e io) o nelle impostazioni dell'Ingegnere radio. Il nome scritto non cambia.",
          },
          {
            en: "Indexing: the window no longer freezes while sessions are indexed, reindexed or purged, or while setups are scanned.",
            fr: "Indexation : la fenêtre ne se fige plus pendant l'indexation, la réindexation ou la purge des séances, ni pendant le scan des setups.",
            es: "Indexación: la ventana ya no se congela mientras se indexan, reindexan o purgan las sesiones, ni al escanear los setups.",
            de: "Indizierung: Das Fenster friert nicht mehr ein, während Sitzungen indiziert, neu indiziert oder bereinigt oder Setups gescannt werden.",
            it: "Indicizzazione: la finestra non si blocca più durante l'indicizzazione, la reindicizzazione o la pulizia delle sessioni, né durante la scansione dei setup.",
          },
          {
            en: "Class order: LMP2 ELMS now comes before LMP2 WEC on every page.",
            fr: "Ordre des classes : la LMP2 ELMS passe avant la LMP2 WEC sur toutes les pages.",
            es: "Orden de las clases: LMP2 ELMS va ahora antes que LMP2 WEC en todas las páginas.",
            de: "Klassenreihenfolge: LMP2 ELMS steht jetzt auf allen Seiten vor LMP2 WEC.",
            it: "Ordine delle classi: la LMP2 ELMS viene ora prima della LMP2 WEC in tutte le pagine.",
          },
          {
            en: "Session detail: values are centred under their titles (track limits, penalties, incidents), the yellow text is darker on a light background, and the badges next to the date are the same height.",
            fr: "Détail de séance : les valeurs sont centrées sous leurs titres (limites de piste, pénalités, incidents), le texte jaune est plus foncé sur fond clair et les badges à côté de la date ont la même hauteur.",
            es: "Detalle de sesión: los valores quedan centrados bajo sus títulos (límites de pista, penalizaciones, incidentes), el texto amarillo es más oscuro sobre fondo claro y las insignias junto a la fecha tienen la misma altura.",
            de: "Sitzungsdetail: Die Werte stehen zentriert unter ihren Titeln (Streckenbegrenzungen, Strafen, Vorfälle), der gelbe Text ist auf hellem Grund dunkler, und die Abzeichen neben dem Datum sind gleich hoch.",
            it: "Dettaglio sessione: i valori sono centrati sotto i titoli (limiti di pista, penalità, incidenti), il testo giallo è più scuro su sfondo chiaro e i badge accanto alla data hanno la stessa altezza.",
          },
          {
            en: "Penalties: a disqualification shows the driver when the session result has a single disqualified driver. The game's message names no one.",
            fr: "Pénalités : une disqualification affiche le pilote quand le résultat de la séance compte un seul disqualifié. Le message du jeu ne nomme personne.",
            es: "Penalizaciones: una descalificación muestra el piloto cuando el resultado de la sesión tiene un solo descalificado. El mensaje del juego no nombra a nadie.",
            de: "Strafen: Eine Disqualifikation zeigt den Fahrer, wenn das Sitzungsergebnis genau einen Disqualifizierten enthält. Die Meldung des Spiels nennt niemanden.",
            it: "Penalità: una squalifica mostra il pilota quando il risultato della sessione ha un solo squalificato. Il messaggio del gioco non nomina nessuno.",
          },
          {
            en: "Session detail: your rows in the chat, incidents, penalties and track limits tabs are framed in blue all the way round.",
            fr: "Détail de séance : vos lignes dans les onglets Chat, Incidents, Pénalités et Limites de piste sont entourées de bleu sur tout le tour.",
            es: "Detalle de sesión: tus filas en las pestañas Chat, Incidentes, Penalizaciones y Límites de pista tienen un marco azul completo.",
            de: "Sitzungsdetail: Deine Zeilen in den Reitern Chat, Vorfälle, Strafen und Streckenbegrenzungen sind rundum blau umrahmt.",
            it: "Dettaglio sessione: le tue righe nelle schede Chat, Incidenti, Penalità e Limiti di pista hanno una cornice blu completa.",
          },
          {
            en: "Session detail: every other row is shaded in the chat, incidents, penalties and track limits tabs.",
            fr: "Détail de séance : une ligne sur deux est colorée dans les onglets Chat, Incidents, Pénalités et Limites de piste.",
            es: "Detalle de sesión: una de cada dos filas está sombreada en las pestañas Chat, Incidentes, Penalizaciones y Límites de pista.",
            de: "Sitzungsdetail: In den Reitern Chat, Vorfälle, Strafen und Streckenbegrenzungen ist jede zweite Zeile eingefärbt.",
            it: "Dettaglio sessione: una riga su due è colorata nelle schede Chat, Incidenti, Penalità e Limiti di pista.",
          },
          {
            en: "Session detail: column titles are all the same colour (track limits, lap table).",
            fr: "Détail de séance : les titres de colonnes sont tous de la même couleur (limites de piste, tableau des tours).",
            es: "Detalle de sesión: los títulos de las columnas tienen todos el mismo color (límites de pista, tabla de vueltas).",
            de: "Sitzungsdetail: Alle Spaltentitel haben dieselbe Farbe (Streckenbegrenzungen, Rundentabelle).",
            it: "Dettaglio sessione: i titoli delle colonne hanno tutti lo stesso colore (limiti di pista, tabella dei giri).",
          },
          {
            en: "Setups: the “All setups” list gets the same eye button as the session list.",
            fr: "Setups : la liste « Tous les setups » reçoit le même bouton œil que la liste des séances.",
            es: "Setups: la lista «Todos los setups» recibe el mismo botón de ojo que la lista de sesiones.",
            de: "Setups: Die Liste „Alle Setups“ erhält dieselbe Augen-Schaltfläche wie die Sitzungsliste.",
            it: "Setup: l'elenco «Tutti i setup» riceve lo stesso pulsante occhio dell'elenco delle sessioni.",
          },
          {
            en: "Session detail: penalties and incidents are laid out in columns (driver, penalty, reason, what was hit) instead of the game's raw text. Driver names line up whatever the car number.",
            fr: "Détail de séance : les pénalités et les incidents sont rangés en colonnes (pilote, pénalité, motif, ce qui a été touché) au lieu du texte brut du jeu. Les noms des pilotes sont alignés quel que soit le numéro de la voiture.",
            es: "Detalle de sesión: las penalizaciones y los incidentes se ordenan en columnas (piloto, penalización, motivo, lo que se tocó) en lugar del texto bruto del juego. Los nombres de los pilotos quedan alineados sea cual sea el número del coche.",
            de: "Sitzungsdetail: Strafen und Vorfälle stehen in Spalten (Fahrer, Strafe, Grund, was getroffen wurde) statt im Rohtext des Spiels. Die Fahrernamen sind unabhängig von der Startnummer ausgerichtet.",
            it: "Dettaglio sessione: penalità e incidenti sono ordinati in colonne (pilota, penalità, motivo, cosa è stato toccato) invece del testo grezzo del gioco. I nomi dei piloti sono allineati qualunque sia il numero dell'auto.",
          },
          {
            en: "Startup: the app loads less data when it opens.",
            fr: "Démarrage : l'app charge moins de données à l'ouverture.",
            es: "Inicio: la app carga menos datos al abrirse.",
            de: "Start: Die App lädt beim Öffnen weniger Daten.",
            it: "Avvio: l'app carica meno dati all'apertura.",
          },
          {
            en: "Telemetry: playback is smoother in the Studio view, the charts are no longer rebuilt at every frame.",
            fr: "Télémétrie : la lecture est plus fluide dans la vue Studio, les graphes ne sont plus reconstruits à chaque image.",
            es: "Telemetría: la reproducción es más fluida en la vista Studio, los gráficos ya no se reconstruyen en cada imagen.",
            de: "Telemetrie: Die Wiedergabe in der Studio-Ansicht ist flüssiger, die Diagramme werden nicht mehr bei jedem Bild neu aufgebaut.",
            it: "Telemetria: la riproduzione è più fluida nella vista Studio, i grafici non vengono più ricostruiti a ogni immagine.",
          },
          {
            en: "AI API keys: they are now kept in the Windows credential vault instead of the app's database. Nothing to redo, existing keys are moved automatically.",
            fr: "Clés API de l'IA : elles sont maintenant rangées dans le coffre de Windows et non plus dans la base de l'app. Rien à refaire, les clés existantes sont déplacées toutes seules.",
            es: "Claves API de la IA: ahora se guardan en el almacén de credenciales de Windows y no en la base de la app. No hay que rehacer nada, las claves existentes se mueven solas.",
            de: "KI-API-Schlüssel: Sie liegen jetzt im Windows-Anmeldeinformationsspeicher statt in der Datenbank der App. Nichts zu tun, vorhandene Schlüssel werden automatisch verschoben.",
            it: "Chiavi API dell'IA: ora sono conservate nell'archivio credenziali di Windows e non più nel database dell'app. Niente da rifare, le chiavi esistenti vengono spostate da sole.",
          },
          {
            en: "Remote panel: the device count shows the tablets actually in use. A tablet left unused for 12 hours asks for the code again.",
            fr: "Régie : le nombre d'appareils compte les tablettes réellement en service. Une tablette inutilisée depuis 12 heures redemande le code.",
            es: "Regie: el número de dispositivos cuenta las tabletas realmente en uso. Una tableta sin usar durante 12 horas vuelve a pedir el código.",
            de: "Regie: Die Gerätezahl zählt die tatsächlich genutzten Tablets. Ein Tablet, das 12 Stunden ungenutzt war, fragt den Code erneut ab.",
            it: "Regia: il numero di dispositivi conta i tablet realmente in uso. Un tablet inutilizzato da 12 ore richiede di nuovo il codice.",
          },
          {
            en: "Empty session purge: removed files are kept for 30 days instead of being deleted at once. A purge that would remove more than half of your history is refused.",
            fr: "Purge des séances vides : les fichiers retirés sont gardés 30 jours au lieu d'être effacés tout de suite. Une purge qui retirerait plus de la moitié de l'historique est refusée.",
            es: "Purga de sesiones vacías: los archivos retirados se conservan 30 días en lugar de borrarse al momento. Se rechaza una purga que retiraría más de la mitad del historial.",
            de: "Leere Sessions entfernen: Entfernte Dateien werden 30 Tage aufbewahrt statt sofort gelöscht. Eine Bereinigung, die mehr als die Hälfte des Verlaufs entfernen würde, wird abgelehnt.",
            it: "Pulizia delle sessioni vuote: i file rimossi vengono conservati per 30 giorni invece di essere eliminati subito. Una pulizia che rimuoverebbe più della metà dello storico viene rifiutata.",
          },
          {
            en: "Telemetry: each recording in the list has the eye button in front, as in the session list.",
            fr: "Télémétrie : chaque enregistrement de la liste a le bouton œil devant, comme dans la liste des sessions.",
            es: "Telemetría: cada grabación de la lista tiene delante el botón del ojo, como en la lista de sesiones.",
            de: "Telemetrie: Jede Aufzeichnung in der Liste hat vorne den Augen-Knopf, wie in der Sessionliste.",
            it: "Telemetria: ogni registrazione dell'elenco ha davanti il pulsante a occhio, come nell'elenco delle sessioni.",
          },
          {
            en: "AI Coach with Ollama: a new “Let the model think” option on the Ollama card. Off by default (faster answers); on, a model that can think does so before answering, except on the radio.",
            fr: "Coach IA avec Ollama : nouvelle option « Laisser réfléchir le modèle » sur la carte Ollama. Désactivée par défaut (réponses plus rapides) ; activée, un modèle qui sait réfléchir le fait avant de répondre, sauf à la radio.",
            es: "Coach IA con Ollama: nueva opción «Dejar razonar al modelo» en la tarjeta de Ollama. Desactivada por defecto (respuestas más rápidas); activada, un modelo que sabe razonar lo hace antes de responder, salvo por radio.",
            de: "KI-Coach mit Ollama: neue Option „Modell nachdenken lassen“ auf der Ollama-Karte. Standardmäßig aus (schnellere Antworten); an, denkt ein Modell, das es kann, vor der Antwort nach, außer im Funk.",
            it: "Coach IA con Ollama: nuova opzione «Lascia ragionare il modello» nella scheda Ollama. Disattivata per impostazione predefinita (risposte più rapide); attivata, un modello che sa ragionare lo fa prima di rispondere, tranne alla radio.",
          },
          {
            en: "AI Coach: it now knows your whole history on the track, every car included (sessions, races, average and best class position), so it can compare a session with your other races there.",
            fr: "Coach IA : il connaît tout ton historique sur le circuit, toutes voitures comprises (séances, courses, place moyenne et meilleure place en classe), et peut donc comparer une séance à tes autres courses sur place.",
            es: "Coach IA: ahora conoce todo tu historial en el circuito, con todos los coches (sesiones, carreras, posición media y mejor posición en la clase), así que puede comparar una sesión con tus otras carreras allí.",
            de: "KI-Coach: Er kennt jetzt deine gesamte Historie auf der Strecke mit allen Autos (Sitzungen, Rennen, durchschnittliche und beste Klassenplatzierung) und kann eine Sitzung so mit deinen anderen Rennen dort vergleichen.",
            it: "Coach IA: ora conosce tutto il tuo storico sul circuito, con tutte le auto (sessioni, gare, posizione media e migliore di classe), quindi può confrontare una sessione con le tue altre gare lì.",
          },
        ],
      },
      {
    kind: "fixed",
    items: [
          {
            en: "French voice on this PC: “1 minute” is now read “une minute”, not “un minute”.",
            fr: "Voix française de l'ordinateur : « 1 minute » se dit maintenant « une minute », et non plus « un minute ».",
            es: "Voz francesa del ordenador: « 1 minute » ahora se lee « une minute », no « un minute ».",
            de: "Französische Computerstimme: „1 minute“ wird jetzt „une minute“ gesprochen, nicht mehr „un minute“.",
            it: "Voce francese del computer: « 1 minute » ora si legge « une minute », non più « un minute ».",
            pt: "Voz francesa do computador: « 1 minute » agora é lido « une minute », e não mais « un minute ».",
          },
          {
            en: "Pit orders by voice: an order given in the pit lane, or just before the line, is now applied after your “yes”.",
            fr: "Ordres du stand à la voix : un ordre donné dans la voie des stands, ou juste avant la ligne, est désormais appliqué après ton « oui ».",
            es: "Órdenes de boxes por voz: una orden dada en el pit lane, o justo antes de la línea, ahora se aplica tras tu « sí ».",
            de: "Boxenanweisungen per Stimme: Eine Anweisung in der Boxengasse oder kurz vor der Linie wird jetzt nach deinem „Ja“ übernommen.",
            it: "Ordini ai box a voce: un ordine dato in corsia box, o appena prima della linea, ora viene applicato dopo il tuo « sì ».",
            pt: "Ordens de box por voz: uma ordem dada no pit lane, ou logo antes da linha, agora é aplicada depois do seu « sim ».",
          },
          {
            en: "Pit orders by voice: the engineer now says which wheels change (“front only”, “left side only”).",
            fr: "Ordres du stand à la voix : l'ingénieur dit maintenant quelles roues changent (« à l'avant seulement », « côté gauche seulement »).",
            es: "Órdenes de boxes por voz: el ingeniero ahora dice qué ruedas se cambian (« solo delante », « solo lado izquierdo »).",
            de: "Boxenanweisungen per Stimme: Der Ingenieur sagt jetzt, welche Räder gewechselt werden („nur vorne“, „nur links“).",
            it: "Ordini ai box a voce: l'ingegnere ora dice quali ruote cambiano (« solo davanti », « solo lato sinistro »).",
            pt: "Ordens de box por voz: o engenheiro agora diz quais rodas mudam (« só na frente », « só do lado esquerdo »).",
          },
          {
            en: "Fuel to the end: in a timed race, a slow pit-in lap no longer makes the engineer count too few laps and add too little fuel.",
            fr: "Essence jusqu'à la fin : en course au temps, un tour d'entrée aux stands plus lent ne fait plus compter trop peu de tours ni mettre trop peu d'essence.",
            es: "Combustible hasta el final: en carrera por tiempo, una vuelta lenta de entrada a boxes ya no hace contar pocas vueltas ni poner poco combustible.",
            de: "Sprit bis zum Ende: Im Zeitrennen lässt eine langsame Boxeneinfahrtsrunde nicht mehr zu wenige Runden zählen und zu wenig nachtanken.",
            it: "Benzina fino alla fine: nelle gare a tempo, un giro lento di rientro ai box non fa più contare troppi pochi giri né mettere poca benzina.",
            pt: "Combustível até o fim: em corrida por tempo, uma volta lenta de entrada nos boxes não faz mais contar voltas de menos nem pôr combustível de menos.",
          },
          {
            en: "Prepared Piper phrases: only the phrases the Derek voice does not have are prepared, and phrases starting with “Je” (French) are now read back from the disk.",
            fr: "Phrases Piper préparées : seules celles que la voix Derek n'a pas sont préparées, et les phrases avec « je » sont désormais relues sur le disque.",
            es: "Frases de Piper preparadas: solo se preparan las que la voz Derek no tiene, y las frases francesas con « je » se leen ya desde el disco.",
            de: "Vorbereitete Piper-Sätze: Nur Sätze, die die Derek-Stimme nicht hat, werden vorbereitet, und französische Sätze mit „je“ werden jetzt von der Festplatte gelesen.",
            it: "Frasi Piper preparate: si preparano solo quelle che la voce Derek non ha, e le frasi francesi con « je » ora vengono rilette dal disco.",
            pt: "Frases Piper preparadas: só as que a voz Derek não tem são preparadas, e as frases francesas com « je » agora são lidas do disco.",
          },
          {
            en: "Local voice: radio answers now wait for the voice on this PC instead of switching to Henri after 3 seconds; choosing “Local” offers to prepare the voice in advance.",
            fr: "Voix locale : les réponses radio attendent la voix de ce PC au lieu de passer sur Henri après 3 secondes ; choisir « Local » propose de préparer la voix d'avance.",
            es: "Voz local: las respuestas por radio esperan a la voz de este PC en lugar de pasar a Henri tras 3 segundos; elegir «Local» propone preparar la voz de antemano.",
            de: "Lokale Stimme: Funkantworten warten jetzt auf die Stimme dieses PCs, statt nach 3 Sekunden auf Henri zu wechseln; die Wahl „Lokal“ bietet an, die Stimme vorzubereiten.",
            it: "Voce locale: le risposte radio ora aspettano la voce di questo PC invece di passare a Henri dopo 3 secondi; scegliendo «Locale» si propone di preparare la voce in anticipo.",
          },
          {
            en: "Engineer: a small knock followed by a slow stretch no longer triggers “car too damaged”.",
            fr: "Ingénieur : un petit choc suivi d'un passage lent ne déclenche plus « voiture trop abîmée ».",
            es: "Ingeniero: un golpe leve seguido de un tramo lento ya no activa «coche demasiado dañado».",
            de: "Renningenieur: Ein kleiner Rempler mit anschließend langsamer Fahrt löst nicht mehr „Auto zu stark beschädigt“ aus.",
            it: "Ingegnere: un piccolo urto seguito da un tratto lento non fa più scattare «auto troppo danneggiata».",
          },
          {
            en: "Online voice and voice pack: the track welcome no longer waits 5 seconds before leaving, and it no longer stops the alerts from getting ready.",
            fr: "Voix en ligne et paquet de voix : l'accueil au circuit n'attend plus 5 secondes avant de partir, et n'empêche plus les alertes de se préparer.",
            es: "Voz en línea y paquete de voz: la bienvenida al circuito ya no espera 5 segundos antes de salir y ya no impide que las alertas se preparen.",
            de: "Online-Stimme und Sprachpaket: Die Begrüßung an der Strecke wartet nicht mehr 5 Sekunden und hindert die Warnungen nicht mehr an der Vorbereitung.",
            it: "Voce online e pacchetto voce: il benvenuto al circuito non aspetta più 5 secondi prima di partire e non impedisce più agli avvisi di prepararsi.",
          },
          {
            en: "Pit orders: “change all four tyres” now sets each wheel too, so the game keeps the new tyres instead of answering that it did not confirm.",
            fr: "Ordres aux stands : « change les quatre pneus » règle aussi chaque roue, et le jeu garde les pneus neufs au lieu de répondre qu'il n'a pas confirmé.",
            es: "Órdenes en boxes: «cambia los cuatro neumáticos» ajusta también cada rueda, y el juego conserva los neumáticos nuevos en lugar de responder que no lo confirmó.",
            de: "Boxenbefehle: „Wechsle alle vier Reifen“ stellt jetzt auch jedes Rad ein, und das Spiel behält die neuen Reifen, statt zu melden, dass es nicht bestätigt hat.",
            it: "Ordini ai box: «cambia tutte e quattro le gomme» imposta anche ogni ruota, e il gioco mantiene le gomme nuove invece di rispondere che non ha confermato.",
          },
          {
            en: "AI coach on the radio: it now knows your record lap's sectors and your best sector times on the track, so it can answer “how fast in sector 1 to beat my record?”.",
            fr: "Coach IA à la radio : il connaît maintenant les secteurs de ton tour record et tes meilleurs secteurs sur le circuit, pour répondre à « combien au secteur 1 pour battre mon record ? ».",
            es: "Coach IA por radio: ahora conoce los sectores de tu vuelta récord y tus mejores sectores en el circuito, para responder a «¿cuánto en el sector 1 para batir mi récord?».",
            de: "KI-Coach am Funk: Er kennt jetzt die Sektoren deiner Rekordrunde und deine besten Sektorzeiten auf der Strecke und kann „Wie schnell in Sektor 1, um meinen Rekord zu schlagen?“ beantworten.",
            it: "Coach IA in radio: ora conosce i settori del tuo giro record e i tuoi migliori settori sul circuito, per rispondere a «quanto nel settore 1 per battere il mio record?».",
          },
          {
            en: "Radio: leaving a session no longer triggers a string of yellow-flag calls for every sector.",
            fr: "Radio : quitter une séance ne déclenche plus une série de drapeaux jaunes dans tous les secteurs.",
            es: "Radio: salir de una sesión ya no provoca una serie de banderas amarillas en todos los sectores.",
            de: "Funk: Das Verlassen einer Sitzung löst keine Reihe gelber Flaggen in allen Sektoren mehr aus.",
            it: "Radio: uscire da una sessione non provoca più una serie di bandiere gialle in tutti i settori.",
          },
          {
            en: "Radio: when you are alone on track, a car parked in its garage or sent back to it no longer triggers “car coming, wait”.",
            fr: "Radio : seul en piste, une voiture garée au garage ou qui y retourne ne déclenche plus « voiture qui arrive, attends ».",
            es: "Radio: solo en pista, un coche aparcado en su garaje o que vuelve a él ya no provoca «coche que llega, espera».",
            de: "Funk: Allein auf der Strecke löst ein in der Garage geparktes oder dorthin zurückgesetztes Auto kein „Auto kommt, warte“ mehr aus.",
            it: "Radio: da solo in pista, un'auto parcheggiata nel box o che vi ritorna non fa più scattare «auto in arrivo, aspetta».",
          },
          {
            en: "Voice: a single slow Piper reply no longer switches the radio to the Windows voice for 30 seconds.",
            fr: "Voix : une seule réponse lente de Piper ne fait plus passer la radio sur la voix Windows pendant 30 secondes.",
            es: "Voz: una sola respuesta lenta de Piper ya no pasa la radio a la voz de Windows durante 30 segundos.",
            de: "Stimme: Eine einzelne langsame Antwort von Piper schaltet den Funk nicht mehr für 30 Sekunden auf die Windows-Stimme.",
            it: "Voce: una sola risposta lenta di Piper non fa più passare la radio alla voce di Windows per 30 secondi.",
          },
          {
            en: "Live: the plugin guide link now carries a “?” icon, so it reads as help rather than plain text.",
            fr: "Live : le lien vers le guide du plugin porte désormais une icône « ? », pour qu'il se lise comme une aide et non comme du texte.",
            es: "Directo: el enlace a la guía del plugin ahora lleva un icono «?», para que se lea como ayuda y no como texto.",
            de: "Live: Der Link zur Plugin-Anleitung trägt jetzt ein „?“-Symbol, damit er als Hilfe erkennbar ist.",
            it: "Diretta: il link alla guida del plugin ora ha un'icona «?», così si legge come aiuto e non come testo.",
          },
          {
            en: "Voice settings: the text no longer says “Piper” where it means the computer voice — it now says “Henri”, the name shown everywhere else in the app.",
            fr: "Réglages voix : les textes ne disent plus « Piper » là où ils parlent de la voix de l'ordinateur, mais « Henri », le nom utilisé partout ailleurs dans l'app.",
            es: "Ajustes de voz: los textos ya no dicen «Piper» cuando hablan de la voz del ordenador, sino «Henri», el nombre usado en el resto de la app.",
            de: "Stimmeneinstellungen: Wo die Computerstimme gemeint ist, steht nicht mehr „Piper“, sondern „Henri“ — der Name, der überall sonst in der App erscheint.",
            it: "Impostazioni voce: dove si parla della voce del computer non c'è più «Piper» ma «Henri», il nome usato nel resto dell'app.",
          },
          {
            en: "Settings: a “How it works?” link now sits at the top right of every page and opens a short help window for that section (dedicated guide for the Coach and the Engineer).",
            fr: "Réglages : un lien « Comment ça marche ? » figure en haut à droite de chaque page et ouvre une courte aide pour cette section (guide dédié pour le Coach et l'Ingénieur).",
            es: "Ajustes: un enlace «¿Cómo funciona?» aparece arriba a la derecha de cada página y abre una ayuda breve de esa sección (guía dedicada para el Coach y el Ingeniero).",
            de: "Einstellungen: „Wie funktioniert es?“ steht jetzt oben rechts auf jeder Seite und öffnet eine kurze Hilfe zu diesem Bereich (eigener Leitfaden für Coach und Ingenieur).",
            it: "Impostazioni: un link «Come funziona?» in alto a destra di ogni pagina apre un breve aiuto di quella sezione (guida dedicata per Coach e Ingegnere).",
          },
          {
            en: "Overlays: page title and “active” badge removed (the name is already in the navigation bar and the count lives in the “Active” tab), filters moved up into the action bar — less empty space above the cards.",
            fr: "Overlays : titre de page et badge « actif(s) » retirés (le nom est déjà dans la barre de navigation, le compte dans l'onglet « Actifs »), filtres remontés dans la barre d'actions — moins de vide avant les cartes.",
            es: "Overlays: título de página y placa «activo(s)» eliminados (el nombre ya está en la barra de navegación y el recuento en la pestaña «Activos»), filtros subidos a la barra de acciones — menos espacio vacío antes de las tarjetas.",
            de: "Overlays: Seitentitel und „aktiv“-Plakette entfernt (der Name steht schon in der Navigation, die Zahl im Tab „Aktiv“), Filter in die Aktionsleiste verschoben — weniger Leerraum über den Karten.",
            it: "Overlay: titolo di pagina e badge «attivo/i» rimossi (il nome è già nella barra di navigazione e il conteggio nella scheda «Attivi»), filtri spostati nella barra delle azioni — meno spazio vuoto sopra le schede.",
          },
          {
            en: "“No session running” screen: two explicit steps (pick a session, go on track) and a “Waiting for the game's data…” line, instead of one vague sentence.",
            fr: "Écran « Aucune séance en cours » : deux étapes explicites (choisir une séance, entrer en piste) et une ligne « En attente des données du jeu… », au lieu d'une phrase vague.",
            es: "Pantalla «Ninguna sesión en curso»: dos pasos explícitos (elegir una sesión, salir a pista) y una línea «Esperando los datos del juego…», en vez de una frase vaga.",
            de: "Bildschirm „Keine Session aktiv“: zwei klare Schritte (Session wählen, auf die Strecke fahren) und eine Zeile „Warte auf die Spieldaten…“ statt eines vagen Satzes.",
            it: "Schermata «Nessuna sessione in corso»: due passaggi espliciti (scegliere una sessione, scendere in pista) e una riga «In attesa dei dati del gioco…», invece di una frase vaga.",
          },
          {
            en: "“The game is not running” screen: when the memory plugin is installed and enabled, it no longer claims the plugin is missing, shows “Memory plugin: installed and enabled”, and renames the link to “Plugin guide (game messages, troubleshooting)”.",
            fr: "Écran « Le jeu n'est pas lancé » : quand le plugin mémoire est installé et activé, il ne dit plus qu'il manque, affiche « Plugin mémoire : installé et activé » et renomme le lien en « Guide du plugin (messages du jeu, dépannage) ».",
            es: "Pantalla «El juego no está iniciado»: si el plugin de memoria está instalado y activado, ya no dice que falta, muestra «Plugin de memoria: instalado y activado» y renombra el enlace a «Guía del plugin (mensajes del juego, solución de problemas)».",
            de: "Bildschirm „Das Spiel läuft nicht“: Ist das Speicher-Plugin installiert und aktiviert, behauptet er nicht mehr, es fehle, zeigt „Speicher-Plugin: installiert und aktiviert“ und benennt den Link in „Plugin-Anleitung (Spielmeldungen, Fehlersuche)“ um.",
            it: "Schermata «Il gioco non è avviato»: se il plugin di memoria è installato e attivo, non dice più che manca, mostra «Plugin di memoria: installato e attivo» e rinomina il link in «Guida del plugin (messaggi del gioco, risoluzione problemi)».",
          },
          {
            en: "Plugin guide: green box when everything is installed and enabled, rewritten “why” text (live timing works without the plugin; it adds game messages and pit speed limit), install steps hidden and the button becomes “Reinstall the plugin”.",
            fr: "Guide du plugin : encadré vert quand tout est installé et activé, texte « pourquoi » réécrit (le direct marche sans le plugin, il ajoute les messages du jeu et la vitesse des stands), étapes d'installation masquées et bouton devenu « Réinstaller le plugin ».",
            es: "Guía del plugin: recuadro verde cuando todo está instalado y activado, texto «por qué» reescrito (el directo funciona sin el plugin; añade los mensajes del juego y el límite del pit), pasos de instalación ocultos y botón «Reinstalar el plugin».",
            de: "Plugin-Anleitung: grüner Kasten, wenn alles installiert und aktiviert ist, neu geschriebener „Warum“-Text (Live läuft ohne Plugin; es ergänzt Spielmeldungen und Boxengassen-Tempolimit), Installationsschritte ausgeblendet, Knopf heißt „Plugin neu installieren“.",
            it: "Guida del plugin: riquadro verde quando tutto è installato e attivo, testo «perché» riscritto (la diretta funziona senza plugin; aggiunge i messaggi del gioco e il limite ai box), passaggi di installazione nascosti e pulsante «Reinstalla il plugin».",
          },
          {
            en: "Live: the “The game is not running” screen is now a centred card (border, background, shadow) instead of floating text.",
            fr: "Live : l'écran « Le jeu n'est pas lancé » devient une carte centrée (bord, fond, ombre) au lieu d'un texte flottant.",
            es: "Directo: la pantalla «El juego no está iniciado» pasa a ser una tarjeta centrada (borde, fondo, sombra) en vez de texto flotante.",
            de: "Live: Der Bildschirm „Das Spiel läuft nicht“ ist jetzt eine zentrierte Karte (Rand, Hintergrund, Schatten) statt frei stehendem Text.",
            it: "Diretta: la schermata «Il gioco non è avviato» diventa una scheda centrata (bordo, sfondo, ombra) invece di testo fluttuante.",
          },
          {
            en: "Live, game closed or no session: the dashboard shows through, dimmed, behind the message — you see what the page looks like before driving. It is rendered with the theme's own colours, so it follows every theme.",
            fr: "Live, jeu fermé ou sans séance : le tableau de bord apparaît en fond, estompé, derrière le message — on voit à quoi ressemble la page avant de rouler. Il est rendu avec les couleurs du thème, donc il suit chaque thème.",
            es: "Directo, juego cerrado o sin sesión: el panel aparece atenuado detrás del mensaje — se ve cómo es la página antes de rodar. Se dibuja con los colores del tema, así que sigue cada tema.",
            de: "Live, Spiel geschlossen oder ohne Session: Das Dashboard scheint abgedunkelt hinter der Meldung durch — man sieht die Seite, bevor man fährt. Es wird mit den Farben des Themas gezeichnet und folgt jedem Thema.",
            it: "Diretta, gioco chiuso o senza sessione: la dashboard traspare attenuata dietro il messaggio — si vede com'è la pagina prima di guidare. È disegnata con i colori del tema, quindi segue ogni tema.",
          },
          {
            en: "“No session running” screen: the link to the plugin guide is now there too, opening the same guide.",
            fr: "Écran « Aucune séance en cours » : le lien vers le guide du plugin y figure aussi et ouvre le même guide.",
            es: "Pantalla «Ninguna sesión en curso»: también incluye el enlace a la guía del plugin y abre la misma guía.",
            de: "Bildschirm „Keine Session aktiv“: Auch dort gibt es den Link zur Plugin-Anleitung, der dieselbe Anleitung öffnet.",
            it: "Schermata «Nessuna sessione in corso»: c'è anche il link alla guida del plugin e apre la stessa guida.",
          },
          {
            en: "“The game is not running” screen: shown in a modal built like the guided tour (coloured header, title, body, action footer), with a “Launch LMU” button, the plugin state as a small line, and the guide link grey instead of red once the plugin is installed and enabled.",
            fr: "Écran « Le jeu n'est pas lancé » : présenté dans une modale reprise de la visite guidée (bandeau coloré, titre, corps, pied d'actions), avec bouton « Lancer LMU », état du plugin en petit et lien du guide en gris au lieu du rouge quand le plugin est installé et activé.",
            es: "Pantalla «El juego no está iniciado»: presentada en una ventana como la visita guiada (cabecera de color, título, cuerpo, pie de acciones), con botón «Lanzar LMU», estado del plugin en pequeño y enlace de la guía en gris en vez de rojo cuando el plugin está instalado y activado.",
            de: "Bildschirm „Das Spiel läuft nicht“: in einem Fenster wie die Führung (farbiger Kopf, Titel, Inhalt, Aktionsfuß), mit „LMU starten“, Plugin-Status als kleine Zeile und Link zur Anleitung grau statt rot, sobald das Plugin installiert und aktiviert ist.",
            it: "Schermata «Il gioco non è avviato»: mostrata in una finestra come la visita guidata (intestazione colorata, titolo, corpo, piede azioni), con pulsante «Avvia LMU», stato del plugin in piccolo e link alla guida grigio invece che rosso quando il plugin è installato e attivo.",
          },
          {
            en: "“The game is not running” screen: on click the button shows “Game starting…”, then turns green with “LMU running” once the game is up, like the top bar, and the title switches to “Game running, connecting”.",
            fr: "Écran « Le jeu n'est pas lancé » : au clic, le bouton affiche « Le jeu se lance… », puis passe au vert « LMU en cours » dès que le jeu tourne, comme dans l'en-tête, et le titre devient « Le jeu est lancé, connexion en cours ».",
            es: "Pantalla «El juego no está iniciado»: al pulsar, el botón muestra «El juego se está iniciando…» y luego se pone verde «LMU en marcha» cuando el juego arranca, como en la barra superior, y el título pasa a «Juego iniciado, conectando».",
            de: "Bildschirm „Das Spiel läuft nicht“: Beim Klick zeigt die Schaltfläche „Spiel startet…“ und wird dann grün „LMU läuft“, sobald das Spiel läuft, wie in der oberen Leiste; der Titel wechselt zu „Spiel läuft, Verbindung läuft“.",
            it: "Schermata «Il gioco non è avviato»: al clic il pulsante mostra «Il gioco si sta avviando…», poi diventa verde «LMU in esecuzione» quando il gioco parte, come nella barra superiore, e il titolo passa a «Gioco avviato, connessione in corso».",
          },
          {
            en: "Live: when the game is running but the memory plugin was not loaded by this launch, the screen now says so (restart the game) instead of asking you to join a session.",
            fr: "Live : quand le jeu tourne mais que le plugin mémoire n'a pas été chargé par ce lancement, l'écran le dit (relancer le jeu) au lieu de demander de rejoindre une séance.",
            es: "Directo: si el juego está iniciado pero el plugin de memoria no se cargó en este arranque, la pantalla lo dice (reiniciar el juego) en vez de pedirte entrar en una sesión.",
            de: "Live: Läuft das Spiel, aber das Speicher-Plugin wurde bei diesem Start nicht geladen, sagt der Bildschirm das jetzt (Spiel neu starten), statt zum Beitreten einer Session aufzufordern.",
            it: "Diretta: se il gioco è avviato ma il plugin di memoria non è stato caricato in questo avvio, la schermata lo dice (riavvia il gioco) invece di chiederti di entrare in una sessione.",
          },
          {
            en: "Switches turned off were almost invisible on some light themes.",
            fr: "Les interrupteurs désactivés étaient presque invisibles sur certains thèmes clairs.",
            es: "Los interruptores desactivados eran casi invisibles en algunos temas claros.",
            de: "Ausgeschaltete Schalter waren bei manchen hellen Designs kaum sichtbar.",
            it: "Gli interruttori spenti erano quasi invisibili con alcuni temi chiari.",
          },
          {
            en: "Removed: the “big lock-up, possible flat spot” call. The app cannot measure a flat spot, so it kept crying wolf on tyres that were fine. A real flat spot is felt in the car, and the coach no longer reports lock-ups caused by the ABS.",
            fr: "Retiré : l'annonce « gros blocage, plat possible ». L'app ne sait pas mesurer un plat, elle criait au loup sur des pneus intacts. Un vrai plat se sent dans la voiture, et le coach ne signale plus les blocages dus à l'ABS.",
            es: "Retirado: el aviso «gran bloqueo, posible plano». La app no puede medir un plano, avisaba en falso con neumáticos intactos. Un plano real se nota en el coche, y el coach ya no señala bloqueos del ABS.",
            de: "Entfernt: die Ansage „starkes Blockieren, möglicher Bremsplatten“. Die App kann einen Bremsplatten nicht messen und schlug bei intakten Reifen falsch Alarm. Ein echter Bremsplatten ist im Auto zu spüren, und der Coach meldet keine ABS-bedingten Blockierungen mehr.",
            it: "Rimosso: l'avviso «grosso bloccaggio, possibile spiattellamento». L'app non può misurare uno spiattellamento e segnalava falsi allarmi con pneumatici integri. Uno spiattellamento vero si sente in auto, e il coach non segnala più blocchi dovuti all'ABS.",
          },
      {
        en: "Radio: a safety call is no longer wiped by an answer to the driver, a duplicate text no longer blocks a more urgent call, and “Repeat” replays the announcement actually heard (never the one from the previous session).",
        fr: "Radio : une alerte de sécurité n'est plus effacée par une réponse au pilote, un texte identique ne bloque plus l'annonce plus urgente, et « Répète » redit la dernière annonce réellement entendue (plus jamais celle de la séance précédente).",
        es: "Radio: un aviso de seguridad ya no se borra por una respuesta al piloto, un texto idéntico ya no bloquea el aviso más urgente, y «Repetir» repite el anuncio realmente escuchado (nunca el de la sesión anterior).",
        de: "Funk: Eine Sicherheitsmeldung wird nicht mehr durch eine Antwort an den Fahrer gelöscht, ein gleicher Text blockiert keine dringendere Meldung mehr, und „Wiederholen“ sagt die tatsächlich gehörte Meldung (nie die der vorigen Session).",
        it: "Radio: un avviso di sicurezza non viene più cancellato da una risposta al pilota, un testo identico non blocca più l'avviso più urgente, e «Ripeti» ripete l'annuncio davvero ascoltato (mai quello della sessione precedente).",
      },
      {
        en: "Radio: an announcement no longer goes silent for good if the talk button release is missed or a playback never ends; the queue starts again by itself.",
        fr: "Radio : les annonces ne se taisent plus définitivement si le relâchement du bouton radio est perdu ou si une lecture ne se termine pas ; la file repart toute seule.",
        es: "Radio: los avisos ya no se callan para siempre si se pierde el soltar del botón de radio o una lectura no termina; la cola se reanuda sola.",
        de: "Funk: Ansagen verstummen nicht mehr dauerhaft, wenn das Loslassen der Funktaste verloren geht oder eine Wiedergabe nicht endet; die Warteschlange läuft von selbst wieder an.",
        it: "Radio: gli annunci non tacciono più per sempre se il rilascio del tasto radio va perso o una lettura non termina; la coda riparte da sola.",
      },
      {
        en: "Coach: “Stop” really stops the answer, and the abandoned answer no longer overwrites the next one.",
        fr: "Coach : « Stop » arrête vraiment la réponse, et la réponse abandonnée n'écrase plus la suivante.",
        es: "Coach: «Detener» detiene de verdad la respuesta, y la respuesta abandonada ya no sobrescribe la siguiente.",
        de: "Coach: „Stopp“ stoppt die Antwort wirklich, und die abgebrochene Antwort überschreibt nicht mehr die nächste.",
        it: "Coach: «Stop» ferma davvero la risposta, e la risposta abbandonata non sovrascrive più la successiva.",
      },
      {
        en: "Coach: “compare my full setup” is no longer taken for “build me a full setup”, and a full setup no longer gets the opposite instruction (start from the driver's setup) in the same request.",
        fr: "Coach : « compare mon setup complet » n'est plus pris pour « fabrique-moi un setup complet », et un setup complet ne reçoit plus la consigne inverse (partir du setup du pilote) dans la même demande.",
        es: "Coach: «compara mi setup completo» ya no se toma por «hazme un setup completo», y un setup completo ya no recibe la instrucción contraria (partir del setup del piloto) en la misma petición.",
        de: "Coach: „vergleiche mein komplettes Setup“ wird nicht mehr als „baue mir ein komplettes Setup“ verstanden, und ein komplettes Setup bekommt nicht mehr die gegenteilige Anweisung (vom Setup des Fahrers ausgehen) in derselben Anfrage.",
        it: "Coach: «confronta il mio setup completo» non viene più preso per «fammi un setup completo», e un setup completo non riceve più l'istruzione opposta (partire dal setup del pilota) nella stessa richiesta.",
      },
      {
        en: "Coach: chassis measurements and race insights are only attached when they belong to the session being analysed.",
        fr: "Coach : les mesures châssis et les analyses de séance ne sont jointes que lorsqu'elles concernent la séance analysée.",
        es: "Coach: las medidas de chasis y los análisis de sesión solo se adjuntan cuando corresponden a la sesión analizada.",
        de: "Coach: Fahrwerksmessungen und Session-Analysen werden nur angehängt, wenn sie zur analysierten Session gehören.",
        it: "Coach: le misure del telaio e le analisi di sessione vengono allegate solo se riguardano la sessione analizzata.",
      },
      {
        en: "Setups: notes on several lines no longer make the whole save fail; every other setting is saved as usual.",
        fr: "Setups : une note sur plusieurs lignes ne fait plus échouer toute la sauvegarde ; les autres réglages sont enregistrés normalement.",
        es: "Setups: una nota de varias líneas ya no hace fallar todo el guardado; los demás ajustes se guardan con normalidad.",
        de: "Setups: Eine Notiz über mehrere Zeilen lässt nicht mehr das ganze Speichern scheitern; die übrigen Einstellungen werden normal gespeichert.",
        it: "Setup: una nota su più righe non fa più fallire l'intero salvataggio; gli altri ajustamenti vengono salvati normalmente.",
      },
      {
        en: "Setups: the sheet reads the file actually on disk, so a setting changed in the game since the last scan is no longer moved the wrong way.",
        fr: "Setups : la fiche relit le fichier réellement sur le disque, donc un réglage modifié dans le jeu depuis le dernier scan n'est plus déplacé dans le mauvais sens.",
        es: "Setups: la ficha relee el archivo realmente en disco, así que un ajuste cambiado en el juego desde el último escaneo ya no se mueve en el sentido equivocado.",
        de: "Setups: Die Maske liest die tatsächlich auf der Festplatte liegende Datei, ein seit dem letzten Scan im Spiel geänderter Wert wird nicht mehr in die falsche Richtung verschoben.",
        it: "Setup: la scheda rilegge il file realmente su disco, quindi un valore modificato nel gioco dopo l'ultima scansione non viene più spostato nella direzione sbagliata.",
      },
      {
        en: "Setups: LMP2 WEC and LMP2 ELMS setups are no longer mixed in one car group (same car name, two different cars). “Duplicate” also picks a free name instead of failing the second time.",
        fr: "Setups : les setups LMP2 WEC et LMP2 ELMS ne sont plus mélangés dans un même groupe de voiture (même nom, deux voitures différentes). « Dupliquer » choisit aussi un nom libre au lieu d'échouer la deuxième fois.",
        es: "Setups: los setups LMP2 WEC y LMP2 ELMS ya no se mezclan en un mismo grupo de coche (mismo nombre, dos coches distintos). «Duplicar» elige también un nombre libre en vez de fallar la segunda vez.",
        de: "Setups: LMP2-WEC- und LMP2-ELMS-Setups werden nicht mehr in einer Fahrzeuggruppe vermischt (gleicher Name, zwei verschiedene Fahrzeuge). „Duplizieren“ wählt außerdem einen freien Namen statt beim zweiten Mal zu scheitern.",
        it: "Setup: i setup LMP2 WEC e LMP2 ELMS non vengono più mescolati in un unico gruppo auto (stesso nome, due auto diverse). «Duplica» sceglie anche un nome libero invece di fallire la seconda volta.",
      },
      {
        en: "Radio, “Full” mode: the app no longer withholds calls because of the game's race director or another engineer — “Full” says everything, as before.",
        fr: "Radio, mode « Complet » : l'app ne retire plus d'annonce à cause du directeur de course du jeu ou d'un autre ingénieur — « Complet » dit tout, comme avant.",
        es: "Radio, modo «Completo»: la app ya no retira avisos por el director de carrera del juego o por otro ingeniero — «Completo» lo dice todo, como antes.",
        de: "Funk, Modus „Komplett“: Die App hält keine Ansage mehr wegen der Rennleitung des Spiels oder eines anderen Ingenieurs zurück — „Komplett“ sagt alles, wie zuvor.",
        it: "Radio, modalità «Completo»: l'app non trattiene più annunci per il direttore di gara del gioco o per un altro ingegnere — «Completo» dice tutto, come prima.",
      },
          {
            en: "Local voice: the server now stops for good when you press Stop or when the app closes, even after a crash, and frees the graphics card memory. “Start” no longer falls back to “Stopped” when the voice is already running, and it can be stopped while it is still starting.",
            fr: "Voix locale : le serveur s'arrête vraiment avec « Arrêter » ou à la fermeture de l'app, même après un plantage, et libère la mémoire de la carte graphique. « Démarrer » ne repasse plus sur « Arrêtée » quand la voix tourne déjà, et on peut l'arrêter pendant son démarrage.",
            es: "Voz local: el servidor se detiene de verdad con «Detener» o al cerrar la app, incluso tras un cierre inesperado, y libera la memoria de la tarjeta gráfica. «Iniciar» ya no vuelve a «Detenida» cuando la voz ya está en marcha, y se puede detener mientras arranca.",
            de: "Lokale Stimme: Der Server stoppt jetzt wirklich mit „Stoppen“ oder beim Schließen der App, auch nach einem Absturz, und gibt den Grafikspeicher frei. „Starten“ springt nicht mehr auf „Gestoppt“ zurück, wenn die Stimme schon läuft, und sie lässt sich schon während des Starts stoppen.",
            it: "Voce locale: il server si ferma davvero con «Arresta» o alla chiusura dell'app, anche dopo un crash, e libera la memoria della scheda grafica. «Avvia» non torna più su «Arrestata» quando la voce è già attiva, e si può arrestare durante l'avvio.",
          },
          {
            en: "Settings, Engineer / spotter: opening a step (such as Race info) now keeps its title at the top of the screen instead of landing in the middle of its options.",
            fr: "Réglages, Ingénieur / spotter : ouvrir une étape (comme Infos de course) garde son titre en haut de l'écran au lieu d'arriver au milieu de ses options.",
            es: "Ajustes, Ingeniero / spotter: abrir un paso (como Información de carrera) mantiene su título arriba de la pantalla en lugar de caer en medio de sus opciones.",
            de: "Einstellungen, Ingenieur / Spotter: Beim Öffnen eines Schritts (etwa Renninfos) bleibt sein Titel oben am Bildschirm, statt mitten in seinen Optionen zu landen.",
            it: "Impostazioni, Ingegnere / spotter: aprire un passo (come Info di gara) tiene il titolo in cima allo schermo invece di finire in mezzo alle sue opzioni.",
          },
          {
            en: "Coach: no more “brake lockup” call when it was only the ABS working.",
            fr: "Coach : plus d'annonce de « blocage » quand c'était seulement l'ABS qui travaillait.",
            es: "Coach: ya no anuncia un «bloqueo» cuando solo era el ABS trabajando.",
            de: "Coach: Keine „Blockieren“-Meldung mehr, wenn nur das ABS gearbeitet hat.",
            it: "Coach: niente più «bloccaggio» quando era solo l'ABS a lavorare.",
          },
          {
            en: "LMU folder detection also works for an installation outside the known Steam libraries, as long as the game is running.",
            fr: "La détection du dossier LMU marche aussi pour une installation hors des bibliothèques Steam connues, tant que le jeu est lancé.",
            es: "La detección de la carpeta de LMU también funciona con una instalación fuera de las bibliotecas de Steam conocidas, mientras el juego esté abierto.",
            de: "Die LMU-Ordnererkennung funktioniert auch bei einer Installation außerhalb der bekannten Steam-Bibliotheken, solange das Spiel läuft.",
            it: "Il rilevamento della cartella di LMU funziona anche con un'installazione fuori dalle librerie Steam note, purché il gioco sia avviato.",
          },
          {
            en: "Track limits: the race engineer, the overlay and the AI Coach now give the points shown by the game (e.g. 0.25 of 6) instead of a raw internal counter.",
            fr: "Limites de piste : l'ingénieur de course, l'overlay et le Coach IA donnent maintenant les points affichés par le jeu (par ex. 0,25 sur 6) au lieu d'un compteur interne brut.",
            es: "Límites de pista: el ingeniero de carrera, el overlay y el Coach IA dan ahora los puntos que muestra el juego (p. ej. 0,25 de 6) en lugar de un contador interno.",
            de: "Streckenbegrenzungen: Renningenieur, Overlay und KI-Coach nennen jetzt die Punkte, die das Spiel anzeigt (z. B. 0,25 von 6), statt eines internen Rohzählers.",
            it: "Limiti della pista: l'ingegnere di gara, l'overlay e il Coach IA ora indicano i punti mostrati dal gioco (es. 0,25 su 6) invece di un contatore interno grezzo.",
          },
          {
            en: "Faster cars coming through: the side (left or right) is now measured along the line you actually drove, so it is no longer reversed in corners.",
            fr: "Voitures plus rapides qui arrivent : le côté (gauche ou droite) est mesuré sur la trajectoire que tu as suivie, il n'est plus inversé en courbe.",
            es: "Coches más rápidos que llegan: el lado (izquierda o derecha) se mide sobre la trazada que has seguido y ya no se invierte en las curvas.",
            de: "Schnellere Autos von hinten: Die Seite (links oder rechts) wird entlang deiner tatsächlichen Linie bestimmt und ist in Kurven nicht mehr vertauscht.",
            it: "Auto più veloci in arrivo: il lato (sinistra o destra) si misura sulla traiettoria che hai seguito e non è più invertito in curva.",
          },
          {
            en: "Derek voice: class names are said in full (“LMP2”, “LMP3”, “GT3”) instead of a bare “LMP”.",
            fr: "Voix Derek : les classes sont dites en entier (« LMP2 », « LMP3 », « GT3 ») au lieu d'un simple « LMP ».",
            es: "Voz Derek: las clases se dicen completas («LMP2», «LMP3», «GT3») en lugar de un simple «LMP».",
            de: "Stimme Derek: Klassennamen werden vollständig gesagt („LMP2“, „LMP3“, „GT3“) statt nur „LMP“.",
            it: "Voce Derek: le classi sono dette per intero («LMP2», «LMP3», «GT3») invece di un semplice «LMP».",
          },
          {
            en: "Race engineer: no more “Hypercar passing on the right” when no car is coming. Cars on another part of the circuit no longer count.",
            fr: "Ingénieur de course : plus de « Hypercar qui passe par la droite » quand aucune voiture n'arrive. Les voitures sur une autre portion du circuit ne comptent plus.",
            es: "Ingeniero de carrera: se acabó el «Hypercar que pasa por la derecha» cuando no llega ningún coche. Los coches en otra parte del circuito ya no cuentan.",
            de: "Renningenieur: kein „Hypercar überholt rechts“ mehr, wenn gar kein Auto kommt. Autos auf einem anderen Streckenabschnitt zählen nicht mehr.",
            it: "Ingegnere di pista: niente più «Hypercar che passa a destra» quando non arriva nessuna auto. Le auto in un'altra parte del circuito non contano più.",
          },
          {
            en: "Setups: the flag at the top of the page now matches the selected track instead of keeping the previous track's flag.",
            fr: "Setups : le drapeau en haut de la page suit le circuit choisi au lieu de garder celui du circuit précédent.",
            es: "Setups: la bandera de la parte superior sigue el circuito elegido en lugar de mantener la del circuito anterior.",
            de: "Setups: Die Flagge oben auf der Seite passt zur gewählten Strecke, statt die der vorherigen zu behalten.",
            it: "Setup: la bandiera in cima alla pagina segue il circuito scelto invece di restare quella del circuito precedente.",
          },
          {
            en: "Race engineer: going back to the garage from the menu no longer triggers the “pit limiter” reminder.",
            fr: "Ingénieur de course : revenir au garage par le menu ne déclenche plus le rappel « limiteur ».",
            es: "Ingeniero de carrera: volver al garaje desde el menú ya no activa el aviso de «limitador».",
            de: "Renningenieur: Die Rückkehr in die Garage über das Menü löst keine „Limiter“-Erinnerung mehr aus.",
            it: "Ingegnere di pista: tornare al garage dal menu non fa più scattare il promemoria «limitatore».",
          },
          {
            en: "Race engineer: pit orders work when the game is not in English (tyres, compound, repairs, penalty), and the tyre check after a stop no longer gives a false alarm.",
            fr: "Ingénieur de course : les ordres du stand marchent quand le jeu n'est pas en anglais (pneus, gomme, réparation, pénalité), et le contrôle des pneus après l'arrêt ne donne plus de fausse alerte.",
            es: "Ingeniero de carrera: las órdenes de boxes funcionan cuando el juego no está en inglés (neumáticos, compuesto, reparación, penalización), y el control de neumáticos tras la parada ya no da falsas alarmas.",
            de: "Renningenieur: Boxenbefehle funktionieren, wenn das Spiel nicht auf Englisch ist (Reifen, Mischung, Reparatur, Strafe), und die Reifenkontrolle nach dem Stopp gibt keinen Fehlalarm mehr.",
            it: "Ingegnere di pista: gli ordini ai box funzionano quando il gioco non è in inglese (gomme, mescola, riparazioni, penalità), e il controllo gomme dopo la sosta non dà più falsi allarmi.",
          },
          {
            en: "New setup: the track list shows every track of the game (Barcelona, Paul Ricard, Silverstone…), even those you haven't driven yet, each with its flag.",
            fr: "Nouveau setup : la liste des circuits reprend tous les circuits du jeu (Barcelone, Paul Ricard, Silverstone…), même ceux où tu n'as pas encore roulé, chacun avec son drapeau.",
            es: "Nuevo setup: la lista de circuitos muestra todos los circuitos del juego (Barcelona, Paul Ricard, Silverstone…), incluso los que aún no has rodado, cada uno con su bandera.",
            de: "Neues Setup: Die Streckenliste zeigt alle Strecken des Spiels (Barcelona, Paul Ricard, Silverstone…), auch die, auf denen du noch nicht gefahren bist, jeweils mit Flagge.",
            it: "Nuovo setup: l'elenco dei circuiti mostra tutti i circuiti del gioco (Barcellona, Paul Ricard, Silverstone…), anche quelli su cui non hai ancora girato, ognuno con la sua bandiera.",
          },
          {
            en: "Setup comparison, AI analysis: it no longer calls the comparison limited when both setups are for the same car and track, only covers the themes that actually change, uses the right driving terms (understeer, anti-roll bar…) and quotes the values shown by the game (“P3”).",
            fr: "Comparaison de setups, analyse IA : elle ne dit plus la comparaison limitée quand les deux setups sont pour la même voiture et le même circuit, ne traite que les thèmes qui changent vraiment, emploie les bons termes (sous-virage, barre antiroulis…) et cite les valeurs affichées par le jeu (« P3 »).",
            es: "Comparación de setups, análisis IA: ya no dice que la comparación es limitada cuando los dos setups son del mismo coche y circuito, solo trata los temas que cambian de verdad, usa los términos correctos (subviraje, barra estabilizadora…) y cita los valores que muestra el juego («P3»).",
            de: "Setup-Vergleich, KI-Analyse: Sie nennt den Vergleich nicht mehr eingeschränkt, wenn beide Setups für dasselbe Auto und dieselbe Strecke sind, behandelt nur die Themen, die sich wirklich ändern, verwendet die richtigen Begriffe (Untersteuern, Stabilisator …) und nennt die Werte, die das Spiel anzeigt („P3“).",
            it: "Confronto setup, analisi IA: non dice più che il confronto è limitato quando i due setup sono per la stessa vettura e lo stesso circuito, tratta solo i temi che cambiano davvero, usa i termini giusti (sottosterzo, barra antirollio…) e cita i valori mostrati dal gioco («P3»).",
          },
          {
            en: "AI Coach: with local Ollama, you can only select installed models. If your saved model is missing, choose a new one from the list.",
            fr: "Coach IA : avec Ollama en local, seuls les modèles installés sont sélectionnables. Si le modèle enregistré est absent, choisis-en un dans la liste.",
            es: "Coach IA: con Ollama local, solo puedes seleccionar modelos instalados. Si falta el modelo guardado, elige otro de la lista.",
            de: "KI-Coach: Mit lokalem Ollama kannst du nur installierte Modelle auswählen. Fehlt das gespeicherte Modell, wähle ein anderes aus der Liste.",
            it: "Coach IA: con Ollama locale puoi selezionare solo i modelli installati. Se il modello salvato manca, scegline un altro dall’elenco.",
          },
          {
            en: "Leaderboards: the “Where you stand” gauge keeps its green-to-red gradient and white marker in every theme.",
            fr: "Classements : la jauge « Où vous êtes » garde son dégradé du vert au rouge et son curseur blanc dans tous les thèmes.",
            es: "Clasificaciones: la barra «Dónde estás» conserva el degradado del verde al rojo y el indicador blanco en todos los temas.",
            de: "Rangliste: Die Positionsanzeige behält in jedem Design ihren Farbverlauf von Grün nach Rot und die weiße Markierung.",
            it: "Classifiche: la barra della posizione mantiene la sfumatura dal verde al rosso e l’indicatore bianco in tutti i temi.",
          },
          {
            en: "AI Coach: a cut-off answer no longer leaves an empty window; the text received is shown.",
            fr: "Coach IA : une réponse coupée ne laisse plus une fenêtre vide ; le texte reçu s'affiche.",
            es: "Coach IA: una respuesta cortada ya no deja una ventana vacía; se muestra el texto recibido.",
            de: "KI-Coach: Eine abgebrochene Antwort hinterlässt kein leeres Fenster mehr; der empfangene Text wird angezeigt.",
            it: "Coach IA: una risposta interrotta non lascia più una finestra vuota; viene mostrato il testo ricevuto.",
          },
          {
            en: "\"Test the AI\" button: the voice now uses the pronunciation you entered for your first name.",
            fr: "Bouton « Tester l'IA » : la voix utilise maintenant la prononciation saisie pour votre prénom.",
            es: "Botón «Probar la IA»: la voz usa ahora la pronunciación que indicaste para tu nombre.",
            de: "Schaltfläche „KI testen“: Die Stimme verwendet jetzt die für deinen Vornamen eingegebene Aussprache.",
            it: "Pulsante «Prova l'IA»: la voce usa ora la pronuncia inserita per il tuo nome.",
          },
          {
            en: "AI providers: OpenRouter (and other mixed offers) no longer shows the Free models label and free limits when you use a paid model.",
            fr: "Fournisseurs d'IA : OpenRouter (et les autres offres mixtes) n'affiche plus l'étiquette « Modèles gratuits » ni les limites gratuites quand vous utilisez un modèle payant.",
            es: "Proveedores de IA: OpenRouter (y las demás ofertas mixtas) ya no muestra la etiqueta «Modelos gratuitos» ni los límites gratuitos cuando usas un modelo de pago.",
            de: "KI-Anbieter: OpenRouter (und andere gemischte Angebote) zeigt das Etikett „Kostenlose Modelle“ und die Gratis-Limits nicht mehr, wenn du ein kostenpflichtiges Modell nutzt.",
            it: "Fornitori di IA: OpenRouter (e le altre offerte miste) non mostra più l'etichetta «Modelli gratuiti» né i limiti gratuiti quando usi un modello a pagamento.",
          },
          {
            en: "AI coach: asked about the leaderboard, it no longer gives your race finishing position in place of your leaderboard rank.",
            fr: "Coach IA : interrogé sur le classement, il ne donne plus votre position d'arrivée en course à la place de votre rang au classement.",
            es: "Coach IA: preguntado por la clasificación, ya no da tu posición de llegada en carrera en lugar de tu puesto en la clasificación.",
            de: "KI-Coach: Nach der Rangliste gefragt, nennt er nicht mehr deine Zielposition im Rennen anstelle deines Ranglistenplatzes.",
            it: "Coach IA: interrogato sulla classifica, non indica più la tua posizione d'arrivo in gara al posto del tuo posto in classifica.",
          },
          {
            en: "AI coach with a local model (Ollama): a question no longer comes back empty because the model spent its whole budget thinking.",
            fr: "Coach IA avec un modèle local (Ollama) : une question ne revient plus vide parce que le modèle a dépensé tout son budget à réfléchir.",
            es: "Coach IA con un modelo local (Ollama): una pregunta ya no vuelve vacía porque el modelo gastó todo su presupuesto en reflexionar.",
            de: "KI-Coach mit lokalem Modell (Ollama): Eine Frage kommt nicht mehr leer zurück, weil das Modell sein ganzes Budget fürs Nachdenken verbraucht hat.",
            it: "Coach IA con un modello locale (Ollama): una domanda non torna più vuota perché il modello ha speso tutto il budget a riflettere.",
          },
          {
            en: "AI coach: a long full analysis is less likely to be cut off, and an interrupted answer now shows why.",
            fr: "Coach IA : une analyse complète longue risque moins d'être coupée, et une réponse interrompue indique maintenant pourquoi.",
            es: "Coach IA: un análisis completo largo tiene menos riesgo de cortarse, y una respuesta interrumpida indica ahora el motivo.",
            de: "KI-Coach: Eine lange vollständige Analyse wird seltener abgeschnitten, und eine unterbrochene Antwort zeigt jetzt den Grund.",
            it: "Coach IA: un'analisi completa lunga rischia meno di essere troncata, e una risposta interrotta indica ora il motivo.",
          },
          {
            en: "AI coach: a detailed answer to a follow-up question is no longer cut off midway.",
            fr: "Coach IA : une réponse détaillée à une question de suivi n'est plus coupée en cours de route.",
            es: "Coach IA: una respuesta detallada a una pregunta de seguimiento ya no se corta a medias.",
            de: "KI-Coach: Eine ausführliche Antwort auf eine Folgefrage wird nicht mehr mittendrin abgeschnitten.",
            it: "Coach IA: una risposta dettagliata a una domanda di approfondimento non viene più troncata a metà.",
          },
          {
            en: "Race engineer: with several minutes, lap times are now said \"2 minutes\" instead of \"2 minute\".",
            fr: "Ingénieur de course : les chronos sont dits « 2 minutes, 8, 127 » ou « 53 secondes, 760 », avec « minutes » au pluriel et des pauses à la place du mot « virgule ».",
            es: "Ingeniero de carrera: con varios minutos, los tiempos de vuelta se dicen ahora «2 minutos» en lugar de «2 minuto».",
            de: "Renningenieur: Bei mehreren Minuten werden Rundenzeiten jetzt mit „2 Minuten“ statt „2 Minute“ angesagt.",
            it: "Ingegnere di gara: con più minuti, i tempi sul giro vengono ora detti «2 minuti» invece di «2 minuto».",
          },
          {
            en: "Accessibility: the \"What's new\" window and the re-index confirmation now keep the Tab key inside them and give focus back when closed.",
            fr: "Accessibilité : la fenêtre des nouveautés et la confirmation de réindexation gardent la touche Tab à l'intérieur et rendent le focus à la fermeture.",
            es: "Accesibilidad: la ventana de novedades y la confirmación de reindexación mantienen la tecla Tab en su interior y devuelven el foco al cerrarse.",
            de: "Barrierefreiheit: Das Fenster „Neuigkeiten“ und die Bestätigung der Neuindizierung halten die Tab-Taste jetzt im Fenster und geben den Fokus beim Schließen zurück.",
            it: "Accessibilità: la finestra delle novità e la conferma di reindicizzazione mantengono il tasto Tab al loro interno e restituiscono il focus alla chiusura.",
          },
          {
            en: "Accessibility: in the settings, each switch now carries the name of its row for screen readers, and clicking a field's label puts the cursor in it.",
            fr: "Accessibilité : dans les réglages, chaque interrupteur porte le nom de sa ligne pour les lecteurs d'écran, et un clic sur le libellé d'un champ y place le curseur.",
            es: "Accesibilidad: en los ajustes, cada interruptor lleva el nombre de su fila para los lectores de pantalla, y al hacer clic en la etiqueta de un campo el cursor se coloca en él.",
            de: "Barrierefreiheit: In den Einstellungen trägt jeder Schalter für Screenreader den Namen seiner Zeile, und ein Klick auf die Beschriftung eines Felds setzt den Cursor hinein.",
            it: "Accessibilità: nelle impostazioni ogni interruttore porta il nome della sua riga per i lettori di schermo, e un clic sull'etichetta di un campo vi posiziona il cursore.",
          },
          {
            en: "Settings: if a setting cannot be saved, the app now says so instead of the switch silently going back.",
            fr: "Réglages : si un réglage ne peut pas être enregistré, l'app le dit, au lieu de laisser l'interrupteur revenir en silence.",
            es: "Ajustes: si un ajuste no se puede guardar, la app lo indica en lugar de dejar que el interruptor vuelva atrás en silencio.",
            de: "Einstellungen: Wenn eine Einstellung nicht gespeichert werden kann, sagt die App das, statt den Schalter stumm zurückspringen zu lassen.",
            it: "Impostazioni: se un'impostazione non può essere salvata, l'app lo segnala invece di lasciare che l'interruttore torni indietro in silenzio.",
          },
          {
            en: "Guided tour: the Tab key now stays inside the tour bubble, and focus returns to where it was when the tour closes.",
            fr: "Visite guidée : la touche Tab reste dans la bulle de la visite, et le focus revient où il était à la fermeture.",
            es: "Visita guiada: la tecla Tab se queda dentro del globo de la visita y el foco vuelve a donde estaba al cerrarla.",
            de: "Geführte Tour: Die Tab-Taste bleibt jetzt in der Sprechblase der Tour, und der Fokus kehrt beim Schließen dorthin zurück, wo er war.",
            it: "Visita guidata: il tasto Tab resta nel fumetto della visita e il focus torna dov'era alla chiusura.",
          },
          {
            en: "Profile: if your statistics cannot be read, the page now says so and offers to retry, instead of showing zeros.",
            fr: "Profil : si vos statistiques ne peuvent pas être lues, la page le dit et propose de réessayer, au lieu d'afficher des zéros.",
            es: "Perfil: si no se pueden leer tus estadísticas, la página lo indica y propone reintentar, en lugar de mostrar ceros.",
            de: "Profil: Wenn deine Statistiken nicht gelesen werden können, sagt die Seite das und bietet einen neuen Versuch an, statt Nullen zu zeigen.",
            it: "Profilo: se le tue statistiche non possono essere lette, la pagina lo segnala e propone di riprovare, invece di mostrare zeri.",
          },
          {
            en: "Leaderboards: \"Profile on the site\" now opens the driver's page with your times next to theirs, even if your browser did not know you yet.",
            fr: "Classements : « Profil sur le site » ouvre désormais la fiche du pilote avec vos temps à côté des siens, même si votre navigateur ne vous connaissait pas encore.",
            es: "Clasificaciones: «Perfil en el sitio» abre ahora la ficha del piloto con tus tiempos junto a los suyos, aunque tu navegador aún no te conociera.",
            de: "Ranglisten: „Profil auf der Website“ öffnet die Fahrerseite jetzt mit deinen Zeiten neben seinen, auch wenn dein Browser dich noch nicht kannte.",
            it: "Classifiche: «Profilo sul sito» apre ora la scheda del pilota con i tuoi tempi accanto ai suoi, anche se il browser non ti conosceva ancora.",
          },
          {
            en: "Leaderboards: the \"Profile on the site\" link of a driver's window now opens when the window comes from the main list.",
            fr: "Classements : le lien « Profil sur le site » de la fenêtre d'un pilote s'ouvre désormais aussi quand elle vient de la liste générale.",
            es: "Clasificaciones: el enlace «Perfil en el sitio» de la ventana de un piloto ahora se abre también cuando viene de la lista general.",
            de: "Ranglisten: Der Link „Profil auf der Website“ im Fenster eines Fahrers öffnet sich jetzt auch, wenn es aus der Hauptliste kommt.",
            it: "Classifiche: il link «Profilo sul sito» della finestra di un pilota ora si apre anche quando proviene dalla lista generale.",
          },
          {
            en: "Leaderboards: in the main list, clicking the record holder now opens their combos (or the comparison for an anonymous driver).",
            fr: "Classements : dans la liste générale, un clic sur le pilote du record ouvre maintenant ses combos (ou la comparaison pour un pilote anonyme).",
            es: "Clasificaciones: en la lista general, un clic en el piloto del récord abre ahora sus combos (o la comparación si es anónimo).",
            de: "Bestenlisten: In der Hauptliste öffnet ein Klick auf den Rekordhalter jetzt dessen Combos (oder den Vergleich bei einem anonymen Fahrer).",
            it: "Classifiche: nell'elenco generale, un clic sul pilota del record apre ora i suoi combo (o il confronto per un pilota anonimo).",
          },
          {
            en: "Leaderboards: in a driver's combos window, times and positions are now aligned from one row to the next.",
            fr: "Classements : dans la fenêtre des combos d'un pilote, les temps et les places sont maintenant alignés d'une ligne à l'autre.",
            es: "Clasificaciones: en la ventana de combos de un piloto, los tiempos y las posiciones ahora están alineados de una fila a otra.",
            de: "Bestenlisten: Im Fenster mit den Combos eines Fahrers sind Zeiten und Plätze jetzt von Zeile zu Zeile ausgerichtet.",
            it: "Classifiche: nella finestra dei combo di un pilota, tempi e posizioni sono ora allineati da una riga all'altra.",
          },
          {
            en: "Leaderboards: the driver comparison and driver combos windows now keep Tab inside them and give the focus back when closed; Escape closes only the window on top.",
            fr: "Classements : les fenêtres de comparaison et des combos d'un pilote gardent maintenant Tab à l'intérieur et rendent le focus à la fermeture ; Échap ne ferme que la fenêtre du dessus.",
            es: "Clasificaciones: las ventanas de comparación y de combos de un piloto ahora mantienen Tab en su interior y devuelven el foco al cerrarse; Escape solo cierra la ventana de arriba.",
            de: "Bestenlisten: Die Fenster für den Fahrervergleich und die Combos eines Fahrers halten Tab jetzt im Fenster und geben den Fokus beim Schließen zurück; Escape schließt nur das oberste Fenster.",
            it: "Classifiche: le finestre di confronto e dei combo di un pilota ora tengono Tab al loro interno e restituiscono il focus alla chiusura; Esc chiude solo la finestra in primo piano.",
          },
          {
            en: "Keyboard: the overlay appearance window now keeps Tab inside it and gives the focus back when closed.",
            fr: "Clavier : la fenêtre d'apparence des overlays garde maintenant Tab à l'intérieur et rend le focus à la fermeture.",
            es: "Teclado: la ventana de apariencia de los overlays ahora mantiene Tab en su interior y devuelve el foco al cerrarse.",
            de: "Tastatur: Das Fenster für das Aussehen der Overlays hält Tab jetzt im Fenster und gibt den Fokus beim Schließen zurück.",
            it: "Tastiera: la finestra dell'aspetto degli overlay ora tiene Tab al suo interno e restituisce il focus alla chiusura.",
          },
          {
            en: "Keyboard: the overlay profile creation window now keeps Tab inside it, closes with Escape and gives the focus back when closed.",
            fr: "Clavier : la fenêtre de création d'un profil d'overlays garde maintenant Tab à l'intérieur, se ferme avec Échap et rend le focus à la fermeture.",
            es: "Teclado: la ventana de creación de un perfil de overlays ahora mantiene Tab en su interior, se cierra con Escape y devuelve el foco al cerrarse.",
            de: "Tastatur: Das Fenster zum Erstellen eines Overlay-Profils hält Tab jetzt im Fenster, schließt mit Escape und gibt den Fokus beim Schließen zurück.",
            it: "Tastiera: la finestra di creazione di un profilo di overlay ora tiene Tab al suo interno, si chiude con Esc e restituisce il focus alla chiusura.",
          },
          {
            en: "Keyboard: the AI coach help, cloud voice guide and test bench, and community sharing windows now keep Tab inside them and give the focus back when closed.",
            fr: "Clavier : les fenêtres d'aide du coach IA, du guide et du banc d'essai des voix en ligne, et du partage communautaire gardent maintenant Tab à l'intérieur et rendent le focus à la fermeture.",
            es: "Teclado: las ventanas de ayuda del coach IA, de la guía y del banco de pruebas de las voces en línea, y del uso compartido comunitario ahora mantienen Tab en su interior y devuelven el foco al cerrarse.",
            de: "Tastatur: Die Fenster für die KI-Coach-Hilfe, die Anleitung und den Prüfstand der Online-Stimmen sowie das Community-Teilen halten Tab jetzt im Fenster und geben den Fokus beim Schließen zurück.",
            it: "Tastiera: le finestre di aiuto del coach IA, della guida e del banco di prova delle voci online, e della condivisione con la community ora tengono Tab al loro interno e restituiscono il focus alla chiusura.",
          },
          {
            en: "Keyboard: the help, radio review, voice commands, voice messages and voice intro windows now keep Tab inside them and give the focus back when closed.",
            fr: "Clavier : les fenêtres d'aide, de revue radio, des commandes vocales, des messages vocaux et de présentation des voix gardent maintenant Tab à l'intérieur et rendent le focus à la fermeture.",
            es: "Teclado: las ventanas de ayuda, revisión de radio, comandos de voz, mensajes de voz y presentación de las voces ahora mantienen Tab en su interior y devuelven el foco al cerrarse.",
            de: "Tastatur: Die Fenster für Hilfe, Funkrückblick, Sprachbefehle, Sprachnachrichten und Stimmen-Einführung halten Tab jetzt im Fenster und geben den Fokus beim Schließen zurück.",
            it: "Tastiera: le finestre di aiuto, revisione radio, comandi vocali, messaggi vocali e presentazione delle voci ora tengono Tab al loro interno e restituiscono il focus alla chiusura.",
          },
          {
            en: "Keyboard: the new setup, setup detail and lap chart windows now keep Tab inside them, close with Escape and give the focus back where it was.",
            fr: "Clavier : les fenêtres de nouveau setup, de détail d'un setup et du graphe de tours gardent maintenant Tab à l'intérieur, se ferment avec Échap et rendent le focus là où il était.",
            es: "Teclado: las ventanas de nuevo setup, detalle de un setup y gráfico de vueltas ahora mantienen Tab en su interior, se cierran con Escape y devuelven el foco a donde estaba.",
            de: "Tastatur: Die Fenster für neues Setup, Setup-Details und Rundendiagramm halten Tab jetzt im Fenster, schließen mit Escape und geben den Fokus dorthin zurück, wo er war.",
            it: "Tastiera: le finestre di nuovo setup, dettaglio di un setup e grafico dei giri ora tengono Tab al loro interno, si chiudono con Esc e restituiscono il focus dov'era.",
          },
          {
            en: "Lap chart: the comparison labels are now translated, and close buttons are announced by screen readers.",
            fr: "Graphe de tours : les libellés de la comparaison sont maintenant traduits, et les boutons de fermeture sont annoncés par les lecteurs d'écran.",
            es: "Gráfico de vueltas: las etiquetas de la comparación ahora están traducidas y los lectores de pantalla anuncian los botones de cierre.",
            de: "Rundendiagramm: Die Beschriftungen des Vergleichs sind jetzt übersetzt, und Schließen-Schaltflächen werden von Screenreadern angesagt.",
            it: "Grafico dei giri: le etichette del confronto sono ora tradotte e i pulsanti di chiusura vengono annunciati dagli screen reader.",
          },
          {
            en: "Car logos: they now appear on first display.",
            fr: "Logos des voitures : ils apparaissent maintenant dès le premier affichage.",
            es: "Logos de los coches: ahora aparecen desde la primera visualización.",
            de: "Fahrzeuglogos: Sie erscheinen jetzt schon bei der ersten Anzeige.",
            it: "Loghi delle auto: ora compaiono già alla prima visualizzazione.",
          },
          {
            en: "Leaderboards and Sessions: a failed load now shows a message with a Retry button instead of an empty table.",
            fr: "Classements et Sessions : un chargement raté affiche maintenant un message avec un bouton Réessayer, au lieu d'un tableau vide.",
            es: "Clasificaciones y Sesiones: una carga fallida muestra ahora un mensaje con un botón Reintentar en lugar de una tabla vacía.",
            de: "Bestenlisten und Sitzungen: Ein fehlgeschlagenes Laden zeigt jetzt eine Meldung mit der Schaltfläche „Erneut versuchen“ statt einer leeren Tabelle.",
            it: "Classifiche e Sessioni: un caricamento non riuscito mostra ora un messaggio con il pulsante Riprova invece di una tabella vuota.",
          },
          {
            en: "AI Coach: with Google, the model proposed by default is now a Gemini Flash, no longer a Gemma model.",
            fr: "Coach IA : avec Google, le modèle proposé par défaut est maintenant un Gemini Flash, et plus un modèle Gemma.",
            es: "Coach IA: con Google, el modelo propuesto por defecto es ahora un Gemini Flash, ya no un modelo Gemma.",
            de: "KI-Coach: Bei Google ist das vorgeschlagene Standardmodell jetzt ein Gemini Flash und kein Gemma-Modell mehr.",
            it: "Coach IA: con Google, il modello proposto per impostazione predefinita è ora un Gemini Flash, non più un modello Gemma.",
          },
          {
            en: "Theme: the header button and the appearance card in Config now always agree.",
            fr: "Thème : le bouton de l'en-tête et la carte d'apparence de Config sont maintenant toujours d'accord.",
            es: "Tema: el botón de la cabecera y la tarjeta de apariencia de Config ahora siempre coinciden.",
            de: "Design: Die Schaltfläche in der Kopfzeile und die Darstellungskarte in den Einstellungen stimmen jetzt immer überein.",
            it: "Tema: il pulsante dell'intestazione e la scheda aspetto di Config ora sono sempre d'accordo.",
          },
          {
            en: "Session detail: moving quickly from one session to another no longer shows the previous one.",
            fr: "Détail de séance : passer vite d'une séance à une autre n'affiche plus la précédente.",
            es: "Detalle de sesión: pasar rápido de una sesión a otra ya no muestra la anterior.",
            de: "Sitzungsdetail: Schnelles Wechseln von einer Sitzung zur nächsten zeigt nicht mehr die vorherige an.",
            it: "Dettaglio sessione: passare velocemente da una sessione all'altra non mostra più la precedente.",
          },
          {
            en: "Filters and drop-down lists: opening one no longer shifts the whole page sideways.",
            fr: "Filtres et listes déroulantes : en ouvrir une ne décale plus toute la page sur le côté.",
            es: "Filtros y listas desplegables: abrir una ya no desplaza toda la página hacia un lado.",
            de: "Filter und Auswahllisten: Das Öffnen verschiebt nicht mehr die ganze Seite zur Seite.",
            it: "Filtri ed elenchi a discesa: aprirne uno non sposta più l'intera pagina di lato.",
          },
          {
            en: "Session detail: the penalty count per driver always showed 0, and contacts between two cars were missing from the incident count. Both are now counted.",
            fr: "Détail de séance : le nombre de pénalités par pilote affichait toujours 0, et les contacts entre deux voitures manquaient au nombre d'incidents. Les deux sont maintenant comptés.",
            es: "Detalle de sesión: el número de penalizaciones por piloto mostraba siempre 0 y los contactos entre dos coches faltaban en el número de incidentes. Ahora se cuentan ambos.",
            de: "Sitzungsdetail: Die Zahl der Strafen pro Fahrer zeigte immer 0, und Kontakte zwischen zwei Autos fehlten in der Zahl der Vorfälle. Beides wird jetzt gezählt.",
            it: "Dettaglio sessione: il numero di penalità per pilota mostrava sempre 0 e i contatti tra due auto mancavano dal numero di incidenti. Ora vengono contati entrambi.",
          },
          {
            en: "Single-lap session: consistency no longer shows 100%. With one lap, spread and consistency show a dash.",
            fr: "Séance à un seul tour : la constance n'affiche plus 100 %. Avec un seul tour, l'écart-type et la constance affichent un tiret.",
            es: "Sesión de una sola vuelta: la regularidad ya no muestra 100 %. Con una vuelta, la desviación y la regularidad muestran un guion.",
            de: "Sitzung mit nur einer Runde: Die Konstanz zeigt nicht mehr 100 %. Bei einer Runde stehen Streuung und Konstanz als Strich.",
            it: "Sessione di un solo giro: la costanza non mostra più 100 %. Con un giro, deviazione e costanza mostrano un trattino.",
          },
          {
            en: "Debrief: penalties and contacts of a driver with a similar name are no longer counted as yours.",
            fr: "Débrief : les pénalités et contacts d'un pilote au nom proche du vôtre ne vous sont plus attribués.",
            es: "Informe: las penalizaciones y contactos de un piloto con un nombre parecido ya no se te atribuyen.",
            de: "Debrief: Strafen und Kontakte eines Fahrers mit ähnlichem Namen werden dir nicht mehr zugerechnet.",
            it: "Debrief: penalità e contatti di un pilota con un nome simile non ti vengono più attribuiti.",
          },
          {
            en: "Game version filter: versions are compared as numbers, so a version 10 is no longer sorted before a version 9.",
            fr: "Filtre par version du jeu : les versions sont comparées comme des nombres, une version 10 ne passe plus avant une version 9.",
            es: "Filtro por versión del juego: las versiones se comparan como números, una versión 10 ya no queda antes que una 9.",
            de: "Filter nach Spielversion: Versionen werden als Zahlen verglichen, eine Version 10 steht nicht mehr vor einer Version 9.",
            it: "Filtro per versione del gioco: le versioni sono confrontate come numeri, una versione 10 non viene più prima di una 9.",
          },
          {
            en: "Sessions list: a session no longer appears on two pages or goes missing when several rows tie on the sort.",
            fr: "Liste des séances : une séance n'apparaît plus sur deux pages, ni ne disparaît, quand plusieurs lignes sont à égalité sur le tri.",
            es: "Lista de sesiones: una sesión ya no aparece en dos páginas ni desaparece cuando varias filas empatan en el orden.",
            de: "Sitzungsliste: Eine Sitzung erscheint nicht mehr auf zwei Seiten oder fehlt, wenn mehrere Zeilen in der Sortierung gleich sind.",
            it: "Elenco sessioni: una sessione non compare più su due pagine né sparisce quando più righe sono pari nell'ordinamento.",
          },
          {
            en: "Setups: a setup file that cannot be read for a moment keeps its type and its linked session.",
            fr: "Setups : un fichier de setup momentanément illisible garde son type et sa séance liée.",
            es: "Setups: un archivo de setup ilegible por un momento conserva su tipo y su sesión vinculada.",
            de: "Setups: Eine kurzzeitig nicht lesbare Setup-Datei behält ihren Typ und ihre verknüpfte Sitzung.",
            it: "Setup: un file di setup momentaneamente illeggibile conserva il tipo e la sessione collegata.",
          },
          {
            en: "Reliability: a failed full reindex no longer leaves sessions without their laps, and a voice input error no longer closes the app.",
            fr: "Fiabilité : une réindexation complète qui échoue ne laisse plus de séances sans leurs tours, et une erreur de la saisie vocale ne ferme plus l'app.",
            es: "Fiabilidad: una reindexación completa fallida ya no deja sesiones sin sus vueltas, y un error de la entrada de voz ya no cierra la app.",
            de: "Zuverlässigkeit: Eine fehlgeschlagene Neuindizierung lässt keine Sitzungen ohne Runden zurück, und ein Fehler der Spracheingabe schließt die App nicht mehr.",
            it: "Affidabilità: una reindicizzazione completa fallita non lascia più sessioni senza giri, e un errore dell'input vocale non chiude più l'app.",
          },
          {
            en: "Unreadable result files: they are no longer read again at every start, only when they change.",
            fr: "Fichiers de résultats illisibles : ils ne sont plus relus à chaque démarrage, seulement quand ils changent.",
            es: "Archivos de resultados ilegibles: ya no se vuelven a leer en cada inicio, solo cuando cambian.",
            de: "Unlesbare Ergebnisdateien: Sie werden nicht mehr bei jedem Start erneut gelesen, nur wenn sie sich ändern.",
            it: "File dei risultati illeggibili: non vengono più riletti a ogni avvio, solo quando cambiano.",
          },
          {
            en: "Setup notes: a line break or a // in a note no longer damages the setup file. The note is saved on one line.",
            fr: "Notes de setup : un saut de ligne ou un // dans une note n'abîme plus le fichier du setup. La note est enregistrée sur une seule ligne.",
            es: "Notas de setup: un salto de línea o un // en una nota ya no daña el archivo del setup. La nota se guarda en una sola línea.",
            de: "Setup-Notizen: Ein Zeilenumbruch oder ein // in einer Notiz beschädigt die Setup-Datei nicht mehr. Die Notiz wird einzeilig gespeichert.",
            it: "Note del setup: un a capo o un // in una nota non danneggia più il file del setup. La nota viene salvata su una sola riga.",
          },
          {
            en: "Tablet pit wall and widgets: stopping then restarting right away no longer fails on a busy port.",
            fr: "Régie tablette et widgets : un arrêt suivi d'un redémarrage immédiat n'échoue plus sur un port occupé.",
            es: "Muro de boxes en tableta y widgets: detener y reiniciar enseguida ya no falla por un puerto ocupado.",
            de: "Tablet-Kommandostand und Widgets: Stoppen und sofortiges Neustarten scheitert nicht mehr an einem belegten Port.",
            it: "Muretto su tablet e widget: fermare e riavviare subito non fallisce più per una porta occupata.",
          },
          {
            en: "Valid laps: a timed lap without its three sectors no longer counts as valid in the session detail, the lap chart or the consistency figures.",
            fr: "Tours valides : un tour chronométré sans ses trois secteurs n'est plus compté comme valide dans le détail de séance, le graphique des tours ni la régularité.",
            es: "Vueltas válidas: una vuelta cronometrada sin sus tres sectores ya no cuenta como válida en el detalle de sesión, el gráfico de vueltas ni la regularidad.",
            de: "Gültige Runden: Eine gezeitete Runde ohne ihre drei Sektoren zählt in den Sitzungsdetails, im Rundendiagramm und bei der Konstanz nicht mehr als gültig.",
            it: "Giri validi: un giro cronometrato senza i suoi tre settori non conta più come valido nel dettaglio della sessione, nel grafico dei giri né nella regolarità.",
          },
          {
            en: "Optimal lap: the session page, the Dashboard and the Records now show the same value.",
            fr: "Tour optimal : la page de séance, le Dashboard et les Records affichent maintenant la même valeur.",
            es: "Vuelta óptima: la página de sesión, el Dashboard y los Récords muestran ahora el mismo valor.",
            de: "Optimale Runde: Sitzungsseite, Dashboard und Rekorde zeigen jetzt denselben Wert.",
            it: "Giro ottimale: la pagina della sessione, la Dashboard e i Record mostrano ora lo stesso valore.",
          },
          {
            en: "Labels: the Profile now says “Laps driven”, and the two medians of a session are named (all laps, clean laps).",
            fr: "Libellés : le Profil indique « Tours parcourus », et les deux médianes d'une séance sont nommées (tous tours, tours propres).",
            es: "Etiquetas: el Perfil indica «Vueltas recorridas», y las dos medianas de una sesión tienen nombre (todas, limpias).",
            de: "Beschriftungen: Das Profil zeigt „Gefahrene Runden“, und die beiden Mediane einer Sitzung sind benannt (alle Runden, saubere Runden).",
            it: "Etichette: il Profilo indica «Giri percorsi», e le due mediane di una sessione hanno un nome (tutti i giri, giri puliti).",
          },
          {
            en: "Session detail: fuel per lap now ignores refuelling laps and absurd values, and its label says “% tank/lap”.",
            fr: "Détail de séance : la conso par tour ignore les ravitaillements et les valeurs aberrantes, et son libellé précise « % réservoir/tour ».",
            es: "Detalle de sesión: el consumo por vuelta ignora los repostajes y los valores absurdos, y su etiqueta indica «% depósito/vuelta».",
            de: "Sitzungsdetails: Der Verbrauch pro Runde ignoriert Tankstopps und unsinnige Werte, und die Beschriftung lautet „% Tank/Runde“.",
            it: "Dettaglio sessione: il consumo per giro ignora i rifornimenti e i valori assurdi, e l'etichetta indica «% serbatoio/giro».",
          },
          {
            en: "Dashboard: a negative best progression no longer shows as “+-3”, and tied favourites no longer change from one launch to the next.",
            fr: "Dashboard : une meilleure progression négative ne s'affiche plus « +-3 », et les favoris à égalité ne changent plus d'un lancement à l'autre.",
            es: "Dashboard: una mejor progresión negativa ya no aparece como «+-3», y los favoritos empatados ya no cambian de un inicio a otro.",
            de: "Dashboard: Eine negative beste Verbesserung erscheint nicht mehr als „+-3“, und gleichauf liegende Favoriten wechseln nicht mehr von Start zu Start.",
            it: "Dashboard: una migliore progressione negativa non appare più come «+-3», e i preferiti a pari merito non cambiano più da un avvio all'altro.",
          },
          {
            en: "AI Coach: corners are called by their official name and number, without mixing up numberings. The telemetry coach also takes the session's setup into account when one is linked.",
            fr: "Coach IA : les virages sont désignés par leur nom et leur numéro officiels, sans mélanger les numérotations. Le coach de télémétrie tient aussi compte du setup de la session quand il est lié.",
            es: "Coach IA: las curvas se designan por su nombre y número oficiales, sin mezclar numeraciones. El coach de telemetría también tiene en cuenta el setup de la sesión cuando está vinculado.",
            de: "KI-Coach: Kurven werden mit ihrem offiziellen Namen und ihrer offiziellen Nummer bezeichnet, ohne Nummerierungen zu vermischen. Der Telemetrie-Coach berücksichtigt auch das Setup der Session, wenn eines verknüpft ist.",
            it: "Coach IA: le curve sono indicate con nome e numero ufficiali, senza mescolare le numerazioni. Il coach di telemetria tiene conto anche del setup della sessione quando è collegato.",
          },
          {
            en: "AI Coach with a local model (Ollama): a question no longer goes unanswered. The model answers straight away instead of “thinking” until its budget runs out, and an empty answer now says why.",
            fr: "Coach IA avec un modèle local (Ollama) : une question ne reste plus sans réponse. Le modèle répond directement au lieu de « réfléchir » jusqu'à épuiser son budget, et une réponse vide dit maintenant pourquoi.",
            es: "Coach IA con un modelo local (Ollama): una pregunta ya no se queda sin respuesta. El modelo responde directamente en lugar de «razonar» hasta agotar su presupuesto, y una respuesta vacía ahora explica por qué.",
            de: "KI-Coach mit einem lokalen Modell (Ollama): Eine Frage bleibt nicht mehr unbeantwortet. Das Modell antwortet direkt, statt „nachzudenken“, bis sein Budget aufgebraucht ist, und eine leere Antwort sagt jetzt, warum.",
            it: "Coach IA con un modello locale (Ollama): una domanda non resta più senza risposta. Il modello risponde subito invece di «ragionare» fino a esaurire il budget, e una risposta vuota ora dice perché.",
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
    },
    intro: {
      en: "Telemetry Studio, a race engineer who calls what the game reports and talks back, setup comparison without AI, a debrief for every race, tablet race control and overlays for VR and OBS.",
      fr: "Télémétrie Studio, un ingénieur qui annonce ce que le jeu signale et a du répondant, comparaison de setups sans IA, débrief de chaque course, régie sur tablette et overlays pour la VR et OBS.",
      es: "Telemetría Studio, un ingeniero que avisa de lo que señala el juego y te contesta, comparación de setups sin IA, debrief de cada carrera, dirección en tablet y overlays para VR y OBS.",
      de: "Telemetrie-Studio, ein Renningenieur, der ansagt, was das Spiel meldet, und Kontra gibt, Setup-Vergleich ohne KI, Debrief für jedes Rennen, Rennleitung auf dem Tablet und Overlays für VR und OBS.",
      it: "Telemetria Studio, un ingegnere che annuncia ciò che segnala il gioco e risponde per le rime, confronto setup senza IA, debrief di ogni gara, direzione gara su tablet e overlay per VR e OBS.",
    },
    sections: [
      {
        kind: "added",
        items: [
          {
            featured: true,
            text: {
              en: "Telemetry: new Studio view with the track full screen, a camera that follows the car and your lap compared with the reference, corner by corner. The classic view stays available.",
              fr: "Télémétrie : nouvelle vue Studio, avec la piste en plein écran, la caméra qui suit la voiture et ton tour comparé à la référence, virage par virage. La vue classique reste disponible.",
              es: "Telemetría: nueva vista Studio con la pista a pantalla completa, la cámara que sigue al coche y tu vuelta comparada con la referencia, curva a curva. La vista clásica sigue disponible.",
              de: "Telemetrie: neue Studio-Ansicht mit der Strecke im Vollbild, einer Kamera, die dem Auto folgt, und deiner Runde im Vergleich zur Referenz, Kurve für Kurve. Die klassische Ansicht bleibt.",
              it: "Telemetria: nuova vista Studio con la pista a tutto schermo, la telecamera che segue l'auto e il tuo giro confrontato con il riferimento, curva per curva. La vista classica resta disponibile.",
            },
          },
          {
            text: {
              en: "Voice examples: a ▶ button next to the driving tips and the engineer's settings plays a sample phrase in your engineer's voice.",
              fr: "Exemples à écouter : un bouton ▶ à côté des conseils de pilotage et des réglages de l'ingénieur fait entendre une phrase type avec la voix de ton ingénieur.",
              es: "Ejemplos para escuchar: un botón ▶ junto a los consejos de pilotaje y los ajustes del ingeniero reproduce una frase de muestra con la voz de tu ingeniero.",
              de: "Hörbeispiele: Ein ▶-Knopf neben den Fahrtipps und den Einstellungen des Ingenieurs spielt einen Beispielsatz mit der Stimme deines Ingenieurs ab.",
              it: "Esempi da ascoltare: un pulsante ▶ accanto ai consigli di guida e alle impostazioni dell'ingegnere fa sentire una frase tipo con la voce del tuo ingegnere.",
            },
          },
          {
            text: {
              en: "Local AI coach (Ollama): quicker radio answers, and no more empty answer with models that “think” first.",
              fr: "Coach IA local (Ollama) : réponses à la radio plus rapides, et plus de réponse vide avec les modèles qui « réfléchissent ».",
              es: "Coach IA local (Ollama): respuestas por radio más rápidas y sin respuestas vacías con los modelos que «piensan» antes.",
              de: "Lokaler KI-Coach (Ollama): schnellere Funkantworten und keine leeren Antworten mehr bei Modellen, die erst „nachdenken“.",
              it: "Coach IA locale (Ollama): risposte radio più rapide e niente più risposte vuote con i modelli che «ragionano» prima.",
            },
          },
          {
            text: {
              en: "Race engineer: he now talks back if you lose your temper on the radio.",
              fr: "Ingénieur radio : il a maintenant du répondant si tu t'énerves à la radio.",
              es: "Ingeniero de radio: ahora sabe contestar si pierdes los nervios por la radio.",
              de: "Renningenieur: Er hat jetzt eine Antwort parat, wenn du am Funk ausrastest.",
              it: "Ingegnere radio: ora sa rispondere a tono se perdi la pazienza alla radio.",
            },
          },
          {
            text: {
              en: "French local voice: “Le Mans” and “podium” are now pronounced correctly.",
              fr: "Voix locale en français : « Le Mans » et « podium » sont maintenant bien prononcés.",
              es: "Voz local en francés: «Le Mans» y «podium» se pronuncian ahora correctamente.",
              de: "Lokale Stimme auf Französisch: „Le Mans“ und „podium“ werden jetzt richtig ausgesprochen.",
              it: "Voce locale in francese: «Le Mans» e «podium» ora sono pronunciati correttamente.",
            },
          },
          {
            text: {
              en: "Tablet race control: turns on instantly, and its port can be changed without switching it off.",
              fr: "Régie tablette : elle s'active tout de suite, et son port se change sans la couper.",
              es: "Dirección en tableta: se activa al instante y su puerto se cambia sin apagarla.",
              de: "Rennleitung auf Tablet: startet sofort, und der Port lässt sich ändern, ohne sie auszuschalten.",
              it: "Direzione gara su tablet: si attiva subito e la porta si cambia senza spegnerla.",
            },
          },
          {
            text: {
              en: "Race engineer: eight new calls (pits, penalties, neutralised race, fuel, track limits…). Each one can be turned off in Config › Race engineer › Race info.",
              fr: "Ingénieur de course : huit nouvelles annonces (stands, pénalités, course neutralisée, essence, limites de piste…). Chacune se coupe dans Config › Ingénieur radio › Infos de course.",
              es: "Ingeniero de carrera: ocho nuevos avisos (boxes, penalizaciones, carrera neutralizada, combustible, límites de pista…). Cada uno se desactiva en Config › Ingeniero de radio › Info de carrera.",
              de: "Renningenieur: acht neue Ansagen (Box, Strafen, neutralisiertes Rennen, Sprit, Streckenbegrenzung …). Jede lässt sich unter Einstellungen › Renningenieur › Renninfos abschalten.",
              it: "Ingegnere di pista: otto nuovi annunci (box, penalità, gara neutralizzata, carburante, limiti della pista…). Ognuno si disattiva in Config › Ingegnere radio › Info di gara.",
            },
          },
          {
            text: {
              en: "Telemetry: with a reference lap, click a corner to see where you lose or gain time and one thing to try.",
              fr: "Télémétrie : avec un tour de référence, clique sur un virage pour voir où tu perds ou gagnes du temps, et une piste à essayer.",
              es: "Telemetría: con una vuelta de referencia, haz clic en una curva para ver dónde pierdes o ganas tiempo y algo que probar.",
              de: "Telemetrie: Mit einer Referenzrunde zeigt dir ein Klick auf eine Kurve, wo du Zeit verlierst oder gewinnst, plus einen Tipp zum Ausprobieren.",
              it: "Telemetria: con un giro di riferimento, clicca su una curva per vedere dove perdi o guadagni tempo e una cosa da provare.",
            },
          },
          {
            text: {
              en: "Telemetry: two extra charts, ride height and tyre temperature, front and rear.",
              fr: "Télémétrie : deux graphes de plus, hauteur de caisse et température des pneus, avant et arrière.",
              es: "Telemetría: dos gráficos más, altura del coche y temperatura de los neumáticos, delante y detrás.",
              de: "Telemetrie: zwei zusätzliche Diagramme, Fahrzeughöhe und Reifentemperatur, vorne und hinten.",
              it: "Telemetria: due grafici in più, altezza da terra e temperatura delle gomme, anteriore e posteriore.",
            },
          },
          {
            text: {
              en: "Coach: it can tell you when tougher conditions than its reference explain part of your gap. In Config › Race engineer › Driving tips, off by default.",
              fr: "Coach : il peut te dire quand des conditions plus dures que celles de sa référence expliquent une partie de ton écart. Dans Config › Ingénieur radio › Conseils de pilotage, désactivé par défaut.",
              es: "Coach: puede decirte cuándo unas condiciones más duras que las de su referencia explican parte de tu diferencia. En Config › Ingeniero de radio › Consejos de pilotaje, desactivado por defecto.",
              de: "Coach: Er kann dir sagen, wenn härtere Bedingungen als bei seiner Referenz einen Teil deines Rückstands erklären. Unter Einstellungen › Renningenieur › Fahrtipps, standardmäßig aus.",
              it: "Coach: può dirti quando condizioni più dure rispetto al suo riferimento spiegano parte del tuo distacco. In Config › Ingegnere radio › Consigli di guida, disattivato di default.",
            },
          },
          {
            text: {
              en: "Coach: when it stays silent for a few laps, it can tell you why. In Config › Race engineer › Driving tips, off by default.",
              fr: "Coach : quand il reste silencieux quelques tours, il peut t'expliquer pourquoi. Dans Config › Ingénieur radio › Conseils de pilotage, désactivé par défaut.",
              es: "Coach: cuando se queda callado unas vueltas, puede explicarte por qué. En Config › Ingeniero de radio › Consejos de pilotaje, desactivado por defecto.",
              de: "Coach: Wenn er ein paar Runden lang schweigt, kann er dir sagen, warum. Unter Einstellungen › Renningenieur › Fahrtipps, standardmäßig aus.",
              it: "Coach: quando resta in silenzio per qualche giro, può spiegarti perché. In Config › Ingegnere radio › Consigli di guida, disattivato di default.",
            },
          },
          {
            text: {
              en: "Braking beeps: beeps mark your reference braking point at every corner, and another one warns of a car alongside. In Config › Race engineer › Race info, off by default.",
              fr: "Bips de freinage : des bips marquent le point de freinage de ta référence à chaque virage, et un autre signale une voiture à ta hauteur. Dans Config › Ingénieur radio › Infos de course, désactivés par défaut.",
              es: "Pitidos de frenada: unos pitidos marcan el punto de frenada de tu referencia en cada curva, y otro avisa de un coche a tu altura. En Config › Ingeniero de radio › Info de carrera, desactivados por defecto.",
              de: "Bremspieptöne: Pieptöne markieren in jeder Kurve den Bremspunkt deiner Referenz, ein weiterer warnt vor einem Auto neben dir. Unter Einstellungen › Renningenieur › Renninfos, standardmäßig aus.",
              it: "Bip di frenata: dei bip segnano il punto di frenata del tuo riferimento a ogni curva, e un altro avvisa di un'auto al tuo fianco. In Config › Ingegnere radio › Info di gara, disattivati di default.",
            },
          },
          {
            text: {
              en: "Penalties: the engineer names the right penalty to serve, even when the game doesn't announce it. In Config › Race engineer › Race info, off by default.",
              fr: "Pénalités : l'ingénieur nomme la bonne pénalité à purger, même quand le jeu ne l'annonce pas. Dans Config › Ingénieur radio › Infos de course, désactivé par défaut.",
              es: "Penalizaciones: el ingeniero nombra la penalización correcta que debes cumplir, aunque el juego no la anuncie. En Config › Ingeniero de radio › Info de carrera, desactivado por defecto.",
              de: "Strafen: Der Ingenieur nennt die richtige abzusitzende Strafe, auch wenn das Spiel sie nicht meldet. Unter Einstellungen › Renningenieur › Renninfos, standardmäßig aus.",
              it: "Penalità: l'ingegnere nomina la penalità giusta da scontare, anche quando il gioco non la annuncia. In Config › Ingegnere radio › Info di gara, disattivato di default.",
            },
          },
          {
            text: {
              en: "Driver change: in endurance, the engineer says when another driver takes over your car. In Config › Race engineer › Race info, off by default.",
              fr: "Relais pilote : en endurance, l'ingénieur annonce quand un autre pilote prend ta voiture. Dans Config › Ingénieur radio › Infos de course, désactivé par défaut.",
              es: "Cambio de piloto: en resistencia, el ingeniero avisa cuando otro piloto coge tu coche. En Config › Ingeniero de radio › Info de carrera, desactivado por defecto.",
              de: "Fahrerwechsel: Im Langstreckenrennen sagt der Ingenieur an, wenn ein anderer Fahrer dein Auto übernimmt. Unter Einstellungen › Renningenieur › Renninfos, standardmäßig aus.",
              it: "Cambio pilota: nelle gare endurance, l'ingegnere annuncia quando un altro pilota prende la tua auto. In Config › Ingegnere radio › Info di gara, disattivato di default.",
            },
          },
          {
            text: {
              en: "Weather overlay: optional forecast row with the upcoming chance of rain and temperature. Off by default.",
              fr: "Overlay Météo : ligne de prévision en option, avec le risque de pluie et la température à venir. Désactivée par défaut.",
              es: "Overlay Meteo: fila de previsión opcional, con el riesgo de lluvia y la temperatura que vienen. Desactivada por defecto.",
              de: "Wetter-Overlay: optionale Vorhersagezeile mit Regenrisiko und Temperatur für die nächste Zeit. Standardmäßig aus.",
              it: "Overlay Meteo: riga di previsione opzionale, con il rischio di pioggia e la temperatura in arrivo. Disattivata di default.",
            },
          },
          {
            text: {
              en: "Guided tour: it now presents every menu, opening each page as it goes, with a voice reading each step. Restart it any time with the “?” at the top right.",
              fr: "Visite guidée : elle présente maintenant chaque menu en ouvrant sa page, avec une voix qui commente chaque étape. Relance-la à tout moment avec le « ? » en haut à droite.",
              es: "Visita guiada: ahora presenta cada menú abriendo su página, con una voz que comenta cada paso. Vuelve a lanzarla cuando quieras con el «?» de arriba a la derecha.",
              de: "Geführte Tour: Sie stellt jetzt jedes Menü vor und öffnet die jeweilige Seite, eine Stimme liest jeden Schritt vor. Starte sie jederzeit neu über das „?“ oben rechts.",
              it: "Tour guidato: ora presenta ogni menu aprendo la sua pagina, con una voce che commenta ogni passo. Riavvialo quando vuoi con il «?» in alto a destra.",
            },
          },
          {
            text: {
              en: "First launch: while your sessions are imported, the assistant lets you set language, theme, voice engineer, sounds and microphone. Everything is optional and stays in Config.",
              fr: "Premier lancement : pendant l'import de tes sessions, l'assistant te fait régler la langue, le thème, l'ingénieur vocal, les sons et le micro. Tout est facultatif et reste dans Config.",
              es: "Primer inicio: mientras se importan tus sesiones, el asistente te deja ajustar idioma, tema, ingeniero por voz, sonidos y micrófono. Todo es opcional y sigue en Config.",
              de: "Erster Start: Während deine Sessions importiert werden, stellst du im Assistenten Sprache, Design, Sprachingenieur, Sounds und Mikrofon ein. Alles ist optional und bleibt in den Einstellungen.",
              it: "Primo avvio: mentre le tue sessioni vengono importate, l'assistente ti fa regolare lingua, tema, ingegnere vocale, suoni e microfono. Tutto è facoltativo e resta in Config.",
            },
          },
          {
            text: {
              en: "Test the engineer: ask your questions by voice or keyboard on a simulated race, without driving. In Config › Race engineer › Talk to them › Test.",
              fr: "Tester l'ingénieur : pose-lui tes questions à la voix ou au clavier sur une course simulée, sans rouler. Dans Config › Ingénieur radio › Lui parler › Tester.",
              es: "Probar al ingeniero: hazle tus preguntas por voz o con el teclado en una carrera simulada, sin rodar. En Config › Ingeniero de radio › Hablarle › Probar.",
              de: "Ingenieur testen: Stell ihm deine Fragen per Stimme oder Tastatur in einem simulierten Rennen, ohne zu fahren. Unter Einstellungen › Renningenieur › Mit ihm sprechen › Testen.",
              it: "Prova l'ingegnere: fagli le tue domande a voce o da tastiera in una gara simulata, senza guidare. In Config › Ingegnere radio › Parlagli › Prova.",
            },
          },
          {
            text: {
              en: "Speech recognition: a single choice, “Full” or “Light”, and one button that downloads what's missing. In Config › Race engineer › Talk to them.",
              fr: "Reconnaissance vocale : un seul choix, « Complète » ou « Légère », et un bouton qui télécharge ce qui manque. Dans Config › Ingénieur radio › Lui parler.",
              es: "Reconocimiento de voz: una sola elección, «Completo» o «Ligero», y un botón que descarga lo que falta. En Config › Ingeniero de radio › Hablarle.",
              de: "Spracherkennung: nur noch eine Wahl, „Vollständig“ oder „Leicht“, und ein Button, der Fehlendes herunterlädt. Unter Einstellungen › Renningenieur › Mit ihm sprechen.",
              it: "Riconoscimento vocale: una sola scelta, «Completo» o «Leggero», e un pulsante che scarica ciò che manca. In Config › Ingegnere radio › Parlagli.",
            },
          },
          {
            text: {
              en: "Engineer: when a question needs the AI coach and it isn't answering, he now tells you so clearly.",
              fr: "Ingénieur : quand une question demande le coach IA et que celui-ci ne répond pas, il te le dit maintenant clairement.",
              es: "Ingeniero: cuando una pregunta necesita el coach IA y este no responde, ahora te lo dice claramente.",
              de: "Ingenieur: Wenn eine Frage den KI-Coach braucht und dieser nicht antwortet, sagt er dir das jetzt klar.",
              it: "Ingegnere: quando una domanda richiede il coach IA e questo non risponde, ora te lo dice chiaramente.",
            },
          },
          {
            text: {
              en: "French voice: Pierre is now the voice offered by default. If you already chose a voice, nothing changes.",
              fr: "Voix française : Pierre est maintenant la voix proposée par défaut. Si tu as déjà choisi une voix, rien ne change.",
              es: "Voz francesa: Pierre es ahora la voz propuesta por defecto. Si ya elegiste una voz, no cambia nada.",
              de: "Französische Stimme: Pierre ist jetzt die standardmäßig angebotene Stimme. Wenn du schon eine Stimme gewählt hast, ändert sich nichts.",
              it: "Voce francese: Pierre è ora la voce proposta di default. Se hai già scelto una voce, non cambia nulla.",
            },
          },
          {
            text: {
              en: "Engineer's voice: a natural AI voice to download once per language, played from your PC with no network and no cost. In Config › Race engineer.",
              fr: "Voix de l'ingénieur : une voix IA naturelle à télécharger une fois par langue, lue sur ton PC, sans réseau ni coût. Dans Config › Ingénieur radio.",
              es: "Voz del ingeniero: una voz IA natural que se descarga una vez por idioma y suena desde tu PC, sin red ni coste. En Config › Ingeniero de radio.",
              de: "Stimme des Ingenieurs: eine natürliche KI-Stimme, einmal pro Sprache herunterzuladen, läuft auf deinem PC, ohne Netz und ohne Kosten. Unter Einstellungen › Renningenieur.",
              it: "Voce dell'ingegnere: una voce IA naturale da scaricare una volta per lingua, riprodotta dal tuo PC, senza rete né costi. In Config › Ingegnere radio.",
            },
          },
          {
            text: {
              en: "First launch and guided tour: each screen is now explained out loud. The speaker button turns the voice off.",
              fr: "Premier lancement et visite guidée : chaque écran est maintenant expliqué à voix haute. Le bouton haut-parleur coupe la voix.",
              es: "Primer inicio y visita guiada: cada pantalla se explica ahora en voz alta. El botón del altavoz apaga la voz.",
              de: "Erster Start und geführte Tour: Jeder Bildschirm wird jetzt laut erklärt. Der Lautsprecher-Button schaltet die Stimme aus.",
              it: "Primo avvio e tour guidato: ogni schermata è ora spiegata ad alta voce. Il pulsante dell'altoparlante spegne la voce.",
            },
          },
          {
            text: {
              en: "Online AI voice: the provider offered by default has changed. If you already chose one, nothing changes.",
              fr: "Voix IA en ligne : le fournisseur proposé par défaut change. Si tu en as déjà choisi un, rien ne change.",
              es: "Voz IA en línea: cambia el proveedor propuesto por defecto. Si ya elegiste uno, no cambia nada.",
              de: "Online-KI-Stimme: Der standardmäßig vorgeschlagene Anbieter ändert sich. Wenn du schon einen gewählt hast, ändert sich nichts.",
              it: "Voce IA online: cambia il fornitore proposto di default. Se ne hai già scelto uno, non cambia nulla.",
            },
          },
          {
            text: {
              en: "Online AI voice: better explained in the first-launch assistant and in the guide, with a “How does it work?” button.",
              fr: "Voix IA en ligne : mieux expliquée dans l'assistant du premier lancement et dans le guide, avec un bouton « Comment ça marche ? ».",
              es: "Voz IA en línea: mejor explicada en el asistente del primer inicio y en la guía, con un botón «¿Cómo funciona?».",
              de: "Online-KI-Stimme: im Assistenten beim ersten Start und in der Anleitung besser erklärt, mit einem Button „Wie funktioniert das?“.",
              it: "Voce IA online: spiegata meglio nell'assistente del primo avvio e nella guida, con un pulsante «Come funziona?».",
            },
          },
          {
            text: {
              en: "Theme: new installs start in the dark theme. Your current theme doesn't change.",
              fr: "Thème : les nouvelles installations démarrent en thème sombre. Ton thème actuel ne change pas.",
              es: "Tema: las nuevas instalaciones arrancan con el tema oscuro. Tu tema actual no cambia.",
              de: "Design: Neue Installationen starten im dunklen Design. Dein aktuelles Design ändert sich nicht.",
              it: "Tema: le nuove installazioni partono con il tema scuro. Il tuo tema attuale non cambia.",
            },
          },
          {
            text: {
              en: "Overlays page: active overlays are now listed first, then the others, in alphabetical order.",
              fr: "Page Overlays : les overlays actifs sont maintenant en tête de liste, puis les autres, par ordre alphabétique.",
              es: "Página Overlays: los overlays activos aparecen ahora primero, luego los demás, por orden alfabético.",
              de: "Overlays-Seite: Aktive Overlays stehen jetzt oben in der Liste, danach die anderen, alphabetisch sortiert.",
              it: "Pagina Overlays: gli overlay attivi sono ora in cima alla lista, poi gli altri, in ordine alfabetico.",
            },
          },
          {
            text: {
              en: "Overlays: new “Hide off track” button that hides every overlay while you're not driving and brings them back as soon as you're on track. On by default.",
              fr: "Overlays : nouveau bouton « Masquer hors piste », qui cache tous les overlays tant que tu ne roules pas et les réaffiche dès que tu sors en piste. Activé par défaut.",
              es: "Overlays: nuevo botón «Ocultar fuera de pista», que esconde todos los overlays mientras no ruedas y los vuelve a mostrar en cuanto sales a pista. Activado por defecto.",
              de: "Overlays: neuer Button „Abseits der Strecke ausblenden“, der alle Overlays versteckt, solange du nicht fährst, und sie wieder zeigt, sobald du auf der Strecke bist. Standardmäßig an.",
              it: "Overlays: nuovo pulsante «Nascondi fuori pista», che nasconde tutti gli overlay finché non guidi e li rimostra appena entri in pista. Attivo di default.",
            },
          },
          {
            text: {
              en: "Overlays: each one can hide in the pits and garage, or show only in practice, qualifying or the race. The standings and the relative can show more cars.",
              fr: "Overlays : chacun peut se masquer aux stands et au garage, ou ne s'afficher qu'en essais, en qualification ou en course. Le classement et le relatif peuvent afficher plus de voitures.",
              es: "Overlays: cada uno puede ocultarse en boxes y en el garaje, o mostrarse solo en libres, clasificación o carrera. La clasificación y el relativo pueden mostrar más coches.",
              de: "Overlays: Jedes kann sich in Box und Garage ausblenden oder nur im Training, im Qualifying oder im Rennen erscheinen. Rangliste und Relativ können mehr Autos anzeigen.",
              it: "Overlays: ognuno può nascondersi ai box e in garage, o mostrarsi solo in prove, qualifica o gara. La classifica e il relativo possono mostrare più auto.",
            },
          },
          {
            text: {
              en: "PC check: three new checks of the game plugin, with a button to fix a setting that can make LMU crash. In Config › Maintenance.",
              fr: "Diagnostic du PC : trois nouveaux contrôles du plugin du jeu, avec un bouton pour corriger un réglage qui peut faire planter LMU. Dans Config › Maintenance.",
              es: "Diagnóstico del PC: tres nuevas comprobaciones del plugin del juego, con un botón para corregir un ajuste que puede hacer que LMU se cuelgue. En Config › Mantenimiento.",
              de: "PC-Check: drei neue Prüfungen des Spiel-Plugins, mit einem Button, der eine Einstellung korrigiert, die LMU abstürzen lassen kann. In Einstellungen › Wartung.",
              it: "Diagnostica del PC: tre nuovi controlli del plugin del gioco, con un pulsante per correggere un'impostazione che può far crashare LMU. In Config › Manutenzione.",
            },
          },
          {
            text: {
              en: "Session multipliers: the Live page shows the fuel use and tyre wear multipliers when they're changed, and the AI coach knows them.",
              fr: "Multiplicateurs de séance : la page Live affiche les multiplicateurs de conso et d'usure des pneus quand ils sont modifiés, et le coach IA les connaît.",
              es: "Multiplicadores de sesión: la página Live muestra los multiplicadores de consumo y desgaste de neumáticos cuando están modificados, y el coach IA los conoce.",
              de: "Session-Multiplikatoren: Die Live-Seite zeigt die Multiplikatoren für Verbrauch und Reifenverschleiß, wenn sie geändert sind, und der KI-Coach kennt sie.",
              it: "Moltiplicatori di sessione: la pagina Live mostra i moltiplicatori di consumo e usura gomme quando sono modificati, e il coach IA li conosce.",
            },
          },
          {
            text: {
              en: "Rival energy: when you ask about a rival's stops, the engineer now uses the energy and consumption given by the game when available.",
              fr: "Énergie des rivaux : quand tu demandes les arrêts d'un rival, l'ingénieur utilise maintenant l'énergie et la conso données par le jeu, si elles sont disponibles.",
              es: "Energía de los rivales: cuando preguntas por las paradas de un rival, el ingeniero usa ahora la energía y el consumo que da el juego, si están disponibles.",
              de: "Energie der Rivalen: Fragst du nach den Stopps eines Rivalen, nutzt der Ingenieur jetzt Energie und Verbrauch aus dem Spiel, sofern verfügbar.",
              it: "Energia dei rivali: quando chiedi delle soste di un rivale, l'ingegnere usa ora l'energia e il consumo forniti dal gioco, se disponibili.",
            },
          },
          {
            text: {
              en: "Website FAQ: a new answer explains that the app never contacts the game's online servers and doesn't use your login details.",
              fr: "FAQ du site : une nouvelle réponse explique que l'app ne contacte jamais les serveurs en ligne du jeu et n'utilise pas tes identifiants.",
              es: "FAQ de la web: una nueva respuesta explica que la app nunca contacta con los servidores en línea del juego ni usa tus datos de acceso.",
              de: "FAQ der Website: Eine neue Antwort erklärt, dass die App nie die Online-Server des Spiels kontaktiert und deine Zugangsdaten nicht verwendet.",
              it: "FAQ del sito: una nuova risposta spiega che l'app non contatta mai i server online del gioco e non usa le tue credenziali.",
            },
          },
          {
            text: {
              en: "Traffic: the engineer now warns you when a faster class is really about to catch you, and where. Can be turned off in Config › Race engineer › Race info.",
              fr: "Trafic : l'ingénieur te prévient maintenant quand une classe plus rapide va vraiment te rattraper, et où. Se coupe dans Config › Ingénieur radio › Infos de course.",
              es: "Tráfico: el ingeniero te avisa ahora cuando una clase más rápida va a alcanzarte de verdad, y dónde. Se desactiva en Config › Ingeniero de radio › Info de carrera.",
              de: "Verkehr: Der Ingenieur warnt dich jetzt, wenn eine schnellere Klasse dich wirklich gleich einholt, und wo. Abschaltbar unter Einstellungen › Renningenieur › Renninfos.",
              it: "Traffico: l'ingegnere ora ti avvisa quando una classe più veloce sta davvero per raggiungerti, e dove. Si disattiva in Config › Ingegnere radio › Info di gara.",
            },
          },
          {
            text: {
              en: "Lap-time markers: in practice and qualifying, the engineer gives you the next lap time to aim for, based on the community's best laps. Can be turned off in Config › Race engineer › Race info.",
              fr: "Repères de chrono : en essais et en qualif, l'ingénieur te donne ton prochain chrono à viser, d'après les meilleurs tours de la communauté. Se coupe dans Config › Ingénieur radio › Infos de course.",
              es: "Referencias de tiempo: en libres y clasificación, el ingeniero te da tu próximo tiempo a batir, según las mejores vueltas de la comunidad. Se desactiva en Config › Ingeniero de radio › Info de carrera.",
              de: "Rundenzeit-Marken: In Training und Qualifying nennt dir der Ingenieur deine nächste Zielzeit, basierend auf den besten Runden der Community. Abschaltbar unter Einstellungen › Renningenieur › Renninfos.",
              it: "Riferimenti cronometrici: in prove e qualifica, l'ingegnere ti dà il prossimo tempo da puntare, in base ai migliori giri della community. Si disattiva in Config › Ingegnere radio › Info di gara.",
            },
          },
          {
            text: {
              en: "Coach: choose how much it talks while you drive (Normal, Present, Discreet or Auto). In Config › Race engineer › Driving tips.",
              fr: "Coach : choisis combien il parle en roulant (Normal, Présent, Discret ou Auto). Dans Config › Ingénieur radio › Conseils de pilotage.",
              es: "Coach: elige cuánto habla mientras ruedas (Normal, Presente, Discreto o Auto). En Config › Ingeniero de radio › Consejos de pilotaje.",
              de: "Coach: Wähle, wie viel er beim Fahren spricht (Normal, Präsent, Diskret oder Auto). Unter Einstellungen › Renningenieur › Fahrtipps.",
              it: "Coach: scegli quanto parla mentre guidi (Normale, Presente, Discreto o Auto). In Config › Ingegnere radio › Consigli di guida.",
            },
          },
          {
            text: {
              en: "Engineer: a plain “yes” or “no” now answers the last question he asked you.",
              fr: "Ingénieur : un simple « oui » ou « non » répond maintenant à la dernière question qu'il t'a posée.",
              es: "Ingeniero: un simple «sí» o «no» responde ahora a la última pregunta que te hizo.",
              de: "Ingenieur: Ein einfaches „Ja“ oder „Nein“ beantwortet jetzt die letzte Frage, die er dir gestellt hat.",
              it: "Ingegnere: un semplice «sì» o «no» ora risponde all'ultima domanda che ti ha fatto.",
            },
          },
          {
            text: {
              en: "Setups: the app now knows which setup is loaded in your car, shows it on the Live page and records it for each session. Can be turned off in Config › Setups.",
              fr: "Setups : l'app sait maintenant quel setup est chargé dans ta voiture, l'affiche dans la page Live et le note pour chaque session. Se coupe dans Config › Setups.",
              es: "Setups: la app sabe ahora qué setup llevas cargado en el coche, lo muestra en la página Live y lo anota en cada sesión. Se desactiva en Config › Setups.",
              de: "Setups: Die App weiß jetzt, welches Setup in deinem Auto geladen ist, zeigt es auf der Live-Seite und merkt es sich für jede Session. Abschaltbar unter Einstellungen › Setups.",
              it: "Setups: l'app ora sa quale setup è caricato sulla tua auto, lo mostra nella pagina Live e lo annota per ogni sessione. Si disattiva in Config › Setups.",
            },
          },
          {
            text: {
              en: "Setups: new “Driven” column showing what each setup has really driven (laps, conditions, best lap). Publishing now attaches the best lap set with that setup.",
              fr: "Setups : nouvelle colonne « Roulé », qui montre ce que chaque setup a vraiment roulé (tours, conditions, meilleur tour). La publication joint maintenant le meilleur tour fait avec ce setup.",
              es: "Setups: nueva columna «Rodado», que muestra lo que ha rodado de verdad cada setup (vueltas, condiciones, mejor vuelta). Al publicar se adjunta ahora la mejor vuelta hecha con ese setup.",
              de: "Setups: neue Spalte „Gefahren“, die zeigt, was jedes Setup wirklich gefahren ist (Runden, Bedingungen, beste Runde). Beim Veröffentlichen wird jetzt die beste Runde mit diesem Setup angehängt.",
              it: "Setups: nuova colonna «Percorso», che mostra quanto ha davvero girato ogni setup (giri, condizioni, miglior giro). La pubblicazione allega ora il miglior giro fatto con quel setup.",
            },
          },
          {
            text: {
              en: "Setups: those created by the app get a file name without accents or special characters, so the game lists them in the garage. Can be turned off in Config › Setups.",
              fr: "Setups : ceux créés par l'app reçoivent un nom de fichier sans accent ni caractère spécial, pour que le jeu les affiche au garage. Se coupe dans Config › Setups.",
              es: "Setups: los creados por la app reciben un nombre de archivo sin acentos ni caracteres especiales, para que el juego los muestre en el garaje. Se desactiva en Config › Setups.",
              de: "Setups: Von der App erstellte Setups bekommen einen Dateinamen ohne Akzente und Sonderzeichen, damit das Spiel sie in der Garage anzeigt. Abschaltbar unter Einstellungen › Setups.",
              it: "Setups: quelli creati dall'app ricevono un nome di file senza accenti né caratteri speciali, così il gioco li mostra in garage. Si disattiva in Config › Setups.",
            },
          },
          {
            text: {
              en: "Shared setups: you can now see how many laps their author drove with them, in the app and on the website.",
              fr: "Setups partagés : tu vois maintenant combien de tours leur auteur a roulés avec, dans l'app et sur le site.",
              es: "Setups compartidos: ahora ves cuántas vueltas ha rodado su autor con ellos, en la app y en la web.",
              de: "Geteilte Setups: Du siehst jetzt, wie viele Runden ihr Autor damit gefahren ist, in der App und auf der Website.",
              it: "Setups condivisi: ora vedi quanti giri ha fatto il loro autore con ciascuno, nell'app e sul sito.",
            },
          },
          {
            text: {
              en: "Engineer: in the race, he regularly gives you the gap to the car ahead and the car behind. Can be turned off in Config › Race engineer.",
              fr: "Ingénieur : en course, il te donne régulièrement l'écart avec la voiture devant et celle derrière. Se coupe dans Config › Ingénieur radio.",
              es: "Ingeniero: en carrera, te da con regularidad la diferencia con el coche de delante y el de detrás. Se desactiva en Config › Ingeniero de radio.",
              de: "Ingenieur: Im Rennen nennt er dir regelmäßig den Abstand zum Auto vor und hinter dir. Abschaltbar unter Einstellungen › Renningenieur.",
              it: "Ingegnere: in gara ti dà regolarmente il distacco dall'auto davanti e da quella dietro. Si disattiva in Config › Ingegnere radio.",
            },
          },
          {
            text: {
              en: "Leaderboards: click a driver's name to see all their ranked times, with your time and the gap next to theirs. Same on the website.",
              fr: "Classements : clique sur le nom d'un pilote pour voir tous ses temps classés, avec ton temps et l'écart à côté des siens. Pareil sur le site.",
              es: "Clasificaciones: haz clic en el nombre de un piloto para ver todos sus tiempos clasificados, con tu tiempo y la diferencia junto a los suyos. Igual en la web.",
              de: "Bestenlisten: Klick auf den Namen eines Fahrers, um alle seine gewerteten Zeiten zu sehen, mit deiner Zeit und dem Abstand daneben. Auch auf der Website.",
              it: "Classifiche: clicca sul nome di un pilota per vedere tutti i suoi tempi in classifica, con il tuo tempo e il distacco accanto ai suoi. Lo stesso sul sito.",
            },
          },
          {
            text: {
              en: "Setup comparison: listen to the AI analysis and ask your own questions about the two setups. A mixed setup can be saved for another track.",
              fr: "Comparaison de setups : écoute l'analyse IA et pose tes propres questions sur les deux setups. Le setup mixte peut être enregistré pour un autre circuit.",
              es: "Comparación de setups: escucha el análisis IA y haz tus propias preguntas sobre los dos setups. El setup mixto puede guardarse para otro circuito.",
              de: "Setup-Vergleich: Hör dir die KI-Analyse an und stell eigene Fragen zu den beiden Setups. Ein gemischtes Setup lässt sich für eine andere Strecke speichern.",
              it: "Confronto di setups: ascolta l'analisi IA e fai le tue domande sui due setup. Il setup misto può essere salvato per un altro circuito.",
            },
          },
          {
            text: {
              en: "Setup comparison: choose A or B for each differing setting and save the result as a new setup. The originals are not modified.",
              fr: "Comparaison de setups : choisis A ou B pour chaque réglage qui diffère et enregistre le résultat comme nouveau setup. Les originaux ne sont pas modifiés.",
              es: "Comparación de setups: elige A o B para cada ajuste distinto y guarda el resultado como un nuevo setup. Los originales no se modifican.",
              de: "Setup-Vergleich: Wähle für jede abweichende Einstellung A oder B und speichere das Ergebnis als neues Setup. Die Originale bleiben unverändert.",
              it: "Confronto di setups: scegli A o B per ogni regolazione diversa e salva il risultato come nuovo setup. Gli originali non vengono modificati.",
            },
          },
          {
            featured: true,
            text: {
              en: "Setup comparison: a detailed analysis, without AI, explains the effect of each difference on the car and what to pick A or B for.",
              fr: "Comparaison de setups : une analyse détaillée, sans IA, explique l'effet de chaque écart sur la voiture et pour quoi choisir A ou B.",
              es: "Comparación de setups: un análisis detallado, sin IA, explica el efecto de cada diferencia en el coche y para qué elegir A o B.",
              de: "Setup-Vergleich: Eine detaillierte Analyse ohne KI erklärt, wie sich jeder Unterschied auf das Auto auswirkt und wofür du A oder B wählen solltest.",
              it: "Confronto di setups: un'analisi dettagliata, senza IA, spiega l'effetto di ogni differenza sull'auto e per cosa scegliere A o B.",
            },
          },
          {
            text: {
              en: "Setup comparison: with the AI coach set up, an “AI analysis” panel explains what the differences between A and B change and when to prefer one or the other.",
              fr: "Comparaison de setups : avec le coach IA configuré, un panneau « Analyse IA » explique ce que changent les écarts entre A et B et quand préférer l'un ou l'autre.",
              es: "Comparación de setups: con el coach IA configurado, un panel «Análisis IA» explica qué cambian las diferencias entre A y B y cuándo preferir uno u otro.",
              de: "Setup-Vergleich: Ist der KI-Coach eingerichtet, erklärt ein Bereich „KI-Analyse“, was die Unterschiede zwischen A und B bewirken und wann du welches bevorzugen solltest.",
              it: "Confronto di setups: con il coach IA configurato, un pannello «Analisi IA» spiega cosa cambiano le differenze tra A e B e quando preferire l'uno o l'altro.",
            },
          },
          {
            text: {
              en: "Analysis and tracking: telemetry and sessions linked in one click, the game's official lap times, a clearer debrief and weekly goals on the Profile page.",
              fr: "Analyse et suivi : télémétrie et sessions reliées d'un clic, chronos officiels du jeu, débrief plus clair et objectifs de la semaine sur la page Profil.",
              es: "Análisis y seguimiento: telemetría y sesiones enlazadas con un clic, tiempos oficiales del juego, un debrief más claro y objetivos semanales en la página Perfil.",
              de: "Analyse und Fortschritt: Telemetrie und Sessions per Klick verknüpft, offizielle Rundenzeiten des Spiels, klareres Debrief und Wochenziele auf der Profil-Seite.",
              it: "Analisi e monitoraggio: telemetria e sessioni collegate con un clic, tempi ufficiali del gioco, debrief più chiaro e obiettivi settimanali nella pagina Profilo.",
            },
          },
          {
            featured: true,
            text: {
              en: "Setups: new tools (AI audit, setup profiles, pit debrief…). In Config › Setups, off by default.",
              fr: "Setups : nouveaux outils (audit IA, profils de setup, bilan au box…). Dans Config › Setups, désactivés par défaut.",
              es: "Setups: nuevas herramientas (auditoría IA, perfiles de setup, balance en boxes…). En Config › Setups, desactivadas por defecto.",
              de: "Setups: neue Werkzeuge (KI-Audit, Setup-Profile, Box-Debrief …). Unter Einstellungen › Setups, standardmäßig aus.",
              it: "Setups: nuovi strumenti (audit IA, profili di setup, bilancio ai box…). In Config › Setups, disattivati di default.",
            },
          },
          {
            text: {
              en: "Setup sharing: publish your setups for the community and download other drivers' ones, never overwriting yours. In Config › Setups, off by default.",
              fr: "Partage de setups : publie tes setups pour la communauté et télécharge ceux des autres pilotes, sans jamais écraser les tiens. Dans Config › Setups, désactivé par défaut.",
              es: "Compartir setups: publica tus setups para la comunidad y descarga los de otros pilotos, sin sobrescribir nunca los tuyos. En Config › Setups, desactivado por defecto.",
              de: "Setups teilen: Veröffentliche deine Setups für die Community und lade die anderer Fahrer herunter, ohne je deine eigenen zu überschreiben. Unter Einstellungen › Setups, standardmäßig aus.",
              it: "Condivisione dei setups: pubblica i tuoi setup per la community e scarica quelli degli altri piloti, senza mai sovrascrivere i tuoi. In Config › Setups, disattivato di default.",
            },
          },
          {
            featured: true,
            text: {
              en: "Free AI coach: new “Free providers” section, some needing no account or key. If a free limit is hit, the app switches to another one. In Config › AI Coach.",
              fr: "Coach IA gratuit : nouvelle section « Fournisseurs gratuits », dont certains sans compte ni clé. Si une limite gratuite est atteinte, l'app bascule sur un autre. Dans Config › Coach IA.",
              es: "Coach IA gratis: nueva sección «Proveedores gratuitos», algunos sin cuenta ni clave. Si se alcanza un límite gratuito, la app pasa a otro. En Config › Coach IA.",
              de: "Kostenloser KI-Coach: neuer Bereich „Kostenlose Anbieter“, einige ohne Konto und Schlüssel. Ist ein Gratis-Limit erreicht, wechselt die App zu einem anderen. Unter Einstellungen › KI-Coach.",
              it: "Coach IA gratuito: nuova sezione «Fornitori gratuiti», alcuni senza account né chiave. Se si raggiunge un limite gratuito, l'app passa a un altro. In Config › Coach IA.",
            },
          },
          {
            text: {
              en: "AI coach: lap times quoted in its answers are now links to their session, and your conversation is kept for each session while the app is open.",
              fr: "Coach IA : les temps au tour cités dans ses réponses sont maintenant des liens vers leur session, et ta conversation est gardée pour chaque session tant que l'app est ouverte.",
              es: "Coach IA: los tiempos por vuelta citados en sus respuestas son ahora enlaces a su sesión, y tu conversación se guarda para cada sesión mientras la app esté abierta.",
              de: "KI-Coach: Rundenzeiten in seinen Antworten sind jetzt Links zur jeweiligen Session, und dein Gespräch bleibt pro Session erhalten, solange die App offen ist.",
              it: "Coach IA: i tempi sul giro citati nelle sue risposte sono ora link alla loro sessione, e la tua conversazione viene conservata per ogni sessione finché l'app è aperta.",
            },
          },
          {
            featured: true,
            text: {
              en: "Questions to the engineer: new offline dictation, more accurate and much faster. Download it in Config › Race engineer.",
              fr: "Questions à l'ingénieur : nouvelle dictée hors ligne, plus précise et bien plus rapide. À télécharger dans Config › Ingénieur radio.",
              es: "Preguntas al ingeniero: nuevo dictado sin conexión, más preciso y mucho más rápido. Descárgalo en Config › Ingeniero de radio.",
              de: "Fragen an den Ingenieur: neues Offline-Diktat, genauer und deutlich schneller. Download unter Einstellungen › Renningenieur.",
              it: "Domande all'ingegnere: nuova dettatura offline, più precisa e molto più veloce. Scaricala in Config › Ingegnere radio.",
            },
          },
          {
            text: {
              en: "Puncture and lost wheel: the engineer now tells you which wheel is hit.",
              fr: "Crevaison et roue arrachée : l'ingénieur te dit maintenant quelle roue est touchée.",
              es: "Pinchazo y rueda perdida: el ingeniero ahora te dice qué rueda está afectada.",
              de: "Reifenschaden und verlorenes Rad: Der Ingenieur sagt dir jetzt, welches Rad betroffen ist.",
              it: "Foratura e ruota persa: l'ingegnere ora ti dice quale ruota è coinvolta.",
            },
          },
          {
            text: {
              en: "What's new after an update: on the first launch of a new version, a window sums up what changes. Setting in Config › Display.",
              fr: "Nouveautés après une mise à jour : au premier lancement d'une nouvelle version, une fenêtre résume ce qui change. Réglage dans Config › Affichage.",
              es: "Novedades tras una actualización: al abrir por primera vez una nueva versión, una ventana resume lo que cambia. Ajuste en Config › Visualización.",
              de: "Neuigkeiten nach einem Update: Beim ersten Start einer neuen Version fasst ein Fenster zusammen, was sich ändert. Abschaltbar unter Einstellungen › Anzeige.",
              it: "Novità dopo un aggiornamento: al primo avvio di una nuova versione, una finestra riassume cosa cambia. Impostazione in Config › Visualizzazione.",
            },
          },
          {
            featured: true,
            text: {
              en: "Debrief: new tab in the session details with your result, pit stops, pace, consistency and the points to work on.",
              fr: "Débrief : nouvel onglet dans le détail d'une session, avec ton résultat, tes arrêts, ton rythme, ta régularité et les points à travailler.",
              es: "Debrief: nueva pestaña en el detalle de una sesión con tu resultado, tus paradas, tu ritmo, tu regularidad y los puntos a mejorar.",
              de: "Debrief: neuer Tab in den Sitzungsdetails mit deinem Ergebnis, deinen Stopps, deiner Pace, deiner Konstanz und den Punkten, an denen du arbeiten solltest.",
              it: "Debrief: nuova scheda nel dettaglio di una sessione con il tuo risultato, le soste, il passo, la costanza e i punti su cui lavorare.",
            },
          },
          {
            featured: true,
            text: {
              en: "Race engineer: three new calls — a summary at the chequered flag, a reminder of your history on the track and your pace trend in races. Turn them off in Config › Race engineer.",
              fr: "Ingénieur de course : trois nouvelles annonces — bilan au drapeau à damier, rappel de ton historique sur le circuit et tendance de ton rythme en course. À couper dans Config › Ingénieur radio.",
              es: "Ingeniero de carrera: tres nuevos avisos — resumen en la bandera a cuadros, recordatorio de tu historial en el circuito y tendencia de tu ritmo en carrera. Se desactivan en Config › Ingeniero de radio.",
              de: "Renningenieur: drei neue Ansagen – Bilanz bei der Zielflagge, Rückblick auf deine Historie auf der Strecke und dein Pace-Trend im Rennen. Abschaltbar unter Einstellungen › Renningenieur.",
              it: "Ingegnere di pista: tre nuovi annunci — bilancio alla bandiera a scacchi, promemoria del tuo storico sul circuito e andamento del tuo passo in gara. Disattivabili in Config › Ingegnere radio.",
            },
          },
          {
            text: {
              en: "Voice AI coach: shorter, more reliable answers, checked before they are spoken. It asks you to repeat when it didn't catch you and knows the corner names.",
              fr: "Coach IA vocal : réponses plus courtes et plus fiables, vérifiées avant d'être dites. Il te fait répéter quand il a mal compris et connaît les noms des virages.",
              es: "Coach IA por voz: respuestas más cortas y fiables, comprobadas antes de decirse. Te pide repetir cuando no te ha entendido y conoce los nombres de las curvas.",
              de: "Sprach-KI-Coach: kürzere, zuverlässigere Antworten, die vor dem Sprechen geprüft werden. Er fragt nach, wenn er dich nicht verstanden hat, und kennt die Kurvennamen.",
              it: "Coach IA vocale: risposte più brevi e affidabili, verificate prima di essere dette. Ti chiede di ripetere quando non ha capito e conosce i nomi delle curve.",
            },
          },
          {
            text: {
              en: "AI Coach: its analyses and answers stay in your language instead of slipping into English.",
              fr: "Coach IA : ses analyses et ses réponses restent dans ta langue, sans glisser vers l'anglais.",
              es: "Coach IA: sus análisis y respuestas se mantienen en tu idioma, sin pasar al inglés.",
              de: "KI-Coach: Analysen und Antworten bleiben in deiner Sprache und rutschen nicht mehr ins Englische.",
              it: "Coach IA: analisi e risposte restano nella tua lingua, senza scivolare verso l'inglese.",
            },
          },
          {
            text: {
              en: "Race engineer: many more calls have several wordings, so they no longer repeat word for word.",
              fr: "Ingénieur de course : beaucoup plus d'annonces ont plusieurs formulations, pour ne plus se répéter mot pour mot.",
              es: "Ingeniero de carrera: muchos más avisos tienen varias formulaciones, para no repetirse palabra por palabra.",
              de: "Renningenieur: Viele weitere Ansagen haben mehrere Formulierungen und wiederholen sich nicht mehr Wort für Wort.",
              it: "Ingegnere di pista: molti altri annunci hanno più formulazioni, per non ripetersi parola per parola.",
            },
          },
          {
            text: {
              en: "Track limits: the session details show the estimated corner of each offence. The AI Coach knows it too.",
              fr: "Limites de piste : le détail de session indique le virage estimé de chaque infraction. Le Coach IA le sait aussi.",
              es: "Límites de pista: el detalle de la sesión indica la curva estimada de cada infracción. El Coach IA también lo sabe.",
              de: "Track Limits: Die Sitzungsdetails zeigen die geschätzte Kurve jedes Verstoßes. Auch der KI-Coach kennt sie.",
              it: "Limiti della pista: il dettaglio della sessione indica la curva stimata di ogni infrazione. Lo sa anche il Coach IA.",
            },
          },
          {
            text: {
              en: "AI Coach after a session: it analyses your fastest lap corner by corner when the game's telemetry was on, along with your incidents and your community rank.",
              fr: "Coach IA après une session : il analyse ton meilleur tour virage par virage si la télémétrie du jeu était activée, avec tes incidents et ton rang dans la communauté.",
              es: "Coach IA tras una sesión: analiza tu vuelta más rápida curva a curva si la telemetría del juego estaba activada, junto con tus incidentes y tu puesto en la comunidad.",
              de: "KI-Coach nach einer Sitzung: Er analysiert deine schnellste Runde Kurve für Kurve, wenn die Telemetrie des Spiels aktiv war, dazu deine Vorfälle und deinen Community-Rang.",
              it: "Coach IA dopo una sessione: analizza il tuo giro più veloce curva per curva se la telemetria del gioco era attiva, insieme ai tuoi incidenti e alla tua posizione nella community.",
            },
          },
          {
            featured: true,
            text: {
              en: "Race engineer: he calls the exact type and cause of your penalties, other messages from the game and your track-limit count.",
              fr: "Ingénieur de course : il annonce le type et la cause exacts de tes pénalités, d'autres messages du jeu et le décompte de tes limites de piste.",
              es: "Ingeniero de carrera: anuncia el tipo y la causa exactos de tus penalizaciones, otros mensajes del juego y la cuenta de tus límites de pista.",
              de: "Renningenieur: Er nennt Art und Grund deiner Strafen genau, weitere Meldungen des Spiels und den Stand deiner Track Limits.",
              it: "Ingegnere di pista: annuncia tipo e causa esatti delle tue penalità, altri messaggi del gioco e il conteggio dei tuoi limiti della pista.",
            },
          },
          {
            featured: true,
            text: {
              en: "Safety car: the engineer calls when it comes out, when it comes in, the restart, whether the pits are open and who to follow.",
              fr: "Voiture de sécurité : l'ingénieur annonce sa sortie, sa rentrée, la relance, l'état des stands et qui tu dois suivre.",
              es: "Coche de seguridad: el ingeniero anuncia su salida, su entrada, la relanzada, si los boxes están abiertos y a quién debes seguir.",
              de: "Safety-Car: Der Ingenieur sagt an, wann es rauskommt und reinfährt, den Restart, ob die Box offen ist und wem du folgen musst.",
              it: "Safety car: l'ingegnere annuncia l'ingresso, il rientro, la ripartenza, lo stato dei box e chi devi seguire.",
            },
          },
          {
            text: {
              en: "Pit stop by voice: ask the engineer for fuel, energy, tyres, repairs or to serve a penalty. Needs in-game writes enabled.",
              fr: "Arrêt au stand à la voix : demande à l'ingénieur le carburant, l'énergie, les pneus, les réparations ou de purger une pénalité. Nécessite les écritures dans le jeu activées.",
              es: "Parada en boxes por voz: pide al ingeniero combustible, energía, neumáticos, reparaciones o cumplir una penalización. Requiere activar la escritura en el juego.",
              de: "Boxenstopp per Sprache: Bitte den Ingenieur um Sprit, Energie, Reifen, Reparaturen oder das Absitzen einer Strafe. Erfordert aktivierte Schreibzugriffe im Spiel.",
              it: "Sosta ai box a voce: chiedi all'ingegnere carburante, energia, gomme, riparazioni o di scontare una penalità. Richiede le scritture nel gioco attivate.",
            },
          },
          {
            text: {
              en: "Race engineer: new calls about pressures, pit traffic, the last laps, lock-ups and crashes. Each can be turned off in Config › Race engineer › Race info.",
              fr: "Ingénieur de course : nouvelles annonces sur les pressions, le trafic aux stands, les derniers tours, les blocages et les chocs. Chacune se coupe dans Config › Ingénieur radio › Infos de course.",
              es: "Ingeniero de carrera: nuevos avisos sobre presiones, tráfico en boxes, últimas vueltas, bloqueos y golpes. Cada uno se desactiva en Config › Ingeniero de radio › Info de carrera.",
              de: "Renningenieur: neue Ansagen zu Reifendruck, Verkehr in der Box, den letzten Runden, Verbremsern und Unfällen. Einzeln abschaltbar unter Einstellungen › Renningenieur › Renninfos.",
              it: "Ingegnere di pista: nuovi annunci su pressioni, traffico ai box, ultimi giri, bloccaggi e urti. Ognuno si disattiva in Config › Ingegnere radio › Info di gara.",
            },
          },
          {
            text: {
              en: "Radio sound: choose the radio's audio output and optionally lower the game sound while the engineer speaks or you talk to him.",
              fr: "Son de la radio : choisis la sortie audio de la radio et, en option, baisse le son du jeu pendant que l'ingénieur parle ou que tu lui parles.",
              es: "Sonido de la radio: elige la salida de audio de la radio y, si quieres, baja el sonido del juego mientras el ingeniero habla o tú le hablas.",
              de: "Funk-Sound: Wähle die Audioausgabe des Funks und senke optional den Spielsound, während der Ingenieur spricht oder du mit ihm sprichst.",
              it: "Audio della radio: scegli l'uscita audio della radio e, se vuoi, abbassa il suono del gioco mentre l'ingegnere parla o gli parli tu.",
            },
          },
          {
            text: {
              en: "Overlays: new “Radio” widget with subtitles of the latest engineer and spotter calls, also available for OBS and VR.",
              fr: "Overlays : nouveau widget « Radio » qui sous-titre les dernières annonces de l'ingénieur et du spotter, aussi disponible pour OBS et la VR.",
              es: "Overlays: nuevo widget «Radio» con subtítulos de los últimos avisos del ingeniero y del spotter, también disponible para OBS y VR.",
              de: "Overlays: neues Widget „Radio“ mit Untertiteln der letzten Ansagen von Ingenieur und Spotter, auch für OBS und VR verfügbar.",
              it: "Overlays: nuovo widget «Radio» con i sottotitoli degli ultimi annunci dell'ingegnere e dello spotter, disponibile anche per OBS e VR.",
            },
          },
          {
            text: {
              en: "Wheel buttons: more actions to assign, such as muting the calls, repeat, volume or recording a voice note.",
              fr: "Boutons du volant : plus d'actions à assigner, comme couper les annonces, faire répéter, régler le volume ou enregistrer une note vocale.",
              es: "Botones del volante: más acciones asignables, como silenciar los avisos, repetir, ajustar el volumen o grabar una nota de voz.",
              de: "Lenkradtasten: mehr Aktionen zuweisbar, etwa Ansagen stummschalten, wiederholen, Lautstärke regeln oder eine Sprachnotiz aufnehmen.",
              it: "Pulsanti del volante: più azioni assegnabili, come silenziare gli annunci, far ripetere, regolare il volume o registrare una nota vocale.",
            },
          },
          {
            text: {
              en: "Voice notes per corner: record a short note in your own voice and hear it again as you approach that corner.",
              fr: "Notes vocales par virage : enregistre une courte note avec ta voix et réentends-la à l'approche du virage.",
              es: "Notas de voz por curva: graba una nota corta con tu voz y vuelve a oírla al acercarte a esa curva.",
              de: "Sprachnotizen pro Kurve: Nimm eine kurze Notiz mit deiner Stimme auf und höre sie wieder, wenn du dich der Kurve näherst.",
              it: "Note vocali per curva: registra una breve nota con la tua voce e riascoltala quando ti avvicini a quella curva.",
            },
          },
          {
            text: {
              en: "Radio questions: ask for your pressures, whether you have a penalty or where you will finish, and set a reminder.",
              fr: "Questions à la radio : demande tes pressions, si tu as une pénalité ou où tu vas finir, et programme un rappel.",
              es: "Preguntas por radio: pregunta tus presiones, si tienes una penalización o dónde vas a acabar, y programa un recordatorio.",
              de: "Fragen per Funk: Frag nach deinen Reifendrücken, ob du eine Strafe hast oder wo du ins Ziel kommst, und stell dir eine Erinnerung.",
              it: "Domande via radio: chiedi le tue pressioni, se hai una penalità o dove finirai, e imposta un promemoria.",
            },
          },
          {
            text: {
              en: "Radio: Sprint, Endurance and Online presets, fine spotter settings, official corner names in the coach and a coexist mode with another engineer app.",
              fr: "Radio : préréglages Sprint, Endurance et En ligne, réglages fins du spotter, noms officiels des virages dans le coach et mode cohabitation avec un autre logiciel d'ingénieur.",
              es: "Radio: preajustes Sprint, Resistencia y En línea, ajustes finos del spotter, nombres oficiales de las curvas en el coach y modo de convivencia con otra app de ingeniero.",
              de: "Funk: Presets Sprint, Langstrecke und Online, Feineinstellungen für den Spotter, offizielle Kurvennamen im Coach und ein Koexistenzmodus mit einer anderen Ingenieur-App.",
              it: "Radio: preset Sprint, Endurance e Online, regolazioni fini dello spotter, nomi ufficiali delle curve nel coach e modalità di convivenza con un'altra app di ingegnere.",
            },
          },
          {
            text: {
              en: "Diagnostics: one-click local bug report, nothing is sent, and recording of the game's live data. In Config › Maintenance.",
              fr: "Diagnostic : rapport de bug local en un clic, sans rien envoyer, et enregistrement des données live du jeu. Dans Config › Maintenance.",
              es: "Diagnóstico: informe de error local con un clic, sin enviar nada, y grabación de los datos en vivo del juego. En Config › Mantenimiento.",
              de: "Diagnose: lokaler Fehlerbericht mit einem Klick, ohne dass etwas gesendet wird, und Aufzeichnung der Live-Daten des Spiels. Unter Einstellungen › Wartung.",
              it: "Diagnostica: segnalazione di bug locale con un clic, senza inviare nulla, e registrazione dei dati live del gioco. In Config › Manutenzione.",
            },
          },
          {
            text: {
              en: "AI Coach video guides: new circuits and classes, including LMP3. The guide now follows the layout you drive.",
              fr: "Guides vidéo du Coach IA : nouveaux circuits et nouvelles classes, dont la LMP3. Le guide suit maintenant le tracé que tu roules.",
              es: "Guías en vídeo del Coach IA: nuevos circuitos y clases, incluida la LMP3. La guía ahora sigue el trazado en el que ruedas.",
              de: "Video-Guides des KI-Coachs: neue Strecken und Klassen, darunter LMP3. Der Guide folgt jetzt der Streckenvariante, die du fährst.",
              it: "Guide video del Coach IA: nuovi circuiti e nuove classi, tra cui la LMP3. La guida ora segue il tracciato che percorri.",
            },
          },
          {
            text: {
              en: "Radio effect: three new, dirtier profiles and a “Test” button to hear the chosen one.",
              fr: "Effet radio : trois nouveaux profils plus sales et un bouton « Tester » pour écouter le profil choisi.",
              es: "Efecto de radio: tres nuevos perfiles más sucios y un botón «Probar» para escuchar el perfil elegido.",
              de: "Funkeffekt: drei neue, rauere Profile und eine Schaltfläche „Testen“, um das gewählte Profil anzuhören.",
              it: "Effetto radio: tre nuovi profili più sporchi e un pulsante «Prova» per ascoltare il profilo scelto.",
            },
          },
          {
            text: {
              en: "Game launch: a “Launch LMU” button in the top bar starts Le Mans Ultimate through Steam. It turns green with “LMU running” when the game is already open.",
              fr: "Lancement du jeu : un bouton « Lancer LMU » dans la barre du haut lance Le Mans Ultimate par Steam. Il passe au vert, « LMU lancé », quand le jeu tourne déjà.",
              es: "Inicio del juego: un botón «Iniciar LMU» en la barra superior lanza Le Mans Ultimate desde Steam. Se pone verde, «LMU en marcha», cuando el juego ya está abierto.",
              de: "Spielstart: Eine Schaltfläche „LMU starten“ in der oberen Leiste startet Le Mans Ultimate über Steam. Sie wird grün („LMU läuft“), wenn das Spiel bereits läuft.",
              it: "Avvio del gioco: un pulsante «Avvia LMU» nella barra in alto avvia Le Mans Ultimate tramite Steam. Diventa verde, «LMU avviato», quando il gioco è già aperto.",
            },
          },
          {
            text: {
              en: "Overlays: a “VR” button at the top of the page gets your widgets ready for VR, with a short guide and an address to copy for each widget.",
              fr: "Overlays : un bouton « VR » en haut de la page prépare tes widgets pour la VR, avec un court guide et une adresse à copier pour chaque widget.",
              es: "Overlays: un botón «VR» en la parte superior de la página prepara tus widgets para VR, con una guía breve y una dirección para copiar en cada widget.",
              de: "Overlays: Eine Schaltfläche „VR“ oben auf der Seite bereitet deine Widgets für VR vor, mit kurzer Anleitung und einer Adresse zum Kopieren für jedes Widget.",
              it: "Overlays: un pulsante «VR» in cima alla pagina prepara i tuoi widget per la VR, con una breve guida e un indirizzo da copiare per ogni widget.",
            },
          },
          {
            text: {
              en: "Pit limiter: the engineer reminds you to switch it on when entering the pit lane and to turn it off if you rejoin the track with it on.",
              fr: "Limiteur des stands : l'ingénieur te rappelle de l'activer en entrant dans la voie des stands et de l'enlever si tu repars en piste avec.",
              es: "Limitador de boxes: el ingeniero te recuerda activarlo al entrar en la calle de boxes y quitarlo si vuelves a pista con él puesto.",
              de: "Boxenlimiter: Der Ingenieur erinnert dich, ihn bei der Einfahrt in die Boxengasse einzuschalten und ihn auszuschalten, wenn du mit ihm auf die Strecke zurückfährst.",
              it: "Limitatore dei box: l'ingegnere ti ricorda di attivarlo entrando in corsia box e di toglierlo se torni in pista con il limitatore inserito.",
            },
          },
          {
            text: {
              en: "Tablet race control: a button in the top bar of the Live page opens its settings directly.",
              fr: "Régie tablette : un bouton dans la barre du haut de la page Live ouvre directement ses réglages.",
              es: "Control de carrera en tableta: un botón en la barra superior de la página Live abre directamente sus ajustes.",
              de: "Tablet-Rennleitung: Eine Schaltfläche in der oberen Leiste der Live-Seite öffnet direkt ihre Einstellungen.",
              it: "Regia su tablet: un pulsante nella barra in alto della pagina Live apre direttamente le sue impostazioni.",
            },
          },
          {
            text: {
              en: "Overlay appearance: new Instrument style, fixed-width digits and an animation when you set a best, with a live preview. “Appearance” button on the Overlays page, off by default.",
              fr: "Apparence des overlays : nouveau style Instrument, police à chiffres fixes et animation lors d'un record, avec aperçu en direct. Bouton « Apparence » de la page Overlays, désactivé par défaut.",
              es: "Apariencia de los overlays: nuevo estilo Instrument, cifras de ancho fijo y animación al batir un récord, con vista previa en directo. Botón «Apariencia» de la página Overlays, desactivado por defecto.",
              de: "Overlay-Aussehen: neuer Stil Instrument, Ziffern mit fester Breite und eine Animation bei einer Bestzeit, mit Live-Vorschau. Schaltfläche „Aussehen“ auf der Overlays-Seite, standardmäßig aus.",
              it: "Aspetto degli overlay: nuovo stile Instrument, cifre a larghezza fissa e animazione quando fai un record, con anteprima dal vivo. Pulsante «Aspetto» della pagina Overlays, disattivato di default.",
            },
          },
          {
            featured: true,
            text: {
              en: "Overlays: each widget can open on its own with a transparent background, for VR, OBS or a second screen. Overlays page › Widgets by address, off by default.",
              fr: "Overlays : chaque widget peut s'ouvrir seul sur fond transparent, pour la VR, OBS ou un 2ᵉ écran. Page Overlays › Widgets par adresse, désactivé par défaut.",
              es: "Overlays: cada widget puede abrirse por separado con fondo transparente, para VR, OBS o una segunda pantalla. Página Overlays › Widgets por dirección, desactivado por defecto.",
              de: "Overlays: Jedes Widget lässt sich einzeln mit transparentem Hintergrund öffnen, für VR, OBS oder einen zweiten Bildschirm. Overlays-Seite › Widgets per Adresse, standardmäßig aus.",
              it: "Overlays: ogni widget può aprirsi da solo su sfondo trasparente, per VR, OBS o un secondo schermo. Pagina Overlays › Widget per indirizzo, disattivato di default.",
            },
          },
          {
            featured: true,
            text: {
              en: "Leaderboards: new optional tabs — Car index, Patch effect and Rival of the week. Off by default, enable them in Config › Display › Menu modules.",
              fr: "Classements : nouveaux onglets en option — Index voitures, Effet du patch et Rival de la semaine. Désactivés par défaut, à activer dans Config › Affichage › Modules du menu.",
              es: "Clasificaciones: nuevas pestañas opcionales — Índice de coches, Efecto del parche y Rival de la semana. Desactivadas por defecto, actívalas en Config › Visualización › Módulos del menú.",
              de: "Bestenlisten: neue optionale Tabs – Auto-Index, Patch-Effekt und Rivale der Woche. Standardmäßig aus, aktivierbar unter Einstellungen › Anzeige › Menümodule.",
              it: "Classifiche: nuove schede opzionali — Indice auto, Effetto della patch e Rivale della settimana. Disattivate di default, da attivare in Config › Visualizzazione › Moduli del menu.",
            },
          },
          {
            text: {
              en: "Opponent briefing: in Live › Standings, best lap, rank and level of the drivers who share their laps under their name. Config › Share, off by default.",
              fr: "Briefing adversaires : dans Live › Classement, meilleur tour, rang et niveau des pilotes qui partagent leurs tours sous leur nom. Config › Partager, désactivé par défaut.",
              es: "Briefing de rivales: en Live › Clasificación, mejor vuelta, puesto y nivel de los pilotos que comparten sus vueltas con su nombre. Config › Compartir, desactivado por defecto.",
              de: "Gegner-Briefing: unter Live › Rangliste Bestzeit, Rang und Niveau der Fahrer, die ihre Runden unter ihrem Namen teilen. Einstellungen › Teilen, standardmäßig aus.",
              it: "Briefing avversari: in Live › Classifica, miglior giro, posizione e livello dei piloti che condividono i giri con il proprio nome. Config › Condividi, disattivato di default.",
            },
          },
          {
            text: {
              en: "Engineer microphone: choose which mic listens to you instead of the Windows default, with a level meter to test it. In Config › Race engineer.",
              fr: "Micro de l'ingénieur : choisis le micro qui t'écoute au lieu de celui par défaut de Windows, avec un vumètre pour le tester. Dans Config › Ingénieur radio.",
              es: "Micrófono del ingeniero: elige el micro que te escucha en lugar del predeterminado de Windows, con un medidor de nivel para probarlo. En Config › Ingeniero de radio.",
              de: "Mikrofon des Ingenieurs: Wähle das Mikrofon, das dir zuhört, statt des Windows-Standards, mit Pegelanzeige zum Testen. Unter Einstellungen › Renningenieur.",
              it: "Microfono dell'ingegnere: scegli il microfono che ti ascolta invece di quello predefinito di Windows, con un indicatore di livello per provarlo. In Config › Ingegnere radio.",
            },
          },
          {
            text: {
              en: "Telemetry: “Weak spots of the lap” shows the corners where you lose the most time against the reference, and in which phase.",
              fr: "Télémétrie : « Points faibles du tour » montre les virages où tu perds le plus de temps face à la référence, et à quelle phase.",
              es: "Telemetría: «Puntos débiles de la vuelta» muestra las curvas donde más tiempo pierdes frente a la referencia y en qué fase.",
              de: "Telemetrie: „Schwachstellen der Runde“ zeigt die Kurven, in denen du gegenüber der Referenz am meisten Zeit verlierst, und in welcher Phase.",
              it: "Telemetria: «Punti deboli del giro» mostra le curve in cui perdi più tempo rispetto al riferimento e in quale fase.",
            },
          },
          {
            text: {
              en: "Analysis options: Consistency tab, “Comparable laps” badge, record callouts while driving and review marks set from the wheel. The first two are on by default, the other two are turned on in Config.",
              fr: "Options d'analyse : onglet Régularité, badge « Tours comparables », annonces de record au volant et repères de revue posés depuis le volant. Les deux premiers sont actifs par défaut, les deux autres s'activent dans la Config.",
              es: "Opciones de análisis: pestaña Regularidad, insignia «Vueltas comparables», avisos de récord al volante y marcas de revisión puestas desde el volante. Las dos primeras están activas por defecto, las otras dos se activan en Config.",
              de: "Analyse-Optionen: Tab Konstanz, Abzeichen „Vergleichbare Runden“, Rekordansagen beim Fahren und Markierungen zur Nachbesprechung per Lenkradtaste. Die ersten beiden sind standardmäßig an, die anderen beiden schaltest du in den Einstellungen ein.",
              it: "Opzioni di analisi: scheda Costanza, badge «Giri confrontabili», annunci di record alla guida e segnalibri di revisione messi dal volante. Le prime due sono attive di default, le altre due si attivano in Config.",
            },
          },
          {
            text: {
              en: "Your tools with LMU: SimHub, Crew Chief, OpenKneeboard, Ollama… launched automatically when LMU starts (Config › The game and me). PC check in Config › Maintenance.",
              fr: "Tes outils avec LMU : SimHub, Crew Chief, OpenKneeboard, Ollama… lancés automatiquement au démarrage de LMU (Config › Le jeu et moi). Diagnostic du PC dans Config › Maintenance.",
              es: "Tus programas con LMU: SimHub, Crew Chief, OpenKneeboard, Ollama… se abren automáticamente al iniciar LMU (Config › El juego y yo). Diagnóstico del PC en Config › Mantenimiento.",
              de: "Deine Tools mit LMU: SimHub, Crew Chief, OpenKneeboard, Ollama… starten automatisch mit LMU (Einstellungen › Das Spiel und ich). PC-Check unter Einstellungen › Wartung.",
              it: "I tuoi programmi con LMU: SimHub, Crew Chief, OpenKneeboard, Ollama… avviati automaticamente all'avvio di LMU (Config › Il gioco e io). Diagnostica del PC in Config › Manutenzione.",
            },
          },
          {
            featured: true,
            text: {
              en: "Tablet race control: follow your race on a tablet, phone or second screen on your local network, with ten layouts to choose from. Config › Tablet race control, off by default.",
              fr: "Régie tablette : suis ta course sur une tablette, un téléphone ou un 2ᵉ écran de ton réseau local, avec dix gabarits au choix. Config › Régie tablette, désactivée par défaut.",
              es: "Control de carrera en tableta: sigue tu carrera en una tableta, un móvil o una segunda pantalla de tu red local, con diez diseños a elegir. Config › Dirección en tableta, desactivado por defecto.",
              de: "Tablet-Rennleitung: Verfolge dein Rennen auf Tablet, Handy oder zweitem Bildschirm in deinem lokalen Netzwerk, mit zehn Layouts zur Wahl. Einstellungen › Rennleitung auf Tablet, standardmäßig aus.",
              it: "Regia su tablet: segui la tua gara su un tablet, un telefono o un secondo schermo della tua rete locale, con dieci layout a scelta. Config › Direzione gara su tablet, disattivata di default.",
            },
          },
          {
            text: {
              en: "Race engineer: rate his calls on the radio or after the session. Those rated useless come less often; safety calls are always said.",
              fr: "Ingénieur de course : note ses annonces à la radio ou après la session. Celles jugées inutiles se font plus rares ; les annonces de sécurité restent toujours dites.",
              es: "Ingeniero de carrera: valora sus avisos por radio o después de la sesión. Los que consideras inútiles llegan menos; los avisos de seguridad se dicen siempre.",
              de: "Renningenieur: Bewerte seine Ansagen per Funk oder nach der Sitzung. Als nutzlos bewertete kommen seltener; Sicherheitsansagen kommen immer.",
              it: "Ingegnere di pista: valuta i suoi annunci via radio o dopo la sessione. Quelli giudicati inutili arrivano meno spesso; gli annunci di sicurezza vengono sempre detti.",
            },
          },
          {
            text: {
              en: "Live map: new Speed, Delta and Duel layers to see where you gain or lose time, plus official turn numbers on many tracks.",
              fr: "Carte Live : nouvelles surcouches Vitesse, Écart et Duel pour voir où tu gagnes ou perds du temps, et numéros officiels des virages sur de nombreux circuits.",
              es: "Mapa Live: nuevas capas Velocidad, Delta y Duelo para ver dónde ganas o pierdes tiempo, y números oficiales de las curvas en muchos circuitos.",
              de: "Live-Karte: neue Ebenen Tempo, Delta und Duell zeigen, wo du Zeit gewinnst oder verlierst, dazu offizielle Kurvennummern auf vielen Strecken.",
              it: "Mappa Live: nuovi livelli Velocità, Delta e Duello per vedere dove guadagni o perdi tempo, e numeri ufficiali delle curve su molti circuiti.",
            },
          },
          {
            text: {
              en: "Strategy: optionally, the app can show and change the game's pit menu, and set the energy for your stop by itself. Experimental, off by default.",
              fr: "Stratégie : en option, l'app peut afficher et modifier le menu des stands du jeu, et régler seule l'énergie de ton arrêt. Expérimental, désactivé par défaut.",
              es: "Estrategia: de forma opcional, la app puede mostrar y modificar el menú de boxes del juego y ajustar sola la energía de tu parada. Experimental, desactivado por defecto.",
              de: "Strategie: Optional kann die App das Boxenmenü des Spiels anzeigen und ändern und die Energie für deinen Stopp selbst einstellen. Experimentell, standardmäßig aus.",
              it: "Strategia: in opzione, l'app può mostrare e modificare il menu dei box del gioco e regolare da sola l'energia della tua sosta. Sperimentale, disattivato di default.",
            },
          },
          {
            text: {
              en: "Engineer and spotter: merged into a single “Talk to the engineer” tab. New “Test the engineer”: type a question and hear the answer.",
              fr: "Ingénieur et spotter : réunis dans un seul onglet « Parler à l'ingénieur ». Nouveau « Tester l'ingénieur » : tape une question et écoute la réponse.",
              es: "Ingeniero y spotter: reunidos en una sola pestaña «Hablar con el ingeniero». Nuevo «Probar al ingeniero»: escribe una pregunta y escucha la respuesta.",
              de: "Ingenieur und Spotter: in einem einzigen Tab „Mit dem Ingenieur sprechen“ vereint. Neu „Ingenieur testen“: Tippe eine Frage ein und höre die Antwort.",
              it: "Ingegnere e spotter: riuniti in un'unica scheda «Parla con l'ingegnere». Nuovo «Prova l'ingegnere»: scrivi una domanda e ascolta la risposta.",
            },
          },
          {
            text: {
              en: "Incident map: the app records your contacts, track limits and offs, shows them on the Live map and lists each session's highlights in the Incidents tab.",
              fr: "Carte des incidents : l'app enregistre tes contacts, limites de piste et sorties, les montre sur la carte Live et liste les temps forts de chaque session dans l'onglet Incidents.",
              es: "Mapa de incidentes: la app registra tus contactos, límites de pista y salidas, los muestra en el mapa Live y lista los momentos clave de cada sesión en la pestaña Incidentes.",
              de: "Vorfallkarte: Die App zeichnet deine Kontakte, Track Limits und Ausritte auf, zeigt sie auf der Live-Karte und listet die Highlights jeder Sitzung im Tab Vorfälle.",
              it: "Mappa degli incidenti: l'app registra i tuoi contatti, limiti della pista e uscite, li mostra sulla mappa Live ed elenca i momenti salienti di ogni sessione nella scheda Incidenti.",
            },
          },
          {
            text: {
              en: "Online AI voice: give the engineer an AI voice with your own key; the local voice takes over without network. Beta, off by default, in Config › Race engineer.",
              fr: "Voix IA en ligne : donne à l'ingénieur une voix IA avec ta propre clé, la voix locale prenant le relais sans réseau. Bêta, désactivée par défaut, dans Config › Ingénieur radio.",
              es: "Voz IA en línea: da al ingeniero una voz IA con tu propia clave; la voz local toma el relevo sin red. Beta, desactivada por defecto, en Config › Ingeniero de radio.",
              de: "Online-KI-Stimme: Gib dem Ingenieur eine KI-Stimme mit deinem eigenen Schlüssel; ohne Netz übernimmt die lokale Stimme. Beta, standardmäßig aus, unter Einstellungen › Renningenieur.",
              it: "Voce IA online: dai all'ingegnere una voce IA con la tua chiave; senza rete subentra la voce locale. Beta, disattivata di default, in Config › Ingegnere radio.",
            },
          },
          {
            text: {
              en: "Profile: new Season section with the highlights of the period, your progress and a recurring issue when one stands out.",
              fr: "Profil : nouvelle section Saison avec les temps forts de la période, ta progression et un défaut récurrent quand il ressort.",
              es: "Perfil: nueva sección Temporada con los momentos destacados del periodo, tu progresión y un fallo recurrente cuando destaca.",
              de: "Profil: neuer Bereich Saison mit den Highlights des Zeitraums, deinem Fortschritt und einer wiederkehrenden Schwäche, wenn eine auffällt.",
              it: "Profilo: nuova sezione Stagione con i momenti salienti del periodo, i tuoi progressi e un difetto ricorrente quando emerge.",
            },
          },
          {
            text: {
              en: "Online AI voice: the “Prepare the voice” button generates the engineer's fixed phrases in advance so they play with no delay. The estimated cost is shown before anything is sent.",
              fr: "Voix IA en ligne : le bouton « Préparer la voix » génère d'avance les phrases fixes de l'ingénieur pour qu'elles partent sans délai. Le coût estimé s'affiche avant tout envoi.",
              es: "Voz IA en línea: el botón «Preparar la voz» genera por adelantado las frases fijas del ingeniero para que suenen sin retraso. El coste estimado se muestra antes de enviar nada.",
              de: "Online-KI-Stimme: Die Schaltfläche „Stimme vorbereiten“ erzeugt die festen Sätze des Ingenieurs im Voraus, damit sie ohne Verzögerung kommen. Die geschätzten Kosten siehst du vor dem Senden.",
              it: "Voce IA online: il pulsante «Prepara la voce» genera in anticipo le frasi fisse dell'ingegnere perché partano senza ritardo. Il costo stimato viene mostrato prima di inviare qualsiasi cosa.",
            },
          },
          {
            text: {
              en: "Online AI voice: calls with numbers, such as fuel or gaps, are now spoken by the AI voice too, with no delay.",
              fr: "Voix IA en ligne : les annonces chiffrées, comme le carburant ou les écarts, sont maintenant dites elles aussi par la voix IA, sans délai.",
              es: "Voz IA en línea: los avisos con cifras, como el combustible o las diferencias, ahora también los dice la voz IA, sin retraso.",
              de: "Online-KI-Stimme: Ansagen mit Zahlen, etwa zu Sprit oder Abständen, spricht jetzt ebenfalls die KI-Stimme, ohne Verzögerung.",
              it: "Voce IA online: anche gli annunci con numeri, come carburante o distacchi, ora vengono detti dalla voce IA, senza ritardo.",
            },
          },
          {
            text: {
              en: "Online AI voice: the new “Listening bench” lets you hear the engineer's phrases and shows which voice would say them in a race. In Config › Race engineer.",
              fr: "Voix IA en ligne : le nouveau « Banc d'écoute » te fait écouter les phrases de l'ingénieur et montre quelle voix les dirait en course. Dans Config › Ingénieur radio.",
              es: "Voz IA en línea: el nuevo «Banco de escucha» te deja oír las frases del ingeniero y muestra qué voz las diría en carrera. En Config › Ingeniero de radio.",
              de: "Online-KI-Stimme: Im neuen „Hörtest“ hörst du die Sätze des Ingenieurs und siehst, welche Stimme sie im Rennen sprechen würde. Unter Einstellungen › Renningenieur.",
              it: "Voce IA online: il nuovo «Banco d'ascolto» ti fa ascoltare le frasi dell'ingegnere e mostra quale voce le direbbe in gara. In Config › Ingegnere radio.",
            },
          },
          {
            text: {
              en: "Setups: new “Assistant” tab. Describe what the car does and it suggests the settings to try, then creates a new version of the setup without touching the original.",
              fr: "Setups : nouvel onglet « Assistant ». Décris ce que fait la voiture, il propose les réglages à essayer et crée une nouvelle version du setup sans toucher à l'original.",
              es: "Setups: nueva pestaña «Asistente». Describe cómo se comporta el coche y te propone los ajustes a probar; crea una nueva versión del setup sin tocar el original.",
              de: "Setups: neuer Tab „Assistent“. Beschreibe, was das Auto macht, und er schlägt Einstellungen zum Ausprobieren vor und legt eine neue Version des Setups an, ohne das Original zu ändern.",
              it: "Setups: nuova scheda «Assistente». Descrivi cosa fa l'auto: ti propone le regolazioni da provare e crea una nuova versione del setup senza toccare l'originale.",
            },
          },
          {
            text: {
              en: "Strategy: new page to prepare your race, with a practice programme that ticks itself off as you drive and a stint sheet for endurance.",
              fr: "Stratégie : nouvelle page pour préparer ta course, avec un programme d'essais qui se coche tout seul en roulant et une feuille de relais pour l'endurance.",
              es: "Estrategia: nueva página para preparar tu carrera, con un programa de pruebas que se marca solo mientras ruedas y una hoja de stints para la resistencia.",
              de: "Strategie: neue Seite zur Rennvorbereitung, mit einem Testprogramm, das sich beim Fahren von selbst abhakt, und einem Stint-Plan für Langstreckenrennen.",
              it: "Strategia: nuova pagina per preparare la gara, con un programma di prove che si spunta da solo mentre guidi e un foglio degli stint per l'endurance.",
            },
          },
          {
            text: {
              en: "Tyre calls: ask “which tyres to change?” and the engineer tells you which ones won't last the next stint. He also tells you when to go to wets or back to slicks.",
              fr: "Conseils pneus : demande « quels pneus changer ? » et l'ingénieur te dit lesquels ne tiendront pas le prochain relais. Il t'annonce aussi quand passer en pneus pluie ou revenir en slicks.",
              es: "Consejos de neumáticos: pregunta «¿qué neumáticos cambio?» y el ingeniero te dice cuáles no aguantarán el próximo stint. También te avisa cuándo poner lluvia o volver a slicks.",
              de: "Reifentipps: Frag „Welche Reifen wechseln?“ und der Ingenieur sagt dir, welche den nächsten Stint nicht überstehen. Er meldet auch, wann Regenreifen oder wieder Slicks dran sind.",
              it: "Consigli gomme: chiedi «quali gomme cambiare?» e l'ingegnere ti dice quali non reggeranno il prossimo stint. Ti avvisa anche quando passare alle rain o tornare alle slick.",
            },
          },
          {
            text: {
              en: "Rival pit stops: the engineer tracks the whole field's stops and tells you when your class leader pits. Ask him “when does the leader pit?”.",
              fr: "Arrêts des rivaux : l'ingénieur suit les arrêts de tout le plateau et t'annonce quand le leader de ta classe rentre. Demande-lui « quand s'arrête le leader ? ».",
              es: "Paradas de los rivales: el ingeniero sigue las paradas de toda la parrilla y te avisa cuando entra el líder de tu clase. Pregúntale «¿cuándo para el líder?».",
              de: "Boxenstopps der Gegner: Der Ingenieur verfolgt die Stopps des ganzen Feldes und meldet, wenn der Führende deiner Klasse an die Box kommt. Frag ihn „Wann stoppt der Führende?“.",
              it: "Soste dei rivali: l'ingegnere segue le soste di tutto lo schieramento e ti avvisa quando rientra il leader della tua classe. Chiedigli «quando si ferma il leader?».",
            },
          },
          {
            featured: true,
            text: {
              en: "Game data: the engineer, the strategy and the AI Coach now use LMU's weather forecast and fuel estimate. A “Game API” dot on the Live page shows whether the game answers.",
              fr: "Données du jeu : l'ingénieur, la stratégie et le Coach IA utilisent la météo prévue et l'estimation de carburant de LMU. Un point « API du jeu » sur la page Live montre si le jeu répond.",
              es: "Datos del juego: el ingeniero, la estrategia y el Coach IA usan la previsión del tiempo y la estimación de combustible de LMU. Un punto «API del juego» en la página Live indica si el juego responde.",
              de: "Spieldaten: Ingenieur, Strategie und KI-Coach nutzen jetzt die Wettervorhersage und die Spritschätzung von LMU. Ein Punkt „Spiel-API“ auf der Live-Seite zeigt, ob das Spiel antwortet.",
              it: "Dati del gioco: l'ingegnere, la strategia e il Coach IA usano le previsioni meteo e la stima del carburante di LMU. Un punto «API del gioco» nella pagina Live mostra se il gioco risponde.",
            },
          },
          {
            text: {
              en: "Brake pads: the engineer warns you as they wear and answers “brake pads?”. He also details suspension and aero damage.",
              fr: "Plaquettes de frein : l'ingénieur te prévient quand elles s'usent et répond à « plaquettes ? ». Il détaille aussi les dégâts de suspension et d'aéro.",
              es: "Pastillas de freno: el ingeniero te avisa cuando se desgastan y responde a «¿pastillas?». También detalla los daños de suspensión y de aerodinámica.",
              de: "Bremsbeläge: Der Ingenieur warnt dich bei Verschleiß und antwortet auf „Bremsbeläge?“. Außerdem nennt er Schäden an Aufhängung und Aerodynamik genauer.",
              it: "Pastiglie dei freni: l'ingegnere ti avvisa quando si consumano e risponde a «pastiglie?». Dettaglia anche i danni a sospensioni e aerodinamica.",
            },
          },
          {
            text: {
              en: "Pit exit: the “where will I rejoin?” estimate now follows what you selected in the game's pit menu instead of repeating the previous stop.",
              fr: "Sortie des stands : l'estimation de « où je ressors ? » suit ce que tu as choisi dans le menu des stands du jeu, au lieu de répéter l'arrêt précédent.",
              es: "Salida de boxes: la estimación de «¿dónde salgo?» sigue lo que has elegido en el menú de boxes del juego, en lugar de repetir la parada anterior.",
              de: "Boxenausfahrt: Die Schätzung zu „Wo komme ich wieder raus?“ richtet sich jetzt nach deiner Auswahl im Boxenmenü des Spiels, statt den letzten Stopp zu wiederholen.",
              it: "Uscita dai box: la stima di «dove rientro?» segue ciò che hai scelto nel menu box del gioco, invece di ripetere la sosta precedente.",
            },
          },
          {
            text: {
              en: "AI Coach: it gets more data from the game and knows the range of every setting on your car, so it never suggests a click outside the limits.",
              fr: "Coach IA : il reçoit plus de données du jeu et connaît la plage de chaque réglage de ta voiture, pour ne jamais proposer un cran hors limites.",
              es: "Coach IA: recibe más datos del juego y conoce el rango de cada ajuste de tu coche, para no proponer nunca un clic fuera de los límites.",
              de: "KI-Coach: Er bekommt mehr Daten aus dem Spiel und kennt den Bereich jeder Einstellung deines Autos, damit er nie einen Klick außerhalb der Grenzen vorschlägt.",
              it: "Coach IA: riceve più dati dal gioco e conosce l'intervallo di ogni regolazione della tua auto, così non propone mai un clic fuori dai limiti.",
            },
          },
          {
            text: {
              en: "Voices: two new, clearer voices to download, in Italian and Spanish. Pick them in Config › Race engineer.",
              fr: "Voix : deux nouvelles voix plus claires à télécharger, en italien et en espagnol. Choisis-les dans Config › Ingénieur radio.",
              es: "Voces: dos nuevas voces más claras para descargar, en italiano y en español. Elígelas en Config › Ingeniero de radio.",
              de: "Stimmen: zwei neue, klarere Stimmen zum Herunterladen, auf Italienisch und Spanisch. Wähle sie unter Einstellungen › Renningenieur.",
              it: "Voci: due nuove voci più chiare da scaricare, in italiano e in spagnolo. Sceglile in Config › Ingegnere radio.",
            },
          },
          {
            text: {
              en: "Push-to-talk: you can now talk to the engineer with a button on your wheel, even while the game is in front. Set it in Config › Race engineer.",
              fr: "Push-to-talk : tu peux maintenant parler à l'ingénieur avec un bouton de ton volant, même quand le jeu est au premier plan. À régler dans Config › Ingénieur radio.",
              es: "Push-to-talk: ya puedes hablar con el ingeniero con un botón de tu volante, incluso con el juego en primer plano. Se configura en Config › Ingeniero de radio.",
              de: "Push-to-talk: Du kannst jetzt per Lenkradtaste mit dem Ingenieur sprechen, auch wenn das Spiel im Vordergrund ist. Einzurichten unter Einstellungen › Renningenieur.",
              it: "Push-to-talk: ora puoi parlare con l'ingegnere con un pulsante del volante, anche con il gioco in primo piano. Si imposta in Config › Ingegnere radio.",
            },
          },
          {
            text: {
              en: "Microphone: your first word is no longer cut off when you press to talk. Nothing is recorded outside a press.",
              fr: "Micro : ton premier mot n'est plus coupé quand tu appuies pour parler. Rien n'est enregistré en dehors de l'appui.",
              es: "Micrófono: tu primera palabra ya no se corta al pulsar para hablar. No se graba nada fuera de la pulsación.",
              de: "Mikrofon: Dein erstes Wort wird beim Drücken der Sprechtaste nicht mehr abgeschnitten. Außerhalb des Tastendrucks wird nichts aufgenommen.",
              it: "Microfono: la tua prima parola non viene più tagliata quando premi per parlare. Nulla viene registrato al di fuori della pressione.",
            },
          },
          {
            text: {
              en: "Wake word: talk to the engineer hands-free by saying “Engineer…”. Beta, off by default; change the word in Config › Race engineer.",
              fr: "Mot déclencheur : parle à l'ingénieur sans rien toucher, en disant « Ingénieur… ». En bêta, désactivé par défaut ; le mot se change dans Config › Ingénieur radio.",
              es: "Palabra de activación: habla con el ingeniero sin tocar nada, diciendo «Ingeniero…». En beta, desactivada por defecto; la palabra se cambia en Config › Ingeniero de radio.",
              de: "Aktivierungswort: Sprich mit dem Ingenieur, ohne etwas zu drücken, indem du „Ingenieur …“ sagst. Beta, standardmäßig aus; das Wort änderst du unter Einstellungen › Renningenieur.",
              it: "Parola di attivazione: parla con l'ingegnere senza toccare nulla, dicendo «Ingegnere…». In beta, disattivata di default; la parola si cambia in Config › Ingegnere radio.",
            },
          },
          {
            text: {
              en: "Race engineer: new “Talk to the engineer” key, no AI needed. Say “just the essentials” or “we're fighting” to set the radio, or ask “where am I losing time?”.",
              fr: "Ingénieur de course : nouvelle touche « Parler à l'ingénieur », sans IA à configurer. Dis-lui « juste l'essentiel » ou « on se bat » pour régler la radio, ou demande « où je perds du temps ? ».",
              es: "Ingeniero de carrera: nueva tecla «Hablar con el ingeniero», sin IA que configurar. Dile «solo lo esencial» o «estamos luchando» para ajustar la radio, o pregunta «¿dónde pierdo tiempo?».",
              de: "Renningenieur: neue Taste „Mit dem Ingenieur sprechen“, ganz ohne KI. Sag „nur das Wichtigste“ oder „wir kämpfen“, um den Funk einzustellen, oder frag „Wo verliere ich Zeit?“.",
              it: "Ingegnere di pista: nuovo tasto «Parla con l'ingegnere», senza IA da configurare. Digli «solo l'essenziale» o «stiamo lottando» per regolare la radio, o chiedi «dove perdo tempo?».",
            },
          },
          {
            text: {
              en: "Spotter: the engineer calls “car left”, “car right”, “three wide”, “clear”. Beta, off by default, in Config › Race engineer › Race info.",
              fr: "Spotter : l'ingénieur annonce « voiture à gauche », « à droite », « trois de front », « libre ». En bêta, désactivé par défaut, dans Config › Ingénieur radio › Infos de course.",
              es: "Spotter: el ingeniero avisa «coche a la izquierda», «a la derecha», «tres en paralelo», «libre». En beta, desactivado por defecto, en Config › Ingeniero de radio › Info de carrera.",
              de: "Spotter: Der Ingenieur meldet „Auto links“, „Auto rechts“, „drei nebeneinander“, „frei“. Beta, standardmäßig aus, unter Einstellungen › Renningenieur › Renninfos.",
              it: "Spotter: l'ingegnere annuncia «auto a sinistra», «a destra», «tre affiancati», «libero». In beta, disattivato di default, in Config › Ingegnere radio › Info di gara.",
            },
          },
          {
            text: {
              en: "Your first name on the radio: the engineer can use your first name now and then, at key moments. Enter it in Config › Race engineer › Race info.",
              fr: "Ton prénom à la radio : l'ingénieur peut t'appeler par ton prénom, de temps en temps, aux moments forts. À saisir dans Config › Ingénieur radio › Infos de course.",
              es: "Tu nombre en la radio: el ingeniero puede llamarte por tu nombre de vez en cuando, en los momentos clave. Escríbelo en Config › Ingeniero de radio › Info de carrera.",
              de: "Dein Vorname im Funk: Der Ingenieur kann dich ab und zu, in wichtigen Momenten, beim Vornamen nennen. Einzutragen unter Einstellungen › Renningenieur › Renninfos.",
              it: "Il tuo nome alla radio: l'ingegnere può chiamarti per nome ogni tanto, nei momenti chiave. Inseriscilo in Config › Ingegnere radio › Info di gara.",
            },
          },
          {
            text: {
              en: "Class positions: in multi-class sessions, the engineer gives your position in your class instead of overall. Setting in Config › Race engineer › Race info.",
              fr: "Positions dans la classe : en multiclasse, l'ingénieur annonce ta place dans ta classe plutôt qu'au général. Réglage dans Config › Ingénieur radio › Infos de course.",
              es: "Posiciones en la clase: en multiclase, el ingeniero anuncia tu puesto en tu clase en lugar del general. Ajuste en Config › Ingeniero de radio › Info de carrera.",
              de: "Klassenpositionen: In Multiclass-Sessions nennt der Ingenieur deine Position in deiner Klasse statt im Gesamtklassement. Zu finden unter Einstellungen › Renningenieur › Renninfos.",
              it: "Posizioni di classe: nelle sessioni multiclasse l'ingegnere annuncia la tua posizione nella tua classe invece di quella assoluta. Opzione in Config › Ingegnere radio › Info di gara.",
            },
          },
          {
            text: {
              en: "Leaderboards: the “Compare” button puts you side by side with another driver and shows, sector by sector, where you lose time.",
              fr: "Classements : le bouton « Comparer » te met face à un autre pilote et montre, secteur par secteur, où tu perds du temps.",
              es: "Clasificaciones: el botón «Comparar» te pone frente a otro piloto y muestra, sector a sector, dónde pierdes tiempo.",
              de: "Bestenlisten: Die Schaltfläche „Vergleichen“ stellt dich einem anderen Fahrer gegenüber und zeigt Sektor für Sektor, wo du Zeit verlierst.",
              it: "Classifiche: il pulsante «Confronta» ti mette a confronto con un altro pilota e mostra, settore per settore, dove perdi tempo.",
            },
          },
          {
            text: {
              en: "Launch animation: a short intro plays when the app starts. Click or press Esc to skip it; turn it off in Config › Display.",
              fr: "Animation au lancement : une courte intro se joue au démarrage de l'app. Un clic ou Échap la passe ; elle se désactive dans Config › Affichage.",
              es: "Animación de inicio: una breve intro se reproduce al abrir la app. Un clic o Esc la salta; se desactiva en Config › Visualización.",
              de: "Startanimation: Beim Start der App läuft ein kurzes Intro. Ein Klick oder Esc überspringt es; abschalten kannst du es unter Einstellungen › Anzeige.",
              it: "Animazione all'avvio: una breve intro parte all'apertura dell'app. Un clic o Esc la salta; si disattiva in Config › Visualizzazione.",
            },
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            featured: true,
            text: {
              en: "Settings, reorganised: an overview of what's set, a search box, and 9 clear menus (The game and me, Race engineer, AI Coach (beta), Display, Setups, Tablet race control, Share, Maintenance, Credits). Pit loss and fuel reserve are no longer settings: the app works them out. Each option fits on one line; its explanation shows when you hover the ?. Long lists are folded into one line, opened with “Edit”.",
              fr: "Configuration réorganisée : une vue d'ensemble de ce qui est réglé, une recherche, et 9 menus clairs (Le jeu et moi, Ingénieur radio, Coach IA (beta), Affichage, Setups, Régie tablette, Partager, Maintenance, Crédits). La perte au stand et la réserve carburant ne sont plus des réglages : l'app s'en occupe. Chaque option tient sur une ligne, son explication au survol du « ? ». Les longues listes sont repliées en une ligne, à ouvrir avec « Modifier ».",
              es: "Configuración reorganizada: un resumen de lo configurado, un buscador y 9 menús claros (El juego y yo, Ingeniero de radio, Coach IA (beta), Visualización, Setups, Dirección en tableta, Compartir, Mantenimiento, Créditos). La pérdida en boxes y la reserva de combustible ya no son ajustes: la app se encarga. Cada opción cabe en una línea; su explicación aparece al pasar por el ?. Las listas largas se pliegan en una línea, que se abre con «Editar».",
              de: "Einstellungen neu geordnet: eine Übersicht des Eingestellten, eine Suche und 9 klare Menüs (Das Spiel und ich, Renningenieur, KI-Coach (beta), Anzeige, Setups, Rennleitung auf Tablet, Teilen, Wartung, Credits). Boxenverlust und Kraftstoffreserve sind keine Einstellungen mehr: die App kümmert sich darum. Jede Option passt in eine Zeile, ihre Erklärung erscheint beim Überfahren des ?. Lange Listen sind zu einer Zeile eingeklappt, „Ändern“ öffnet sie.",
              it: "Configurazione riorganizzata: una panoramica di ciò che è impostato, una ricerca e 9 menu chiari (Il gioco e io, Ingegnere radio, Coach IA (beta), Visualizzazione, Setup, Direzione gara su tablet, Condividi, Manutenzione, Crediti). Perdita ai box e riserva di carburante non sono più impostazioni: ci pensa l'app. Ogni opzione sta su una riga, la spiegazione appare passando sul ?. Gli elenchi lunghi sono ridotti a una riga, da aprire con «Modifica».",
            },
          },
          {
            en: "AI Coach: video guides updated (new Le Mans GT3 guide, Fuji Hypercar and Bahrain Paddock LMP3 added) and free AI list refreshed. Ollama Cloud no longer has a free plan and moves to the regular providers.",
            fr: "Coach IA : guides vidéo mis à jour (nouveau guide Le Mans GT3, Fuji Hypercar et Bahrain Paddock LMP3 ajoutés) et liste des IA gratuites actualisée. Ollama Cloud n'a plus d'offre gratuite et rejoint les fournisseurs classiques.",
            es: "Coach IA: guías de vídeo actualizadas (nueva guía de Le Mans GT3, Fuji Hypercar y Bahrain Paddock LMP3 añadidas) y lista de IA gratuitas renovada. Ollama Cloud ya no tiene plan gratuito y pasa a los proveedores clásicos.",
            de: "KI-Coach: Video-Guides aktualisiert (neuer Guide für Le Mans GT3, Fuji Hypercar und Bahrain Paddock LMP3 ergänzt) und Liste der kostenlosen KIs aufgefrischt. Ollama Cloud hat kein Gratisangebot mehr und steht jetzt bei den klassischen Anbietern.",
            it: "Coach IA: guide video aggiornate (nuova guida Le Mans GT3, aggiunte Fuji Hypercar e Bahrain Paddock LMP3) ed elenco delle IA gratuite rinnovato. Ollama Cloud non ha più un piano gratuito e passa tra i fornitori classici.",
          },
          {
            text: {
              en: "Race info: in Custom mode, the list of announcements sits right under the choice, with a ▶ button to hear an example of each active one.",
              fr: "Infos de course : en Personnalisé, la liste des annonces est juste sous le choix, avec un bouton ▶ pour écouter un exemple de chaque annonce activée.",
              es: "Info de carrera: en Personalizado, la lista de anuncios está justo debajo de la elección, con un botón ▶ para escuchar un ejemplo de cada anuncio activo.",
              de: "Renninfos: Bei „Eigene“ steht die Ansagenliste direkt unter der Auswahl, mit einer ▶-Taste, um ein Beispiel jeder aktiven Ansage zu hören.",
              it: "Info di gara: in Personalizzato, l'elenco degli annunci è subito sotto la scelta, con un pulsante ▶ per ascoltare un esempio di ogni annuncio attivo.",
            },
          },
          {
            text: {
              en: "AI Coach: a short guide opens when you turn it on (also via “How does it work?”). “Test the AI” now works without the online voice: the answer is read by your engineer's voice.",
              fr: "Coach IA : un petit guide s'ouvre quand on l'active (et via « Comment ça marche ? »). « Tester l'IA » marche aussi sans la voix en ligne : la réponse est lue par la voix de ton ingénieur.",
              es: "Coach IA: una pequeña guía se abre al activarlo (y con «¿Cómo funciona?»). «Probar la IA» funciona también sin la voz en línea: la respuesta la lee la voz de tu ingeniero.",
              de: "KI-Coach: Beim Einschalten öffnet sich eine kurze Anleitung (auch über „Wie funktioniert das?“). „KI testen“ geht jetzt auch ohne Online-Stimme: die Antwort liest die Stimme deines Ingenieurs.",
              it: "Coach IA: una breve guida si apre quando lo attivi (anche con «Come funziona?»). «Prova l'IA» funziona anche senza la voce online: la risposta è letta dalla voce del tuo ingegnere.",
            },
          },
          {
            text: {
              en: "Settings overview: the essentials at a glance, as cards with an on/off switch for the race engineer, AI Coach, tablet race control and launching your tools with LMU. Tablet race control is now on by default.",
              fr: "Vue d'ensemble de la configuration : l'essentiel d'un coup d'œil, en cartes avec un interrupteur pour l'ingénieur radio, le Coach IA, la régie tablette et le lancement de tes outils avec LMU. La régie tablette est activée par défaut.",
              es: "Resumen de la configuración: lo esencial de un vistazo en tarjetas con un interruptor para el ingeniero de radio, el Coach IA, la dirección en tableta y abrir tus programas con LMU. La dirección en tableta está activada por defecto.",
              de: "Einstellungsübersicht: das Wichtigste auf einen Blick, als Karten mit Schalter für Renningenieur, KI-Coach, Tablet-Regie und das Starten deiner Tools mit LMU. Die Tablet-Regie ist jetzt standardmäßig an.",
              it: "Panoramica della configurazione: l'essenziale a colpo d'occhio, in schede con un interruttore per l'ingegnere radio, il Coach IA, la regia su tablet e l'avvio dei tuoi programmi con LMU. La regia su tablet è attiva di default.",
            },
          },
          {
            text: {
              en: "Race engineer settings, step by step: the voice, the backup voice, the sound, race info, driving tips, talking to him. One step open at a time; a guide explains the engineer when you turn him on. The three voices have names: Derek (natural), Henri (computer), Allan (online).",
              fr: "Réglages de l'ingénieur radio pas à pas : la voix, la voix de secours, le son, les infos de course, les conseils de pilotage, lui parler. Une étape ouverte à la fois ; un guide explique l'ingénieur quand on l'active. Les trois voix ont un prénom : Derek (naturelle), Henri (ordinateur), Allan (en ligne).",
              es: "Ajustes del ingeniero de radio paso a paso: la voz, la voz de reserva, el sonido, la info de carrera, los consejos de pilotaje, hablarle. Un paso abierto cada vez; una guía explica el ingeniero al activarlo. Las tres voces tienen nombre: Derek (natural), Henri (ordenador), Allan (en línea).",
              de: "Renningenieur-Einstellungen Schritt für Schritt: Stimme, Ersatzstimme, Klang, Renninfos, Fahrtipps, mit ihm sprechen. Immer ein Schritt offen; beim Einschalten erklärt eine Anleitung den Ingenieur. Die drei Stimmen haben Namen: Derek (natürlich), Henri (Computer), Allan (online).",
              it: "Impostazioni dell'ingegnere radio passo passo: la voce, la voce di riserva, il suono, le info di gara, i consigli di guida, parlargli. Un passo aperto alla volta; una guida spiega l'ingegnere quando lo attivi. Le tre voci hanno un nome: Derek (naturale), Henri (computer), Allan (online).",
            },
          },
          {
            text: {
              en: "Online voice: a message explains why to prepare the voice before driving (phrases spoken right away in the race).",
              fr: "Voix en ligne : un message explique pourquoi préparer la voix avant de rouler (phrases dites tout de suite en course).",
              es: "Voz en línea: un mensaje explica por qué preparar la voz antes de rodar (frases dichas al instante en carrera).",
              de: "Online-Stimme: Ein Hinweis erklärt, warum du die Stimme vor der Fahrt vorbereitest (Sätze kommen im Rennen sofort).",
              it: "Voce online: un messaggio spiega perché preparare la voce prima di guidare (frasi dette subito in gara).",
            },
          },
          {
            text: {
              en: "Voice: pick your engineer's voice in one click among three cards (natural, computer, online). The same cards choose how many driving tips you get.",
              fr: "Voix : choisis la voix de ton ingénieur en un clic parmi trois cartes (naturelle, ordinateur, en ligne). Les mêmes cartes choisissent le nombre de conseils de pilotage.",
              es: "Voz: elige la voz de tu ingeniero con un clic entre tres tarjetas (natural, ordenador, en línea). Las mismas tarjetas eligen cuántos consejos de pilotaje recibes.",
              de: "Stimme: Wähle die Stimme deines Ingenieurs mit einem Klick aus drei Karten (natürlich, Computer, online). Dieselben Karten wählen, wie viele Fahrtipps du bekommst.",
              it: "Voce: scegli la voce del tuo ingegnere con un clic tra tre schede (naturale, computer, online). Le stesse schede scelgono quanti consigli di guida ricevi.",
            },
          },
          {
            text: {
              en: "Announcements: the new Auto mode adapts what the engineer says to each session (short race, over an hour, or online). Custom keeps your own choices.",
              fr: "Annonces : le nouveau mode Auto adapte ce que dit l'ingénieur à chaque séance (course courte, plus d'une heure ou en ligne). Personnalisé garde tes propres choix.",
              es: "Anuncios: el nuevo modo Auto adapta lo que dice el ingeniero a cada sesión (carrera corta, más de una hora o en línea). Personalizado mantiene tus propias elecciones.",
              de: "Ansagen: Der neue Auto-Modus passt an, was der Ingenieur sagt, je nach Sitzung (kurzes Rennen, über eine Stunde oder online). Benutzerdefiniert behält deine eigene Auswahl.",
              it: "Annunci: la nuova modalità Auto adatta ciò che dice l'ingegnere a ogni sessione (gara corta, oltre un'ora o online). Personalizzato mantiene le tue scelte.",
            },
          },
          {
            text: {
              en: "Settings: hover an option's title (small ?) to see what it does.",
              fr: "Configuration : survole le titre d'une option (petit ?) pour voir à quoi elle sert.",
              es: "Configuración: pasa el ratón por el título de una opción (pequeño ?) para ver para qué sirve.",
              de: "Einstellungen: Fahre über den Titel einer Option (kleines ?), um zu sehen, wofür sie ist.",
              it: "Configurazione: passa sul titolo di un'opzione (piccolo ?) per vedere a cosa serve.",
            },
          },
          {
            text: {
              en: "Settings: plainer names (driver levels, new sessions, weak corners…).",
              fr: "Configuration : noms plus clairs (niveaux des pilotes, nouvelles sessions, virages faibles…).",
              es: "Configuración: nombres más claros (niveles de pilotos, sesiones nuevas, curvas débiles…).",
              de: "Einstellungen: klarere Namen (Fahrerniveaus, neue Sitzungen, schwache Kurven …).",
              it: "Configurazione: nomi più chiari (livelli dei piloti, nuove sessioni, curve deboli…).",
            },
          },
          {
            text: {
              en: "Help: clearer window, with shortcuts grouped by feature and shown as keys. Each requirement opens its settings screen in one click.",
              fr: "Aide : fenêtre plus lisible, avec les raccourcis regroupés par fonction et dessinés en touches. Chaque prérequis ouvre son écran de réglage en un clic.",
              es: "Ayuda: ventana más clara, con los atajos agrupados por función y dibujados como teclas. Cada requisito abre su pantalla de ajustes con un clic.",
              de: "Hilfe: übersichtlicheres Fenster, mit nach Funktion gruppierten Tastenkürzeln, als Tasten dargestellt. Jede Voraussetzung öffnet ihre Einstellungen mit einem Klick.",
              it: "Aiuto: finestra più leggibile, con le scorciatoie raggruppate per funzione e disegnate come tasti. Ogni requisito apre la sua schermata di impostazioni con un clic.",
            },
          },
          {
            text: {
              en: "Release notes: the page now uses the full window width, so there is less scrolling.",
              fr: "Notes de version : la page utilise toute la largeur de la fenêtre, avec moins de défilement.",
              es: "Notas de versión: la página usa todo el ancho de la ventana, con menos desplazamiento.",
              de: "Versionshinweise: Die Seite nutzt die ganze Fensterbreite, mit weniger Scrollen.",
              it: "Note di versione: la pagina usa tutta la larghezza della finestra, con meno scorrimento.",
            },
          },
          {
            text: {
              en: "Bottom bar: version, release notes and Discord now stay visible at the bottom of the window.",
              fr: "Barre du bas : la version, les notes de version et Discord restent maintenant visibles en bas de la fenêtre.",
              es: "Barra inferior: la versión, las notas de versión y Discord permanecen ahora visibles en la parte inferior de la ventana.",
              de: "Untere Leiste: Version, Versionshinweise und Discord bleiben jetzt am unteren Fensterrand sichtbar.",
              it: "Barra inferiore: versione, note di versione e Discord restano ora visibili in fondo alla finestra.",
            },
          },
          {
            text: {
              en: "Release notes: items are now grouped by theme and fit in one or two sentences.",
              fr: "Notes de version : les nouveautés sont rangées par thème et tiennent en une ou deux phrases.",
              es: "Notas de versión: las novedades se agrupan por tema y caben en una o dos frases.",
              de: "Versionshinweise: Die Neuheiten sind nach Themen sortiert und passen in ein oder zwei Sätze.",
              it: "Note di versione: le novità sono raggruppate per tema e stanno in una o due frasi.",
            },
          },
          {
            text: {
              en: "App update: the “Update installed” window now flags downloads that need refreshing, such as the engineer voice pack, with a one-click update.",
              fr: "Mise à jour de l'app : la fenêtre « Mise à jour installée » signale les téléchargements à refaire, comme le paquet de voix de l'ingénieur, avec une mise à jour en un clic.",
              es: "Actualización de la app: la ventana «Actualización instalada» señala las descargas que hay que renovar, como el paquete de voz del ingeniero, con actualización en un clic.",
              de: "App-Update: Das Fenster „Update installiert“ zeigt jetzt Downloads, die erneuert werden müssen, etwa das Sprachpaket des Ingenieurs, mit Aktualisierung per Klick.",
              it: "Aggiornamento dell'app: la finestra «Aggiornamento installato» segnala i download da rinnovare, come il pacchetto voce dell'ingegnere, con aggiornamento in un clic.",
            },
          },
          {
            text: {
              en: "Filters: your track, class, car and sorting choices are now kept when you restart the app.",
              fr: "Filtres : tes choix de circuit, de classe, de voiture et de tri sont maintenant conservés quand tu relances l'app.",
              es: "Filtros: tus elecciones de circuito, clase, coche y orden se conservan ahora al reiniciar la app.",
              de: "Filter: Deine Auswahl von Strecke, Klasse, Auto und Sortierung bleibt jetzt beim Neustart der App erhalten.",
              it: "Filtri: le tue scelte di circuito, classe, auto e ordinamento vengono ora mantenute al riavvio dell'app.",
            },
          },
          {
            text: {
              en: "Setup assistant: you can set how severe the problem is, and after testing you get a hint on what to do next. New verdict “Fixed, but another problem”.",
              fr: "Assistant setup : tu indiques la gravité du problème, et après l'essai tu reçois un conseil pour la suite. Nouveau verdict « Réglé, mais un autre problème ».",
              es: "Asistente de setup: indicas la gravedad del problema y, tras la prueba, recibes un consejo sobre qué hacer después. Nuevo veredicto «Resuelto, pero hay otro problema».",
              de: "Setup-Assistent: Du gibst an, wie stark das Problem ist, und bekommst nach dem Test einen Tipp für den nächsten Schritt. Neues Urteil „Behoben, aber ein anderes Problem“.",
              it: "Assistente setup: indichi la gravità del problema e, dopo la prova, ricevi un consiglio su come proseguire. Nuovo verdetto «Risolto, ma c'è un altro problema».",
            },
          },
          {
            text: {
              en: "Corner coach: its advice now appears in the session's radio review. Rate it, and advice you find useless or wrong will come up less often.",
              fr: "Coach par virage : ses conseils apparaissent dans la revue radio de la séance. Note-les, et ceux que tu juges inutiles ou faux reviendront moins souvent.",
              es: "Coach por curva: sus consejos aparecen en la revisión de radio de la sesión. Valóralos, y los que consideres inútiles o erróneos se repetirán menos.",
              de: "Kurven-Coach: Seine Tipps erscheinen jetzt im Funkrückblick der Session. Bewerte sie – was du nutzlos oder falsch findest, kommt seltener.",
              it: "Coach per curva: i suoi consigli compaiono nel riepilogo radio della sessione. Valutali: quelli che giudichi inutili o sbagliati torneranno meno spesso.",
            },
          },
          {
            text: {
              en: "Coach: a lap timed despite exceeding track limits can now be left out of your references. Option in Config › Race engineer › Driving tips, off by default.",
              fr: "Coach : un tour chronométré malgré des limites de piste dépassées peut ne plus servir de référence. Option dans Config › Ingénieur radio › Conseils de pilotage, désactivée par défaut.",
              es: "Coach: una vuelta cronometrada pese a exceder los límites de pista puede dejar de servir como referencia. Opción en Config › Ingeniero de radio › Consejos de pilotaje, desactivada por defecto.",
              de: "Coach: Eine trotz Track-Limit-Verstößen gewertete Runde kann jetzt als Referenz ausgeschlossen werden. Option unter Einstellungen › Renningenieur › Fahrtipps, standardmäßig aus.",
              it: "Coach: un giro cronometrato nonostante i limiti della pista superati può non valere più come riferimento. Opzione in Config › Ingegnere radio › Consigli di guida, disattivata di default.",
            },
          },
          {
            text: {
              en: "Stint sheet: optional formation lap, counted in the first stint's fuel and in the race total.",
              fr: "Feuille de relais : tour de formation en option, compté dans le carburant du premier relais et dans le total de la course.",
              es: "Hoja de stints: vuelta de formación opcional, contada en el combustible del primer stint y en el total de la carrera.",
              de: "Stint-Plan: optionale Einführungsrunde, die beim Sprit des ersten Stints und in der Gesamtrechnung des Rennens mitzählt.",
              it: "Foglio degli stint: giro di formazione opzionale, conteggiato nel carburante del primo stint e nel totale della gara.",
            },
          },
          {
            text: {
              en: "Voice pack: announcements that name a class are now spoken with the pack voice, once the pack is updated.",
              fr: "Paquet de voix : les annonces qui citent une classe sont maintenant dites avec la voix du paquet, une fois le paquet mis à jour.",
              es: "Paquete de voz: los anuncios que nombran una clase se dicen ahora con la voz del paquete, una vez actualizado.",
              de: "Sprachpaket: Ansagen, die eine Klasse nennen, werden jetzt mit der Stimme des Pakets gesprochen, sobald das Paket aktualisiert ist.",
              it: "Pacchetto voce: gli annunci che citano una classe vengono ora detti con la voce del pacchetto, una volta aggiornato.",
            },
          },
          {
            text: {
              en: "Strategy: page redesigned as three clear steps — practice, race plan, in the race. The next planned stop is set up in the game's pit menu in one click.",
              fr: "Stratégie : page repensée en trois étapes claires — essais, plan de course, en course. Le prochain arrêt prévu se prépare en un clic dans le menu des stands du jeu.",
              es: "Estrategia: página rediseñada en tres pasos claros: prácticas, plan de carrera y en carrera. La próxima parada prevista se prepara con un clic en el menú de boxes del juego.",
              de: "Strategie: Seite in drei klaren Schritten neu gestaltet – Training, Rennplan, im Rennen. Der nächste geplante Stopp wird mit einem Klick im Boxenmenü des Spiels vorbereitet.",
              it: "Strategia: pagina ripensata in tre passaggi chiari: prove, piano di gara, in gara. La prossima sosta prevista si prepara con un clic nel menu box del gioco.",
            },
          },
          {
            text: {
              en: "AI Coach: it sticks closer to the app's data, names only the track's real corners and leaves invalid laps out of your pace. Your own instructions, if you wrote any, are left unchanged.",
              fr: "Coach IA : il suit mieux les données de l'app, ne nomme que les vrais virages du circuit et écarte les tours invalidés de ton rythme. Tes propres instructions, si tu en as écrit, restent inchangées.",
              es: "Coach IA: sigue mejor los datos de la app, solo nombra las curvas reales del circuito y excluye de tu ritmo las vueltas inválidas. Tus propias instrucciones, si las escribiste, no cambian.",
              de: "KI-Coach: Er hält sich enger an die Daten der App, nennt nur echte Kurven der Strecke und lässt ungültige Runden aus deiner Pace heraus. Eigene Anweisungen bleiben unverändert.",
              it: "Coach IA: segue meglio i dati dell'app, nomina solo le vere curve del circuito ed esclude dal tuo passo i giri non validi. Le tue istruzioni personali, se ne hai scritte, restano invariate.",
            },
          },
          {
            text: {
              en: "Local voice: after installing a voice, the app offers to prepare its fixed phrases on your PC. They then play without delay, from the very first launch.",
              fr: "Voix locale : après l'installation d'une voix, l'app propose de préparer ses phrases fixes sur ton PC. Elles partent ensuite sans attente, dès le premier lancement.",
              es: "Voz local: tras instalar una voz, la app propone preparar sus frases fijas en tu PC. Después suenan sin espera, desde el primer arranque.",
              de: "Lokale Stimme: Nach der Installation einer Stimme bietet die App an, ihre festen Sätze auf deinem PC vorzubereiten. Danach kommen sie ohne Wartezeit, schon beim ersten Start.",
              it: "Voce locale: dopo l'installazione di una voce, l'app propone di preparare le sue frasi fisse sul tuo PC. Poi partono senza attesa, fin dal primo avvio.",
            },
          },
          {
            text: {
              en: "AI voice: once “Prepare the voice” has generated everything, alerts switch to the AI voice by themselves. You can go back to the local voice.",
              fr: "Voix IA : quand « Préparer la voix » a tout généré, les alertes passent toutes seules en voix IA. Tu peux revenir à la voix locale.",
              es: "Voz IA: cuando «Preparar la voz» lo ha generado todo, las alertas pasan solas a la voz IA. Puedes volver a la voz local.",
              de: "KI-Stimme: Sobald „Stimme vorbereiten“ alles erzeugt hat, wechseln die Warnungen von selbst zur KI-Stimme. Du kannst zur lokalen Stimme zurückkehren.",
              it: "Voce IA: quando «Prepara la voce» ha generato tutto, gli avvisi passano da soli alla voce IA. Puoi tornare alla voce locale.",
            },
          },
          {
            text: {
              en: "AI voice: the listening bench now lists every phrase generated by “Prepare the voice”, with a filter and listen buttons.",
              fr: "Voix IA : le banc d'écoute liste maintenant toutes les phrases générées par « Préparer la voix », avec un filtre et des boutons d'écoute.",
              es: "Voz IA: el banco de escucha lista ahora todas las frases generadas por «Preparar la voz», con un filtro y botones de escucha.",
              de: "KI-Stimme: Der Hörtest listet jetzt alle von „Stimme vorbereiten“ erzeugten Sätze auf, mit Filter und Abspieltasten.",
              it: "Voce IA: il banco d'ascolto elenca ora tutte le frasi generate da «Prepara la voce», con un filtro e pulsanti di ascolto.",
            },
          },
          {
            text: {
              en: "AI Coach settings: “Test” now plays the local voice, and a new “Connection” button checks the AI connection.",
              fr: "Réglages du Coach IA : « Tester » fait maintenant parler la voix locale, et un nouveau bouton « Connexion » vérifie la connexion à l'IA.",
              es: "Ajustes del Coach IA: «Probar» hace hablar ahora a la voz local, y un nuevo botón «Conexión» comprueba la conexión con la IA.",
              de: "KI-Coach-Einstellungen: „Testen“ spielt jetzt die lokale Stimme ab, und eine neue Schaltfläche „Verbindung“ prüft die Verbindung zur KI.",
              it: "Impostazioni del Coach IA: «Prova» fa ora parlare la voce locale, e un nuovo pulsante «Connessione» verifica la connessione all'IA.",
            },
          },
          {
            text: {
              en: "AI Coach: the local AI provider now comes first in the list of providers to add, and its port can be changed on its card.",
              fr: "Coach IA : le fournisseur d'IA locale arrive maintenant en tête de la liste à ajouter, et son port se change sur sa carte.",
              es: "Coach IA: el proveedor de IA local aparece ahora primero en la lista de proveedores para añadir, y su puerto se cambia en su tarjeta.",
              de: "KI-Coach: Der lokale KI-Anbieter steht jetzt ganz oben in der Liste der hinzufügbaren Anbieter, und sein Port lässt sich auf seiner Karte ändern.",
              it: "Coach IA: il fornitore di IA locale compare ora per primo nell'elenco dei fornitori da aggiungere, e la sua porta si cambia sulla sua scheda.",
            },
          },
          {
            text: {
              en: "Track welcome: when you arrive outside a race, the engineer names the track, gives your record and the community's best time in your class.",
              fr: "Accueil au circuit : à ton arrivée hors course, l'ingénieur nomme le circuit, donne ton record et le meilleur temps de la communauté dans ta classe.",
              es: "Bienvenida al circuito: al llegar fuera de carrera, el ingeniero nombra el circuito, da tu récord y el mejor tiempo de la comunidad en tu clase.",
              de: "Streckenbegrüßung: Wenn du außerhalb eines Rennens ankommst, nennt der Ingenieur die Strecke, deinen Rekord und die Bestzeit der Community in deiner Klasse.",
              it: "Benvenuto in pista: al tuo arrivo fuori gara, l'ingegnere nomina il circuito, dà il tuo record e il miglior tempo della community nella tua classe.",
            },
          },
          {
            text: {
              en: "AI providers: an icon bar in Config › AI Coach to choose the active provider, the voice provider and the one to add.",
              fr: "Fournisseurs IA : une barre à icônes dans Config › Coach IA pour choisir le fournisseur actif, le fournisseur vocal et celui à ajouter.",
              es: "Proveedores de IA: una barra de iconos en Config › Coach IA para elegir el proveedor activo, el proveedor de voz y el que quieres añadir.",
              de: "KI-Anbieter: eine Symbolleiste unter Einstellungen › KI-Coach, um den aktiven Anbieter, den Sprachanbieter und den hinzuzufügenden Anbieter zu wählen.",
              it: "Fornitori IA: una barra di icone in Config › Coach IA per scegliere il fornitore attivo, il fornitore vocale e quello da aggiungere.",
            },
          },
          {
            text: {
              en: "Radio: numbers are now rounded, like a real engineer would say them; exact values stay on screen. Turn it off in Config › Race engineer › Race info.",
              fr: "Radio : les chiffres sont arrondis, comme le ferait un vrai ingénieur ; les valeurs exactes restent à l'écran. Se coupe dans Config › Ingénieur radio › Infos de course.",
              es: "Radio: las cifras se redondean, como haría un ingeniero de verdad; los valores exactos siguen en pantalla. Se desactiva en Config › Ingeniero de radio › Info de carrera.",
              de: "Funk: Zahlen werden jetzt gerundet, wie bei einem echten Ingenieur; die genauen Werte bleiben auf dem Bildschirm. Abschaltbar unter Einstellungen › Renningenieur › Renninfos.",
              it: "Radio: le cifre sono ora arrotondate, come farebbe un vero ingegnere; i valori esatti restano a schermo. Si disattiva in Config › Ingegnere radio › Info di gara.",
            },
          },
          {
            text: {
              en: "Website, Setups page: setups are now shown in a table styled like the leaderboards, which also adapts to phones.",
              fr: "Site, page Setups : les setups s'affichent dans un tableau au style des classements, adapté aussi au téléphone.",
              es: "Web, página Setups: los setups se muestran ahora en una tabla con el estilo de las clasificaciones, adaptada también al móvil.",
              de: "Website, Seite Setups: Die Setups erscheinen jetzt in einer Tabelle im Stil der Bestenlisten, auch für das Smartphone angepasst.",
              it: "Sito, pagina Setups: i setup sono ora mostrati in una tabella nello stile delle classifiche, adatta anche al telefono.",
            },
          },
          {
            text: {
              en: "App filters: menus now show track flags, car logos and class colours, and long lists can be searched.",
              fr: "Filtres de l'app : les menus montrent les drapeaux des circuits, les logos des voitures et la couleur des classes, et les longues listes ont une recherche.",
              es: "Filtros de la app: los menús muestran las banderas de los circuitos, los logos de los coches y el color de las clases, y las listas largas tienen búsqueda.",
              de: "App-Filter: Die Menüs zeigen jetzt Streckenflaggen, Autologos und Klassenfarben, und lange Listen lassen sich durchsuchen.",
              it: "Filtri dell'app: i menu mostrano le bandiere dei circuiti, i loghi delle auto e i colori delle classi, e gli elenchi lunghi hanno una ricerca.",
            },
          },
          {
            text: {
              en: "Filters: an active filter now stands out in orange, in the app and on the website. On the website, an “i” button explains the leaderboard colours.",
              fr: "Filtres : un filtre actif ressort maintenant en orange, dans l'app comme sur le site. Sur le site, un bouton « i » explique les couleurs des classements.",
              es: "Filtros: un filtro activo destaca ahora en naranja, tanto en la app como en la web. En la web, un botón «i» explica los colores de las clasificaciones.",
              de: "Filter: Ein aktiver Filter hebt sich jetzt orange ab, in der App wie auf der Website. Auf der Website erklärt eine „i“-Schaltfläche die Farben der Bestenlisten.",
              it: "Filtri: un filtro attivo risalta ora in arancione, nell'app come sul sito. Sul sito, un pulsante «i» spiega i colori delle classifiche.",
            },
          },
          {
            text: {
              en: "Website: the developer's note now shows in a bubble when you click the little character in the logo.",
              fr: "Site : le mot du développeur s'affiche maintenant dans une bulle, en cliquant sur le petit personnage du logo.",
              es: "Web: la nota del desarrollador aparece ahora en un bocadillo al hacer clic en el pequeño personaje del logo.",
              de: "Website: Die Notiz des Entwicklers erscheint jetzt in einer Sprechblase, wenn du auf die kleine Figur im Logo klickst.",
              it: "Sito: la nota dello sviluppatore compare ora in un fumetto cliccando sul piccolo personaggio del logo.",
            },
          },
          {
            text: {
              en: "Website: filter menus now open in the site's colours, with search in long lists. The “Download the app” button makes clear it downloads the installer directly.",
              fr: "Site : les menus des filtres s'ouvrent aux couleurs du site, avec une recherche dans les longues listes. Le bouton « Télécharger l'application » précise qu'il télécharge directement l'installateur.",
              es: "Web: los menús de filtros se abren con los colores del sitio, con búsqueda en las listas largas. El botón «Descargar la aplicación» aclara que descarga directamente el instalador.",
              de: "Website: Die Filtermenüs öffnen sich jetzt in den Farben der Seite, mit Suche in langen Listen. Die Schaltfläche „App herunterladen“ sagt klar, dass sie direkt das Installationsprogramm lädt.",
              it: "Sito: i menu dei filtri si aprono con i colori del sito, con ricerca negli elenchi lunghi. Il pulsante «Scarica l'applicazione» precisa che scarica direttamente l'installer.",
            },
          },
          {
            text: {
              en: "Leaderboards: opening a combo shows a banner with your position, time and gap to P1, followed by the leaderboard. No more duplicate row.",
              fr: "Classements : en ouvrant un combo, un bandeau affiche ta position, ton temps et ton écart au premier, suivi du classement. Plus de ligne en double.",
              es: "Clasificaciones: al abrir un combo, un banner muestra tu posición, tu tiempo y tu diferencia con el primero, seguido de la clasificación. Ya no hay filas duplicadas.",
              de: "Bestenlisten: Beim Öffnen einer Kombination zeigt ein Banner deine Position, deine Zeit und deinen Rückstand auf P1, gefolgt von der Bestenliste. Keine doppelte Zeile mehr.",
              it: "Classifiche: aprendo un combo, un banner mostra la tua posizione, il tuo tempo e il distacco dal primo, seguito dalla classifica. Niente più righe doppie.",
            },
          },
          {
            text: {
              en: "Leaderboards: a driver without an avatar now gets a dot in the class colour, and class badges are easier to read in light theme.",
              fr: "Classements : un pilote sans avatar a maintenant une pastille à la couleur de la classe, et les badges de classe se lisent mieux en thème clair.",
              es: "Clasificaciones: un piloto sin avatar tiene ahora un punto del color de la clase, y las insignias de clase se leen mejor en el tema claro.",
              de: "Bestenlisten: Ein Fahrer ohne Avatar bekommt jetzt einen Punkt in der Klassenfarbe, und Klassen-Badges sind im hellen Design besser lesbar.",
              it: "Classifiche: un pilota senza avatar ha ora un pallino del colore della classe, e i badge di classe si leggono meglio nel tema chiaro.",
            },
          },
          {
            text: {
              en: "Setups: new way to pick setups A and B in the comparison, and the AI analysis now explains every difference. The “By car” and “By track” views are redesigned.",
              fr: "Setups : choix des setups A et B refait dans la comparaison, et l'analyse IA explique désormais chaque écart. Les vues « Par voiture » et « Par circuit » sont repensées.",
              es: "Setups: nueva selección de los setups A y B en la comparación, y el análisis de IA explica ahora cada diferencia. Las vistas «Por coche» y «Por circuito» se han rediseñado.",
              de: "Setups: neue Auswahl der Setups A und B im Vergleich, und die KI-Analyse erklärt jetzt jeden Unterschied. Die Ansichten „Nach Auto“ und „Nach Strecke“ wurden neu gestaltet.",
              it: "Setups: nuova scelta dei setup A e B nel confronto, e l'analisi IA spiega ora ogni differenza. Le viste «Per auto» e «Per circuito» sono state ridisegnate.",
            },
          },
          {
            text: {
              en: "Setup comparison: swapping A and B re-runs the comparison straight away, and the AI analysis no longer gets the direction of a change wrong.",
              fr: "Comparaison de setups : inverser A et B relance aussitôt la comparaison, et l'analyse IA ne se trompe plus sur le sens d'un écart.",
              es: "Comparación de setups: invertir A y B relanza la comparación al instante, y el análisis de IA ya no se equivoca en el sentido de un cambio.",
              de: "Setup-Vergleich: Das Tauschen von A und B startet den Vergleich sofort neu, und die KI-Analyse irrt sich nicht mehr in der Richtung einer Änderung.",
              it: "Confronto setup: invertire A e B rilancia subito il confronto, e l'analisi IA non sbaglia più il verso di una modifica.",
            },
          },
          {
            text: {
              en: "Telemetry: section titles are now in the app's accent colour so they stand out from the data.",
              fr: "Télémétrie : les titres des sections passent dans la couleur de l'app pour mieux ressortir des données.",
              es: "Telemetría: los títulos de las secciones pasan al color de la app para destacar sobre los datos.",
              de: "Telemetrie: Die Abschnittstitel erscheinen jetzt in der Akzentfarbe der App, damit sie sich von den Daten abheben.",
              it: "Telemetria: i titoli delle sezioni passano al colore dell'app per risaltare rispetto ai dati.",
            },
          },
          {
            text: {
              en: "Setups page: the quick view shows the key figures as the garage displays them, and the setup list gets a search, a type filter and a best-lap column.",
              fr: "Page Setups : l'aperçu rapide montre les chiffres clés comme dans le garage, et la liste des setups gagne une recherche, un filtre par type et une colonne meilleur tour.",
              es: "Página Setups: la vista rápida muestra las cifras clave como en el garaje, y la lista de setups gana una búsqueda, un filtro por tipo y una columna de mejor vuelta.",
              de: "Seite Setups: Die Schnellansicht zeigt die wichtigsten Werte wie in der Garage, und die Setup-Liste erhält eine Suche, einen Typfilter und eine Spalte für die beste Runde.",
              it: "Pagina Setups: l'anteprima rapida mostra i valori chiave come nel garage, e l'elenco dei setup guadagna una ricerca, un filtro per tipo e una colonna miglior giro.",
            },
          },
          {
            text: {
              en: "Session page: the “AI Coach” tab becomes “Coach”, with the AI coach and the track's video guide side by side. Clearer layout and a larger question box.",
              fr: "Page de session : l'onglet « Coach IA » devient « Coach » et réunit le coach IA et le guide vidéo du circuit. Présentation plus claire, zone de question plus grande.",
              es: "Página de sesión: la pestaña «Coach IA» pasa a ser «Coach» y reúne el coach IA y la guía en vídeo del circuito. Diseño más claro y cuadro de preguntas más grande.",
              de: "Session-Seite: Der Tab „KI-Coach“ heißt jetzt „Coach“ und zeigt KI-Coach und Video-Guide der Strecke nebeneinander. Klareres Layout, größeres Fragefeld.",
              it: "Pagina sessione: la scheda «Coach IA» diventa «Coach» e riunisce il coach IA e la guida video del circuito. Layout più chiaro e campo delle domande più grande.",
            },
          },
          {
            text: {
              en: "Light theme: the comparable-lap and pace badges were too pale; they are now easy to read.",
              fr: "Thème clair : les badges de comparabilité et de rythme, trop pâles, sont maintenant bien lisibles.",
              es: "Tema claro: las insignias de comparabilidad y de ritmo, demasiado pálidas, ahora se leen bien.",
              de: "Helles Design: Die Badges für Vergleichbarkeit und Pace waren zu blass und sind jetzt gut lesbar.",
              it: "Tema chiaro: i badge di comparabilità e di passo, troppo pallidi, ora si leggono bene.",
            },
          },
          {
            text: {
              en: "AI model picker: a single field in Config › AI Coach. Open the full list or type to search for a model.",
              fr: "Choix du modèle d'IA : un seul champ dans Config › Coach IA. Ouvre la liste complète ou tape pour chercher un modèle.",
              es: "Elección del modelo de IA: un solo campo en Config › Coach IA. Abre la lista completa o escribe para buscar un modelo.",
              de: "KI-Modellauswahl: nur noch ein Feld unter Einstellungen › KI-Coach. Öffne die ganze Liste oder tippe, um ein Modell zu suchen.",
              it: "Scelta del modello IA: un solo campo in Config › Coach IA. Apri l'elenco completo o scrivi per cercare un modello.",
            },
          },
          {
            text: {
              en: "Tablet race control: much more comfortable on a phone, with a screen that stays on, timing that fits the screen and automatic reconnection. New settings on the tablet.",
              fr: "Régie tablette : bien plus confortable sur téléphone, avec un écran qui reste allumé, un classement adapté à l'écran et une reconnexion automatique. Nouveaux réglages sur la tablette.",
              es: "Dirección en tableta: mucho más cómoda en el móvil, con pantalla siempre encendida, clasificación adaptada a la pantalla y reconexión automática. Nuevos ajustes en la tableta.",
              de: "Tablet-Rennleitung: viel angenehmer auf dem Handy – der Bildschirm bleibt an, die Zeitentabelle passt auf den Bildschirm und die Verbindung kommt von selbst zurück. Neue Einstellungen auf dem Tablet.",
              it: "Regia su tablet: molto più comoda su telefono, con schermo sempre acceso, classifica adattata allo schermo e riconnessione automatica. Nuove impostazioni sul tablet.",
            },
          },
          {
            text: {
              en: "Tablet race control: each tablet now has a name and can show its own screen. In Config › Tablet race control, send a screen to one tablet or to all of them.",
              fr: "Régie tablette : chaque tablette a maintenant un nom et peut afficher son propre écran. Dans Config › Régie tablette, envoie un écran à une seule tablette ou à toutes.",
              es: "Dirección en tableta: cada tableta tiene ahora un nombre y puede mostrar su propia pantalla. En Config › Dirección en tableta, envía una pantalla a una sola o a todas.",
              de: "Tablet-Rennleitung: Jedes Tablet hat jetzt einen Namen und kann einen eigenen Bildschirm zeigen. Unter Einstellungen › Rennleitung auf Tablet schickst du einen Bildschirm an eines oder an alle.",
              it: "Regia su tablet: ogni tablet ha ora un nome e può mostrare la propria schermata. In Config › Direzione gara su tablet, invia una schermata a un solo tablet o a tutti.",
            },
          },
          {
            text: {
              en: "Tablet race control, Gear screen: new delta bar against your best lap. You can also set when and how the shift lights come on.",
              fr: "Régie tablette, écran Rapport : nouvelle barre de delta face à ton meilleur tour. Tu règles aussi quand et comment les témoins de régime s'allument.",
              es: "Dirección en tableta, pantalla Marcha: nueva barra de delta frente a tu mejor vuelta. También eliges cuándo y cómo se encienden las luces de cambio.",
              de: "Tablet-Rennleitung, Gang-Bildschirm: neue Delta-Leiste zu deiner besten Runde. Du stellst außerdem ein, wann und wie die Schaltlichter angehen.",
              it: "Regia su tablet, schermata Marcia: nuova barra del delta rispetto al tuo giro migliore. Puoi anche scegliere quando e come si accendono le luci di cambiata.",
            },
          },
          {
            text: {
              en: "Tablet race control: your sectors in colour, purple for the class best, green for your personal best, yellow when you are slower.",
              fr: "Régie tablette : tes secteurs en couleur, violet pour le meilleur de la classe, vert pour ton meilleur, jaune quand tu es plus lent.",
              es: "Dirección en tableta: tus sectores en color, morado para el mejor de la clase, verde para tu mejor marca y amarillo cuando vas más lento.",
              de: "Tablet-Rennleitung: deine Sektoren in Farbe – Lila für die Klassenbestzeit, Grün für deine persönliche Bestzeit, Gelb, wenn du langsamer bist.",
              it: "Regia su tablet: i tuoi settori a colori, viola per il migliore di classe, verde per il tuo migliore, giallo quando sei più lento.",
            },
          },
          {
            text: {
              en: "Tablet race control: new colour-blind friendly colours and true black for OLED screens. The QR code in the app signs the tablet in without typing the code.",
              fr: "Régie tablette : nouveaux réglages, couleurs pour daltoniens et noir intégral pour écrans OLED. Le QR code de l'app connecte la tablette sans taper le code.",
              es: "Dirección en tableta: nuevos ajustes de colores para daltónicos y negro puro para pantallas OLED. El código QR de la app conecta la tableta sin escribir el código.",
              de: "Tablet-Rennleitung: neue Einstellungen für farbenblindenfreundliche Farben und echtes Schwarz für OLED-Displays. Der QR-Code in der App verbindet das Tablet ohne Code-Eingabe.",
              it: "Regia su tablet: nuove impostazioni con colori per daltonici e nero assoluto per schermi OLED. Il codice QR dell'app collega il tablet senza digitare il codice.",
            },
          },
          {
            text: {
              en: "Tablet race control: in Config › Tablet race control, pick a screen and send it to every connected tablet.",
              fr: "Régie tablette : dans Config › Régie tablette, choisis un écran et envoie-le à toutes les tablettes connectées.",
              es: "Dirección en tableta: en Config › Dirección en tableta, elige una pantalla y envíala a todas las tabletas conectadas.",
              de: "Tablet-Rennleitung: Unter Einstellungen › Rennleitung auf Tablet wählst du einen Bildschirm und schickst ihn an alle verbundenen Tablets.",
              it: "Regia su tablet: in Config › Direzione gara su tablet, scegli una schermata e inviala a tutti i tablet collegati.",
            },
          },
          {
            text: {
              en: "Race engineer: the “Test” buttons of the neural voices are now all lined up.",
              fr: "Ingénieur radio : les boutons « Tester » des voix neuronales sont maintenant tous alignés.",
              es: "Ingeniero de radio: los botones «Probar» de las voces neuronales ahora están todos alineados.",
              de: "Renningenieur: Die „Testen“-Schaltflächen der neuronalen Stimmen sind jetzt alle sauber ausgerichtet.",
              it: "Ingegnere radio: i pulsanti «Prova» delle voci neurali sono ora tutti allineati.",
            },
          },
          {
            text: {
              en: "Race engineer: the Local voice, Online AI voice and Sound blocks can be collapsed. Config now remembers which sections you left open or collapsed.",
              fr: "Ingénieur radio : les blocs Voix locale, Voix IA en ligne et Son peuvent se replier. La Config retient les sections que tu laisses ouvertes ou repliées.",
              es: "Ingeniero de radio: los bloques Voz local, Voz IA en línea y Sonido se pueden plegar. Config recuerda qué secciones dejaste abiertas o plegadas.",
              de: "Renningenieur: Die Blöcke Lokale Stimme, Online-KI-Stimme und Ton lassen sich einklappen. Die Einstellungen merken sich, welche Bereiche du offen oder eingeklappt gelassen hast.",
              it: "Ingegnere radio: i blocchi Voce locale, Voce IA online e Suono si possono comprimere. Config ricorda quali sezioni hai lasciato aperte o compresse.",
            },
          },
          {
            text: {
              en: "Tablet race control, Gear screen: the current flag colours the whole background while the gear stays readable. A setting turns it off.",
              fr: "Régie tablette, écran Rapport : le drapeau en cours colore tout le fond, et le rapport reste lisible. Un réglage permet de le couper.",
              es: "Dirección en tableta, pantalla Marcha: la bandera actual colorea todo el fondo y la marcha sigue siendo legible. Un ajuste permite desactivarlo.",
              de: "Tablet-Rennleitung, Gang-Bildschirm: Die aktuelle Flagge färbt den ganzen Hintergrund, der Gang bleibt gut lesbar. Per Einstellung abschaltbar.",
              it: "Regia su tablet, schermata Marcia: la bandiera in corso colora tutto lo sfondo e la marcia resta leggibile. Un'impostazione permette di disattivarla.",
            },
          },
          {
            text: {
              en: "Tablet race control: new narrower typeface, for bigger figures and driver names that fit on a phone.",
              fr: "Régie tablette : nouvelle police plus étroite, pour des chiffres plus grands et des noms de pilotes qui tiennent sur un téléphone.",
              es: "Dirección en tableta: nueva tipografía más estrecha, para cifras más grandes y nombres de pilotos que caben en un móvil.",
              de: "Tablet-Rennleitung: neue, schmalere Schrift – größere Zahlen, und Fahrernamen passen auf ein Handy.",
              it: "Regia su tablet: nuovo carattere più stretto, per cifre più grandi e nomi dei piloti che entrano su un telefono.",
            },
          },
          {
            text: {
              en: "Tablet race control: new look, with figures that no longer jump, rounded cards, fuel and energy gauges and flags that stand out.",
              fr: "Régie tablette : nouveau look, avec des chiffres qui ne sautent plus, des cartes arrondies, des jauges de carburant et d'énergie et des drapeaux bien visibles.",
              es: "Dirección en tableta: nuevo aspecto, con cifras que ya no saltan, tarjetas redondeadas, indicadores de combustible y energía y banderas bien visibles.",
              de: "Tablet-Rennleitung: neuer Look mit Zahlen, die nicht mehr springen, abgerundeten Karten, Anzeigen für Kraftstoff und Energie und gut sichtbaren Flaggen.",
              it: "Regia su tablet: nuovo look, con cifre che non saltano più, schede arrotondate, indicatori di carburante ed energia e bandiere ben visibili.",
            },
          },
          {
            text: {
              en: "Tablet race control: every screen now fills the whole display, upright or sideways, with nothing cut off. New Gear screen with shift lights, speed and pit limiter.",
              fr: "Régie tablette : chaque écran remplit tout l'affichage, en hauteur comme couché, sans rien couper. Nouvel écran Rapport avec témoins de régime, vitesse et limiteur des stands.",
              es: "Dirección en tableta: cada pantalla ocupa todo el espacio, en vertical u horizontal, sin cortar nada. Nueva pantalla Marcha con luces de cambio, velocidad y limitador de boxes.",
              de: "Tablet-Rennleitung: Jeder Bildschirm füllt jetzt die ganze Anzeige, hoch oder quer, ohne dass etwas abgeschnitten wird. Neuer Gang-Bildschirm mit Schaltlichtern, Tempo und Boxenlimiter.",
              it: "Regia su tablet: ogni schermata riempie tutto il display, in verticale o in orizzontale, senza tagli. Nuova schermata Marcia con luci di cambiata, velocità e limitatore box.",
            },
          },
          {
            text: {
              en: "Tablet race control: four new screens, Pedals, Flags, Tyres and Relative. Turn each one on or off in the tablet settings.",
              fr: "Régie tablette : quatre nouveaux écrans, Pédales, Drapeaux, Pneus et Relatif. Active ou désactive chacun dans les réglages de la tablette.",
              es: "Dirección en tableta: cuatro pantallas nuevas, Pedales, Banderas, Neumáticos y Relativo. Activa o desactiva cada una en los ajustes de la tableta.",
              de: "Tablet-Rennleitung: vier neue Bildschirme – Pedale, Flaggen, Reifen und Relativ. Jeden schaltest du in den Tablet-Einstellungen ein oder aus.",
              it: "Regia su tablet: quattro nuove schermate, Pedali, Bandiere, Gomme e Relativo. Attiva o disattiva ciascuna nelle impostazioni del tablet.",
            },
          },
          {
            text: {
              en: "Tablet race control: same colours and same light or dark theme as the app. In full screen the menus hide: tap to show them, swipe to change page.",
              fr: "Régie tablette : mêmes couleurs et même thème clair ou sombre que l'app. En plein écran, les menus se masquent : touche l'écran pour les afficher, balaie pour changer de page.",
              es: "Dirección en tableta: mismos colores y mismo tema claro u oscuro que la app. En pantalla completa los menús se ocultan: toca para mostrarlos y desliza para cambiar de página.",
              de: "Tablet-Rennleitung: gleiche Farben und gleiches helles oder dunkles Design wie die App. Im Vollbild verschwinden die Menüs: Tippe, um sie zu zeigen, wische, um die Seite zu wechseln.",
              it: "Regia su tablet: stessi colori e stesso tema chiaro o scuro dell'app. A schermo intero i menu si nascondono: tocca per mostrarli, scorri per cambiare pagina.",
            },
          },
          {
            text: {
              en: "AI Coach: with a local AI, the coach's instructions are no longer cut off during a full analysis.",
              fr: "Coach IA : avec une IA locale, les instructions du coach ne sont plus coupées pendant une analyse complète.",
              es: "Coach IA: con una IA local, las instrucciones del coach ya no se cortan durante un análisis completo.",
              de: "KI-Coach: Mit einer lokalen KI werden die Anweisungen des Coachs bei einer vollständigen Analyse nicht mehr abgeschnitten.",
              it: "Coach IA: con un'IA locale, le istruzioni del coach non vengono più troncate durante un'analisi completa.",
            },
          },
          {
            text: {
              en: "AI Coach: much more thorough default instructions, for more methodical analyses, tailored to LMU and based on your data.",
              fr: "Coach IA : instructions par défaut bien plus poussées, pour des analyses plus méthodiques, adaptées à LMU et appuyées sur tes données.",
              es: "Coach IA: instrucciones por defecto mucho más completas, para análisis más metódicos, adaptados a LMU y basados en tus datos.",
              de: "KI-Coach: deutlich gründlichere Standardanweisungen – für methodischere Analysen, auf LMU zugeschnitten und auf deinen Daten basierend.",
              it: "Coach IA: istruzioni predefinite molto più approfondite, per analisi più metodiche, adatte a LMU e basate sui tuoi dati.",
            },
          },
          {
            text: {
              en: "AI voice: the “Announcements with numbers” setting becomes “Phrases with numbers”, with an example and clearer choices.",
              fr: "Voix IA : le réglage « Annonces chiffrées » devient « Phrases avec des chiffres », avec un exemple et des choix plus clairs.",
              es: "Voz IA: el ajuste «Anuncios con cifras» pasa a llamarse «Frases con cifras», con un ejemplo y opciones más claras.",
              de: "KI-Stimme: Die Einstellung „Ansagen mit Zahlen“ heißt jetzt „Sätze mit Zahlen“, mit einem Beispiel und klareren Auswahlmöglichkeiten.",
              it: "Voce IA: l'impostazione «Annunci con cifre» diventa «Frasi con cifre», con un esempio e scelte più chiare.",
            },
          },
          {
            text: {
              en: "Telemetry: very short sessions without a complete lap are hidden by default. A box shows them again.",
              fr: "Télémétrie : les sessions très courtes sans tour complet sont masquées par défaut. Une case permet de les réafficher.",
              es: "Telemetría: las sesiones muy cortas sin vuelta completa se ocultan por defecto. Una casilla las vuelve a mostrar.",
              de: "Telemetrie: Sehr kurze Sessions ohne vollständige Runde sind standardmäßig ausgeblendet. Ein Kästchen blendet sie wieder ein.",
              it: "Telemetria: le sessioni molto brevi senza un giro completo sono nascoste per impostazione predefinita. Una casella le mostra di nuovo.",
            },
          },
          {
            text: {
              en: "Telemetry: a waiting message shows while recordings load and explains why it takes a while when you have many.",
              fr: "Télémétrie : un message d'attente s'affiche pendant le chargement des enregistrements et explique pourquoi c'est long quand il y en a beaucoup.",
              es: "Telemetría: aparece un mensaje de espera mientras cargan las grabaciones y explica por qué tarda cuando hay muchas.",
              de: "Telemetrie: Beim Laden der Aufzeichnungen erscheint ein Wartehinweis, der erklärt, warum es bei vielen Aufzeichnungen länger dauert.",
              it: "Telemetria: un messaggio di attesa appare durante il caricamento delle registrazioni e spiega perché ci vuole tempo quando sono tante.",
            },
          },
          {
            text: {
              en: "Microphone: the app no longer asks for permission to use your microphone. Windows privacy settings still apply.",
              fr: "Micro : l'app ne te demande plus l'autorisation d'utiliser le micro. Les réglages de confidentialité de Windows s'appliquent toujours.",
              es: "Micrófono: la app ya no te pide permiso para usar el micrófono. Los ajustes de privacidad de Windows siguen aplicándose.",
              de: "Mikrofon: Die App fragt nicht mehr nach der Erlaubnis, dein Mikrofon zu nutzen. Die Windows-Datenschutzeinstellungen gelten weiterhin.",
              it: "Microfono: l'app non ti chiede più il permesso di usare il microfono. Le impostazioni di privacy di Windows restano valide.",
            },
          },
          {
            text: {
              en: "AI voice listening bench: alerts spoken by the local voice are shown like the other phrases, with a note saying which voice speaks them in the race.",
              fr: "Voix IA, banc d'écoute : les alertes dites par la voix locale s'affichent comme les autres phrases, avec une note précisant quelle voix les dit en course.",
              es: "Voz IA, banco de escucha: las alertas que dice la voz local se muestran como las demás frases, con una nota que indica qué voz las dice en carrera.",
              de: "KI-Stimme, Hörprobe: Warnungen, die die lokale Stimme spricht, werden wie die anderen Sätze angezeigt – mit einem Hinweis, welche Stimme sie im Rennen spricht.",
              it: "Voce IA, banco di ascolto: gli avvisi detti dalla voce locale sono mostrati come le altre frasi, con una nota che indica quale voce li dice in gara.",
            },
          },
          {
            text: {
              en: "AI voice: “Prepare the voice” now generates everything, whatever your settings. “Alerts on the local voice” only decides which voice speaks them in the race.",
              fr: "Voix IA : « Préparer la voix » génère désormais tout, quels que soient tes réglages. « Alertes en voix locale » choisit seulement la voix qui les dit en course.",
              es: "Voz IA: «Preparar la voz» ahora lo genera todo, sean cuales sean tus ajustes. «Alertas con voz local» solo decide qué voz las dice en carrera.",
              de: "KI-Stimme: „Stimme vorbereiten“ erzeugt jetzt alles, unabhängig von deinen Einstellungen. „Warnungen mit lokaler Stimme“ legt nur noch fest, welche Stimme sie im Rennen spricht.",
              it: "Voce IA: «Prepara la voce» ora genera tutto, qualunque siano le tue impostazioni. «Avvisi con voce locale» decide solo quale voce li dice in gara.",
            },
          },
          {
            text: {
              en: "Live data: reading is lighter and more reliable while you drive.",
              fr: "Données live : lecture allégée et plus fiable pendant que tu roules.",
              es: "Datos en vivo: su lectura es más ligera y más fiable mientras pilotas.",
              de: "Live-Daten: Das Auslesen ist schlanker und zuverlässiger, während du fährst.",
              it: "Dati live: la lettura è più leggera e più affidabile mentre guidi.",
            },
          },
          {
            text: {
              en: "Urgent calls: safety and spotter alerts come faster when your PC is under heavy load, without getting in the game's way.",
              fr: "Annonces urgentes : les alertes de sécurité et du spotter arrivent plus vite quand ton PC est très sollicité, sans gêner le jeu.",
              es: "Avisos urgentes: las alertas de seguridad y del spotter llegan más rápido cuando tu PC va muy cargado, sin molestar al juego.",
              de: "Dringende Ansagen: Sicherheits- und Spotter-Warnungen kommen schneller, wenn dein PC stark ausgelastet ist – ohne das Spiel zu stören.",
              it: "Annunci urgenti: gli avvisi di sicurezza e dello spotter arrivano più in fretta quando il PC è sotto sforzo, senza disturbare il gioco.",
            },
          },
          {
            text: {
              en: "Game updates: if LMU changes its data, the app hides doubtful values and warns you on the Live page instead of showing wrong numbers.",
              fr: "Mises à jour du jeu : si LMU change ses données, l'app masque les valeurs douteuses et t'avertit sur la page Live au lieu d'afficher des chiffres faux.",
              es: "Actualizaciones del juego: si LMU cambia sus datos, la app oculta los valores dudosos y te avisa en la página Live en lugar de mostrar cifras erróneas.",
              de: "Spiel-Updates: Ändert LMU seine Daten, blendet die App unsichere Werte aus und warnt dich auf der Live-Seite, statt falsche Zahlen zu zeigen.",
              it: "Aggiornamenti del gioco: se LMU cambia i suoi dati, l'app nasconde i valori dubbi e ti avvisa nella pagina Live invece di mostrare numeri sbagliati.",
            },
          },
          {
            text: {
              en: "Test the engineer: with no session running, he answers from a sample race and tells you so.",
              fr: "Tester l'ingénieur : sans session en cours, il répond à partir d'une course d'exemple et te le signale.",
              es: "Probar al ingeniero: sin sesión en curso, responde a partir de una carrera de ejemplo y te lo indica.",
              de: "Ingenieur testen: Läuft keine Session, antwortet er anhand eines Beispielrennens und sagt dir das auch.",
              it: "Prova l'ingegnere: senza una sessione in corso, risponde in base a una gara di esempio e te lo segnala.",
            },
          },
          {
            text: {
              en: "Race engineer: settings in the Talk to the engineer and Corner coach tabs are grouped into folding sections, easier to browse.",
              fr: "Ingénieur radio : les réglages des onglets Parler à l'ingénieur et Coach par virage sont regroupés en sections repliables, plus faciles à parcourir.",
              es: "Ingeniero de radio: los ajustes de las pestañas Hablar con el ingeniero y Coach por curva se agrupan en secciones plegables, más fáciles de recorrer.",
              de: "Renningenieur: Die Einstellungen der Tabs Mit dem Ingenieur sprechen und Kurven-Coach sind in einklappbare Bereiche gruppiert und leichter zu überblicken.",
              it: "Ingegnere radio: le impostazioni delle schede Parla con l'ingegnere e Coach per curva sono raggruppate in sezioni comprimibili, più facili da scorrere.",
            },
          },
          {
            text: {
              en: "Customise announcements: a short guide explains how to write your wordings, and each variable shows an example value.",
              fr: "Personnaliser les annonces : un mode d'emploi explique comment écrire tes formulations, et chaque variable affiche un exemple de valeur.",
              es: "Personalizar los anuncios: una guía breve explica cómo escribir tus frases, y cada variable muestra un valor de ejemplo.",
              de: "Ansagen anpassen: Eine kurze Anleitung erklärt, wie du deine Formulierungen schreibst, und jede Variable zeigt einen Beispielwert.",
              it: "Personalizza gli annunci: una breve guida spiega come scrivere le tue formulazioni, e ogni variabile mostra un valore di esempio.",
            },
          },
          {
            text: {
              en: "Announcements tab: settings are grouped into three sections folded by default, each setting in its own box.",
              fr: "Onglet Annonces : les réglages sont regroupés en trois sections repliées par défaut, chacun dans son encadré.",
              es: "Pestaña Anuncios: los ajustes se agrupan en tres secciones plegadas por defecto, cada uno en su recuadro.",
              de: "Tab Ansagen: Die Einstellungen sind in drei standardmäßig eingeklappte Bereiche gruppiert, jede in ihrem eigenen Kasten.",
              it: "Scheda Annunci: le impostazioni sono raggruppate in tre sezioni compresse per impostazione predefinita, ciascuna nel suo riquadro.",
            },
          },
          {
            text: {
              en: "Race engineer: with voice announcements off, only the settings that still apply remain visible.",
              fr: "Ingénieur radio : quand les annonces vocales sont coupées, seuls les réglages encore utiles restent affichés.",
              es: "Ingeniero de radio: con los anuncios de voz desactivados, solo quedan visibles los ajustes que siguen siendo útiles.",
              de: "Renningenieur: Sind die Sprachansagen aus, bleiben nur die Einstellungen sichtbar, die noch etwas bewirken.",
              it: "Ingegnere radio: con gli annunci vocali disattivati, restano visibili solo le impostazioni ancora utili.",
            },
          },
          {
            text: {
              en: "Neural voices: pick and test a voice right in the download list.",
              fr: "Voix neuronales : choisis et teste une voix directement dans la liste des téléchargements.",
              es: "Voces neuronales: elige y prueba una voz directamente en la lista de descargas.",
              de: "Neuronale Stimmen: Wähle und teste eine Stimme direkt in der Download-Liste.",
              it: "Voci neurali: scegli e prova una voce direttamente nell'elenco dei download.",
            },
          },
          {
            text: {
              en: "Radio effect: “Test” now uses the active voice, AI voice included. “Medium” tyres are also pronounced better in French.",
              fr: "Effet radio : « Tester » utilise désormais la voix active, voix IA comprise. Les pneus « medium » sont aussi mieux prononcés en français.",
              es: "Efecto radio: «Probar» usa ahora la voz activa, incluida la voz IA. Los neumáticos «medium» también se pronuncian mejor en francés.",
              de: "Funkeffekt: „Testen“ nutzt jetzt die aktive Stimme, auch die KI-Stimme. „Medium“-Reifen werden auf Französisch zudem besser ausgesprochen.",
              it: "Effetto radio: «Prova» usa ora la voce attiva, voce IA compresa. Le gomme «medium» sono anche pronunciate meglio in francese.",
            },
          },
          {
            text: {
              en: "Widgets by address: the widget's name is there as soon as the page opens, so OBS and other tools name their sources and tabs correctly.",
              fr: "Widgets par adresse : le nom du widget est présent dès l'ouverture de la page, pour qu'OBS et les autres outils nomment bien leurs sources et onglets.",
              es: "Widgets por dirección: el nombre del widget está presente desde que se abre la página, para que OBS y otras herramientas nombren bien sus fuentes y pestañas.",
              de: "Widgets per Adresse: Der Widget-Name steht schon beim Öffnen der Seite fest, damit OBS und andere Tools ihre Quellen und Tabs richtig benennen.",
              it: "Widget per indirizzo: il nome del widget è presente fin dall'apertura della pagina, così OBS e gli altri strumenti nominano bene sorgenti e schede.",
            },
          },
          {
            text: {
              en: "Race engineer: you can delete downloaded voices with a bin button to free disk space. Voices shipped with the app stay.",
              fr: "Ingénieur radio : tu peux supprimer les voix téléchargées avec un bouton poubelle pour libérer de la place. Les voix fournies avec l'app restent.",
              es: "Ingeniero de radio: puedes borrar las voces descargadas con un botón de papelera para liberar espacio. Las voces incluidas con la app se quedan.",
              de: "Renningenieur: Heruntergeladene Stimmen kannst du per Papierkorb-Schaltfläche löschen, um Platz zu schaffen. Mitgelieferte Stimmen bleiben.",
              it: "Ingegnere radio: puoi eliminare le voci scaricate con un pulsante cestino per liberare spazio. Le voci fornite con l'app restano.",
            },
          },
          {
            text: {
              en: "Speech engine: clearer layout, with one line for the neural voice and one for the System voice.",
              fr: "Moteur de synthèse : présentation plus claire, une ligne pour la voix neuronale et une pour la voix Système.",
              es: "Motor de voz: presentación más clara, con una línea para la voz neuronal y otra para la voz del Sistema.",
              de: "Sprachausgabe: übersichtlicher, mit einer Zeile für die neuronale Stimme und einer für die System-Stimme.",
              it: "Motore vocale: presentazione più chiara, con una riga per la voce neurale e una per la voce di Sistema.",
            },
          },
          {
            text: {
              en: "Race engineer: a Local voice block and an Online AI voice block, with a “How does it work?” button that explains the AI voice step by step.",
              fr: "Ingénieur radio : un bloc Voix locale et un bloc Voix IA en ligne, avec un bouton « Comment ça marche ? » qui t'explique la voix IA pas à pas.",
              es: "Ingeniero de radio: un bloque Voz local y otro Voz IA en línea, con un botón «¿Cómo funciona?» que te explica la voz IA paso a paso.",
              de: "Renningenieur: ein Block Lokale Stimme und ein Block Online-KI-Stimme, mit der Schaltfläche „Wie funktioniert das?“, die dir die KI-Stimme Schritt für Schritt erklärt.",
              it: "Ingegnere radio: un blocco Voce locale e un blocco Voce IA online, con un pulsante «Come funziona?» che ti spiega la voce IA passo dopo passo.",
            },
          },
          {
            text: {
              en: "Race engineer: settings now follow a logical order: the voice first, then the online AI voice, then sound and radio effect.",
              fr: "Ingénieur radio : réglages rangés dans un ordre logique, d'abord la voix, puis la voix IA en ligne, puis le son et l'effet radio.",
              es: "Ingeniero de radio: ajustes en un orden lógico: primero la voz, luego la voz IA en línea y después el sonido y el efecto radio.",
              de: "Renningenieur: Einstellungen in logischer Reihenfolge – erst die Stimme, dann die Online-KI-Stimme, dann Ton und Funkeffekt.",
              it: "Ingegnere radio: impostazioni in ordine logico: prima la voce, poi la voce IA online, quindi suono ed effetto radio.",
            },
          },
          {
            text: {
              en: "Widgets by address: each page is named after its widget, so your sources in OBS are easy to tell apart.",
              fr: "Widgets par adresse : chaque page porte le nom de son widget, pour reconnaître facilement tes sources dans OBS.",
              es: "Widgets por dirección: cada página lleva el nombre de su widget, para reconocer fácilmente tus fuentes en OBS.",
              de: "Widgets per Adresse: Jede Seite trägt den Namen ihres Widgets, damit du deine Quellen in OBS leicht auseinanderhältst.",
              it: "Widget per indirizzo: ogni pagina porta il nome del suo widget, per riconoscere facilmente le tue sorgenti in OBS.",
            },
          },
          {
            text: {
              en: "Regularity tab: it explains what it measures, gives a verdict on your consistency and shows your most stable sectors and the ones to work on.",
              fr: "Onglet Régularité : il explique ce qu'il mesure, donne un verdict sur ta régularité et montre tes secteurs les plus stables et ceux à travailler.",
              es: "Pestaña Regularidad: explica qué mide, da un veredicto sobre tu regularidad y muestra tus sectores más estables y los que debes trabajar.",
              de: "Tab Konstanz: Er erklärt, was er misst, bewertet deine Konstanz und zeigt deine stabilsten Sektoren und die, an denen du arbeiten solltest.",
              it: "Scheda Regolarità: spiega cosa misura, dà un verdetto sulla tua regolarità e mostra i settori più stabili e quelli su cui lavorare.",
            },
          },
          {
            text: {
              en: "Wording: “session” is now used everywhere in French and German. The “comparable laps” badge has a clearer description.",
              fr: "Vocabulaire : « session » est utilisé partout en français et en allemand. La description du badge « tours comparables » est plus claire.",
              es: "Vocabulario: «session» se usa ahora en todas partes en francés y alemán. La descripción de la insignia «vueltas comparables» es más clara.",
              de: "Wortwahl: Auf Deutsch und Französisch heißt es jetzt überall „Session“. Die Beschreibung des Badges „vergleichbare Runden“ ist klarer.",
              it: "Vocabolario: «session» è ora usato ovunque in francese e tedesco. La descrizione del badge «giri comparabili» è più chiara.",
            },
          },
          {
            text: {
              en: "Config: the analysis options now sit where they act, in Display and in Race engineer.",
              fr: "Config : les options d'analyse sont rangées là où elles agissent, dans Affichage et dans Ingénieur radio.",
              es: "Config: las opciones de análisis están ahora donde actúan, en Visualización y en Ingeniero de radio.",
              de: "Einstellungen: Die Analyse-Optionen stehen jetzt dort, wo sie wirken – unter Anzeige und unter Renningenieur.",
              it: "Config: le opzioni di analisi si trovano ora dove agiscono, in Visualizzazione e in Ingegnere radio.",
            },
          },
          {
            text: {
              en: "Config: every option now has its own box with a coloured icon and a description. “Menu modules” moves under Display.",
              fr: "Config : chaque réglage a son encadré, avec une icône en couleur et sa description. « Modules du menu » passe sous Affichage.",
              es: "Config: cada ajuste tiene su recuadro, con un icono de color y su descripción. «Módulos del menú» pasa a Visualización.",
              de: "Einstellungen: Jede Option hat jetzt einen eigenen Kasten mit farbigem Symbol und Beschreibung. „Menü-Module“ wandert unter Anzeige.",
              it: "Config: ogni impostazione ha il suo riquadro, con un'icona colorata e la descrizione. «Moduli del menu» passa sotto Visualizzazione.",
            },
          },
          {
            text: {
              en: "Guided tour: each step circles the button or menu it talks about and shows the explanation right next to it. New step for the steering-wheel button.",
              fr: "Visite guidée : chaque étape entoure le bouton ou le menu dont elle parle et affiche l'explication juste à côté. Nouvelle étape pour le bouton volant.",
              es: "Visita guiada: cada paso rodea el botón o el menú del que habla y muestra la explicación justo al lado. Nuevo paso para el botón del volante.",
              de: "Geführte Tour: Jeder Schritt umrandet die Schaltfläche oder den Menüpunkt, um den es geht, und zeigt die Erklärung direkt daneben. Neuer Schritt für die Lenkradtaste.",
              it: "Tour guidato: ogni passaggio evidenzia il pulsante o il menu di cui parla e mostra la spiegazione proprio accanto. Nuovo passaggio per il pulsante del volante.",
            },
          },
          {
            text: {
              en: "Tools & diagnostics: programs found on your PC appear as cards, with what they do and an Add button.",
              fr: "Outils & diagnostic : les programmes trouvés sur ton PC s'affichent en cartes, avec leur rôle et un bouton Ajouter.",
              es: "Herramientas y diagnóstico: los programas encontrados en tu PC aparecen como tarjetas, con su función y un botón Añadir.",
              de: "Tools & Diagnose: Auf deinem PC gefundene Programme erscheinen als Karten, mit ihrer Aufgabe und einer Hinzufügen-Schaltfläche.",
              it: "Strumenti e diagnostica: i programmi trovati sul tuo PC appaiono come schede, con la loro funzione e un pulsante Aggiungi.",
            },
          },
          {
            text: {
              en: "Widgets by address: setup now takes three simple steps. Turn it on, choose OBS or a second screen, then pick the widget and copy its address.",
              fr: "Widgets par adresse : le réglage tient en trois étapes simples. Active, choisis OBS ou un 2ᵉ écran, puis choisis le widget et copie son adresse.",
              es: "Widgets por dirección: la configuración se hace en tres pasos sencillos. Activa, elige OBS o una 2.ª pantalla, luego elige el widget y copia su dirección.",
              de: "Widgets per Adresse: Die Einrichtung braucht nur noch drei einfache Schritte. Einschalten, OBS oder 2. Bildschirm wählen, dann Widget auswählen und Adresse kopieren.",
              it: "Widget per indirizzo: la configurazione si fa in tre semplici passaggi. Attiva, scegli OBS o un 2º schermo, poi scegli il widget e copia il suo indirizzo.",
            },
          },
          {
            text: {
              en: "Overlays: each card now shows a live preview of the widget, so you can see what it looks like before switching it on.",
              fr: "Overlays : chaque carte montre maintenant un aperçu animé du widget, pour voir à quoi il ressemble avant de l'activer.",
              es: "Overlays: cada tarjeta muestra ahora una vista previa animada del widget, para ver cómo queda antes de activarlo.",
              de: "Overlays: Jede Karte zeigt jetzt eine Live-Vorschau des Widgets, damit du siehst, wie es aussieht, bevor du es einschaltest.",
              it: "Overlays: ogni scheda mostra ora un'anteprima animata del widget, per vedere com'è prima di attivarlo.",
            },
          },
          {
            text: {
              en: "Leaderboards: the page now shows at once, because your positions are loaded in the background when the app starts.",
              fr: "Classements : la page s'affiche tout de suite, car tes positions sont chargées en arrière-plan au lancement de l'app.",
              es: "Clasificaciones: la página se muestra al instante, porque tus posiciones se cargan en segundo plano al iniciar la app.",
              de: "Ranglisten: Die Seite erscheint sofort, weil deine Positionen schon beim Start der App im Hintergrund geladen werden.",
              it: "Classifiche: la pagina appare subito, perché le tue posizioni vengono caricate in background all'avvio dell'app.",
            },
          },
          {
            text: {
              en: "Tablet race control: your car is pinned at the top of the timing page, you swipe to change page, and the map fills a portrait screen. Full screen is one touch away.",
              fr: "Régie tablette : ta voiture reste épinglée en tête du classement, tu changes de page en balayant, et la carte remplit un écran en portrait. Le plein écran s'obtient d'un toucher.",
              es: "Control de carrera en tablet: tu coche queda fijado arriba de la clasificación, cambias de página deslizando y el mapa llena una pantalla en vertical. Pantalla completa con un toque.",
              de: "Tablet-Rennleitung: Dein Auto bleibt oben in der Zeitenliste angeheftet, du wechselst die Seite per Wischen, und die Karte füllt das Hochformat aus. Vollbild mit einem Tipp.",
              it: "Regia su tablet: la tua auto resta fissata in cima alla classifica, cambi pagina scorrendo e la mappa riempie lo schermo in verticale. Schermo intero con un tocco.",
            },
          },
          {
            text: {
              en: "Pit exit: the message now says “keep the limiter on to the line” instead of a vague “watch the limiter”.",
              fr: "Sortie des stands : le message dit maintenant « garde le limiteur jusqu'à la ligne » au lieu d'un vague « attention au limiteur ».",
              es: "Salida de boxes: el mensaje dice ahora «mantén el limitador hasta la línea» en lugar de un vago «cuidado con el limitador».",
              de: "Boxenausfahrt: Die Ansage lautet jetzt „Limiter bis zur Linie drin lassen“ statt eines vagen „Achtung, Limiter“.",
              it: "Uscita dai box: il messaggio ora dice «tieni il limitatore fino alla linea» invece di un vago «attento al limitatore».",
            },
          },
          {
            text: {
              en: "Overlays: the “Widgets by address” card is folded by default and says what it is for. The page no longer changes width each time a setting is saved.",
              fr: "Overlays : la carte « Widgets par adresse » est repliée par défaut et dit à quoi elle sert. La page ne change plus de largeur à chaque réglage enregistré.",
              es: "Overlays: la tarjeta «Widgets por dirección» está plegada por defecto e indica para qué sirve. La página ya no cambia de ancho cada vez que se guarda un ajuste.",
              de: "Overlays: Die Karte „Widgets per Adresse“ ist standardmäßig eingeklappt und sagt, wofür sie da ist. Die Seite ändert ihre Breite nicht mehr bei jedem Speichern.",
              it: "Overlays: la scheda «Widget per indirizzo» è chiusa per impostazione predefinita e dice a cosa serve. La pagina non cambia più larghezza a ogni impostazione salvata.",
            },
          },
          {
            text: {
              en: "Radio: less repetitive. More than a hundred calls now alternate between two or three wordings; safety calls keep a single one.",
              fr: "Radio : moins répétitive. Plus d'une centaine d'annonces alternent désormais entre deux ou trois formulations ; les annonces de sécurité n'en gardent qu'une.",
              es: "Radio: menos repetitiva. Más de cien avisos alternan ahora entre dos o tres formulaciones; los avisos de seguridad conservan una sola.",
              de: "Funk: weniger eintönig. Über hundert Ansagen wechseln jetzt zwischen zwei oder drei Formulierungen; Sicherheitsansagen behalten eine einzige.",
              it: "Radio: meno ripetitiva. Più di cento annunci alternano ora due o tre formulazioni; gli avvisi di sicurezza ne mantengono una sola.",
            },
          },
          {
            text: {
              en: "Maps: the same orientation everywhere, wider than tall with the start line at the bottom. Cars are coloured by class on the Live map, and a setting keeps north up if you prefer.",
              fr: "Cartes : la même orientation partout, plus large que haute avec la ligne de départ en bas. Les voitures sont colorées par classe sur la carte Live, et un réglage garde le nord en haut si tu préfères.",
              es: "Mapas: la misma orientación en todas partes, más ancho que alto con la línea de salida abajo. Los coches se colorean por clase en el mapa Live, y un ajuste mantiene el norte arriba si lo prefieres.",
              de: "Karten: überall dieselbe Ausrichtung, breiter als hoch mit der Startlinie unten. Autos sind auf der Live-Karte nach Klasse eingefärbt, und eine Einstellung behält Norden oben, wenn du magst.",
              it: "Mappe: lo stesso orientamento ovunque, più largo che alto con la linea di partenza in basso. Le auto sono colorate per classe sulla mappa Live, e un'impostazione mantiene il nord in alto se preferisci.",
            },
          },
          {
            text: {
              en: "AI Coach: more reliable. The app works out the figures itself and the AI says when it doesn't know instead of guessing. Without AI, the engineer can still answer common driving questions.",
              fr: "Coach IA : plus fiable. L'app calcule elle-même les chiffres et l'IA dit quand elle ne sait pas au lieu de deviner. Sans IA, l'ingénieur peut quand même répondre aux questions de pilotage courantes.",
              es: "Coach IA: más fiable. La app calcula ella misma las cifras y la IA dice cuándo no lo sabe en vez de adivinar. Sin IA, el ingeniero puede responder igualmente a las preguntas de pilotaje habituales.",
              de: "KI-Coach: zuverlässiger. Die App berechnet die Zahlen selbst, und die KI sagt, wenn sie etwas nicht weiß, statt zu raten. Ohne KI kann der Ingenieur trotzdem gängige Fahrfragen beantworten.",
              it: "Coach IA: più affidabile. L'app calcola da sola i numeri e l'IA dice quando non sa invece di tirare a indovinare. Senza IA, l'ingegnere può comunque rispondere alle domande di guida più comuni.",
            },
          },
          {
            text: {
              en: "Talk to the engineer: with no AI set up, the engineer now answers by himself when he can, instead of saying that no model is selected.",
              fr: "Parler à l'ingénieur : sans IA configurée, l'ingénieur répond désormais tout seul quand il le peut, au lieu de dire qu'aucun modèle n'est sélectionné.",
              es: "Hablar con el ingeniero: sin IA configurada, el ingeniero responde ahora por sí mismo cuando puede, en vez de decir que no hay ningún modelo seleccionado.",
              de: "Mit dem Ingenieur sprechen: Ohne eingerichtete KI antwortet der Ingenieur jetzt selbst, wenn er kann, statt zu sagen, dass kein Modell ausgewählt ist.",
              it: "Parla con l'ingegnere: senza IA configurata, l'ingegnere ora risponde da solo quando può, invece di dire che nessun modello è selezionato.",
            },
          },
          {
            text: {
              en: "Radio: more concise. Fewer damage messages after a big hit and silence during your flying lap in qualifying. The engineer also asks how you want your lap times called.",
              fr: "Radio : plus concise. Moins d'annonces de dégâts après un gros choc et silence pendant ton tour lancé en qualif. L'ingénieur te demande aussi comment tu veux tes chronos.",
              es: "Radio: más concisa. Menos avisos de daños tras un golpe fuerte y silencio durante tu vuelta lanzada en clasificación. El ingeniero también te pregunta cómo quieres tus tiempos.",
              de: "Funk: knapper. Weniger Schadensmeldungen nach einem harten Einschlag und Ruhe während deiner fliegenden Runde im Qualifying. Der Ingenieur fragt auch, wie du deine Rundenzeiten hören willst.",
              it: "Radio: più concisa. Meno annunci sui danni dopo un grosso urto e silenzio durante il tuo giro lanciato in qualifica. L'ingegnere ti chiede anche come vuoi i tuoi tempi.",
            },
          },
          {
            text: {
              en: "Live map: the track is now drawn as grey asphalt, with sectors S1 / S2 / S3 easy to spot. The unreliable yellow band over the track is gone.",
              fr: "Carte Live : la piste est dessinée en asphalte gris, avec des secteurs S1 / S2 / S3 faciles à repérer. Le ruban jaune peu fiable sur le circuit a disparu.",
              es: "Mapa Live: la pista se dibuja ahora como asfalto gris, con los sectores S1 / S2 / S3 fáciles de ver. La franja amarilla poco fiable sobre el circuito ha desaparecido.",
              de: "Live-Karte: Die Strecke wird jetzt als grauer Asphalt gezeichnet, die Sektoren S1 / S2 / S3 sind gut zu erkennen. Das unzuverlässige gelbe Band über der Strecke ist weg.",
              it: "Mappa Live: la pista è ora disegnata come asfalto grigio, con i settori S1 / S2 / S3 facili da individuare. La fascia gialla poco affidabile sul circuito è sparita.",
            },
          },
          {
            en: "AI Coach: its Config section is now called “AI Coach” and the coach's button leads straight to it. The coach also tells you when the AI isn't ready instead of looking ready.",
            fr: "Coach IA : sa section de la Config s'appelle désormais « Coach IA » et le bouton du coach y mène directement. Le coach te dit aussi quand l'IA n'est pas prête au lieu d'avoir l'air prêt.",
            es: "Coach IA: su sección de Config se llama ahora «Coach IA» y el botón del coach lleva directamente a ella. El coach también te avisa cuando la IA no está lista en vez de parecerlo.",
            de: "KI-Coach: Sein Bereich in den Einstellungen heißt jetzt „KI-Coach“, und der Button des Coachs führt direkt dorthin. Der Coach sagt dir auch, wenn die KI nicht bereit ist, statt bereit zu wirken.",
            it: "Coach IA: la sua sezione in Config si chiama ora «Coach IA» e il pulsante del coach porta direttamente lì. Il coach ti dice anche quando l'IA non è pronta invece di sembrarlo.",
          },
          {
            text: {
              en: "Track map: the full outline shows as soon as cars are on track, with no need to complete a lap. The pit lane, start line and sectors are drawn too.",
              fr: "Carte du circuit : le tracé complet s'affiche dès que des voitures roulent, sans attendre un tour complet. La voie des stands, la ligne de départ et les secteurs sont aussi dessinés.",
              es: "Mapa del circuito: el trazado completo aparece en cuanto hay coches en pista, sin esperar una vuelta completa. También se dibujan el pit lane, la línea de salida y los sectores.",
              de: "Streckenkarte: Der komplette Verlauf erscheint, sobald Autos auf der Strecke sind, ohne eine volle Runde abzuwarten. Boxengasse, Startlinie und Sektoren werden ebenfalls gezeichnet.",
              it: "Mappa del circuito: il tracciato completo appare appena ci sono auto in pista, senza attendere un giro completo. Sono disegnati anche la corsia box, la linea di partenza e i settori.",
            },
          },
          {
            text: {
              en: "Race engineer: the settings are reorganised into four tabs, and every setting is still there. New “Test” button for your first name on the radio.",
              fr: "Ingénieur radio : les réglages sont réorganisés en quatre onglets, et ils sont tous toujours là. Nouveau bouton « Tester » pour ton prénom à la radio.",
              es: "Ingeniero de radio: los ajustes se reorganizan en cuatro pestañas, y siguen estando todos. Nuevo botón «Probar» para tu nombre en la radio.",
              de: "Renningenieur: Die Einstellungen sind in vier Tabs neu geordnet, und alle sind noch da. Neuer Button „Testen“ für deinen Vornamen im Funk.",
              it: "Ingegnere radio: le impostazioni sono riorganizzate in quattro schede, e ci sono ancora tutte. Nuovo pulsante «Prova» per il tuo nome alla radio.",
            },
          },
          {
            text: {
              en: "Race engineer: he talks at the right moment, no longer starting a call as you brake or turn, and chats less during races. Safety calls always get through.",
              fr: "Ingénieur de course : il parle au bon moment, sans entamer d'annonce quand tu freines ou tournes, et bavarde moins en course. Les annonces de sécurité passent toujours.",
              es: "Ingeniero de carrera: habla en el momento oportuno, sin empezar un aviso cuando frenas o giras, y charla menos en carrera. Los avisos de seguridad siempre pasan.",
              de: "Renningenieur: Er spricht im richtigen Moment, beginnt keine Ansage mehr, während du bremst oder lenkst, und redet im Rennen weniger. Sicherheitsansagen kommen immer durch.",
              it: "Ingegnere di pista: parla al momento giusto, senza iniziare un annuncio mentre freni o sterzi, e chiacchiera meno in gara. Gli avvisi di sicurezza passano sempre.",
            },
          },
          {
            text: {
              en: "Radio: you no longer miss a call. One cut off by a more urgent call is repeated once if it still matters, and the same sentence no longer keeps coming back.",
              fr: "Radio : tu ne rates plus une annonce. Celle qui est coupée par une plus urgente est redite une fois si elle est encore d'actualité, et une même phrase ne revient plus sans arrêt.",
              es: "Radio: ya no te pierdes ningún aviso. El que queda cortado por otro más urgente se repite una vez si sigue siendo válido, y una misma frase ya no vuelve una y otra vez.",
              de: "Funk: Du verpasst keine Ansage mehr. Wird eine von einer dringenderen unterbrochen, wird sie einmal wiederholt, wenn sie noch aktuell ist, und derselbe Satz kommt nicht mehr ständig wieder.",
              it: "Radio: non perdi più un annuncio. Quello interrotto da uno più urgente viene ripetuto una volta se è ancora attuale, e la stessa frase non torna più di continuo.",
            },
          },
          {
            text: {
              en: "Voice: the local voice is faster and urgent calls are ready in advance. Lap times are now read to the tenth, and frequent calls vary their wording.",
              fr: "Voix : la voix locale est plus rapide et les annonces urgentes sont prêtes d'avance. Les chronos sont dits au dixième, et les annonces fréquentes varient leurs formulations.",
              es: "Voz: la voz local es más rápida y los avisos urgentes están listos de antemano. Los tiempos se dicen a la décima, y los avisos frecuentes varían su formulación.",
              de: "Stimme: Die lokale Stimme ist schneller, und dringende Ansagen liegen schon bereit. Rundenzeiten werden auf die Zehntel genannt, und häufige Ansagen variieren ihre Formulierung.",
              it: "Voce: la voce locale è più veloce e gli annunci urgenti sono pronti in anticipo. I tempi sono detti al decimo, e gli annunci frequenti variano la formulazione.",
            },
          },
          {
            text: {
              en: "Corner coach: more honest. A tip is now judged on your time in the corner over several passes, and the coach tells you whether it helped or to forget it.",
              fr: "Coach par virage : plus honnête. Un conseil est désormais jugé sur ton temps dans le virage sur plusieurs passages, et le coach te dit s'il a aidé ou s'il faut l'oublier.",
              es: "Coach por curva: más honesto. Un consejo se juzga ahora por tu tiempo en la curva a lo largo de varios pasos, y el coach te dice si ha ayudado o si hay que olvidarlo.",
              de: "Kurven-Coach: ehrlicher. Ein Tipp wird jetzt an deiner Zeit in der Kurve über mehrere Durchfahrten gemessen, und der Coach sagt dir, ob er geholfen hat oder ob du ihn vergessen sollst.",
              it: "Coach per curva: più onesto. Un consiglio è ora giudicato sul tuo tempo in curva su più passaggi, e il coach ti dice se ha aiutato o se va dimenticato.",
            },
          },
          {
            text: {
              en: "Website: the app's presentation and the community leaderboards now live together on lmu.cparfait.ovh. The link on the Leaderboards page opens them directly.",
              fr: "Site web : la présentation de l'app et les classements communautaires sont désormais réunis sur lmu.cparfait.ovh. Le lien de la page Classements les ouvre directement.",
              es: "Sitio web: la presentación de la app y las clasificaciones de la comunidad están ahora juntas en lmu.cparfait.ovh. El enlace de la página Clasificaciones las abre directamente.",
              de: "Website: Die Vorstellung der App und die Community-Ranglisten liegen jetzt gemeinsam auf lmu.cparfait.ovh. Der Link auf der Seite Ranglisten öffnet sie direkt.",
              it: "Sito web: la presentazione dell'app e le classifiche della community sono ora riunite su lmu.cparfait.ovh. Il link nella pagina Classifiche le apre direttamente.",
            },
          },
          {
            text: {
              en: "Leaderboards: opening a combo now scrolls its row to the top of the screen, so the detail fills the window instead of spilling off the bottom.",
              fr: "Classements : ouvrir un combo fait remonter sa ligne en haut de l'écran ; le détail occupe la fenêtre au lieu de déborder en bas.",
              es: "Clasificaciones: al abrir un combo, su fila sube a la parte superior de la pantalla; el detalle ocupa la ventana en vez de salirse por abajo.",
              de: "Ranglisten: Beim Öffnen einer Kombo rückt ihre Zeile an den oberen Bildschirmrand; die Details füllen das Fenster, statt unten herauszuragen.",
              it: "Classifiche: aprendo una combo, la sua riga sale in cima allo schermo; il dettaglio occupa la finestra invece di uscire in basso.",
            },
          },
          {
            text: {
              en: "Brake overheating: at the “Engineer” rate, the alert now follows the average brake temperature instead of every braking peak, and is repeated only once the brakes have cooled down.",
              fr: "Surchauffe des freins : en débit « Ingénieur », l'alerte suit désormais la température moyenne des freins et non chaque pic de freinage, et n'est répétée qu'après refroidissement.",
              es: "Sobrecalentamiento de frenos: con el ritmo «Ingeniero», la alerta sigue ahora la temperatura media de los frenos y no cada pico de frenada, y solo se repite tras enfriarse.",
              de: "Bremsenüberhitzung: Im Tempo „Ingenieur“ richtet sich die Warnung jetzt nach der durchschnittlichen Bremstemperatur statt nach jeder Bremsspitze und kommt erst nach dem Abkühlen erneut.",
              it: "Surriscaldamento freni: con il ritmo «Ingegnere», l'avviso segue ora la temperatura media dei freni e non ogni picco di frenata, ed è ripetuto solo dopo il raffreddamento.",
            },
          },
          {
            text: {
              en: "Setups: the “By circuit” and “By car” views now name the selected circuit or car at the top, so they no longer look swapped.",
              fr: "Setups : les vues « Par circuit » et « Par voiture » nomment le circuit ou la voiture choisi en haut de page ; elles ne semblent plus inversées.",
              es: "Setups: las vistas «Por circuito» y «Por coche» indican arriba el circuito o el coche elegido; ya no parecen intercambiadas.",
              de: "Setups: Die Ansichten „Nach Strecke“ und „Nach Auto“ nennen jetzt oben die gewählte Strecke oder das gewählte Auto; sie wirken nicht mehr vertauscht.",
              it: "Setups: le viste «Per circuito» e «Per auto» indicano in alto il circuito o l'auto scelti; non sembrano più invertite.",
            },
          },
          {
            text: {
              en: "Voice coach: sharper answers to your radio questions. It answers only what you asked, starts with yes or no when that fits, and rounds figures like on the radio.",
              fr: "Coach vocal : des réponses plus nettes à tes questions radio. Il répond seulement à ce que tu demandes, commence par oui ou non quand c'est le cas, et arrondit les chiffres comme à la radio.",
              es: "Coach de voz: respuestas más claras a tus preguntas por radio. Responde solo a lo que preguntas, empieza por sí o no cuando procede y redondea las cifras como en la radio.",
              de: "Sprach-Coach: klarere Antworten auf deine Funkfragen. Er beantwortet nur, was du fragst, beginnt mit Ja oder Nein, wenn es passt, und rundet Zahlen wie im Funk.",
              it: "Coach vocale: risposte più nette alle tue domande via radio. Risponde solo a ciò che chiedi, inizia con sì o no quando serve e arrotonda i numeri come alla radio.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            text: {
              en: "Settings: the « My tools » card opens the tool list unfolded, and the settings menus are folded again each time you come back.",
              fr: "Configuration : la carte « Mes outils » ouvre la liste des outils dépliée, et les menus de la configuration sont repliés à chaque retour.",
              es: "Configuración: la tarjeta « Mis programas » abre la lista de programas desplegada, y los menús de la configuración se pliegan en cada regreso.",
              de: "Einstellungen: Die Karte « Meine Tools » öffnet die Tool-Liste aufgeklappt, und die Menüs der Einstellungen sind bei jeder Rückkehr wieder eingeklappt.",
              it: "Configurazione: la scheda « I miei programmi » apre l'elenco dei programmi espanso, e i menu della configurazione si richiudono a ogni ritorno.",
            },
          },
          {
            text: {
              en: "Class order: some LMP2s are no longer sorted after the GTEs; they now sit with the other LMP2s.",
              fr: "Ordre des classes : certaines LMP2 ne sont plus rangées après les GTE ; elles sont maintenant avec les autres LMP2.",
              es: "Orden de clases: algunos LMP2 ya no se ordenan después de los GTE; ahora aparecen con los demás LMP2.",
              de: "Klassenreihenfolge: Manche LMP2 werden nicht mehr hinter den GTE einsortiert; sie stehen jetzt bei den anderen LMP2.",
              it: "Ordine delle classi: alcune LMP2 non sono più ordinate dopo le GTE; ora stanno con le altre LMP2.",
            },
          },
          {
            text: {
              en: "AI Coach: the wind speed is no longer given to the AI with the wrong unit.",
              fr: "Coach IA : la vitesse du vent n'est plus transmise à l'IA avec la mauvaise unité.",
              es: "Coach IA: la velocidad del viento ya no se pasa a la IA con la unidad equivocada.",
              de: "KI-Coach: Die Windgeschwindigkeit wird der KI nicht mehr mit der falschen Einheit übergeben.",
              it: "Coach IA: la velocità del vento non viene più passata all'IA con l'unità sbagliata.",
            },
          },
          {
            text: {
              en: "Config: all rows now use the same text size; some titles and rows are no longer larger than the rest.",
              fr: "Config : toutes les lignes ont maintenant la même taille de texte ; certains titres et lignes ne sont plus plus gros que le reste.",
              es: "Config: todas las filas tienen ahora el mismo tamaño de texto; algunos títulos y filas ya no son más grandes que el resto.",
              de: "Einstellungen: Alle Zeilen haben jetzt dieselbe Textgröße; einige Titel und Zeilen sind nicht mehr größer als der Rest.",
              it: "Config: tutte le righe hanno ora la stessa dimensione del testo; alcuni titoli e righe non sono più grandi del resto.",
            },
          },
          {
            text: {
              en: "Telemetry: in the 3D view, the track surface no longer shows spikes, steps or twists where two parts of the circuit run close together.",
              fr: "Télémétrie : en vue 3D, la surface de piste ne présente plus de pics, de marches ni de vrilles là où deux portions du circuit se frôlent.",
              es: "Telemetría: en la vista 3D, la superficie de la pista ya no muestra picos, escalones ni torsiones donde dos partes del circuito pasan muy cerca.",
              de: "Telemetrie: In der 3D-Ansicht zeigt die Streckenoberfläche keine Spitzen, Stufen oder Verdrehungen mehr, wo zwei Streckenteile dicht nebeneinander verlaufen.",
              it: "Telemetria: nella vista 3D, la superficie della pista non mostra più picchi, gradini o torsioni dove due parti del circuito passano vicine.",
            },
          },
          {
            text: {
              en: "Multi-class races: the session list now shows your start, finish and places gained within your class. Raw game values such as “None” no longer appear.",
              fr: "Courses multiclasses : la liste des sessions affiche maintenant ton départ, ton arrivée et tes places gagnées dans ta classe. Les valeurs brutes du jeu comme « None » n'apparaissent plus.",
              es: "Carreras multiclase: la lista de sesiones muestra ahora tu salida, tu llegada y las posiciones ganadas dentro de tu clase. Los valores en bruto del juego como «None» ya no aparecen.",
              de: "Mehrklassenrennen: Die Sitzungsliste zeigt Start, Ziel und gewonnene Plätze jetzt innerhalb deiner Klasse. Rohwerte aus dem Spiel wie „None“ erscheinen nicht mehr.",
              it: "Gare multiclasse: l'elenco delle sessioni mostra ora partenza, arrivo e posizioni guadagnate nella tua classe. I valori grezzi del gioco come «None» non compaiono più.",
            },
          },
          {
            text: {
              en: "Setups: accented characters are no longer garbled when you edit a setup saved by the game, and a setup page left open stays valid after a rescan.",
              fr: "Setups : les accents ne sont plus abîmés quand tu modifies un setup enregistré par le jeu, et une page de setup restée ouverte reste valide après un rescan.",
              es: "Setups: los acentos ya no se estropean al editar un setup guardado por el juego, y una página de setup que quedó abierta sigue siendo válida tras un reescaneo.",
              de: "Setups: Umlaute und Akzente gehen nicht mehr kaputt, wenn du ein vom Spiel gespeichertes Setup bearbeitest, und eine offen gelassene Setup-Seite bleibt nach einem Neuscan gültig.",
              it: "Setups: gli accenti non vengono più rovinati quando modifichi un setup salvato dal gioco, e una pagina di setup lasciata aperta resta valida dopo una nuova scansione.",
            },
          },
          {
            text: {
              en: "Confirmation windows: they now work fully with the keyboard, and pressing Enter by reflex no longer deletes anything. The app also loads less at startup.",
              fr: "Fenêtres de confirmation : elles se pilotent entièrement au clavier, et un appui réflexe sur Entrée ne supprime plus rien. L'app charge aussi moins de choses au démarrage.",
              es: "Ventanas de confirmación: ahora se manejan por completo con el teclado, y pulsar Intro por reflejo ya no borra nada. La app también carga menos al arrancar.",
              de: "Bestätigungsfenster: Sie lassen sich jetzt komplett per Tastatur bedienen, und ein reflexartiges Enter löscht nichts mehr. Die App lädt beim Start außerdem weniger.",
              it: "Finestre di conferma: ora si usano interamente da tastiera, e premere Invio d'istinto non elimina più nulla. L'app carica anche meno all'avvio.",
            },
          },
          {
            text: {
              en: "Tablet race control: its settings now say that the link with the tablet is not encrypted. Use it on your home network and turn it off on a shared one.",
              fr: "Régie tablette : ses réglages indiquent maintenant que la liaison avec la tablette n'est pas chiffrée. Utilise-la sur ton réseau domestique et désactive-la sur un réseau partagé.",
              es: "Control de carrera en tablet: sus ajustes indican ahora que la conexión con la tablet no está cifrada. Úsalo en tu red doméstica y desactívalo en una red compartida.",
              de: "Tablet-Rennleitung: Die Einstellungen weisen jetzt darauf hin, dass die Verbindung zum Tablet nicht verschlüsselt ist. Nutze sie im Heimnetz und schalte sie in einem geteilten Netz aus.",
              it: "Regia su tablet: le sue impostazioni indicano ora che il collegamento con il tablet non è cifrato. Usala sulla tua rete di casa e disattivala su una rete condivisa.",
            },
          },
          {
            text: {
              en: "Results: an unreadable or incomplete results file no longer makes an already imported session disappear, and the link between a setup and its reference session is no longer broken.",
              fr: "Résultats : un fichier de résultats illisible ou incomplet ne fait plus disparaître une session déjà importée, et le lien entre un setup et sa session de référence ne se casse plus.",
              es: "Resultados: un archivo de resultados ilegible o incompleto ya no hace desaparecer una sesión ya importada, y el vínculo entre un setup y su sesión de referencia ya no se rompe.",
              de: "Ergebnisse: Eine unlesbare oder unvollständige Ergebnisdatei lässt eine bereits importierte Sitzung nicht mehr verschwinden, und die Verknüpfung zwischen Setup und Referenzsitzung geht nicht mehr verloren.",
              it: "Risultati: un file dei risultati illeggibile o incompleto non fa più sparire una sessione già importata, e il legame tra un setup e la sua sessione di riferimento non si rompe più.",
            },
          },
          {
            text: {
              en: "Purge of empty sessions: it no longer freezes the app when none of your sessions is recognised, and no longer deletes a results file changed since the last scan.",
              fr: "Purge des sessions vides : elle ne fige plus l'app quand aucune de tes sessions n'est reconnue, et ne supprime plus un fichier de résultats modifié depuis le dernier scan.",
              es: "Purga de sesiones vacías: ya no bloquea la app cuando no se reconoce ninguna de tus sesiones, y ya no borra un archivo de resultados modificado desde el último escaneo.",
              de: "Leere Sitzungen bereinigen: Die App friert nicht mehr ein, wenn keine deiner Sitzungen erkannt wird, und eine seit dem letzten Scan geänderte Ergebnisdatei wird nicht mehr gelöscht.",
              it: "Pulizia delle sessioni vuote: non blocca più l'app quando nessuna delle tue sessioni è riconosciuta, e non elimina più un file dei risultati modificato dopo l'ultima scansione.",
            },
          },
          {
            text: {
              en: "Radio: “Big lock-up, possible flat spot” no longer comes back too often. It is called only under braking, and once per wheel until your next tyre change.",
              fr: "Radio : « Gros blocage, plat possible » ne revient plus trop souvent. L'annonce n'est faite qu'au freinage, et une seule fois par roue jusqu'au prochain changement de pneus.",
              es: "Radio: «Gran bloqueo, posible plano» ya no se repite demasiado. Solo se avisa en frenada, y una vez por rueda hasta tu próximo cambio de neumáticos.",
              de: "Funk: „Starker Verbremser, möglicher Bremsplatten“ kommt nicht mehr zu oft. Die Ansage fällt nur noch beim Bremsen und einmal pro Rad bis zum nächsten Reifenwechsel.",
              it: "Radio: «Grosso bloccaggio, possibile spiattellamento» non torna più troppo spesso. L'annuncio arriva solo in frenata, e una volta per ruota fino al prossimo cambio gomme.",
            },
          },
          {
            text: {
              en: "Track welcome: it comes back on a new event with the same track and car, plays with less delay, and is no longer cancelled by an unreadable past race.",
              fr: "Accueil au circuit : il revient à une nouvelle épreuve avec le même circuit et la même voiture, part avec moins de délai, et n'est plus annulé par une ancienne course illisible.",
              es: "Bienvenida al circuito: vuelve en un nuevo evento con el mismo circuito y coche, suena con menos retraso y ya no la cancela una carrera antigua ilegible.",
              de: "Begrüßung an der Strecke: Sie kommt bei einem neuen Event mit gleicher Strecke und gleichem Auto wieder, startet mit weniger Verzögerung und fällt nicht mehr wegen eines unlesbaren alten Rennens aus.",
              it: "Benvenuto al circuito: torna in un nuovo evento con lo stesso circuito e la stessa auto, parte con meno ritardo e non viene più annullato da una vecchia gara illeggibile.",
            },
          },
          {
            text: {
              en: "Green flag: the engineer no longer calls it when you arrive on a session that is already green. He still calls race starts and restarts.",
              fr: "Drapeau vert : l'ingénieur ne l'annonce plus quand tu arrives sur une séance déjà au vert. Il l'annonce toujours aux départs et aux relances.",
              es: "Bandera verde: el ingeniero ya no la anuncia cuando llegas a una sesión que ya está en verde. Sigue anunciándola en las salidas y las relanzadas.",
              de: "Grüne Flagge: Der Ingenieur sagt sie nicht mehr an, wenn du in eine Session kommst, die schon grün ist. Bei Rennstarts und Restarts sagt er sie weiterhin an.",
              it: "Bandiera verde: l'ingegnere non la annuncia più quando arrivi in una sessione già in verde. La annuncia ancora alle partenze e alle ripartenze.",
            },
          },
          {
            text: {
              en: "Track welcome: it no longer stays silent when you arrive in the garage.",
              fr: "Accueil au circuit : il ne reste plus muet quand tu arrives au garage.",
              es: "Bienvenida al circuito: ya no se queda en silencio cuando llegas al garaje.",
              de: "Begrüßung an der Strecke: Sie bleibt nicht mehr stumm, wenn du in der Garage ankommst.",
              it: "Benvenuto al circuito: non resta più muto quando arrivi in garage.",
            },
          },
          {
            text: {
              en: "Setups: a file created by the app can no longer cause a setting value to be matched with the wrong text.",
              fr: "Setups : un fichier créé par l'app ne peut plus faire associer une valeur de réglage au mauvais texte.",
              es: "Setups: un archivo creado por la app ya no puede hacer que un valor de ajuste se asocie al texto equivocado.",
              de: "Setups: Eine von der App erstellte Datei kann nicht mehr dazu führen, dass ein Einstellwert dem falschen Text zugeordnet wird.",
              it: "Setups: un file creato dall'app non può più far associare un valore di regolazione al testo sbagliato.",
            },
          },
          {
            text: {
              en: "Microphone: voice notes now work with “Microphone always ready” turned off, and a microphone plugged in after launch is picked up by itself.",
              fr: "Micro : les notes vocales marchent aussi avec « Micro prêt en permanence » décoché, et un micro branché après le lancement est pris en compte tout seul.",
              es: "Micrófono: las notas de voz funcionan también con «Micrófono siempre listo» desactivado, y un micrófono conectado tras el inicio se detecta solo.",
              de: "Mikrofon: Sprachnotizen funktionieren jetzt auch, wenn „Mikrofon immer bereit“ aus ist, und ein nach dem Start angeschlossenes Mikrofon wird von selbst erkannt.",
              it: "Microfono: le note vocali funzionano anche con «Microfono sempre pronto» disattivato, e un microfono collegato dopo l'avvio viene rilevato da solo.",
            },
          },
          {
            text: {
              en: "Microphone: without voice announcements, it no longer stays open all the time and Alt+C and Alt+T are no longer taken. No more microphone error at every start.",
              fr: "Micro : sans annonces vocales, il ne reste plus ouvert en permanence et Alt+C et Alt+T ne sont plus réservés. Plus de message d'erreur micro à chaque lancement.",
              es: "Micrófono: sin anuncios de voz, ya no queda abierto todo el tiempo y Alt+C y Alt+T ya no quedan reservados. Se acabó el error de micrófono en cada inicio.",
              de: "Mikrofon: Ohne Sprachansagen bleibt es nicht mehr dauerhaft offen, und Alt+C und Alt+T sind nicht mehr belegt. Keine Mikrofon-Fehlermeldung mehr bei jedem Start.",
              it: "Microfono: senza annunci vocali non resta più sempre aperto e Alt+C e Alt+T non sono più occupati. Niente più errore del microfono a ogni avvio.",
            },
          },
          {
            text: {
              en: "Wake word: the app now warns you when the speech model is missing, and the word turns on by itself once it is downloaded. The missing-voice banner goes away as soon as a voice is installed.",
              fr: "Mot déclencheur : l'app te prévient quand le modèle vocal manque, et le mot s'active tout seul une fois celui-ci téléchargé. Le bandeau « voix manquante » disparaît dès qu'une voix est installée.",
              es: "Palabra de activación: la app te avisa cuando falta el modelo de voz, y la palabra se activa sola una vez descargado. El aviso de voz ausente desaparece en cuanto se instala una voz.",
              de: "Aktivierungswort: Die App warnt dich jetzt, wenn das Sprachmodell fehlt, und das Wort schaltet sich nach dem Download von selbst ein. Der Hinweis auf die fehlende Stimme verschwindet, sobald eine installiert ist.",
              it: "Parola di attivazione: l'app ti avvisa quando manca il modello vocale, e la parola si attiva da sola una volta scaricato. L'avviso di voce mancante sparisce appena una voce è installata.",
            },
          },
          {
            text: {
              en: "Setups: the garage text now follows the setting written to the file, and saving a manual edit no longer overwrites settings you changed in the game in the meantime.",
              fr: "Setups : le texte du garage suit maintenant le réglage écrit dans le fichier, et enregistrer une édition manuelle n'écrase plus les réglages que tu as retouchés dans le jeu entre-temps.",
              es: "Setups: el texto del garaje sigue ahora el ajuste escrito en el archivo, y guardar una edición manual ya no sobrescribe los ajustes que cambiaste en el juego entretanto.",
              de: "Setups: Der Garagentext folgt jetzt der in die Datei geschriebenen Einstellung, und das Speichern einer manuellen Änderung überschreibt nicht mehr, was du inzwischen im Spiel geändert hast.",
              it: "Setups: il testo del garage segue ora la regolazione scritta nel file, e salvare una modifica manuale non sovrascrive più le regolazioni che hai cambiato nel gioco nel frattempo.",
            },
          },
          {
            text: {
              en: "Purple sectors: purple now means “class best of the session” everywhere, no longer just the best of the latest sectors.",
              fr: "Secteurs violets : le violet veut maintenant dire partout « meilleur de la classe sur la session », et non plus le meilleur des derniers secteurs.",
              es: "Sectores morados: el morado significa ahora en todas partes «mejor de la clase en la sesión», y ya no el mejor de los últimos sectores.",
              de: "Lila Sektoren: Lila bedeutet jetzt überall „Klassenbester der Session“ und nicht mehr nur der beste der letzten Sektoren.",
              it: "Settori viola: il viola ora significa ovunque «migliore della classe nella sessione», e non più il migliore degli ultimi settori.",
            },
          },
          {
            text: {
              en: "Tablet race control: the map no longer draws straight lines across an incomplete track and keeps the start at the bottom. The table header stays visible and the table scrolls both ways.",
              fr: "Régie tablette : la carte ne trace plus de lignes droites à travers un circuit incomplet et garde le départ en bas. L'en-tête du tableau reste visible et le tableau défile dans les deux sens.",
              es: "Control de carrera en tablet: el mapa ya no traza líneas rectas a través de un circuito incompleto y mantiene la salida abajo. La cabecera de la tabla sigue visible y la tabla se desplaza en ambos sentidos.",
              de: "Tablet-Rennleitung: Die Karte zieht keine geraden Linien mehr quer durch eine unvollständige Strecke und behält den Start unten. Der Tabellenkopf bleibt sichtbar, und die Tabelle scrollt in beide Richtungen.",
              it: "Regia su tablet: la mappa non traccia più linee rette attraverso un circuito incompleto e mantiene la partenza in basso. L'intestazione della tabella resta visibile e la tabella scorre nei due sensi.",
            },
          },
          {
            text: {
              en: "Radio: the lap target in the debrief is never a time you've already beaten, and “best lap” answers within your class. Testing the engineer no longer crashes.",
              fr: "Radio : l'objectif de chrono du débrief n'est jamais un temps déjà battu, et « meilleur tour » répond dans ta classe. Tester l'ingénieur ne plante plus.",
              es: "Radio: el objetivo de tiempo del debrief nunca es un tiempo que ya has batido, y «mejor vuelta» responde dentro de tu clase. Probar el ingeniero ya no falla.",
              de: "Funk: Das Rundenzeitziel im Debrief ist nie eine Zeit, die du schon unterboten hast, und „beste Runde“ antwortet innerhalb deiner Klasse. Der Ingenieur-Test stürzt nicht mehr ab.",
              it: "Radio: l'obiettivo di tempo nel debrief non è mai un tempo che hai già battuto, e «giro migliore» risponde all'interno della tua classe. Provare l'ingegnere non va più in crash.",
            },
          },
          {
            text: {
              en: "Strategy: pit menu errors now appear in your language and say what actually happened, instead of a message in French.",
              fr: "Stratégie : les erreurs du menu des stands s'affichent dans ta langue et disent ce qui s'est vraiment passé, au lieu d'un message toujours en français.",
              es: "Estrategia: los errores del menú de boxes aparecen ahora en tu idioma y dicen lo que ha pasado realmente, en vez de un mensaje en francés.",
              de: "Strategie: Fehler im Boxenmenü erscheinen jetzt in deiner Sprache und sagen, was wirklich passiert ist, statt einer Meldung auf Französisch.",
              it: "Strategia: gli errori del menu box appaiono ora nella tua lingua e dicono cosa è successo davvero, invece di un messaggio in francese.",
            },
          },
          {
            text: {
              en: "Pit menu: the app now only reads it when you are on track, as Le Mans Ultimate can crash when queried in the garage or in menus. A setting restores the previous behaviour.",
              fr: "Menu des stands : l'app ne le lit plus qu'en piste, car Le Mans Ultimate peut planter quand on l'interroge au garage ou dans les menus. Un réglage rétablit l'ancien comportement.",
              es: "Menú de boxes: la app ya solo lo lee en pista, porque Le Mans Ultimate puede cerrarse si se le consulta en el garaje o en los menús. Un ajuste recupera el comportamiento anterior.",
              de: "Boxenmenü: Die App liest es nur noch auf der Strecke, da Le Mans Ultimate bei Abfragen in der Garage oder in den Menüs abstürzen kann. Eine Einstellung stellt das alte Verhalten wieder her.",
              it: "Menu dei box: l'app lo legge ormai solo in pista, perché Le Mans Ultimate può andare in crash se interrogato in garage o nei menu. Un'impostazione ripristina il comportamento precedente.",
            },
          },
          {
            text: {
              en: "Steam sign-in: the text now makes clear that your Steam ID is kept to show your avatar, unless you remove it.",
              fr: "Connexion Steam : le texte précise maintenant que ton identifiant Steam est gardé pour afficher ton avatar, sauf si tu le retires.",
              es: "Inicio de sesión con Steam: el texto ahora aclara que tu ID de Steam se guarda para mostrar tu avatar, salvo que lo quites.",
              de: "Steam-Anmeldung: Der Text stellt jetzt klar, dass deine Steam-ID gespeichert wird, um deinen Avatar anzuzeigen, sofern du sie nicht entfernst.",
              it: "Accesso con Steam: il testo ora precisa che il tuo ID Steam viene conservato per mostrare il tuo avatar, a meno che tu non lo rimuova.",
            },
          },
          {
            text: {
              en: "Engineer: saving a race in LMU or reloading a save no longer makes him announce a retirement.",
              fr: "Ingénieur : sauvegarder une course dans LMU ou recharger une sauvegarde ne lui fait plus annoncer un abandon.",
              es: "Ingeniero: guardar una carrera en LMU o recargar una partida guardada ya no le hace anunciar un abandono.",
              de: "Renningenieur: Wenn du ein Rennen in LMU speicherst oder einen Spielstand lädst, meldet er keinen Ausfall mehr.",
              it: "Ingegnere: salvare una gara in LMU o ricaricare un salvataggio non gli fa più annunciare un ritiro.",
            },
          },
          {
            text: {
              en: "Pit window reminders: an “ok” said for something else no longer silences them when no pit window had been announced.",
              fr: "Rappels de fenêtre d'arrêt : un « ok » dit pour autre chose ne les coupe plus quand aucune fenêtre n'avait été annoncée.",
              es: "Avisos de ventana de parada: un «ok» dicho por otro motivo ya no los silencia si no se había anunciado ninguna ventana.",
              de: "Boxenfenster-Erinnerungen: Ein „Ok“ für etwas anderes schaltet sie nicht mehr stumm, wenn kein Boxenfenster angesagt wurde.",
              it: "Promemoria finestra pit: un «ok» detto per altro non li zittisce più se nessuna finestra era stata annunciata.",
            },
          },
          {
            text: {
              en: "Engineer: quieter and more relevant. No lap time after the out-lap, no “under attack” in practice and qualifying, no sector deltas in races. The “Full” call-out rate keeps the previous behaviour.",
              fr: "Ingénieur : plus juste et moins bavard. Plus de chrono après le tour de sortie, plus de « sous attaque » en essais et en qualif, plus d'écart à chaque secteur en course. Le débit « Complet » reste comme avant.",
              es: "Ingeniero: más acertado y menos hablador. Sin tiempo tras la vuelta de salida, sin «bajo ataque» en libres y clasificación, sin diferencias por sector en carrera. El ritmo «Completo» sigue como antes.",
              de: "Renningenieur: ruhiger und treffender. Keine Rundenzeit nach der Outlap, kein „unter Druck“ in Training und Qualifying, keine Sektorabstände im Rennen. Die Ansagedichte „Voll“ bleibt wie bisher.",
              it: "Ingegnere: più preciso e meno loquace. Niente tempo dopo il giro di uscita, niente «sotto attacco» in prove e qualifica, niente distacchi a ogni settore in gara. Il ritmo «Completo» resta come prima.",
            },
          },
          {
            text: {
              en: "Online AI voice: when your API key lacks a permission, the app now tells you which one and where to enable it, instead of a raw error.",
              fr: "Voix IA en ligne : quand ta clé API n'a pas tous les droits, l'app indique quelle permission manque et où l'activer, au lieu d'une erreur brute.",
              es: "Voz IA en línea: si a tu clave API le falta un permiso, la app indica cuál y dónde activarlo, en vez de mostrar un error en bruto.",
              de: "Online-KI-Stimme: Fehlt deinem API-Schlüssel eine Berechtigung, sagt dir die App jetzt, welche und wo du sie aktivierst, statt eine rohe Fehlermeldung zu zeigen.",
              it: "Voce IA online: se alla tua chiave API manca un permesso, l'app indica quale e dove attivarlo, invece di un errore grezzo.",
            },
          },
          {
            text: {
              en: "Voice: after a failed announcement, the app no longer stays on the Windows voice until restart; the local voice returns as soon as a voice is downloaded or chosen.",
              fr: "Voix : après une annonce ratée, l'app ne reste plus sur la voix Windows jusqu'au redémarrage ; la voix locale revient dès qu'une voix est téléchargée ou choisie.",
              es: "Voz: tras un anuncio fallido, la app ya no se queda con la voz de Windows hasta reiniciar; la voz local vuelve en cuanto descargas o eliges una voz.",
              de: "Stimme: Nach einer fehlgeschlagenen Ansage bleibt die App nicht mehr bis zum Neustart bei der Windows-Stimme; die lokale Stimme ist zurück, sobald eine Stimme heruntergeladen oder gewählt wird.",
              it: "Voce: dopo un annuncio fallito, l'app non resta più sulla voce di Windows fino al riavvio; la voce locale torna appena scarichi o scegli una voce.",
            },
          },
          {
            text: {
              en: "AI coach: some free models no longer return an empty reply to quick requests such as the setup audit or setup comparison.",
              fr: "Coach IA : certains modèles gratuits ne renvoient plus une réponse vide aux demandes courtes, comme l'audit ou la comparaison de setups.",
              es: "Coach IA: algunos modelos gratuitos ya no devuelven una respuesta vacía a las peticiones cortas, como la auditoría o la comparación de setups.",
              de: "KI-Coach: Manche kostenlosen Modelle liefern bei kurzen Anfragen wie Setup-Audit oder Setup-Vergleich keine leere Antwort mehr.",
              it: "Coach IA: alcuni modelli gratuiti non restituiscono più una risposta vuota alle richieste brevi, come l'audit o il confronto dei setup.",
            },
          },
          {
            text: {
              en: "Telemetry: corners are detected again in recent recordings, so weak spots, the corner list and the theoretical best are back.",
              fr: "Télémétrie : les virages sont de nouveau détectés dans les enregistrements récents ; les points faibles, la liste des virages et le meilleur théorique reviennent.",
              es: "Telemetría: las curvas vuelven a detectarse en las grabaciones recientes; regresan los puntos débiles, la lista de curvas y la mejor vuelta teórica.",
              de: "Telemetrie: Kurven werden in neuen Aufzeichnungen wieder erkannt; Schwachstellen, Kurvenliste und theoretische Bestzeit sind zurück.",
              it: "Telemetria: le curve vengono di nuovo rilevate nelle registrazioni recenti; tornano i punti deboli, l'elenco delle curve e il miglior giro teorico.",
            },
          },
          {
            text: {
              en: "Setups: the quick view is no longer empty, the setup assistant now suggests wings, and the +/− buttons start from the right click on a setting left at default.",
              fr: "Setups : l'aperçu rapide n'est plus vide, l'assistant setup propose enfin les ailerons, et les boutons +/− partent du bon cran sur un réglage resté par défaut.",
              es: "Setups: la vista rápida ya no está vacía, el asistente de setup por fin propone los alerones y los botones +/− parten del clic correcto en un ajuste dejado por defecto.",
              de: "Setups: Die Schnellansicht ist nicht mehr leer, der Setup-Assistent schlägt jetzt auch Flügel vor, und die +/−-Tasten starten bei Standardwerten am richtigen Klick.",
              it: "Setups: l'anteprima rapida non è più vuota, l'assistente setup propone finalmente le ali e i pulsanti +/− partono dal clic giusto su una regolazione lasciata di default.",
            },
          },
          {
            text: {
              en: "Leaderboards: your laps on the latest game version no longer wait days to show up. Your best laps are sent first, and your whole history now goes out.",
              fr: "Classements : tes tours sur la dernière version du jeu n'attendent plus plusieurs jours avant d'apparaître. Tes meilleurs tours partent en premier, et tout ton historique est envoyé.",
              es: "Clasificaciones: tus vueltas en la última versión del juego ya no tardan días en aparecer. Tus mejores vueltas se envían primero y se sube todo tu historial.",
              de: "Bestenlisten: Deine Runden mit der neuesten Spielversion erscheinen nicht mehr erst nach Tagen. Deine besten Runden werden zuerst gesendet, und dein gesamter Verlauf wird übertragen.",
              it: "Classifiche: i tuoi giri sull'ultima versione del gioco non aspettano più giorni prima di comparire. I tuoi giri migliori partono per primi e viene inviato tutto lo storico.",
            },
          },
          {
            text: {
              en: "Coach tab: opening it for a session no longer freezes the window for a moment, and a question sent while it loads is no longer added twice.",
              fr: "Onglet Coach : l'ouvrir sur une session ne fige plus la fenêtre un moment, et une question envoyée pendant le chargement n'est plus ajoutée deux fois.",
              es: "Pestaña Coach: abrirla en una sesión ya no congela la ventana un momento, y una pregunta enviada durante la carga ya no se añade dos veces.",
              de: "Coach-Tab: Das Öffnen in einer Session friert das Fenster nicht mehr kurz ein, und eine während des Ladens gesendete Frage wird nicht mehr doppelt hinzugefügt.",
              it: "Scheda Coach: aprirla in una sessione non blocca più la finestra per un momento, e una domanda inviata durante il caricamento non viene più aggiunta due volte.",
            },
          },
          {
            text: {
              en: "AI coach: it can now compare your cars on a track, as it knows your best lap with every car you've driven there. Comparison questions during a race use your records too.",
              fr: "Coach IA : il sait maintenant comparer tes voitures sur un circuit, car il connaît ton meilleur tour avec chaque voiture pilotée. En course, les questions de comparaison utilisent aussi tes records.",
              es: "Coach IA: ahora puede comparar tus coches en un circuito, porque conoce tu mejor vuelta con cada coche que has pilotado allí. En carrera, las preguntas de comparación también usan tus récords.",
              de: "KI-Coach: Er kann jetzt deine Autos auf einer Strecke vergleichen, weil er deine beste Runde mit jedem dort gefahrenen Auto kennt. Im Rennen nutzen Vergleichsfragen auch deine Rekorde.",
              it: "Coach IA: ora sa confrontare le tue auto su un circuito, perché conosce il tuo miglior giro con ogni auto guidata lì. In gara, le domande di confronto usano anche i tuoi record.",
            },
          },
          {
            text: {
              en: "AI answers: “Test the AI” and answers to your spoken questions no longer show the model's draft reasoning instead of the answer.",
              fr: "Réponses de l'IA : « Tester l'IA » et les réponses à tes questions orales n'affichent plus le brouillon de réflexion du modèle à la place de la réponse.",
              es: "Respuestas de la IA: «Probar la IA» y las respuestas a tus preguntas habladas ya no muestran el borrador de razonamiento del modelo en lugar de la respuesta.",
              de: "KI-Antworten: „KI testen“ und die Antworten auf deine gesprochenen Fragen zeigen nicht mehr die Gedankenskizze des Modells statt der Antwort.",
              it: "Risposte dell'IA: «Prova l'IA» e le risposte alle tue domande a voce non mostrano più la bozza di ragionamento del modello al posto della risposta.",
            },
          },
          {
            text: {
              en: "AI voice: quick replies to your questions, wheel buttons and commands now use the AI voice. “Prepare the voice” covers every fixed engineer phrase: run it again once.",
              fr: "Voix IA : les réponses rapides à tes questions, boutons et commandes passent par la voix IA. « Préparer la voix » couvre toutes les phrases fixes de l'ingénieur : relance-la une fois.",
              es: "Voz IA: las respuestas rápidas a tus preguntas, botones y comandos usan ahora la voz IA. «Preparar la voz» cubre todas las frases fijas del ingeniero: ejecútala una vez más.",
              de: "KI-Stimme: Kurze Antworten auf deine Fragen, Tasten und Befehle kommen jetzt mit der KI-Stimme. „Stimme vorbereiten“ deckt alle festen Sätze des Ingenieurs ab: Starte es einmal neu.",
              it: "Voce IA: le risposte rapide a domande, pulsanti e comandi usano ora la voce IA. «Prepara la voce» copre tutte le frasi fisse dell'ingegnere: rilanciala una volta.",
            },
          },
          {
            text: {
              en: "Config › Race engineer: wheel and gamepad buttons now sit right under the keyboard shortcuts, where they are easier to find.",
              fr: "Config › Ingénieur radio : les boutons du volant ou de la manette sont maintenant juste sous les raccourcis clavier, plus faciles à trouver.",
              es: "Config › Ingeniero de radio: los botones del volante o del mando están ahora justo debajo de los atajos de teclado, más fáciles de encontrar.",
              de: "Einstellungen › Renningenieur: Lenkrad- und Gamepad-Tasten stehen jetzt direkt unter den Tastenkürzeln und sind leichter zu finden.",
              it: "Config › Ingegnere radio: i pulsanti del volante o del gamepad sono ora subito sotto le scorciatoie da tastiera, più facili da trovare.",
            },
          },
          {
            text: {
              en: "Lock-up alert: it no longer goes off on every firm braking, only on a real, long lock-up. The previous behaviour remains in Config › Race engineer › Race info.",
              fr: "Alerte de blocage : elle ne se déclenche plus à chaque freinage appuyé, seulement sur un vrai blocage prolongé. L'ancien comportement reste dans Config › Ingénieur radio › Infos de course.",
              es: "Alerta de bloqueo: ya no salta en cada frenada fuerte, solo en un bloqueo real y prolongado. El comportamiento anterior sigue en Config › Ingeniero de radio › Info de carrera.",
              de: "Blockier-Warnung: Sie kommt nicht mehr bei jedem harten Bremsen, nur noch bei echtem, längerem Blockieren. Das alte Verhalten bleibt unter Einstellungen › Renningenieur › Renninfos.",
              it: "Avviso di bloccaggio: non scatta più a ogni frenata decisa, solo con un vero bloccaggio prolungato. Il comportamento precedente resta in Config › Ingegnere radio › Info di gara.",
            },
          },
          {
            text: {
              en: "Voice questions: spoken numbers such as seventy, eighty or ninety are now understood, in every language.",
              fr: "Questions à la voix : les nombres comme soixante-dix ou quatre-vingt-treize sont maintenant compris, dans toutes les langues.",
              es: "Preguntas por voz: ahora se entienden números como setenta, ochenta o noventa, en todos los idiomas.",
              de: "Sprachfragen: Gesprochene Zahlen wie siebzig oder dreiundneunzig werden jetzt verstanden, in allen Sprachen.",
              it: "Domande a voce: i numeri come settanta, ottanta o novanta ora vengono capiti, in tutte le lingue.",
            },
          },
          {
            text: {
              en: "AI voice: “Prepare the voice” now also covers the safety car call and the advice to switch to wets or slicks.",
              fr: "Voix IA : « Préparer la voix » couvre aussi l'annonce de la voiture de sécurité et les conseils de passage aux pneus pluie ou slicks.",
              es: "Voz IA: «Preparar la voz» también cubre el aviso del coche de seguridad y los consejos de cambio a neumáticos de lluvia o slicks.",
              de: "KI-Stimme: „Stimme vorbereiten“ umfasst jetzt auch die Safety-Car-Ansage und die Hinweise zum Wechsel auf Regenreifen oder Slicks.",
              it: "Voce IA: «Prepara la voce» copre anche l'annuncio della safety car e i consigli di passaggio a gomme da pioggia o slick.",
            },
          },
          {
            text: {
              en: "AI voice: the “Default” button is hidden when the chosen voice already is the default one.",
              fr: "Voix IA : le bouton « Par défaut » est masqué quand la voix choisie est déjà celle par défaut.",
              es: "Voz IA: el botón «Por defecto» se oculta cuando la voz elegida ya es la predeterminada.",
              de: "KI-Stimme: Die Schaltfläche „Standard“ wird ausgeblendet, wenn die gewählte Stimme bereits die Standardstimme ist.",
              it: "Voce IA: il pulsante «Predefinita» è nascosto quando la voce scelta è già quella predefinita.",
            },
          },
          {
            text: {
              en: "Race engineer: once a voice is downloaded from the list, the “Download” banner at the top no longer offers it again.",
              fr: "Ingénieur radio : une fois une voix téléchargée depuis la liste, le bandeau « Télécharger » du haut ne la propose plus à nouveau.",
              es: "Ingeniero de radio: una vez descargada una voz desde la lista, el aviso «Descargar» de arriba ya no la vuelve a ofrecer.",
              de: "Renningenieur: Ist eine Stimme aus der Liste heruntergeladen, bietet das Banner „Herunterladen“ oben sie nicht erneut an.",
              it: "Ingegnere radio: una volta scaricata una voce dall'elenco, il banner «Scarica» in alto non la ripropone più.",
            },
          },
          {
            text: {
              en: "Corner names: Interlagos no longer picks up Spa's official corner names.",
              fr: "Noms des virages : Interlagos ne prend plus les noms de virages officiels de Spa.",
              es: "Nombres de curvas: Interlagos ya no toma los nombres oficiales de las curvas de Spa.",
              de: "Kurvennamen: Interlagos übernimmt nicht mehr die offiziellen Kurvennamen von Spa.",
              it: "Nomi delle curve: Interlagos non prende più i nomi ufficiali delle curve di Spa.",
            },
          },
          {
            text: {
              en: "Startup: a badly damaged local database no longer prevents the app from starting. The file is set aside and the welcome screen explains what happened.",
              fr: "Démarrage : une base locale abîmée n'empêche plus l'app de démarrer. Le fichier est mis de côté et l'accueil t'explique ce qui s'est passé.",
              es: "Inicio: una base de datos local dañada ya no impide que la app arranque. El archivo se aparta y la pantalla de inicio te explica lo ocurrido.",
              de: "Start: Eine stark beschädigte lokale Datenbank verhindert den Start der App nicht mehr. Die Datei wird beiseitegelegt und der Startbildschirm erklärt, was passiert ist.",
              it: "Avvio: un database locale danneggiato non impedisce più all'app di avviarsi. Il file viene messo da parte e la schermata iniziale ti spiega cosa è successo.",
            },
          },
          {
            text: {
              en: "Track limits: the lap number was one too low; it now shows the lap the event happened in.",
              fr: "Limites de piste : le numéro de tour était décalé d'un tour ; il indique maintenant le tour où l'événement a eu lieu.",
              es: "Límites de pista: el número de vuelta iba una vuelta por detrás; ahora indica la vuelta en la que ocurrió el evento.",
              de: "Streckengrenzen: Die Rundennummer war um eine Runde zu niedrig; sie zeigt jetzt die Runde, in der das Ereignis passiert ist.",
              it: "Limiti della pista: il numero del giro era indietro di un giro; ora indica il giro in cui è avvenuto l'evento.",
            },
          },
          {
            text: {
              en: "AI coach: when you ask a question after an analysis, the window now scrolls to your question instead of staying at the top.",
              fr: "Coach IA : quand tu poses une question après une analyse, la fenêtre défile jusqu'à ta question au lieu de rester en haut.",
              es: "Coach IA: cuando haces una pregunta tras un análisis, la ventana se desplaza hasta tu pregunta en lugar de quedarse arriba.",
              de: "KI-Coach: Stellst du nach einer Analyse eine Frage, scrollt das Fenster jetzt zu deiner Frage, statt oben zu bleiben.",
              it: "Coach IA: quando fai una domanda dopo un'analisi, la finestra scorre fino alla tua domanda invece di restare in alto.",
            },
          },
          {
            text: {
              en: "AI coach after a session: it now gets correct fuel, track length and lap limit data, and consistency is only computed on clean laps.",
              fr: "Coach IA après une session : il reçoit maintenant des données justes pour le carburant, la longueur du circuit et la limite de tours, et la régularité ne se calcule que sur les tours propres.",
              es: "Coach IA tras una sesión: ahora recibe datos correctos de combustible, longitud del circuito y límite de vueltas, y la regularidad solo se calcula con vueltas limpias.",
              de: "KI-Coach nach einer Session: Er erhält jetzt korrekte Daten zu Kraftstoff, Streckenlänge und Rundenlimit, und die Konstanz wird nur aus sauberen Runden berechnet.",
              it: "Coach IA dopo una sessione: ora riceve dati corretti su carburante, lunghezza del circuito e limite di giri, e la costanza si calcola solo sui giri puliti.",
            },
          },
          {
            text: {
              en: "Session details: the car logo and name on the lap cards are now clearly readable on the coloured header. Same for the lap count on the Records page.",
              fr: "Détail de session : le logo et le nom de la voiture sur les cartes des tours sont maintenant bien lisibles sur le bandeau de couleur. Idem pour le nombre de tours dans la page Records.",
              es: "Detalle de sesión: el logo y el nombre del coche en las tarjetas de vueltas ahora se leen bien sobre la cabecera de color. Igual para el número de vueltas en la página Récords.",
              de: "Session-Details: Logo und Name des Autos auf den Rundenkarten sind auf der farbigen Kopfzeile jetzt gut lesbar. Gleiches gilt für die Rundenzahl auf der Rekorde-Seite.",
              it: "Dettaglio sessione: il logo e il nome dell'auto sulle schede dei giri ora si leggono bene sulla fascia colorata. Lo stesso vale per il numero di giri nella pagina Record.",
            },
          },
          {
            text: {
              en: "Help: the window now opens in the middle of the screen instead of being cut off, wider and with a link to the right screen for each item.",
              fr: "Aide : la fenêtre s'ouvre au milieu de l'écran au lieu d'être coupée, plus large et avec un lien vers le bon écran pour chaque élément.",
              es: "Ayuda: la ventana se abre en el centro de la pantalla en lugar de quedar cortada, más ancha y con un enlace a la pantalla correcta para cada elemento.",
              de: "Hilfe: Das Fenster öffnet sich jetzt in der Bildschirmmitte statt abgeschnitten, breiter und mit einem Link zum passenden Bildschirm für jeden Punkt.",
              it: "Aiuto: la finestra si apre al centro dello schermo invece di essere tagliata, più larga e con un link alla schermata giusta per ogni voce.",
            },
          },
          {
            text: {
              en: "Online AI voice: the new pit limiter reminders are part of “Prepare the voice”, so they are said without delay.",
              fr: "Voix IA en ligne : les nouveaux rappels du limiteur font partie de « Préparer la voix » et sont dits sans délai.",
              es: "Voz IA en línea: los nuevos avisos del limitador forman parte de «Preparar la voz» y se dicen sin retraso.",
              de: "Online-KI-Stimme: Die neuen Limiter-Erinnerungen gehören zu „Stimme vorbereiten“ und werden ohne Verzögerung angesagt.",
              it: "Voce IA online: i nuovi promemoria del limitatore fanno parte di «Prepara la voce» e vengono detti senza ritardo.",
            },
          },
          {
            text: {
              en: "Engineer: he no longer says you are within a second of the car ahead or under attack when you are stopped or crawling.",
              fr: "Ingénieur : il ne dit plus que tu es dans la seconde de celui devant ou sous attaque quand tu es arrêté ou au ralenti.",
              es: "Ingeniero: ya no dice que estás a menos de un segundo del de delante o bajo ataque cuando estás parado o vas muy lento.",
              de: "Renningenieur: Er meldet nicht mehr, dass du innerhalb einer Sekunde zum Vordermann oder unter Druck bist, wenn du stehst oder nur rollst.",
              it: "Ingegnere: non dice più che sei entro un secondo da chi ti precede o sotto attacco quando sei fermo o procedi lentissimo.",
            },
          },
          {
            text: {
              en: "AI settings: after switching provider, a model from another provider no longer stays selected; a model of the active provider replaces it.",
              fr: "Réglages IA : après un changement de fournisseur, un modèle d'un autre fournisseur ne reste plus sélectionné ; un modèle du fournisseur actif le remplace.",
              es: "Ajustes de IA: tras cambiar de proveedor, ya no queda seleccionado un modelo de otro proveedor; lo sustituye un modelo del proveedor activo.",
              de: "KI-Einstellungen: Nach einem Anbieterwechsel bleibt kein Modell eines anderen Anbieters mehr ausgewählt; ein Modell des aktiven Anbieters ersetzt es.",
              it: "Impostazioni IA: dopo un cambio di fornitore, non resta più selezionato un modello di un altro fornitore; lo sostituisce un modello del fornitore attivo.",
            },
          },
          {
            text: {
              en: "Talking to the engineer: when an answer fails, the radio no longer reads out the technical error. It says a short line, and the details appear on screen.",
              fr: "Parler à l'ingénieur : quand une réponse échoue, la radio ne lit plus l'erreur technique. Elle dit une phrase courte, et le détail s'affiche à l'écran.",
              es: "Hablar con el ingeniero: cuando una respuesta falla, la radio ya no lee el error técnico. Dice una frase corta y el detalle aparece en pantalla.",
              de: "Mit dem Ingenieur sprechen: Schlägt eine Antwort fehl, liest der Funk nicht mehr die technische Fehlermeldung vor. Er sagt einen kurzen Satz, die Details stehen auf dem Bildschirm.",
              it: "Parlare con l'ingegnere: quando una risposta fallisce, la radio non legge più l'errore tecnico. Dice una frase breve e il dettaglio appare a schermo.",
            },
          },
          {
            text: {
              en: "Wake word: the engineer no longer answers when nobody is talking to him, for example when he hears another voice in the room or the game.",
              fr: "Mot déclencheur : l'ingénieur ne répond plus quand on ne lui parle pas, par exemple quand il entend une autre voix dans la pièce ou le jeu.",
              es: "Palabra de activación: el ingeniero ya no responde cuando nadie le habla, por ejemplo al oír otra voz en la habitación o el juego.",
              de: "Aktivierungswort: Der Ingenieur antwortet nicht mehr, wenn niemand mit ihm spricht, etwa wenn er eine andere Stimme im Raum oder das Spiel hört.",
              it: "Parola di attivazione: l'ingegnere non risponde più quando nessuno gli parla, ad esempio quando sente un'altra voce nella stanza o il gioco.",
            },
          },
          {
            text: {
              en: "Engineer's microphone: it no longer closes and reopens every few seconds, which could cut off what you were saying.",
              fr: "Micro de l'ingénieur : il n'est plus fermé puis rouvert toutes les quelques secondes, ce qui pouvait couper ce que tu disais.",
              es: "Micrófono del ingeniero: ya no se cierra y se reabre cada pocos segundos, lo que podía cortar lo que decías.",
              de: "Mikrofon des Ingenieurs: Es wird nicht mehr alle paar Sekunden geschlossen und neu geöffnet, was deine Worte abschneiden konnte.",
              it: "Microfono dell'ingegnere: non viene più chiuso e riaperto ogni pochi secondi, cosa che poteva tagliare ciò che dicevi.",
            },
          },
          {
            text: {
              en: "Engineer without the AI coach: when he cannot answer a question, he now says he didn't understand instead of giving the race status, which stays available on request.",
              fr: "Ingénieur sans Coach IA : quand il ne sait pas répondre à une question, il dit qu'il n'a pas compris au lieu de donner le point de course, qui reste disponible à la demande.",
              es: "Ingeniero sin Coach IA: cuando no sabe responder a una pregunta, dice que no la ha entendido en lugar de dar el estado de carrera, que sigue disponible si lo pides.",
              de: "Ingenieur ohne KI-Coach: Kann er eine Frage nicht beantworten, sagt er jetzt, dass er sie nicht verstanden hat, statt den Rennstatus durchzugeben, der auf Wunsch verfügbar bleibt.",
              it: "Ingegnere senza Coach IA: quando non sa rispondere a una domanda, dice che non ha capito invece di dare il punto gara, che resta disponibile su richiesta.",
            },
          },
          {
            en: "Online AI voice: a slow provider no longer stops “Prepare the voice” with an error. Clicking again resumes where it stopped, and a green “Voice ready” mark shows when all is done.",
            fr: "Voix IA en ligne : un fournisseur lent n'arrête plus « Préparer la voix » avec une erreur. Recliquer reprend là où ça s'est arrêté, et un repère vert « Voix prête » s'affiche quand tout est prêt.",
            es: "Voz IA en línea: un proveedor lento ya no detiene «Preparar la voz» con un error. Al volver a pulsar se reanuda donde se quedó, y una marca verde «Voz lista» aparece cuando todo está listo.",
            de: "Online-KI-Stimme: Ein langsamer Anbieter bricht „Stimme vorbereiten“ nicht mehr mit einem Fehler ab. Ein erneuter Klick setzt fort, und ein grünes „Stimme bereit“ zeigt, wenn alles fertig ist.",
            it: "Voce IA online: un fornitore lento non interrompe più «Prepara la voce» con un errore. Cliccando di nuovo riprende da dove si era fermata, e un segno verde «Voce pronta» appare a lavoro finito.",
          },
          {
            en: "Online AI voice: the “Test the AI” button and the race status asked with the Status key are now read with the AI voice when it is on.",
            fr: "Voix IA en ligne : le bouton « Tester l'IA » et le point de course demandé avec la touche Statut sont lus avec la voix IA quand elle est activée.",
            es: "Voz IA en línea: el botón «Probar la IA» y el estado de carrera pedido con la tecla Estado se leen ahora con la voz IA cuando está activada.",
            de: "Online-KI-Stimme: Die Schaltfläche „KI testen“ und der per Status-Taste abgefragte Rennstatus werden jetzt mit der KI-Stimme gesprochen, wenn sie aktiv ist.",
            it: "Voce IA online: il pulsante «Prova l'IA» e il punto gara richiesto con il tasto Stato vengono letti con la voce IA quando è attiva.",
          },
          {
            en: "Online AI voice: the chosen voice is now shown in the voice field, and the engineer's longer fixed phrases can be prepared too.",
            fr: "Voix IA en ligne : la voix choisie s'affiche dans le champ de la voix, et les phrases fixes plus longues de l'ingénieur se préparent aussi.",
            es: "Voz IA en línea: la voz elegida se muestra en el campo de voz, y las frases fijas más largas del ingeniero también se pueden preparar.",
            de: "Online-KI-Stimme: Die gewählte Stimme wird jetzt im Stimmenfeld angezeigt, und auch die längeren festen Sätze des Ingenieurs lassen sich vorbereiten.",
            it: "Voce IA online: la voce scelta compare nel campo della voce, e anche le frasi fisse più lunghe dell'ingegnere si possono preparare.",
          },
          {
            text: {
              en: "Online AI voice: no announcement is said twice any more, and an urgent alert no longer waits for an announcement being generated.",
              fr: "Voix IA en ligne : plus d'annonce dite en double, et une alerte urgente n'attend plus la fin d'une annonce en cours de génération.",
              es: "Voz IA en línea: ya no se repite ningún anuncio, y una alerta urgente no espera a que termine de generarse otro anuncio.",
              de: "Online-KI-Stimme: Keine Ansage kommt mehr doppelt, und eine dringende Warnung wartet nicht mehr auf eine Ansage, die gerade erzeugt wird.",
              it: "Voce IA online: nessun annuncio viene più detto due volte, e un avviso urgente non aspetta più un annuncio in corso di generazione.",
            },
          },
          {
            text: {
              en: "Voice: “brake temperature” now gets an answer, with front and rear temperatures and a clear verdict.",
              fr: "Voix : « température des freins » a désormais une réponse, avec la température avant et arrière et un verdict clair.",
              es: "Voz: «temperatura de frenos» ya tiene respuesta, con la temperatura delantera y trasera y un veredicto claro.",
              de: "Stimme: „Bremstemperatur“ wird jetzt beantwortet, mit Temperatur vorne und hinten und einer klaren Einschätzung.",
              it: "Voce: «temperatura dei freni» ora ha una risposta, con la temperatura anteriore e posteriore e un verdetto chiaro.",
            },
          },
          {
            en: "Game data: the app no longer queries the game in the garage, while paused or in the menus, where Le Mans Ultimate can crash. A setting in Config › Maintenance restores the previous behaviour.",
            fr: "Données du jeu : l'app n'interroge plus le jeu au garage, en pause ou dans les menus, où Le Mans Ultimate peut planter. Un réglage dans Config › Maintenance rétablit l'ancien comportement.",
            es: "Datos del juego: la app ya no consulta el juego en el garaje, en pausa o en los menús, donde Le Mans Ultimate puede cerrarse. Un ajuste en Config › Mantenimiento recupera el comportamiento anterior.",
            de: "Spieldaten: Die App fragt das Spiel in der Garage, bei Pause oder in den Menüs nicht mehr ab, wo Le Mans Ultimate abstürzen kann. Eine Option unter Einstellungen › Wartung stellt das alte Verhalten wieder her.",
            it: "Dati del gioco: l'app non interroga più il gioco in garage, in pausa o nei menu, dove Le Mans Ultimate può andare in crash. Un'impostazione in Config › Manutenzione ripristina il comportamento precedente.",
          },
          {
            en: "Sector yellow flags: the Flags overlay and the driving coach no longer show a local yellow all the time. Per-sector yellows are off for now; full-course yellows are unaffected.",
            fr: "Drapeaux jaunes par secteur : l'overlay Drapeaux et le coach de pilotage n'affichent plus un jaune local en permanence. Les jaunes par secteur sont désactivés pour l'instant ; les FCY ne changent pas.",
            es: "Banderas amarillas por sector: el overlay Banderas y el coach de pilotaje ya no muestran una amarilla local todo el tiempo. Las amarillas por sector quedan desactivadas por ahora; las FCY no cambian.",
            de: "Gelbe Flaggen pro Sektor: Das Flaggen-Overlay und der Fahr-Coach zeigen nicht mehr ständig lokales Gelb. Sektor-Gelb ist vorerst deaktiviert; Full Course Yellow bleibt unverändert.",
            it: "Bandiere gialle per settore: l'overlay Bandiere e il coach di guida non mostrano più un giallo locale in continuazione. I gialli per settore sono disattivati per ora; le FCY non cambiano.",
          },
          {
            en: "Damage call-outs: they no longer loop when the car sits damaged at the side of the track. Each one is said once.",
            fr: "Annonces de dégâts : elles ne tournent plus en boucle quand la voiture reste abîmée sur le bas-côté. Chacune est dite une seule fois.",
            es: "Avisos de daños: ya no se repiten en bucle cuando el coche se queda dañado al borde de la pista. Cada uno se dice una sola vez.",
            de: "Schadensmeldungen: Sie laufen nicht mehr in Dauerschleife, wenn das Auto beschädigt am Streckenrand steht. Jede wird nur einmal angesagt.",
            it: "Annunci dei danni: non si ripetono più a ciclo continuo quando l'auto resta danneggiata a bordo pista. Ognuno viene detto una sola volta.",
          },
          {
            text: {
              en: "Overlay track map: a partial outline no longer stays frozen, and gaps are no longer joined by straight lines across the infield.",
              fr: "Carte de l'overlay : un tracé partiel ne reste plus figé, et les trous ne sont plus reliés par des lignes droites à travers le circuit.",
              es: "Mapa del overlay: un trazado parcial ya no se queda congelado, y los huecos ya no se unen con líneas rectas a través del circuito.",
              de: "Overlay-Streckenkarte: Ein unvollständiger Umriss bleibt nicht mehr eingefroren, und Lücken werden nicht mehr mit geraden Linien quer durch die Strecke verbunden.",
              it: "Mappa dell'overlay: un tracciato parziale non resta più bloccato, e i buchi non vengono più uniti da linee rette attraverso il circuito.",
            },
          },
          {
            text: {
              en: "Brake temperatures: they were shown far too high; the Live page, the tyre overlay and the AI coach now use the real value. The overheating alert no longer goes off at almost every braking.",
              fr: "Températures de freins : elles étaient affichées bien trop haut ; la page Live, l'overlay pneus et le coach IA utilisent la vraie valeur. L'alerte de surchauffe ne sonne plus à presque chaque freinage.",
              es: "Temperaturas de frenos: se mostraban demasiado altas; la página Live, el overlay de neumáticos y el coach IA usan ya el valor real. La alerta de sobrecalentamiento ya no salta en casi cada frenada.",
              de: "Bremstemperaturen: Sie wurden viel zu hoch angezeigt; Live-Seite, Reifen-Overlay und KI-Coach nutzen jetzt den echten Wert. Die Überhitzungswarnung kommt nicht mehr bei fast jedem Bremsen.",
              it: "Temperature dei freni: erano mostrate molto più alte; la pagina Live, l'overlay gomme e il coach IA usano ora il valore reale. L'avviso di surriscaldamento non scatta più a quasi ogni frenata.",
            },
          },
          {
            text: {
              en: "AI coach: it no longer mistakes a missing sector time or the tyre temperatures of a car in the garage for a lost sector or a sensor fault. It also knows when the car is in the pits.",
              fr: "Coach IA : il ne prend plus un temps de secteur manquant ou les températures pneus d'une voiture au garage pour un secteur perdu ou un capteur en panne. Il sait aussi quand la voiture est aux stands.",
              es: "Coach IA: ya no confunde un tiempo de sector ausente o las temperaturas de neumáticos de un coche en el garaje con un sector perdido o un sensor averiado. También sabe cuándo el coche está en boxes.",
              de: "KI-Coach: Er hält eine fehlende Sektorzeit oder die Reifentemperaturen eines Autos in der Garage nicht mehr für einen verlorenen Sektor oder Sensordefekt. Er weiß auch, wann das Auto in der Box ist.",
              it: "Coach IA: non scambia più un tempo di settore mancante o le temperature gomme di un'auto in garage per un settore perso o un sensore guasto. Sa anche quando l'auto è ai box.",
            },
          },
          {
            text: {
              en: "AI coach: the internal reasoning of “thinking” models is no longer shown in the answer.",
              fr: "Coach IA : le raisonnement interne des modèles « thinking » n'apparaît plus dans la réponse.",
              es: "Coach IA: el razonamiento interno de los modelos «thinking» ya no aparece en la respuesta.",
              de: "KI-Coach: Die internen Überlegungen von „Thinking“-Modellen erscheinen nicht mehr in der Antwort.",
              it: "Coach IA: il ragionamento interno dei modelli «thinking» non compare più nella risposta.",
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
    sections: [
      {
        kind: "added",
        items: [
          {
            text: {
              en: "The app is now available in Italian, its 5th language: the whole interface, the race engineer's voice callouts (two Italian Piper voices to download from Settings → Voice), offline voice commands, and the AI coach, which answers in Italian.",
              fr: "L'application est disponible en italien, sa 5ᵉ langue : toute l'interface, les annonces vocales de l'ingénieur (deux voix Piper italiennes à télécharger dans Configuration → Voix), les commandes vocales hors ligne et le coach IA, qui répond en italien.",
              es: "La aplicación ya está disponible en italiano, su 5.º idioma: toda la interfaz, los avisos de voz del ingeniero (dos voces Piper italianas para descargar en Configuración → Voz), los comandos de voz sin conexión y el coach IA, que responde en italiano.",
              de: "Die App gibt es jetzt auf Italienisch, ihrer 5. Sprache: die ganze Oberfläche, die Sprachansagen des Ingenieurs (zwei italienische Piper-Stimmen zum Herunterladen unter Einstellungen → Stimme), die Offline-Sprachbefehle und der KI-Coach, der auf Italienisch antwortet.",
              it: "L'app è ora disponibile in italiano, la sua 5ª lingua: tutta l'interfaccia, gli annunci vocali dell'ingegnere di pista (due voci Piper italiane da scaricare in Impostazioni → Voce), i comandi vocali offline e il coach IA, che risponde in italiano.",
            },
            featured: true,
          },
          {
            en: "Leaderboards: your country (taken from your game profile) shows as a flag next to your name, along with your Steam avatar. Already sharing? One click on the Leaderboards page fetches your avatar. Neither is shown in anonymous mode; you can remove the avatar (Settings → Community), which also makes the server forget your Steam ID.",
            fr: "Classements : votre pays (celui de votre profil dans le jeu) s'affiche en drapeau à côté de votre nom, avec votre avatar Steam. Vous partagez déjà ? Un clic sur la page Classements récupère votre avatar. Ni l'un ni l'autre en mode anonyme ; vous pouvez retirer l'avatar (Configuration → Communauté), ce qui efface aussi votre identifiant Steam du serveur.",
            es: "Clasificaciones: tu país (el de tu perfil del juego) aparece como bandera junto a tu nombre, con tu avatar de Steam. ¿Ya compartes? Un clic en la página Clasificaciones recupera tu avatar. Nada de ello en modo anónimo; puedes quitar el avatar (Configuración → Comunidad), lo que también borra tu identificador de Steam del servidor.",
            de: "Ranglisten: Dein Land (aus deinem Spielprofil) erscheint als Flagge neben deinem Namen, zusammen mit deinem Steam-Avatar. Du teilst bereits? Ein Klick auf der Seite Ranglisten holt deinen Avatar. Im anonymen Modus nichts davon; du kannst den Avatar entfernen (Einstellungen → Community), wodurch auch deine Steam-ID vom Server gelöscht wird.",
            it: "Classifiche: il tuo paese (preso dal tuo profilo di gioco) appare come bandiera accanto al tuo nome, insieme al tuo avatar Steam. Condividi già? Un clic sulla pagina Classifiche recupera il tuo avatar. Nessuno dei due viene mostrato in modalità anonima; puoi rimuovere l'avatar (Impostazioni → Community), e così il server dimentica anche il tuo ID Steam.",
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            en: "AI coach: the brake bias read from telemetry was given as the rear share only (e.g. “46 %” for a 54:46 setting), so the coach took it for the front bias and gave inverted advice. It now receives front:rear like the game (54.0:46.0), and the BB value on the Telemetry page uses the same format.",
            fr: "Coach IA : la répartition de freinage lue dans la télémétrie lui était transmise en part arrière seule (ex. « 46 % » pour un réglage 54:46) ; il la prenait pour la part avant et donnait des conseils inversés. Il reçoit désormais avant:arrière comme dans le jeu (54.0:46.0), et la valeur BB de la page Télémétrie suit le même format.",
            es: "Coach IA: el reparto de frenada leído de la telemetría se le enviaba solo como parte trasera (p. ej. «46 %» para un reglaje 54:46), así que lo tomaba por la parte delantera y daba consejos invertidos. Ahora recibe delante:detrás como en el juego (54.0:46.0), y el valor BB de la página Telemetría usa el mismo formato.",
            de: "KI-Coach: Die Bremsbalance aus der Telemetrie wurde nur als Hinterachsanteil übergeben (z. B. „46 %“ bei 54:46), sodass der Coach sie für den Vorderachsanteil hielt und umgekehrte Ratschläge gab. Er erhält jetzt vorne:hinten wie im Spiel (54.0:46.0), und der BB-Wert auf der Telemetrie-Seite nutzt dasselbe Format.",
            it: "Coach IA: il bilanciamento di frenata letto dalla telemetria gli veniva passato solo come quota posteriore (es. «46 %» per una regolazione 54:46), quindi il coach lo scambiava per la quota anteriore e dava consigli invertiti. Ora riceve anteriore:posteriore come nel gioco (54.0:46.0), e il valore BB nella pagina Telemetria usa lo stesso formato.",
          },
          {
            en: "ohne_speed level: track variants (Bahrain Paddock or Outer, Sebring School, Le Mans Mulsanne, Fuji Classic…) were compared with the main layout, so almost every lap showed “Alien”; each variant now uses its own reference, and a variant missing from the reference sheet shows “—”. The level was also one notch too generous (a lap at 103.6 % showed “Good” instead of “Midpack”).",
            fr: "Niveau ohne_speed : les variantes de circuit (Bahreïn Paddock ou Outer, Sebring School, Le Mans Mulsanne, Fuji Classic…) étaient comparées au tracé principal, d'où « Alien » presque à chaque tour ; chaque variante utilise désormais sa propre référence, et une variante absente de la feuille de référence affiche « — ». Le niveau était aussi trop généreux d'un cran (un tour à 103,6 % affichait « Bon » au lieu de « Peloton »).",
            es: "Nivel ohne_speed: las variantes de circuito (Baréin Paddock u Outer, Sebring School, Le Mans Mulsanne, Fuji Classic…) se comparaban con el trazado principal, de ahí «Alien» casi en cada vuelta; cada variante usa ahora su propia referencia, y una variante ausente de la hoja de referencia muestra «—». El nivel también era un escalón demasiado generoso (una vuelta al 103,6 % mostraba «Bueno» en lugar de «Pelotón»).",
            de: "ohne_speed-Stufe: Streckenvarianten (Bahrain Paddock oder Outer, Sebring School, Le Mans Mulsanne, Fuji Classic…) wurden mit der Hauptvariante verglichen, daher fast jede Runde „Alien“; jede Variante nutzt jetzt ihre eigene Referenz, und eine Variante ohne Eintrag in der Referenztabelle zeigt „—“. Die Stufe war außerdem eine Stufe zu großzügig (eine Runde mit 103,6 % zeigte „Gut“ statt „Mittelfeld“).",
            it: "Livello ohne_speed: le varianti di circuito (Bahrain Paddock o Outer, Sebring School, Le Mans Mulsanne, Fuji Classic…) venivano confrontate con il tracciato principale, per cui quasi ogni giro risultava «Alien»; ora ogni variante usa il proprio riferimento, e una variante assente dalla tabella di riferimento mostra «—». Il livello era anche di un gradino troppo generoso (un giro al 103,6 % mostrava «Buono» invece di «Centro gruppo»).",
          },
          {
            en: "Telemetry: the speed, throttle, brake… graphs of a lap could stay flat and show only a few metres of track when the lap started or ended right on the line, or began in the pit lane (out lap); they now always cover the whole lap.",
            fr: "Télémétrie : les courbes (vitesse, accélérateur, frein…) d'un tour pouvaient rester plates et ne montrer que quelques mètres de piste quand le tour commençait ou finissait pile sur la ligne, ou partait de la voie des stands (tour de sortie) ; elles couvrent désormais toujours le tour entier.",
            es: "Telemetría: las gráficas (velocidad, acelerador, freno…) de una vuelta podían quedarse planas y mostrar solo unos metros de pista cuando la vuelta empezaba o terminaba justo en la línea, o salía del pit lane (vuelta de salida); ahora cubren siempre la vuelta completa.",
            de: "Telemetrie: Die Kurven (Geschwindigkeit, Gas, Bremse…) einer Runde konnten flach bleiben und nur wenige Meter Strecke zeigen, wenn die Runde genau auf der Linie begann oder endete oder in der Boxengasse startete (Out-Lap); sie decken jetzt immer die ganze Runde ab.",
            it: "Telemetria: i grafici (velocità, acceleratore, freno…) di un giro potevano restare piatti e mostrare solo pochi metri di pista quando il giro iniziava o finiva esattamente sulla linea, o partiva dalla corsia box (giro di uscita); ora coprono sempre l'intero giro.",
          },
          {
            en: "Telemetry: sector 2 and sector 3 times of the selected lap were wrong (S2 included S1, S3 was almost zero).",
            fr: "Télémétrie : les temps des secteurs 2 et 3 du tour affiché étaient faux (S2 incluait S1, S3 était presque nul).",
            es: "Telemetría: los tiempos de los sectores 2 y 3 de la vuelta mostrada eran erróneos (S2 incluía S1, S3 era casi nulo).",
            de: "Telemetrie: Die Zeiten von Sektor 2 und 3 der angezeigten Runde waren falsch (S2 enthielt S1, S3 war fast null).",
            it: "Telemetria: i tempi del settore 2 e del settore 3 del giro selezionato erano sbagliati (S2 includeva S1, S3 era quasi zero).",
          },
          {
            en: "Telemetry: at the very start of a lap, the value under the graphs showed the end of the lap instead of the start.",
            fr: "Télémétrie : au tout début d'un tour, la valeur sous les courbes affichait la fin du tour au lieu du départ.",
            es: "Telemetría: al principio de una vuelta, el valor bajo las gráficas mostraba el final de la vuelta en lugar de la salida.",
            de: "Telemetrie: Ganz am Anfang einer Runde zeigte der Wert unter den Kurven das Rundenende statt des Starts.",
            it: "Telemetria: proprio all'inizio di un giro, il valore sotto i grafici mostrava la fine del giro invece della partenza.",
          },
          {
            en: "Sessions page opened from the Profile, Records or References: the car or layout filter of the link was dropped, so the list showed every car of the class or every layout of the track.",
            fr: "Page Sessions ouverte depuis le Profil, les Records ou les Références : le filtre voiture ou tracé du lien était perdu, la liste montrait donc toutes les voitures de la classe ou tous les tracés du circuit.",
            es: "Página Sesiones abierta desde el Perfil, los Récords o las Referencias: se perdía el filtro de coche o de trazado del enlace, así que la lista mostraba todos los coches de la clase o todos los trazados del circuito.",
            de: "Seite Sessions aus Profil, Rekorden oder Referenzen geöffnet: Der Fahrzeug- oder Layout-Filter des Links ging verloren, die Liste zeigte also alle Fahrzeuge der Klasse oder alle Layouts der Strecke.",
            it: "Pagina Sessioni aperta da Profilo, Record o Riferimenti: il filtro vettura o tracciato del link andava perso, quindi l'elenco mostrava tutte le vetture della classe o tutti i tracciati del circuito.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            en: "Multi-class races: your position in your class now comes first, with the overall position next to it, in the Live page header, the Dashboard and Endurance overlays, and the live AI coach (which also gets the gaps to the class leader and to the class car ahead, instead of cars from other classes). The Standings and Relative overlays number cars by class position; untick “Class position” in their Content tab to get overall numbers back.",
            fr: "Courses multiclasses : votre position dans votre classe passe en premier, avec la position générale à côté, dans l'en-tête de la page Live, les overlays Tableau de bord et Endurance et le coach IA en live (qui reçoit aussi les écarts au leader de la classe et à la voiture de la classe devant vous, au lieu de voitures d'autres classes). Les overlays Classement et Relatif numérotent les voitures par position en classe ; décochez « Position en classe » dans leur onglet Contenu pour revenir à la numérotation générale.",
            es: "Carreras multiclase: tu posición en tu clase aparece primero, con la posición general al lado, en la cabecera de la página Live, los overlays Tablero y Resistencia y el coach IA en directo (que además recibe las diferencias con el líder de la clase y con el coche de la clase que va delante, en lugar de coches de otras clases). Los overlays Clasificación y Relativo numeran los coches por posición en clase; desmarca «Posición en clase» en su pestaña Contenido para volver a la numeración general.",
            de: "Mehrklassenrennen: Deine Position in deiner Klasse steht jetzt an erster Stelle, die Gesamtposition daneben – im Kopf der Live-Seite, in den Overlays Übersicht und Langstrecke und beim Live-KI-Coach (der außerdem die Abstände zum Klassenführenden und zum Klassenvordermann erhält statt zu Autos anderer Klassen). Die Overlays Wertung und Relativ nummerieren nach Klassenposition; entferne im Tab Inhalt das Häkchen bei „Klassenposition“, um wieder die Gesamtnummerierung zu sehen.",
            it: "Gare multiclasse: la tua posizione nella tua classe ora viene per prima, con la posizione assoluta accanto, nell'intestazione della pagina Live, negli overlay Dashboard ed Endurance e nel coach IA live (che riceve anche i distacchi dal leader di classe e dalla vettura della tua classe davanti, invece che da vetture di altre classi). Gli overlay Classifica e Relativo numerano le vetture per posizione di classe; togli la spunta a «Posizione di classe» nella loro scheda Contenuto per tornare alla numerazione assoluta.",
          },
          {
            en: "Filters are kept on every page: leave a page and come back, and you find the same filters, sort order, page and view (Dashboard, Sessions, Records, Leaderboards, References, Telemetry, Setups, Live class filter). They start again from scratch when the app restarts.",
            fr: "Les filtres sont conservés sur chaque page : quittez une page et revenez-y, vous retrouvez les mêmes filtres, le même tri, la même page et la même vue (Tableau de bord, Sessions, Records, Classements, Références, Télémétrie, Setups, filtre de classes du Live). Ils repartent à zéro au redémarrage de l'app.",
            es: "Los filtros se conservan en cada página: sal de una página y vuelve, y encontrarás los mismos filtros, el mismo orden, la misma página y la misma vista (Panel, Sesiones, Récords, Clasificaciones, Referencias, Telemetría, Setups, filtro de clases del Live). Se reinician al reiniciar la app.",
            de: "Filter bleiben auf jeder Seite erhalten: Verlasse eine Seite und kehre zurück, und du findest dieselben Filter, dieselbe Sortierung, dieselbe Seite und dieselbe Ansicht (Dashboard, Sessions, Rekorde, Ranglisten, Referenzen, Telemetrie, Setups, Klassenfilter im Live). Beim Neustart der App werden sie zurückgesetzt.",
            it: "I filtri vengono mantenuti su ogni pagina: esci da una pagina e torna indietro, e ritrovi gli stessi filtri, lo stesso ordinamento, la stessa pagina e la stessa vista (Dashboard, Sessioni, Record, Classifiche, Riferimenti, Telemetria, Setup, filtro classi del Live). Si azzerano al riavvio dell'app.",
          },
          {
            en: "Leaderboards page: every community leaderboard is now listed, with its record and record holder, even on tracks you have not driven; the “My combos” button shows only yours, highlighted in orange. A click on a track name opens its full leaderboard with every driver of every class (as on the website); a click on a class badge there keeps only that class.",
            fr: "Page Classements : tous les classements de la communauté sont listés, avec leur record et le pilote du record, même sur les circuits que vous n'avez pas roulés ; le bouton « Mes combos » n'affiche que les vôtres, en évidence en orange. Un clic sur le nom d'un circuit ouvre son classement complet, tous les pilotes de toutes les classes (comme sur le site) ; un clic sur le badge d'une classe n'y garde que cette classe.",
            es: "Página Clasificaciones: se listan todas las clasificaciones de la comunidad, con su récord y el piloto del récord, incluso en circuitos que no has rodado; el botón «Mis combos» muestra solo las tuyas, resaltadas en naranja. Un clic en el nombre de un circuito abre su clasificación completa, todos los pilotos de todas las clases (como en la web); un clic en la insignia de una clase deja solo esa clase.",
            de: "Seite Ranglisten: Alle Community-Ranglisten werden aufgeführt, mit Rekord und Rekordhalter, auch auf Strecken, die du nicht gefahren bist; der Knopf „Meine Kombos“ zeigt nur deine, orange hervorgehoben. Ein Klick auf einen Streckennamen öffnet die komplette Rangliste mit allen Fahrern aller Klassen (wie auf der Website); ein Klick auf das Abzeichen einer Klasse zeigt nur diese Klasse.",
            it: "Pagina Classifiche: ora sono elencate tutte le classifiche della community, con il loro record e il detentore del record, anche sui circuiti su cui non hai mai guidato; il pulsante «Le mie combo» mostra solo le tue, evidenziate in arancione. Un clic sul nome di un circuito apre la sua classifica completa con tutti i piloti di tutte le classi (come sul sito); lì, un clic sul badge di una classe mantiene solo quella classe.",
          },
          {
            en: "Leaderboards page, details: the full leaderboard (sectors, version, date, your row highlighted) under a “Your position” card, like on the website, then the lap time spread with the matching leaderboard positions. The record holder now comes right after the class, and “Position” and “Top” are merged into one column. The open leaderboard is clearly highlighted (tinted row, orange bar down to the end of its details, everything else greyed out) and its title names the layout and class.",
            fr: "Page Classements, détail : le classement complet (secteurs, version, date, votre ligne surlignée) sous une carte « Votre position », comme sur le site, puis la répartition des temps avec les places correspondantes. Le pilote du record vient juste après la classe, et « Position » et « Top » ne forment plus qu'une colonne. Le classement ouvert est nettement mis en évidence (ligne teintée, barre orange jusqu'au bas de son détail, tout le reste grisé) et son titre indique le tracé et la classe.",
            es: "Página Clasificaciones, detalle: la clasificación completa (sectores, versión, fecha, tu fila resaltada) bajo una tarjeta «Tu posición», como en la web, y luego el reparto de tiempos con los puestos correspondientes. El piloto del récord aparece justo después de la clase, y «Posición» y «Top» forman una sola columna. La clasificación abierta se resalta claramente (fila tintada, barra naranja hasta el final de su detalle, todo lo demás en gris) y su título indica el trazado y la clase.",
            de: "Seite Ranglisten, Details: die komplette Rangliste (Sektoren, Version, Datum, deine Zeile hervorgehoben) unter einer Karte „Deine Position“ wie auf der Website, darunter die Zeitverteilung mit den passenden Platzierungen. Der Rekordhalter steht direkt nach der Klasse, und „Position“ und „Top“ sind zu einer Spalte zusammengefasst. Die geöffnete Rangliste ist deutlich hervorgehoben (getönte Zeile, orangefarbener Balken bis zum Ende ihrer Details, alles andere ausgegraut), und ihr Titel nennt Layout und Klasse.",
            it: "Pagina Classifiche, dettaglio: la classifica completa (settori, versione, data, la tua riga evidenziata) sotto un riquadro «La tua posizione», come sul sito, poi la distribuzione dei tempi con le posizioni corrispondenti in classifica. Il detentore del record ora viene subito dopo la classe, e «Posizione» e «Top» sono unite in un'unica colonna. La classifica aperta è chiaramente evidenziata (riga colorata, barra arancione fino in fondo al suo dettaglio, tutto il resto in grigio) e il suo titolo indica il tracciato e la classe.",
          },
          {
            en: "Leaderboards page: the details of a leaderboard now open with the eye icon at the start of the row, as on the other pages.",
            fr: "Page Classements : le détail d'un classement s'ouvre désormais avec l'icône en forme d'œil en début de ligne, comme sur les autres pages.",
            es: "Página Clasificaciones: el detalle de una clasificación se abre ahora con el icono del ojo al principio de la fila, como en las demás páginas.",
            de: "Seite Ranglisten: Die Details einer Rangliste öffnen sich jetzt über das Augen-Symbol am Zeilenanfang, wie auf den anderen Seiten.",
            it: "Pagina Classifiche: il dettaglio di una classifica ora si apre con l'icona a forma di occhio all'inizio della riga, come nelle altre pagine.",
          },
          {
            en: "Leaderboards page: the gap to the fastest now sits right after your time, and a “Version” column shows the game version of each leaderboard.",
            fr: "Page Classements : l'écart au plus rapide est placé juste après votre temps, et une colonne « Version » indique la version du jeu de chaque classement.",
            es: "Página Clasificaciones: la diferencia con el más rápido aparece justo después de tu tiempo, y una columna «Versión» indica la versión del juego de cada clasificación.",
            de: "Seite Ranglisten: Der Abstand zum Schnellsten steht jetzt direkt nach deiner Zeit, und eine Spalte „Version“ zeigt die Spielversion jeder Rangliste.",
            it: "Pagina Classifiche: il distacco dal più veloce ora si trova subito dopo il tuo tempo, e una colonna «Versione» indica la versione del gioco di ogni classifica.",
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
            text: {
              en: "Leaderboards page presentation fixed: your position, gap to the fastest and the record holder now show on every leaderboard, even with few drivers; the “Where you stand” gauge runs from 1st (green) to last (red); below 20 drivers your place reads plainly (“2nd”, “Last”) instead of a percentage; the summary figures count all your leaderboards; tracks with several layouts (Bahrain, Le Mans, Fuji…) get one sub-section per layout.",
              fr: "Présentation de la page Classements corrigée : votre position, l'écart au plus rapide et le pilote du record s'affichent sur tous les classements, même avec peu de pilotes ; la jauge « Où vous êtes » va du 1er (vert) au dernier (rouge) ; sous 20 pilotes, votre place s'écrit en clair (« 2ᵉ », « Dernier ») au lieu d'un pourcentage ; les chiffres du haut comptent tous vos classements ; les circuits à plusieurs tracés (Bahreïn, Le Mans, Fuji…) ont une sous-section par tracé.",
              es: "Presentación de la página Clasificaciones corregida: tu puesto, la diferencia con el más rápido y el piloto del récord se muestran en todas las clasificaciones, incluso con pocos pilotos; el indicador «Dónde estás» va del 1.º (verde) al último (rojo); por debajo de 20 pilotos tu puesto se muestra en claro («2.º», «Último») en lugar de un porcentaje; las cifras de arriba cuentan todas tus clasificaciones; los circuitos con varios trazados (Baréin, Le Mans, Fuji…) tienen una subsección por trazado.",
              de: "Darstellung der Seite Ranglisten korrigiert: Deine Platzierung, der Abstand zum Schnellsten und der Rekordhalter erscheinen in jeder Rangliste, auch mit wenigen Fahrern; die Anzeige „Wo du stehst“ reicht vom 1. (grün) bis zum Letzten (rot); unter 20 Fahrern steht dein Platz im Klartext („2.“, „Letzter“) statt eines Prozentwerts; die Kennzahlen oben zählen alle deine Ranglisten; Strecken mit mehreren Varianten (Bahrain, Le Mans, Fuji…) haben einen Unterabschnitt pro Variante.",
              it: "Presentazione della pagina Classifiche corretta: la tua posizione, il distacco dal più veloce e il detentore del record ora compaiono in tutte le classifiche, anche con pochi piloti; l'indicatore «Dove ti trovi» va dal 1° (verde) all'ultimo (rosso); sotto i 20 piloti la tua posizione è scritta in chiaro («2°», «Ultimo») invece che in percentuale; i numeri riassuntivi contano tutte le tue classifiche; i circuiti con più tracciati (Bahrain, Le Mans, Fuji…) hanno una sottosezione per tracciato.",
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
    sections: [
      {
        kind: "added",
        items: [
          {
            text: {
              en: "Sharing your laps now goes through “Sign in with Steam”: Steam confirms who you are on its own page (no password goes through the app) and the server only keeps a fingerprint of your Steam ID. One Steam account = one lap profile: no duplicates, your laps follow you to another PC just by signing in again, and “Delete my data” works from any PC. On the same PC, the sharing key is also kept in Windows Credential Manager, so reinstalling the app — even after deleting its data — takes back the same installation. Your tag (#xxxx) is shown, to quote for any request about your data.",
              fr: "Partager ses tours passe désormais par « Se connecter avec Steam » : c'est Steam qui confirme votre identité sur sa propre page (aucun mot de passe ne passe par l'application), et le serveur ne garde qu'une empreinte de votre identifiant Steam. Un compte Steam = un seul profil de tours : pas de doublon, vos tours vous suivent sur un autre PC en vous reconnectant, et « Supprimer mes données » fonctionne depuis n'importe quel PC. Sur le même PC, la clé de partage est aussi gardée dans le Gestionnaire d'identifications de Windows : réinstaller l'application — même après avoir effacé ses données — reprend la même installation. Votre repère (#xxxx) est affiché, à citer pour toute demande concernant vos données.",
              es: "Compartir tus vueltas pasa ahora por «Iniciar sesión con Steam»: Steam confirma tu identidad en su propia página (ninguna contraseña pasa por la aplicación) y el servidor solo guarda una huella de tu ID de Steam. Una cuenta de Steam = un único perfil de vueltas: sin duplicados, tus vueltas te siguen a otro PC con solo volver a iniciar sesión, y «Borrar mis datos» funciona desde cualquier PC. En el mismo PC, la clave de uso compartido se guarda también en el Administrador de credenciales de Windows: reinstalar la aplicación — incluso tras borrar sus datos — retoma la misma instalación. Se muestra tu identificador (#xxxx), para indicarlo en cualquier solicitud sobre tus datos.",
              de: "Das Teilen deiner Runden läuft jetzt über „Mit Steam anmelden“: Steam bestätigt deine Identität auf seiner eigenen Seite (kein Passwort läuft über die App), und der Server speichert nur einen Fingerabdruck deiner Steam-ID. Ein Steam-Konto = ein einziges Rundenprofil: keine Duplikate, deine Runden folgen dir auf einen anderen PC, indem du dich erneut anmeldest, und „Meine Daten löschen“ funktioniert von jedem PC aus. Auf demselben PC wird der Freigabeschlüssel zusätzlich in der Windows-Anmeldeinformationsverwaltung gespeichert: Eine Neuinstallation der App — selbst nach dem Löschen ihrer Daten — übernimmt dieselbe Installation. Deine Kennung (#xxxx) wird angezeigt, um sie bei Anfragen zu deinen Daten anzugeben.",
              it: "La condivisione dei tuoi giri ora passa da «Accedi con Steam»: è Steam a confermare chi sei sulla sua pagina (nessuna password passa dall'app) e il server conserva solo un'impronta del tuo ID Steam. Un account Steam = un solo profilo giri: niente duplicati, i tuoi giri ti seguono su un altro PC semplicemente accedendo di nuovo, e «Elimina i miei dati» funziona da qualsiasi PC. Sullo stesso PC, la chiave di condivisione viene anche conservata in Gestione credenziali di Windows, così reinstallare l'app — anche dopo averne cancellato i dati — riprende la stessa installazione. Viene mostrato il tuo codice (#xxxx), da citare per qualsiasi richiesta sui tuoi dati.",
            },
          },
          {
            text: {
              en: "New “Leaderboard” page: your position among LMU Stats Viewer drivers on every track × class you have driven, worked out automatically from your best dry laps — rank, top %, gap to the fastest, the lap-time distribution with your place marked, and the drivers just ahead and behind. It works even if you do not share your own laps; everything is also on lmu.cparfait.ovh. Community leaderboards (optional, off by default): Settings → Community lets you share your best lap from each session to compare yourself with other LMU Stats Viewer drivers. Before turning it on you see exactly what is sent (track, car, class, best lap and sectors, median pace, aids, your LMU driver name — never the other drivers' laps, your setups, telemetry or files), you can stay anonymous, choose whether past sessions are included, and delete everything from the server in one click. Turning sharing off anonymises the laps already shared: they stay in the statistics without your name. Sends are secured: HTTPS only, each send is fingerprinted and only counted once the server confirms full receipt; after a connection drop it is simply resent, without duplicates.",
              fr: "Nouvelle page « Classement » : votre position parmi les pilotes LMU Stats Viewer sur chaque circuit × classe que vous avez roulé, calculée toute seule à partir de vos meilleurs tours sur le sec — rang, top %, écart au plus rapide, répartition des temps avec votre place marquée, et les pilotes juste devant et derrière. Elle fonctionne même si vous ne partagez pas vos tours ; tout est aussi sur lmu.cparfait.ovh. Classements communautaires (facultatif, désactivé par défaut) : Configuration → Communauté permet de partager le meilleur tour de chaque session pour vous comparer aux autres pilotes LMU Stats Viewer. Avant d'activer, vous voyez exactement ce qui part (circuit, voiture, classe, meilleur tour et secteurs, rythme médian, aides, votre nom de pilote LMU — jamais les tours des autres pilotes, vos réglages, votre télémétrie ou vos fichiers), vous pouvez rester anonyme, choisir d'inclure ou non vos sessions passées, et tout effacer du serveur en un clic. Désactiver le partage anonymise les tours déjà partagés : ils restent dans les statistiques, sans votre nom. Les envois sont sécurisés : HTTPS uniquement, chaque envoi porte une empreinte et n'est compté qu'une fois sa réception complète confirmée par le serveur ; après une coupure, il est simplement renvoyé, sans doublon.",
              es: "Nueva página «Clasificación»: tu posición entre los pilotos de LMU Stats Viewer en cada circuito × clase que hayas rodado, calculada automáticamente a partir de tus mejores vueltas en seco: puesto, top %, diferencia con el más rápido, distribución de tiempos con tu lugar marcado y los pilotos justo delante y detrás. Funciona aunque no compartas tus vueltas; todo está también en lmu.cparfait.ovh. Clasificaciones de la comunidad (opcional, desactivado por defecto): Configuración → Comunidad permite compartir la mejor vuelta de cada sesión para compararte con otros pilotos de LMU Stats Viewer. Antes de activarlo ves exactamente qué se envía (circuito, coche, clase, mejor vuelta y sectores, ritmo mediano, ayudas, tu nombre de piloto de LMU; nunca las vueltas de los demás pilotos, tus reglajes, tu telemetría ni tus archivos), puedes permanecer anónimo, elegir si incluyes tus sesiones anteriores y borrarlo todo del servidor con un clic. Desactivar el uso compartido anonimiza las vueltas ya compartidas: siguen en las estadísticas, sin tu nombre. Los envíos son seguros: solo HTTPS, cada envío lleva una huella y solo cuenta cuando el servidor confirma su recepción completa; tras un corte, simplemente se reenvía, sin duplicados.",
              de: "Neue Seite „Rangliste“: deine Position unter den LMU-Stats-Viewer-Fahrern auf jeder gefahrenen Strecke × Klasse, automatisch aus deinen besten Trockenrunden berechnet — Platz, Top-%, Abstand zum Schnellsten, Zeitverteilung mit markierter Position und die Fahrer direkt vor und hinter dir. Funktioniert auch, wenn du deine Runden nicht teilst; alles auch auf lmu.cparfait.ovh. Community-Ranglisten (optional, standardmäßig aus): Einstellungen → Community ermöglicht es, die beste Runde jeder Session zu teilen, um dich mit anderen LMU-Stats-Viewer-Fahrern zu vergleichen. Vor dem Aktivieren siehst du genau, was gesendet wird (Strecke, Auto, Klasse, beste Runde und Sektoren, Median-Tempo, Fahrhilfen, dein LMU-Fahrername — nie die Runden anderer Fahrer, deine Setups, Telemetrie oder Dateien), du kannst anonym bleiben, wählen, ob frühere Sessions einbezogen werden, und alles mit einem Klick vom Server löschen. Das Deaktivieren anonymisiert bereits geteilte Runden: Sie bleiben ohne deinen Namen in den Statistiken. Die Übertragung ist gesichert: nur HTTPS, jeder Versand trägt einen Fingerabdruck und zählt erst, wenn der Server den vollständigen Empfang bestätigt; nach einem Verbindungsabbruch wird er einfach erneut gesendet, ohne Duplikate.",
              it: "Nuova pagina «Classifica»: la tua posizione tra i piloti di LMU Stats Viewer su ogni circuito × classe che hai guidato, calcolata automaticamente dai tuoi migliori giri sull'asciutto — posizione, top %, distacco dal più veloce, la distribuzione dei tempi sul giro con la tua posizione segnata, e i piloti subito davanti e dietro. Funziona anche se non condividi i tuoi giri; tutto è disponibile anche su lmu.cparfait.ovh. Classifiche della community (facoltative, disattivate per impostazione predefinita): Impostazioni → Community ti permette di condividere il miglior giro di ogni sessione per confrontarti con gli altri piloti di LMU Stats Viewer. Prima di attivarle vedi esattamente cosa viene inviato (circuito, vettura, classe, miglior giro e settori, passo mediano, aiuti, il tuo nome pilota LMU — mai i giri degli altri piloti, i tuoi setup, la telemetria o i tuoi file), puoi restare anonimo, scegliere se includere le sessioni passate e cancellare tutto dal server con un clic. Disattivare la condivisione rende anonimi i giri già condivisi: restano nelle statistiche senza il tuo nome. Gli invii sono protetti: solo HTTPS, ogni invio ha un'impronta e viene contato solo quando il server ne conferma la ricezione completa; dopo un'interruzione della connessione viene semplicemente rinviato, senza duplicati.",
            },
          },
          {
            text: {
              en: "Community leaderboards invitation: when the app starts, a window offers to share your best laps, with a preview of your place (“with 1:34.912 at Daytona (Hyper), you would be 12th of 65 drivers”). Your LMU driver name is shown as it will appear (tick “Stay anonymous” to hide it), and nothing is sent until you click “Enable sharing”. If you choose “Later”, it is offered only once more, after a new personal best.",
              fr: "Invitation aux classements de la communauté : au lancement, une fenêtre propose de partager vos meilleurs tours, avec un aperçu de votre place (« avec 1:34.912 à Daytona (Hyper), vous seriez 12ᵉ sur 65 pilotes »). Votre nom de pilote LMU y est affiché tel qu'il apparaîtra (cochez « Rester anonyme » pour le masquer), et rien ne part tant que vous n'avez pas cliqué « Activer le partage ». Si vous choisissez « Plus tard », elle n'est reproposée qu'une seule fois, après un nouveau record personnel.",
              es: "Invitación a las clasificaciones de la comunidad: al iniciar, una ventana propone compartir tus mejores vueltas, con un avance de tu puesto («con 1:34.912 en Daytona (Hyper), serías 12.º de 65 pilotos»). Tu nombre de piloto de LMU se muestra tal como aparecerá (marca «Permanecer anónimo» para ocultarlo), y no se envía nada hasta que pulses «Activar el uso compartido». Si eliges «Más tarde», solo se vuelve a proponer una vez, tras un nuevo récord personal.",
              de: "Einladung zu den Community-Ranglisten: Beim Start bietet ein Fenster an, deine besten Runden zu teilen, mit einer Vorschau deiner Platzierung („mit 1:34.912 in Daytona (Hyper) wärst du 12. von 65 Fahrern“). Dein LMU-Fahrername wird so angezeigt, wie er erscheinen wird (aktiviere „Anonym bleiben“, um ihn auszublenden), und nichts wird gesendet, bevor du auf „Teilen aktivieren“ klickst. Wählst du „Später“, wird sie nur noch einmal angeboten – nach einer neuen persönlichen Bestzeit.",
              it: "Invito alle classifiche della community: all'avvio dell'app, una finestra propone di condividere i tuoi migliori giri, con un'anteprima della tua posizione («con 1:34.912 a Daytona (Hyper), saresti 12° su 65 piloti»). Il tuo nome pilota LMU viene mostrato come apparirà (spunta «Resta anonimo» per nasconderlo), e non viene inviato nulla finché non clicchi «Attiva la condivisione». Se scegli «Più tardi», viene riproposta una sola altra volta, dopo un nuovo record personale.",
            },
          },
          {
            text: {
              en: "Leaderboards page: the tables now look like the dashboard ones (collapsible track headers, clearly visible column titles, brand logo, highlighted performance block), with the same filters as Sessions (Track / Layout / Class / Car / Session / Mode / Version, positions compared on the same basis; by default all game versions are counted, as the filter says) and click-to-filter cells like Sessions and Records. The position reads “Fastest time” when you are 1st and “Bottom X%” in the lower half, instead of a misleading “Top 83%”. Links from the app to the site now let it recognise you: your time and position are pinned at the top of every leaderboard, even when you come back to the site later on its own.",
              fr: "Page Classements : les tableaux reprennent la présentation du tableau de bord (en-têtes de circuit repliables, titres de colonnes bien lisibles, logo de la marque, bloc performance mis en valeur), avec les mêmes filtres que Sessions (Circuit / Tracé / Classe / Voiture / Session / Mode / Version, positions comparées sur la même base ; par défaut, toutes les versions du jeu sont prises en compte, comme l'indique le filtre) et cellules cliquables pour filtrer comme dans Sessions et Records. La position affiche « Meilleur temps » quand vous êtes 1ᵉʳ et « Derniers X % » dans la moitié basse, au lieu d'un « Top 83 % » trompeur. Les liens de l'app vers le site vous y font reconnaître : votre temps et votre position sont épinglés en haut de chaque classement, même quand vous revenez plus tard directement sur le site.",
              es: "Página Clasificaciones: las tablas adoptan la presentación del panel (cabeceras de circuito plegables, títulos de columna bien legibles, logo de la marca, bloque de rendimiento destacado), con los mismos filtros que Sesiones (Circuito / Trazado / Clase / Coche / Sesión / Modo / Versión, posiciones comparadas con la misma base; por defecto se tienen en cuenta todas las versiones del juego, como indica el filtro) y celdas clicables para filtrar como en Sesiones y Récords. La posición muestra «Mejor tiempo» cuando eres 1.º y «Últimos X %» en la mitad inferior, en lugar de un engañoso «Top 83 %». Los enlaces de la app al sitio hacen que te reconozca: tu tiempo y tu posición quedan fijados arriba de cada clasificación, incluso cuando vuelves más tarde directamente al sitio.",
              de: "Seite Ranglisten: Die Tabellen übernehmen die Darstellung des Dashboards (einklappbare Streckenköpfe, gut lesbare Spaltentitel, Markenlogo, hervorgehobener Performance-Block), mit denselben Filtern wie Sitzungen (Strecke / Layout / Klasse / Auto / Sitzung / Modus / Version, Positionen auf derselben Basis verglichen; standardmäßig zählen alle Spielversionen, wie der Filter anzeigt) und anklickbaren Zellen zum Filtern wie in Sitzungen und Rekorde. Die Position zeigt „Bestzeit“, wenn du 1. bist, und „Letzte X %“ in der unteren Hälfte statt eines irreführenden „Top 83 %“. Links aus der App zur Website sorgen dafür, dass sie dich erkennt: Deine Zeit und Position werden oben in jeder Rangliste angeheftet, auch wenn du später direkt zur Website zurückkehrst.",
              it: "Pagina Classifiche: le tabelle ora riprendono lo stile della dashboard (intestazioni dei circuiti comprimibili, titoli delle colonne ben leggibili, logo del marchio, blocco prestazioni in evidenza), con gli stessi filtri di Sessioni (Circuito / Tracciato / Classe / Vettura / Sessione / Modalità / Versione, posizioni confrontate sulla stessa base; per impostazione predefinita vengono considerate tutte le versioni del gioco, come indica il filtro) e celle cliccabili per filtrare come in Sessioni e Record. La posizione mostra «Miglior tempo» quando sei 1° e «Ultimi X%» nella metà inferiore, invece di un fuorviante «Top 83%». I link dall'app al sito ora gli permettono di riconoscerti: il tuo tempo e la tua posizione sono fissati in cima a ogni classifica, anche quando torni più tardi direttamente sul sito.",
            },
          },
          {
            featured: true,
            text: {
              en: "Your live voice announcements now sound like a race engineer. New calls: whether you are catching the car ahead or the car behind is catching you (with the gap per lap and roughly when you will meet), packs of slower traffic coming up in the next laps, a faster-class car arriving behind, your pit window (“you can pit until lap 26”, then “your window is closing”, then “box, box” when fuel or virtual energy becomes critical), direct rivals in your class stopping (and whether they should rejoin ahead or behind you), hybrid battery running low or never deployed, pit lane without the limiter, limiter left on after leaving the pits, a short briefing on the formation lap, a chronically weak sector over your last clean laps, and rain coming when the game's scripted weather file is available and matches the measured temperature.",
              fr: "Tes annonces vocales en direct parlent désormais comme un ingénieur de course. Nouvelles annonces : tu rattrapes la voiture devant ou celle de derrière revient sur toi (avec l'écart gagné par tour et quand vous vous rejoindrez à peu près), paquets de voitures plus lentes à rattraper dans les prochains tours, voiture d'une classe plus rapide qui arrive derrière, ta fenêtre d'arrêt (« tu peux rentrer jusqu'au tour 26 », puis « ta fenêtre se ferme », puis « box, box » quand le carburant ou l'énergie virtuelle devient critique), arrêt de tes rivaux directs dans ta classe (et s'ils devraient ressortir devant ou derrière toi), batterie hybride trop basse ou jamais déployée, voie des stands sans limiteur, limiteur oublié en sortant des stands, court briefing au tour de formation, secteur chroniquement faible sur tes derniers tours propres, et pluie à venir quand le fichier météo scénarisé du jeu est disponible et colle à la température mesurée.",
              es: "Tus anuncios de voz en directo hablan ahora como un ingeniero de carrera. Nuevos avisos: si alcanzas al coche de delante o el de detrás te alcanza (con la diferencia por vuelta y cuándo os juntaréis aproximadamente), grupos de coches más lentos en las próximas vueltas, un coche de una clase más rápida que llega por detrás, tu ventana de parada («puedes entrar hasta la vuelta 26», luego «tu ventana se cierra», luego «box, box» cuando el combustible o la energía virtual se vuelven críticos), paradas de tus rivales directos de clase (y si deberían salir delante o detrás de ti), batería híbrida demasiado baja o nunca desplegada, pit lane sin limitador, limitador olvidado al salir de boxes, un breve briefing en la vuelta de formación, un sector crónicamente débil en tus últimas vueltas limpias y lluvia en camino cuando el archivo de meteorología programada del juego está disponible y coincide con la temperatura medida.",
              de: "Deine Live-Sprachansagen klingen jetzt wie ein Renningenieur. Neue Ansagen: ob du auf den Vordermann aufholst oder der Hintermann auf dich (mit dem Abstand pro Runde und ungefähr wann ihr zusammenkommt), Gruppen langsamerer Autos in den nächsten Runden, ein Auto einer schnelleren Klasse, das von hinten kommt, dein Boxenfenster („du kannst bis Runde 26 reinkommen“, dann „dein Fenster schließt sich“, dann „box, box“, wenn Sprit oder virtuelle Energie kritisch werden), Stopps deiner direkten Klassenrivalen (und ob sie vor oder hinter dir rauskommen sollten), zu niedrige oder nie eingesetzte Hybridbatterie, Boxengasse ohne Begrenzer, nach der Boxenausfahrt vergessener Begrenzer, ein kurzes Briefing in der Einführungsrunde, ein chronisch schwacher Sektor über deine letzten sauberen Runden und kommender Regen, wenn die geskriptete Wetterdatei des Spiels vorhanden ist und zur gemessenen Temperatur passt.",
              it: "I tuoi annunci vocali live ora suonano come quelli di un ingegnere di pista. Nuovi avvisi: se stai riprendendo la vettura davanti o se quella dietro ti sta riprendendo (con il distacco per giro e quando vi incontrerete, all'incirca), gruppi di traffico più lento da raggiungere nei prossimi giri, una vettura di una classe più veloce che arriva da dietro, la tua finestra di pit stop («puoi rientrare fino al giro 26», poi «la tua finestra si sta chiudendo», poi «box, box» quando il carburante o l'energia virtuale diventa critica), le soste dei tuoi rivali diretti di classe (e se dovrebbero rientrare in pista davanti o dietro di te), batteria ibrida troppo scarica o mai utilizzata, corsia box senza limitatore, limitatore lasciato inserito dopo l'uscita dai box, un breve briefing nel giro di formazione, un settore cronicamente debole nei tuoi ultimi giri puliti, e pioggia in arrivo quando il file meteo programmato del gioco è disponibile e corrisponde alla temperatura misurata.",
            },
          },
          {
            text: {
              en: "You can ask the engineer a lot more by voice. With the spotter talk key: who is ahead or behind you in your class, the class leader, whether you are catching the car ahead, upcoming traffic, the weather forecast, tyre temperatures against their working window, brake bias, battery and virtual energy, the session's fastest lap, until which lap you can pit, how many stops are left — and “copy” / “staying out” to acknowledge or silence the pit reminders. With the AI coach talk key, phrased freely: all of the above plus “who is P6 in LMP2?”, “where is number 14?” and more.",
              fr: "Tu peux demander beaucoup plus de choses à l'ingénieur à la voix. Avec la touche « Parler » du spotter : qui est devant ou derrière toi dans ta classe, le leader de ta classe, si tu rattrapes la voiture devant, le trafic à venir, la prévision météo, la température des pneus par rapport à leur fenêtre, la répartition de freinage, la batterie et l'énergie virtuelle, le meilleur tour de la séance, jusqu'à quel tour tu peux rentrer, combien d'arrêts il reste — et « compris » / « je reste dehors » pour accuser réception ou couper les rappels d'arrêt. Avec la touche du Coach IA, en formulant librement : tout cela, plus « qui est P6 en LMP2 ? », « où est la 14 ? » et d'autres.",
              es: "Ahora puedes preguntar mucho más al ingeniero por voz. Con la tecla «Hablar» del spotter: quién va delante o detrás de ti en tu clase, el líder de tu clase, si alcanzas al coche de delante, el tráfico que viene, la previsión meteorológica, la temperatura de los neumáticos frente a su ventana, el reparto de frenada, la batería y la energía virtual, la vuelta rápida de la sesión, hasta qué vuelta puedes entrar, cuántas paradas quedan — y «entendido» / «me quedo fuera» para confirmar o silenciar los avisos de parada. Con la tecla del Coach IA, con tus propias palabras: todo lo anterior, más «¿quién va P6 en LMP2?», «¿dónde está el 14?» y más.",
              de: "Du kannst den Ingenieur jetzt per Stimme viel mehr fragen. Mit der „Sprechen“-Taste des Spotters: wer in deiner Klasse vor oder hinter dir ist, den Klassenführer, ob du auf den Vordermann aufholst, kommenden Verkehr, die Wettervorhersage, die Reifentemperaturen im Vergleich zu ihrem Arbeitsfenster, die Bremsbalance, Batterie und virtuelle Energie, die schnellste Runde der Session, bis zu welcher Runde du reinkommen kannst, wie viele Stopps noch nötig sind — und „verstanden“ / „ich bleibe draußen“, um Boxen-Erinnerungen zu bestätigen oder stummzuschalten. Mit der Taste des KI-Coachs, frei formuliert: all das, plus „wer ist P6 in der LMP2?“, „wo ist die Nummer 14?“ und mehr.",
              it: "Puoi chiedere molte più cose all'ingegnere a voce. Con il tasto «Parla» dello spotter: chi c'è davanti o dietro di te nella tua classe, il leader della classe, se stai riprendendo la vettura davanti, il traffico in arrivo, le previsioni meteo, le temperature delle gomme rispetto alla loro finestra di funzionamento, il bilanciamento di frenata, batteria ed energia virtuale, il giro più veloce della sessione, fino a quale giro puoi rientrare ai box, quante soste mancano — e «ricevuto» / «resto fuori» per confermare o zittire i promemoria di sosta. Con il tasto del Coach IA, formulando liberamente: tutto quanto sopra più «chi è P6 in LMP2?», «dov'è la numero 14?» e altro ancora.",
            },
          },
          {
            text: {
              en: "“Tell me when…” alerts with the AI coach talk key: “tell me when there are ten minutes left”, “…when the car ahead pits”, “…when I'm down to three laps of fuel”, “…when it rains”. The engineer confirms, then says it once when it happens. “Cancel the alerts” clears them.",
              fr: "Alertes « préviens-moi » avec la touche du Coach IA : « préviens-moi quand il reste dix minutes », « …quand la voiture devant s'arrête », « …quand il me reste trois tours d'essence », « …quand il pleut ». L'ingénieur confirme, puis le dit une fois au bon moment. « Annule les alertes » les efface.",
              es: "Alertas «avísame» con la tecla del Coach IA: «avísame cuando queden diez minutos», «…cuando pare el coche de delante», «…cuando me queden tres vueltas de combustible», «…cuando llueva». El ingeniero lo confirma y lo dice una vez en el momento justo. «Cancela las alertas» las borra.",
              de: "„Sag mir, wenn…“-Alarme mit der Taste des KI-Coachs: „sag mir, wenn noch zehn Minuten übrig sind“, „…wenn der Vordermann an die Box geht“, „…wenn ich nur noch drei Runden Sprit habe“, „…wenn es regnet“. Der Ingenieur bestätigt und sagt es einmal im richtigen Moment. „Alarme löschen“ entfernt sie.",
              it: "Avvisi «avvisami quando…» con il tasto del Coach IA: «avvisami quando mancano dieci minuti», «…quando la vettura davanti si ferma ai box», «…quando mi restano tre giri di carburante», «…quando piove». L'ingegnere conferma, poi lo dice una volta al momento giusto. «Annulla gli avvisi» li cancella.",
            },
          },
          {
            text: {
              en: "Instant answers without AI: with the AI coach talk key, factual questions (gaps, fuel, pit window, who is ahead…) are now answered immediately by the app, with exact numbers and at no cost; the AI only handles open questions and advice. When the AI is asked, the engineer first says a short “copy, checking” so you know you were heard. Can be switched off in Settings → AI Coach to send every question to the AI as before.",
              fr: "Réponses instantanées sans IA : avec la touche du Coach IA, les questions factuelles (écarts, carburant, fenêtre d'arrêt, qui est devant…) sont désormais répondues tout de suite par l'application, avec des chiffres exacts et sans coût ; l'IA ne garde que les questions ouvertes et les conseils. Quand l'IA est sollicitée, l'ingénieur dit d'abord un bref « reçu, je regarde » pour que tu saches qu'il t'a entendu. Désactivable dans Configuration → Coach IA pour tout envoyer à l'IA comme avant.",
              es: "Respuestas instantáneas sin IA: con la tecla del Coach IA, las preguntas factuales (diferencias, combustible, ventana de parada, quién va delante…) las responde ahora la aplicación al momento, con cifras exactas y sin coste; la IA solo se encarga de las preguntas abiertas y los consejos. Cuando se consulta a la IA, el ingeniero dice primero un breve «recibido, lo miro» para que sepas que te ha oído. Se puede desactivar en Configuración → Coach IA para enviarlo todo a la IA como antes.",
              de: "Sofortige Antworten ohne KI: Mit der Taste des KI-Coachs beantwortet die App Sachfragen (Abstände, Sprit, Boxenfenster, wer vor dir ist…) jetzt sofort selbst, mit exakten Zahlen und ohne Kosten; die KI übernimmt nur noch offene Fragen und Ratschläge. Wird die KI gefragt, sagt der Ingenieur zuerst ein kurzes „verstanden, ich schaue nach“, damit du weißt, dass er dich gehört hat. In Einstellungen → KI-Coach abschaltbar, um wie bisher alles an die KI zu schicken.",
              it: "Risposte istantanee senza IA: con il tasto del Coach IA, alle domande fattuali (distacchi, carburante, finestra di sosta, chi c'è davanti…) ora risponde subito l'app, con numeri esatti e senza costi; l'IA si occupa solo delle domande aperte e dei consigli. Quando viene interpellata l'IA, l'ingegnere dice prima un breve «ricevuto, controllo» così sai che ti ha sentito. Disattivabile in Impostazioni → Coach IA per inviare ogni domanda all'IA come prima.",
            },
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            text: {
              en: "“References” and the new leaderboard are merged into a single “Leaderboards” menu with two tabs: “My position” (your community rank on each combo, now shown next to your OhneSpeed level) and “OhneSpeed references” (the former References page, unchanged). Links to the old page still work. With the OhneSpeed option off, only the community leaderboard is shown.",
              fr: "« Références » et le nouveau classement sont réunis dans un seul menu « Classements » à deux onglets : « Ma position » (votre rang communautaire sur chaque combo, désormais affiché à côté de votre niveau OhneSpeed) et « Références OhneSpeed » (l'ancienne page Références, inchangée). Les liens vers l'ancienne page fonctionnent toujours. Option OhneSpeed désactivée : seul le classement communautaire est affiché.",
              es: "«Referencias» y la nueva clasificación se reúnen en un único menú «Clasificaciones» con dos pestañas: «Mi posición» (tu puesto en la comunidad en cada combo, ahora junto a tu nivel OhneSpeed) y «Referencias OhneSpeed» (la antigua página Referencias, sin cambios). Los enlaces a la página antigua siguen funcionando. Con la opción OhneSpeed desactivada, solo se muestra la clasificación de la comunidad.",
              de: "„Referenzen“ und die neue Rangliste sind in einem Menü „Ranglisten“ mit zwei Tabs vereint: „Meine Position“ (dein Community-Rang auf jeder Kombo, jetzt neben deiner OhneSpeed-Stufe) und „OhneSpeed-Referenzen“ (die bisherige Referenzen-Seite, unverändert). Links zur alten Seite funktionieren weiterhin. Bei deaktivierter OhneSpeed-Option wird nur die Community-Rangliste angezeigt.",
              it: "«Riferimenti» e la nuova classifica sono riuniti in un unico menu «Classifiche» con due schede: «La mia posizione» (la tua posizione nella community su ogni combo, ora mostrata accanto al tuo livello OhneSpeed) e «Riferimenti OhneSpeed» (la vecchia pagina Riferimenti, invariata). I link alla vecchia pagina funzionano ancora. Con l'opzione OhneSpeed disattivata viene mostrata solo la classifica della community.",
            },
          },
          {
            featured: true,
            text: {
              en: "Live announcements no longer need the Live page to be open. The engineer (announcements, corner coach, “tell me when” alerts) now talks whatever page you are on, even with the app minimised or hidden in the tray — just drive. Settings → Voice → “Announcements on every page” switches back to the previous behaviour (announcements only while the Live page is shown).",
              fr: "Les annonces en direct n'exigent plus que la page Live soit ouverte. L'ingénieur (annonces, coach par virage, alertes « préviens-moi ») parle désormais quelle que soit la page affichée, même application réduite ou cachée dans la barre des tâches — il suffit de rouler. Configuration → Voix → « Annonces sur toutes les pages » permet de revenir au fonctionnement précédent (annonces seulement quand la page Live est affichée).",
              es: "Los anuncios en directo ya no necesitan que la página Live esté abierta. El ingeniero (anuncios, coach por curva, alertas «avísame») habla ahora en cualquier página, incluso con la aplicación minimizada u oculta en la bandeja: solo tienes que conducir. Configuración → Voz → «Anuncios en todas las páginas» permite volver al funcionamiento anterior (anuncios solo con la página Live visible).",
              de: "Live-Ansagen brauchen die Live-Seite nicht mehr. Der Ingenieur (Ansagen, Kurven-Coach, „Sag mir, wenn…“-Alarme) spricht jetzt auf jeder Seite, auch bei minimierter oder im Infobereich versteckter App — einfach fahren. Einstellungen → Stimme → „Ansagen auf allen Seiten“ stellt das bisherige Verhalten wieder her (Ansagen nur bei angezeigter Live-Seite).",
              it: "Gli annunci live non richiedono più che la pagina Live sia aperta. L'ingegnere (annunci, coach curva per curva, avvisi «avvisami quando») ora parla qualunque sia la pagina visualizzata, anche con l'app ridotta a icona o nascosta nell'area di notifica — basta guidare. Impostazioni → Voce → «Annunci su tutte le pagine» permette di tornare al comportamento precedente (annunci solo quando è visualizzata la pagina Live).",
            },
          },
          {
            text: {
              en: "New default radio effect, “Pit radio” (Settings → Voice): a 250–4800 Hz band, soft saturation, light hiss and squelch clicks, with the opening beep and roger beep kept. The original effect stays available as “Classic”, and a “Compare” button plays the same line with one then the other. Also new: optional push-to-talk beeps (high when the mic opens, low when your question is sent).",
              fr: "Nouvel effet radio par défaut, « Radio stand » (Configuration → Voix) : bande 250–4800 Hz, saturation douce, souffle discret et clics de squelch, avec le bip d'ouverture et le roger beep conservés. L'effet d'origine reste disponible sous le nom « Classique », et un bouton « Comparer » joue la même phrase avec l'un puis l'autre. Nouveau aussi : des bips de push-to-talk en option (aigu à l'ouverture du micro, grave à l'envoi de ta question).",
              es: "Nuevo efecto de radio por defecto, «Radio de boxes» (Configuración → Voz): banda 250–4800 Hz, saturación suave, soplido ligero y clics de squelch, manteniendo el pitido de apertura y el roger beep. El efecto original sigue disponible como «Clásico», y un botón «Comparar» reproduce la misma frase con uno y luego con el otro. También nuevo: pitidos de push-to-talk opcionales (agudo al abrirse el micro, grave al enviar tu pregunta).",
              de: "Neuer Standard-Funkeffekt „Boxenfunk“ (Einstellungen → Stimme): Band 250–4800 Hz, sanfte Sättigung, leises Rauschen und Squelch-Klicks, Öffnungston und Roger-Beep bleiben erhalten. Der ursprüngliche Effekt bleibt als „Klassisch“ verfügbar, und eine Schaltfläche „Vergleichen“ spielt denselben Satz erst mit dem einen, dann mit dem anderen. Ebenfalls neu: optionale Push-to-Talk-Töne (hoch beim Öffnen des Mikros, tief beim Senden deiner Frage).",
              it: "Nuovo effetto radio predefinito, «Radio box» (Impostazioni → Voce): banda 250–4800 Hz, saturazione morbida, leggero fruscio e clic di squelch, mantenendo il bip di apertura e il roger beep. L'effetto originale resta disponibile come «Classico», e un pulsante «Confronta» riproduce la stessa frase con l'uno e poi con l'altro. Novità anche: bip di push-to-talk opzionali (acuto quando si apre il microfono, grave quando la tua domanda viene inviata).",
            },
          },
          {
            text: {
              en: "New “Announcement rate” setting (Settings → Voice). “Engineer” (default): one call at a time — safety calls always get through —, the lap time, sectors and gaps said on the line are merged into a single sentence, and the same information is no longer repeated lap after lap (the lap time every third lap in a race, the gap to the leader every fifth lap, a personal best only when it is worth it); the corner coach also no longer tells you to push when fuel, a tyre or the car says to manage. “Full”: everything, every time, exactly as before. Both modes have exactly the same announcements.",
              fr: "Nouveau réglage « Débit des annonces » (Configuration → Voix). « Ingénieur » (par défaut) : une annonce à la fois — la sécurité passe toujours —, le chrono, les secteurs et les écarts dits sur la ligne sont fusionnés en une seule phrase, et la même information n'est plus répétée tour après tour (le chrono un tour sur trois en course, l'écart au leader un tour sur cinq, un meilleur tour seulement quand il vaut le coup) ; le coach par virage ne te dit plus d'attaquer quand le carburant, un pneu ou la voiture imposent de gérer. « Complet » : tout, à chaque fois, exactement comme avant. Les deux modes ont exactement les mêmes annonces.",
              es: "Nuevo ajuste «Ritmo de los anuncios» (Configuración → Voz). «Ingeniero» (por defecto): un aviso cada vez — los de seguridad siempre pasan —, el tiempo de vuelta, los sectores y las diferencias en la línea se fusionan en una sola frase, y la misma información ya no se repite vuelta tras vuelta (el tiempo una vuelta de cada tres en carrera, la diferencia con el líder una de cada cinco, una mejor vuelta solo cuando merece la pena); el coach por curva tampoco te pide atacar cuando el combustible, un neumático o el coche piden gestionar. «Completo»: todo, siempre, exactamente como antes. Los dos modos tienen exactamente los mismos anuncios.",
              de: "Neue Einstellung „Ansage-Rhythmus“ (Einstellungen → Stimme). „Ingenieur“ (Standard): eine Ansage auf einmal — Sicherheitsansagen kommen immer durch —, Rundenzeit, Sektoren und Abstände an der Linie werden zu einem einzigen Satz zusammengefasst, und dieselbe Information wird nicht mehr Runde für Runde wiederholt (die Rundenzeit im Rennen jede dritte Runde, der Abstand zum Führenden jede fünfte, eine Bestzeit nur, wenn sie sich lohnt); der Kurven-Coach sagt dir auch nicht mehr, Gas zu geben, wenn Sprit, ein Reifen oder das Auto Schonen verlangen. „Vollständig“: alles, jedes Mal, genau wie bisher. Beide Modi haben genau dieselben Ansagen.",
              it: "Nuova impostazione «Frequenza degli annunci» (Impostazioni → Voce). «Ingegnere» (predefinita): un annuncio alla volta — quelli di sicurezza passano sempre —, il tempo sul giro, i settori e i distacchi detti sul traguardo vengono uniti in un'unica frase, e la stessa informazione non viene più ripetuta giro dopo giro (il tempo sul giro un giro su tre in gara, il distacco dal leader un giro su cinque, un miglior giro personale solo quando ne vale la pena); inoltre il coach curva per curva non ti dice più di spingere quando il carburante, una gomma o la vettura impongono di gestire. «Completo»: tutto, ogni volta, esattamente come prima. Le due modalità hanno esattamente gli stessi annunci.",
            },
          },
          {
            text: {
              en: "Coaching on the four US Track Pass circuits. New commented video lap guides whose corner-by-corner advice now feeds the AI coach: Daytona in GT3, Hypercar and both LMP2 specs (ELMS cars get the ELMS guide), Laguna Seca in Hypercar and Long Beach in GT3 — plus video links for Long Beach in Hypercar, Road Atlanta in every class and Laguna Seca in LMP2. Long Beach also gets corner-by-corner braking notes, and Laguna Seca gets its elevation in the telemetry 3D view.",
              fr: "Coaching sur les quatre circuits du US Track Pass. Nouveaux guides vidéo commentés dont les conseils virage par virage nourrissent désormais le Coach IA : Daytona en GT3, Hypercar et dans les deux spécifications LMP2 (les voitures ELMS reçoivent le guide ELMS), Laguna Seca en Hypercar et Long Beach en GT3 — plus des liens vidéo pour Long Beach en Hypercar, Road Atlanta dans toutes les classes et Laguna Seca en LMP2. Long Beach reçoit aussi des repères de freinage virage par virage, et Laguna Seca son relief dans la vue 3D de la télémétrie.",
              es: "Coaching en los cuatro circuitos del US Track Pass. Nuevas guías de vídeo comentadas cuyos consejos curva a curva alimentan ahora al Coach IA: Daytona en GT3, Hypercar y en las dos especificaciones LMP2 (los coches ELMS reciben la guía ELMS), Laguna Seca en Hypercar y Long Beach en GT3, además de enlaces de vídeo para Long Beach en Hypercar, Road Atlanta en todas las clases y Laguna Seca en LMP2. Long Beach recibe también referencias de frenada curva a curva, y Laguna Seca su relieve en la vista 3D de la telemetría.",
              de: "Coaching auf den vier Strecken des US Track Pass. Neue kommentierte Video-Rundenguides, deren Tipps Kurve für Kurve jetzt in den KI-Coach einfließen: Daytona in GT3, Hypercar und beiden LMP2-Spezifikationen (ELMS-Autos bekommen den ELMS-Guide), Laguna Seca in Hypercar und Long Beach in GT3 — dazu Videolinks für Long Beach in Hypercar, Road Atlanta in allen Klassen und Laguna Seca in LMP2. Long Beach bekommt außerdem Bremspunkte Kurve für Kurve, Laguna Seca ihr Höhenprofil in der 3D-Ansicht der Telemetrie.",
              it: "Coaching sui quattro circuiti dello US Track Pass. Nuove guide video commentate del giro, i cui consigli curva per curva ora alimentano il Coach IA: Daytona in GT3, Hypercar e in entrambe le specifiche LMP2 (le vetture ELMS ricevono la guida ELMS), Laguna Seca in Hypercar e Long Beach in GT3 — più link video per Long Beach in Hypercar, Road Atlanta in tutte le classi e Laguna Seca in LMP2. Long Beach riceve anche note di frenata curva per curva, e Laguna Seca la sua altimetria nella vista 3D della telemetria.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            text: {
              en: "The first-launch assistant could pick the wrong driver name — sometimes an AI driver's, apparently at random. It took the most frequent name in your latest results, yet in offline races the same AI drivers appear in every session, tied with you. It now uses the driver the game marks as the player in its results, then the name in your LMU profile. If it still cannot tell, it shows a list to pick from. The name can still be changed in Settings.",
              fr: "L'assistant de premier lancement pouvait retenir un mauvais nom de pilote — parfois celui d'une IA, apparemment au hasard. Il prenait le nom le plus fréquent de vos derniers résultats, or en course hors ligne les mêmes IA figurent dans chaque session, à égalité avec vous. Il se fie désormais au pilote que le jeu marque comme joueur dans ses résultats, puis au nom de votre profil LMU ; s'il ne peut toujours pas trancher, il affiche une liste où choisir. Le nom reste modifiable dans la Configuration.",
              es: "El asistente del primer inicio podía elegir un nombre de piloto equivocado — a veces el de una IA, aparentemente al azar. Tomaba el nombre más frecuente de tus últimos resultados, pero en carreras sin conexión las mismas IA aparecen en cada sesión, empatadas contigo. Ahora usa el piloto que el juego marca como jugador en sus resultados y, después, el nombre de tu perfil de LMU; si aun así no puede decidir, muestra una lista para elegir. El nombre sigue siendo modificable en la Configuración.",
              de: "Der Assistent beim ersten Start konnte einen falschen Fahrernamen übernehmen — manchmal den einer KI, scheinbar zufällig. Er nahm den häufigsten Namen deiner letzten Ergebnisse, doch in Offline-Rennen stehen dieselben KI-Fahrer in jeder Sitzung, gleichauf mit dir. Jetzt nutzt er den Fahrer, den das Spiel in seinen Ergebnissen als Spieler markiert, danach den Namen aus deinem LMU-Profil; kann er immer noch nicht entscheiden, zeigt er eine Liste zur Auswahl. Der Name bleibt in den Einstellungen änderbar.",
              it: "L'assistente del primo avvio poteva scegliere il nome pilota sbagliato — a volte quello di un pilota IA, apparentemente a caso. Prendeva il nome più frequente nei tuoi ultimi risultati, ma nelle gare offline gli stessi piloti IA compaiono in ogni sessione, a pari merito con te. Ora usa il pilota che il gioco indica come giocatore nei suoi risultati, poi il nome del tuo profilo LMU. Se ancora non riesce a capirlo, mostra un elenco da cui scegliere. Il nome si può sempre cambiare nelle Impostazioni.",
            },
          },
          {
            text: {
              en: "The 2024/25 Peugeot 9X8 had no car picture anywhere in the app: the game writes its name as “Peugeot 9x8 (2024/25)”, which was not recognised. It now shows the 9X8 Evo picture.",
              fr: "La Peugeot 9X8 2024/25 n'avait aucune image dans l'app : le jeu écrit son nom « Peugeot 9x8 (2024/25) », qui n'était pas reconnu. Elle affiche désormais l'image de la 9X8 Evo.",
              es: "El Peugeot 9X8 2024/25 no tenía imagen en ninguna parte de la app: el juego escribe su nombre como «Peugeot 9x8 (2024/25)», que no se reconocía. Ahora muestra la imagen del 9X8 Evo.",
              de: "Der Peugeot 9X8 2024/25 hatte nirgends in der App ein Bild: Das Spiel schreibt seinen Namen als „Peugeot 9x8 (2024/25)“, was nicht erkannt wurde. Jetzt wird das Bild des 9X8 Evo angezeigt.",
              it: "La Peugeot 9X8 2024/25 non aveva nessuna immagine nell'app: il gioco scrive il suo nome come «Peugeot 9x8 (2024/25)», che non veniva riconosciuto. Ora mostra l'immagine della 9X8 Evo.",
            },
          },
          {
            text: {
              en: "In multi-class races, the “rival” voice command often described the nearest car as being in “another class” instead of saying whether it was a faster or slower class: the class names reported live by the game were not recognised. They are now.",
              fr: "En course multiclasse, la commande vocale « rival » décrivait souvent la voiture la plus proche comme étant d'une « autre classe » au lieu de dire si elle était d'une classe plus rapide ou plus lente : les noms de classe envoyés en direct par le jeu n'étaient pas reconnus. Ils le sont désormais.",
              es: "En carreras multiclase, el comando de voz «rival» describía a menudo el coche más cercano como de «otra clase» en lugar de decir si era una clase más rápida o más lenta: los nombres de clase enviados en directo por el juego no se reconocían. Ahora sí.",
              de: "In Mehrklassenrennen beschrieb der Sprachbefehl „Rivale“ das nächste Auto oft als „andere Klasse“, statt zu sagen, ob es eine schnellere oder langsamere Klasse ist: Die live vom Spiel gemeldeten Klassennamen wurden nicht erkannt. Jetzt schon.",
              it: "Nelle gare multiclasse, il comando vocale «rivale» descriveva spesso la vettura più vicina come di «un'altra classe» invece di dire se fosse di una classe più veloce o più lenta: i nomi di classe inviati in tempo reale dal gioco non venivano riconosciuti. Ora sì.",
            },
          },
          {
            text: {
              en: "An announcement cut off at the very moment it was being prepared (muting, a new session) could still be read out by the system voice. It is now dropped.",
              fr: "Une annonce coupée pile pendant sa préparation (coupure du son, nouvelle session) pouvait quand même être lue par la voix système. Elle est désormais abandonnée.",
              es: "Un anuncio cortado justo mientras se preparaba (silencio, nueva sesión) podía leerse igualmente con la voz del sistema. Ahora se descarta.",
              de: "Eine Ansage, die genau während ihrer Vorbereitung abgebrochen wurde (Stummschalten, neue Sitzung), konnte trotzdem von der Systemstimme vorgelesen werden. Sie wird jetzt verworfen.",
              it: "Un annuncio interrotto proprio mentre veniva preparato (audio disattivato, nuova sessione) poteva comunque essere letto dalla voce di sistema. Ora viene scartato.",
            },
          },
          {
            text: {
              en: "Road Atlanta: the braking references given to the coach, written before the circuit came out in the game, did not match the track — a “chicane” in the Esses (which are flat out) and Turn 10A, the heaviest braking zone of the lap, described as flat out. They have been rewritten corner by corner from the in-game layout.",
              fr: "Road Atlanta : les repères de freinage fournis au coach, rédigés avant la sortie du circuit en jeu, ne correspondaient pas au tracé — une « chicane » dans les S (qui passent à fond) et le virage 10A, plus gros freinage du tour, décrit comme à fond. Ils ont été réécrits virage par virage d'après le tracé du jeu.",
              es: "Road Atlanta: las referencias de frenada que recibía el coach, redactadas antes de que el circuito saliera en el juego, no correspondían al trazado: una «chicane» en las eses (que se pasan a fondo) y la curva 10A, la mayor frenada de la vuelta, descrita como a fondo. Se han reescrito curva a curva según el trazado del juego.",
              de: "Road Atlanta: Die Bremspunkte für den Coach, geschrieben bevor die Strecke im Spiel erschien, passten nicht zur Strecke — eine „Schikane“ in den Esses (die voll gefahren werden) und Kurve 10A, die härteste Bremszone der Runde, als Vollgas beschrieben. Sie wurden Kurve für Kurve nach dem Streckenverlauf im Spiel neu geschrieben.",
              it: "Road Atlanta: i riferimenti di frenata forniti al coach, scritti prima che il circuito uscisse nel gioco, non corrispondevano al tracciato — una «chicane» nelle Esses (che si percorrono in pieno) e la curva 10A, la frenata più forte del giro, descritta come da fare in pieno. Sono stati riscritti curva per curva in base al tracciato del gioco.",
            },
          },
          {
            text: {
              en: "Daytona and Laguna Seca had no community lap-time benchmark (Alien / Competitive… tiers) although the reference sheet covers them. They now do. At Daytona, the corner coach also ignored the Le Mans Chicane, the heaviest braking zone of the lap; it is now included.",
              fr: "Daytona et Laguna Seca n'avaient pas de temps de référence communautaires (niveaux Alien / Compétitif…) alors que la feuille de référence les couvre. C'est corrigé. À Daytona, le coach par virage ignorait aussi la chicane Le Mans, plus gros freinage du tour ; elle est désormais prise en compte.",
              es: "Daytona y Laguna Seca no tenían tiempos de referencia de la comunidad (niveles Alien / Competitivo…) aunque la hoja de referencia los cubre. Ya los tienen. En Daytona, el coach por curva también ignoraba la chicane Le Mans, la mayor frenada de la vuelta; ahora se tiene en cuenta.",
              de: "Daytona und Laguna Seca hatten keine Community-Referenzzeiten (Stufen Alien / Wettbewerb…), obwohl das Referenzblatt sie abdeckt. Jetzt schon. In Daytona ignorierte der Kurven-Coach außerdem die Le-Mans-Schikane, die härteste Bremszone der Runde; sie wird jetzt berücksichtigt.",
              it: "Daytona e Laguna Seca non avevano tempi di riferimento della community (livelli Alien / Competitivo…) sebbene la tabella di riferimento li copra. Ora sì. A Daytona, il coach curva per curva ignorava anche la Le Mans Chicane, la frenata più forte del giro; ora è inclusa.",
            },
          },
          {
            text: {
              en: "Wrong braking references removed. Checked against the official track layouts, the community braking guide described corners that do not exist at those places on seven circuits — Sebring, COTA, Interlagos, Paul Ricard, Fuji, Portimão and Bahrain (a “hairpin” at Sebring's fast Sunset Bend, corner names borrowed from other circuits, flat corners given as braking zones, missing hairpins). The coach no longer uses them: better no reference than a wrong one. Their video guides are still used. Le Mans, Monza, Spa and Imola, whose references match the track, are kept.",
              fr: "Repères de freinage erronés retirés. Vérifié contre les tracés officiels, le guide de freinage communautaire décrivait sur sept circuits des virages qui n'existent pas à ces endroits — Sebring, COTA, Interlagos, Paul Ricard, Fuji, Portimão et Bahreïn (une « épingle » dans la rapide courbe Sunset Bend de Sebring, des noms de virages empruntés à d'autres circuits, des virages à fond présentés comme des freinages, des épingles absentes). Le coach ne les utilise plus : mieux vaut pas de repère qu'un repère faux. Les guides vidéo de ces circuits restent utilisés. Le Mans, Monza, Spa et Imola, dont les repères correspondent au tracé, sont conservés.",
              es: "Referencias de frenada erróneas eliminadas. Comprobada con los trazados oficiales, la guía de frenada de la comunidad describía en siete circuitos curvas que no existen en esos puntos: Sebring, COTA, Interlagos, Paul Ricard, Fuji, Portimão y Baréin (una «horquilla» en la rápida Sunset Bend de Sebring, nombres de curvas tomados de otros circuitos, curvas a fondo presentadas como frenadas, horquillas ausentes). El coach ya no las usa: mejor ninguna referencia que una falsa. Las guías de vídeo de esos circuitos se siguen usando. Le Mans, Monza, Spa e Imola, cuyas referencias coinciden con el trazado, se mantienen.",
              de: "Falsche Bremspunkte entfernt. Abgeglichen mit den offiziellen Streckenverläufen beschrieb der Community-Bremsguide auf sieben Strecken Kurven, die es an diesen Stellen nicht gibt — Sebring, COTA, Interlagos, Paul Ricard, Fuji, Portimão und Bahrain (eine „Haarnadel“ in Sebrings schneller Sunset Bend, Kurvennamen anderer Strecken, Vollgaskurven als Bremszonen, fehlende Haarnadeln). Der Coach verwendet sie nicht mehr: lieber kein Bremspunkt als ein falscher. Die Videoguides dieser Strecken werden weiter genutzt. Le Mans, Monza, Spa und Imola, deren Angaben zur Strecke passen, bleiben erhalten.",
              it: "Rimossi i riferimenti di frenata errati. Verificata sui tracciati ufficiali, la guida di frenata della community descriveva su sette circuiti curve che in quei punti non esistono — Sebring, COTA, Interlagos, Paul Ricard, Fuji, Portimão e Bahrain (un «tornante» nella veloce Sunset Bend di Sebring, nomi di curve presi da altri circuiti, curve in pieno indicate come zone di frenata, tornanti mancanti). Il coach non li usa più: meglio nessun riferimento che uno sbagliato. Le guide video di questi circuiti restano in uso. Le Mans, Monza, Spa e Imola, i cui riferimenti corrispondono al tracciato, sono mantenuti.",
            },
          },
          {
            text: {
              en: "At Imola and Interlagos, the coach never received its video lap guide (nor, at Imola, its braking references): the game names these circuits “Autodromo Enzo e Dino Ferrari” and “Autodromo Jose Carlos Pace”, which were not recognised. They now are.",
              fr: "À Imola et Interlagos, le coach ne recevait jamais son guide vidéo (ni, à Imola, ses repères de freinage) : le jeu nomme ces circuits « Autodromo Enzo e Dino Ferrari » et « Autodromo Jose Carlos Pace », noms qui n'étaient pas reconnus. Ils le sont désormais.",
              es: "En Imola e Interlagos, el coach nunca recibía su guía de vídeo (ni, en Imola, sus referencias de frenada): el juego llama a estos circuitos «Autodromo Enzo e Dino Ferrari» y «Autodromo Jose Carlos Pace», nombres que no se reconocían. Ahora sí.",
              de: "In Imola und Interlagos bekam der Coach nie seinen Video-Rundenguide (und in Imola auch keine Bremspunkte): Das Spiel nennt diese Strecken „Autodromo Enzo e Dino Ferrari“ und „Autodromo Jose Carlos Pace“, was nicht erkannt wurde. Jetzt schon.",
              it: "A Imola e Interlagos il coach non riceveva mai la sua guida video del giro (né, a Imola, i riferimenti di frenata): il gioco chiama questi circuiti «Autodromo Enzo e Dino Ferrari» e «Autodromo Jose Carlos Pace», nomi che non venivano riconosciuti. Ora sì.",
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
            text: {
              en: "The two US Track Pack 2 circuits are supported: Grand Prix of Long Beach and Michelin Raceway Road Atlanta. Flags, setup folders and track maps are all in place — and the map is bundled with the app, so you see the circuit outline from your very first session instead of having to drive a full lap for it to appear.",
              fr: "Les deux circuits du US Track Pack 2 sont pris en charge : Grand Prix of Long Beach et Michelin Raceway Road Atlanta. Drapeaux, dossiers de setups et carte du circuit sont en place — et le tracé est livré avec l'application, donc tu vois la carte dès ta première session au lieu de devoir boucler un tour complet pour qu'elle apparaîsse.",
              es: "Los dos circuitos del US Track Pack 2 son compatibles: Grand Prix of Long Beach y Michelin Raceway Road Atlanta. Banderas, carpetas de setups y mapa del circuito ya están listos, y el trazado viene incluido en la aplicación: verás el mapa desde tu primera sesión en lugar de tener que completar una vuelta para que aparezca.",
              de: "Die beiden Strecken des US Track Pack 2 werden unterstützt: Grand Prix of Long Beach und Michelin Raceway Road Atlanta. Flaggen, Setup-Ordner und Streckenkarte sind vorhanden — und der Streckenverlauf ist in der App mitgeliefert, du siehst die Karte also schon in deiner ersten Sitzung, statt erst eine ganze Runde fahren zu müssen.",
              it: "I due circuiti dello US Track Pack 2 sono supportati: Grand Prix of Long Beach e Michelin Raceway Road Atlanta. Bandiere, cartelle dei setup e mappe del circuito sono tutte pronte — e la mappa è inclusa nell'app, quindi vedi il profilo del circuito fin dalla tua primissima sessione invece di dover completare un giro intero perché compaia.",
            },
          },
          {
            featured: true,
            text: {
              en: "Overlays can now be placed on any of your screens. Until now they were locked to the main one: the overlay layer covered that screen and nothing else, so a widget simply could not be dragged onto a second monitor. The layer now spans your whole desktop — switch on Edit Mode and drag a widget wherever you want it, including a side screen. Existing layouts are untouched, and the Edit Mode panel stays centred on your main screen. Each active overlay also shows which screen it sits on — the number Windows gives it, the one “Identify” displays in your display settings. Change your screen setup and nothing is lost: the overlay layer follows the new arrangement, and any widget left outside every active screen comes back to your main one. Escape always leaves Edit Mode.",
              fr: "Les overlays peuvent désormais être placés sur n'importe lequel de tes écrans. Jusqu'ici ils étaient prisonniers de l'écran principal : le calque des overlays ne couvrait que celui-ci, un widget ne pouvait donc pas être glissé sur un second moniteur. Le calque couvre maintenant tout ton bureau — active le Mode Édition et glisse un widget où tu veux, y compris sur un écran latéral. Les dispositions existantes ne bougent pas, et l'encart du Mode Édition reste centré sur ton écran principal. Chaque overlay actif indique aussi sur quel écran il se trouve — le numéro donné par Windows, celui qu'affiche « Identifier » dans tes paramètres d'affichage. Si tu changes de configuration d'écrans, rien n'est perdu : le calque suit la nouvelle disposition, et un widget resté en dehors de tout écran actif revient sur l'écran principal. Échap quitte toujours le Mode Édition.",
              es: "Ahora los overlays pueden colocarse en cualquiera de tus pantallas. Hasta ahora quedaban encerrados en la principal: la capa de overlays solo cubría esa pantalla, así que un widget no podía arrastrarse a un segundo monitor. La capa abarca ahora todo el escritorio: activa el Modo Edición y arrastra un widget donde quieras, incluida una pantalla lateral. Las disposiciones existentes no cambian, y el panel del Modo Edición sigue centrado en la pantalla principal. Cada overlay activo indica además en qué pantalla está — el número que le da Windows, el que muestra «Identificar» en la configuración de pantalla. Si cambias de configuración no se pierde nada: la capa sigue la nueva disposición y cualquier widget que quede fuera de toda pantalla activa vuelve a la principal. Escape siempre sale del Modo Edición.",
              de: "Overlays lassen sich jetzt auf jedem deiner Bildschirme platzieren. Bisher waren sie auf den Hauptbildschirm beschränkt: Die Overlay-Ebene deckte nur diesen ab, ein Widget ließ sich also nicht auf einen zweiten Monitor ziehen. Die Ebene erstreckt sich nun über den gesamten Desktop — aktiviere den Bearbeitungsmodus und zieh ein Widget dorthin, wo du es haben willst, auch auf einen seitlichen Bildschirm. Bestehende Anordnungen bleiben unverändert, und der Hinweis des Bearbeitungsmodus bleibt auf dem Hauptbildschirm zentriert. Jedes aktive Overlay zeigt zudem, auf welchem Bildschirm es liegt — die Nummer von Windows, also die, die „Identifizieren“ in den Anzeigeeinstellungen einblendet. Änderst du deine Bildschirme, geht nichts verloren: Die Ebene folgt der neuen Anordnung, und ein Widget außerhalb aller aktiven Bildschirme kehrt auf den Hauptbildschirm zurück. Escape verlässt den Bearbeitungsmodus immer.",
              it: "Ora gli overlay possono essere posizionati su qualsiasi tuo schermo. Finora erano bloccati su quello principale: il livello degli overlay copriva solo quello schermo, quindi un widget semplicemente non poteva essere trascinato su un secondo monitor. Ora il livello copre tutto il desktop — attiva la Modalità modifica e trascina un widget dove vuoi, anche su uno schermo laterale. Le disposizioni esistenti restano invariate, e il pannello della Modalità modifica resta centrato sul tuo schermo principale. Ogni overlay attivo indica anche su quale schermo si trova — il numero che gli assegna Windows, quello mostrato da «Identifica» nelle impostazioni dello schermo. Se cambi la configurazione degli schermi non si perde nulla: il livello degli overlay segue la nuova disposizione, e un widget rimasto fuori da tutti gli schermi attivi torna su quello principale. Esc esce sempre dalla Modalità modifica.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            text: {
              en: "The Sessions and Records pages refresh on their own again. A session driven while the app was open was correctly imported when you came back to it — the dashboard updated — but those two pages kept showing the previous list until you changed a filter or left and came back, which looked like the session had been missed.",
              fr: "Les pages Sessions et Records se rafraîchissent à nouveau d'elles-mêmes. Une session couru pendant que l'application était ouverte était bien importée au retour sur l'app — le tableau de bord se mettait à jour — mais ces deux pages continuaient d'afficher la liste précédente jusqu'à ce qu'on change un filtre ou qu'on quitte la page, ce qui donnait l'impression que la session avait été oubliée.",
              es: "Las páginas Sesiones y Récords vuelven a actualizarse solas. Una sesión corrida con la aplicación abierta sí se importaba al volver a ella — el panel se actualizaba — pero esas dos páginas seguían mostrando la lista anterior hasta que cambiabas un filtro o salías de la página, lo que parecía que la sesión se había perdido.",
              de: "Die Seiten Sitzungen und Rekorde aktualisieren sich wieder von selbst. Eine Sitzung, die bei geöffneter App gefahren wurde, wurde bei der Rückkehr korrekt importiert — die Übersicht aktualisierte sich — aber diese beiden Seiten zeigten weiter die vorherige Liste, bis man einen Filter änderte oder die Seite verließ, was so aussah, als wäre die Sitzung übersehen worden.",
              it: "Le pagine Sessioni e Record si aggiornano di nuovo da sole. Una sessione guidata mentre l'app era aperta veniva importata correttamente quando ci tornavi — la dashboard si aggiornava — ma quelle due pagine continuavano a mostrare l'elenco precedente finché non cambiavi un filtro o uscivi e rientravi, dando l'impressione che la sessione fosse stata persa.",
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
    sections: [
      {
        kind: "added",
        items: [
          {
            text: {
              en: "The welcome screen can now be skipped. If Le Mans Ultimate is not installed on this computer — or you simply want to look around first — “Continue without the game” opens the app straight away. A banner reminds you that nothing is indexed and reopens the setup wizard in one click, and the wizard comes back on the next launch as long as no folder has been set.",
              fr: "L'écran d'accueil peut maintenant être passé. Si Le Mans Ultimate n'est pas installé sur cet ordinateur — ou si vous voulez simplement jeter un œil à l'outil — « Continuer sans le jeu » ouvre l'application directement. Une bannière rappelle qu'aucune donnée n'est indexée et rouvre l'assistant en un clic, et l'assistant revient au prochain lancement tant qu'aucun dossier n'a été renseigné.",
              es: "Ahora se puede omitir la pantalla de bienvenida. Si Le Mans Ultimate no está instalado en este ordenador — o simplemente quieres echar un vistazo — «Continuar sin el juego» abre la aplicación directamente. Un aviso recuerda que no hay datos indexados y reabre el asistente con un clic, y el asistente vuelve en el próximo inicio mientras no se haya indicado ninguna carpeta.",
              de: "Der Willkommensbildschirm lässt sich jetzt überspringen. Ist Le Mans Ultimate auf diesem Rechner nicht installiert — oder willst du dich einfach erst umsehen — öffnet „Ohne das Spiel fortfahren“ die App direkt. Ein Hinweisbanner erinnert daran, dass nichts indiziert ist, und öffnet den Assistenten mit einem Klick erneut; der Assistent erscheint beim nächsten Start wieder, solange kein Ordner angegeben wurde.",
              it: "Ora la schermata di benvenuto si può saltare. Se Le Mans Ultimate non è installato su questo computer — o vuoi semplicemente dare prima un'occhiata — «Continua senza il gioco» apre subito l'app. Un banner ti ricorda che non è indicizzato nulla e riapre la procedura guidata con un clic, e la procedura guidata ricompare all'avvio successivo finché non è stata impostata nessuna cartella.",
            },
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            featured: true,
            text: {
              en: "Drop-down menus open again everywhere in the app. Every menu — the filters on References, Sessions, Dashboard, Records and Telemetry, the car and circuit pickers in Setups, the settings in Config — relied on Windows to draw its list. On some setups, typically several screens with different scalings, that list appeared off-screen or empty: a coloured frame lit up around the field and nothing could be selected. The application now draws all these menus itself, right under the field, with the app's own colours, a check mark on the current choice and keyboard navigation. The two remaining controls that depended on a system window went the same way: the model-name suggestions in the AI settings, and the overlay accent colour, which now opens an in-app picker with a hue bar, a hex field and preset swatches.",
              fr: "Les menus déroulants s'ouvrent à nouveau partout dans l'application. Chacun d'eux — les filtres de Références, Sessions, Tableau de bord, Records et Télémétrie, les sélecteurs de voiture et de circuit des Setups, les réglages de la Config — laissait Windows afficher sa liste. Sur certaines configurations, typiquement plusieurs écrans avec des mises à l'échelle différentes, cette liste s'ouvrait hors de l'écran ou vide : un cadre coloré apparaissait autour du champ sans qu'on puisse rien sélectionner. L'application dessine désormais tous ces menus elle-même, juste sous le champ, à ses couleurs, avec une coche sur le choix courant et la navigation au clavier. Les deux derniers contrôles qui dépendaient d'une fenêtre système y passent aussi : les suggestions de nom de modèle dans les réglages IA, et la couleur d'accent des overlays, qui ouvre maintenant un sélecteur intégré avec barre de teinte, saisie hexadécimale et préréglages.",
              es: "Los menús desplegables vuelven a abrirse en toda la aplicación. Todos ellos — los filtros de Referencias, Sesiones, Panel, Récords y Telemetría, los selectores de coche y circuito de los Setups, los ajustes de la Configuración — dejaban que Windows mostrara su lista. En algunas configuraciones, normalmente varias pantallas con escalados distintos, esa lista aparecía fuera de pantalla o vacía: solo se veía un marco de color alrededor del campo y no se podía seleccionar nada. Ahora la aplicación dibuja todos estos menús por sí misma, justo debajo del campo, con sus colores, una marca en la opción actual y navegación con el teclado. Los dos últimos controles que dependían de una ventana del sistema siguen el mismo camino: las sugerencias de nombre de modelo en los ajustes de IA y el color de acento de los overlays, que ahora abre un selector integrado con barra de tono, campo hexadecimal y colores predefinidos.",
              de: "Aufklappmenüs lassen sich in der ganzen Anwendung wieder öffnen. Jedes von ihnen — die Filter in Referenzen, Sitzungen, Übersicht, Rekorde und Telemetrie, die Fahrzeug- und Streckenauswahl in den Setups, die Einstellungen in der Konfiguration — überließ die Liste Windows. Auf manchen Systemen, typischerweise mehrere Bildschirme mit unterschiedlicher Skalierung, erschien diese Liste außerhalb des Bildschirms oder leer: Um das Feld leuchtete nur ein farbiger Rahmen, auswählen ließ sich nichts. Die Anwendung zeichnet jetzt all diese Menüs selbst, direkt unter dem Feld, in ihren Farben, mit einem Haken bei der aktuellen Auswahl und Tastaturbedienung. Die beiden letzten Bedienelemente, die auf ein Systemfenster angewiesen waren, folgen ebenfalls: die Modellnamen-Vorschläge in den KI-Einstellungen und die Akzentfarbe der Overlays, die jetzt einen integrierten Farbwähler mit Farbtonleiste, Hex-Feld und Vorgaben öffnet.",
              it: "I menu a tendina si aprono di nuovo ovunque nell'app. Ogni menu — i filtri di Riferimenti, Sessioni, Dashboard, Record e Telemetria, i selettori di vettura e circuito in Setup, le opzioni della pagina Impostazioni — lasciava a Windows il compito di disegnare l'elenco. Su alcune configurazioni, tipicamente più schermi con ridimensionamenti diversi, quell'elenco compariva fuori dallo schermo o vuoto: una cornice colorata si accendeva attorno al campo e non si poteva selezionare nulla. Ora l'applicazione disegna da sé tutti questi menu, proprio sotto il campo, con i colori dell'app, un segno di spunta sulla scelta corrente e la navigazione da tastiera. Anche gli ultimi due controlli che dipendevano da una finestra di sistema hanno fatto la stessa fine: i suggerimenti del nome del modello nelle impostazioni IA, e il colore d'accento degli overlay, che ora apre un selettore integrato con barra della tonalità, campo esadecimale e campioni predefiniti.",
            },
          },
          {
            featured: true,
            text: {
              en: "Purging empty sessions can no longer wipe your whole history. If the player name in Config did not exactly match the name in the result files (renamed in-game, a stray space, settings reset), the “player” purge treated every file as empty and deleted them all from disk. The purge is now refused, with an explanation, whenever no session is recognised as yours, and files are only deleted once the database change has been safely committed.",
              fr: "La purge des sessions vides ne peut plus effacer tout votre historique. Si le nom de joueur de la Config ne correspondait pas exactement au nom présent dans les fichiers de résultats (pseudo changé en jeu, espace en trop, configuration réinitialisée), la purge « joueur » considérait tous les fichiers comme vides et les supprimait du disque. La purge est désormais refusée, avec une explication, dès qu'aucune session n'est reconnue comme la vôtre, et les fichiers ne sont supprimés qu'une fois la base mise à jour sans erreur.",
              es: "La purga de sesiones vacías ya no puede borrar todo tu historial. Si el nombre de jugador de la Configuración no coincidía exactamente con el de los archivos de resultados (alias cambiado en el juego, un espacio de más, configuración reiniciada), la purga «jugador» consideraba vacíos todos los archivos y los borraba del disco. Ahora la purga se rechaza, con una explicación, en cuanto ninguna sesión se reconoce como tuya, y los archivos solo se borran tras guardar los cambios en la base de datos.",
              de: "Das Bereinigen leerer Sitzungen kann nicht mehr den gesamten Verlauf löschen. Stimmte der Spielername in der Konfiguration nicht exakt mit dem Namen in den Ergebnisdateien überein (im Spiel geändert, ein zusätzliches Leerzeichen, zurückgesetzte Einstellungen), hielt die „Spieler“-Bereinigung alle Dateien für leer und löschte sie von der Festplatte. Die Bereinigung wird jetzt mit einer Erklärung abgelehnt, sobald keine Sitzung als deine erkannt wird, und Dateien werden erst nach erfolgreichem Speichern in der Datenbank entfernt.",
              it: "L'eliminazione delle sessioni vuote non può più cancellare tutto il tuo storico. Se il nome del giocatore nelle Impostazioni non corrispondeva esattamente al nome nei file dei risultati (rinominato nel gioco, uno spazio di troppo, impostazioni ripristinate), l'eliminazione «giocatore» considerava vuoti tutti i file e li cancellava tutti dal disco. Ora l'eliminazione viene rifiutata, con una spiegazione, ogni volta che nessuna sessione viene riconosciuta come tua, e i file vengono cancellati solo dopo che la modifica al database è stata salvata in modo sicuro.",
            },
          },
          {
            featured: true,
            text: {
              en: "Your car setups are protected against corruption. Saving a setup or a note now writes to a temporary file first and keeps a .bak copy, so a crash or an antivirus can no longer leave a truncated .svm the game refuses to load. Edits also start from the file on disk instead of the last scan, so changes you made in-game are no longer silently overwritten. Creating or duplicating a setup never overwrites an existing one, and setup names can no longer write outside the game folder.",
              fr: "Vos setups sont protégés contre la corruption. L'enregistrement d'un setup ou d'une note passe maintenant par un fichier temporaire et conserve une copie .bak : un plantage ou un antivirus ne peut plus laisser un .svm tronqué que le jeu refuse de charger. Les modifications repartent du fichier réel et non du dernier scan, si bien que les réglages faits dans le jeu ne sont plus écrasés en silence. Créer ou dupliquer un setup n'écrase jamais un fichier existant, et un nom de setup ne peut plus écrire hors du dossier du jeu.",
              es: "Tus setups están protegidos contra la corrupción. Guardar un setup o una nota pasa ahora por un archivo temporal y conserva una copia .bak: un cierre inesperado o un antivirus ya no puede dejar un .svm truncado que el juego rechace. Las ediciones parten del archivo real y no del último escaneo, así que los ajustes hechos en el juego ya no se sobrescriben en silencio. Crear o duplicar un setup nunca sobrescribe uno existente, y un nombre de setup ya no puede escribir fuera de la carpeta del juego.",
              de: "Deine Setups sind vor Beschädigung geschützt. Ein Setup oder eine Notiz zu speichern läuft jetzt über eine temporäre Datei und behält eine .bak-Kopie: Ein Absturz oder ein Virenscanner kann keine abgeschnittene .svm mehr hinterlassen, die das Spiel nicht lädt. Änderungen gehen von der echten Datei aus statt vom letzten Scan, sodass im Spiel gemachte Einstellungen nicht mehr stillschweigend überschrieben werden. Anlegen oder Duplizieren überschreibt nie ein vorhandenes Setup, und ein Setup-Name kann nicht mehr außerhalb des Spielordners schreiben.",
              it: "I tuoi setup sono protetti dalla corruzione. Il salvataggio di un setup o di una nota ora scrive prima in un file temporaneo e conserva una copia .bak, così un crash o un antivirus non possono più lasciare un .svm troncato che il gioco si rifiuta di caricare. Le modifiche ora partono dal file su disco invece che dall'ultima scansione, quindi le modifiche fatte nel gioco non vengono più sovrascritte in silenzio. Creare o duplicare un setup non sovrascrive mai uno esistente, e i nomi dei setup non possono più scrivere fuori dalla cartella del gioco.",
            },
          },
          {
            en: "Exporting a setup now asks where to save it. The file used to be written to the application's working folder under the setup name, where it was impossible to find — or failed outright for lack of permissions.",
            fr: "L'export d'un setup demande maintenant où l'enregistrer. Le fichier était auparavant écrit dans le dossier de travail de l'application sous le nom du setup, où il était introuvable — quand il n'échouait pas faute de droits.",
            es: "Exportar un setup ahora pregunta dónde guardarlo. Antes el archivo se escribía en la carpeta de trabajo de la aplicación con el nombre del setup, donde era imposible de encontrar, o fallaba por falta de permisos.",
            de: "Der Setup-Export fragt jetzt nach dem Speicherort. Zuvor wurde die Datei unter dem Setup-Namen in den Arbeitsordner der Anwendung geschrieben, wo sie nicht auffindbar war — oder mangels Rechten scheiterte.",
            it: "L'esportazione di un setup ora chiede dove salvarlo. Prima il file veniva scritto nella cartella di lavoro dell'applicazione con il nome del setup, dove era impossibile trovarlo — o falliva del tutto per mancanza di permessi.",
          },
          {
            featured: true,
            text: {
              en: "A long AI analysis is no longer cut off after one minute. The request had a sixty second budget covering the whole answer, so a detailed analysis on a reasoning model was interrupted mid-sentence and everything already received was thrown away, leaving only a network error. The time limit now applies to silence between packets, not to the total length, and any text already received is kept and flagged as incomplete.",
              fr: "Une longue analyse IA n'est plus coupée au bout d'une minute. La requête disposait de soixante secondes pour l'ensemble de la réponse : une analyse détaillée sur un modèle de raisonnement était donc interrompue en pleine phrase, et tout ce qui était déjà reçu était jeté, ne laissant qu'une erreur réseau. Le délai porte désormais sur le silence entre deux paquets, pas sur la durée totale, et le texte déjà reçu est conservé et signalé comme incomplet.",
              es: "Un análisis largo de la IA ya no se corta al cabo de un minuto. La petición disponía de sesenta segundos para toda la respuesta: un análisis detallado en un modelo de razonamiento se interrumpía a media frase y todo lo ya recibido se descartaba, dejando solo un error de red. Ahora el límite se aplica al silencio entre paquetes, no a la duración total, y el texto ya recibido se conserva y se marca como incompleto.",
              de: "Eine lange KI-Analyse wird nicht mehr nach einer Minute abgeschnitten. Die Anfrage hatte sechzig Sekunden für die gesamte Antwort: Eine ausführliche Analyse auf einem Reasoning-Modell wurde mitten im Satz unterbrochen und alles bereits Empfangene verworfen, übrig blieb nur ein Netzwerkfehler. Die Frist gilt jetzt für die Stille zwischen zwei Paketen, nicht für die Gesamtdauer, und bereits empfangener Text bleibt erhalten und wird als unvollständig gekennzeichnet.",
              it: "Una lunga analisi IA non viene più interrotta dopo un minuto. La richiesta aveva un limite di sessanta secondi per l'intera risposta, quindi un'analisi dettagliata con un modello di ragionamento veniva interrotta a metà frase e tutto ciò che era già stato ricevuto veniva scartato, lasciando solo un errore di rete. Ora il limite di tempo si applica al silenzio tra un pacchetto e l'altro, non alla durata totale, e il testo già ricevuto viene conservato e segnalato come incompleto.",
            },
          },
          {
            en: "Accented characters no longer turn into garbage in AI answers. Network packets regularly split a character in two, and each packet was decoded on its own, so letters like é or à became a replacement symbol in the middle of a sentence. Text is now decoded one complete line at a time.",
            fr: "Les caractères accentués ne se transforment plus en symboles parasites dans les réponses de l'IA. Les paquets réseau coupent régulièrement un caractère en deux, et chaque paquet était décodé isolément : un é ou un à devenait donc un symbole de remplacement au milieu d'une phrase. Le texte est maintenant décodé ligne complète par ligne complète.",
            es: "Los caracteres acentuados ya no se convierten en símbolos extraños en las respuestas de la IA. Los paquetes de red cortan a menudo un carácter en dos, y cada paquete se decodificaba por separado: una é o una à se convertía en un símbolo de reemplazo en mitad de una frase. Ahora el texto se decodifica línea completa a línea completa.",
            de: "Akzentzeichen werden in KI-Antworten nicht mehr zu Störzeichen. Netzwerkpakete zerteilen regelmäßig ein Zeichen, und jedes Paket wurde einzeln dekodiert: Ein é oder à wurde so mitten im Satz zu einem Ersatzzeichen. Text wird jetzt vollständige Zeile für vollständige Zeile dekodiert.",
            it: "I caratteri accentati non si trasformano più in simboli strani nelle risposte dell'IA. I pacchetti di rete spezzano regolarmente un carattere in due, e ogni pacchetto veniva decodificato da solo, così lettere come é o à diventavano un simbolo di sostituzione a metà frase. Ora il testo viene decodificato una riga completa alla volta.",
          },
          {
            en: "Errors reported by the AI provider mid-answer are now shown. An overload, a quota limit or a safety filter could arrive inside the stream while the request itself reported success. The answer simply came back empty or truncated with no explanation at all.",
            fr: "Les erreurs signalées par le fournisseur d'IA en cours de réponse sont maintenant affichées. Une surcharge, une limite de quota ou un filtre de sécurité pouvaient arriver à l'intérieur du flux alors que la requête elle-même annonçait un succès. La réponse revenait alors vide ou tronquée, sans la moindre explication.",
            es: "Los errores que el proveedor de IA notifica durante la respuesta ahora se muestran. Una sobrecarga, un límite de cuota o un filtro de seguridad podían llegar dentro del flujo mientras la petición se declaraba correcta. La respuesta volvía vacía o truncada, sin explicación alguna.",
            de: "Fehler, die der KI-Anbieter mitten in der Antwort meldet, werden jetzt angezeigt. Überlastung, Kontingentgrenze oder ein Sicherheitsfilter konnten im Datenstrom auftreten, während die Anfrage selbst Erfolg meldete. Die Antwort kam dann leer oder abgeschnitten zurück, ganz ohne Erklärung.",
            it: "Gli errori segnalati dal fornitore di IA durante la risposta ora vengono mostrati. Un sovraccarico, un limite di quota o un filtro di sicurezza potevano arrivare all'interno del flusso mentre la richiesta stessa risultava riuscita. La risposta tornava semplicemente vuota o troncata, senza alcuna spiegazione.",
          },
          {
            en: "Claude answers no longer come back empty on short questions. The reasoning tokens count against the output budget, and the voice coach budget was small enough for the model to spend all of it thinking. Worse, the resulting empty answer stayed in the conversation and made every following question fail.",
            fr: "Les réponses de Claude ne reviennent plus vides sur les questions courtes. Les tokens de raisonnement sont décomptés du budget de sortie, et celui du coach vocal était assez petit pour que le modèle le dépense entièrement à réfléchir. Pire, la réponse vide obtenue restait dans la conversation et faisait échouer toutes les questions suivantes.",
            es: "Las respuestas de Claude ya no vuelven vacías en preguntas cortas. Los tokens de razonamiento se descuentan del presupuesto de salida, y el del coach de voz era lo bastante pequeño como para que el modelo lo gastara entero pensando. Peor aún, la respuesta vacía se quedaba en la conversación y hacía fallar todas las preguntas siguientes.",
            de: "Claude-Antworten kommen bei kurzen Fragen nicht mehr leer zurück. Die Reasoning-Tokens werden vom Ausgabebudget abgezogen, und das des Sprach-Coaches war klein genug, dass das Modell es komplett fürs Denken verbrauchte. Schlimmer noch: Die leere Antwort blieb im Gespräch und ließ jede weitere Frage scheitern.",
            it: "Le risposte di Claude non tornano più vuote sulle domande brevi. I token di ragionamento vengono conteggiati nel budget di output, e quello del coach vocale era abbastanza piccolo da permettere al modello di spenderlo tutto a ragionare. Peggio ancora, la risposta vuota restava nella conversazione e faceva fallire tutte le domande successive.",
          },
          {
            en: "Your Google API key can no longer leak into an error message. It travelled as part of the web address, and network errors include that address, so it appeared on screen and in any screenshot sent to report a bug. It is now sent as a private header, and addresses are stripped from error messages.",
            fr: "Votre clé d'API Google ne peut plus fuiter dans un message d'erreur. Elle voyageait dans l'adresse web, et les erreurs réseau reprennent cette adresse : elle s'affichait donc à l'écran, et dans toute capture envoyée pour signaler un bug. Elle est désormais transmise dans un en-tête privé, et les adresses sont retirées des messages d'erreur.",
            es: "Tu clave de API de Google ya no puede filtrarse en un mensaje de error. Viajaba dentro de la dirección web, y los errores de red incluyen esa dirección: aparecía en pantalla y en cualquier captura enviada para reportar un fallo. Ahora se envía en una cabecera privada y las direcciones se eliminan de los mensajes de error.",
            de: "Dein Google-API-Schlüssel kann nicht mehr in eine Fehlermeldung gelangen. Er reiste in der Webadresse mit, und Netzwerkfehler enthalten diese Adresse: Er erschien auf dem Bildschirm und in jedem Screenshot, der zur Fehlermeldung verschickt wurde. Er wird jetzt in einem privaten Header übertragen, und Adressen werden aus Fehlermeldungen entfernt.",
            it: "La tua chiave API di Google non può più trapelare in un messaggio di errore. Viaggiava all'interno dell'indirizzo web, e gli errori di rete includono quell'indirizzo, quindi compariva sullo schermo e in qualsiasi screenshot inviato per segnalare un bug. Ora viene inviata in un header privato, e gli indirizzi vengono rimossi dai messaggi di errore.",
          },
          {
            featured: true,
            text: {
              en: "Wheelspin and lockup are now measured, not guessed. Both verdicts used to be inferred from longitudinal acceleration: “full throttle with little acceleration” means wheelspin, which is also the normal state of a Hypercar through a fast corner and on every upshift. The coach now reads the actual slip of each wheel, so it calls wheelspin when a driven wheel really spins, and a lockup when a wheel really stops turning.",
              fr: "Le patinage et le blocage sont maintenant mesurés, plus devinés. Les deux verdicts étaient déduits de l'accélération longitudinale : « plein gaz avec peu d'accélération » signifiait patinage, ce qui est aussi l'état normal d'une Hypercar en virage rapide et à chaque passage de rapport. Le coach lit désormais le glissement réel de chaque roue. Il annonce donc un patinage quand une roue motrice patine vraiment, et un blocage quand une roue cesse vraiment de tourner.",
              es: "El patinaje y el bloqueo ahora se miden, no se deducen. Ambos veredictos se inferían de la aceleración longitudinal: «a fondo con poca aceleración» significaba patinaje, que es también el estado normal de un Hypercar en curva rápida y en cada cambio de marcha. El coach lee ahora el deslizamiento real de cada rueda. Así avisa de patinaje cuando una rueda motriz patina de verdad, y de bloqueo cuando una rueda deja realmente de girar.",
              de: "Durchdrehen und Blockieren werden jetzt gemessen statt geschätzt. Beide Urteile wurden aus der Längsbeschleunigung abgeleitet: „Vollgas bei wenig Beschleunigung“ hieß Durchdrehen, was auch der Normalzustand eines Hypercars in schnellen Kurven und bei jedem Hochschalten ist. Der Coach liest nun den tatsächlichen Schlupf jedes Rades. Er meldet Durchdrehen, wenn ein Antriebsrad wirklich durchdreht, und Blockieren, wenn ein Rad wirklich stehen bleibt.",
              it: "Pattinamento e bloccaggi ora vengono misurati, non indovinati. Entrambi i verdetti erano dedotti dall'accelerazione longitudinale: «gas a fondo con poca accelerazione» significava pattinamento, che però è anche lo stato normale di una Hypercar in una curva veloce e a ogni cambiata in salita. Ora il coach legge lo slittamento reale di ogni ruota, quindi segnala un pattinamento quando una ruota motrice slitta davvero, e un bloccaggio quando una ruota smette davvero di girare.",
            },
          },
          {
            featured: true,
            text: {
              en: "“Lift and coast” no longer fires all race long. The advice compared your fuel against what is needed to reach the end of the session. In any race with a mandatory pit stop that is impossible from lap one, so the coach kept telling you to save fuel for hours while the plan was simply to refuel. It now only speaks when the shortfall is small enough to actually be recovered by lifting.",
              fr: "Le conseil « lève et laisse rouler » ne tombe plus toute la course. Il comparait votre carburant à ce qu'il faut pour rejoindre la fin de la session. Dans toute course à ravitaillement obligatoire, c'est impossible dès le premier tour : le coach vous demandait donc d'économiser pendant des heures alors que le plan était simplement de refaire le plein. Il ne parle désormais que si le manque est assez faible pour être réellement comblé en levant le pied.",
              es: "El consejo de «levantar y rodar» ya no salta durante toda la carrera. Comparaba tu combustible con el necesario para llegar al final de la sesión. En cualquier carrera con parada obligatoria eso es imposible desde la primera vuelta, así que el coach te pedía ahorrar durante horas cuando el plan era simplemente repostar. Ahora solo habla si la falta es lo bastante pequeña como para compensarse levantando el pie.",
              de: "Der Hinweis „Lift and Coast“ kommt nicht mehr das ganze Rennen über. Er verglich deinen Kraftstoff mit dem Bedarf bis zum Sitzungsende. In jedem Rennen mit Pflichtstopp ist das ab der ersten Runde unmöglich, also forderte der Coach stundenlang zum Sparen auf, obwohl schlicht ein Tankstopp geplant war. Er meldet sich jetzt nur, wenn der Fehlbetrag klein genug ist, um durch Lupfen wirklich aufgeholt zu werden.",
              it: "Il consiglio «lift and coast» non scatta più per tutta la gara. Confrontava il tuo carburante con quello necessario per arrivare alla fine della sessione. In qualsiasi gara con pit stop obbligatorio questo è impossibile dal primo giro, quindi il coach continuava a dirti di risparmiare carburante per ore mentre il piano era semplicemente fare rifornimento. Ora parla solo quando la carenza è abbastanza piccola da poter essere davvero recuperata alzando il piede.",
            },
          },
          {
            en: "Tyre fade detection is far less trigger-happy. It judged fade from two passes only, with a threshold at the level of normal lap-to-lap noise, and it counted laps spent behind a slower car. It also used your two out-laps on cold tyres as the reference, which hid real degradation. It now ignores the warm-up laps, skips passes made in traffic, and needs a longer run of clean laps.",
            fr: "La détection d'usure des pneus se déclenche beaucoup moins à tort. Elle jugeait sur deux passages seulement, avec un seuil au niveau du bruit normal d'un tour à l'autre, et comptait les tours passés derrière une voiture plus lente. Elle prenait aussi vos deux tours de sortie sur pneus froids comme référence, ce qui masquait les vraies dégradations. Elle ignore désormais les tours de chauffe, écarte les passages dans le trafic et exige une série de tours propres plus longue.",
            es: "La detección de degradación de neumáticos salta mucho menos por error. Juzgaba con solo dos pasadas, con un umbral al nivel del ruido normal entre vueltas, y contaba las vueltas detrás de un coche más lento. También tomaba tus dos vueltas de salida con neumáticos fríos como referencia, lo que ocultaba las degradaciones reales. Ahora ignora las vueltas de calentamiento, descarta las pasadas en tráfico y exige una serie más larga de vueltas limpias.",
            de: "Die Reifenabbau-Erkennung schlägt deutlich seltener fälschlich an. Sie urteilte über nur zwei Durchfahrten, mit einer Schwelle auf dem Niveau des normalen Rundenrauschens, und zählte Runden hinter einem langsameren Auto mit. Sie nahm zudem deine beiden Auslaufrunden auf kalten Reifen als Referenz, was echten Abbau verdeckte. Jetzt ignoriert sie die Aufwärmrunden, verwirft Durchfahrten im Verkehr und verlangt eine längere Serie sauberer Runden.",
            it: "Il rilevamento del calo delle gomme scatta molto meno a sproposito. Giudicava il calo su due soli passaggi, con una soglia al livello del normale rumore da un giro all'altro, e contava i giri passati dietro una vettura più lenta. Usava anche i tuoi due giri di uscita su gomme fredde come riferimento, il che nascondeva il degrado reale. Ora ignora i giri di riscaldamento, scarta i passaggi fatti nel traffico e richiede una serie più lunga di giri puliti.",
          },
          {
            en: "Track-limit warnings now name the right corner. A cut happens on the exit kerb, before the corner is considered finished, so the count was charged to the previous corner. You could be told off for a corner you had taken cleanly.",
            fr: "Les avertissements de limites de piste désignent maintenant le bon virage. Une coupure a lieu sur le vibreur de sortie, avant que le virage ne soit considéré comme terminé, si bien que le compte était porté au virage précédent. Vous pouviez vous faire reprocher un virage que vous aviez parfaitement négocié.",
            es: "Los avisos de límites de pista ahora nombran la curva correcta. Un pisado ocurre en el piano de salida, antes de que la curva se considere terminada, así que se cargaba a la curva anterior. Podían reprocharte una curva que habías tomado limpiamente.",
            de: "Warnungen zu Streckenbegrenzungen nennen jetzt die richtige Kurve. Ein Verstoß passiert am Ausgangskerb, bevor die Kurve als beendet gilt, sodass er der vorherigen Kurve angelastet wurde. Man konnte für eine Kurve gerügt werden, die man sauber gefahren hatte.",
            it: "Gli avvisi sui limiti della pista ora indicano la curva giusta. Un taglio avviene sul cordolo in uscita, prima che la curva sia considerata conclusa, quindi il conteggio veniva attribuito alla curva precedente. Potevi essere ripreso per una curva che avevi affrontato in modo pulito.",
          },
          {
            en: "A new reference lap can be recorded again after a game update. Once the game changed the car's performance, no lap could beat the old reference any more, and the coach stayed stuck giving relative advice for good. It now replaces a reference that no longer matches the current conditions.",
            fr: "Un nouveau tour de référence peut de nouveau être enregistré après une mise à jour du jeu. Dès que le jeu changeait les performances de la voiture, plus aucun tour ne battait l'ancienne référence et le coach restait bloqué sur des conseils relatifs pour de bon. Il remplace désormais une référence qui ne correspond plus aux conditions du moment.",
            es: "Se puede volver a registrar una vuelta de referencia tras una actualización del juego. En cuanto el juego cambiaba el rendimiento del coche, ninguna vuelta batía la referencia antigua y el coach se quedaba dando consejos relativos para siempre. Ahora sustituye una referencia que ya no corresponde a las condiciones actuales.",
            de: "Nach einem Spiel-Update kann wieder eine neue Referenzrunde aufgezeichnet werden. Sobald das Spiel die Fahrzeugleistung änderte, schlug keine Runde mehr die alte Referenz, und der Coach blieb dauerhaft bei relativen Hinweisen. Er ersetzt jetzt eine Referenz, die nicht mehr zu den aktuellen Bedingungen passt.",
            it: "Dopo un aggiornamento del gioco si può di nuovo registrare un nuovo giro di riferimento. Quando il gioco cambiava le prestazioni della vettura, nessun giro poteva più battere il vecchio riferimento, e il coach restava bloccato per sempre su consigli relativi. Ora sostituisce un riferimento che non corrisponde più alle condizioni attuali.",
          },
          {
            en: "Your corner-by-corner progress is no longer thrown away. Progress needs three passes through a corner to be summarised, but everything was discarded on each pit entry. With short runs interrupted by trips back to the garage, no corner ever reached three passes, so the history stayed permanently empty and Drill mode had no targets. Passes now accumulate across short runs.",
            fr: "Votre progression virage par virage n'est plus jetée. Le résumé exige trois passages dans un virage, mais tout était effacé à chaque entrée aux stands. Avec des sorties courtes entrecoupées de retours au garage, aucun virage n'atteignait jamais trois passages : l'historique restait vide en permanence et le mode Drill n'avait aucune cible. Les passages s'accumulent désormais d'une sortie à l'autre.",
            es: "Tu progresión curva a curva ya no se descarta. El resumen exige tres pasadas por una curva, pero todo se borraba en cada entrada a boxes. Con salidas cortas interrumpidas por vueltas al garaje, ninguna curva llegaba nunca a tres pasadas: el historial quedaba vacío permanentemente y el modo Drill no tenía objetivos. Ahora las pasadas se acumulan entre salidas.",
            de: "Dein Fortschritt Kurve für Kurve wird nicht mehr verworfen. Die Auswertung braucht drei Durchfahrten pro Kurve, doch alles wurde bei jeder Boxeneinfahrt gelöscht. Bei kurzen Ausfahrten mit Rückkehr in die Garage erreichte keine Kurve je drei Durchfahrten: Der Verlauf blieb dauerhaft leer und der Drill-Modus hatte keine Ziele. Durchfahrten summieren sich jetzt über kurze Ausfahrten hinweg.",
            it: "I tuoi progressi curva per curva non vengono più buttati via. Per essere riassunti, i progressi richiedono tre passaggi in una curva, ma tutto veniva scartato a ogni ingresso ai box. Con uscite brevi interrotte da rientri al garage, nessuna curva raggiungeva mai tre passaggi, quindi lo storico restava sempre vuoto e la modalità Drill non aveva obiettivi. Ora i passaggi si accumulano da un'uscita all'altra.",
          },
          {
            featured: true,
            text: {
              en: "The voice coach no longer talks over your braking. A tip could start just before the finish line and end in the braking zone of turn 1, because the quiet window ignored the next lap. Stint, track-limits, drill and session-recall messages bypassed that window entirely and spoke the instant they were computed, often mid corner exit. All of them now wait for the same quiet window as the rest of the coaching.",
              fr: "Le coach vocal ne parle plus par-dessus vos freinages. Un conseil pouvait démarrer juste avant la ligne d'arrivée et se terminer dans la zone de freinage du virage 1, parce que la fenêtre de silence ignorait le tour suivant. Les messages de relais, de limites de piste, de drill et de rappel de session contournaient carrément cette fenêtre et parlaient dès leur calcul, souvent en pleine sortie de virage. Ils attendent désormais tous la même fenêtre calme que le reste du coaching.",
              es: "El coach de voz ya no habla encima de tus frenadas. Un consejo podía empezar justo antes de la línea de meta y acabar en la zona de frenada de la curva 1, porque la ventana de silencio ignoraba la vuelta siguiente. Los mensajes de stint, límites de pista, drill y recordatorio de sesión se saltaban esa ventana y hablaban nada más calcularse, a menudo en plena salida de curva. Ahora todos esperan la misma ventana tranquila que el resto del coaching.",
              de: "Der Sprach-Coach redet nicht mehr in deine Bremsphasen hinein. Ein Hinweis konnte kurz vor der Ziellinie beginnen und in der Bremszone von Kurve 1 enden, weil das Ruhefenster die nächste Runde ignorierte. Meldungen zu Stint, Streckenbegrenzung, Drill und Sitzungserinnerung umgingen dieses Fenster ganz und sprachen sofort nach der Berechnung, oft mitten im Kurvenausgang. Sie warten jetzt alle auf dasselbe ruhige Fenster wie der Rest des Coachings.",
              it: "Il coach vocale non parla più sopra le tue staccate. Un consiglio poteva iniziare poco prima del traguardo e finire nella zona di frenata della curva 1, perché la finestra di silenzio ignorava il giro successivo. I messaggi di stint, limiti della pista, drill e richiamo della sessione aggiravano del tutto quella finestra e parlavano nell'istante in cui venivano calcolati, spesso in piena uscita di curva. Ora aspettano tutti la stessa finestra tranquilla del resto del coaching.",
            },
          },
          {
            en: "The voice coach no longer goes silent when you are alone on track. With no car ahead, the gap was read as “zero seconds” instead of “clear track”, so no lap ever qualified as a reference and the coach stayed quiet for the whole session.",
            fr: "Le coach vocal ne reste plus muet quand vous êtes seul en piste. Sans voiture devant, l'écart était lu comme « zéro seconde » au lieu de « piste libre » : aucun tour n'était retenu comme référence et le coach se taisait toute la session.",
            es: "El coach de voz ya no se queda mudo cuando estás solo en pista. Sin coche delante, la diferencia se leía como «cero segundos» en lugar de «pista libre»: ninguna vuelta se tomaba como referencia y el coach callaba toda la sesión.",
            de: "Der Sprach-Coach verstummt nicht mehr, wenn du allein auf der Strecke bist. Ohne Fahrzeug vor dir wurde der Abstand als „null Sekunden“ statt „freie Strecke“ gelesen: Keine Runde wurde als Referenz akzeptiert und der Coach schwieg die ganze Sitzung.",
            it: "Il coach vocale non resta più in silenzio quando sei da solo in pista. Senza nessuna vettura davanti, il distacco veniva letto come «zero secondi» invece di «pista libera», quindi nessun giro risultava valido come riferimento e il coach restava zitto per tutta la sessione.",
          },
          {
            en: "The voice coach keeps working after a session change. Going from practice to qualifying or to the race — or restarting a session — reset the game's lap counter, and the coach stopped registering laps for good: no reference lap, no calibration, no advice for the rest of the event.",
            fr: "Le coach vocal continue de fonctionner après un changement de session. Passer des essais à la qualif ou à la course — ou redémarrer une session — remettait à zéro le compteur de tours du jeu, et le coach cessait définitivement d'enregistrer les tours : plus de tour de référence, plus de calibration, plus aucun conseil pour le reste de l'événement.",
            es: "El coach de voz sigue funcionando tras un cambio de sesión. Pasar de entrenamientos a clasificación o a carrera — o reiniciar una sesión — ponía a cero el contador de vueltas del juego, y el coach dejaba de registrar vueltas para siempre: sin vuelta de referencia, sin calibración y sin consejos durante el resto del evento.",
            de: "Der Sprach-Coach arbeitet nach einem Sitzungswechsel weiter. Der Wechsel vom Training zum Qualifying oder Rennen — oder ein Neustart der Sitzung — setzte den Rundenzähler des Spiels zurück, und der Coach erfasste endgültig keine Runden mehr: keine Referenzrunde, keine Kalibrierung, kein Hinweis für den Rest der Veranstaltung.",
            it: "Il coach vocale continua a funzionare dopo un cambio di sessione. Passare dalle prove alla qualifica o alla gara — o riavviare una sessione — azzerava il contatore dei giri del gioco, e il coach smetteva definitivamente di registrare i giri: nessun giro di riferimento, nessuna calibrazione, nessun consiglio per il resto dell'evento.",
          },
          {
            en: "Stutters in-game after closing an overlay are gone. The live data thread kept running at full rate and broadcasting to every window for the rest of the session, because closing the overlay window never released it. Each reopen made it worse.",
            fr: "Les saccades en jeu après la fermeture d'un overlay ont disparu. Le flux de données live continuait de tourner à pleine cadence et d'émettre vers toutes les fenêtres pour le reste de la session, car la fermeture de la fenêtre overlay ne le libérait jamais. Chaque réouverture aggravait le problème.",
            es: "Los tirones en el juego tras cerrar un overlay han desaparecido. El flujo de datos en vivo seguía a pleno ritmo y emitiendo a todas las ventanas durante el resto de la sesión, porque cerrar la ventana del overlay nunca lo liberaba. Cada reapertura lo empeoraba.",
            de: "Ruckler im Spiel nach dem Schließen eines Overlays sind behoben. Der Live-Datenstrom lief mit voller Rate weiter und sendete an alle Fenster für den Rest der Sitzung, weil das Schließen des Overlay-Fensters ihn nie freigab. Jedes erneute Öffnen verschlimmerte es.",
            it: "Spariti gli scatti nel gioco dopo aver chiuso un overlay. Il thread dei dati live continuava a girare a piena frequenza e a trasmettere a tutte le finestre per il resto della sessione, perché la chiusura della finestra overlay non lo rilasciava mai. Ogni riapertura peggiorava la situazione.",
          },
          {
            en: "The app no longer closes without warning when opening telemetry. A recorded file with an empty distance channel — a session stopped before the first sample, or a file still being written by the game — shut the application down instantly.",
            fr: "L'application ne se ferme plus sans prévenir à l'ouverture de la télémétrie. Un fichier enregistré avec un canal de distance vide — session interrompue avant le premier échantillon, ou fichier encore en cours d'écriture par le jeu — provoquait une fermeture immédiate.",
            es: "La aplicación ya no se cierra sin avisar al abrir la telemetría. Un archivo grabado con el canal de distancia vacío — sesión detenida antes de la primera muestra, o archivo aún en escritura por el juego — la cerraba al instante.",
            de: "Die Anwendung schließt sich beim Öffnen der Telemetrie nicht mehr ohne Vorwarnung. Eine Aufzeichnung mit leerem Distanzkanal — vor der ersten Messung abgebrochene Sitzung oder eine vom Spiel noch geschriebene Datei — beendete sie sofort.",
            it: "L'app non si chiude più senza preavviso all'apertura della telemetria. Un file registrato con un canale della distanza vuoto — una sessione interrotta prima del primo campione, o un file ancora in scrittura da parte del gioco — chiudeva immediatamente l'applicazione.",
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
            en: "The Records page opens again. Clicking the Records icon in a session row (next to Details) crashed the app with a blank screen and a “Minified React error #185” message. The page was stuck in an endless refresh loop caused by the way it read the global game-version filter. Thanks to the user who reported it.",
            fr: "La page Records s'ouvre de nouveau. Cliquer sur l'icône Records d'une ligne de session (à côté de Détails) plantait l'application sur un écran blanc avec un message « Minified React error #185 ». La page bouclait indéfiniment à cause de la façon dont elle lisait le filtre global de version du jeu. Merci à l'utilisateur qui l'a signalé.",
            es: "La página Records vuelve a abrirse. Al pulsar el icono Records en una fila de sesión (junto a Detalles), la aplicación se bloqueaba con una pantalla en blanco y el mensaje «Minified React error #185». La página entraba en un bucle de refresco infinito por la forma en que leía el filtro global de versión del juego. Gracias al usuario que lo reportó.",
            de: "Die Records-Seite öffnet wieder. Ein Klick auf das Records-Symbol in einer Sitzungszeile (neben Details) ließ die App mit weißem Bildschirm und der Meldung „Minified React error #185“ abstürzen. Die Seite steckte in einer Endlos-Render-Schleife, verursacht durch die Art, wie sie den globalen Spielversions-Filter auslas. Danke an den Nutzer für die Meldung.",
            it: "La pagina Record si apre di nuovo. Cliccare sull'icona Record in una riga di sessione (accanto a Dettagli) mandava in crash l'app con una schermata bianca e il messaggio «Minified React error #185». La pagina era bloccata in un ciclo di aggiornamento infinito causato dal modo in cui leggeva il filtro globale della versione del gioco. Grazie all'utente che l'ha segnalato.",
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
    sections: [
      {
        kind: "added",
        items: [
          {
            text: {
              en: "The AI provider setup has been redesigned around cards. Each provider you add — built-in (OpenAI, Anthropic, Google, OpenRouter, DeepSeek, Mistral, Ollama) or custom (any OpenAI-compatible service: Groq, xAI, Together, LM Studio, vLLM, a corporate gateway…) — gets its own card with its own encrypted API key and a status light showing whether it responds. Keys are no longer shared between providers: switching providers no longer means re-entering keys. Your current key is migrated automatically. The analysis and voice-coach menus offer exactly the providers you configured.",
              fr: "La configuration des fournisseurs IA est repensée en cartes. Chaque fournisseur ajouté — intégré (OpenAI, Anthropic, Google, OpenRouter, DeepSeek, Mistral, Ollama) ou personnalisé (tout service compatible OpenAI : Groq, xAI, Together, LM Studio, vLLM, une passerelle d'entreprise…) — a sa carte avec sa propre clé API chiffrée et un voyant d'état indiquant s'il répond. Les clés ne sont plus partagées entre fournisseurs : changer de fournisseur ne veut plus dire re-saisir sa clé. Votre clé actuelle est migrée automatiquement. Les menus de l'analyse et du coach vocal proposent exactement les fournisseurs que vous avez configurés.",
              es: "La configuración de proveedores de IA se ha rediseñado en tarjetas. Cada proveedor añadido — integrado (OpenAI, Anthropic, Google, OpenRouter, DeepSeek, Mistral, Ollama) o personalizado (cualquier servicio compatible con OpenAI: Groq, xAI, Together, LM Studio, vLLM, una pasarela corporativa…) — tiene su tarjeta con su propia clave API cifrada y un indicador de estado que muestra si responde. Las claves ya no se comparten entre proveedores: cambiar de proveedor ya no significa volver a escribir la clave. Tu clave actual se migra automáticamente. Los menús del análisis y del coach de voz ofrecen exactamente los proveedores que configuraste.",
              de: "Die Einrichtung der KI-Anbieter wurde auf Karten umgestellt. Jeder hinzugefügte Anbieter — integriert (OpenAI, Anthropic, Google, OpenRouter, DeepSeek, Mistral, Ollama) oder eigen (jeder OpenAI-kompatible Dienst: Groq, xAI, Together, LM Studio, vLLM, ein Firmen-Gateway…) — bekommt eine Karte mit eigenem verschlüsseltem API-Schlüssel und einer Statusleuchte, die zeigt, ob er antwortet. Schlüssel werden nicht mehr zwischen Anbietern geteilt: Der Anbieterwechsel bedeutet kein erneutes Eintippen mehr. Dein aktueller Schlüssel wird automatisch migriert. Die Menüs für Analyse und Sprach-Coach bieten genau die Anbieter an, die du konfiguriert hast.",
              it: "La configurazione dei fornitori IA è stata ridisegnata a schede. Ogni fornitore che aggiungi — integrato (OpenAI, Anthropic, Google, OpenRouter, DeepSeek, Mistral, Ollama) o personalizzato (qualsiasi servizio compatibile con OpenAI: Groq, xAI, Together, LM Studio, vLLM, un gateway aziendale…) — ha la sua scheda con la propria chiave API cifrata e una spia di stato che indica se risponde. Le chiavi non sono più condivise tra fornitori: cambiare fornitore non significa più reinserire le chiavi. La tua chiave attuale viene migrata automaticamente. I menu dell'analisi e del coach vocale propongono esattamente i fornitori che hai configurato.",
            },
            featured: true,
          },
          {
            en: "The AI Coach covers the new American tracks from the US Track Pass. Daytona (road course) and Laguna Seca get video lap guides per class (Hypercar and LMGT3 — HYMO Academy and GO Setups on YouTube, credited in the app) plus a corner-by-corner braking reference (Turn 1, International Horseshoe, Le Mans Chicane, Andretti Hairpin, the Corkscrew…). These braking figures are approximate, compiled from public track notes and flagged as such to the coach — they will be replaced by ApexPoints data once that guide covers the tracks. Watkins Glen and Indianapolis are pre-wired for the next packs.",
            fr: "Le Coach IA couvre les nouveaux circuits américains du US Track Pass. Daytona (tracé routier) et Laguna Seca reçoivent leurs guides vidéo par catégorie (Hypercar et LMGT3 — HYMO Academy et GO Setups sur YouTube, crédités dans l'app) ainsi qu'une référence de freinage virage par virage (Turn 1, International Horseshoe, chicane Le Mans, épingle Andretti, Corkscrew…). Ces chiffres de freinage sont approximatifs, compilés depuis les notes de circuit publiques et signalés comme tels au coach — ils seront remplacés par les données ApexPoints dès que ce guide couvrira ces circuits. Watkins Glen et Indianapolis sont pré-câblés pour les prochains packs.",
            es: "El Coach IA cubre los nuevos circuitos americanos del US Track Pass. Daytona (trazado rutero) y Laguna Seca reciben sus guías de vuelta en vídeo por categoría (Hypercar y LMGT3 — HYMO Academy y GO Setups en YouTube, acreditados en la app) además de una referencia de frenada curva a curva (Turn 1, International Horseshoe, chicane Le Mans, horquilla Andretti, el Corkscrew…). Esas cifras de frenada son aproximadas, compiladas de notas públicas de circuito y señaladas como tales al coach — se sustituirán por los datos de ApexPoints cuando esa guía cubra estos circuitos. Watkins Glen e Indianápolis quedan preparados para los próximos packs.",
            de: "Der KI-Coach deckt die neuen US-Strecken des US Track Pass ab. Daytona (Rundkurs) und Laguna Seca bekommen Video-Lap-Guides pro Klasse (Hypercar und LMGT3 — HYMO Academy und GO Setups auf YouTube, in der App genannt) sowie eine Kurve-für-Kurve-Bremsreferenz (Turn 1, International Horseshoe, Le-Mans-Schikane, Andretti-Haarnadel, Corkscrew…). Diese Bremswerte sind Näherungen aus öffentlichen Streckennotizen und dem Coach als solche gekennzeichnet — sie werden durch ApexPoints-Daten ersetzt, sobald dieser Guide die Strecken abdeckt. Watkins Glen und Indianapolis sind für die nächsten Packs vorverdrahtet.",
            it: "Il Coach IA copre i nuovi circuiti americani dello US Track Pass. Daytona (tracciato stradale) e Laguna Seca ricevono guide video del giro per classe (Hypercar e LMGT3 — HYMO Academy e GO Setups su YouTube, citati nell'app) più un riferimento di frenata curva per curva (Turn 1, International Horseshoe, Le Mans Chicane, Andretti Hairpin, il Corkscrew…). Questi dati di frenata sono approssimativi, raccolti da note pubbliche sui circuiti e segnalati come tali al coach — verranno sostituiti dai dati ApexPoints non appena quella guida coprirà questi circuiti. Watkins Glen e Indianapolis sono già predisposti per i prossimi pack.",
          },
          {
            en: "A “Test the AI” button next to the connection test. Instead of a bare ping, the model receives your real stats — last race, most used car, favourite track — and answers with a short radio message from your race engineer, displayed AND spoken by the coach's voice. One click proves the whole chain works: key, model, data, language and speech.",
            fr: "Un bouton « Tester l'IA » à côté du test de connexion. Au lieu d'un simple ping, le modèle reçoit vos vraies statistiques — dernière course, voiture la plus utilisée, circuit favori — et répond par un court message radio de votre ingénieur de course, affiché ET lu par la voix du coach. Un clic prouve toute la chaîne : clé, modèle, données, langue et synthèse vocale.",
            es: "Un botón «Probar la IA» junto a la prueba de conexión. En vez de un simple ping, el modelo recibe tus estadísticas reales — última carrera, coche más usado, circuito favorito — y responde con un breve mensaje de radio de tu ingeniero de carrera, mostrado Y leído por la voz del coach. Un clic demuestra toda la cadena: clave, modelo, datos, idioma y voz.",
            de: "Ein Button „KI testen“ neben dem Verbindungstest. Statt eines bloßen Pings erhält das Modell deine echten Statistiken — letztes Rennen, meistgenutztes Auto, Lieblingsstrecke — und antwortet mit einer kurzen Funknachricht deines Renningenieurs, angezeigt UND von der Coach-Stimme vorgelesen. Ein Klick beweist die ganze Kette: Schlüssel, Modell, Daten, Sprache und Sprachausgabe.",
            it: "Un pulsante «Prova l'IA» accanto al test di connessione. Invece di un semplice ping, il modello riceve le tue vere statistiche — ultima gara, vettura più usata, circuito preferito — e risponde con un breve messaggio radio del tuo ingegnere di pista, mostrato E pronunciato dalla voce del coach. Un clic dimostra che tutta la catena funziona: chiave, modello, dati, lingua e sintesi vocale.",
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            en: "The AI Coach works again with Google Gemini. Google has started refusing the Gemini 2.5 models for recently created API keys, and the coach only showed the provider's raw error. The suggested models are now the current Gemini 3 ones (3.7 / 3.6 Flash), and an unknown or retired model gets a clear message telling you to enter an up-to-date model ID. Reminder: the model field is free text — you can type any ID from your provider (the “View the model list” link opens their official list).",
            fr: "Le coach IA refonctionne avec Google Gemini. Google a commencé à refuser les modèles Gemini 2.5 pour les clés API créées récemment, et le coach n'affichait que l'erreur brute du fournisseur. Les modèles proposés sont désormais les Gemini 3 actuels (3.7 / 3.6 Flash), et un modèle inconnu ou retiré donne un message clair invitant à saisir un identifiant à jour. Rappel : le champ Modèle est libre — vous pouvez y taper n'importe quel identifiant de votre fournisseur (le lien « Voir la liste des modèles » ouvre sa liste officielle).",
            es: "El Coach IA vuelve a funcionar con Google Gemini. Google ha empezado a rechazar los modelos Gemini 2.5 en las claves API creadas recientemente, y el coach solo mostraba el error bruto del proveedor. Los modelos propuestos son ahora los Gemini 3 actuales (3.7 / 3.6 Flash), y un modelo desconocido o retirado muestra un mensaje claro que invita a escribir un identificador actualizado. Recuerda: el campo Modelo es libre — puedes escribir cualquier identificador de tu proveedor (el enlace «Ver la lista de modelos» abre su lista oficial).",
            de: "Der KI-Coach funktioniert wieder mit Google Gemini. Google weist die Gemini-2.5-Modelle bei kürzlich erstellten API-Schlüsseln zurück, und der Coach zeigte nur die rohe Fehlermeldung des Anbieters. Vorgeschlagen werden jetzt die aktuellen Gemini-3-Modelle (3.7 / 3.6 Flash), und ein unbekanntes oder eingestelltes Modell liefert eine klare Meldung mit dem Hinweis, eine aktuelle Modell-ID einzugeben. Hinweis: Das Feld Modell ist ein freies Textfeld — du kannst jede ID deines Anbieters eintragen (der Link „Modellliste ansehen“ öffnet dessen offizielle Liste).",
            it: "Il Coach IA funziona di nuovo con Google Gemini. Google ha iniziato a rifiutare i modelli Gemini 2.5 per le chiavi API create di recente, e il coach mostrava solo l'errore grezzo del fornitore. I modelli suggeriti ora sono gli attuali Gemini 3 (3.7 / 3.6 Flash), e un modello sconosciuto o ritirato dà un messaggio chiaro che ti invita a inserire un ID modello aggiornato. Promemoria: il campo Modello è a testo libero — puoi digitare qualsiasi ID del tuo fornitore (il link «Vedi l'elenco dei modelli» apre il suo elenco ufficiale).",
          },
          {
            en: "The coach works with OpenAI's recent models (GPT-5.x, o-series). These models reject the output-limit parameter the app was sending (max_tokens, deprecated in favour of max_completion_tokens) and returned an error. The suggested OpenAI models were also refreshed (gpt-5-mini, gpt-5.2, gpt-5.5).",
            fr: "Le coach fonctionne avec les modèles OpenAI récents (GPT-5.x, séries o). Ces modèles rejettent le paramètre de limite de sortie que l'app envoyait (max_tokens, déprécié au profit de max_completion_tokens) et renvoyaient une erreur. Les modèles OpenAI suggérés ont aussi été rafraîchis (gpt-5-mini, gpt-5.2, gpt-5.5).",
            es: "El coach funciona con los modelos recientes de OpenAI (GPT-5.x, series o). Estos modelos rechazan el parámetro de límite de salida que enviaba la app (max_tokens, obsoleto en favor de max_completion_tokens) y devolvían un error. Los modelos de OpenAI sugeridos también se han actualizado (gpt-5-mini, gpt-5.2, gpt-5.5).",
            de: "Der Coach funktioniert mit den neueren OpenAI-Modellen (GPT-5.x, o-Serien). Diese Modelle lehnen den Ausgabelimit-Parameter ab, den die App sendete (max_tokens, zugunsten von max_completion_tokens veraltet), und lieferten einen Fehler. Die vorgeschlagenen OpenAI-Modelle wurden ebenfalls aufgefrischt (gpt-5-mini, gpt-5.2, gpt-5.5).",
            it: "Il coach funziona con i modelli recenti di OpenAI (GPT-5.x, serie o). Questi modelli rifiutano il parametro di limite di output che l'app inviava (max_tokens, deprecato a favore di max_completion_tokens) e restituivano un errore. Sono stati aggiornati anche i modelli OpenAI suggeriti (gpt-5-mini, gpt-5.2, gpt-5.5).",
          },
          {
            en: "The coach's voice now pronounces racing jargon correctly. “P13” was read as one garbled word instead of “P thirteen”; lap times like “1:42.123” came out as “colon… point…”; “km/h”, “°C”, signed gaps (“+0.5s”) and class names (GT3, LMP2, LMGT3…) were mangled too. Everything is now spoken in full words, in all four languages — on-screen text is unchanged. Lap times follow radio convention (“1:42.881” is spoken “one, forty-two, eight-eighty-one”), and when the coach reads a full analysis aloud it now pauses briefly after each section title.",
            fr: "La voix du coach prononce désormais correctement le jargon course. « P13 » était lu comme un mot déformé au lieu de « P treize » ; les temps au tour comme « 1:42.123 » sortaient en « deux-points… point… » ; « km/h », « °C », les écarts signés (« +0.5s ») et les catégories (GT3, LMP2, LMGT3…) étaient également écorchés. Tout est maintenant énoncé en toutes lettres, dans les quatre langues — le texte affiché ne change pas. Les temps au tour suivent la convention radio (« 1:42.881 » se dit « une, 42, 881 »), et la lecture d'une analyse marque désormais une courte pause après chaque titre de section.",
            es: "La voz del coach pronuncia ahora correctamente la jerga de carreras. «P13» se leía como una palabra deformada en vez de «P trece»; los tiempos de vuelta como «1:42.123» salían con «dos puntos… punto…»; «km/h», «°C», las diferencias con signo («+0.5s») y las categorías (GT3, LMP2, LMGT3…) también se estropeaban. Ahora todo se enuncia con palabras completas, en los cuatro idiomas — el texto en pantalla no cambia. Los tiempos de vuelta siguen la convención de radio («1:42.881» se dice «uno, 42, 881»), y la lectura de un análisis hace ahora una breve pausa tras cada título de sección.",
            de: "Die Coach-Stimme spricht Rennjargon jetzt korrekt aus. „P13“ wurde als verzerrtes Wort gelesen statt „P dreizehn“; Rundenzeiten wie „1:42.123“ kamen als „Doppelpunkt… Punkt…“ heraus; auch „km/h“, „°C“, Abstände mit Vorzeichen („+0.5s“) und Klassen (GT3, LMP2, LMGT3…) wurden verstümmelt. Alles wird jetzt in ganzen Wörtern gesprochen, in allen vier Sprachen — der angezeigte Text bleibt unverändert. Rundenzeiten folgen der Funk-Konvention („1:42.881“ wird „eins, 42, 881“ gesprochen), und beim Vorlesen einer Analyse macht der Coach nach jedem Abschnittstitel eine kurze Pause.",
            it: "La voce del coach ora pronuncia correttamente il gergo delle corse. «P13» veniva letto come un'unica parola storpiata invece di «P tredici»; tempi sul giro come «1:42.123» uscivano come «due punti… punto…»; anche «km/h», «°C», i distacchi con segno («+0.5s») e i nomi delle classi (GT3, LMP2, LMGT3…) venivano storpiati. Ora tutto viene pronunciato per esteso, in tutte e quattro le lingue — il testo a schermo non cambia. I tempi sul giro seguono la convenzione radio («1:42.881» si pronuncia «uno, quarantadue, ottocentottantuno»), e quando il coach legge ad alta voce un'analisi completa ora fa una breve pausa dopo il titolo di ogni sezione.",
          },
          {
            en: "Answers no longer come back empty with reasoning models — whatever the provider (Gemini 3, OpenAI o-series, DeepSeek R1, local “thinking” models via Ollama…). These models spend part of their output budget thinking before they answer, which could swallow the whole allowance of a short reply (voice coach, quick analysis) and return nothing. Every provider's budget now includes room for that reasoning.",
            fr: "Les réponses ne reviennent plus vides avec les modèles de raisonnement — quel que soit le fournisseur (Gemini 3, séries o d'OpenAI, DeepSeek R1, modèles « thinking » locaux via Ollama…). Ces modèles dépensent une partie de leur budget de sortie à réfléchir avant de répondre, ce qui pouvait absorber tout le quota d'une réponse courte (coach vocal, analyse rapide) et ne rien renvoyer. Le budget de chaque fournisseur prévoit désormais cette place.",
            es: "Las respuestas ya no llegan vacías con los modelos de razonamiento — sea cual sea el proveedor (Gemini 3, series o de OpenAI, DeepSeek R1, modelos «thinking» locales vía Ollama…). Estos modelos gastan parte de su presupuesto de salida en pensar antes de responder, lo que podía consumir toda la cuota de una respuesta corta (coach de voz, análisis rápido) y no devolver nada. El presupuesto de cada proveedor ya reserva ese espacio.",
            de: "Antworten kommen mit Reasoning-Modellen nicht mehr leer zurück — egal bei welchem Anbieter (Gemini 3, OpenAI o-Serien, DeepSeek R1, lokale „Thinking“-Modelle über Ollama…). Diese Modelle verwenden einen Teil ihres Ausgabebudgets aufs Nachdenken, was bei kurzen Antworten (Sprach-Coach, Schnellanalyse) das gesamte Kontingent aufbrauchen und nichts zurückgeben konnte. Das Budget jedes Anbieters berücksichtigt diesen Bedarf jetzt.",
            it: "Le risposte non tornano più vuote con i modelli di ragionamento — qualunque sia il fornitore (Gemini 3, serie o di OpenAI, DeepSeek R1, modelli «thinking» locali tramite Ollama…). Questi modelli spendono parte del loro budget di output a ragionare prima di rispondere, il che poteva consumare l'intera quota di una risposta breve (coach vocale, analisi rapida) e non restituire nulla. Ora il budget di ogni fornitore prevede spazio per quel ragionamento.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            en: "Choosing a model is much clearer. The Model field now shows the live list of models actually offered by the selected provider (fetched from its API — nothing hard-coded to go stale), with “Enter manually…” for a model too new to be listed. Switching providers resets the field and seeds it with one of the new provider's models, instead of silently keeping an ID from the previous provider that could only fail. And when the saved model has been retired by the provider, a warning says so with a one-click replacement.",
            fr: "Choisir un modèle devient bien plus clair. Le champ Modèle affiche désormais la liste vivante des modèles réellement proposés par le fournisseur sélectionné (récupérée depuis son API — rien de figé qui se périme), avec « Saisir manuellement… » pour un modèle trop récent pour y figurer. Changer de fournisseur réinitialise le champ et l'amorce avec un modèle du nouveau fournisseur, au lieu de garder en silence un identifiant de l'ancien qui ne pouvait qu'échouer. Et quand le modèle enregistré a été retiré par le fournisseur, un avertissement le signale avec un remplacement en un clic.",
            es: "Elegir un modelo es mucho más claro. El campo Modelo muestra ahora la lista viva de modelos que ofrece realmente el proveedor seleccionado (obtenida de su API — nada fijo que caduque), con «Escribir manualmente…» para un modelo demasiado reciente para figurar. Cambiar de proveedor reinicia el campo y lo rellena con un modelo del nuevo proveedor, en vez de conservar en silencio un identificador del anterior que solo podía fallar. Y cuando el proveedor ha retirado el modelo guardado, un aviso lo indica con un reemplazo en un clic.",
            de: "Die Modellauswahl ist deutlich klarer. Das Feld Modell zeigt jetzt die live abgefragte Liste der Modelle, die der gewählte Anbieter tatsächlich anbietet (aus seiner API — nichts Festes, das veralten kann), mit „Manuell eingeben…“ für ein Modell, das zu neu ist, um gelistet zu sein. Beim Anbieterwechsel wird das Feld zurückgesetzt und mit einem Modell des neuen Anbieters vorbelegt, statt stillschweigend eine ID des vorherigen zu behalten, die nur fehlschlagen konnte. Und wenn das gespeicherte Modell vom Anbieter eingestellt wurde, weist eine Warnung darauf hin — mit Ersetzung per Klick.",
            it: "Scegliere un modello è molto più chiaro. Il campo Modello ora mostra l'elenco aggiornato dei modelli effettivamente offerti dal fornitore selezionato (recuperato dalla sua API — niente di fisso che diventi obsoleto), con «Inserisci manualmente…» per un modello troppo recente per essere elencato. Cambiare fornitore azzera il campo e lo precompila con uno dei modelli del nuovo fornitore, invece di mantenere in silenzio un ID del fornitore precedente che poteva solo fallire. E quando il modello salvato è stato ritirato dal fornitore, un avviso lo segnala con una sostituzione in un clic.",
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
        kind: "fixed",
        items: [
          {
            en: "The AI Coach no longer flashes a black window over the game every time it speaks. The speech engine is a console program, and Windows was opening a window for it on each phrase: it stole the focus and made the game stutter in fullscreen. Speech synthesis also runs at a lower CPU priority now, so it stays out of the sim's way.",
            fr: "Le coach IA ne fait plus apparaître de fenêtre noire par-dessus le jeu à chaque phrase. Le moteur vocal est un programme console et Windows lui ouvrait une fenêtre à chaque annonce : elle volait le focus et faisait saccader le jeu en plein écran. La synthèse tourne aussi à une priorité CPU plus basse, pour ne plus gêner le simulateur.",
            es: "El Coach IA ya no muestra una ventana negra sobre el juego cada vez que habla. El motor de voz es un programa de consola y Windows le abría una ventana en cada frase: robaba el foco y provocaba tirones en pantalla completa. La síntesis se ejecuta además con menor prioridad de CPU, para no molestar al simulador.",
            de: "Der KI-Coach lässt bei jeder Ansage kein schwarzes Fenster mehr über dem Spiel aufblitzen. Die Sprachausgabe ist ein Konsolenprogramm, für das Windows bei jedem Satz ein Fenster öffnete: Es zog den Fokus ab und ließ das Spiel im Vollbild stocken. Die Sprachsynthese läuft zudem mit niedrigerer CPU-Priorität und kommt dem Simulator nicht mehr in die Quere.",
            it: "Il Coach IA non fa più lampeggiare una finestra nera sopra il gioco ogni volta che parla. Il motore vocale è un programma da console, e Windows gli apriva una finestra a ogni frase: rubava il focus e faceva scattare il gioco a schermo intero. Inoltre la sintesi vocale ora gira con una priorità CPU più bassa, così non intralcia il simulatore.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            en: "Announcements can now be turned up to 200% and start at 100%. The volume was capped at 100% with a 30% default, which was far too quiet next to the game. An output limiter keeps the voice clean when boosted above 100% (built-in neural voice only — system voices cannot be amplified). If you had already set the volume yourself, your setting is kept.",
            fr: "Les annonces peuvent désormais monter à 200 % et démarrent à 100 %. Le volume était plafonné à 100 % avec un défaut à 30 %, bien trop faible face au jeu. Un limiteur de sortie garde la voix propre au-delà de 100 % (voix neuronale intégrée uniquement — les voix système ne peuvent pas être amplifiées). Si vous aviez déjà réglé le volume vous-même, votre réglage est conservé.",
            es: "Los anuncios pueden subir ahora hasta el 200 % y empiezan al 100 %. El volumen estaba limitado al 100 % con un valor por defecto del 30 %, demasiado bajo frente al juego. Un limitador de salida mantiene la voz limpia por encima del 100 % (solo la voz neuronal integrada: las voces del sistema no pueden amplificarse). Si ya habías ajustado el volumen, se conserva tu ajuste.",
            de: "Ansagen lassen sich jetzt bis 200 % aufdrehen und starten bei 100 %. Die Lautstärke war auf 100 % begrenzt, mit 30 % als Standard — neben dem Spiel viel zu leise. Ein Ausgangslimiter hält die Stimme oberhalb von 100 % sauber (nur die integrierte neuronale Stimme — Systemstimmen lassen sich nicht verstärken). Wenn du die Lautstärke bereits selbst eingestellt hattest, bleibt deine Einstellung erhalten.",
            it: "Ora gli annunci si possono alzare fino al 200% e partono dal 100%. Il volume era limitato al 100% con un valore predefinito del 30%, decisamente troppo basso rispetto al gioco. Un limitatore in uscita mantiene la voce pulita quando viene amplificata oltre il 100% (solo voce neurale integrata — le voci di sistema non possono essere amplificate). Se avevi già regolato il volume tu stesso, la tua impostazione viene mantenuta.",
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
            en: "The installer now offers to remove an older 0.9.x version if it finds one. The 0.9.x series used a different installer, so it was left behind and both versions showed up side by side in the programs list.",
            fr: "L'installeur propose désormais de supprimer une ancienne version 0.9.x s'il en trouve une. La série 0.9.x utilisait un installeur différent : elle restait en place et les deux versions apparaissaient côte à côte dans la liste des programmes.",
            es: "El instalador ahora ofrece eliminar una versión 0.9.x anterior si encuentra una. La serie 0.9.x usaba un instalador diferente: quedaba instalada y ambas versiones aparecían juntas en la lista de programas.",
            de: "Das Installationsprogramm bietet jetzt an, eine ältere 0.9.x-Version zu entfernen, wenn es eine findet. Die 0.9.x-Reihe nutzte ein anderes Installationsprogramm: Sie blieb bestehen, und beide Versionen erschienen nebeneinander in der Programmliste.",
            it: "Ora l'installer propone di rimuovere una vecchia versione 0.9.x se ne trova una. La serie 0.9.x usava un installer diverso, quindi restava installata ed entrambe le versioni comparivano una accanto all'altra nell'elenco dei programmi.",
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
    sections: [
      {
        kind: "added",
        items: [
          {
            en: "First stable release — the app has been entirely rebuilt as a fast, native Windows application.",
            fr: "Première version stable — l'application a été entièrement reconstruite en une appli Windows native et rapide.",
            es: "Primera versión estable: la aplicación se ha reconstruido por completo como una app nativa de Windows, rápida.",
            de: "Erste stabile Version — die App wurde komplett als schnelle, native Windows-Anwendung neu aufgebaut.",
            it: "Prima versione stabile — l'app è stata interamente ricostruita come applicazione Windows nativa e veloce.",
          },
          {
            text: {
              en: "In-game overlays (HUD): a full set of 20+ overlays you can show on top of the game — live delta, corner-by-corner delta, sectors, speed, standings, relative, rival, proximity radar, track map, flags, telemetry, G-force, driving aids, lift & coast, tyres, damage, fuel, session info, endurance, weather and dashboard. They're fully customisable: drag each one where you want it, pick its accent colour, and save complete layouts as profiles you can switch between.",
              fr: "Overlays en jeu (HUD) : une collection de 20+ overlays à afficher par-dessus le jeu — delta en direct, delta virage par virage, secteurs, vitesse, classement, relatif, rival, radar de proximité, carte du circuit, drapeaux, télémétrie, G-force, aides au pilotage, lift & coast, pneus, dégâts, carburant, infos session, endurance, météo et tableau de bord. Ils sont entièrement personnalisables : place chacun où tu veux, choisis sa couleur d'accent, et enregistre des dispositions complètes en profils interchangeables.",
              es: "Overlays en el juego (HUD): un conjunto de más de 20 overlays para mostrar sobre el juego — delta en vivo, delta curva por curva, sectores, velocidad, clasificación, relativo, rival, radar de proximidad, mapa del circuito, banderas, telemetría, fuerza G, ayudas a la conducción, lift & coast, neumáticos, daños, combustible, info de sesión, resistencia, clima y panel. Son totalmente personalizables: coloca cada uno donde quieras, elige su color de acento y guarda disposiciones completas como perfiles intercambiables.",
              de: "In-Game-Overlays (HUD): über 20 Overlays, die du über dem Spiel anzeigen kannst — Live-Delta, Delta Kurve für Kurve, Sektoren, Geschwindigkeit, Rangliste, Relativ, Rivale, Annäherungsradar, Streckenkarte, Flaggen, Telemetrie, G-Kraft, Fahrhilfen, Lift & Coast, Reifen, Schäden, Sprit, Session-Infos, Ausdauer, Wetter und Dashboard. Sie sind voll anpassbar: Ziehe jedes an die gewünschte Stelle, wähle seine Akzentfarbe und speichere ganze Layouts als umschaltbare Profile.",
              it: "Overlay in gioco (HUD): un set completo di oltre 20 overlay da mostrare sopra il gioco — delta live, delta curva per curva, settori, velocità, classifica, relativo, rivale, radar di prossimità, mappa del circuito, bandiere, telemetria, forza G, aiuti alla guida, lift & coast, gomme, danni, carburante, info sessione, endurance, meteo e dashboard. Sono completamente personalizzabili: trascina ciascuno dove vuoi, scegli il suo colore d'accento e salva disposizioni complete come profili tra cui passare.",
            },
            featured: true,
          },
          {
            text: {
              en: "AI Coach: get a clear analysis of your race once it's over, and ask questions about your telemetry. The coach knows the ideal braking points for each corner and class, and points you to the right video lap guide for your track and car.",
              fr: "Coach IA : obtiens une analyse claire de ta course une fois terminée, et pose des questions sur ta télémétrie. Le coach connaît les points de freinage idéaux pour chaque virage et chaque catégorie, et te renvoie vers le bon guide vidéo pour ton circuit et ta voiture.",
              es: "Coach IA: obtén un análisis claro de tu carrera al terminar y haz preguntas sobre tu telemetría. El coach conoce los puntos de frenado ideales para cada curva y categoría, y te indica la guía en vídeo adecuada para tu circuito y coche.",
              de: "KI-Coach: Erhalte nach dem Rennen eine klare Analyse und stelle Fragen zu deiner Telemetrie. Der Coach kennt die idealen Bremspunkte für jede Kurve und Klasse und verweist dich auf das passende Video-Lap-Guide für Strecke und Auto.",
              it: "Coach IA: ottieni un'analisi chiara della tua gara una volta finita, e fai domande sulla tua telemetria. Il coach conosce i punti di staccata ideali per ogni curva e classe, e ti indica la guida video del giro giusta per il tuo circuito e la tua vettura.",
            },
            featured: true,
          },
          {
            text: {
              en: "Live voice coaching: short spoken call-outs while you drive, plus push-to-talk so you can ask the coach a question with your voice.",
              fr: "Coaching vocal en direct : de courtes annonces parlées pendant que tu roules, plus un push-to-talk pour poser une question au coach à la voix.",
              es: "Coaching de voz en directo: breves indicaciones habladas mientras conduces, además de push-to-talk para preguntar al coach con tu voz.",
              de: "Live-Sprachcoaching: kurze gesprochene Ansagen während der Fahrt, plus Push-to-Talk, um dem Coach per Stimme eine Frage zu stellen.",
              it: "Coaching vocale live: brevi indicazioni parlate mentre guidi, più il push-to-talk per fare una domanda al coach con la voce.",
            },
            featured: true,
          },
          {
            text: {
              en: "Voice race engineer (spotter): automatic spoken announcements while you drive — flags, fuel warnings, tyre wear, damage, positions, blue flag, personal best, purple sector, last lap and more. Ask it questions with your voice (gap, fuel, tyres, position, weather…): speech recognition runs 100% offline in 4 languages, and the text of every announcement can be customised.",
              fr: "Ingénieur de course vocal (spotter) : annonces parlées automatiques pendant que tu roules — drapeaux, alertes carburant, usure des pneus, dégâts, positions, drapeau bleu, record perso, secteur violet, dernier tour et plus. Pose-lui des questions à la voix (écart, carburant, pneus, position, météo…) : la reconnaissance vocale fonctionne 100 % hors-ligne en 4 langues, et le texte de chaque annonce est personnalisable.",
              es: "Ingeniero de carrera por voz (spotter): anuncios hablados automáticos mientras conduces — banderas, avisos de combustible, desgaste de neumáticos, daños, posiciones, bandera azul, récord personal, sector violeta, última vuelta y más. Hazle preguntas con tu voz (diferencia, combustible, neumáticos, posición, clima…): el reconocimiento de voz funciona 100 % sin conexión en 4 idiomas, y el texto de cada anuncio es personalizable.",
              de: "Sprach-Renningenieur (Spotter): automatische gesprochene Ansagen während der Fahrt — Flaggen, Sprit-Warnungen, Reifenverschleiß, Schäden, Positionen, blaue Flagge, persönliche Bestzeit, violetter Sektor, letzte Runde und mehr. Stelle ihm Fragen per Stimme (Abstand, Sprit, Reifen, Position, Wetter…): die Spracherkennung läuft zu 100 % offline in 4 Sprachen, und der Text jeder Ansage ist anpassbar.",
              it: "Ingegnere di pista vocale (spotter): annunci parlati automatici mentre guidi — bandiere, avvisi carburante, usura gomme, danni, posizioni, bandiera blu, record personale, settore viola, ultimo giro e altro. Fagli domande a voce (distacco, carburante, gomme, posizione, meteo…): il riconoscimento vocale funziona al 100% offline in 4 lingue, e il testo di ogni annuncio è personalizzabile.",
            },
            featured: true,
          },
          {
            text: {
              en: "Telemetry view: compare two laps channel by channel, import a reference lap to measure yourself against, see your theoretical best lap and a corner-by-corner breakdown of where you gain or lose time.",
              fr: "Vue Télémétrie : compare deux tours canal par canal, importe un tour de référence pour te situer, visualise ton meilleur tour théorique et un détail virage par virage de là où tu gagnes ou perds du temps.",
              es: "Vista de telemetría: compara dos vueltas canal por canal, importa una vuelta de referencia para medirte, mira tu mejor vuelta teórica y un desglose curva por curva de dónde ganas o pierdes tiempo.",
              de: "Telemetrie-Ansicht: Vergleiche zwei Runden Kanal für Kanal, importiere eine Referenzrunde als Maßstab, sieh deine theoretisch beste Runde und eine Aufschlüsselung Kurve für Kurve, wo du Zeit gewinnst oder verlierst.",
              it: "Vista Telemetria: confronta due giri canale per canale, importa un giro di riferimento con cui misurarti, guarda il tuo miglior giro teorico e un'analisi curva per curva di dove guadagni o perdi tempo.",
            },
            featured: true,
          },
          {
            text: {
              en: "References page: reference lap times (OhneSpeed) for every track and class, with your own level shown for each combo and a shortcut to the matching sessions.",
              fr: "Page Références : les temps de référence (OhneSpeed) pour chaque circuit et catégorie, avec ton propre niveau pour chaque combo et un raccourci vers les sessions correspondantes.",
              es: "Página de Referencias: tiempos de referencia (OhneSpeed) para cada circuito y categoría, con tu propio nivel en cada combinación y un acceso directo a las sesiones correspondientes.",
              de: "Referenzen-Seite: Referenzrundenzeiten (OhneSpeed) für jede Strecke und Klasse, mit deinem eigenen Niveau pro Kombination und einer Verknüpfung zu den passenden Sessions.",
              it: "Pagina Riferimenti: tempi di riferimento sul giro (OhneSpeed) per ogni circuito e classe, con il tuo livello indicato per ogni combo e una scorciatoia verso le sessioni corrispondenti.",
            },
            featured: true,
          },
          {
            en: "Dashboard: global statistics and best lap times grouped by track.",
            fr: "Tableau de bord : statistiques globales et meilleurs temps au tour groupés par circuit.",
            es: "Panel: estadísticas globales y mejores tiempos por vuelta agrupados por circuito.",
            de: "Dashboard: globale Statistiken und beste Rundenzeiten, gruppiert nach Strecke.",
            it: "Dashboard: statistiche globali e migliori tempi sul giro raggruppati per circuito.",
          },
          {
            en: "Sessions: a paginated, filterable and sortable list of all your sessions.",
            fr: "Sessions : une liste paginée, filtrable et triable de toutes tes sessions.",
            es: "Sesiones: una lista paginada, filtrable y ordenable de todas tus sesiones.",
            de: "Sessions: eine paginierte, filter- und sortierbare Liste all deiner Sessions.",
            it: "Sessioni: un elenco paginato, filtrabile e ordinabile di tutte le tue sessioni.",
          },
          {
            en: "Race details: results, laps, best laps, strategy, incidents, penalties, chat and head-to-head driver comparison with charts.",
            fr: "Détails de course : résultats, tours, meilleurs tours, stratégie, incidents, pénalités, chat et comparaison de pilotes en tête-à-tête avec graphiques.",
            es: "Detalles de carrera: resultados, vueltas, mejores vueltas, estrategia, incidentes, penalizaciones, chat y comparación directa de pilotos con gráficos.",
            de: "Rennen-Details: Ergebnisse, Runden, beste Runden, Strategie, Vorfälle, Strafen, Chat und direkter Fahrervergleich mit Diagrammen.",
            it: "Dettagli gara: risultati, giri, migliori giri, strategia, incidenti, penalità, chat e confronto testa a testa tra piloti con grafici.",
          },
          {
            en: "Records: an overview of all your records plus a detailed progression view per track and car.",
            fr: "Records : une vue d'ensemble de tous tes records plus une vue détaillée de la progression par circuit et voiture.",
            es: "Récords: una visión general de todos tus récords más una vista detallada de la progresión por circuito y coche.",
            de: "Rekorde: eine Übersicht all deiner Rekorde sowie eine detaillierte Verlaufsansicht pro Strecke und Auto.",
            it: "Record: una panoramica di tutti i tuoi record più una vista dettagliata della progressione per circuito e vettura.",
          },
          {
            en: "Garage: a complete setup editor (engine, tyres, suspension, dampers, chassis), with duplication, export and A/B comparison — and a picture of your car.",
            fr: "Garage : un éditeur de réglages complet (moteur, pneus, suspension, amortisseurs, châssis), avec duplication, export et comparaison A/B — et une image de ta voiture.",
            es: "Garaje: un editor de reglajes completo (motor, neumáticos, suspensión, amortiguadores, chasis), con duplicación, exportación y comparación A/B — y una imagen de tu coche.",
            de: "Garage: ein vollständiger Setup-Editor (Motor, Reifen, Fahrwerk, Dämpfer, Chassis) mit Duplizieren, Export und A/B-Vergleich — und einem Bild deines Autos.",
            it: "Garage: un editor di setup completo (motore, gomme, sospensioni, ammortizzatori, telaio), con duplicazione, esportazione e confronto A/B — e un'immagine della tua vettura.",
          },
          {
            en: "Live timing: real-time telemetry, full standings and a 2D track map that's remembered between sessions.",
            fr: "Live timing : télémétrie en temps réel, classement complet et carte 2D du circuit mémorisée entre les sessions.",
            es: "Live timing: telemetría en tiempo real, clasificación completa y un mapa 2D del circuito que se recuerda entre sesiones.",
            de: "Live-Timing: Echtzeit-Telemetrie, vollständige Rangliste und eine 2D-Streckenkarte, die zwischen Sessions gespeichert bleibt.",
            it: "Live timing: telemetria in tempo reale, classifica completa e una mappa 2D del circuito memorizzata tra una sessione e l'altra.",
          },
          {
            en: "Profile page: an activity heatmap of your online and offline races, plus consistency indicators.",
            fr: "Page Profil : une heatmap d'activité de tes courses en ligne et hors ligne, plus des indicateurs de régularité.",
            es: "Página de perfil: un mapa de calor de actividad de tus carreras en línea y fuera de línea, más indicadores de regularidad.",
            de: "Profilseite: eine Aktivitäts-Heatmap deiner Online- und Offline-Rennen sowie Konstanz-Indikatoren.",
            it: "Pagina Profilo: una heatmap dell'attività delle tue gare online e offline, più indicatori di costanza.",
          },
          {
            en: "Menu modules: turn the pages you don't use on or off to keep the app focused.",
            fr: "Modules de menu : active ou désactive les pages que tu n'utilises pas pour garder l'app épurée.",
            es: "Módulos de menú: activa o desactiva las páginas que no usas para mantener la app enfocada.",
            de: "Menü-Module: Schalte Seiten, die du nicht nutzt, ein oder aus, um die App schlank zu halten.",
            it: "Moduli del menu: attiva o disattiva le pagine che non usi per mantenere l'app essenziale.",
          },
          {
            text: {
              en: "Corner-by-corner coaching: the coach measures every corner against your reference lap and calls out what to change — braking too late or too early, apex speed, getting back on power, trail braking, lockups and wheelspin. A drill mode lets you work one corner until it sticks, and it tells you how your stint and tyre risk are developing.",
              fr: "Coaching virage par virage : le coach mesure chaque virage face à ton tour de référence et t'annonce quoi corriger — freinage trop tard ou trop tôt, vitesse au point de corde, remise des gaz, trail braking, blocages et patinage. Un mode exercice te fait travailler un virage jusqu'à ce qu'il rentre, et il te dit comment évoluent ton relais et le risque pneus.",
              es: "Coaching curva por curva: el coach mide cada curva frente a tu vuelta de referencia y te indica qué corregir — frenada demasiado tarde o temprano, velocidad en el ápice, vuelta al acelerador, trail braking, bloqueos y patinado. Un modo ejercicio te hace trabajar una curva hasta dominarla, y te informa de cómo evolucionan tu relevo y el riesgo de neumáticos.",
              de: "Coaching Kurve für Kurve: Der Coach misst jede Kurve gegen deine Referenzrunde und sagt dir, was zu ändern ist — zu spät oder zu früh gebremst, Scheitelpunkt-Geschwindigkeit, Gasannahme, Trail Braking, blockierende Räder und Durchdrehen. Ein Übungsmodus lässt dich eine Kurve trainieren, bis sie sitzt, und er meldet, wie sich dein Stint und das Reifenrisiko entwickeln.",
              it: "Coaching curva per curva: il coach misura ogni curva rispetto al tuo giro di riferimento e ti dice cosa cambiare — staccata troppo tardi o troppo presto, velocità all'apice, ritorno sul gas, trail braking, bloccaggi e pattinamento. Una modalità esercizio ti fa lavorare su una curva finché non la padroneggi, e ti dice come stanno evolvendo il tuo stint e il rischio gomme.",
            },
            featured: true,
          },
          {
            en: "Guided tour and built-in help on first launch, so you know where to start.",
            fr: "Visite guidée et aide intégrée au premier lancement, pour savoir par où commencer.",
            es: "Visita guiada y ayuda integrada en el primer arranque, para saber por dónde empezar.",
            de: "Geführte Tour und integrierte Hilfe beim ersten Start, damit du weißt, wo du anfängst.",
            it: "Tour guidato e guida integrata al primo avvio, per sapere da dove iniziare.",
          },
          {
            en: "Voices and speech recognition are downloaded on demand: you only get the languages you actually use, so the install stays light.",
            fr: "Voix et reconnaissance vocale téléchargées à la demande : tu ne récupères que les langues dont tu te sers, l'installation reste légère.",
            es: "Voces y reconocimiento de voz descargados a demanda: solo obtienes los idiomas que usas, así la instalación se mantiene ligera.",
            de: "Stimmen und Spracherkennung werden bei Bedarf heruntergeladen: Du bekommst nur die Sprachen, die du wirklich nutzt — die Installation bleibt schlank.",
            it: "Le voci e il riconoscimento vocale vengono scaricati su richiesta: ottieni solo le lingue che usi davvero, così l'installazione resta leggera.",
          },
          {
            en: "Car numbers shown in every driver table.",
            fr: "Numéro de voiture affiché dans tous les tableaux pilotes.",
            es: "Número de coche mostrado en todas las tablas de pilotos.",
            de: "Startnummern in allen Fahrertabellen sichtbar.",
            it: "Numeri delle vetture mostrati in tutte le tabelle dei piloti.",
          },
          {
            en: "Available in 4 languages: French, English, Spanish and German.",
            fr: "Disponible en 4 langues : français, anglais, espagnol et allemand.",
            es: "Disponible en 4 idiomas: francés, inglés, español y alemán.",
            de: "Verfügbar in 4 Sprachen: Französisch, Englisch, Spanisch und Deutsch.",
            it: "Disponibile in 4 lingue: francese, inglese, spagnolo e tedesco.",
          },
        ],
      },
      {
        kind: "improved",
        items: [
          {
            en: "Much faster startup: only new or changed result files are read on each launch.",
            fr: "Démarrage bien plus rapide : seuls les fichiers de résultats nouveaux ou modifiés sont lus à chaque lancement.",
            es: "Inicio mucho más rápido: en cada arranque solo se leen los archivos de resultados nuevos o modificados.",
            de: "Deutlich schnellerer Start: Bei jedem Start werden nur neue oder geänderte Ergebnisdateien gelesen.",
            it: "Avvio molto più rapido: a ogni avvio vengono letti solo i file dei risultati nuovi o modificati.",
          },
          {
            en: "Your live delta now compares you against your own best lap for that track and class, and keeps getting better as you improve.",
            fr: "Ton delta en direct te compare désormais à ton propre meilleur tour sur ce circuit et dans cette catégorie, et s'améliore au fur et à mesure que tu progresses.",
            es: "Tu delta en vivo ahora te compara con tu propia mejor vuelta en ese circuito y categoría, y mejora a medida que progresas.",
            de: "Dein Live-Delta vergleicht dich jetzt mit deiner eigenen besten Runde auf dieser Strecke und in dieser Klasse — und wird besser, je mehr du dich steigerst.",
            it: "Il tuo delta live ora ti confronta con il tuo miglior giro su quel circuito e in quella classe, e continua a migliorare man mano che progredisci.",
          },
          {
            en: "Clearer distinction between the LMP2 WEC and LMP2 ELMS classes.",
            fr: "Distinction plus claire entre les catégories LMP2 WEC et LMP2 ELMS.",
            es: "Distinción más clara entre las categorías LMP2 WEC y LMP2 ELMS.",
            de: "Klarere Unterscheidung zwischen den Klassen LMP2 WEC und LMP2 ELMS.",
            it: "Distinzione più chiara tra le classi LMP2 WEC e LMP2 ELMS.",
          },
          {
            en: "Light and dark themes in the Le Mans colours.",
            fr: "Thèmes clair et sombre aux couleurs du Mans.",
            es: "Temas claro y oscuro con los colores de Le Mans.",
            de: "Helles und dunkles Theme in den Farben von Le Mans.",
            it: "Temi chiaro e scuro con i colori di Le Mans.",
          },
          {
            en: "You can now type any AI model name yourself, with suggestions — useful for a model that has just come out.",
            fr: "Tu peux désormais saisir toi-même n'importe quel nom de modèle d'IA, avec suggestions — pratique pour un modèle tout juste sorti.",
            es: "Ahora puedes escribir tú mismo cualquier nombre de modelo de IA, con sugerencias — útil para un modelo recién salido.",
            de: "Du kannst jetzt jeden KI-Modellnamen selbst eingeben, mit Vorschlägen — praktisch für ein gerade erschienenes Modell.",
            it: "Ora puoi digitare tu stesso il nome di qualsiasi modello di IA, con suggerimenti — utile per un modello appena uscito.",
          },
        ],
      },
      {
        kind: "fixed",
        items: [
          {
            en: "The AI model name you type in yourself is no longer replaced on its own when the settings page opens.",
            fr: "Le nom du modèle d'IA que tu saisis toi-même n'est plus remplacé tout seul à l'ouverture de la configuration.",
            es: "El nombre del modelo de IA que escribes tú mismo ya no se reemplaza solo al abrir la configuración.",
            de: "Der von dir selbst eingegebene KI-Modellname wird beim Öffnen der Einstellungen nicht mehr von allein ersetzt.",
            it: "Il nome del modello di IA che digiti tu stesso non viene più sostituito da solo all'apertura della pagina delle impostazioni.",
          },
          {
            en: "The voice coach no longer answers with an error when its setup is incomplete: it tells you what's missing.",
            fr: "Le coach vocal ne répond plus par une erreur quand sa configuration est incomplète : il te dit ce qui manque.",
            es: "El coach de voz ya no responde con un error cuando su configuración está incompleta: te dice qué falta.",
            de: "Der Sprach-Coach antwortet nicht mehr mit einem Fehler, wenn seine Einrichtung unvollständig ist: Er sagt dir, was fehlt.",
            it: "Il coach vocale non risponde più con un errore quando la sua configurazione è incompleta: ti dice cosa manca.",
          },
          {
            en: "Dates now respect the timezone you selected.",
            fr: "Les dates respectent le fuseau horaire que tu as choisi.",
            es: "Las fechas respetan la zona horaria que has elegido.",
            de: "Datumsangaben berücksichtigen jetzt die von dir gewählte Zeitzone.",
            it: "Le date ora rispettano il fuso orario che hai selezionato.",
          },
          {
            en: "Two tracks recorded at the same time no longer mix their sessions.",
            fr: "Deux circuits enregistrés à la même heure ne mélangent plus leurs sessions.",
            es: "Dos circuitos registrados a la misma hora ya no mezclan sus sesiones.",
            de: "Zwei zur gleichen Zeit aufgezeichnete Strecken vermischen ihre Sessions nicht mehr.",
            it: "Due circuiti registrati alla stessa ora non mescolano più le loro sessioni.",
          },
          {
            en: "The Lamborghini Huracán steering wheel image never showed up.",
            fr: "L'image du volant de la Lamborghini Huracán ne s'affichait jamais.",
            es: "La imagen del volante del Lamborghini Huracán nunca se mostraba.",
            de: "Das Lenkrad-Bild des Lamborghini Huracán wurde nie angezeigt.",
            it: "L'immagine del volante della Lamborghini Huracán non veniva mai mostrata.",
          },
          {
            en: "Some labels displayed the wrong text.",
            fr: "Certains libellés affichaient le mauvais texte.",
            es: "Algunas etiquetas mostraban el texto incorrecto.",
            de: "Einige Beschriftungen zeigten den falschen Text an.",
            it: "Alcune etichette mostravano il testo sbagliato.",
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

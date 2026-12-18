# 1.0.0 à 1.0.10 — liste complète des modifications (français)

> Copie du 2026-12-17, avant le résumé de `src/lib/changelog.ts` (D-89). Ne pas tenir à jour. Les autres langues sont dans l'historique git de `src/lib/changelog.ts`.

## 1.0.10 (2026-12-04)

### Ajouté (116)

- Télémétrie : nouvelle vue Studio, avec la piste en plein écran, la caméra qui suit la voiture et ton tour comparé à la référence, virage par virage. La vue classique reste disponible.
- Exemples à écouter : un bouton ▶ à côté des conseils de pilotage et des réglages de l'ingénieur fait entendre une phrase type avec la voix de ton ingénieur. Les extraits de voix et le test du micro ont maintenant le son radio, dans toutes les langues.
- Coach IA local (Ollama) : réponses à la radio plus rapides, et plus de réponse vide avec les modèles qui « réfléchissent ».
- Ingénieur radio : il a maintenant du répondant si tu t'énerves à la radio.
- Voix locale en français : « Le Mans » et « podium » sont maintenant bien prononcés.
- Régie tablette : elle s'active tout de suite, et son port se change sans la couper.
- Ingénieur de course : huit nouvelles annonces (stands, pénalités, course neutralisée, essence, limites de piste…). Chacune se coupe dans Config › Ingénieur radio › Infos de course.
- Télémétrie : avec un tour de référence, clique sur un virage pour voir où tu perds ou gagnes du temps, et une piste à essayer.
- Télémétrie : deux graphes de plus, hauteur de caisse et température des pneus, avant et arrière.
- Coach : il peut te dire quand des conditions plus dures que celles de sa référence expliquent une partie de ton écart. Dans Config › Ingénieur radio › Conseils de pilotage, désactivé par défaut.
- Coach : quand il reste silencieux quelques tours, il peut t'expliquer pourquoi. Dans Config › Ingénieur radio › Conseils de pilotage, désactivé par défaut.
- Bips de freinage : des bips marquent le point de freinage de ta référence à chaque virage, et un autre signale une voiture à ta hauteur. Dans Config › Ingénieur radio › Infos de course, désactivés par défaut.
- Pénalités : l'ingénieur nomme la bonne pénalité à purger, même quand le jeu ne l'annonce pas. Dans Config › Ingénieur radio › Infos de course, désactivé par défaut.
- Relais pilote : en endurance, l'ingénieur annonce quand un autre pilote prend ta voiture. Dans Config › Ingénieur radio › Infos de course, désactivé par défaut.
- Overlay Météo : ligne de prévision en option, avec le risque de pluie et la température à venir. Désactivée par défaut.
- Visite guidée : elle présente maintenant chaque menu en ouvrant sa page, avec une voix qui commente chaque étape. Relance-la à tout moment avec le « ? » en haut à droite.
- Premier lancement : pendant l'import de tes sessions, l'assistant te fait régler la langue, le thème, l'ingénieur vocal, les sons et le micro. Tout est facultatif et reste dans Config.
- Tester l'ingénieur : pose-lui tes questions à la voix ou au clavier sur une course simulée, sans rouler. Dans Config › Ingénieur radio › Lui parler › Tester.
- Reconnaissance vocale : un seul choix, « Complète » ou « Légère », et un bouton qui télécharge ce qui manque. Dans Config › Ingénieur radio › Lui parler.
- Ingénieur : quand une question demande le coach IA et que celui-ci ne répond pas, il te le dit maintenant clairement.
- Voix française : Pierre est maintenant la voix proposée par défaut. Si tu as déjà choisi une voix, rien ne change.
- Voix de l'ingénieur : une voix IA naturelle à télécharger une fois par langue, lue sur ton PC, sans réseau ni coût. Dans Config › Ingénieur radio.
- Premier lancement et visite guidée : chaque écran est maintenant expliqué à voix haute. Le bouton haut-parleur coupe la voix.
- Voix IA en ligne : le fournisseur proposé par défaut change. Si tu en as déjà choisi un, rien ne change.
- Voix IA en ligne : mieux expliquée dans l'assistant du premier lancement et dans le guide, avec un bouton « Comment ça marche ? ».
- Thème : les nouvelles installations démarrent en thème sombre. Ton thème actuel ne change pas.
- Page Overlays : les overlays actifs sont maintenant en tête de liste, puis les autres, par ordre alphabétique.
- Overlays : nouveau bouton « Masquer hors piste », qui cache tous les overlays tant que tu ne roules pas et les réaffiche dès que tu sors en piste. Activé par défaut.
- Overlays : chacun peut se masquer aux stands et au garage, ou ne s'afficher qu'en essais, en qualification ou en course. Le classement et le relatif peuvent afficher plus de voitures.
- Diagnostic du PC : trois nouveaux contrôles du plugin du jeu, avec un bouton pour corriger un réglage qui peut faire planter LMU. Dans Config › Maintenance.
- Multiplicateurs de séance : la page Live affiche les multiplicateurs de conso et d'usure des pneus quand ils sont modifiés, et le coach IA les connaît.
- Énergie des rivaux : quand tu demandes les arrêts d'un rival, l'ingénieur utilise maintenant l'énergie et la conso données par le jeu, si elles sont disponibles.
- FAQ du site : une nouvelle réponse explique que l'app ne contacte jamais les serveurs en ligne du jeu et n'utilise pas tes identifiants.
- Trafic : l'ingénieur te prévient maintenant quand une classe plus rapide va vraiment te rattraper, et où. Se coupe dans Config › Ingénieur radio › Infos de course.
- Repères de chrono : en essais et en qualif, l'ingénieur te donne ton prochain chrono à viser, d'après les meilleurs tours de la communauté. Se coupe dans Config › Ingénieur radio › Infos de course.
- Coach : choisis combien il parle en roulant (Normal, Présent, Discret ou Auto). Dans Config › Ingénieur radio › Conseils de pilotage.
- Ingénieur : un simple « oui » ou « non » répond maintenant à la dernière question qu'il t'a posée.
- Setups : l'app sait maintenant quel setup est chargé dans ta voiture, l'affiche dans la page Live et le note pour chaque session. Se coupe dans Config › Setups.
- Setups : nouvelle colonne « Roulé », qui montre ce que chaque setup a vraiment roulé (tours, conditions, meilleur tour). La publication joint maintenant le meilleur tour fait avec ce setup.
- Setups : ceux créés par l'app reçoivent un nom de fichier sans accent ni caractère spécial, pour que le jeu les affiche au garage. Se coupe dans Config › Setups.
- Setups partagés : tu vois maintenant combien de tours leur auteur a roulés avec, dans l'app et sur le site.
- Ingénieur : en course, il te donne régulièrement l'écart avec la voiture devant et celle derrière. Se coupe dans Config › Ingénieur radio.
- Classements : clique sur le nom d'un pilote pour voir tous ses temps classés, avec ton temps et l'écart à côté des siens. Pareil sur le site.
- Comparaison de setups : écoute l'analyse IA et pose tes propres questions sur les deux setups. Le setup mixte peut être enregistré pour un autre circuit.
- Comparaison de setups : choisis A ou B pour chaque réglage qui diffère et enregistre le résultat comme nouveau setup. Les originaux ne sont pas modifiés.
- Comparaison de setups : une analyse détaillée, sans IA, explique l'effet de chaque écart sur la voiture et pour quoi choisir A ou B.
- Comparaison de setups : avec le coach IA configuré, un panneau « Analyse IA » explique ce que changent les écarts entre A et B et quand préférer l'un ou l'autre.
- Analyse et suivi : télémétrie et sessions reliées d'un clic, chronos officiels du jeu, débrief plus clair et objectifs de la semaine sur la page Profil.
- Setups : nouveaux outils (audit IA, profils de setup, bilan au box…). Dans Config › Setups, désactivés par défaut.
- Partage de setups : publie tes setups pour la communauté et télécharge ceux des autres pilotes, sans jamais écraser les tiens. Dans Config › Setups, désactivé par défaut.
- Coach IA gratuit : nouvelle section « Fournisseurs gratuits », dont certains sans compte ni clé. Si une limite gratuite est atteinte, l'app bascule sur un autre. Dans Config › Coach IA.
- Coach IA : les temps au tour cités dans ses réponses sont maintenant des liens vers leur session, et ta conversation est gardée pour chaque session tant que l'app est ouverte.
- Questions à l'ingénieur : nouvelle dictée hors ligne, plus précise et bien plus rapide. À télécharger dans Config › Ingénieur radio.
- Crevaison et roue arrachée : l'ingénieur te dit maintenant quelle roue est touchée.
- Nouveautés après une mise à jour : au premier lancement d'une nouvelle version, une fenêtre résume ce qui change. Réglage dans Config › Affichage.
- Débrief : nouvel onglet dans le détail d'une session, avec ton résultat, tes arrêts, ton rythme, ta régularité et les points à travailler.
- Ingénieur de course : trois nouvelles annonces — bilan au drapeau à damier, rappel de ton historique sur le circuit et tendance de ton rythme en course. À couper dans Config › Ingénieur radio.
- Coach IA vocal : réponses plus courtes et plus fiables, vérifiées avant d'être dites. Il te fait répéter quand il a mal compris et connaît les noms des virages.
- Coach IA : ses analyses et ses réponses restent dans ta langue, sans glisser vers l'anglais.
- Ingénieur de course : beaucoup plus d'annonces ont plusieurs formulations, pour ne plus se répéter mot pour mot.
- Limites de piste : le détail de session indique le virage estimé de chaque infraction. Le Coach IA le sait aussi.
- Coach IA après une session : il analyse ton meilleur tour virage par virage si la télémétrie du jeu était activée, avec tes incidents et ton rang dans la communauté.
- Ingénieur de course : il annonce le type et la cause exacts de tes pénalités, d'autres messages du jeu et le décompte de tes limites de piste.
- Voiture de sécurité : l'ingénieur annonce sa sortie, sa rentrée, la relance, l'état des stands et qui tu dois suivre.
- Arrêt au stand à la voix : demande à l'ingénieur le carburant, l'énergie, les pneus, les réparations ou de purger une pénalité. Nécessite les écritures dans le jeu activées.
- Ingénieur de course : nouvelles annonces sur les pressions, le trafic aux stands, les derniers tours, les blocages et les chocs. Chacune se coupe dans Config › Ingénieur radio › Infos de course.
- Son de la radio : choisis la sortie audio de la radio et, en option, baisse le son du jeu pendant que l'ingénieur parle ou que tu lui parles.
- Overlays : nouveau widget « Radio » qui sous-titre les dernières annonces de l'ingénieur et du spotter, aussi disponible pour OBS et la VR.
- Boutons du volant : plus d'actions à assigner, comme couper les annonces, faire répéter, régler le volume ou enregistrer une note vocale.
- Notes vocales par virage : enregistre une courte note avec ta voix et réentends-la à l'approche du virage.
- Questions à la radio : demande tes pressions, si tu as une pénalité ou où tu vas finir, et programme un rappel.
- Radio : préréglages Sprint, Endurance et En ligne, réglages fins du spotter, noms officiels des virages dans le coach et mode cohabitation avec un autre logiciel d'ingénieur.
- Diagnostic : rapport de bug local en un clic, sans rien envoyer, et enregistrement des données live du jeu. Dans Config › Maintenance.
- Guides vidéo du Coach IA : nouveaux circuits et nouvelles classes, dont la LMP3. Le guide suit maintenant le tracé que tu roules.
- Effet radio : trois nouveaux profils plus sales et un bouton « Tester » pour écouter le profil choisi.
- Lancement du jeu : un bouton « Lancer LMU » dans la barre du haut lance Le Mans Ultimate par Steam. Il passe au vert, « LMU lancé », quand le jeu tourne déjà.
- Overlays : un bouton « VR » en haut de la page prépare tes widgets pour la VR, avec un court guide et une adresse à copier pour chaque widget.
- Limiteur des stands : l'ingénieur te rappelle de l'activer en entrant dans la voie des stands et de l'enlever si tu repars en piste avec.
- Régie tablette : un bouton dans la barre du haut de la page Live ouvre directement ses réglages.
- Apparence des overlays : nouveau style Instrument, police à chiffres fixes et animation lors d'un record, avec aperçu en direct. Bouton « Apparence » de la page Overlays, désactivé par défaut.
- Overlays : chaque widget peut s'ouvrir seul sur fond transparent, pour la VR, OBS ou un 2ᵉ écran. Page Overlays › Widgets par adresse, désactivé par défaut.
- Classements : nouveaux onglets en option — Index voitures, Effet du patch et Rival de la semaine. Désactivés par défaut, à activer dans Config › Affichage › Modules du menu.
- Briefing adversaires : dans Live › Classement, meilleur tour, rang et niveau des pilotes qui partagent leurs tours sous leur nom. Config › Partager, désactivé par défaut.
- Micro de l'ingénieur : choisis le micro qui t'écoute au lieu de celui par défaut de Windows, avec un vumètre pour le tester. Dans Config › Ingénieur radio.
- Télémétrie : « Points faibles du tour » montre les virages où tu perds le plus de temps face à la référence, et à quelle phase.
- Options d'analyse : onglet Régularité, badge « Tours comparables », annonces de record au volant et repères de revue posés depuis le volant. Les deux premiers sont actifs par défaut, les deux autres s'activent dans la Config.
- Tes outils avec LMU : SimHub, Crew Chief, OpenKneeboard, Ollama… lancés automatiquement au démarrage de LMU (Config › Le jeu et moi). Diagnostic du PC dans Config › Maintenance.
- Régie tablette : suis ta course sur une tablette, un téléphone ou un 2ᵉ écran de ton réseau local, avec dix gabarits au choix. Config › Régie tablette, désactivée par défaut.
- Ingénieur de course : note ses annonces à la radio ou après la session. Celles jugées inutiles se font plus rares ; les annonces de sécurité restent toujours dites.
- Carte Live : nouvelles surcouches Vitesse, Écart et Duel pour voir où tu gagnes ou perds du temps, et numéros officiels des virages sur de nombreux circuits.
- Stratégie : en option, l'app peut afficher et modifier le menu des stands du jeu, et régler seule l'énergie de ton arrêt. Expérimental, désactivé par défaut.
- Ingénieur et spotter : réunis dans un seul onglet « Parler à l'ingénieur ». Nouveau « Tester l'ingénieur » : tape une question et écoute la réponse.
- Carte des incidents : l'app enregistre tes contacts, limites de piste et sorties, les montre sur la carte Live et liste les temps forts de chaque session dans l'onglet Incidents.
- Voix IA en ligne : donne à l'ingénieur une voix IA avec ta propre clé, la voix locale prenant le relais sans réseau. Bêta, désactivée par défaut, dans Config › Ingénieur radio.
- Profil : nouvelle section Saison avec les temps forts de la période, ta progression et un défaut récurrent quand il ressort.
- Voix IA en ligne : le bouton « Préparer la voix » génère d'avance les phrases fixes de l'ingénieur pour qu'elles partent sans délai. Le coût estimé s'affiche avant tout envoi.
- Voix IA en ligne : les annonces chiffrées, comme le carburant ou les écarts, sont maintenant dites elles aussi par la voix IA, sans délai.
- Voix IA en ligne : le nouveau « Banc d'écoute » te fait écouter les phrases de l'ingénieur et montre quelle voix les dirait en course. Dans Config › Ingénieur radio.
- Setups : nouvel onglet « Assistant ». Décris ce que fait la voiture, il propose les réglages à essayer et crée une nouvelle version du setup sans toucher à l'original.
- Stratégie : nouvelle page pour préparer ta course, avec un programme d'essais qui se coche tout seul en roulant et une feuille de relais pour l'endurance.
- Conseils pneus : demande « quels pneus changer ? » et l'ingénieur te dit lesquels ne tiendront pas le prochain relais. Il t'annonce aussi quand passer en pneus pluie ou revenir en slicks.
- Arrêts des rivaux : l'ingénieur suit les arrêts de tout le plateau et t'annonce quand le leader de ta classe rentre. Demande-lui « quand s'arrête le leader ? ».
- Données du jeu : l'ingénieur, la stratégie et le Coach IA utilisent la météo prévue et l'estimation de carburant de LMU. Un point « API du jeu » sur la page Live montre si le jeu répond.
- Plaquettes de frein : l'ingénieur te prévient quand elles s'usent et répond à « plaquettes ? ». Il détaille aussi les dégâts de suspension et d'aéro.
- Sortie des stands : l'estimation de « où je ressors ? » suit ce que tu as choisi dans le menu des stands du jeu, au lieu de répéter l'arrêt précédent.
- Coach IA : il reçoit plus de données du jeu et connaît la plage de chaque réglage de ta voiture, pour ne jamais proposer un cran hors limites.
- Voix : deux nouvelles voix plus claires à télécharger, en italien et en espagnol. Choisis-les dans Config › Ingénieur radio.
- Push-to-talk : tu peux maintenant parler à l'ingénieur avec un bouton de ton volant, même quand le jeu est au premier plan. À régler dans Config › Ingénieur radio.
- Micro : ton premier mot n'est plus coupé quand tu appuies pour parler. Rien n'est enregistré en dehors de l'appui.
- Mot déclencheur : parle à l'ingénieur sans rien toucher, en disant « Ingénieur… ». En bêta, désactivé par défaut ; le mot se change dans Config › Ingénieur radio.
- Ingénieur de course : nouvelle touche « Parler à l'ingénieur », sans IA à configurer. Dis-lui « juste l'essentiel » ou « on se bat » pour régler la radio, ou demande « où je perds du temps ? ».
- Spotter : l'ingénieur annonce « voiture à gauche », « à droite », « trois de front », « libre ». En bêta, désactivé par défaut, dans Config › Ingénieur radio › Infos de course.
- Ton prénom à la radio : l'ingénieur peut t'appeler par ton prénom, de temps en temps, aux moments forts. À saisir dans Config › Ingénieur radio › Infos de course.
- Positions dans la classe : en multiclasse, l'ingénieur annonce ta place dans ta classe plutôt qu'au général. Réglage dans Config › Ingénieur radio › Infos de course.
- Classements : le bouton « Comparer » te met face à un autre pilote et montre, secteur par secteur, où tu perds du temps.
- Animation au lancement : une courte intro se joue au démarrage de l'app. Un clic ou Échap la passe ; elle se désactive dans Config › Affichage.

### Amélioré (114)

- Configuration réorganisée : une vue d'ensemble de ce qui est réglé, une recherche, et 9 menus clairs (Le jeu et moi, Ingénieur radio, Coach IA (beta), Affichage, Setups, Régie tablette, Partager, Maintenance, Crédits). La perte au stand et la réserve carburant ne sont plus des réglages : l'app s'en occupe. Chaque option tient sur une ligne, son explication au survol du « ? ». Les longues listes sont repliées en une ligne, à ouvrir avec « Modifier ».
- Coach IA : guides vidéo mis à jour (nouveau guide Le Mans GT3, Fuji Hypercar et Bahrain Paddock LMP3 ajoutés) et liste des IA gratuites actualisée. Ollama Cloud n'a plus d'offre gratuite et rejoint les fournisseurs classiques.
- Infos de course : en Personnalisé, la liste des annonces est juste sous le choix, avec un bouton ▶ pour écouter un exemple de chaque annonce activée.
- Coach IA : un petit guide s'ouvre quand on l'active (et via « Comment ça marche ? »). « Tester l'IA » marche aussi sans la voix en ligne : la réponse est lue par la voix de ton ingénieur.
- Vue d'ensemble de la configuration : l'essentiel d'un coup d'œil, en cartes avec un interrupteur pour l'ingénieur radio, le Coach IA, la régie tablette et le lancement de tes outils avec LMU. La régie tablette est activée par défaut.
- Réglages de l'ingénieur radio pas à pas : la voix, la voix de secours, le son, les infos de course, les conseils de pilotage, lui parler. Une étape ouverte à la fois ; un guide explique l'ingénieur quand on l'active. Les trois voix ont un prénom : Derek (naturelle), Henri (ordinateur), Allan (en ligne).
- Voix en ligne : un message explique pourquoi préparer la voix avant de rouler (phrases dites tout de suite en course).
- Voix : choisis la voix de ton ingénieur en un clic parmi trois cartes (naturelle, ordinateur, en ligne). Les mêmes cartes choisissent le nombre de conseils de pilotage.
- Annonces : le nouveau mode Auto adapte ce que dit l'ingénieur à chaque séance (course courte, plus d'une heure ou en ligne). Personnalisé garde tes propres choix.
- Configuration : survole le titre d'une option (petit ?) pour voir à quoi elle sert.
- Configuration : noms plus clairs (niveaux des pilotes, nouvelles sessions, virages faibles…).
- Aide : fenêtre plus lisible, avec les raccourcis regroupés par fonction et dessinés en touches. Chaque prérequis ouvre son écran de réglage en un clic.
- Notes de version : la page utilise toute la largeur de la fenêtre, avec moins de défilement.
- Barre du bas : la version, les notes de version et Discord restent maintenant visibles en bas de la fenêtre.
- Notes de version : les nouveautés sont rangées par thème et tiennent en une ou deux phrases.
- Mise à jour de l'app : la fenêtre « Mise à jour installée » signale les téléchargements à refaire, comme le paquet de voix de l'ingénieur, avec une mise à jour en un clic.
- Filtres : tes choix de circuit, de classe, de voiture et de tri sont maintenant conservés quand tu relances l'app.
- Assistant setup : tu indiques la gravité du problème, et après l'essai tu reçois un conseil pour la suite. Nouveau verdict « Réglé, mais un autre problème ».
- Coach par virage : ses conseils apparaissent dans la revue radio de la séance. Note-les, et ceux que tu juges inutiles ou faux reviendront moins souvent.
- Coach : un tour chronométré malgré des limites de piste dépassées peut ne plus servir de référence. Option dans Config › Ingénieur radio › Conseils de pilotage, désactivée par défaut.
- Feuille de relais : tour de formation en option, compté dans le carburant du premier relais et dans le total de la course.
- Paquet de voix : les annonces qui citent une classe sont maintenant dites avec la voix du paquet, une fois le paquet mis à jour.
- Stratégie : page repensée en trois étapes claires — essais, plan de course, en course. Le prochain arrêt prévu se prépare en un clic dans le menu des stands du jeu.
- Coach IA : il suit mieux les données de l'app, ne nomme que les vrais virages du circuit et écarte les tours invalidés de ton rythme. Tes propres instructions, si tu en as écrit, restent inchangées.
- Voix locale : après l'installation d'une voix, l'app propose de préparer ses phrases fixes sur ton PC. Elles partent ensuite sans attente, dès le premier lancement.
- Voix IA : quand « Préparer la voix » a tout généré, les alertes passent toutes seules en voix IA. Tu peux revenir à la voix locale.
- Voix IA : le banc d'écoute liste maintenant toutes les phrases générées par « Préparer la voix », avec un filtre et des boutons d'écoute.
- Réglages du Coach IA : « Tester » fait maintenant parler la voix locale, et un nouveau bouton « Connexion » vérifie la connexion à l'IA.
- Coach IA : le fournisseur d'IA locale arrive maintenant en tête de la liste à ajouter, et son port se change sur sa carte.
- Accueil au circuit : à ton arrivée hors course, l'ingénieur nomme le circuit, donne ton record et le meilleur temps de la communauté dans ta classe.
- Fournisseurs IA : une barre à icônes dans Config › Coach IA pour choisir le fournisseur actif, le fournisseur vocal et celui à ajouter.
- Radio : les chiffres sont arrondis, comme le ferait un vrai ingénieur ; les valeurs exactes restent à l'écran. Se coupe dans Config › Ingénieur radio › Infos de course.
- Site, page Setups : les setups s'affichent dans un tableau au style des classements, adapté aussi au téléphone.
- Filtres de l'app : les menus montrent les drapeaux des circuits, les logos des voitures et la couleur des classes, et les longues listes ont une recherche.
- Filtres : un filtre actif ressort maintenant en orange, dans l'app comme sur le site. Sur le site, un bouton « i » explique les couleurs des classements.
- Site : le mot du développeur s'affiche maintenant dans une bulle, en cliquant sur le petit personnage du logo.
- Site : les menus des filtres s'ouvrent aux couleurs du site, avec une recherche dans les longues listes. Le bouton « Télécharger l'application » précise qu'il télécharge directement l'installateur.
- Classements : en ouvrant un combo, un bandeau affiche ta position, ton temps et ton écart au premier, suivi du classement. Plus de ligne en double.
- Classements : un pilote sans avatar a maintenant une pastille à la couleur de la classe, et les badges de classe se lisent mieux en thème clair.
- Setups : choix des setups A et B refait dans la comparaison, et l'analyse IA explique désormais chaque écart. Les vues « Par voiture » et « Par circuit » sont repensées.
- Comparaison de setups : inverser A et B relance aussitôt la comparaison, et l'analyse IA ne se trompe plus sur le sens d'un écart.
- Télémétrie : les titres des sections passent dans la couleur de l'app pour mieux ressortir des données.
- Page Setups : l'aperçu rapide montre les chiffres clés comme dans le garage, et la liste des setups gagne une recherche, un filtre par type et une colonne meilleur tour.
- Page de session : l'onglet « Coach IA » devient « Coach » et réunit le coach IA et le guide vidéo du circuit. Présentation plus claire, zone de question plus grande.
- Thème clair : les badges de comparabilité et de rythme, trop pâles, sont maintenant bien lisibles.
- Choix du modèle d'IA : un seul champ dans Config › Coach IA. Ouvre la liste complète ou tape pour chercher un modèle.
- Régie tablette : bien plus confortable sur téléphone, avec un écran qui reste allumé, un classement adapté à l'écran et une reconnexion automatique. Nouveaux réglages sur la tablette.
- Régie tablette : chaque tablette a maintenant un nom et peut afficher son propre écran. Dans Config › Régie tablette, envoie un écran à une seule tablette ou à toutes.
- Régie tablette, écran Rapport : nouvelle barre de delta face à ton meilleur tour. Tu règles aussi quand et comment les témoins de régime s'allument.
- Régie tablette : tes secteurs en couleur, violet pour le meilleur de la classe, vert pour ton meilleur, jaune quand tu es plus lent.
- Régie tablette : nouveaux réglages, couleurs pour daltoniens et noir intégral pour écrans OLED. Le QR code de l'app connecte la tablette sans taper le code.
- Régie tablette : dans Config › Régie tablette, choisis un écran et envoie-le à toutes les tablettes connectées.
- Ingénieur radio : les boutons « Tester » des voix neuronales sont maintenant tous alignés.
- Ingénieur radio : les blocs Voix locale, Voix IA en ligne et Son peuvent se replier. La Config retient les sections que tu laisses ouvertes ou repliées.
- Régie tablette, écran Rapport : le drapeau en cours colore tout le fond, et le rapport reste lisible. Un réglage permet de le couper.
- Régie tablette : nouvelle police plus étroite, pour des chiffres plus grands et des noms de pilotes qui tiennent sur un téléphone.
- Régie tablette : nouveau look, avec des chiffres qui ne sautent plus, des cartes arrondies, des jauges de carburant et d'énergie et des drapeaux bien visibles.
- Régie tablette : chaque écran remplit tout l'affichage, en hauteur comme couché, sans rien couper. Nouvel écran Rapport avec témoins de régime, vitesse et limiteur des stands.
- Régie tablette : quatre nouveaux écrans, Pédales, Drapeaux, Pneus et Relatif. Active ou désactive chacun dans les réglages de la tablette.
- Régie tablette : mêmes couleurs et même thème clair ou sombre que l'app. En plein écran, les menus se masquent : touche l'écran pour les afficher, balaie pour changer de page.
- Coach IA : avec une IA locale, les instructions du coach ne sont plus coupées pendant une analyse complète.
- Coach IA : instructions par défaut bien plus poussées, pour des analyses plus méthodiques, adaptées à LMU et appuyées sur tes données.
- Voix IA : le réglage « Annonces chiffrées » devient « Phrases avec des chiffres », avec un exemple et des choix plus clairs.
- Télémétrie : les sessions très courtes sans tour complet sont masquées par défaut. Une case permet de les réafficher.
- Télémétrie : un message d'attente s'affiche pendant le chargement des enregistrements et explique pourquoi c'est long quand il y en a beaucoup.
- Micro : l'app ne te demande plus l'autorisation d'utiliser le micro. Les réglages de confidentialité de Windows s'appliquent toujours.
- Voix IA, banc d'écoute : les alertes dites par la voix locale s'affichent comme les autres phrases, avec une note précisant quelle voix les dit en course.
- Voix IA : « Préparer la voix » génère désormais tout, quels que soient tes réglages. « Alertes en voix locale » choisit seulement la voix qui les dit en course.
- Données live : lecture allégée et plus fiable pendant que tu roules.
- Annonces urgentes : les alertes de sécurité et du spotter arrivent plus vite quand ton PC est très sollicité, sans gêner le jeu.
- Mises à jour du jeu : si LMU change ses données, l'app masque les valeurs douteuses et t'avertit sur la page Live au lieu d'afficher des chiffres faux.
- Tester l'ingénieur : sans session en cours, il répond à partir d'une course d'exemple et te le signale.
- Ingénieur radio : les réglages des onglets Parler à l'ingénieur et Coach par virage sont regroupés en sections repliables, plus faciles à parcourir.
- Personnaliser les annonces : un mode d'emploi explique comment écrire tes formulations, et chaque variable affiche un exemple de valeur.
- Onglet Annonces : les réglages sont regroupés en trois sections repliées par défaut, chacun dans son encadré.
- Ingénieur radio : quand les annonces vocales sont coupées, seuls les réglages encore utiles restent affichés.
- Voix neuronales : choisis et teste une voix directement dans la liste des téléchargements.
- Effet radio : « Tester » utilise désormais la voix active, voix IA comprise. Les pneus « medium » sont aussi mieux prononcés en français.
- Widgets par adresse : le nom du widget est présent dès l'ouverture de la page, pour qu'OBS et les autres outils nomment bien leurs sources et onglets.
- Ingénieur radio : tu peux supprimer les voix téléchargées avec un bouton poubelle pour libérer de la place. Les voix fournies avec l'app restent.
- Moteur de synthèse : présentation plus claire, une ligne pour la voix neuronale et une pour la voix Système.
- Ingénieur radio : un bloc Voix locale et un bloc Voix IA en ligne, avec un bouton « Comment ça marche ? » qui t'explique la voix IA pas à pas.
- Ingénieur radio : réglages rangés dans un ordre logique, d'abord la voix, puis la voix IA en ligne, puis le son et l'effet radio.
- Widgets par adresse : chaque page porte le nom de son widget, pour reconnaître facilement tes sources dans OBS.
- Onglet Régularité : il explique ce qu'il mesure, donne un verdict sur ta régularité et montre tes secteurs les plus stables et ceux à travailler.
- Vocabulaire : « session » est utilisé partout en français et en allemand. La description du badge « tours comparables » est plus claire.
- Config : les options d'analyse sont rangées là où elles agissent, dans Affichage et dans Ingénieur radio.
- Config : chaque réglage a son encadré, avec une icône en couleur et sa description. « Modules du menu » passe sous Affichage.
- Visite guidée : chaque étape entoure le bouton ou le menu dont elle parle et affiche l'explication juste à côté. Nouvelle étape pour le bouton volant.
- Outils & diagnostic : les programmes trouvés sur ton PC s'affichent en cartes, avec leur rôle et un bouton Ajouter.
- Widgets par adresse : le réglage tient en trois étapes simples. Active, choisis OBS ou un 2ᵉ écran, puis choisis le widget et copie son adresse.
- Overlays : chaque carte montre maintenant un aperçu animé du widget, pour voir à quoi il ressemble avant de l'activer.
- Classements : la page s'affiche tout de suite, car tes positions sont chargées en arrière-plan au lancement de l'app.
- Régie tablette : ta voiture reste épinglée en tête du classement, tu changes de page en balayant, et la carte remplit un écran en portrait. Le plein écran s'obtient d'un toucher.
- Sortie des stands : le message dit maintenant « garde le limiteur jusqu'à la ligne » au lieu d'un vague « attention au limiteur ».
- Overlays : la carte « Widgets par adresse » est repliée par défaut et dit à quoi elle sert. La page ne change plus de largeur à chaque réglage enregistré.
- Radio : moins répétitive. Plus d'une centaine d'annonces alternent désormais entre deux ou trois formulations ; les annonces de sécurité n'en gardent qu'une.
- Cartes : la même orientation partout, plus large que haute avec la ligne de départ en bas. Les voitures sont colorées par classe sur la carte Live, et un réglage garde le nord en haut si tu préfères.
- Coach IA : plus fiable. L'app calcule elle-même les chiffres et l'IA dit quand elle ne sait pas au lieu de deviner. Sans IA, l'ingénieur peut quand même répondre aux questions de pilotage courantes.
- Parler à l'ingénieur : sans IA configurée, l'ingénieur répond désormais tout seul quand il le peut, au lieu de dire qu'aucun modèle n'est sélectionné.
- Radio : plus concise. Moins d'annonces de dégâts après un gros choc et silence pendant ton tour lancé en qualif. L'ingénieur te demande aussi comment tu veux tes chronos.
- Carte Live : la piste est dessinée en asphalte gris, avec des secteurs S1 / S2 / S3 faciles à repérer. Le ruban jaune peu fiable sur le circuit a disparu.
- Coach IA : sa section de la Config s'appelle désormais « Coach IA » et le bouton du coach y mène directement. Le coach te dit aussi quand l'IA n'est pas prête au lieu d'avoir l'air prêt.
- Carte du circuit : le tracé complet s'affiche dès que des voitures roulent, sans attendre un tour complet. La voie des stands, la ligne de départ et les secteurs sont aussi dessinés.
- Ingénieur radio : les réglages sont réorganisés en quatre onglets, et ils sont tous toujours là. Nouveau bouton « Tester » pour ton prénom à la radio.
- Ingénieur de course : il parle au bon moment, sans entamer d'annonce quand tu freines ou tournes, et bavarde moins en course. Les annonces de sécurité passent toujours.
- Radio : tu ne rates plus une annonce. Celle qui est coupée par une plus urgente est redite une fois si elle est encore d'actualité, et une même phrase ne revient plus sans arrêt.
- Voix : la voix locale est plus rapide et les annonces urgentes sont prêtes d'avance. Les chronos sont dits au dixième, et les annonces fréquentes varient leurs formulations.
- Coach par virage : plus honnête. Un conseil est désormais jugé sur ton temps dans le virage sur plusieurs passages, et le coach te dit s'il a aidé ou s'il faut l'oublier.
- Site web : la présentation de l'app et les classements communautaires sont désormais réunis sur lmu.cparfait.ovh. Le lien de la page Classements les ouvre directement.
- Classements : ouvrir un combo fait remonter sa ligne en haut de l'écran ; le détail occupe la fenêtre au lieu de déborder en bas.
- Surchauffe des freins : en débit « Ingénieur », l'alerte suit désormais la température moyenne des freins et non chaque pic de freinage, et n'est répétée qu'après refroidissement.
- Setups : les vues « Par circuit » et « Par voiture » nomment le circuit ou la voiture choisi en haut de page ; elles ne semblent plus inversées.
- Coach vocal : des réponses plus nettes à tes questions radio. Il répond seulement à ce que tu demandes, commence par oui ou non quand c'est le cas, et arrondit les chiffres comme à la radio.

### Corrigé (71)

- Configuration : la carte « Mes outils » ouvre la liste des outils dépliée, et les menus de la configuration sont repliés à chaque retour.
- Ordre des classes : certaines LMP2 ne sont plus rangées après les GTE ; elles sont maintenant avec les autres LMP2.
- Coach IA : la vitesse du vent n'est plus transmise à l'IA avec la mauvaise unité.
- Config : toutes les lignes ont maintenant la même taille de texte ; certains titres et lignes ne sont plus plus gros que le reste.
- Télémétrie : en vue 3D, la surface de piste ne présente plus de pics, de marches ni de vrilles là où deux portions du circuit se frôlent.
- Courses multiclasses : la liste des sessions affiche maintenant ton départ, ton arrivée et tes places gagnées dans ta classe. Les valeurs brutes du jeu comme « None » n'apparaissent plus.
- Setups : les accents ne sont plus abîmés quand tu modifies un setup enregistré par le jeu, et une page de setup restée ouverte reste valide après un rescan.
- Fenêtres de confirmation : elles se pilotent entièrement au clavier, et un appui réflexe sur Entrée ne supprime plus rien. L'app charge aussi moins de choses au démarrage.
- Régie tablette : ses réglages indiquent maintenant que la liaison avec la tablette n'est pas chiffrée. Utilise-la sur ton réseau domestique et désactive-la sur un réseau partagé.
- Résultats : un fichier de résultats illisible ou incomplet ne fait plus disparaître une session déjà importée, et le lien entre un setup et sa session de référence ne se casse plus.
- Purge des sessions vides : elle ne fige plus l'app quand aucune de tes sessions n'est reconnue, et ne supprime plus un fichier de résultats modifié depuis le dernier scan.
- Radio : « Gros blocage, plat possible » ne revient plus trop souvent. L'annonce n'est faite qu'au freinage, et une seule fois par roue jusqu'au prochain changement de pneus.
- Accueil au circuit : il revient à une nouvelle épreuve avec le même circuit et la même voiture, part avec moins de délai, et n'est plus annulé par une ancienne course illisible.
- Drapeau vert : l'ingénieur ne l'annonce plus quand tu arrives sur une séance déjà au vert. Il l'annonce toujours aux départs et aux relances.
- Accueil au circuit : il ne reste plus muet quand tu arrives au garage.
- Setups : un fichier créé par l'app ne peut plus faire associer une valeur de réglage au mauvais texte.
- Micro : les notes vocales marchent aussi avec « Micro prêt en permanence » décoché, et un micro branché après le lancement est pris en compte tout seul.
- Micro : sans annonces vocales, il ne reste plus ouvert en permanence et Alt+C et Alt+T ne sont plus réservés. Plus de message d'erreur micro à chaque lancement.
- Mot déclencheur : l'app te prévient quand le modèle vocal manque, et le mot s'active tout seul une fois celui-ci téléchargé. Le bandeau « voix manquante » disparaît dès qu'une voix est installée.
- Setups : le texte du garage suit maintenant le réglage écrit dans le fichier, et enregistrer une édition manuelle n'écrase plus les réglages que tu as retouchés dans le jeu entre-temps.
- Secteurs violets : le violet veut maintenant dire partout « meilleur de la classe sur la session », et non plus le meilleur des derniers secteurs.
- Régie tablette : la carte ne trace plus de lignes droites à travers un circuit incomplet et garde le départ en bas. L'en-tête du tableau reste visible et le tableau défile dans les deux sens.
- Radio : l'objectif de chrono du débrief n'est jamais un temps déjà battu, et « meilleur tour » répond dans ta classe. Tester l'ingénieur ne plante plus.
- Stratégie : les erreurs du menu des stands s'affichent dans ta langue et disent ce qui s'est vraiment passé, au lieu d'un message toujours en français.
- Menu des stands : l'app ne le lit plus qu'en piste, car Le Mans Ultimate peut planter quand on l'interroge au garage ou dans les menus. Un réglage rétablit l'ancien comportement.
- Connexion Steam : le texte précise maintenant que ton identifiant Steam est gardé pour afficher ton avatar, sauf si tu le retires.
- Ingénieur : sauvegarder une course dans LMU ou recharger une sauvegarde ne lui fait plus annoncer un abandon.
- Rappels de fenêtre d'arrêt : un « ok » dit pour autre chose ne les coupe plus quand aucune fenêtre n'avait été annoncée.
- Ingénieur : plus juste et moins bavard. Plus de chrono après le tour de sortie, plus de « sous attaque » en essais et en qualif, plus d'écart à chaque secteur en course. Le débit « Complet » reste comme avant.
- Voix IA en ligne : quand ta clé API n'a pas tous les droits, l'app indique quelle permission manque et où l'activer, au lieu d'une erreur brute.
- Voix : après une annonce ratée, l'app ne reste plus sur la voix Windows jusqu'au redémarrage ; la voix locale revient dès qu'une voix est téléchargée ou choisie.
- Coach IA : certains modèles gratuits ne renvoient plus une réponse vide aux demandes courtes, comme l'audit ou la comparaison de setups.
- Télémétrie : les virages sont de nouveau détectés dans les enregistrements récents ; les points faibles, la liste des virages et le meilleur théorique reviennent.
- Setups : l'aperçu rapide n'est plus vide, l'assistant setup propose enfin les ailerons, et les boutons +/− partent du bon cran sur un réglage resté par défaut.
- Classements : tes tours sur la dernière version du jeu n'attendent plus plusieurs jours avant d'apparaître. Tes meilleurs tours partent en premier, et tout ton historique est envoyé.
- Onglet Coach : l'ouvrir sur une session ne fige plus la fenêtre un moment, et une question envoyée pendant le chargement n'est plus ajoutée deux fois.
- Coach IA : il sait maintenant comparer tes voitures sur un circuit, car il connaît ton meilleur tour avec chaque voiture pilotée. En course, les questions de comparaison utilisent aussi tes records.
- Réponses de l'IA : « Tester l'IA » et les réponses à tes questions orales n'affichent plus le brouillon de réflexion du modèle à la place de la réponse.
- Voix IA : les réponses rapides à tes questions, boutons et commandes passent par la voix IA. « Préparer la voix » couvre toutes les phrases fixes de l'ingénieur : relance-la une fois.
- Config › Ingénieur radio : les boutons du volant ou de la manette sont maintenant juste sous les raccourcis clavier, plus faciles à trouver.
- Alerte de blocage : elle ne se déclenche plus à chaque freinage appuyé, seulement sur un vrai blocage prolongé. L'ancien comportement reste dans Config › Ingénieur radio › Infos de course.
- Questions à la voix : les nombres comme soixante-dix ou quatre-vingt-treize sont maintenant compris, dans toutes les langues.
- Voix IA : « Préparer la voix » couvre aussi l'annonce de la voiture de sécurité et les conseils de passage aux pneus pluie ou slicks.
- Voix IA : le bouton « Par défaut » est masqué quand la voix choisie est déjà celle par défaut.
- Ingénieur radio : une fois une voix téléchargée depuis la liste, le bandeau « Télécharger » du haut ne la propose plus à nouveau.
- Noms des virages : Interlagos ne prend plus les noms de virages officiels de Spa.
- Démarrage : une base locale abîmée n'empêche plus l'app de démarrer. Le fichier est mis de côté et l'accueil t'explique ce qui s'est passé.
- Limites de piste : le numéro de tour était décalé d'un tour ; il indique maintenant le tour où l'événement a eu lieu.
- Coach IA : quand tu poses une question après une analyse, la fenêtre défile jusqu'à ta question au lieu de rester en haut.
- Coach IA après une session : il reçoit maintenant des données justes pour le carburant, la longueur du circuit et la limite de tours, et la régularité ne se calcule que sur les tours propres.
- Détail de session : le logo et le nom de la voiture sur les cartes des tours sont maintenant bien lisibles sur le bandeau de couleur. Idem pour le nombre de tours dans la page Records.
- Aide : la fenêtre s'ouvre au milieu de l'écran au lieu d'être coupée, plus large et avec un lien vers le bon écran pour chaque élément.
- Voix IA en ligne : les nouveaux rappels du limiteur font partie de « Préparer la voix » et sont dits sans délai.
- Ingénieur : il ne dit plus que tu es dans la seconde de celui devant ou sous attaque quand tu es arrêté ou au ralenti.
- Réglages IA : après un changement de fournisseur, un modèle d'un autre fournisseur ne reste plus sélectionné ; un modèle du fournisseur actif le remplace.
- Parler à l'ingénieur : quand une réponse échoue, la radio ne lit plus l'erreur technique. Elle dit une phrase courte, et le détail s'affiche à l'écran.
- Mot déclencheur : l'ingénieur ne répond plus quand on ne lui parle pas, par exemple quand il entend une autre voix dans la pièce ou le jeu.
- Micro de l'ingénieur : il n'est plus fermé puis rouvert toutes les quelques secondes, ce qui pouvait couper ce que tu disais.
- Ingénieur sans Coach IA : quand il ne sait pas répondre à une question, il dit qu'il n'a pas compris au lieu de donner le point de course, qui reste disponible à la demande.
- Voix IA en ligne : un fournisseur lent n'arrête plus « Préparer la voix » avec une erreur. Recliquer reprend là où ça s'est arrêté, et un repère vert « Voix prête » s'affiche quand tout est prêt.
- Voix IA en ligne : le bouton « Tester l'IA » et le point de course demandé avec la touche Statut sont lus avec la voix IA quand elle est activée.
- Voix IA en ligne : la voix choisie s'affiche dans le champ de la voix, et les phrases fixes plus longues de l'ingénieur se préparent aussi.
- Voix IA en ligne : plus d'annonce dite en double, et une alerte urgente n'attend plus la fin d'une annonce en cours de génération.
- Voix : « température des freins » a désormais une réponse, avec la température avant et arrière et un verdict clair.
- Données du jeu : l'app n'interroge plus le jeu au garage, en pause ou dans les menus, où Le Mans Ultimate peut planter. Un réglage dans Config › Maintenance rétablit l'ancien comportement.
- Drapeaux jaunes par secteur : l'overlay Drapeaux et le coach de pilotage n'affichent plus un jaune local en permanence. Les jaunes par secteur sont désactivés pour l'instant ; les FCY ne changent pas.
- Annonces de dégâts : elles ne tournent plus en boucle quand la voiture reste abîmée sur le bas-côté. Chacune est dite une seule fois.
- Carte de l'overlay : un tracé partiel ne reste plus figé, et les trous ne sont plus reliés par des lignes droites à travers le circuit.
- Températures de freins : elles étaient affichées bien trop haut ; la page Live, l'overlay pneus et le coach IA utilisent la vraie valeur. L'alerte de surchauffe ne sonne plus à presque chaque freinage.
- Coach IA : il ne prend plus un temps de secteur manquant ou les températures pneus d'une voiture au garage pour un secteur perdu ou un capteur en panne. Il sait aussi quand la voiture est aux stands.
- Coach IA : le raisonnement interne des modèles « thinking » n'apparaît plus dans la réponse.

## 1.0.9 (2026-10-05)

### Ajouté (2)

- L'application est disponible en italien, sa 5ᵉ langue : toute l'interface, les annonces vocales de l'ingénieur (deux voix Piper italiennes à télécharger dans Configuration → Voix), les commandes vocales hors ligne et le coach IA, qui répond en italien.
- Classements : votre pays (celui de votre profil dans le jeu) s'affiche en drapeau à côté de votre nom, avec votre avatar Steam. Vous partagez déjà ? Un clic sur la page Classements récupère votre avatar. Ni l'un ni l'autre en mode anonyme ; vous pouvez retirer l'avatar (Configuration → Communauté), ce qui efface aussi votre identifiant Steam du serveur.

### Corrigé (6)

- Coach IA : la répartition de freinage lue dans la télémétrie lui était transmise en part arrière seule (ex. « 46 % » pour un réglage 54:46) ; il la prenait pour la part avant et donnait des conseils inversés. Il reçoit désormais avant:arrière comme dans le jeu (54.0:46.0), et la valeur BB de la page Télémétrie suit le même format.
- Niveau ohne_speed : les variantes de circuit (Bahreïn Paddock ou Outer, Sebring School, Le Mans Mulsanne, Fuji Classic…) étaient comparées au tracé principal, d'où « Alien » presque à chaque tour ; chaque variante utilise désormais sa propre référence, et une variante absente de la feuille de référence affiche « — ». Le niveau était aussi trop généreux d'un cran (un tour à 103,6 % affichait « Bon » au lieu de « Peloton »).
- Télémétrie : les courbes (vitesse, accélérateur, frein…) d'un tour pouvaient rester plates et ne montrer que quelques mètres de piste quand le tour commençait ou finissait pile sur la ligne, ou partait de la voie des stands (tour de sortie) ; elles couvrent désormais toujours le tour entier.
- Télémétrie : les temps des secteurs 2 et 3 du tour affiché étaient faux (S2 incluait S1, S3 était presque nul).
- Télémétrie : au tout début d'un tour, la valeur sous les courbes affichait la fin du tour au lieu du départ.
- Page Sessions ouverte depuis le Profil, les Records ou les Références : le filtre voiture ou tracé du lien était perdu, la liste montrait donc toutes les voitures de la classe ou tous les tracés du circuit.

### Amélioré (6)

- Courses multiclasses : votre position dans votre classe passe en premier, avec la position générale à côté, dans l'en-tête de la page Live, les overlays Tableau de bord et Endurance et le coach IA en live (qui reçoit aussi les écarts au leader de la classe et à la voiture de la classe devant vous, au lieu de voitures d'autres classes). Les overlays Classement et Relatif numérotent les voitures par position en classe ; décochez « Position en classe » dans leur onglet Contenu pour revenir à la numérotation générale.
- Les filtres sont conservés sur chaque page : quittez une page et revenez-y, vous retrouvez les mêmes filtres, le même tri, la même page et la même vue (Tableau de bord, Sessions, Records, Classements, Références, Télémétrie, Setups, filtre de classes du Live). Ils repartent à zéro au redémarrage de l'app.
- Page Classements : tous les classements de la communauté sont listés, avec leur record et le pilote du record, même sur les circuits que vous n'avez pas roulés ; le bouton « Mes combos » n'affiche que les vôtres, en évidence en orange. Un clic sur le nom d'un circuit ouvre son classement complet, tous les pilotes de toutes les classes (comme sur le site) ; un clic sur le badge d'une classe n'y garde que cette classe.
- Page Classements, détail : le classement complet (secteurs, version, date, votre ligne surlignée) sous une carte « Votre position », comme sur le site, puis la répartition des temps avec les places correspondantes. Le pilote du record vient juste après la classe, et « Position » et « Top » ne forment plus qu'une colonne. Le classement ouvert est nettement mis en évidence (ligne teintée, barre orange jusqu'au bas de son détail, tout le reste grisé) et son titre indique le tracé et la classe.
- Page Classements : le détail d'un classement s'ouvre désormais avec l'icône en forme d'œil en début de ligne, comme sur les autres pages.
- Page Classements : l'écart au plus rapide est placé juste après votre temps, et une colonne « Version » indique la version du jeu de chaque classement.

## 1.0.8 (2026-09-27)

### Corrigé (1)

- Présentation de la page Classements corrigée : votre position, l'écart au plus rapide et le pilote du record s'affichent sur tous les classements, même avec peu de pilotes ; la jauge « Où vous êtes » va du 1er (vert) au dernier (rouge) ; sous 20 pilotes, votre place s'écrit en clair (« 2ᵉ », « Dernier ») au lieu d'un pourcentage ; les chiffres du haut comptent tous vos classements ; les circuits à plusieurs tracés (Bahreïn, Le Mans, Fuji…) ont une sous-section par tracé.

## 1.0.7 (2026-09-27)

### Ajouté (8)

- Partager ses tours passe désormais par « Se connecter avec Steam » : c'est Steam qui confirme votre identité sur sa propre page (aucun mot de passe ne passe par l'application), et le serveur ne garde qu'une empreinte de votre identifiant Steam. Un compte Steam = un seul profil de tours : pas de doublon, vos tours vous suivent sur un autre PC en vous reconnectant, et « Supprimer mes données » fonctionne depuis n'importe quel PC. Sur le même PC, la clé de partage est aussi gardée dans le Gestionnaire d'identifications de Windows : réinstaller l'application — même après avoir effacé ses données — reprend la même installation. Votre repère (#xxxx) est affiché, à citer pour toute demande concernant vos données.
- Nouvelle page « Classement » : votre position parmi les pilotes LMU Stats Viewer sur chaque circuit × classe que vous avez roulé, calculée toute seule à partir de vos meilleurs tours sur le sec — rang, top %, écart au plus rapide, répartition des temps avec votre place marquée, et les pilotes juste devant et derrière. Elle fonctionne même si vous ne partagez pas vos tours ; tout est aussi sur lmu.cparfait.ovh. Classements communautaires (facultatif, désactivé par défaut) : Configuration → Communauté permet de partager le meilleur tour de chaque session pour vous comparer aux autres pilotes LMU Stats Viewer. Avant d'activer, vous voyez exactement ce qui part (circuit, voiture, classe, meilleur tour et secteurs, rythme médian, aides, votre nom de pilote LMU — jamais les tours des autres pilotes, vos réglages, votre télémétrie ou vos fichiers), vous pouvez rester anonyme, choisir d'inclure ou non vos sessions passées, et tout effacer du serveur en un clic. Désactiver le partage anonymise les tours déjà partagés : ils restent dans les statistiques, sans votre nom. Les envois sont sécurisés : HTTPS uniquement, chaque envoi porte une empreinte et n'est compté qu'une fois sa réception complète confirmée par le serveur ; après une coupure, il est simplement renvoyé, sans doublon.
- Invitation aux classements de la communauté : au lancement, une fenêtre propose de partager vos meilleurs tours, avec un aperçu de votre place (« avec 1:34.912 à Daytona (Hyper), vous seriez 12ᵉ sur 65 pilotes »). Votre nom de pilote LMU y est affiché tel qu'il apparaîtra (cochez « Rester anonyme » pour le masquer), et rien ne part tant que vous n'avez pas cliqué « Activer le partage ». Si vous choisissez « Plus tard », elle n'est reproposée qu'une seule fois, après un nouveau record personnel.
- Page Classements : les tableaux reprennent la présentation du tableau de bord (en-têtes de circuit repliables, titres de colonnes bien lisibles, logo de la marque, bloc performance mis en valeur), avec les mêmes filtres que Sessions (Circuit / Tracé / Classe / Voiture / Session / Mode / Version, positions comparées sur la même base ; par défaut, toutes les versions du jeu sont prises en compte, comme l'indique le filtre) et cellules cliquables pour filtrer comme dans Sessions et Records. La position affiche « Meilleur temps » quand vous êtes 1ᵉʳ et « Derniers X % » dans la moitié basse, au lieu d'un « Top 83 % » trompeur. Les liens de l'app vers le site vous y font reconnaître : votre temps et votre position sont épinglés en haut de chaque classement, même quand vous revenez plus tard directement sur le site.
- Tes annonces vocales en direct parlent désormais comme un ingénieur de course. Nouvelles annonces : tu rattrapes la voiture devant ou celle de derrière revient sur toi (avec l'écart gagné par tour et quand vous vous rejoindrez à peu près), paquets de voitures plus lentes à rattraper dans les prochains tours, voiture d'une classe plus rapide qui arrive derrière, ta fenêtre d'arrêt (« tu peux rentrer jusqu'au tour 26 », puis « ta fenêtre se ferme », puis « box, box » quand le carburant ou l'énergie virtuelle devient critique), arrêt de tes rivaux directs dans ta classe (et s'ils devraient ressortir devant ou derrière toi), batterie hybride trop basse ou jamais déployée, voie des stands sans limiteur, limiteur oublié en sortant des stands, court briefing au tour de formation, secteur chroniquement faible sur tes derniers tours propres, et pluie à venir quand le fichier météo scénarisé du jeu est disponible et colle à la température mesurée.
- Tu peux demander beaucoup plus de choses à l'ingénieur à la voix. Avec la touche « Parler » du spotter : qui est devant ou derrière toi dans ta classe, le leader de ta classe, si tu rattrapes la voiture devant, le trafic à venir, la prévision météo, la température des pneus par rapport à leur fenêtre, la répartition de freinage, la batterie et l'énergie virtuelle, le meilleur tour de la séance, jusqu'à quel tour tu peux rentrer, combien d'arrêts il reste — et « compris » / « je reste dehors » pour accuser réception ou couper les rappels d'arrêt. Avec la touche du Coach IA, en formulant librement : tout cela, plus « qui est P6 en LMP2 ? », « où est la 14 ? » et d'autres.
- Alertes « préviens-moi » avec la touche du Coach IA : « préviens-moi quand il reste dix minutes », « …quand la voiture devant s'arrête », « …quand il me reste trois tours d'essence », « …quand il pleut ». L'ingénieur confirme, puis le dit une fois au bon moment. « Annule les alertes » les efface.
- Réponses instantanées sans IA : avec la touche du Coach IA, les questions factuelles (écarts, carburant, fenêtre d'arrêt, qui est devant…) sont désormais répondues tout de suite par l'application, avec des chiffres exacts et sans coût ; l'IA ne garde que les questions ouvertes et les conseils. Quand l'IA est sollicitée, l'ingénieur dit d'abord un bref « reçu, je regarde » pour que tu saches qu'il t'a entendu. Désactivable dans Configuration → Coach IA pour tout envoyer à l'IA comme avant.

### Amélioré (5)

- « Références » et le nouveau classement sont réunis dans un seul menu « Classements » à deux onglets : « Ma position » (votre rang communautaire sur chaque combo, désormais affiché à côté de votre niveau OhneSpeed) et « Références OhneSpeed » (l'ancienne page Références, inchangée). Les liens vers l'ancienne page fonctionnent toujours. Option OhneSpeed désactivée : seul le classement communautaire est affiché.
- Les annonces en direct n'exigent plus que la page Live soit ouverte. L'ingénieur (annonces, coach par virage, alertes « préviens-moi ») parle désormais quelle que soit la page affichée, même application réduite ou cachée dans la barre des tâches — il suffit de rouler. Configuration → Voix → « Annonces sur toutes les pages » permet de revenir au fonctionnement précédent (annonces seulement quand la page Live est affichée).
- Nouvel effet radio par défaut, « Radio stand » (Configuration → Voix) : bande 250–4800 Hz, saturation douce, souffle discret et clics de squelch, avec le bip d'ouverture et le roger beep conservés. L'effet d'origine reste disponible sous le nom « Classique », et un bouton « Comparer » joue la même phrase avec l'un puis l'autre. Nouveau aussi : des bips de push-to-talk en option (aigu à l'ouverture du micro, grave à l'envoi de ta question).
- Nouveau réglage « Débit des annonces » (Configuration → Voix). « Ingénieur » (par défaut) : une annonce à la fois — la sécurité passe toujours —, le chrono, les secteurs et les écarts dits sur la ligne sont fusionnés en une seule phrase, et la même information n'est plus répétée tour après tour (le chrono un tour sur trois en course, l'écart au leader un tour sur cinq, un meilleur tour seulement quand il vaut le coup) ; le coach par virage ne te dit plus d'attaquer quand le carburant, un pneu ou la voiture imposent de gérer. « Complet » : tout, à chaque fois, exactement comme avant. Les deux modes ont exactement les mêmes annonces.
- Coaching sur les quatre circuits du US Track Pass. Nouveaux guides vidéo commentés dont les conseils virage par virage nourrissent désormais le Coach IA : Daytona en GT3, Hypercar et dans les deux spécifications LMP2 (les voitures ELMS reçoivent le guide ELMS), Laguna Seca en Hypercar et Long Beach en GT3 — plus des liens vidéo pour Long Beach en Hypercar, Road Atlanta dans toutes les classes et Laguna Seca en LMP2. Long Beach reçoit aussi des repères de freinage virage par virage, et Laguna Seca son relief dans la vue 3D de la télémétrie.

### Corrigé (8)

- L'assistant de premier lancement pouvait retenir un mauvais nom de pilote — parfois celui d'une IA, apparemment au hasard. Il prenait le nom le plus fréquent de vos derniers résultats, or en course hors ligne les mêmes IA figurent dans chaque session, à égalité avec vous. Il se fie désormais au pilote que le jeu marque comme joueur dans ses résultats, puis au nom de votre profil LMU ; s'il ne peut toujours pas trancher, il affiche une liste où choisir. Le nom reste modifiable dans la Configuration.
- La Peugeot 9X8 2024/25 n'avait aucune image dans l'app : le jeu écrit son nom « Peugeot 9x8 (2024/25) », qui n'était pas reconnu. Elle affiche désormais l'image de la 9X8 Evo.
- En course multiclasse, la commande vocale « rival » décrivait souvent la voiture la plus proche comme étant d'une « autre classe » au lieu de dire si elle était d'une classe plus rapide ou plus lente : les noms de classe envoyés en direct par le jeu n'étaient pas reconnus. Ils le sont désormais.
- Une annonce coupée pile pendant sa préparation (coupure du son, nouvelle session) pouvait quand même être lue par la voix système. Elle est désormais abandonnée.
- Road Atlanta : les repères de freinage fournis au coach, rédigés avant la sortie du circuit en jeu, ne correspondaient pas au tracé — une « chicane » dans les S (qui passent à fond) et le virage 10A, plus gros freinage du tour, décrit comme à fond. Ils ont été réécrits virage par virage d'après le tracé du jeu.
- Daytona et Laguna Seca n'avaient pas de temps de référence communautaires (niveaux Alien / Compétitif…) alors que la feuille de référence les couvre. C'est corrigé. À Daytona, le coach par virage ignorait aussi la chicane Le Mans, plus gros freinage du tour ; elle est désormais prise en compte.
- Repères de freinage erronés retirés. Vérifié contre les tracés officiels, le guide de freinage communautaire décrivait sur sept circuits des virages qui n'existent pas à ces endroits — Sebring, COTA, Interlagos, Paul Ricard, Fuji, Portimão et Bahreïn (une « épingle » dans la rapide courbe Sunset Bend de Sebring, des noms de virages empruntés à d'autres circuits, des virages à fond présentés comme des freinages, des épingles absentes). Le coach ne les utilise plus : mieux vaut pas de repère qu'un repère faux. Les guides vidéo de ces circuits restent utilisés. Le Mans, Monza, Spa et Imola, dont les repères correspondent au tracé, sont conservés.
- À Imola et Interlagos, le coach ne recevait jamais son guide vidéo (ni, à Imola, ses repères de freinage) : le jeu nomme ces circuits « Autodromo Enzo e Dino Ferrari » et « Autodromo Jose Carlos Pace », noms qui n'étaient pas reconnus. Ils le sont désormais.

## 1.0.6 (2026-09-22)

### Ajouté (2)

- Les deux circuits du US Track Pack 2 sont pris en charge : Grand Prix of Long Beach et Michelin Raceway Road Atlanta. Drapeaux, dossiers de setups et carte du circuit sont en place — et le tracé est livré avec l'application, donc tu vois la carte dès ta première session au lieu de devoir boucler un tour complet pour qu'elle apparaîsse.
- Les overlays peuvent désormais être placés sur n'importe lequel de tes écrans. Jusqu'ici ils étaient prisonniers de l'écran principal : le calque des overlays ne couvrait que celui-ci, un widget ne pouvait donc pas être glissé sur un second moniteur. Le calque couvre maintenant tout ton bureau — active le Mode Édition et glisse un widget où tu veux, y compris sur un écran latéral. Les dispositions existantes ne bougent pas, et l'encart du Mode Édition reste centré sur ton écran principal. Chaque overlay actif indique aussi sur quel écran il se trouve — le numéro donné par Windows, celui qu'affiche « Identifier » dans tes paramètres d'affichage. Si tu changes de configuration d'écrans, rien n'est perdu : le calque suit la nouvelle disposition, et un widget resté en dehors de tout écran actif revient sur l'écran principal. Échap quitte toujours le Mode Édition.

### Corrigé (1)

- Les pages Sessions et Records se rafraîchissent à nouveau d'elles-mêmes. Une session couru pendant que l'application était ouverte était bien importée au retour sur l'app — le tableau de bord se mettait à jour — mais ces deux pages continuaient d'afficher la liste précédente jusqu'à ce qu'on change un filtre ou qu'on quitte la page, ce qui donnait l'impression que la session avait été oubliée.

## 1.0.5 (2026-09-20)

### Ajouté (1)

- L'écran d'accueil peut maintenant être passé. Si Le Mans Ultimate n'est pas installé sur cet ordinateur — ou si vous voulez simplement jeter un œil à l'outil — « Continuer sans le jeu » ouvre l'application directement. Une bannière rappelle qu'aucune donnée n'est indexée et rouvre l'assistant en un clic, et l'assistant revient au prochain lancement tant qu'aucun dossier n'a été renseigné.

### Corrigé (20)

- Les menus déroulants s'ouvrent à nouveau partout dans l'application. Chacun d'eux — les filtres de Références, Sessions, Tableau de bord, Records et Télémétrie, les sélecteurs de voiture et de circuit des Setups, les réglages de la Config — laissait Windows afficher sa liste. Sur certaines configurations, typiquement plusieurs écrans avec des mises à l'échelle différentes, cette liste s'ouvrait hors de l'écran ou vide : un cadre coloré apparaissait autour du champ sans qu'on puisse rien sélectionner. L'application dessine désormais tous ces menus elle-même, juste sous le champ, à ses couleurs, avec une coche sur le choix courant et la navigation au clavier. Les deux derniers contrôles qui dépendaient d'une fenêtre système y passent aussi : les suggestions de nom de modèle dans les réglages IA, et la couleur d'accent des overlays, qui ouvre maintenant un sélecteur intégré avec barre de teinte, saisie hexadécimale et préréglages.
- La purge des sessions vides ne peut plus effacer tout votre historique. Si le nom de joueur de la Config ne correspondait pas exactement au nom présent dans les fichiers de résultats (pseudo changé en jeu, espace en trop, configuration réinitialisée), la purge « joueur » considérait tous les fichiers comme vides et les supprimait du disque. La purge est désormais refusée, avec une explication, dès qu'aucune session n'est reconnue comme la vôtre, et les fichiers ne sont supprimés qu'une fois la base mise à jour sans erreur.
- Vos setups sont protégés contre la corruption. L'enregistrement d'un setup ou d'une note passe maintenant par un fichier temporaire et conserve une copie .bak : un plantage ou un antivirus ne peut plus laisser un .svm tronqué que le jeu refuse de charger. Les modifications repartent du fichier réel et non du dernier scan, si bien que les réglages faits dans le jeu ne sont plus écrasés en silence. Créer ou dupliquer un setup n'écrase jamais un fichier existant, et un nom de setup ne peut plus écrire hors du dossier du jeu.
- L'export d'un setup demande maintenant où l'enregistrer. Le fichier était auparavant écrit dans le dossier de travail de l'application sous le nom du setup, où il était introuvable — quand il n'échouait pas faute de droits.
- Une longue analyse IA n'est plus coupée au bout d'une minute. La requête disposait de soixante secondes pour l'ensemble de la réponse : une analyse détaillée sur un modèle de raisonnement était donc interrompue en pleine phrase, et tout ce qui était déjà reçu était jeté, ne laissant qu'une erreur réseau. Le délai porte désormais sur le silence entre deux paquets, pas sur la durée totale, et le texte déjà reçu est conservé et signalé comme incomplet.
- Les caractères accentués ne se transforment plus en symboles parasites dans les réponses de l'IA. Les paquets réseau coupent régulièrement un caractère en deux, et chaque paquet était décodé isolément : un é ou un à devenait donc un symbole de remplacement au milieu d'une phrase. Le texte est maintenant décodé ligne complète par ligne complète.
- Les erreurs signalées par le fournisseur d'IA en cours de réponse sont maintenant affichées. Une surcharge, une limite de quota ou un filtre de sécurité pouvaient arriver à l'intérieur du flux alors que la requête elle-même annonçait un succès. La réponse revenait alors vide ou tronquée, sans la moindre explication.
- Les réponses de Claude ne reviennent plus vides sur les questions courtes. Les tokens de raisonnement sont décomptés du budget de sortie, et celui du coach vocal était assez petit pour que le modèle le dépense entièrement à réfléchir. Pire, la réponse vide obtenue restait dans la conversation et faisait échouer toutes les questions suivantes.
- Votre clé d'API Google ne peut plus fuiter dans un message d'erreur. Elle voyageait dans l'adresse web, et les erreurs réseau reprennent cette adresse : elle s'affichait donc à l'écran, et dans toute capture envoyée pour signaler un bug. Elle est désormais transmise dans un en-tête privé, et les adresses sont retirées des messages d'erreur.
- Le patinage et le blocage sont maintenant mesurés, plus devinés. Les deux verdicts étaient déduits de l'accélération longitudinale : « plein gaz avec peu d'accélération » signifiait patinage, ce qui est aussi l'état normal d'une Hypercar en virage rapide et à chaque passage de rapport. Le coach lit désormais le glissement réel de chaque roue. Il annonce donc un patinage quand une roue motrice patine vraiment, et un blocage quand une roue cesse vraiment de tourner.
- Le conseil « lève et laisse rouler » ne tombe plus toute la course. Il comparait votre carburant à ce qu'il faut pour rejoindre la fin de la session. Dans toute course à ravitaillement obligatoire, c'est impossible dès le premier tour : le coach vous demandait donc d'économiser pendant des heures alors que le plan était simplement de refaire le plein. Il ne parle désormais que si le manque est assez faible pour être réellement comblé en levant le pied.
- La détection d'usure des pneus se déclenche beaucoup moins à tort. Elle jugeait sur deux passages seulement, avec un seuil au niveau du bruit normal d'un tour à l'autre, et comptait les tours passés derrière une voiture plus lente. Elle prenait aussi vos deux tours de sortie sur pneus froids comme référence, ce qui masquait les vraies dégradations. Elle ignore désormais les tours de chauffe, écarte les passages dans le trafic et exige une série de tours propres plus longue.
- Les avertissements de limites de piste désignent maintenant le bon virage. Une coupure a lieu sur le vibreur de sortie, avant que le virage ne soit considéré comme terminé, si bien que le compte était porté au virage précédent. Vous pouviez vous faire reprocher un virage que vous aviez parfaitement négocié.
- Un nouveau tour de référence peut de nouveau être enregistré après une mise à jour du jeu. Dès que le jeu changeait les performances de la voiture, plus aucun tour ne battait l'ancienne référence et le coach restait bloqué sur des conseils relatifs pour de bon. Il remplace désormais une référence qui ne correspond plus aux conditions du moment.
- Votre progression virage par virage n'est plus jetée. Le résumé exige trois passages dans un virage, mais tout était effacé à chaque entrée aux stands. Avec des sorties courtes entrecoupées de retours au garage, aucun virage n'atteignait jamais trois passages : l'historique restait vide en permanence et le mode Drill n'avait aucune cible. Les passages s'accumulent désormais d'une sortie à l'autre.
- Le coach vocal ne parle plus par-dessus vos freinages. Un conseil pouvait démarrer juste avant la ligne d'arrivée et se terminer dans la zone de freinage du virage 1, parce que la fenêtre de silence ignorait le tour suivant. Les messages de relais, de limites de piste, de drill et de rappel de session contournaient carrément cette fenêtre et parlaient dès leur calcul, souvent en pleine sortie de virage. Ils attendent désormais tous la même fenêtre calme que le reste du coaching.
- Le coach vocal ne reste plus muet quand vous êtes seul en piste. Sans voiture devant, l'écart était lu comme « zéro seconde » au lieu de « piste libre » : aucun tour n'était retenu comme référence et le coach se taisait toute la session.
- Le coach vocal continue de fonctionner après un changement de session. Passer des essais à la qualif ou à la course — ou redémarrer une session — remettait à zéro le compteur de tours du jeu, et le coach cessait définitivement d'enregistrer les tours : plus de tour de référence, plus de calibration, plus aucun conseil pour le reste de l'événement.
- Les saccades en jeu après la fermeture d'un overlay ont disparu. Le flux de données live continuait de tourner à pleine cadence et d'émettre vers toutes les fenêtres pour le reste de la session, car la fermeture de la fenêtre overlay ne le libérait jamais. Chaque réouverture aggravait le problème.
- L'application ne se ferme plus sans prévenir à l'ouverture de la télémétrie. Un fichier enregistré avec un canal de distance vide — session interrompue avant le premier échantillon, ou fichier encore en cours d'écriture par le jeu — provoquait une fermeture immédiate.

## 1.0.4 (2026-09-01)

### Corrigé (1)

- La page Records s'ouvre de nouveau. Cliquer sur l'icône Records d'une ligne de session (à côté de Détails) plantait l'application sur un écran blanc avec un message « Minified React error #185 ». La page bouclait indéfiniment à cause de la façon dont elle lisait le filtre global de version du jeu. Merci à l'utilisateur qui l'a signalé.

## 1.0.3 (2026-08-24)

### Ajouté (3)

- La configuration des fournisseurs IA est repensée en cartes. Chaque fournisseur ajouté — intégré (OpenAI, Anthropic, Google, OpenRouter, DeepSeek, Mistral, Ollama) ou personnalisé (tout service compatible OpenAI : Groq, xAI, Together, LM Studio, vLLM, une passerelle d'entreprise…) — a sa carte avec sa propre clé API chiffrée et un voyant d'état indiquant s'il répond. Les clés ne sont plus partagées entre fournisseurs : changer de fournisseur ne veut plus dire re-saisir sa clé. Votre clé actuelle est migrée automatiquement. Les menus de l'analyse et du coach vocal proposent exactement les fournisseurs que vous avez configurés.
- Le Coach IA couvre les nouveaux circuits américains du US Track Pass. Daytona (tracé routier) et Laguna Seca reçoivent leurs guides vidéo par catégorie (Hypercar et LMGT3 — HYMO Academy et GO Setups sur YouTube, crédités dans l'app) ainsi qu'une référence de freinage virage par virage (Turn 1, International Horseshoe, chicane Le Mans, épingle Andretti, Corkscrew…). Ces chiffres de freinage sont approximatifs, compilés depuis les notes de circuit publiques et signalés comme tels au coach — ils seront remplacés par les données ApexPoints dès que ce guide couvrira ces circuits. Watkins Glen et Indianapolis sont pré-câblés pour les prochains packs.
- Un bouton « Tester l'IA » à côté du test de connexion. Au lieu d'un simple ping, le modèle reçoit vos vraies statistiques — dernière course, voiture la plus utilisée, circuit favori — et répond par un court message radio de votre ingénieur de course, affiché ET lu par la voix du coach. Un clic prouve toute la chaîne : clé, modèle, données, langue et synthèse vocale.

### Corrigé (4)

- Le coach IA refonctionne avec Google Gemini. Google a commencé à refuser les modèles Gemini 2.5 pour les clés API créées récemment, et le coach n'affichait que l'erreur brute du fournisseur. Les modèles proposés sont désormais les Gemini 3 actuels (3.7 / 3.6 Flash), et un modèle inconnu ou retiré donne un message clair invitant à saisir un identifiant à jour. Rappel : le champ Modèle est libre — vous pouvez y taper n'importe quel identifiant de votre fournisseur (le lien « Voir la liste des modèles » ouvre sa liste officielle).
- Le coach fonctionne avec les modèles OpenAI récents (GPT-5.x, séries o). Ces modèles rejettent le paramètre de limite de sortie que l'app envoyait (max_tokens, déprécié au profit de max_completion_tokens) et renvoyaient une erreur. Les modèles OpenAI suggérés ont aussi été rafraîchis (gpt-5-mini, gpt-5.2, gpt-5.5).
- La voix du coach prononce désormais correctement le jargon course. « P13 » était lu comme un mot déformé au lieu de « P treize » ; les temps au tour comme « 1:42.123 » sortaient en « deux-points… point… » ; « km/h », « °C », les écarts signés (« +0.5s ») et les catégories (GT3, LMP2, LMGT3…) étaient également écorchés. Tout est maintenant énoncé en toutes lettres, dans les quatre langues — le texte affiché ne change pas. Les temps au tour suivent la convention radio (« 1:42.881 » se dit « une, 42, 881 »), et la lecture d'une analyse marque désormais une courte pause après chaque titre de section.
- Les réponses ne reviennent plus vides avec les modèles de raisonnement — quel que soit le fournisseur (Gemini 3, séries o d'OpenAI, DeepSeek R1, modèles « thinking » locaux via Ollama…). Ces modèles dépensent une partie de leur budget de sortie à réfléchir avant de répondre, ce qui pouvait absorber tout le quota d'une réponse courte (coach vocal, analyse rapide) et ne rien renvoyer. Le budget de chaque fournisseur prévoit désormais cette place.

### Amélioré (1)

- Choisir un modèle devient bien plus clair. Le champ Modèle affiche désormais la liste vivante des modèles réellement proposés par le fournisseur sélectionné (récupérée depuis son API — rien de figé qui se périme), avec « Saisir manuellement… » pour un modèle trop récent pour y figurer. Changer de fournisseur réinitialise le champ et l'amorce avec un modèle du nouveau fournisseur, au lieu de garder en silence un identifiant de l'ancien qui ne pouvait qu'échouer. Et quand le modèle enregistré a été retiré par le fournisseur, un avertissement le signale avec un remplacement en un clic.

## 1.0.2 (2026-08-12)

### Corrigé (1)

- Le coach IA ne fait plus apparaître de fenêtre noire par-dessus le jeu à chaque phrase. Le moteur vocal est un programme console et Windows lui ouvrait une fenêtre à chaque annonce : elle volait le focus et faisait saccader le jeu en plein écran. La synthèse tourne aussi à une priorité CPU plus basse, pour ne plus gêner le simulateur.

### Amélioré (1)

- Les annonces peuvent désormais monter à 200 % et démarrent à 100 %. Le volume était plafonné à 100 % avec un défaut à 30 %, bien trop faible face au jeu. Un limiteur de sortie garde la voix propre au-delà de 100 % (voix neuronale intégrée uniquement — les voix système ne peuvent pas être amplifiées). Si vous aviez déjà réglé le volume vous-même, votre réglage est conservé.

## 1.0.1 (2026-08-09)

### Amélioré (1)

- L'installeur propose désormais de supprimer une ancienne version 0.9.x s'il en trouve une. La série 0.9.x utilisait un installeur différent : elle restait en place et les deux versions apparaissaient côte à côte dans la liste des programmes.

## 1.0.0 (2026-08-09)

### Ajouté (20)

- Première version stable — l'application a été entièrement reconstruite en une appli Windows native et rapide.
- Overlays en jeu (HUD) : une collection de 20+ overlays à afficher par-dessus le jeu — delta en direct, delta virage par virage, secteurs, vitesse, classement, relatif, rival, radar de proximité, carte du circuit, drapeaux, télémétrie, G-force, aides au pilotage, lift & coast, pneus, dégâts, carburant, infos session, endurance, météo et tableau de bord. Ils sont entièrement personnalisables : place chacun où tu veux, choisis sa couleur d'accent, et enregistre des dispositions complètes en profils interchangeables.
- Coach IA : obtiens une analyse claire de ta course une fois terminée, et pose des questions sur ta télémétrie. Le coach connaît les points de freinage idéaux pour chaque virage et chaque catégorie, et te renvoie vers le bon guide vidéo pour ton circuit et ta voiture.
- Coaching vocal en direct : de courtes annonces parlées pendant que tu roules, plus un push-to-talk pour poser une question au coach à la voix.
- Ingénieur de course vocal (spotter) : annonces parlées automatiques pendant que tu roules — drapeaux, alertes carburant, usure des pneus, dégâts, positions, drapeau bleu, record perso, secteur violet, dernier tour et plus. Pose-lui des questions à la voix (écart, carburant, pneus, position, météo…) : la reconnaissance vocale fonctionne 100 % hors-ligne en 4 langues, et le texte de chaque annonce est personnalisable.
- Vue Télémétrie : compare deux tours canal par canal, importe un tour de référence pour te situer, visualise ton meilleur tour théorique et un détail virage par virage de là où tu gagnes ou perds du temps.
- Page Références : les temps de référence (OhneSpeed) pour chaque circuit et catégorie, avec ton propre niveau pour chaque combo et un raccourci vers les sessions correspondantes.
- Tableau de bord : statistiques globales et meilleurs temps au tour groupés par circuit.
- Sessions : une liste paginée, filtrable et triable de toutes tes sessions.
- Détails de course : résultats, tours, meilleurs tours, stratégie, incidents, pénalités, chat et comparaison de pilotes en tête-à-tête avec graphiques.
- Records : une vue d'ensemble de tous tes records plus une vue détaillée de la progression par circuit et voiture.
- Garage : un éditeur de réglages complet (moteur, pneus, suspension, amortisseurs, châssis), avec duplication, export et comparaison A/B — et une image de ta voiture.
- Live timing : télémétrie en temps réel, classement complet et carte 2D du circuit mémorisée entre les sessions.
- Page Profil : une heatmap d'activité de tes courses en ligne et hors ligne, plus des indicateurs de régularité.
- Modules de menu : active ou désactive les pages que tu n'utilises pas pour garder l'app épurée.
- Coaching virage par virage : le coach mesure chaque virage face à ton tour de référence et t'annonce quoi corriger — freinage trop tard ou trop tôt, vitesse au point de corde, remise des gaz, trail braking, blocages et patinage. Un mode exercice te fait travailler un virage jusqu'à ce qu'il rentre, et il te dit comment évoluent ton relais et le risque pneus.
- Visite guidée et aide intégrée au premier lancement, pour savoir par où commencer.
- Voix et reconnaissance vocale téléchargées à la demande : tu ne récupères que les langues dont tu te sers, l'installation reste légère.
- Numéro de voiture affiché dans tous les tableaux pilotes.
- Disponible en 4 langues : français, anglais, espagnol et allemand.

### Amélioré (5)

- Démarrage bien plus rapide : seuls les fichiers de résultats nouveaux ou modifiés sont lus à chaque lancement.
- Ton delta en direct te compare désormais à ton propre meilleur tour sur ce circuit et dans cette catégorie, et s'améliore au fur et à mesure que tu progresses.
- Distinction plus claire entre les catégories LMP2 WEC et LMP2 ELMS.
- Thèmes clair et sombre aux couleurs du Mans.
- Tu peux désormais saisir toi-même n'importe quel nom de modèle d'IA, avec suggestions — pratique pour un modèle tout juste sorti.

### Corrigé (6)

- Le nom du modèle d'IA que tu saisis toi-même n'est plus remplacé tout seul à l'ouverture de la configuration.
- Le coach vocal ne répond plus par une erreur quand sa configuration est incomplète : il te dit ce qui manque.
- Les dates respectent le fuseau horaire que tu as choisi.
- Deux circuits enregistrés à la même heure ne mélangent plus leurs sessions.
- L'image du volant de la Lamborghini Huracán ne s'affichait jamais.
- Certains libellés affichaient le mauvais texte.

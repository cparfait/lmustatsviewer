# À valider en jeu (mise à jour : 2026-12-14)

Liste de ce qui n'a pas encore pu être vérifié en roulant, regroupée par moment
de séance pour être suivie au volant. Coche au fur et à mesure ; ce qui ne
colle pas est à signaler (capture d'écran + moment de la séance).

**Pour la 1.2.2, commencer par** [`docs/PARCOURS-TEST-1.2.2.md`](docs/PARCOURS-TEST-1.2.2.md) : l'essentiel de cette liste, rangé en cinq séances.

**Avant de commencer**
- Lancer l'app de dev (`npm run tauri dev`) **et fermer la version installée** :
  elles partagent le dossier des tracés et le profil WebView2.
- La reconnaissance vocale (Vosk) est compilée d'office : il suffit d'avoir
  téléchargé le modèle de la langue (Configuration › Audio / Voix).

---

## 1er janvier : corrections de l'audit

**Fin de course**
- [ ] Course au temps finie avec peu d'essence : ni « box, box », ni « environ 2 tours d'essence » dans le dernier tour.
- [ ] Course avec de quoi finir de justesse : pas de « il faudra ravitailler ».

**Multi-classes**
- [ ] Le leader général passe entre toi et une voiture de ta classe : l'écart reste en secondes, dans les overlays et à la voix.
- [ ] « Je ressors où ? » juste avant l'arrêt : la place annoncée est celle de la sortie.
- [ ] Une voiture de ta classe à un vrai tour : elle n'est pas annoncée comme un rival à 2 s. Lancer l'enregistrement de la séance : ce cas manque dans nos données.
- [ ] Seul de ta classe, à l'arrivée : la place au général, pas « victoire ».

**Ordres au stand, à la voix**
- [ ] « Mets 30 litres », puis « oui, ok » : 30 au menu.
- [ ] Juste après « c'est noté », « annule », puis « oui » : le menu revient comme avant.
- [ ] Voiture à énergie virtuelle : « j'ai assez pour 10 tours ? » compte l'énergie quand elle finit avant l'essence.
- [ ] « Je peux faire deux tours de plus ? » : la conso à viser est donnée. La tenir un relais : tu atteins bien le tour annoncé.
- [ ] Essais au sec, puis sous la pluie : page Stratégie, la conso du sec ne bouge pas, celle de la pluie s'affiche à la ligne « Rythme sur piste mouillée ».
- [ ] Stop-and-go avec un ordre au menu : l'ordre revient après la purge, essence comprise. Un ordre dicté entre-temps est gardé.
- [ ] Départ trop rapide : la pénalité annonce le départ, pas la voie des stands.
- [ ] Course sous la pluie, « la pluie va durer ? » ou « il pleut jusqu'à la fin ? » : la prévision, pas un ordre de pneus ou d'essence. « Les pneus vont durer jusqu'à la fin ? » : pas d'ordre relu non plus.

**Coach**
- [ ] Collé derrière une voiture : le coach se tait.
- [ ] Piste libre : plus de « freine 150 mètres plus tard ». Les conseils qui restent correspondent à ce que tu sens.

**App**
- [ ] Mot déclencheur allumé, 5 min sans parler, puis « ingénieur » et une question : réponse sans retard.
- [ ] Jeu fermé, SimHub ouvert : la page Live propose « Lancer LMU ». Jeu ouvert : Live démarre tout seul.
- [ ] Overlay « Delta par virage » : le chiffre ne tremble plus.
- [ ] Deux PC sur ton compte Steam (possible dès la 1.2.1, le serveur est à jour) : les deux envoient leurs tours.

## 31 décembre : séance de Cris et pneus au départ

- [ ] Après un choc, « répare tout » : l'ordre est relu, puis « oui » le met au menu. Sans dégât compté par le jeu : « rien à réparer », pas « aucune option du menu ».
- [ ] Course sous la pluie, slicks montés, au garage : l'ingénieur dit de prendre les pneus pluie avant de sortir. Piste sèche en pneus pluie : l'inverse.
- [ ] Même chose sur la grille ou au tour de formation : il propose de régler le menu des stands ; « oui » coche les bons pneus.
- [ ] Bons pneus montés, ou pluie annoncée dans les dix minutes en pneus pluie : il ne dit rien.
- [ ] Accueil au circuit dit une seule fois, aussi en changeant de circuit.
- [ ] Après un tête-à-queue : la voiture qui arrive est annoncée à une vitesse crédible.
- [ ] App de dev, longue séance : la mémoire de WebView2 ne monte pas sans fin.
- [ ] Course avec le PC très chargé : l'ingénieur parle du début à la fin, aucune ligne « non dite » dans `app.log`, et le jeu ne saccade pas quand il parle.
- [ ] Même course : la page Live ne passe jamais en pause en roulant. Échap en roulant : la pause est vue après 2 s, et la reprise aussitôt.
- [ ] Seul de sa classe : « position » donne la place au général, et les places gagnées ou perdues sont annoncées.
- [ ] Une course entière avec l'app lancée par `python scripts/heap-watch.py` : le jeu reste fluide, et le rapport finit par « 0 faute(s) ».

## 31 décembre : mémoire (D-134)

- [ ] Widgets sur l'écran principal seulement : ils sont à leur place, et les clics passent toujours au jeu.
- [ ] Mode Édition : tous les écrans sont disponibles. Poser un widget sur un autre écran, quitter l'édition : il y reste, les autres n'ont pas bougé.
- [ ] Afficher ou masquer un widget en roulant : pas de saut ni de clignotement gênant.
- [ ] App ouverte plus de 10 min sans le jeu : `piper.exe` disparaît du Gestionnaire des tâches. Au lancement du jeu il revient, et la première phrase n'est pas en retard.
- [ ] Mêmes phrases radio qu'avant, sans blanc avant de parler.

## 31 décembre : corrections de l'audit

- [ ] En russe, une question à la voix (« сколько топлива? ») : réponse.
- [ ] Overlay Carburant, voiture à énergie virtuelle : après un safety car, les tours restants ne doublent pas et disent comme l'ingénieur.
- [ ] « Mets 30 litres », puis « non, 35 », puis « oui » : 35 au menu.
- [ ] « Mets 40 litres et change les pneus », puis « rajoute 10 litres », puis « oui » : 50 litres et les pneus.
- [ ] « Les stands sont ouverts ou pas ? » : ouverts ou fermés, pas un conseil d'arrêt.
- [ ] Après une course : l'écart au leader au dernier tour est celui du classement ; les places perdues ou gagnées tombent juste.
- [ ] Clic droit maintenu : la fenêtre suit, aussi d'un écran à l'autre si leur échelle diffère. Dans le Studio 3D, seule la caméra bouge.
- [ ] Sans micro branché, appui sur le bouton de parole : un message et une phrase le disent.
- [ ] Nina en polonais et en italien : elle parle d'elle au féminin.
- [ ] Coach IA en unités impériales : l'analyse des réglages garde ses chiffres en °F et en mph.

## 30 décembre : fin des corrections de l'audit

- [ ] « Mets 20 litres », puis « et change les pneus », puis « oui » : les deux au menu.
- [ ] Safety car, stands fermés : « stands fermés » au lieu de « box » ; à l'ouverture, « box » est dit.
- [ ] Une réponse coupée par « voiture à gauche » est redite ensuite.
- [ ] « Tais-toi », puis « tu peux reparler » : la voix revient.
- [ ] Course au temps : « dernier tour » annoncé une fois, au bon tour.
- [ ] Stop-and-go avec énergie au menu : remise à zéro, puis remise en place après la purge.
- [ ] Drive-through : la perte au stand affichée ne bouge pas. Un vrai arrêt la met à jour, overlays compris.
- [ ] Après un contact, le coach continue de parler aux virages suivants.
- [ ] La pluie arrive : ni « que d'habitude », ni « pneus fatigués ».
- [ ] « Stop » pendant une réponse du Coach IA : elle s'arrête tout de suite.
- [ ] App fermée : `lmu_cache.db-wal` vide ou absent. Un fichier `…-hebdo.db` dans `backups/`.
- [ ] Overlays à 144 images/s : mouvements fluides, ni trop vifs ni en retard.

## 29 décembre : cinq corrections

- [ ] En essais, « ne me parle plus des voitures arrêtées » : plus d'annonce, le reste de la radio continue. En course, elles reviennent.
- [ ] « Remets les voitures arrêtées » : elles reviennent aussi en essais.
- [ ] « Parle moins vite » deux fois, puis « parle plus vite » : la voix change, pas le nombre d'annonces.
- [ ] En course, juste après mon arrêt, « je finis combien ? » : la place compte les arrêts des autres.
- [ ] Mise à jour proposée, jeu ouvert : bouton grisé et message ; jeu fermé : il se rallume.
- [ ] Deux réglages proches, tours irréguliers, « le nouveau réglage marche ? » : « trop serré pour trancher ».

## 28 décembre : fenêtre sans barre Windows

- [ ] Réduire, agrandir, restaurer, fermer ; double-clic sur l'en-tête : agrandit.
- [ ] Déplacer par une zone vide de l'en-tête et par le logo ; un simple clic sur le logo ouvre l'accueil.
- [ ] Redimensionner par les bords ; fenêtre au plus étroit : le menu tient, rien sous les boutons.
- [ ] Une fenêtre de l'app ouverte : réduire ne la ferme pas.
- [ ] Live en piste : bande du haut libre, boutons sans rien cacher ; « Plein écran » les masque.

## 28 décembre : corrections de l'audit

**Radio**
- [ ] « Le moteur coupe » : l'ingénieur continue de parler. « Coupe » ou « tais-toi s'il te plaît » : il se tait.
- [ ] « Je rentre quand ? », « je rentre ou je reste dehors ? » : une réponse, et les rappels d'arrêt continuent.
- [ ] « Combien de tours je peux faire ? » : l'autonomie, pas la fin de course.
- [ ] Deux neutralisations à quelques tours d'écart : « drapeau vert » et le conseil d'arrêt sont dits les deux fois.

**Ordres au stand** (regarder le menu du jeu)
- [ ] « Mets 40 litres » au freinage, puis « reçu » tout de suite : rien n'est écrit avant la relecture.
- [ ] « Mets 40 litres », puis « enlève 10 litres », puis « oui » : 10 litres de moins au menu.
- [ ] « Mets 40 litres et change pas les pneus » : les pneus restent sur « pas de changement ».
- [ ] « Mets 20 litres », puis « annule tout » : annulé, et un « oui » ensuite n'écrit rien.

**Coach**
- [ ] Le Mans, Monza ou Spa sans tour de référence : le nom dit est celui du virage qui arrive.
- [ ] Freiner plus tard que la référence en gagnant du temps : aucun « freine plus tôt ».
- [ ] Page Live, deux questions à l'IA à dix tours d'écart : la seconde réponse parle du tour en cours.

**Écran**
- [ ] Sessions › une course avec un tour sans chrono : l'« Écart au leader » ne fait plus de saut d'un tour.

---

## 27 décembre : corrections de l'audit

**Radio**
- [ ] Rentrer au stand, voiture garée à côté : le spotter se tait, le décompte du box s'entend en entier.
- [ ] Poser une question pendant « box, box » : la réponse vient, puis l'alerte est redite une seule fois.
- [ ] Côte à côte plusieurs fois de suite : jamais de « libre » juste après l'arrivée d'une voiture.
- [ ] Après une sortie, voiture juste derrière au ralenti : ni « voie libre » à l'écran, ni « vas-y ».
- [ ] Casque Bluetooth, appui très court : « pas compris », puis la radio continue normalement.
- [ ] « 30 litres, ça fait 12 tours ? » : une réponse, pas une demande de confirmation.

**Écran**
- [ ] Rouler app fermée, puis lancer l'app : la course apparaît dans Sessions sans rien toucher.
- [ ] Unités impériales : vent et carburant du Live, vitesse du Studio.
- [ ] Studio, navigateur sur « Secteurs » : un clic sur une perte ouvre le bon virage.
- [ ] Page Replays dans la minute qui suit le lancement du jeu : la liste se complète toute seule.
- [ ] Ollama : fermer l'app, `ollama ps` ne montre plus le modèle.

---

## 00000000. 13-14 décembre : radio, stands, OBS (commits 0d4ee50, 1b31b41)

**Données à rapporter** (sans elles, deux fonctions restent en attente) :
- [ ] **Course en ligne enregistrée** : Config › Maintenance › enregistrement du banc de rejeu avant de rouler,
      15-20 min de course avec du monde, puis `node scripts/gap-refresh.mjs <fichier.jsonl>`. Si les écarts du jeu
      restent figés plus de ~2 s, coder l'écart calculé par repères de distance ; sinon abandonner.
- [ ] **« Rends la place »** : en course, couper une chicane pour dépasser quelqu'un, puis garder le `trace_*.txt`
      le plus récent du jeu. `PlaceDiff` passe à 1 → coder l'annonce ; reste à 0 → le jeu ne le signale pas, abandon.

**Au stand / au garage**
- [ ] Aux stands (en roulant, voie des stands comprise) : « pressions avant à 165 », puis « oui » → menu du jeu modifié.
- [ ] Ordre partiel aux stands : seule la famille demandée (pneus, essence…) est annoncée et modifiée.
- [ ] Essence au garage : quantité proposée cohérente.
- [ ] Énergie / carburant au multiplicateur (x2, x3) : la conso des essais, enregistrée à x1, est remise à l'échelle.
- [ ] Menu des stands refusé quand un autre pilote conduit (relais).

**En piste**
- [ ] Contrôle des côtés (voiture à gauche / à droite).
- [ ] Reprise de piste après sortie : « vas-y » quand la voie est libre.
- [ ] Tour annulé : annonce seulement après 8 s / 300 m de grâce.
- [ ] Position annoncée seulement après 3 s ou un secteur tenus.
- [ ] Virages muets : rien n'est dit dans un virage marqué muet.
- [ ] Voix du jeu coupées (réglage, désactivé par défaut) : route `POST /rest/options/long` jamais confirmée.
- [ ] Discord / TeamSpeak / Mumble : l'ingénieur se tait quand un coéquipier parle (seuil 0,03), pas sur le bruit.
- [ ] Conseils de setup suivis : appliquer un conseil, rouler, l'app compare avec le setup précédent.

**Streaming**
- [ ] Scènes OBS automatiques (page Overlays) : connexion, lecture du mot de passe, changement de scène
      menus → garage → piste → replay → damier → pause ; changement manuel respecté jusqu'au moment suivant.

**Affichage (app, sans rouler)**
- [ ] Page Télémétrie : photo de la voiture dans l'en-tête ; vue 3D du Studio sans saccades, route sans marches.
- [ ] Images des voitures : rendus du jeu (D-75) sur Profil, Setups, Classements.

---

## 0000000. 13 décembre : écran du jeu lu aux menus (D-65)

App de dev ouverte **avant** de lancer LMU, page Live ou overlay affiché (le pont REST ne tourne que si
quelqu'un écoute le flux live) :
- [x] Lancer LMU : **aucun plantage** au démarrage (rien n'est lu pendant la première minute). *(2026-12-13)*
- [x] Rester plus d'une minute au menu principal, puis lancer une séance et revenir au menu : aucun plantage. *(2026-12-13, qualif Barcelone)*
- [x] Quitter puis relancer LMU sans fermer l'app : aucun plantage au second démarrage. *(2026-12-13 : relancé à 16:04, menu puis Qatar en piste)*
- [ ] `logs/app.log` ou outils de dev : `rest.nav.data.screen` vaut `main_menu` au menu, `loading` pendant
  le chargement d'un circuit, `realtime` en piste ; `rest.game_state.data.game_phase` suit la séance
  (`GPHASE_GREEN`, `GPHASE_CHECKERED`…).

---

## 000000. 9 décembre : idées d'un utilisateur (stand à la voix, pneus par arrêt, abandons)

**Voix au stand fiabilisée** (relancer l'app de dev) :
- [ ] Après une relecture, le bip ne sonne qu'**après** la voix de l'ingénieur ; « oui » dit doucement ou vite est compris.
- [ ] Redire un ordre pendant que l'ingénieur répond encore : il répond quand même, juste après.
- [ ] « Change les pneus en medium » : si « non confirmé » revient, ouvrir `logs/app.log` et copier la ligne WARN « Menu des stands : … ».
- [ ] Une phrase ratée : la ligne `entendu « … »` du journal montre ce que la dictée a compris.

**Régie tablette, écran Stand** (« Autoriser l'écriture dans le jeu » actif, tablette connectée, en piste) :
- [ ] L'onglet Stand liste le menu du jeu ; « + » / « − » ou la liste changent la valeur dans le jeu, bandeau vert « Fait au stand ».
- [ ] Dire un ordre à la voix → il apparaît sur la tablette avec le compte à rebours ; « Valider » l'applique et l'ingénieur le dit à la radio.
- [ ] « Annuler » sur la tablette → « Ordre annulé » à la radio, rien ne change.
- [ ] Un réglage à la main pendant qu'un ordre vocal attend ne fait pas disparaître cet ordre.
- [ ] Écriture coupée dans l'app → tablette en lecture seule (message), aucun réglage possible.

**Réponse sans « ingénieur »** (mot déclencheur actif) : dis un ordre (« ingénieur, le plein »).
- [ ] Après la relecture, un bip retentit ; dire juste « oui » → « C'est noté au stand : … » et le menu change.
- [ ] « Ingénieur, oui » marche aussi ; « OK », « je confirme », « annule » aussi.
- [ ] Ne rien dire 6 s après le bip → plus d'écoute (la radio reprend), il faut redire « ingénieur ».
- [ ] La voix de l'ingénieur elle-même ne déclenche pas le oui.

**Préparation (2 min)**
- [ ] Hypercar (si possible une avec énergie virtuelle), **course** solo avec IA, 20-30 min, ravitaillement et pneus autorisés.
- [ ] Configuration : « Autoriser l'écriture dans le jeu » **activé**. L'ingénieur répète chaque ordre et n'écrit rien avant ton « oui » : sans risque.
- [ ] Vérifier aussi que « Relire l'ordre » **n'apparaît plus** dans Configuration › annonces de la radio.
- [ ] Ouvre le menu des stands du jeu (écran des réglages d'arrêt) à côté, pour voir ce qui change.

**1. Lire le menu réel (le plus important, à faire une fois)**
- [ ] Page Stratégie › étape 3 › bouton « Relire » : la liste du menu actuel s'affiche.
- [ ] Fais une capture de cette liste : je veux voir les **noms et valeurs** des lignes aileron, radiateur / grille, écopes de freins, ratio, et les lignes de pneus par roue (FL/FR/RL/RR).

**2. Pneus par côté et par roue (à la voix, en piste, avant d'entrer aux stands)**
- [ ] « Change les pneus du côté gauche » → l'ingénieur relit l'ordre → « oui ».
- [ ] Dans le menu du jeu : avant gauche + arrière gauche = pneus neufs, droite = aucun changement, ligne 4 pneus = « pneus mixtes ».
- [ ] Rentre au stand : **seulement deux pneus** changés (regarde l'animation et l'usure à la sortie).
- [ ] « Change l'avant droit » → une seule roue réglée.

**3. Réglages à crans (à la voix)**
- [ ] « Ajoute un cran d'aileron » → la valeur monte **d'un cran** dans le menu, et ça veut bien dire **plus d'appui**. ⚠️ Si c'est l'inverse, note-le.
- [ ] « Enlève deux crans d'aileron » → descend de 2.
- [ ] « Ferme la grille » → plus de cache sur le radiateur (pourcentage qui monte). Sinon, note-le.
- [ ] « Ouvre les écopes avant » → moins d'obturation à l'avant seulement. « Ouvre les écopes » → avant **et** arrière.
- [ ] « Mets le ratio conseillé » (après 2-3 tours en course) → ratio proche de celui annoncé par l'ingénieur. « Ratio 0.95 » → valeur la plus proche.
- [ ] Phrase combinée : « le plein et ajoute un cran d'aileron » → les deux réglages relus ensemble.

**4. Prochain arrêt de la stratégie**
- [ ] Page Stratégie : remplis la feuille (durée, tour, conso), choisis pour le 1er arrêt « Côté gauche » (ou bouton « Un côté par arrêt »).
- [ ] Ferme la page, va en piste, dis « prépare le prochain arrêt » (essaie aussi « applique la stratégie », « box comme prévu »).
- [ ] L'ingénieur dit « Arrêt 1 sur N de la stratégie » et le menu reçoit l'essence/énergie + le bon côté.
- [ ] Après l'arrêt, redis-le → c'est l'arrêt 2 qui est réglé.

**5. Abandon devant**
- [ ] En course avec IA, attends (ou provoque en accéléré) l'abandon d'une IA devant toi : « … abandonne : une place de gagnée ».
- [ ] Une IA **derrière** qui abandonne : rien n'est dit. Une IA d'une **autre classe** : rien n'est dit.
- [ ] Astuce : en solo, recharger une sauvegarde de course **ne doit pas** déclencher d'annonce.

**À me ramener** : la capture du menu (point 1), et pour chaque case ratée, la phrase dite + ce qui s'est passé (les journaux sont dans `logs/app.log`).

---

## 00000. Mardi 8 décembre : LMU V1.5 + US Track Pack 3 (Watkins Glen, Indianapolis)

À faire le jour de la sortie, dans l'ordre. Le pack contient Watkins Glen (tracés **GP** et
**court**) et Indianapolis (tracé **routier**). Ce qui a déjà été préparé : drapeaux, lever et
coucher du soleil, alias météo (cf. `SUIVI.md`, 2026-12-04).

**Avant de rouler**
- [ ] Mettre le jeu à jour en V1.5 et noter le numéro exact de version affiché.
- [ ] Lancer l'app de dev (`npm run tauri dev`), version installée fermée.
- [ ] L'app démarre sans erreur et l'import des sessions passe (`logs/app.log` sans erreur).

**1. Une session par tracé (3 au total : Watkins GP, Watkins court, Indianapolis)**

Essais libres solo, 3-4 tours propres chacun, télémétrie du jeu activée, page Live ouverte.
- [ ] La page Live reconnaît le circuit (nom, drapeau américain).
- [ ] La carte se dessine pendant le 1er tour et reste propre (pas de ligne droite à travers le circuit, stands à part).
- [ ] Secteurs S1/S2/S3 corrects sur la carte et dans les temps.
- [ ] L'ingénieur fait son accueil au circuit et répond à « essence » et « écart » sans erreur.
- [ ] Après la session : elle apparaît dans Sessions et Records, avec le bon tracé (le tracé court de Watkins **séparé** du GP).
- [ ] Coach IA : la session ne plante pas l'analyse (pas encore de guide vidéo ni de repères de freinage : normal).
- [ ] Télémétrie : le tour s'ouvre, courbes non plates, vue Studio OK.
- [ ] Plan de course : lever et coucher du soleil affichés pour les deux circuits.

**2. Fichiers à me ramener (pour finir l'intégration)**
- [ ] Les 3 fichiers XML de résultats (`UserData\Log\Results`) : j'en tire le `TrackVenue` et le `track_course` exacts.
- [ ] Les tracés appris par l'app : `%APPDATA%\com.cparfait.lmustatsviewer	racks\` (les nouveaux `.json` du jour).
- [ ] Les noms des dossiers de setups créés par le jeu : `UserData\player\Settings\` (ex. « WatkinsGlen » ? « Indianapolis » ?).
- [ ] Si une météo scénarisée a été utilisée : le nom du dossier du `.wet`.
- [ ] `logs/app.log` de la journée.

**3. Ce que je fais ensuite avec ces fichiers**
- `ohne_speed.ts` : `TRACK_MAP` (TrackVenue) et `COURSE_MAP` (tracé court ≠ GP, jamais la référence de l'autre), dès que la feuille OhneSpeed couvre les circuits.
- Tracés embarqués : `src-tauri/src/data/tracks/*.json` + `BUNDLED_TRACKS` dans `live.rs` (⚠️ à committer avec, sinon la compilation casse).
- Site : tracé ajouté à `COURSES` de `community/scripts/tracks-from-game.mts`, puis régénération (cf. `community/README.md`) et déploiement.
- `circuits.json` (liste `circuits` = noms exacts des dossiers de setups) et `FOLDER_ALIASES` de `forecast.ts`.
- Détection des virages sur les vrais tracés (test `maps.suite.ts`). Noms de virages : seulement si une carte officielle colle au tracé du jeu.

**4. Ce que la V1.5 peut casser**
- [ ] **Départ par catégorie** (nouveau) : course multiclasse avec IA, départ arrêté et lancé. L'app voit-elle le départ (feux, passage en course), les positions de classe, la fin du tour de formation ? Pas d'annonce « départ » en double ou absente.
- [ ] **Voix du directeur de course du jeu** (nouveau) : en course, elle annonce SC, pénalités… Noter les doublons avec notre ingénieur (voiture de sécurité, pénalités, limites de piste) et s'ils se coupent la parole. Décision à prendre : couper nos annonces quand la sienne est active ?
- [ ] **API locale du jeu (REST)** : page Live complète (pneus, essence, énergie, setup actif, dégâts), lecture du `garage/summary`, énergie automatique.
- [ ] **Mémoire partagée** : télémétrie live (vitesse, pédales, rapports) et overlays.
- [ ] **Fichiers de résultats** : une course multiclasse importée avec classes, tours, arrêts et pénalités corrects.
- [ ] **Partie en ligne** (si possible) : `game_mode` toujours reconnu en ligne, alors que les inscriptions passent par le nouveau RaceControl.gg.
- [ ] **Écran Daily Race** refait : rien côté app a priori, juste vérifier qu'une Daily est bien importée.
- [ ] Lire les notes de version officielles de la V1.5 et me signaler tout ce qui touche aux fichiers de résultats, à l'API REST ou à la mémoire partagée.

---

## 0000. Annonces en mode Auto (2026-12-03)

- [ ] Partie **hors ligne** : `session.game_mode` vaut 0 (sinon le profil « en ligne » serait pris à tort). Partie **en ligne** (client) : 2.
- [ ] Course hors ligne de plus d'une heure : pas de compte à rebours de fin, annonces de trafic aux stands présentes.
- [ ] Course hors ligne courte (≤ 1 h) : fin de course annoncée, pas de trafic aux stands.

---

## 000. Correctifs de l'audit de la 1.0.10 (2026-11-05)

Vérifiés par les tests et à la lecture du code, rien n'a roulé. À faire en premier.

**Risque de plantage**
- [ ] Lecture de `garage/summary` toutes les 5 s en piste : aucun plantage (actif par défaut).
- [ ] Setup modifié par l'assistant ou l'audit (lignes `Clé=Valeur` sans texte) : le jeu le charge, affiche la bonne valeur et réécrit le texte à l'enregistrement.
- [ ] Énergie automatique activée : lecture du menu à chaque tour sans saccade ni plantage ; régler l'énergie soi-même → l'app n'y touche plus.

**Micro**
- [ ] Installation neuve, annonces coupées : icône micro de Windows éteinte, pas de message au lancement.
- [ ] Annonces activées puis coupées : le micro s'ouvre puis se ferme.
- [ ] Micro choisi débranché : un seul message ; mot déclencheur sans modèle : message, puis actif après téléchargement.
- [ ] « Micro prêt » décoché : note vocale au bouton et « note pour ce virage » enregistrées. Micro branché après le lancement : pris en compte sous 15 s.
- [ ] Vérifier ce qu'écrit Vosk pour « l'ingénieur ».
- [ ] Annonces coupées puis relance : décider si Alt+C doit rester actif.

**Radio**
- [ ] Séance de week-end : accueil au circuit entendu dans la 1ʳᵉ minute. Sinon, lire `logs/app.log` : `accueil préparé`, puis `accueil transmis à la file radio`, et le bouton Radio de la page Live.
- [ ] En course, « à chaque tour » → un chrono à chaque tour, sauf « Juste l'essentiel ».
- [ ] Question des chronos coupée par une annonce → reposée plus tard.
- [ ] Choc : deux annonces de dégâts au plus ; une crevaison passe toujours.
- [ ] Seul en essais : pas de « meilleur temps » au bout du tour de sortie.
- [ ] Sauvegarder puis recharger une course : pas d'abandon annoncé ; vrai abandon : annoncé. Le format de la sauvegarde reste à confirmer.
- [ ] Allemand : « dreiundneunzig » compris.

**Tablette et écrans**
- [ ] Secteurs violets = meilleur de la classe sur la séance (seul en essais : vert et jaune réapparaissent). Si l'app démarre en cours de séance, du violet peut être faux au début.
- [ ] Carte : pas de ligne droite à travers le circuit, départ en bas, « nord en haut » suivi depuis l'app.
- [ ] Écran envoyé puis nouvelle tablette connectée 30 s plus tard : pas de bascule. En-tête collant en « Toutes », sur iPad aussi.
- [ ] Barre d'icônes des fournisseurs avec beaucoup de fournisseurs : retour à la ligne correct, en clair et en sombre.
- [ ] Visite guidée : l'étape Coach ouvre sa catégorie. Onglet Coach : pas de gel avec un long historique.
- [ ] Démarrage : durée acceptable avec le `quick_check`, surtout sur disque lent.

---

## 000. Idées du 2026-12-02 (toutes désactivées par défaut)

Vérifié par les tests, jamais en jeu ni à l'écran. Activer chaque option avant le test
(Config › Voix › Annonces pour l'ingénieur ; Préférences › Analyse : nouveautés pour la télémétrie).

**Stands**
- [ ] Relecture d'un ordre : « mets 40 litres » → l'ingénieur relit, rien n'est écrit ;
      « oui » → menu modifié ; « non » → annulé ; sans réponse 30 s ou au tour suivant → périmé.
- [ ] Pénalité dans le menu : prendre un drive-through → l'élément du menu est coché et
      l'annonce tombe une fois. Noter le nom exact de l'élément dans le menu LMU.
- [ ] Neutralisation : sous voiture de sécurité, stands ouverts → « rentre » ou « reste » une
      fois ; rien tant que les stands sont fermés. Noter les valeurs de `yellow_flag_state`.
- [ ] Entrée des stands : après 3 entrées sur un circuit, rappel dans le tour de rentrée
      avant la ligne ; rien sur un circuit neuf.

**Course**
- [ ] Essence avant l'énergie : voiture à énergie virtuelle, essence courte → annonce après
      2 tours, une seule fois par relais.
- [ ] Voiture arrêtée devant : une IA immobile en piste → annonce avant d'arriver dessus,
      pas d'annonce pour une voiture aux stands ni derrière soi.
- [ ] Limites de piste : compteur qui avance plus vite que la course → une alerte.
- [ ] Points réguliers : « l'essence tous les 3 tours » → point tous les 3 tours ; « arrête
      les points » → plus rien.

**Voix préparée**
- [ ] « Préparer la voix » relancé une fois : seules les nouvelles phrases sont générées,
      et les 7 nouvelles annonces sortent avec la voix préparée.

**Télémétrie**
- [ ] Bulle par virage : tour + référence, clic sur un virage → carte « Ton ingénieur »,
      chiffres cohérents avec les courbes ; virage gagné → pas de conseil.
- [ ] Voies châssis et pneus : deux graphes en bas, valeurs de hauteur plausibles en mm,
      référence en pointillés ; vieux fichier sans `RideHeights` → seul le graphe pneus.

---
## 000. Idées du 2026-11-24 (toutes désactivées par défaut)

Vérifié par les tests (TS et Rust), jamais en jeu. Activer chaque option avant le test.

**Lecture du jeu**
- [ ] Pénalités en attente (Voix › Annonces › Pénalités détaillées › flux du jeu) : en
      séance, prendre un drive-through → l'ingénieur nomme le bon type même sans message
      du jeu. Vérifier qu'aucun plantage de LMU n'arrive au chargement (le websocket
      `6398` n'est ouvert qu'après `sessionInfo`). Noter le sens réel de `TIME`.
- [ ] Relais pilote (Annonces › Relais pilote) : en endurance à deux, au changement de
      pilote, l'annonce tombe une fois ; `steam_id` non vide dans une capture Live.

**Coach**
- [ ] Conditions de la référence (Config › Coach) : rouler avec 30 L de plus que la
      référence → phrase « conditions plus dures… » au 1ᵉʳ tour bouclé, une seule fois.
- [ ] Silences du coach : rester derrière une voiture 2 tours → « pas encore de
      référence : trafic » ; rien de plus ensuite.
- [ ] Tours suspects : avec l'option, un tour avec limites de piste ne remplace pas la réf.
- [ ] Bips de freinage : réf présente → 3 bips puis un aigu au freinage, pas de bips aux
      stands ; bip d'angle mort quand une voiture arrive à côté.

**Écrans**
- [ ] Overlay Météo : option « Prévision » → 4 points à venir, rien si la prévision ne
      colle pas à l'air mesuré.
- [ ] Assistant setup : gravité « forte » écrit 2 crans ; verdict « Réglé, mais un autre
      problème » affiche le conseil.
- [ ] Stratégie : tour de formation « Compté » ajoute un tour au 1ᵉʳ relais.

---

## 00. Annonces de course 2026-10-18 (branche `feat/radio-parity`)

Rien de cette section n'a encore roulé : tout a été vérifié par les tests (TS et
Rust) et par une capture synthétique rejouée, pas dans le jeu.

**Lecture du jeu**
- [ ] Page Live : aucun voyant « Données LMU » orange en séance normale (sinon, noter
      la version du jeu : disposition de `LMU_Data` changée).
- [ ] Zone « Rules » lue : en course, ouvrir Configuration › Maintenance › Capture,
      enregistrer 30 s, rejouer → la page Live se rejoue (voyant « Rejeu »).
- [ ] Centre de messages : une coupure sanctionnée → « Stop and go reçu : coupure de
      piste » (ou drive-through) au lieu de « Pénalité reçue » ; « Pénalité purgée » à
      la sortie du stop & go. **Vérifier si le jeu traduit ces messages** quand son
      interface est en français (les textes reconnus sont ceux du jeu en anglais).
- [ ] Limites de piste : « 1 sur 4 », … puis « la prochaine coûte une pénalité ».
- [ ] Mauvais sens (faire demi-tour en essais) → « Mauvais sens ! ».
- [ ] Course de nuit : « Phares obligatoires » à l'heure dite par le jeu.

**Neutralisations**
- [ ] Départ lancé avec formation : « Tu pars de la place N, colonne … » puis
      « Suis X » ; « Recolle à X » si on traîne ; « Laisse passer X » si on double.
- [ ] Full course yellow / voiture de sécurité : « Voiture de sécurité en piste »,
      « Stands fermés / ouverts », « elle rentre ce tour », « Relance ».
- [ ] Course en ligne : la zone « Rules » est-elle remplie (participants) ? Sinon,
      seules la voiture de sécurité et la relance sont annoncées.

**Stands**
- [ ] **Au garage et en pause** : ouvrir la page Stratégie, dire « programme du stand », ouvrir les panneaux de
      l'Atelier setup → le jeu ne plante pas, le message dit « seulement en piste » ; en piste, « Relire » affiche le menu.
- [ ] Écritures activées : « plein jusqu'à la fin », « ajoute 20 litres », « énergie à
      85 », « change les quatre pneus », « pneus avant », « mets des pneus pluie »,
      « répare tout », « purge la pénalité », « programme du stand » → le menu du jeu
      change et la radio confirme. Écritures coupées → la radio le dit, rien ne change.
- [ ] Les libellés du menu varient selon la voiture (Hypercar, LMP2, GT3) : tester
      les trois.
- [ ] Endurance avec équipier : « box occupé : X est dedans » quand il est au box.
- [ ] Sortie des stands avec trafic → « Trafic à la sortie des stands ».

**Pneus, fin de course, choc**
- [ ] Perte de pression (crevaison lente) → annoncée sans fausse alerte en virage.
- [ ] Fenêtre de pression renseignée → bilan après 2 tours, une fois par relais.
- [ ] Sortie dans l'herbe → « Pneus sales » ; gros blocage → « possible plat ».
- [ ] Choc avec arrêt → « Tu vas bien ? », puis « on repart » en roulant.
- [ ] Derniers tours avec un rival proche → « attaque » / « défends » (une fois).

**Son, volant, coach**
- [ ] Sortie audio choisie : la radio sort sur le casque, le jeu sur les enceintes.
- [ ] Son du jeu baissé pendant la radio et pendant le push-to-talk, rendu après ;
      **tuer l'app pendant une annonce** puis la relancer → le jeu retrouve son volume.
- [ ] Boutons du volant : sourdine, répète, statut, volume ±, spotter, accusé du box.
- [ ] Note vocale : bouton maintenu → « Note enregistrée pour le virage N » ; au tour
      suivant elle est rejouée ~3 s avant le virage.
- [ ] Coach sur Spa / Monza : « Virage 1, La Source » au lieu du numéro du coach.
- [ ] Piper sous forte charge (OBS en encodage CPU) : spotter et alertes sans retard.
- [ ] Mode cohabitation avec un autre ingénieur radio lancé : plus de spotter ni
      d'annonces en doublon ; stratégie et météo toujours là.

**Sécurité de l'app (build de release)**
- [ ] CSP (`tauri.conf.json`) : sur une version **installée**, toutes les pages
      s'affichent, la voix marche, le classement communautaire et ohne_speed se
      chargent. En cas de souci : remettre `"csp": null` et le signaler.
      *2026-10-18 — test de fumée sur un build compilé (`tauri build --debug
      --no-bundle`, CSP de prod, `http://tauri.localhost`) : aucune violation CSP ;
      toutes les pages s'affichent (télémétrie 2D/3D comprise), classement
      communautaire et ohne_speed chargés, réglages Annonces / Son / Parler, rapport
      de bug, capture et rejeu, widget Radio (aussi par adresse) OK. Reste à
      vérifier : version **installée**, voix (Piper et IA) et voyants de la page Live
      en jeu.*

---

## 0. Pistes du 2026-10-17 (branche `feat/veille-pistes`, options à activer)

- [ ] `/overlays` › Widgets par adresse : activer, ouvrir une adresse dans un navigateur
      pendant une séance → le widget bouge en direct ; dans OpenKneeboard (onglet Web
      Dashboard) le panneau prend la taille du widget ; dans OBS (source Navigateur) le
      fond est **transparent**.
- [ ] Configuration › Préférences › Analyse : bips de record (1 bip après un record perso,
      2 si meilleur tour de la classe en séance) ; aucun bip après un tour avec limites de
      piste ou passage aux stands.
- [ ] Repère de revue : bouton du volant assigné **et** push-to-talk toujours fonctionnel ;
      le repère apparaît dans Séances › détail › Incidents.
- [ ] Live › Classement › Briefing (Configuration › Communauté) : le bon tracé et la bonne
      classe sont reconnus (titre de l'encart) sur 3 circuits différents.
- [ ] Configuration › Outils & diagnostic : « Plein écran exclusif » / « Sans bordure »
      correspondent bien au réglage du jeu ; un outil ajouté se lance au démarrage de LMU.
- [ ] Séance en ligne réindexée : badge « Comparable » avec le nom du serveur.

## 1. Au garage (essais, voitures IA en piste)

- [ ] Page Live : point « API du jeu » **vert** ; l'infobulle indique les sources.
- [ ] Carte Live **complète dès l'ouverture**, voie des stands dessinée, sans corde.
- [ ] Carte : tracé **plus large que haut**, ligne de départ en bas ; même
      orientation sur l'overlay Track Map et sur la carte de télémétrie.
      Réglage « Cartes : nord en haut » (Configuration › options Live) → retour
      à l'ancienne orientation.
- [ ] Voitures colorées **par classe** sur la carte Live.
- [ ] Petits points gris le long de la voie des stands (emplacements lus dans le
      jeu) : noter **à quoi ils correspondent** (box d'arrêt ? garages ?) — deux
      séries existent (types 2-53 et 106-159), leur rôle n'est pas confirmé.
- [ ] **Road Atlanta** : numéros de virages affichés (1-9, 10A, 10B, 11, 12) →
      vérifier **chaque numéro contre la carte officielle du circuit**. Un seul
      numéro mal placé = à signaler (la table sera retirée).
- [ ] Long Beach : **aucun** numéro affiché (9 virages détectés pour 11 officiels)
      → comportement attendu. Idem sur tout circuit sans fiche (Le Mans, Fuji,
      Portimão, Paul Ricard).
- [ ] Autres circuits avec fiche (Spa, Monza, COTA, Silverstone, Lusail, Sebring,
      Interlagos, Imola, Bahreïn, Barcelone, Laguna Seca, Daytona) : noter si les
      numéros s'affichent et s'ils sont justes.
- [ ] Écran « Réparations et ravitaillement » : sélectionner **carburant + pneus**
      → noter la durée d'arrêt affichée par le jeu (`pitStopLength`).

## 2. Régie tablette

- [ ] Configuration › Régie tablette → activer : **alerte du pare-feu Windows** →
      autoriser sur le réseau privé.
- [ ] Sur la tablette : scanner le QR code (ou taper l'adresse), saisir le code
      → la page s'ouvre.
- [ ] Les 5 onglets avec des données réelles : Classement, Ingénieur (carburant,
      énergie, plaquettes, pneus), Carte, Duel, TV.
- [ ] Code faux 5 fois → message « trop d'essais » ; le bon code marche après 1 min.
- [ ] Désactiver la régie → la tablette affiche « connexion perdue ».
- [ ] Redémarrer l'app avec la régie activée → elle se relance (nouveau code).
- [ ] **Écran allumé** (téléphone Android et iPhone/iPad, page en HTTP) : laisser la
      régie ouverte 5 min sans toucher → l'écran ne s'éteint pas (repli vidéo muette ;
      réglage « Garder l'écran allumé » coupé → il s'éteint comme avant).
- [ ] Plein écran sur Android → l'orientation reste bloquée en tournant l'appareil
      (réglage « Bloquer l'orientation » coupé → elle suit l'appareil).
- [ ] iPhone : bouton plein écran → message « Partager › Sur l'écran d'accueil » ;
      ajout à l'écran d'accueil → icône LMU SV, ouverture sans barre, pas de nouveau
      code tant que la régie tourne.
- [ ] Téléphone en hauteur : onglets en bas, classement sans défilement en largeur,
      balayage gauche/droite ; couché : une seule barre en haut.
- [ ] Écran **Pédales** en roulant : barres et trace fluides sur le Wi-Fi (pas de
      saccade), rapport / régime / volant justes, TC / ABS / répartition comme en jeu.
- [ ] Écran **Drapeaux** : vert, jaune / FCY, voiture de sécurité, drapeau bleu,
      damier ; « Stands fermés / ouverts » pendant une neutralisation ; limiteur et
      vitesse des stands ; menu des stands identique à celui du jeu.
- [ ] Écran **Pneus** : températures, pressions et usure cohérentes avec la page Live.
- [ ] Réglages › Écrans affichés : en masquer plusieurs → onglets et balayage suivent.

## 3. En piste (premiers tours)

- [ ] Voiture **sans** énergie virtuelle : conso « jeu » au 1er tour, puis
      « mesurée » (infobulle du point « API du jeu »).
- [ ] Carte : surcouche **Vitesse** après un tour complet ; **Écart** après un
      2ᵉ tour (vert = gagné, rouge = perdu face au meilleur tour).
- [ ] Carte : surcouche **Duel** → cliquer une voiture proche : zones vertes /
      rouges cohérentes avec qui va plus vite (mini-secteurs de ~350 m).
- [ ] Repères de secteurs S1 / S2 / S3 au bon endroit.
- [ ] **Plaquettes** : alerte à 25 % puis 10 % (long relais) ; question vocale
      « plaquettes ? » → pourcentages avant / arrière + « tiendront / à changer ».
- [ ] Dégâts (petit choc) : « suspension touchée, avant gauche… », dégâts aéro.

## 4. Notation des annonces (radio)

- [ ] Juste après une annonce, dire « inutile » → réponse « Noté : Inutile ».
- [ ] Idem « utile », « trop tard », « faux » (et dans une autre langue si utilisée).
- [ ] Sans annonce récente (> 2 min) → « Rien à noter ».
- [ ] Bouton **Radio** (page Live) → liste des annonces de la séance, notes
      modifiables, cumul par type ; après 3 « inutile » sur un même type, il
      est marqué « plus rare » et revient moins souvent en piste.
- [ ] Une annonce de sécurité (drapeau, dégâts, box) reste dite même notée « inutile ».

## 5. Course (avec tour de formation)

- [ ] Pendant la formation : durée de course connue (`rest_used.sessionEnd` =
      « game », temps restant affiché avant le vert).
- [ ] Arrêt **réel** avec carburant + pneus : perte au stand mesurée, temps de
      voie enregistré ; à l'arrêt suivant, « où je ressors ? » suit le menu choisi.
- [ ] Météo variable : chance de pluie **≠ 0** dans la prévision du jeu, annonce
      « pluie dans … ».

## 6. Fonctions du jour encore jamais testées en jeu

- [ ] Carte des incidents / temps forts (㉘ ㉝) : seuils d'impact et surfaces
      (contact, sortie, limites de piste) cohérents.
- [ ] Écritures dans le jeu (⑲ ㉞, **opt-in**, désactivées par défaut) : réglage
      du menu des stands depuis la page Stratégie ; énergie automatique.
      Jamais testées contre le vrai jeu — à faire avec une sauvegarde.
- [ ] Assistant setup (㉕) : fiche setup à l'écran (nécessite l'app Tauri).
- [ ] Voix : double lecture `ptt_end_dual` + secours strict, si possible avec
      du bruit (moteur, casque ouvert).
- [ ] Voix en ligne : « Préparer la voix » avec une vraie clé, puis 10 min de
      roulage (annonces préparées sans latence).
- [ ] Piper sous forte charge CPU (et avec un encodage OBS en CPU).

# D-72 — Replays du jeu pilotés depuis l'app (2026-12-13)

**Contexte.** Demande de Cris : « finalise la fonction de replay, il faut quelque chose de top ».
Les « replays » déjà présents dans l'app sont nos propres captures de la mémoire partagée
(`shm_replay_*`). Celle-ci est nouvelle : il s'agit des replays `.Vcr` enregistrés par le jeu. Elle
s'appelle donc « Replays du jeu ».

**Relevés sur LMU 1.5 (API locale 127.0.0.1:6397, 2026-12-13).**

- `GET /rest/watch/replays` : `id`, `replayName`, `size`, `timestamp` (début), `metadata.session`.
  Pas de durée, pas de « replay en cours ».
- `GET /rest/watch/play/{id}` répond tout de suite. Le replay est prêt environ 35 s plus tard
  (`replay/isActive` passe à `true`).
- `PUT watch/replaytime/{s}` saute au temps `s`, borné à la fin du replay. Ce temps est le même
  que l'`et` du fichier de résultats : contact à 26,2 s des deux côtés.
- `PUT watch/focus/{slot}` suit une voiture. Le `slot` est le numéro entre parenthèses des
  incidents du fichier de résultats.
- `PUT watch/replayCommand/VCRCOMMAND_*` contrôle la lecture. `POST replay/CameraController/setCamera`
  change de caméra (`Driving`, `Onboard`, `Trackside`, direction ±1). Les `PUT` exigent
  `Content-Length: 0`.
- Pendant la lecture, `navigation/state.settingMode` vaut `SETTING_REPLAY_PLAYBACK`.
  `GetGameState.isReplayActive` reste `false` : ce champ n'est pas fiable. `watch/standings` et
  `sessionInfo` restent figés au début du replay.
- Le `.Vcr` est écrit à la fin de la séance, à la même seconde que le fichier de résultats.

**Décision.**

- **Module** `commands/game_replay.rs` :
  - l'inventaire vient du dossier du jeu (`Custom Replay Folder` de `Settings.JSON`, sinon
    `UserData\Replays`), complété par la liste du jeu (identifiants de lecture) quand il répond ;
  - les réglages « Record Replays », « Save All Replay Sessions » et « Number Track Replays » sont
    relus ;
  - les `_vcr*.tmp` laissés par un plantage sont signalés.
- **Lien séance** : le replay est lié à la séance dont le fichier de résultats a la même date,
  à ±120 s près, avec le même type de séance ; la plus proche l'emporte.
- **Garde-fous** :
  - jamais en roulant (`player_driving`) ;
  - les commandes de régie ne passent que si un replay est à l'écran ;
  - liste fermée de commandes et de caméras ;
  - la suppression envoie à la Corbeille, et seulement les `.Vcr` / `_vcr*.tmp` du dossier des
    replays, par nom simple.
- **Replay à l'écran** (`lmu_rest::replay_playback`) :
  - la trame live est marquée `game_replay` et figée (`paused`), donc l'ingénieur, le spotter et le
    pont REST se taisent ;
  - les relevés de séance (tours, arrêts, setup roulé) sont suspendus.
- **Interface** :
  - page `/replays` (lien depuis Sessions) : inventaire, place prise, séance liée, Regarder,
    Corbeille avec confirmation ;
  - bandeau « Replay du jeu disponible » en tête de séance ;
  - bouton clap sur chaque incident : il ouvre le replay si besoin, saute 5 s avant et suit le
    pilote (nom dans `watch/standings`, sinon le numéro de l'incident) ;
  - régie flottante (`ReplayDock`) pendant la lecture : vitesses, caméras, voiture suivie,
    contacts relevés par le jeu.

**Essai réel (2026-12-13, soir).**

- `play/2` (« Watkins Glen International R1 1 » dans la liste) a ouvert « Paul Ricard - ELMS Q1 2 », l'entrée n° 4. La correspondance entre `id` et replay n'est donc pas sûre.
- Un second `play` pendant un replay est ignoré.
- `isActive` peut répondre `true` alors que `gameState` est encore `GSTATE_INIT`. Le replay est vraiment prêt quand `isActive` vaut `true` et que l'état a quitté `GSTATE_INIT`, environ 6 s après la demande.
- Conséquences dans l'app :
  - pas d'ouverture si un replay est déjà à l'écran (`replay_open`) ;
  - après le chargement, le circuit et la séance de `sessionInfo` sont comparés au replay demandé. S'ils diffèrent (`wrong_replay`), l'app ne saute ni ne suit aucune voiture.

**Essais suivants (même soir).**

- `play/0` a ouvert une course à Watkins Glen (37 voitures) et `play/6` Barcelona Q1 2 (17 voitures) : l'`id` de la liste est le bon.
- `play/5` (Lusail Q1 1, seul replay sur 187 dont `metadata` est nul) répond 500 et ne charge rien. L'app grise « Regarder » pour ces replays (`game_playable`) et traduit un 500 en `unplayable`.
- Le cas `play/2` → Paul Ricard n'a pas été reproduit. La vérification circuit + séance reste en place.

**Plantage (20 h 41).**

- Sur un replay ouvert depuis `play/6`, `getCameraInfo` renvoyait `{"cameraName":"","currentCameraGroup":"Driving"}`, la vue cockpit d'ouverture.
- `setCamera` (`Onboard`) n'a pas répondu, et le jeu s'est fermé : « [ELS] Fatal Error 11 » dans `trace_…18_05_04-43.txt`, rapport envoyé à bugsplat.
- Depuis une caméra TV nommée (`TRACKING003`), `setCamera` marchait.
- Conséquences dans l'app :
  - `game_replay_camera` refuse le changement tant que `cameraName` est vide (`camera_unsafe`) ;
  - pas de passage automatique en caméras TV à l'ouverture (demande de Cris), tant qu'un appel sûr n'est pas trouvé.

**Limites connues.**

- Plusieurs séances au même circuit avec le même plateau (R1 1, R1 2, R1 3) ne se distinguent pas par l'API : la vérification ne peut pas les séparer.

- Le jeu ne dit pas quel replay est à l'écran : l'app retient celui qu'elle a ouvert.
- L'heure de lecture ne s'affiche que si la mémoire partagée la suit.
- Pas de bouton ±10 s : il faudrait cette heure.
- Quitter le replay depuis l'app n'est pas testé.

**Contenu du `.Vcr` (2026-12-16).** Demande de Cris : retrouver le classement et la voiture quand le
fichier de résultats n'existe plus.

- **Nom du fichier** : le jeu y écrit les accents en octets (« +~c3+~b3 » pour « ó »), mais sa liste
  donne le vrai nom. `decode_name` s'applique aux deux, sinon le replay n'est jamais lançable.
- **Pied de fichier** (position à `IRSR` + 8) : une fiche par voiture, avec pilote, `.VEH`, équipe et
  numéro. Le `.VEH` est celui du fichier de résultats ; il donne la voiture et la classe par les
  séances déjà lues, par une autre livrée (même numéro, saison et équipe), ou par le catalogue du jeu.
- **Événement 48** : ordre courant des voitures. Le dernier est l'ordre final, contrôlé contre 34
  fichiers de résultats (course et qualification). Il est à moins de 1 Mo de la fin : seule la fin est lue.
- **Pas affiché** : la place dans la classe et l'état d'arrivée (absents), la position en essais
  (les pilotes partis sortent du classement).
- **Garde-fou** : aucun fichier lu quand le joueur est en piste.
- **Limite** : format non documenté ; un format inconnu laisse simplement des tirets.

**Changer de replay (2026-12-16).** Demande de Cris : un clic ne doit pas rester sans effet quand un
replay est déjà ouvert.

- `POST /navigation/action/NAV_TO_MAIN_MENU` quitte le replay ; menu principal de retour en 3 à 6 s,
  puis `play/{id}` fonctionne (4 changements réels réussis, environ 30 s chacun).
- **Garde-fou** : dans une séance, cette commande l'abandonnerait. `navigation/state` est relu juste
  avant ; rien n'est envoyé si ce n'est pas un replay, ou si un chargement est en cours.
- **Quel replay est à l'écran** : pilotes de `watch/standings` comparés au pied du `.Vcr` (94 % pour
  le bon, 6 % pour le suivant). Même plateau dans deux replays, ou fichier illisible : le dernier
  ouvert par l'app décide, sinon le bon replay est rouvert.
- Pendant un chargement, `settingMode` quitte un instant `SETTING_REPLAY_PLAYBACK` : ce n'est pas la
  fin du replay.
- Remplace « pas d'ouverture si un replay est déjà à l'écran » et « quitter n'est pas testé ».

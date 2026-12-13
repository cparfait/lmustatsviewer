# D-65 — Écran du jeu lu aux menus : `navigation/state` seule, une minute après le lancement (2026-12-13)

l'état réel du jeu avant d'aller plus loin — catalogue, tracés hors séance).

Contexte : jusqu'ici le pont REST (`lmu_rest.rs`) ne parlait au jeu **qu'en séance chargée**, après deux
plantages relevés le 2026-10-16 (requête `garage/*` pendant `Game::Setup`, vers 15 s après le lancement ;
écrans d'interface). L'état « en piste / au garage / menus » est déduit de la mémoire partagée seulement.
route que l'interface web du jeu interroge elle-même pour son écran de chargement.

1. **Deux routes ajoutées, en lecture seule** :
   - `GET /navigation/state` → écran (`NAV_MAIN_MENU`, `NAV_EVENT*`, `NAV_REALTIME`…), séance de
     l'interface, chargement en cours et son avancement, scène chargée. Classée en `GameScreen`
     (`loading`, `main_menu`, `event`, `realtime`, `other_menu`, `unknown`).
   - `GET /rest/sessions/GetGameState` → `gamePhase`, `inMonitor`, `inControlOfVehicle`,
     `raceFinished`, `MultiStintState`. **En séance seulement**, même régime que `sessions/weather`.
2. **Aux menus, `navigation/state` est la seule route interrogée**, toutes les 5 s, et **pas avant une
   minute** après l'apparition du processus `Le Mans Ultimate.exe`. Un nouveau PID (relancement du jeu,
   app restée ouverte) remet ce délai à zéro ; un jeu déjà lancé quand l'app démarre l'attend aussi.
3. **Chargement annoncé par le jeu** (`loading` vrai, valeur fraîche) : plus rien d'autre que
   `navigation/state` et `sessionInfo` tant qu'il n'a pas fini. Garde **en plus** des règles existantes
   (`route_allowed`, `PlayerSpot`) : rien n'est assoupli.
4. Les valeurs sont exposées au front (`LmuRestLive.nav`, `LmuRestLive.game_state`) **sans usage visible
   pour l'instant** : elles servent de base aux lectures hors séance à venir (catalogue du jeu, tracés de
   tous les circuits), qui demanderont leur propre validation en jeu.
   tolérante, une réponse sans écran ni drapeau lisible est « vide ».

À valider en jeu (`VALIDATION-EN-JEU.md`) : lancer LMU avec l'app ouverte, rester une minute au menu,
lancer une séance, revenir au menu, relancer le jeu — aucun plantage, écran et chargement cohérents.

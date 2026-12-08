# Analyse du jeu LMU installé — 2026-12-07

Cible : `D:\SteamLibrary\steamapps\common\Le Mans Ultimate\` (Core `Version.txt` = 1.4200,
`Le Mans Ultimate.exe` du 06/10/2026, `Bin\UI.zip` du 01/10/2026).
Méthode : lecture des fichiers livrés (manifestes, bundle UI, chaînes de l'exécutable,
en-têtes du SDK). Jeu **non lancé** pendant l'analyse : rien n'a été observé à l'exécution.

## 1. Ce qu'on peut lire et ce qu'on ne peut pas

| Source | État | Contenu utile |
|---|---|---|
| `Installed\Vehicles\*\*.mas`, `Installed\Locations\*\*.mas`, `Core\*.mas` | **Chiffrés** (pas d'en-tête MAS en clair) | Physique (`.hdv`, `.tbc`, moteur), géométrie, AIW… **Non exploité** : casser le chiffrement de Studio 397 est exclu. |
| `*.mft` (manifestes) | Texte clair | Nom du composant, version installée (ex. `Porsche_963_2023` 1.57, `Spa_2023` 1.31), **liste des layouts** par circuit (`layoutSpa`, `layoutSpaELMS`, `layoutSpaEnd`). |
| `Bin\UI.zip` (1,2 Go, 4470 fichiers) | Zip en clair | UI du jeu (React, bundle `start\assets\app-*.js` **non minifié**), overlays broadcast (AngularJS, `overlays\src\typedefs.js` documenté), Swagger UI. |
| `Le Mans Ultimate.exe` | Chaînes | 175 routes `/rest/...` (inventaire complet ci-dessous). |
| `Support\SharedMemoryInterface\*.hpp` | SDK officiel | Mémoire partagée `LMU_Data` — **déjà utilisée** par l'app (`shm.rs`, `live.rs`). |
| `UserData\Telemetry\*.duckdb`, `UserData\player\Settings\…\*.svm`, `Log\Results\*.xml` | Clair | Déjà exploités par l'app. |

## 2. Découverte principale : le jeu publie sa propre spec OpenAPI

`swagger\swagger-initializer.js` pointe sur **`http://localhost:6397/swagger-schema.json`**,
et la page `http://localhost:6397/swagger/index.html` est livrée. Quand le jeu tourne, il sert
donc le **schéma complet** (routes + types de réponse). C'est la source la plus fiable possible
pour coller au jeu : à capturer une fois jeu lancé, et à re-capturer à chaque mise à jour.

À faire (jeu lancé) :

```powershell
Invoke-WebRequest http://localhost:6397/swagger-schema.json -OutFile "lmu-swagger-1.4200.json"
```

## 3. Routes REST pas encore exploitées par l'app, à fort intérêt

L'app lit aujourd'hui : `garage/getVehicleCondition`, `garage/UIScreen/RepairAndRefuel`,
`watch/sessionInfo`, `sessions/weather`, `garage/getPlayerGarageData`, `watch/trackmap`,
`garage/summary`, `watch/standings`, `strategy/usage`, `sessions`, `chat/`, `PitMenu/*`.

| Route (GET) | Ce que l'UI du jeu en lit | Intérêt pour l'app |
|---|---|---|
| `/rest/race/car` · `/rest/sessions/getAllVehicles` | `id`, `name`, `manufacturer`, `model`, `engine`, `classes[]`, `number`, `liveryName`, `vehFile`, `fullPathTree`, `isOwned`, `dlcAppID`, `subItems` | **Catalogue officiel des voitures** (marque, moteur, classe, année) au lieu de tables maison. |
| `/start/images/cars/FrontLarge/<veh>_frontAngle.webp` (⚠ pas `/rest/race/car/{id}/image`, qui répond 404 — cf. §6 bis) | Rendus officiels | **Vraies images de voitures** en complément de `public/cars/` — fait (`lmu_car_images.rs`). Usage local uniquement, cache sur le PC, **jamais embarquées** dans l'installeur (copyright). |
| `/rest/race/track` · `/rest/sessions/getTracksAll` | `properTrackName`, `trackName`, `layoutName`, `sceneDesc`, `location`, `countryCode`, **`trackLength`**, **`corners`**, `openingYear`, `officialEvent`, `isOwned` | Longueur et nombre de virages **officiels** par layout ; nom propre et pays. |
| `/rest/race/track/{id}/trackmap` | Tracé | Tracé hors séance (aujourd'hui `watch/trackmap` seulement en séance). |
| `/rest/sessions/TireInventory` | `maxAvailableTires`, `newTires` | **Allocation de pneus** de l'épreuve → stratégie / plan de course. |
| `/rest/garage/tireinfo` | objet + `unitSystem` (charges en N, pressions en kPa) | Infos pneus du garage (à préciser via le schéma Swagger). |
| `/rest/garage/brakeinfo` | infos freins | Associé aux réglages `VM_BRAKE_BALANCE`, `VM_BRAKE_MIGRATION`, `VM_BRAKE_PRESSURE`, `VM_BRAKE_DUCTS(_REAR)`, `VM_ANTILOCKBRAKESYSTEMMAP`. |
| `/rest/garage/UIScreen/TireManagement`, `CarSetupOverview`, `PitCarReview`, `DriverHandOffStintStart` | écrans du garage | Données « telles que le jeu les affiche ». |
| `/rest/strategy/overall` | `[[teamName, pitstops], …]` | Nombre d'arrêts par équipe. |
| `/rest/strategy/pitstop-estimate` | (pas utilisé par l'UI) | Estimation de durée d'arrêt — à comparer avec `racePlan/stopTime.ts`. |
| `/rest/watch/standings/history` | historique des classements | Graphe de positions sans reconstruire nous-mêmes. |
| `/rest/sessions/opponents`, `/rest/race/series`, `/rest/sessions/getTracksInSeries` | séries / adversaires | Contexte d'épreuve. |
| `/rest/watch/getIncidentsList/{minTimeBetweenContacts}` | incidents de la séance | Bilan d'incidents en fin de séance. |

Les routes **en écriture** (`garage/drive`, `garage/PitStrategy/ApplyEntirePitStrategy`,
`navigation/action/*`, `sessions/SaveLoad/*`, `options/*`…) existent mais ne sont pas à
utiliser hors besoin explicite (la règle « GET uniquement » de `lmu_rest.rs` reste valable).

## 4. Inventaire complet des routes (chaînes de l'exécutable)

`chat/` · `cancelSteamAuth` ·
**garage** : `/`, `PitMenu/loadPitMenu`, `PitMenu/receivePitMenu`, `PitStrategy/ApplyEntirePitStrategy`, `SetCurrentVehicle`, `SetPreviewSaveFile`, `UIScreen/{CarSetupOverview,CoopOverview,DriverHandOffStintEnd,DriverHandOffStintStart,PitCarReview,RepairAndRefuel,SessionSetup,TireManagement}`, `brakeinfo`, `drive`, `getPlayerGarageData`, `getVehicleCondition`, `isRefreshInProgress`, `refreshSetups`, `setup`, `setup/compare`, `setup/default`, `setup/notes`, `showOnlyRelevantSetups`, `summary`, `tireinfo`, `toRaceMenu` ·
**hud** : `/`, `toggle/{component}`, `toggleAllComponents/{visible}` ·
**liveryeditor / materialeditor** : édition de livrées ·
**multiplayer** : `cancelJoinRequest`, `exitVehicle`, `join`, `join/state`, `steam/status`, `takeControlOfVehicle`, `teams` ·
**navigation** (via l'UI) : `state`, `GetLoadingScreen`, `action/NAV_*`, `sendToLog` ·
**options** : réglages vidéo/son/contrôles (`settings`, `liveInputs`, `getLanguage`, …) ·
**profile** : `/`, `firstRun`, `eacActive`, `inDevMode`, `profileInfo/getProfileInfo`, … ·
**race** : `car`, `car/{id}/image`, `getAllowedToStartRacing`, `series`, `startRace`, `track`, `track/{id}/trackmap` ·
**replay** : `CameraController/*`, `isActive`, `toggleactive` ·
**sessions** : `/`, `Championship/*`, `Coop/setCoopDriverID`, `FFtoRaceEnd`, `GetGameState`, `GetSessionsInfoForEvent`, `MultiStintRace/*`, `SaveLoad/*`, `SessionPresets/*`, `TireInventory`, `ai/{TakeDriverControl,forcePlayerVehAiPit,SkipToMyNextStint}`, `amount`, `getAllAvailableVehicles`, `getAllVehicles`, `getTracksAll`, `getTracksInSeries`, `opponents`, `opponents/all`, `opponents/filter`, `restartStintAvailable`, `resumePitStop`, `settings`, `weather`, `weather/{session}/{node}/{setting}`, `weather/{session}/{preset}`, `{session}/sessions`, … ·
**strategy** : `overall`, `pitstop-estimate`, `usage` ·
**watch** : `focus*`, `getBookmarkedTimestamps`, `getIncidentsList/{min}`, `play/{id}`, `replay/*`, `replayCommand/{cmd}`, `replays`, `replaytime/{t}`, `sessionInfo`, `standings`, `standings/history`, `trackmap`.

## 5. Autres éléments utiles

- **Types documentés** (`overlays\src\typedefs.js`) : `Driver` (≈ 55 champs : `estimatedLapTime`, `fuelFraction`, `pitState`, `upgradePack`, `attackMode`, `pathLateral`, `trackEdge`…), `SessionInfo` (`averagePathWetness`, `min/maxPathWetness`, `darkCloud`, `raining`, `raceCompletion`…), énumérations `GamePhase`, `PitState`, `FinishStatus`.
- **Codes couleur pneus de l'UI** : `S` blanc, `M` jaune, `H` vert (cf. bundle).
- **Unités** : le REST renvoie charges en N et pressions en kPa ; l'UI convertit (lbs ×0,2248, psi ×0,14504).
- **Layouts par circuit** lisibles dans les `.mft` (utile pour distinguer Spa / Spa ELMS / Spa Endurance).

## 6. Limites et inconnues

- Formes exactes des réponses `tireinfo`, `brakeinfo`, `pitstop-estimate` : non déterminées
  statiquement (l'UI lit peu de champs nommés) → **capturer `swagger-schema.json` jeu lancé**.
- Données physiques (puissance, masse, aéro, usure pneus de référence) : uniquement dans les
  `.mas` chiffrés → **non disponibles** ; ne pas les inventer.
- Images voitures : droits Studio 397 / constructeurs → affichage local à la volée seulement.

## 6 bis. Relevés jeu lancé (2026-12-08, au menu principal)

- **Swagger capturé** : [`docs/lmu-api/swagger-schema-1.4200.json`](docs/lmu-api/swagger-schema-1.4200.json)
  (Swagger 2.0, 183 routes avec leurs méthodes). ⚠ Il ne décrit **pas** les réponses
  (4 définitions seulement) : c'est un index des routes, pas un contrat de données.
  Routes absentes de l'exe mais présentes ici : `/navigation/*`, `/webdata/.*`,
  `POST /rest/garage/(VM_.*)` et `(WM_.*)-(.*)` (écriture d'un réglage).
- **`/rest/race/car`** : liste **plate** de 676 livrées (pas d'arbre `subItems`).
  Champs : `id` (hash), `name`, `displayProperties{displayName, fullTreePath}`,
  `fullPathTree` (« WEC 2023, Hypercar, Porsche 963 » → modèle = dernier segment),
  `manufacturer`, `engine`, `vehFile` (chemin complet du `.veh`), `owned`, `dlcappID`,
  `image`, `thumbnail`, `sig`, `premId`. Corps en **Windows-1252** (« Léman »).
- **`/rest/sessions/getAllVehicles`** (584) : plus riche — `classes[]`, `engine`,
  `drivers[{name, nationality, skill}]`, `team`, `fullTeam`, `teamFounded`,
  `teamHeadquarters`, `number`, `liveryName`, `vehicle`, `primaryVehFile`.
- **`/rest/sessions/getTracksAll`** (39 layouts) : `cmpName` (dossier), `properTrackName`,
  `trackName`, `trackLength` (km, texte), **`corners`**, `countryCode`, `openingYear`,
  `location`, `type`, et la **météo/heure par défaut** de chaque séance
  (`defaultPractice/Qualify/RaceWeather[]` : `Sky`, `Temperature`, `Humidity`,
  `RainChance`, `Wind*` par tranche de 30 min ; `defaultRaceLengthLaps/Time`).
  Ex. : Le Mans 13,626 km / 38 virages ; Spa 7,004 km / 20 ; Bahreïn Endurance 6,299 km / 24.
- **Images** : `/rest/race/car/{id}/image` et `/thumbnail` répondent **400/404**. Les
  images réellement utilisées par l'UI sont des fichiers servis par le jeu :
  `/start/images/cars/{FrontLarge|FrontThumbnail}/<veh>_frontAngle.webp` et
  `/start/images/cars/topDownRotated/<veh>_topDown.webp` (`<veh>` = nom du `.veh`
  sans extension), une par livrée — aussi présents dans `Bin\UI.zip`.
- Hors séance : `garage/tireinfo`, `garage/brakeinfo`, `sessions/TireInventory` → 404 ;
  `strategy/overall` → 400 ; `sessions/GetGameState` → 503 `{"status":"unavailable",
  "reason":"Game is not in an active session","gameState":"Setup"}` ;
  `strategy/pitstop-estimate` → `null`. À relever en séance.
- **Balayage des 82 GET (2026-12-08 08:08, menu principal)** : interrompu à la 16ᵉ route.
  ⚠️ `garage/getVehicleCondition` **fait planter LMU au menu principal** (connexion
  coupée, puis `[ELS] Crash submitted to bugsplat` dans `UserData\Log\trace_*.txt`).
  Le plantage déjà connu au lancement (`lmu_rest.rs`, `set_sim_present`) vaut donc
  **hors séance en général** : ne jamais l'appeler sans séance chargée.
  Relevés avant le plantage :
  - `navigation/state` → `state.{gameState, gamePhase, navigationState, gameSession}`
    et `loadingStatus.{loading, percentage, track}` : **signal d'état du jeu**
    utilisable pour garder les routes garage (plus fiable que la mémoire partagée seule) ;
  - `navigation/GetLoadingScreen` et `garage/UIScreen/SessionSetup` → voiture choisie
    (`vehFile`, `classes`, `drivers`, `engine`…) et `trackInfo` (virages, pays, météo
    par défaut) ; `SessionSetup` ajoute `classesSelection` et `fullGrid` ;
  - `garage/UIScreen/*` (sauf `SessionSetup`), `getPlayerGarageData`, `brakeinfo` → 404 ;
    `PitMenu/receivePitMenu` → 500.
  Restent à relever, **en séance et en excluant `getVehicleCondition`** : les 65 autres
  GET (`garage/setup|summary|tireinfo`, `hud`, `options/*`, `profile/*`, `replay/*`,
  `sessions/*`, `strategy/*`, `watch/*`). Volontairement exclus : `profile/getAuthSessionTicket`
  (jeton Steam), `options/resetVRView`, `multiplayer/join`, `watch/play/{id}` (actions
  déguisées en GET), routes à paramètres (`materialeditor`, `setup/notes`).
- **Relevé complet en piste (2026-12-08, essais Alpine LMH, en roulant)** : 68 GET
  interrogés un à un (pause 0,4 s), **aucun plantage**. 66 → 200 ; `UIScreen/CoopOverview`
  → 404 (hors coop) ; `strategy/overall` → **400 même en séance** (l'app la lit :
  `ROUTE_STRATEGY`, sans doute réservée course/multi) ; `sessions/TireInventory` → vide
  (route hors Swagger). Échantillons bruts : scratchpad de session (noms des pilotes).
  Nouveautés utiles, **non exploitées par l'app** :
  - `garage/UIScreen/RepairAndRefuel.pitStopTimes.times` (route **déjà lue**, champ
    ignoré) : **règles d'arrêt de la voiture** — `FourTireChange` 12 s, `TwoTireChange`
    4,5 s, `FuelFillRate` 4 (L/s), `FuelInsert`/`FuelRemove` 1 s, `DriverChange` 25 s,
    `FixAllDamage`/`FixAeroDamage` 25 s, `BrakeChange` 120 s, `RearWingReplace` 50 s,
    `virtualEnergyFillRate` 0,025, délais aléatoires (`*RandomDelay`) et drapeaux
    `*TimeConcurrent` (opérations simultanées ou non). → modèle exact pour
    `racePlan/stopTime.ts` (aujourd'hui régression sur `pitStopLength`).
  - `strategy/pitstop-estimate` : **durée de l'arrêt demandé, détaillée** —
    `{fuel, tires, brakes, brakeDucts, damage, driverSwap, penalties, ve, total}` en s.
  - `sessions/GetGameState` : `PitState` (`REQUEST`…), **`PitEntryDist`** (m jusqu'à
    l'entrée des stands), `gamePhase`, `MultiStintState`, `inControlOfVehicle`,
    nœud météo le plus proche, `timeOfDay`.
  - `garage/UIScreen/DriverHandOffStintEnd|Start` : bilan de relais (`avgLapTimeThisStint`,
    `completedLapsThisStint`, pénalités en attente, écarts en classe), `raceProgress`
    (`entireRaceLengthSeconds`, `timeRemainingSeconds`, `preciseLaps`), carburant /
    batterie / énergie virtuelle courants et max.
  - `garage/UIScreen/PitCarReview` : météo courante (températures air/piste en K,
    pluie, nuages), menu des stands, `pitStopLength`, usure (`wearables`).
  - `garage/tireinfo` : par roue `left|center|rightTemperature` (**K**), `pressure`
    (kPa), `load` ; valeurs **de garage** (identiques aux 4 coins en roulant : pas du live).
    `garage/brakeinfo` : 4 nombres ≈ 0,032–0,038 (épaisseur de disque en m, à confirmer).
  - `watch/getIncidentsList/{s}` : contacts `{player, contactWith, et}` (ex. « Immovable »).
  - `sessions/GetSessionsInfoForEvent` (programme : durée, T° air, risque de pluie par
    séance), `sessions/amount`, `watch/standings/history` (tour par tour, par voiture :
    secteurs, position, `pitting`), `options/liveInputs` (entrées brutes volant/pédales),
    `hud`, `garage/UIScreen/CarSetupOverview` (setup complet avec bornes, valeur sauvée,
    nombre de changements).

## 7. Pistes proposées (par ordre de rapport valeur/effort)

1. Capturer et versionner `swagger-schema.json` (jeu lancé), puis typer les routes déjà lues.
2. Images réelles des voitures via `/rest/race/car/{id}/image`, mises en cache local, repli SVG.
3. Catalogue voitures/circuits officiel (`race/car`, `race/track`) : longueur, virages, classes, moteur.
4. `sessions/TireInventory` dans la stratégie (pneus disponibles / neufs restants).
5. Comparer `strategy/pitstop-estimate` à notre estimation `stopTime.ts`.

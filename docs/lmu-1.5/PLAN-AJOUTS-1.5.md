# LMU 1.5 → ce qu'il faut ajouter à LMU Stats Viewer

État : jeu installé **v1.5000** (`Core\Version.txt`), exe + `Bin\UI.zip` + `Core\*` datés du **08/12/2026 16:15**.
Document issu de : audit des fichiers 1.5 livrés, lecture de `Core\RaceDirector\RaceDirector.mas`
(catalogue complet dans `docs/lmu-sounds/RACEDIRECTOR.md`), réglages `UserData\player\Settings.JSON`,
et lecture du code de l'app (`src-tauri/src/…`, `src/…`).

---

## 0. Résumé exécutif

La 1.5 **ne casse rien** : aucune migration obligatoire (§1). Elle apporte surtout de
**l'expérience de course** — un directeur de course qui parle et écrit, un spotter paramétrable,
des commissaires en direct — là où l'app est aujourd'hui plus complète que le jeu sur les données
(pneus, carburant, pénalités détaillées, débrief). Les 5 ajouts à plus forte valeur :

Une bonne part du travail est **déjà faite** : `src/lib/engineer/raceDirector.ts` couvre le préavis + décompte FCY,
le décompte 30 s / 10 s du tour de formation et la bascule piste glissante → mouillée, et le catalogue possède déjà
`vFcyPrep`, `vFcyCount`, `vStart30`, `vStart10`, `vTrackSlippery`, `vTrackWet`, `vScIn`, `vScOut`, `vChequered`,
`vSectorYellow(At)`, `vPitsClosed/Open`, `vPitExitLimiter`, `vPen_*`, `vDisqualified`, `vWrongWay(Car)`.

Restent (5 ajouts à plus forte valeur) :

1. **Compléter les annonces du directeur 1.5** : qualif/hyperpole commencées, appels de phares excessifs, « pneus pluie autorisés », « drive through the pit lane », merci de fin de séance — §3.1.
2. **« Voiture N + classe » généralisé** : seul `vWrongWayCar` identifie une voiture ; LMU le fait pour limites, bleu, pénalités, phares, drapeau noir — §3.2.
3. **Pénalités / commissaires live** : niveau de pénalité du jeu, pénalité retirée ou ajoutée à la volée, tours retirés — §3.3.
4. **Lire les réglages son 1.5** (Race Director / Spotter) et proposer « l'app remplace le spotter LMU » — §3.4.
5. **Panneau « Directeur de course »** (texte + timeline FCY/safety car) pour le débrief et l'overlay — §3.5.

---

## 1. Audit : ce que la 1.5 ne change pas (aucune urgence technique)

| Sous-système app | Source côté jeu | Constat 1.5 |
|---|---|---|
| Mémoire partagée `LMU_Data` (`commands/shm.rs`, `live.rs` offsets) | `Support\SharedMemoryInterface\SharedMemoryInterface.hpp` daté **22/09/2026** (antérieur à la 1.5) | **inchangé** → offsets/structs de l'app restent valides |
| Routes REST (`commands/lmu_rest.rs`, 1 GET only) | chaînes `/rest/…` de `Le Mans Ultimate.exe` : **176** routes | identiques au Swagger 1.4200 (183 chemins) ; seuls ajouts : `/multiplayer/join/failure`, `/sessions` → **aucun travail** |
| Résultats `Log\Results\*.xml` (`xml_parser.rs`) | 83 courses comparées (2025-07 → 2026-12) | mêmes balises ; `<Penalty Driver=… Penalty="Disqualify">` déjà présent avant 1.5 → **compatible** |
| Télémétrie `.duckdb` | fichiers `UserData\Telemetry` | aucun changement constaté (pas de nouvelle séance 1.5 enregistrée pour comparer) |
| Contenu voitures/circuits | `Installed\Locations`, `Installed\Vehicles`, `.mft` | l'app connaît déjà les nouveaux circuits (`Daytona`, `Laguna`, `Long Beach`, `Atlanta`, `Barcelona`, `Paul Ricard`) et les classes (`LMP3`, `Hypercar`, `LMGT3`, `GTE`, `Garage 56`) |

Conclusion : la 1.5 se joue sur **l'audio/les annonces/les règles**, pas sur les formats.

## 2. Ce que la 1.5 apporte (faits mesurés)

- **`Core\RaceDirector\`** (nouveau dossier) : `RaceDirector.mas` = 149 entrées (148 WAV + `Commentary.json`,
  88 événements, 237,9 s de voix) — directeur de course (Eduardo Freitas) **et** spotter (`engineer_*`).
  Archive **sans chiffrement par fichier** → exploitable (déjà extraite).
- **Réglages son nouveaux** (`Settings.JSON` → `Game Options` / `Sound Options`) :
  `Race Director Audio` (0-2), `Race Director Text` (0-2), `Race Director Type` (type de voix),
  `Spotter Detail` (0=off…4=full), `Spotter Laptimes` (0/1/2), `Spotter Behind` (10 m),
  `Spotter Volume` (0,7), `Track Load Commentary` (commentaire pendant le chargement).
- **Commissaires en direct** : `Steward Penalties` (0=aucune, 1=pas de DQ, 2=toutes), `Steward Log Level`,
  `Stop go penalties` (false → drive-through à la place), nouveaux événements `PenaltyMassApplied`,
  `PenaltyRemovedByLiveSteward`, `OneLapAlsoDeducted`, `LapsAlsoDeducted`,
  `DrivingTooSlowMovedToEndOfLine`, `Minimum Drive Time Achieved`, `SkippingFormationLap`, `PressToSkipFormation`.
- **Contenu** : US Track Pack 3 (`Daytona_2026`, `LagunaSeca_2026`, `LongBeach_2026`, `RoadAtlanta_2026`),
  `Barcelona_2025`, `PaulRicard_2025` ; LMP3 2026 (`Duqueine_D09LMP3_2026`, `ADESS_AD25_2026`),
  Hypercar `Aston_Martin_Valkyrie_2025`, GT3 2024 (`911GT3R_2024`, `Ford_Mustang_GT3_2024`,
  `Corvette_Z06GT3R_2023`, `Ferrari_296GT3_2023`, `Aston_Martin_Vantage_AMR_2023`).
- **Divers** : `Tire Warmers`, `Limited Tire Rules … Garage 56`, `Battery KW Units`, `Attack Zone AR Time`,
  `One Lap To Go Warning`, `Multi-session Results`, `CrashRecovery 3`.

---

## 3. Liste des ajouts (priorisés)

Effort : **S** ≈ 0,5 j · **M** ≈ 1-2 j · **L** ≈ 3 j+.

### 3.1 — P0 · Compléter les annonces du directeur de course 1.5

État vérifié dans `src/i18n/fr.ts` (452 clés `v*`) + `src/lib/engineer/raceDirector.ts` :
**déjà couvert** — décompte 30 s / 10 s (`vStart30`, `vStart10`), préavis et compte à rebours FCY
(`vFcyPrep`, `vFcyCount`, `vFlagFcy`), piste glissante puis mouillée (`vTrackSlippery`, `vTrackWet`),
safety car (`vScIn`, `vScOut`), damier (`vChequered`, `vChequeredHome`), jaune localisé
(`vSectorYellow`, `vSectorYellowAt`), stands (`vPitsClosed`, `vPitsOpen`, `vPitGo`, `vPitEntry/ExitLimiter`),
pénalités (`vPen_*`), drapeau noir (`vDisqualified`), contresens (`vWrongWay`, `vWrongWayCar`), phares
(`vHeadlights`), tour final (`vFinalLap`), pneus pluie (`vTyresToWets`).

**Il manque encore** (tous présents dans la voix du directeur 1.5) :

| Moment LMU (texte réel, ASR nettoyé) | Fichier LMU | Clé app proposée | Effort |
|---|---|---|---|
| « qualifying has started » / « hyperpole has started » | `6_qualifying_started`, `7_hyperpole_started` | `live.vQualiStarted`, `live.vHyperpole` | S |
| « excessive flashing of headlights, which is not permitted » | `4_excessive_flashing` | `live.vFlashing` | S |
| « the track is declared wet, wet tyres are permitted » (l'autorisation, pas la météo) | `1_track_wet`, `1_track_wet_1` | `live.vWetTyresAllowed` | S |
| « you must drive through the pit lane and wait for the green light at the pit exit » | `37_pitlane_exit` | `live.vDriveThroughPit` | S |
| « the pit lane is closed during the formation lap » (variante formation de `vPitsClosed`) | `36_pitlane_closed_formation_lap` | `live.vPitsClosedFormation` | S |
| « thank you » de fin de séance | `39_thank_you` | `live.vThankYou` (après `vChequered`) | S |
| « all cars to your grid positions for the race start, please » | `8_grid_racestart` | `live.vGridPositions` | S |
| « follow the car in front, no excessive weaving or erratic braking » (rappel de formation) | `12_follow_car` | `live.vFormationFollow` (aujourd'hui `vFoFollow`) | S |
| « clear in sector N » (l'app a `vSectorClear` : vérifier s'il porte le n°) | `16_clear_in_sector` | compléter `vSectorClear` | S |

Où : détection dans `src-tauri/src/commands/live.rs` (ou pont REST pour la phase qualif) + `src/i18n/*` (5 langues)
+ branchement dans la logique d'annonces (`src/lib/engineer/*`).
Risque : verbosité et doublon avec la voix du jeu → `Race Director Audio`/`Spotter Detail` (§3.4).

### 3.2 — P0 · « Voiture N + classe » dans les annonces adressées

LMU compose « **car** N » (`0_car.WAV`) + le nombre (`numbers_*`, 0-999) + la **classe**
(`0_LMP2`, `0_LMP3`, `0_LMGT3`, `0_GTE`, `0_hypercar`, `0_garage56`, `0_innovative_car`)
puis le message : limites, bleu, pénalité, drapeau noir, phares, appels de phares.

L'app identifie déjà des **rivaux par nom de pilote** (`vGapAheadName`, `vUnderAttackName`,
`vFasterContactAt` avec la classe) et filtre par numéro dans l'UI (`fCarNumber`), mais ne dit jamais
« voiture 42, classe LMGT3 » ; et ses annonces de limites/bleu/pénalité/DQ ne sont pas adressées.

- Quoi : ajouter le numéro (et la classe pour les messages globaux) aux annonces : `live.vTrackLimitsCar`,
  `live.vPenaltyCar`, `live.vBlueFlagCar`, `live.vBlackFlagCar`, `live.vFlashingCar`.
- Où : `live.rs` (numéro déjà connu dans les standings), `src/i18n/*` + format `car_number`.
- Effort : S · Risque : redondance → option « annoncer le numéro » (défaut off en solo).

### 3.3 — P1 · Commissaires en direct et nouvelles pénalités

La 1.5 introduit une **gestion live** des pénalités, paramétrable :
`Steward Penalties` (0/1/2), `Steward Log Level`, `Stop go penalties` (remplacés par des drive-through),
et des événements nouveaux : `PenaltyMassApplied`, `PenaltyRemovedByLiveSteward`,
`OneLapAlsoDeducted`, `LapsAlsoDeducted`, `DrivingTooSlowMovedToEndOfLine`,
`Minimum Drive Time Achieved`, `SkippingFormationLap`, `PressToSkipFormation`.

- Quoi : (a) lire `Steward Penalties`/`Stop go penalties` pour adapter l'affichage (pas de stop&go annoncé si désactivé) ;
  (b) journaliser et afficher « pénalité retirée / ajoutée par le commissaire » ; (c) afficher tours retirés
  et repositionnements (fin de ligne) dans la page pénalités ; (d) cause de DQ (raison du drapeau noir).
- Où : `src-tauri/src/commands/live.rs` (pénalités), `xml_parser.rs` (`<Penalty Penalty="Disqualify" et=…>`),
  page Live/Pénalités, `i18n`.
- Effort : M · Risque : faible (les réglages sont en lecture seule).

### 3.4 — P1 · Lire les réglages son 1.5 et proposer « l'app remplace le spotter LMU »

L'app ne lit aujourd'hui de `Settings.JSON` que `Player Name` / `Nationality` / profil (`config.rs`).
La 1.5 expose des réglages qui pilotent directement l'expérience que l'app double :

| Réglage | Valeurs | Usage app |
|---|---|---|
| `Race Director Audio` / `Text` / `Type` | 0-2 / 0-2 / type | caler la verbosité des annonces, éviter le doublon, afficher le « type » de voix |
| `Spotter Detail` / `Laptimes` / `Behind` / `Volume` | 0-4 / 0-2 / m / 0-1 | miroir du spotter de l'app + mode « app only » |
| `Track Load Commentary` | bool | briefing vocal au chargement de piste |
| `Tire Warmers`, `Battery KW Units`, `One Lap To Go Warning` | bool/int | affichage stratégie/unités/tour final |

- Quoi : (a) commande de lecture des réglages son (`config.rs`), (b) écran « Annonces & voix » qui compare
  réglages jeu / app et propose « **désactiver le spotter du jeu (Volume 0) et laisser l'app parler en français** »,
  (c) ducking déjà disponible (`audio_duck.rs`) pour ne pas se superposer.
- Effort : M · Risque : écriture de `Settings.JSON` = **non** (jamais modifier les réglages du joueur ;
  guider l'utilisateur, ou passer par l'UI du jeu).

### 3.5 — P2 · Panneau « Directeur de course » (texte + timeline)

`Commentary.json` donne pour chaque événement : `notificationType` (raceDirector / raceEngineer),
texte affiché, `spacing`/`priority`/`probability`/`timeout`/`break`, portée
(`Global`/`Player`/`Teammate`, `full`/`limited`). L'app peut reproduire ce flux en français :

- Quoi : (a) journal horodaté des messages du directeur (avec icônes drapeau/FCY/SC/pénalité),
  (b) **timeline FCY / safety car** (annonce → décompte → déploiement → retrait) réutilisable en débrief,
  (c) export vers l'overlay broadcast (le serveur d'overlay existe).
- Où : page Live + `commands/overlay.rs` + DB d'événements de séance.
- Effort : M-L · Risque : redondance avec le jeu → défaut « masqué si le jeu affiche déjà ».

### 3.6 — P2 · Rafraîchir le catalogue officiel 1.5

- Quoi : capturer jeu lancé (puis versionner) `swagger-schema.json` **1.5**, `sessions/getTracksAll`
  (nouveaux layouts + `corners`/`trackLength`/météo par défaut), `sessions/getAllVehicles`
  (LMP3 2026, Valkyrie, GT3 2024, classes), `race/car` (livrées + `dlcappID` → contenu possédé).
- But : longueurs/virages officiels, libellés de classes, images (`lmu_car_images.rs`), détection DLC.
- Où : `docs/lmu-api/` (captures), `commands/lmu_rest.rs`, `lmu_car_images.rs`, tables `cornerNames/trackCorners`.
- Effort : S (capture) + M (exploitation) · Risque : nul (GET only).

### 3.7 — P3 · Petits plus cohérents avec la 1.5

- Compteur de pneus limités (`Limited Tire Rules … Garage 56`) dans la stratégie.
- `Tire Warmers` affiché dans le plan de relais.
- `Attack Zone` (HUD/règles) : info pédagogique, pas de calcul.
- `Multi-session Results` : import de résultats multi-sessions (le parseur gère déjà plusieurs sessions par fichier ?).
- Unités batterie `Battery KW Units` (kW vs %) dans l'UI énergie.
- Briefing vocal de piste pendant le chargement (si `Track Load Commentary` actif et app = voix).

### 3.8 — Non-objectifs (à ne pas faire)

- Déchiffrer `Default.mas` / `car.mas` (chiffrement par fichier LMU non public) — voir
  `docs/lmu-sounds/ANALYSE-DEFAULT-MAS.md`.
- Embarquer des assets Studio 397 (images/sons) dans l'installeur — usage local uniquement.
- Écrire dans les réglages du jeu ou appeler des routes REST en écriture.

---

## 4. Séquençage proposé

**Lot A (annonces, ~3-4 j)** : §3.1 + §3.2 + lecture des réglages son (§3.4a) + entrée changelog.
→ effet immédiat en course : l'app parle comme le directeur 1.5, en français, sans doublon.

**Lot B (règles & débrief, ~4-5 j)** : §3.3 + §3.5 + §3.6.
→ pénalités live, timeline FCY/SC, catalogue officiel à jour.

**Lot C (confort)** : §3.7, au fil de l'eau.

## 5. Sources

- `D:\SteamLibrary\steamapps\common\Le Mans Ultimate` — `Core\Version.txt` (1.5000), `Support\SharedMemoryInterface\*`,
  `UserData\player\Settings.JSON`, `UserData\Log\Results\*.xml`, `Installed\{Locations,Vehicles}`.
- `docs/lmu-sounds/RACEDIRECTOR.md` — inventaire des 148 WAV + 88 événements (textes, propriétés, séquences).
- `docs/lmu-sounds/COMPARAISON-LMU-VS-APP.md` — couverture actuelle des clés `live.*`.
- `docs/analyses/ANALYSE-JEU-LMU-2026-12-07.md` — routes REST, overlays, `typedefs.js`, relevés jeu lancé.
- Code app : `src-tauri/src/commands/{live,shm,lmu_rest,config,overlay,audio_duck}.rs`, `xml_parser.rs`, `src/i18n/*`.

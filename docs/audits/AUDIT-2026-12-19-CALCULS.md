# Audit des modes de calcul — 19 décembre 2026

Périmètre : tous les calculs de l'app, du serveur communautaire et du site, sur l'arbre de travail du
19/12 (D-97 non commité compris). Aucun fichier de code modifié par cet audit.

## Comment lire ce rapport

- Sept passes de lecture, une par famille de calculs, menées en parallèle. Chacune a relu le code
  appelant avant de rapporter un constat.
- **Statut de chaque constat** : « exécuté » = reproduit par un script jetable sur les vrais modules ou
  sur une copie de la base ; « lu » = établi par lecture du code ; « plausible » = dépend d'un
  comportement du jeu non observé.
- **Contre-vérification** : un seul constat a été relu une seconde fois après les passes (C-1, course
  au nombre de tours). Les autres sont à relire au moment de les corriger.
- Rien n'a été essayé en jeu.
- Les exemples chiffrés sont ceux des passes, non recalculés.

## 0. État de santé mesuré

| Vérification | Résultat |
|---|---|
| `tsc -p tsconfig.app.json --noEmit` | ✅ 0 erreur |
| `npm test` | ✅ 35 280 assertions, 0 échec |
| `npm run test:regressions` | non lancé |
| `cargo test` | non lancé |

## 1. Ce qui est juste

- **Règles `SUIVI.md` §3.2 à 3.7** : `best_lap` et ses secteurs, `abs_best_sN`, `optimal_lap`,
  `total_laps_valid`, `total_lap_time`, `vmax`, `progression`, Driver Swap, `has_any_laps`, version du jeu,
  normalisation des classes, `unique_car_name`, groupement d'événements (7200 s strict), stats du
  Dashboard, format `m:ss.mmm` de `formatTime`, ordre des classes (tables Rust et TS identiques), usure,
  carburant d'arrivée, tours en tête, médiane.
- **Décisions** : D-57 (index voitures), D-69 (score de sécurité, une seule implémentation), D-73 (en
  ligne / week-end), D-76 (courses reliées), D-92 (perte au stand, pas de double comptage du temps de
  voie), D-93 (moyenne et non médiane, multiplicateurs, tolérances ; Rust et TS identiques), D-96 (zones
  de freinage), D-61 (empreinte des setups).
- **Unités** : facteurs 1,609344 ; 0,3048 ; 25,4 ; ×1,8 + 32 ; 6,894757 ; gallon américain partout,
  identiques en TS, Rust et `regie.html`. Écarts de température sans le +32. Stockage, base et envois à
  la communauté en métrique. Ordres au stand « ajoute 10 gallons » : une seule conversion.
- **Live** : structures rF2 (ordre, types, tailles, ordre des roues), Kelvin → °C, kPa, usure (ni double
  conversion ni oubli), dégâts, secteurs (S2 = cumul − S1), position de classe, mini-secteurs, temps
  restant.
- **Statistiques** : médianes (pair et impair), percentiles, quantiles, régressions ; aucun tri de
  nombres sans comparateur.
- **Niveaux** : seuils contigus (≤ 100 / 101 / 102 / 104 / 106 %).
- **Page `/cris`** : périodes, fenêtres, estimation « sans partage ».

## 2. Constats

Gravité : 🔴 chiffre faux qui peut faire prendre une mauvaise décision en course ou qui s'affiche
couramment ; 🟠 chiffre faux dans un cas précis ; 🟡 mineur ou à trancher.

### 2.1 Carburant, énergie, stratégie, arrêts

| # | Gr. | Constat | Où | Statut |
|---|---|---|---|---|
| C-1 | 🔴 | **Course au nombre de tours : le tour en cours est compté en entier.** `left = max_laps − total_laps − lapsBehind`, puis `fuelNeeded = left × conso`, alors que l'autonomie part de la position actuelle. Exemple : 20 tours, 19 bouclés, mi-tour, 1,8 L à 3,0 L/tour → « +1,2 L » et « Box box » ; attendu : marge de +0,3 L, pas d'arrêt. La branche « au temps » fait la différence (`distance`). | `strategy.ts:135-137`, `:152` ; `useRaceEngineer.ts:2049`, `:2444` | exécuté, relu |
| C-2 | 🔴 | **Énergie automatique au dernier arrêt trop basse** si le pilote rentre avant le dernier tour possible : `need = energyNeed(lapsLeft − floor(range))` suppose l'arrêt au dernier tour d'autonomie, et le menu est un niveau absolu. Exemple : autonomie 5,9 tours, 8 restants, 5 %/tour → 17,5 % ; s'il rentre à la fin du tour, il lui faut 35 %. | `usePitAutoEnergy.ts:59-61` | formule exécutée |
| C-3 | 🟠 | **Arrêts restants sous-estimés quand ça tombe juste** : `ceil((tours − autonomie) / relais)` en continu, alors qu'on ne rentre qu'en fin de tour. Exemple : 30 tours, autonomie 5,9, relais 12,4 → 2 arrêts ; réel 5 + 12 + 12,4 = 29,4 < 30, donc 3. | `pitWindow.ts:58-68` ; `cautionPit.ts:43` ; `rivalStints.ts:201` | exécuté |
| C-4 | 🟠 | **Relais suivant calculé sur la ressource limitante du moment**, pas à plein. Exemple GT3 : limité par l'essence maintenant → relais dit de 38 tours alors que l'énergie plafonne à 28. `useRaceEngineer.ts:1986` fait bien `min(essence, énergie)`. | `answers.ts:268-275` | lu |
| C-5 | 🟠 | **Widget Arrêt au stand, « tours après le plein »** : le niveau visé du menu est lu comme un ajout (10 L à bord, menu 40 L, 6,5 L/tour → 7,7 tours ; attendu 6,2). Voitures à énergie virtuelle : aucun litre lu, l'énergie n'est pas prise en compte. | `PitStopWidget.tsx:33-40` ; `overlayPit.ts:208` | exécuté |
| C-6 | 🟠 | **Widget Carburant** : tours restants en passages de ligne (entier) comparés à une autonomie « depuis maintenant », et « À ajouter » calculé sur une autre distance. Le même widget peut afficher « +0,9 L » en rouge et « Sans arrêt » en vert. | `FuelWidget.tsx:51`, `:65-72`, `:119-139` | lu |
| C-7 | 🟠 | **Feuille de relais : le tour de formation fait déborder le premier relais** (90 L, 8,5 L/tour, 10 tours → besoin 93,5 L et 104,5 % d'énergie, relais affiché à 10 tours). Si `réservoir / conso` tombe juste, la marge d'un tour vaut 0. | `stintPlan.ts:169-171` ; `Strategy.tsx:319-323` | exécuté |
| C-8 | 🟠 | **Plan pneus « au prochain arrêt » : l'usure d'ici l'arrêt est oubliée.** 60 % de gomme, 2 %/tour, arrêt dans 8 tours, relais suivant 12 → « garde tes pneus » (36 %) ; réel 20 %, sous la falaise. | `answers.ts:796-800` | exécuté |
| C-9 | 🟡 | **« Tu peux rentrer jusqu'au tour N » recule d'un tour en cours de tour** : `lastLap = total + floor(range)` ignore la fraction déjà faite. Erreur prudente, mais « je rentre au tour 13 » peut être refusé à tort. | `pitWindow.ts:52` ; `advice.ts:208`, `:214` ; `ask.ts:769` | exécuté |
| C-10 | 🟡 | **Feuille de relais : fin de course pendant le dernier arrêt** → un tour manquant, aucun relais marqué dernier. | `stintPlan.ts:150-186` | exécuté |
| C-11 | 🟡 | Sur un combo sans valeur connue, `pitLossSeconds` garde la perte du circuit précédent. | `stores/app.ts:1460-1463` | lu |
| C-12 | 🟡 | Horloge à zéro : tours restants = `null` alors qu'il reste 1 à 2 tours. | `strategy.ts:87`, `:138` | lu |
| C-13 | 🟡 | `extended.virtual_energy ?? energy_fraction` ne retombe jamais sur le second : Rust envoie 0,0, pas `null`. | `overlayPit.ts:32` ; `live.rs:3274` | lu |
| C-14 | 🟡 | Tours restants des rivaux (`ceil(T / meilleur) + 1`) calculés autrement que `timedRaceLaps`. | `rivalStints.ts:87-95` | lu |

À noter : en course au temps, la marge de +0,5 tour sert aussi à décider `required`, ce qui peut
déclencher un « Box box » au dernier tour avec 1,3 tour d'essence pour 1,0. Voulu, mais discutable.

### 2.2 Live (Rust et overlays)

| # | Gr. | Constat | Où | Statut |
|---|---|---|---|---|
| L-1 | 🔴 | **Chrono du tour à environ 5 Hz apparié à une distance à 20 Hz.** `current_lap_time = current_et − m_lap_start_et` vient du scoring ; il est associé à `lap_dist_est` estimé à chaque trame. Deux tours identiques donnent ±0,20 s sur 79 des 199 cases de la carte de delta ; le coach porte jusqu'à ±0,15 s par virage, autant que ses seuils (0,05 s). Piste : `m_elapsed_time − m_lap_start_et` de la télémétrie. `useLiveDelta` et `DeltaWidget` ne sont pas touchés. | `live.rs:2858` ; `coach/frame.ts:166` ; `Live.tsx:2428` ; `liveHeat.ts:73-84` ; `coach/engine.ts:563`, `:681` | exécuté (cadence du scoring non mesurée en jeu) |
| L-2 | 🔴 | **Conso par tour : un tour pris en route passe pour un tour complet.** `last_lap_num` démarre à 0 et y retombe à chaque trame sans télémétrie. App lancée à mi-tour, 3 L/tour réels → 1,5 L/tour, autonomie doublée (30 L = « 20 tours »), juste au troisième tour seulement. `live_record.rs` gère ce cas. | `live.rs:2665-2677`, `:2809` | lu |
| L-3 | 🟠 | **`useLiveDelta` : un tour pris en route devient la référence enregistrée.** Au tour suivant, delta affiché −18,0 s au lieu de 0. `DeltaRefRecorder` a la garde, pas ce hook. | `useLiveDelta.ts:185-186`, `:197-200` | exécuté |
| L-4 | 🟠 | **Taux par tour (`stepLapRate`) : premier intervalle partiel compté comme un tour.** Énergie : 5 %/tour réels → 2,5 %, « 24 tours » au lieu de 12. Usure : 0,5 puis 0,75, 0,83… au lieu de 1,0. | `overlayCalc.ts:195-214` ; `FuelWidget.tsx:35` ; `TyresWidget.tsx:33` | lu |
| L-5 | 🟠 | **Relatif : tours d'écart faux hors course** (`total_laps` sans condition sur le type de séance : « +3L » en essais) et possiblement au départ. | `overlayCalc.ts:117-126` | lu |
| L-6 | 🟠 | **Rival sans contrôle du tour** : `time_behind_next` pris tel quel, une voiture à un tour d'avance annoncée « à 1,8 s ». `mLapsBehindNext` est lu en Rust mais pas exporté. | `rival.ts:44-45` | plausible |
| L-7 | 🟠 | **Force G latérale probablement en miroir** : `g_lat = +m_local_accel.x`, commentaire « x = droite », alors que l'en-tête rF2 et le test du spotter disent gauche. Seul le widget fige ce signe. | `live.rs:2796` ; `GForceWidget.tsx:35-36` | plausible, à vérifier sur une capture |
| L-8 | 🟡 | Vitesse = \|v_z\| × 3,6 et non la norme : 144 km/h au lieu de 161 en glisse. Juste en ligne droite. | `live.rs:2650`, `:2744` | lu |
| L-9 | 🟡 | Bornes 0,5–10 L par tour : avec un multiplicateur de carburant ≥ 2 sur un long circuit, aucun tour retenu. Rattrapé par la table du jeu quand elle est lue. | `live.rs:2668` | plausible |
| L-10 | 🟡 | Dashboard : tours restants sans les tours de retard sur le leader. | `DashboardWidget.tsx:30` | lu |
| L-11 | 🟡 | Intervalle « +1L » dès que `laps_behind_leader` diffère, même à 12 s. | `overlayCalc.ts:18-19` | lu |
| L-12 | 🟡 | Overlay « Tours du relais » : relais fantôme d'un tour si l'arrêt est compté avant le passage de la ligne dans la voie. | `stintLaps.ts:132-143` | exécuté sous hypothèse |
| L-13 | 🟡 | Widget Carburant en impérial : valeur en gallons, unité affichée « L/tour ». | `FuelWidget.tsx:86-88`, `:124-127` | lu |

### 2.3 Télémétrie et coach de pilotage

| # | Gr. | Constat | Où | Statut |
|---|---|---|---|---|
| T-1 | 🔴 | **Meilleur tour = segment partiel.** `best_lap_time` exclut le dernier segment mais pas le premier. Sebring : 118,26 au lieu de 130,46 (officiel 130,468) ; autre fichier : 47,35 au lieu de 138,86. Pire dans `session-telemetry.ts` et `ghost.ts` (minimum sur tous les segments : un bout de 15,67 s à Spa) : le ghost et le contexte du Coach IA partent de là. | `telemetry.rs:523-532` ; `telemetry_lab.rs:231` ; `TelemetryView.tsx:192` ; `session-telemetry.ts:97-104`, `:208-219` ; `ghost.ts:115` | exécuté |
| T-2 | 🔴 | **Fenêtres de virage qui se chevauchent** : `startDist = brake_dist − 150`, jamais borné à la sortie du virage précédent. Chicane (apex à 800 m et 960 m) : le virage 2 reçoit le freinage, la vitesse mini et l'apex du virage 1. Ces valeurs partent dans l'historique, la dérive de relais, le drill. | `coach/windows.ts:135` ; `coach/engine.ts:481-509` | exécuté |
| T-3 | 🔴 | **Horloge reconstruite `t0 + i·durée/n` fausse dès que `GPS Time` a un trou** (4 gros fichiers sur 7 ont des sauts de 0,5 à 0,6 s) : erreur de −0,99 à +0,62 s étalée sur le fichier, delta biaisé d'environ 0,3 s, zones ABS/TC décalées de 20 à 60 m. | `telemetry.rs:879-883`, `:922-934` ; `telemetry_lab.rs:47-65` ; `motec_export.rs:181` | exécuté |
| T-4 | 🟠 | **Distance rééchantillonnée « au plus proche » depuis 10 Hz** : paliers de 5 à 8 m, jusqu'à 0,15 s sur une fenêtre de 300 m pour un seuil de zone faible à 0,03 s. Piste : interpolation linéaire. | `telemetry.rs:880-886` ; `TelemetryView.tsx:510-534` | exécuté |
| T-5 | 🟠 | **« Remets les gaz plus tôt » ne peut pas se déclencher** contre la référence dense : `full_throttle_dist = exit_dist`. Remise des gaz retardée de 60 m → écart mesuré de 1 m. | `coach/capture.ts:115` ; `coach/engine.ts:512-518` | exécuté |
| T-6 | 🟠 | **Positions par tour faussées par les tours sans chrono** : un tour invalidé vaut 0 et est ignoré → faux gains et pertes de places dans le débrief. | `debrief/compute.ts:185` | lu |
| T-7 | 🟠 | **Blocages lus sur la seule roue avant gauche** alors que les quatre sont dans le fichier. | `session-telemetry.ts:192` ; `lapMetrics.ts:204-214` | lu, vu sur les données |
| T-8 | 🟠 | **Part de déploiement hybride plafonnée à 20 %** : seuil par échantillon sur une grille à 100 Hz alors que `SoC` est à 20 Hz. | `lapMetrics.ts:228` | lu |
| T-9 | 🟠 | **Mini-secteurs** : première et dernière zone souvent non mises à jour (`lap_dist ≤ 0` au passage) ; duel de zones comparant mon tour N au tour N−1 d'un rival derrière moi. | `minisectors.rs:64-68` ; `live.rs:3053` ; `duelZones.ts:193-199` | plausible / lu |
| T-10 | 🟡 | « Phase dominante » au-delà de 100 % (« mostly braking (200%) » envoyé à l'IA). | `telemetry/analysis.ts:206-217` | lu |
| T-11 | 🟡 | Vitesse mini lue à l'indice du minimum lissé, comparée à des minimums bruts : +1 à +3 km/h de biais. | `corners.ts:150` | exécuté |
| T-12 | 🟡 | Début de freinage défini de deux façons (mon tour : dernier appui avant l'apex ; référence : premier front montant). | `corners.ts:133-136` ; `brakeZone.ts:51-58` | plausible |
| T-13 | 🟡 | Cible de classe : mon meilleur secteur comparé aux derniers secteurs des rivaux. | `coach/service.ts:843-856` | lu |
| T-14 | 🟡 | Seuil de blocage différent selon l'écran : −15 %, −35 % (en-tête dit 25 %), −40 %. | `studio3d`, `chassis/measure.ts`, `lapMetrics.ts` | lu |
| T-15 | 🟡 | Bords de piste : `Track Edge` signé pris en valeur absolue (piste supposée symétrique) ; constante de latitude 111 320 ici, 110 540 dans `studioGeom.ts`. | `trackSurface.ts` | lu |
| T-16 | 🟡 | Passage de la ligne non géré : `contactZones`, `chassis/measure.ts:745`, `detectTrackCorners`, fenêtres du coach. | — | lu |

### 2.4 Indexation et statistiques

| # | Gr. | Constat | Où | Statut |
|---|---|---|---|---|
| S-1 | 🔴 | **Régularité (%) de la page de séance** : écart-type de tous les tours chronométrés (stands et tour 1 compris), rapporté à la moyenne des tours valides hors stands. Séance 14 (Spa, 1 arrêt) : 63,6 % affiché, 96,1 % sur les tours propres. 13 courses sur 65 s'écartent de plus de 3 points. | `SessionDetail.tsx:405-416` ; `shareCard.ts:83-84` ; `indexer.rs:1199-1250` | exécuté sur la base |
| S-2 | 🔴 | **Carburant de départ faux en course en ligne** : `(fuel + fuelUsed) × 100` au premier tour chronométré, conforme à §3.7, mais `fuelUsed` y est souvent négatif en ligne. 649 des 801 résultats de course en ligne affichent exactement 50,0 %. La règle §3.7 est en cause : à trancher par une décision. | `indexer.rs:1199-1204` ; `SessionDetail.tsx:1465`, `:2048` | exécuté sur la base |
| S-3 | 🟠 | **« Course la plus régulière »** : autre formule que la page de séance, malgré le commentaire (÷(n−1) sur tours valides hors tour 1, contre ÷n sur tous) ; et les tours de stand ne sont pas exclus (`FactLap` n'a pas `is_pit`). Séance 12 : 97,9 % sur la page, 99,6 % dans l'anecdote. | `career_facts.rs:77-88`, `:105-108` | exécuté sur la base |
| S-4 | 🟠 | **`avg_best_5` et `median_lap` incluent des tours sans secteurs**, exclus de `best_lap` : 8 résultats ont une « moyenne des 5 meilleurs » inférieure au meilleur tour (séance 121 : 124,709 contre 130,754). Adversaires seulement. | `indexer.rs:1199-1208` | exécuté sur la base |
| S-5 | 🟠 | **« Abandons » comptés de deux façons** : `finish_status = 'DNF'` en Rust, « tout sauf finished » en TS. Base réelle : 7 d'un côté, 12 de l'autre ; cinq courses ni finies ni abandonnées dans le bilan. | `queries.rs:109-110` ; `career.ts:19`, `:69`, `:108` | exécuté sur la base |
| S-6 | 🟠 | **Rythme avant/après un conseil de setup** : ni `is_pit` ni `lap_num > 1` filtrés → un gain réel de 0,2 s peut sortir à +7,8 s et classer le réglage « worse ». `community.rs` filtre correctement. | `setup_usage.rs:586`, `:599-602` ; `setup_advice.rs:141-147` | formule lue |
| S-7 | 🟠 | **Régularité envoyée à l'IA** : le tour de départ n'est pas exclu alors que le texte dit qu'il l'est. `cleanLaps()` du débrief l'exclut : deux définitions de « tours propres ». | `regularity.ts:57` ; `postrace-context.ts:247` | lu |
| S-8 | 🟡 | D-73 dit « abandons compris » pour la meilleure progression : impossible, `progression` n'existe que pour « Finished Normally » (§3.2). Texte de D-73 à corriger, ou règle à trancher. | `indexer.rs:1214-1221` ; `queries.rs:96` | lu |
| S-9 | 🟡 | Bilan par voiture du coach : places comptées sans exiger une arrivée normale ; meilleur tour par circuit sans le tracé (Fuji et Fuji Classic mélangés). | `records.rs:462-471`, `:467`, `:477` | lu |
| S-10 | 🟡 | « Meilleur de classe » : joueur seul sur la page Records, tous les pilotes dans le graphe de tours. | `records.rs:309-312` ; `session_detail.rs:508-512` | lu |
| S-11 | 🟡 | Anecdotes « circuit favori », « voiture favorite » : autre périmètre que le Dashboard (§3.4) pour les mêmes intitulés. | `career_facts.rs:182-219` | lu |
| S-12 | 🟡 | Usure du relais sur un tour de moins que le relais (10 tours à 1 % → 9 %). | `sessionStints.ts:170-181` | lu |
| S-13 | 🟡 | Écart-type : ÷n dans `indexer.rs` et `drivingRadar.ts`, ÷(n−1) dans `career_facts.rs` et `regularity.ts`. | — | lu |
| S-14 | 🟡 | Tri « GameVersion » en texte alors que le filtre est numérique (sans effet en 0.x / 1.x). Semaines en UTC dans `achievements.ts` et `career_facts.rs`, en heure locale dans `weeklyGoals.ts`. | `queries.rs:815` | lu |

### 2.5 Unités (D-97, non commité)

| # | Gr. | Constat | Où | Statut |
|---|---|---|---|---|
| U-1 | 🔴 | **« km/h » réécrit en « mi/h » sur une valeur restée en km/h**, quand l'impérial est choisi avec la vitesse en km/h (combinaison permise) : le motif « km » attrape celui de « km/h ». « à 100 km/h » → « à 100 mi/h ». Allemand et russe aussi ; en russe à la voix, « 100 километров в час » → « 100 миль в час ». | `unitPhrases.ts:138`, `:144`, `:198` | exécuté |
| U-2 | 🔴 | **Vitesse écrite en dur convertie deux fois** (mph + impérial) : « above 200 km/h » → « above 77 mph » (attendu 124). | `unitPhrases.ts:243-250` | exécuté |
| U-3 | 🟠 | **Faits de carrière** : distance passée déjà mise en forme, les séparateurs de milliers ne sont pas lus. FR : « 12 346 km » → « 12 346 mi » (attendu 7 671) ; EN : « 1,480 km » → « 0,920 mi ». | `careerFacts.ts:71`, `:79` ; `unitPhrases.ts:273` | exécuté |
| U-4 | 🟠 | **Coach IA : carburant à bord laissé en litres** (« 45.2L » collé au nombre est sauté pour épargner « +2L » = tours), à côté de « ADD 4.0 gal » et de la consigne « data is ALREADY in these units ». | `live-context.ts:141` ; `ai/aiUnits.ts:45` | exécuté |
| U-5 | 🟠 | **Télémétrie : axe en mètres étiqueté « (ft) »** ; « Distance (ft): 4.35 mi ». | `TelemetryView.tsx:1506`, `:1553`, `:1606`, `:1287` | lu |
| U-6 | 🟠 | **Succès « distance »** : palier converti (« 621 mi »), compteur resté en km (« 734 / 1000 »). | `AchievementsSection.tsx:46`, `:52-53` | lu |
| U-7 | 🟡 | Coach IA : écart de température sans unité non converti (« +12 vs avg » à côté de °F). Un « +N°C » éventuel serait traité en température absolue. | `ai/insights.ts:~52` ; `ai/aiUnits.ts:14` | exécuté |
| U-8 | 🟡 | Arrondis : notes de piste 100 ft → 30 m → 98 ft ; réservoir 29.1 gal retapé → 110,156 L ; litres par tour arrondis avant conversion ; « +0.0gal » non reconnu comme « pas de changement ». | `TrackNotesEditor.tsx:79` ; `Strategy.tsx:985` ; `pitVoice.ts:957`, `:584` | lu |

Voir aussi L-13 (unité « L/tour » en impérial).

### 2.6 Ingénieur, setups, classements

| # | Gr. | Constat | Où | Statut |
|---|---|---|---|---|
| I-1 | 🟠 | **Plages de réglage envoyées au Coach IA : maximum un cran trop haut** (« step 6 in 0–7 » sous la consigne de ne jamais sortir de la plage). Corrigé partout ailleurs (`restTop`). Le test `rest.suite.ts:355` fige ce texte. | `lmuRest.ts:446` | lu |
| I-2 | 🟠 | **« À 1 tour » dit pour un rival à quelques secondes**, le temps que le leader aille de l'un à l'autre. | `answers.ts:126-133`, `:995-996` | plausible |
| I-3 | 🟠 | **Leader de classe introuvable** quand la classe brute n'est pas son nom radio (« Hyper » contre « Hypercar ») : « donnée indisponible », ou comparaison à la voiture de devant. | `answers.ts:753`, `:897` | lu (nom brut non vérifié en jeu) |
| I-4 | 🟠 | **Référence « alien » après la course** : temps affiché = hotlap, écart calculé sur le rythme de course (+0,140 s affiché, +0,730 s réel). Sans effet avec la source communautaire, qui est le défaut. Classe brute passée à `findBenchmark` : section absente en Hypercar et LMP2. | `AICoachPanel.tsx:1541`, `:1553-1554` | lu |
| I-5 | 🟠 | **Comparaison de setups : sens des écopes de frein contradictoire** entre `setupCompareRules.ts:141` et `setupAudit.ts:78`. Convention du jeu non vérifiée. | — | lu |
| I-6 | 🟠 | **Chronos « 1:60.000 » sans retenue de minute** : heures envoyées à l'IA, voix au millième (rare), rappel de piste, `formatGap(59,9996)` → « 60.000s ». `formatTime` a le correctif. | `postrace-context.ts:91-95` ; `spotter.ts:32-33` ; `useRaceEngineer.ts:168-169` ; `trackRecall.ts` ; `utils.ts:121` | lu |
| I-7 | 🟡 | Duel de secteurs : mauvais secteur nommé (gains de 0,24 et 0,21 s → secteur 2 annoncé). | `engineer/sectorDuel.ts:38-39` | lu |
| I-8 | 🟡 | Dégâts aéro : deux seuils sur la même échelle (hausse ≥ 0,1 = « heavy », < 0,5 = « légèrement touchée »). Échelle du jeu inconnue. | `contactVerdict.ts:22-23` ; `lmuRest.ts:264` | lu |
| I-9 | 🟡 | Deux classes de même rang dites « plus lentes » (LMP2 et LMP2_ELMS). | `rival.ts:66` | lu |
| I-10 | 🟡 | Tour sous la pluie classé contre le classement sec dans le contexte du Coach IA. | `community-context.ts:167-178` | plausible |
| I-11 | 🟡 | Textes des crans décalés si le pilote change de cran avant la première observation. `restTop` non corrigé quand `min ≠ 0`. | `stepLabels.ts:123-130` ; `setupAssistant.ts:217` | plausible |
| I-12 | 🟡 | Falaise pneus à 25 % d'un côté, courbe et alerte à 20 % de l'autre. Température de frein dite « 0 » pour un essieu sans donnée. Retraits du score arrondis séparément (« −13, −13 » pour 75). | `tyres.ts:19` ; `advice.ts:518` ; `answers.ts:637-638` ; `SessionDebrief.tsx:172-174` | lu |

### 2.7 Serveur communautaire et site

Le site (page Classements) est verrouillé : toute modification y est proposée avant d'être faite.

| # | Gr. | Constat | Où | Statut |
|---|---|---|---|---|
| X-1 | 🔴 | **Paliers : la référence tombe sur un seul pilote après un patch du jeu**, et l'app ne lit pas `provisional`. 20 pilotes en 1.42 donnent 78,5 s ; un seul envoi de 90,0 s en 1.50 → référence 90 : un tour de 89 s sort « Alien ». `briefing` prend toutes les versions et renvoie 78,5 sur le même combo. Même cause pour `carIndex` et `driverIndexes` ; D-57 ne fixe pas la version : à trancher. | `community/api/src/insights.ts:105-124`, `:141`, `:323` ; `ohne_speed.ts:349-366` | exécuté |
| X-2 | 🔴 | **Une séance sous la pluie est jugée sur la médiane du sec** : tour pluie de 106 s rangé « slow » (seuil 104,49 s), absent du classement pluie. Contraire à `COMMUNITY-SPEC.md` §3 et §4. | `community/api/src/ingest.ts:148`, `:154` | exécuté |
| X-3 | 🟠 | **App, filtre de classe du classement « toutes classes »** : le serveur rend une ligne par pilote (son meilleur tour) ; le filtre côté client oublie les pilotes multi-classes (« 1 / 1 » au lieu de 2e sur 2). | `Classement.tsx:1010-1021` ; `community/api/src/stats.ts:154` | exécuté côté serveur |
| X-4 | 🟠 | **Rang n+1 sur n** : le temps demandé n'est pas compté dans l'effectif (« 21 / 20 », `top_pct` 105). Repris dans le site, l'app et le contexte du Coach IA. | `community/api/src/stats.ts:362-368` | exécuté |
| X-5 | 🟡 | Rival : « 12 dernières semaines » en compte 11 terminées. | `insights.ts:439`, `:447` | lu |
| X-6 | 🟡 | Meilleur tour local sans filtre d'aides, comparé au classement « propre ». | `community.rs:1809-1817` ; `Classement.tsx:1509` | lu |
| X-7 | 🟡 | Nombre de combos d'un pilote : recherche (tout) et fiche (sec, sans aides) ne comptent pas pareil. | `stats.ts:528-529`, `:546-547` | lu |
| X-8 | 🟡 | Secteurs violets de la page combo : minimum des lignes chargées, pas de tous les pilotes. Même chose pour « Community best sectors » du Coach IA (top 100 et voisins). Écart nul affiché « −0.000 ». | `combo.js:299`, `:279` ; `community-context.ts:137-141` | lu |

Conforme mais à connaître (D-93 §4) : conso et usure partent de la version la plus récente de la
classe ; à chaque nouvelle version du jeu, les chiffres par voiture disparaissent jusqu'à 3 pilotes.

## 3. Causes communes

1. **Tour pris en route ou partiel traité comme un tour complet** : L-2, L-3, L-4, T-1, C-1, C-9.
2. **Tours de stand et tour 1 filtrés à un endroit, pas à l'autre** : S-1, S-3, S-4, S-6, S-7.
3. **Même grandeur, deux calculs** : régularité (3 formules), abandons, écart-type, tours restants,
   relais suivant, seuil de blocage, « meilleur de classe », référence des paliers.
4. **Niveau visé lu comme un ajout, ou l'inverse** : C-2, C-5.
5. **Fréquences d'échantillonnage mélangées** : L-1, T-3, T-4, T-8.
6. **Réécriture de texte par motifs** (unités) : U-1 à U-4.
7. **Dernière version du jeu sans minimum de pilotes** : X-1 et la note D-93.

## 4. Ordre de traitement proposé

1. C-1, C-2 : un faux « Box box » ou une panne au dernier relais.
2. U-1, U-2, U-3, U-4, L-13 : D-97 n'est pas encore publié, à corriger avant.
3. L-2, L-3, L-4 : garde « tour pris en route », sur le modèle de `live_record.rs` et `DeltaRefRecorder`.
4. T-1 : exclure le premier segment partiel (ghost et Coach IA en dépendent).
5. X-1, X-2 : serveur ; X-1 demande une décision sur la version de référence.
6. S-1, S-3, S-7 : une seule définition de la régularité et des « tours propres ».
7. S-2 : décision à prendre sur §3.7.
8. L-1, T-2, T-3 : précision du coach, à valider en piste.
9. Le reste par famille.

Chaque correction laisse un test (consigne « Ne rien casser » d'`AGENTS.md`).

## 5. Décisions à prendre par le mainteneur

- **§3.7, carburant de départ** (S-2) : ne rien afficher quand `fuelUsed < 0` au premier tour ?
- **D-73** (S-8) : « abandons compris » est impossible avec §3.2.
- **D-57 et paliers** (X-1) : quelle version du jeu sert de référence, avec quel minimum de pilotes ?
- **Abandons** (S-5) : DNF seul, ou tout ce qui n'est pas une arrivée ?
- **Marge de fin de course au temps** : doit-elle déclencher un arrêt au dernier tour ?

## 6. Angles morts

- Rien en jeu : signe de `m_local_accel.x`, cadence du scoring, moment où `num_pitstops` et
  `mLapsBehindLeader` changent, comportement de `total_laps` au départ, sens de `mLongitudinalPatchVel`
  (tous les seuils de blocage et de patinage en dépendent), libellés du menu des stands en gallons.
- Non lus ou seulement survolés : `pitTraffic.ts`, `frozenOrder.ts`, `pitEntry.ts`, `forecast.ts`,
  `hazards.ts`, `policy.ts`, `arbiter.ts`, `pitVoice.ts` (hors points cités), `useCornerCoach.ts`,
  `coach/voice.ts`, une partie de `studio3d.ts`, `setups.rs` hors analyse, `regie.rs`,
  `widget_server.rs`, la synchro de `community.rs`, plusieurs scripts du site.
- Règles de mots des unités exécutées en fr, en, de, ru seulement.
- Fuseau réel du Postgres de production.
- Les 3 200 lignes de `useRaceEngineer.ts` n'ont été lues que pour la stratégie, l'énergie et les écarts.

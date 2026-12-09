# LMU 1.5 (spotter + Race Director) vs catalogue de l'app

Sources : `RaceDirector.mas` (transcriptions ci-jointes) + réglages du jeu ; clés `live.*` de `src/i18n/fr.ts`. *« dit » = transcription automatique (Vosk) ou texte du JSON.*

> **Statut (2026-12-08)** : ce tableau a été établi sur le catalogue tel qu'il était avant l'implémentation
> des moments 1.5. Depuis, `src/lib/engineer/raceDirector.ts` + le catalogue couvrent déjà le décompte
> 30 s/10 s, le préavis et le compte à rebours FCY, la piste glissante puis mouillée, la safety car
> (`vScIn`/`vScOut`), le damier, le jaune localisé, les stands et les pénalités : voir l'état à jour et
> la liste des manques restants dans `docs/lmu-1.5/PLAN-AJOUTS-1.5.md` §3.1.

## 1. Moments du directeur de course

| Moment LMU | dit (extrait) | App (`live.*`) | État |
|---|---|---|---|
| Décompte 30 s avant départ | `started of formation live in thirty seconds` | vFlagGreen / vFormation | partiel |
| Décompte 10 s | `formation lapped start in ten seconds` | vFlagGreen | partiel |
| Positions de grille | `all cars to your grid positions for the race start, please` | vFormation | partiel |
| Tour de formation | `follow the car in front, no excessive weaving or erratic braking` | vFormation | couvert |
| Drapeau vert | `green flag` | vFlagGreen | couvert |
| Jaune secteur / virage | `the yellow flag in sector / yellow flag at turn` | vFlagYellow | couvert |
| Secteur dégagé | `clear in sector` | vFlagYellow (fin) | partiel |
| FCY (préparation, compte à rebours, retrait) | `prepare for full course yellow / countdown / removing the safety car` | vFlagFcy | couvert |
| Drapeau bleu | `blue flag, stay on the racing line, allow the other car to pass you` | vBlueFlag / vBlueWarning | couvert |
| Limites de piste (coupure, tour annulé) | `warning for track limits violation / the lap deleted due to track limit violation` | vTrackLimits / vTrackLimitsLast / vTrackLimitsPace | couvert |
| Stand fermé (formation) | `the pit lane is closed during the formation lap` | vPitsClosed | couvert |
| Voie des stands ouverte | `the pit lane is now open` | vPitsOpen | couvert |
| Sortie des stands (feu vert) | `you must drive through the pit lane and wait for the green light at the pit exit` | vPitExitLimiter / vPitGo | couvert |
| Qualif / Hyperpole commencée | `qualifying has started / hyperpole has started` | — | absent |
| Contresens | `you are driving the wrong way, please turn around immediately` | vWrongWay | couvert |
| Phares | `headlights are to be switched on / turn on your headlights / please turn on your headlight` | vHeadlights | couvert |
| Piste humide / pneus pluie | `the track is declared wet, wet tyres are permitted` | vRainStart / vRainStop / vRainHeavier | partiel (pas « pneus pluie ») |
| Piste glissante | `the track surface is slippery, all drivers advised to proceed with extreme caution` | — | absent |
| Appels de phares excessifs | `excessive flashing of headlights, which is not permitted` | — | absent |
| Dernier tour du leader | `leader has entered the last lap` | vFinalLap | couvert |
| Damier / course terminée | `checkered flag, the race has now been completed, return safely to the pit lane` | — | absent |
| Merci de fin de séance | `thank you` | — | absent |
| DQ (drapeau noir) | `black flag on car N / return to the pits immediately` | vDisqualified | couvert |
| Stop & go / DT / temps + raison | `second time penalty added to your next pit stop or the race results…` | vPen_stopGo / vPen_driveThrough / vPen_time | couvert (supérieur) |
| Raisons de pénalité | `for excessive track limits / for speeding in the pit lane / for an unsafe release…` | penCause.* | couvert |
| Voiture N + message | `car [N], [message]` | — (aucun « voiture N ») | absent |
| Classes annoncées | `LMP two / LMP three / LM GT3 / GTE / hypercar / garage fifty six / innovative car` | — | absent |
| Chiffres 0-999 | `zero…nine / ten…nineteen / twenty…ninety / one hundred (and) … nine hundred (and) / thousa` | annonces chiffrées par segments | couvert autrement |

## 2. Spotter côte à côte (transcriptions)

| LMU `engineer_*` | dit | App (`live.*`) | État |
|---|---|---|---|
| `engineer_car_inside` | car inside | vSpotLeft | couvert |
| `engineer_car_outside` | car outside | vSpotRight | couvert |
| `engineer_cars_3_wide_in` | three wide inside | vSpotThree | couvert |
| `engineer_cars_3_wide_mid` | three wide middle | vSpotThree | couvert |
| `engineer_cars_3_wide_out` | three wide outside | vSpotThree | couvert |
| `engineer_clear` | clear | vSpotClear | couvert |
| `engineer_clear_inside` | clear inside | vSpotClearLeft | couvert |
| `engineer_clear_outside` | clear outside | vSpotClearRight | couvert |

## 3. App ≥ LMU (avantage app)

- Causes de pénalité détaillées + purge guidée (`vPenOneLap`, `vPenEnterPits`, `vPenMenuSet`, `vPenaltyServed`).
- Pneus (usure/surchauffe/pressions/stock/crevaison par roue), carburant, trafic, records, débrief de relais.
- Briefing de grille détaillé (`vFormation` avec carburant + conseils pneus).

## 4. Manques (si alignement LMU souhaité)

1. **« Voiture {{n}} » + message** : LMU identifie la voiture (numéro + classe) ; l'app ne le dit pas.
2. **Décompte de départ** (30 s, 10 s, grille, tour de formation) puis vert : seul `vFlagGreen` existe.
3. **Qualif / Hyperpole commencées**, stands ouverts de qualif.
4. **Damier « course terminée, rentrez » + merci**, **piste glissante**, **appels de phares excessifs**.

## 5. Recommandation

L'app couvre déjà l'essentiel du directeur LMU (drapeaux, FCY, bleu, limites, stand, pénalités, pluie), souvent mieux. Pour un alignement, ajouter en priorité les **annonces « voiture N »** et le **décompte de départ**.
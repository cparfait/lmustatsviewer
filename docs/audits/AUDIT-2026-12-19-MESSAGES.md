# Audit complémentaire — cohérence des messages ingénieur et coach — 19 décembre 2026

Complète [`AUDIT-2026-12-19-CALCULS.md`](AUDIT-2026-12-19-CALCULS.md). La question n'est plus « le chiffre
est-il juste ? » mais : **deux messages dits au même instant, ou un message et l'écran, disent-ils la même
chose ?** Et quels messages héritent des défauts de calcul déjà relevés ?

Périmètre : radio de l'ingénieur (annonces et réponses), coach de pilotage, ordres au stand, Coach IA
(contexte en direct et faits envoyés), overlays qui affichent la même grandeur. Aucun fichier de code
modifié par cet audit.

## Comment lire ce rapport

- **Arbre de travail mouvant** : une autre session corrigeait les constats C-1, C-2, C-3, C-8, C-9 et U-*
  pendant cet audit (`strategy.ts`, `pitWindow.ts`, `answers.ts`, `usePitAutoEnergy.ts`, `cautionPit.ts`,
  `rivalStints.ts`, `advice.ts`…). Les constats ci-dessous ont été relus sur l’état du 19/12 en fin de
  journée et la sonde rejouée après ces modifications : ils tiennent.
- **Statut** : « exécuté » = rejoué par une sonde jetable sur les vrais modules (`answerIntent`,
  `buildAnswer`, `computeStrategy`, `PitWindowTracker`, textes français réels) ; « lu » = lecture du code.
- Rien essayé en jeu. Pas de `npm test` lancé : aucun code modifié.

## 0. Sonde exécutée (textes réels, français)

| Cas | « Essence ? » | « Quand je rentre ? » / « Combien d'arrêts ? » | Coach IA (contexte) |
|---|---|---|---|
| P1 — course au tour, 10 tours à faire, 10,5 tours d'essence, réserve 1 tour (défaut) | « Il te faut 1.5 litres de plus pour finir » | « Pas d'arrêt nécessaire, tu as de quoi finir » | `fuel sufficient to the end (healthy margin 1.5 L)` |
| P2 — même course, mi-tour, 9,5 tours d'essence pour 9,5 à couvrir | « Il te faut 3.0 litres de plus pour finir » | « Pas d'arrêt nécessaire » | `fuel sufficient (healthy margin 0.0 L)` |
| P3 — course au temps, autonomie 2,7 tours, mi-tour, tour 10 | « Il te faut 27.9 litres de plus » | « Tu as jusqu'au tour 13 pour ton arrêt » ; annonce au même instant : « Ta fenêtre se ferme : rentre au plus tard dans 2 tours » | `ADD 24.9 L` |

## 1. Ce qui est cohérent

- **Une seule source pour la distance à couvrir** : `computeStrategy().lapsToCover` est lu par la fenêtre
  d'arrêt, « combien d'arrêts », les ordres au stand, l'énergie automatique, le coach (lift and coast), le
  Coach IA et la neutralisation. Le correctif C-1 se propage donc partout d'un coup.
- **Coach et ingénieur sur l'essence** : le lift and coast du coach (`liftCoastMargin`) se tait dès qu'un
  arrêt est requis et reprend le seuil de « je peux pousser ? » (`PUSH_FUEL_MARGIN_LAPS`) : les deux voix
  ne se contredisent pas sur ce point.
- **Écarts** : `scopedPosition` n'annonce un écart au général qu'entre voitures dans le même tour ; la
  posture « bagarre » fait de même.
- **Pluie** : une seule fonction (`nextRain`, `rainEnd`) pour l'annonce, la réponse et le garde-fou.
- **Énergie de l'ingénieur** : `EnergyTracker` ne compte que des tours entiers (trois passages de ligne
  minimum) ; il n'hérite pas de L-4.
- **Sécurité** : l'arbitre laisse passer tout message critique tel quel (« box box », drapeaux).
- **Décimales à la voix** : « 1.5 » est dit « 1 virgule 5 » hors anglais (`voice.ts:1554`).

## 2. Constats

Gravité : 🔴 deux messages contradictoires qui peuvent faire prendre une mauvaise décision ; 🟠
contradiction dans un cas précis ou message trompeur ; 🟡 mineur.

| # | Gr. | Constat | Où | Statut |
|---|---|---|---|---|
| M-1 | 🔴 | **Quatre règles pour « assez d'essence pour finir »**, qui se contredisent au même instant (sonde P1, P2). La réponse « essence » ajoute la réserve réglée (1 tour par défaut) et dit « il te faut 1,5 L de plus pour finir » ; la fenêtre d'arrêt, « combien d'arrêts », « je peux pousser ? », le coach et le Coach IA n'en tiennent pas compte et disent « pas d'arrêt nécessaire » ; le widget Carburant prend une marge fixe d'un tour sur des tours entiers. Pire : pour une question ouverte, `factsBlock` envoie au Coach IA les deux réponses comme « faisant autorité, ne jamais contredire », plus un verdict « suffisant » dans le contexte. | `spotter.ts:217-226` ; `pitWindow.ts:52` ; `strategy.ts:224-252` ; `advice.ts:209` ; `FuelWidget.tsx:65-72` ; `gridBrief.ts:38-42` ; `pitVoice.ts:519` ; `facts.ts:39-60` ; `ask.ts:1094` | exécuté |
| M-2 | 🟠 | **Fenêtre d'arrêt : numéro de tour et « dans N tours » ne partent pas du même point.** Le correctif C-9 a avancé `lastLap` (fraction du tour comprise), pas les annonces : « Tu as jusqu'au tour 13 » et, au même instant, « rentre au plus tard dans 2 tours » (sonde P3). Les seuils « ouverte / se ferme » comptent `floor(autonomie)` sans la fraction. Même écart avec « Box, box ! Rentre ce tour » (autonomie ≤ 1,5 tour) : à 90 % du tour avec 1,4 tour d'autonomie, la réponse dit « jusqu'au tour N+2 ». | `useRaceEngineer.ts:2054` ; `pitWindow.ts:181-187` ; `answers.ts:714-720` | exécuté (P3) ; cas « box » par calcul |
| M-3 | 🟠 | **« Box, box ! Carburant critique » quand c'est l'énergie qui limite** : l'annonce n'a pas de variante énergie, alors que la réponse en a une (« limité par l'énergie »). En Hypercar ou LMGT3, le pilote entend « carburant critique » avec le réservoir à moitié plein. « Fenêtre ouverte / se ferme » ne nomment pas non plus la ressource. | `useRaceEngineer.ts:2051` ; `fr.ts:3197` (et 9 langues) | lu |
| M-4 | 🔴 | **Coach IA en direct, voitures à énergie virtuelle : verdict sur l'essence seule.** `strategyToText` juge l'essence (« fuel sufficient », voire « OVER-FUELED, recommend removing X L ») sous la consigne « trust these numbers » ; la section énergie ne donne que le pourcentage restant, sans conso par tour ni verdict. Quand l'énergie limite, l'IA peut conseiller de retirer de l'essence pendant que l'ingénieur annonce l'arrêt. | `live-context.ts:143-147`, `:201-211` ; `strategy.ts:224-252` | lu |
| M-5 | 🟠 | **Overlay et radio ne mesurent pas l'énergie pareil** : le widget Carburant tire l'énergie par tour de `stepLapRate` (premier intervalle partiel compté, L-4 : « 24 tours ») ; l'ingénieur, de `EnergyTracker` (tours entiers : « 12 tours »). Même écran, même instant, deux autonomies. | `FuelWidget.tsx:35` ; `overlayCalc.ts:195-214` ; `liveRange.ts` | lu |
| M-6 | 🟠 | **Coach IA : chiffres qui ne se recoupent pas.** « Session laps remaining ~11 » (passages de ligne) à côté d'un besoin calculé sur `lapsToCover` (fraction + marge de 0,5 tour), et « OVER-FUELED … for the remaining N laps » où N × conso ≠ le besoin annoncé. Avec la réserve en plus côté radio (P3 : radio 27,9 L, IA 24,9 L). | `strategy.ts:228-249` | exécuté (P3) |
| M-7 | 🟡 | **« Usure pneus critique » sous 20 %, mais « change tes pneus » sous 25 %** (23 % en dur, 27 % en tendre) et perte de temps modélisée avec une falaise à 20 %. En tendre à 22 %, l'ingénieur dit de changer et de ne pas pousser, sans jamais dire « critique ». Voir I-12. | `useRaceEngineer.ts:1022-1029` ; `tyres.ts:19-29` ; `advice.ts:522` | lu |
| M-8 | 🟡 | **Économie « lift and coast » : deux pourcentages possibles.** `pushInput` appelle `saveAlternative` sans la fraction du tour, alors que « combien d'arrêts ? » la passe : « je peux pousser ? » et « combien d'arrêts ? » peuvent annoncer deux efforts différents pour retirer le même arrêt. | `answers.ts:408` ; `answers.ts:731` | lu |
| M-9 | 🟡 | **Ordres « pour finir » : la même consigne donne deux niveaux.** Énergie : l'ordre vocal vise `energyNeed(lapsToCover)` depuis maintenant ; l'énergie automatique (correctif C-2) vise `lapsToCover − reste du tour`. Si le pilote dicte après l'automatique, la valeur change et l'automatique passe la main (`handsOff`). Carburant en niveau absolu : un bout de tour de trop (l'ajout relatif, lui, part de `fuelAtBox`, juste). Marge : 0,5 tour fixe pour l'énergie, réserve réglable pour l'essence. | `pitVoice.ts:390`, `:523`, `:999` ; `usePitAutoEnergy.ts:59-62` ; `pitMenu.ts:32` | lu |
| M-10 | 🟡 | **Coach de pilotage : « 1 dixièmes repris ».** Le verdict « mieux » part dès 0,05 s, arrondi au dixième supérieur (`max(1, round)`) : un gain de 0,05 s est annoncé 0,1 s. La clé `vCornerResolved` prend `d`, pas `count` : pas de singulier. Le bruit de mesure du chrono (L-1, ±0,15 s par virage) dépasse ce seuil ; le test de Welch (t ≥ 2) amortit en partie. | `coach/voice.ts:376`, `:469`, `:707` ; `fr.ts:2271` | lu |

## 3. Constats de l'audit des calculs : messages touchés

| Calcul | Messages qui le disent | État dans l'arbre de travail |
|---|---|---|
| C-1 tour en cours compté | « Box box », fenêtre, « essence ? », « combien d'arrêts », ordres au stand, énergie automatique, lift and coast, Coach IA | corrigé (`strategy.ts`), non commité |
| C-2 énergie au dernier arrêt | toast « énergie réglée à N % » | corrigé, non commité ; voir M-9 |
| C-3 arrêts sous-estimés | « Encore N arrêts », neutralisation « rentre / reste », arrêts des rivaux | corrigé, non commité |
| C-4 relais suivant | « pneus au prochain arrêt », « combien d'arrêts » | non relu |
| C-8 usure oubliée d'ici l'arrêt | « Pas besoin de changer de pneus : ils tiendront le prochain relais » | en cours : la sonde confirme le défaut sans l'argument (aucune roue), corrigé avec (4 roues) ; `answers.ts:805` le passe désormais |
| C-9 dernier tour reculé | « Tu as jusqu'au tour N » | corrigé dans la réponse, pas dans les annonces (M-2) |
| L-2 conso d'un tour pris en route | toute la stratégie à la radio | **amorti en partie** : `guardPerLap` remplace la mesure par la table du jeu si elle s'en écarte de plus de 40 %. App lancée dans les 40 premiers % du tour : mesure gardée, autonomie jusqu'à +67 %, « pas d'arrêt nécessaire » à tort pendant deux tours. Sans table du jeu : tous les cas |
| L-4 taux d'énergie et d'usure | overlays seulement ; l'ingénieur a ses propres suivis (M-5) | non corrigé |
| L-1, T-2, T-5 coach de pilotage | « freine plus tard au 2 » avec les mesures du 1 (chicane) ; « remets les gaz plus tôt » jamais dit ; dixièmes repris (M-10) | non corrigé |
| L-6, I-2, L-11 tours d'écart | « à 1,8 s » pour une voiture à un tour ; « à 1 tour » pour une voiture à quelques secondes | non corrigé |
| C-14 tours restants des rivaux | « il lui reste N arrêts » compté autrement que les nôtres | non corrigé |
| I-12 seuils pneus | M-7 | non corrigé |
| U-1 à U-4, U-7 unités | phrases en impérial, Coach IA | corrigés, non commités |

## 4. Causes communes

1. **Verdict refait à chaque endroit** au lieu d'une fonction partagée : « assez pour finir » (M-1, M-4,
   M-6), « dernier tour » (M-2), effort d'économie (M-8), niveau « pour finir » (M-9).
2. **Correctif appliqué au calcul, pas aux annonces qui recomptent à côté** : C-9 (M-2), C-2 (M-9).
3. **Énergie traitée en second** : textes sans variante (M-3), contexte IA sans verdict (M-4), taux
   différents (M-5).

## 5. Ordre de traitement proposé

1. **M-1 et M-4** : une seule fonction de verdict essence et énergie (marge = autonomie limitante −
   `lapsToCover`), avec la réserve explicite. Réponse en trois cas : il manque X (marge < 0) ; ça passe,
   mais sous ta réserve (0 ≤ marge < réserve) ; ça passe avec N tours de marge. Le contexte IA reçoit ce
   verdict, énergie comprise. **Décision à prendre** : la réserve doit-elle déclencher la fenêtre d'arrêt,
   ou seulement colorer la réponse ?
2. **M-2, M-3** : annonces de fenêtre comptées depuis `lastLap`, et variantes énergie (10 langues, 2-3
   tournures), avant de publier les correctifs C-1 et C-9.
3. **M-5, M-6, M-8, M-9** : aligner sur les mêmes fonctions.
4. **M-7, M-10** : seuils et pluriels.

Chaque correction laisse un test qui rejoue ces cas (sonde P1 à P3) dans `strategy.suite.ts`.

## 6. Suite donnée (19/12, même journée)

| # | État |
|---|---|
| M-1, M-4, M-6 | corrigés : un seul verdict `finishVerdict`, réserve jamais déclencheuse d'arrêt ([D-99](../decisions/D-99-reserve-de-carburant-sans-arret.md)) ; le Coach IA juge la ressource limitante et reçoit la distance à couvrir |
| M-2 | corrigé : annonces comptées depuis `lastLap` ; « se ferme » dit le tour (« au plus tard au tour 13 ») ; « box box » au début du dernier tour bouclable |
| M-3 | corrigé : `vBoxBoxEnergy` (10 langues), préparée d'avance comme `vBoxBox` |
| M-5 | réglé par le correctif L-4 de l'autre session (`stepLapRate`) ; widget Carburant sur `lapsToCover`, marge fixe d'un tour (réserve par défaut) |
| M-7 | corrigé : « usure critique » sous la falaise de la gomme (`cliffFor`) |
| M-8 | corrigé : `pushInput` passe la fraction du tour |
| M-9 | corrigé : énergie et carburant visés au box, réserve du pilote, ordre vocal et automatique alignés |
| M-10 | corrigé : `vCornerResolvedOne` au singulier (10 langues) |

## 7. Angles morts

- Rien en jeu ; aucune réponse de l'IA observée avec un vrai modèle.
- Sonde en français seulement ; les autres langues ne sont vérifiées que par les clés.
- Lus seulement pour ce qui touche aux chiffres dits : `policy.ts`, `arbiter.ts`, `pitEntry.ts`,
  `forecast.ts`. Non lus : `hazards.ts`, `frozenOrder.ts`, `pitTraffic.ts` (hors écarts), `trackRecall.ts`,
  `coachNotes.ts`, le contexte d'après-course du Coach IA.
- Débrief d'après-course et page Stratégie non confrontés à la radio.

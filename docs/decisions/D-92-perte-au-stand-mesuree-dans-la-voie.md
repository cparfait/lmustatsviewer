# D-92 — Perte au stand mesurée à l'horloge de la séance (2026-12-18)

**Décidé le 2026-12-18 par le mainteneur** (« Mesure directe », puis « il faut que ça soit bon à 100 % »),
après le retour d'un testeur : 3-4 arrêts (carburant/VE, pneus, simple passage), rien d'appris.

1. **Avant.** Perte = S3 du tour d'entrée + S1 du tour de sortie − meilleurs secteurs. Il fallait un tour
   propre avant et le tour de sortie bouclé ; un arrêt sur deux était raté s'ils s'enchaînaient ; sans tour
   propre, valeurs fausses ; aucun message en cas d'échec.
2. **Vérifié sur les données du jeu** : dans la télémétrie enregistrée par LMU (`UserData/Telemetry/*.duckdb`,
   Sebring), la distance sur le tour **vaut 0 dans la voie** : rien ne peut se fonder sur la position. Dans
   les résultats (Spa, 08/06/2026), le temps du tour de sortie manque (« --.---- ») alors que l'horloge le donne.
3. **Maintenant** (`src/lib/pitLoss.ts`, `PitLaneTracker`) : les tours touchés par la voie sont chronométrés à
   l'horloge de la séance au passage de la ligne. Perte = Σ tours touchés − nombre × tour normal ; tour normal =
   médiane des 5 derniers tours propres (sans stands, garage ni neutralisation, hors premier tour, ≤ 107 % du plus
   rapide). Temps à l'arrêt = voiture sous 2 km/h ; temps de voie = perte − arrêt. Vérifié sur Monza (26/10/2025) :
   124,01 + 179,83 − 2 × 112,05 = 79,7 s.
4. **Arrêts enchaînés** : un bloc de tours touchés, temps de voie partagé entre ses arrêts. **Sans tour propre**,
   le bloc attend le premier (6 au plus).
5. **Rien de faux plutôt qu'un chiffre douteux** : garage pendant le bloc, neutralisation (phase 6), horloge
   interrompue, vitesse inconnue, voie hors 3-90 s → pas de valeur. Perte > 150 s (réparations) : seul le temps
   de voie est gardé.
6. **Limite assumée** : le « tour normal » est une estimation (médiane de tes tours), à ± quelques dixièmes ;
   le tour de sortie pneus froids compte dans la perte, comme en vrai.
7. **Messages** dans l'app : mesurée (perte et voie), notée en attente, ou non mesurée.
8. **Point de départ : tes courses passées** (accord du mainteneur, « Oui, ajoute-le »). Sans mesure directe pour
   le combo, `historyPitLoss` (`trackRecall.ts`) prend la médiane des pertes du bilan de course (`pitLoss`) des
   5 dernières courses avec arrêt sur ce tracé et cette classe ; rangée à part (`pit_loss_history_map`), jamais
   prise pour une mesure. Même formule que la mesure directe, corrigée dans `stopLosses` : durée d'un tour sans
   temps = écart d'horloge (`et`) ; arrêts dos à dos en un bloc ; arrêt au 1er tour écarté. Sur les courses de
   Cris : Spa dos à dos 186 s (tour commun compté deux fois) → 97 s ; arrêts au tour de sortie sans temps
   désormais chiffrés.
9. **Minimum pour l'historique** : les arrêts eux-mêmes sont regroupés (`pooledPitLoss`, 10 courses, 20 arrêts) :
   dos à dos = un échantillon, hors × 0,6-1,5 de la médiane écarté, au moins 2 arrêts qui s'accordent (deux
   seuls : à 20 % ou 8 s près) ; sinon pas de valeur, on passe au niveau suivant. Même règle prévue pour la
   communauté.

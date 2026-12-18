# D-93 — Données de course de la communauté (2026-12-18)

**Décidé le 2026-12-18 par le mainteneur** (« on peut lancer », « on envoie dès que le joueur partage »).

1. **Ce qui part** : par séance, dans le résumé déjà envoyé (champ facultatif `race`) : perte de chaque arrêt,
   carburant par tour (fraction du réservoir), usure par tour du pneu le plus sollicité, multiplicateurs, gomme,
   nombre de tours propres. Calculé sur le PC depuis les résultats du jeu. **Jamais de télémétrie brute**
   (place, et rien de plus à en tirer pour cet usage). Pas en qualification.
2. **Accord** : celui du partage de classement, sans question à part. Les textes du partage (Config, fenêtre
   d'activation, FAQ du site) disent ce qui part. Les séances déjà partagées repartent une fois, complétées.
3. **Ordre** : mesure du joueur > son historique > communauté > estimation par défaut. La communauté n'écrase
   jamais une valeur du joueur ; sans réseau ou sans assez de données, l'app fait comme avant.
4. **Versions du jeu** : toutes, en remontant depuis la plus récente tant que la médiane ne bouge pas (10 % perte
   au stand, 5 % conso, 15 % usure). Arrêt à la première qui diffère, ou si l'une des deux a moins de 5 valeurs.
   Par sujet, par tracé, et par voiture pour conso et usure. Perte au stand : 12 mois au plus, et version
   précédente admise tant que la nouvelle est vide.
5. **Fiabilité** : 5 séances au plus par joueur et par sujet, 3 pilotes au moins, valeurs loin de la médiane
   écartées (x 0,6-1,5) pour la perte au stand ; conso et usure sur le sec, ramenées en x1.
6. **Où ça sert** : perte au stand (app et overlay), usure attendue par l'ingénieur, feuille de relais (étiquette
   « communauté »). Conso non proposée aux voitures à énergie virtuelle : c'est l'énergie qui les limite.
7. **Ordre de mise en ligne** : serveur d'abord. Un serveur pas à jour refuse le champ `race` : l'app garde la
   séance et réessaie, rien n'est perdu.
8. **Mesures en direct** (ajouté le 2026-12-18) : temps de voie seul, chauffe des pneus, énergie virtuelle par tour,
   absents des fichiers de résultats. Une ligne par joueur, tracé, voiture et version du jeu. La version, le tracé
   et le modèle viennent de la séance du joueur la plus proche (24 h au plus, même livrée) : sans elle, la mesure
   attend. Pas en replay ; chauffe et énergie sur le sec. Chauffe : 2 mesures au moins, 20 % d'écart admis.
9. **Réponses de l'ingénieur** : mesure > table du jeu > essais > communauté. Conso et énergie attendues servent
   **seulement à répondre** (carburant, fenêtre, arrêts, relais, pneus), et l'ingénieur dit d'où vient le chiffre.
   Les alertes et l'énergie automatique du menu des stands n'en dépendent jamais. Le temps de voie de la
   communauté ne sert que sans perte mesurée ni historique du joueur.
10. **Coach IA d'après-course** : conso, usure et arrêts de la séance face à la communauté (`ai/context/community-race.ts`),
    même calcul que le résumé envoyé, verdict calculé par l'app. « Comme les autres » en deçà de 5 % (conso), 20 %
    (usure) et 3 s (arrêt) : c'est la variation d'un même pilote d'une course à l'autre. Pluie : arrêts seulement.
    **Seulement si le pilote partage ses données** (choix du mainteneur) : partage coupé = aucune comparaison.
11. **Moyenne, pas médiane, pour conso et usure d'une séance** : le jeu les écrit sur 256 niveaux (pas de 0,4 %), la
    médiane par tour se trompait jusqu'à 8 %. Usure : moyenne par roue, puis la roue la plus sollicitée. Un tour
    au-delà de 2,5 fois la médiane (blocage, contact) est écarté. Corrigé avant tout envoi réel.

Code : `community/api/src/racedata.ts`, migration 11 `race_data`, `GET /api/v1/combos/race?course=&class=` ;
`community.rs` (`race_summary`, `pending_measures`) ; `src/lib/communityRace.ts`. Mesures en direct : migration 12
`live_measures`, `POST /api/v1/measures`, `src/lib/liveMeasures.ts`, `useCommunityPriors.ts`, `engineer/expected.ts`.

Pas fait : pressions, dangers du circuit, chiffres par virage.

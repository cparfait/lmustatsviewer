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

Code : `community/api/src/racedata.ts`, migration 11 `race_data`, `GET /api/v1/combos/race?course=&class=` ;
`community.rs` (`race_summary`) ; `src/lib/communityRace.ts`.

Pas fait : temps de voie seul (mesuré en direct, absent des fichiers de résultats), mise en température des
pneus, pressions, dangers du circuit, chiffres par virage.

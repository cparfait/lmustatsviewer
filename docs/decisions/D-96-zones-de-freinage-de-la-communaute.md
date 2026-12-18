# D-96 — Zones de freinage de la communauté (2026-12-18)

**Décidé le 2026-12-18 par le mainteneur** (« si c'est possible je suis preneur », « il ne faut pas que ça pèse
lourd », « des joueurs font des courses de plusieurs heures »). Remplace le panneau « Bientôt » de la page combo.

1. **Ce qui part** : pour le tour propre le plus rapide, 4 nombres par freinage (début, vitesse, vitesse mini,
   relâchement), le temps, la longueur du tour et une position de repère. Moins de 1 Ko. **Jamais de télémétrie.**
2. **Un seul tour gardé** par joueur, tracé, voiture et version du jeu : une course de 12 h pèse autant qu'un tour.
   Tampon en mémoire vidé à chaque ligne ; rien n'est écrit si le tour n'est pas plus rapide.
3. **Relevé en roulant**, coach activé ou non, sans l'enregistrement de télémétrie du jeu. Écartés : stands, tour
   annulé, drapeau jaune, piste humide, replay, voiture conduite par l'IA ou un coéquipier.
4. **Un freinage** : appui d'au moins 5 %, pic de 20 %, 15 km/h perdus ; deux appuis à moins de 20 m n'en font qu'un.
5. **Accord** : celui du partage de classement (comme D-93). Textes du partage et FAQ du site complétés.
6. **Affichage** : 3 pilotes au moins, tours à 107 % du plus rapide, zones où freinent 40 % des pilotes. Médiane et
   écart entre quarts. Aucun nom de pilote. Par classe, ou par voiture avec le filtre.
7. **Placement** : la géométrie du jeu ne part pas de la ligne (836 m d'écart à Spa). La position de repère relevée
   vers 500 m cale les deux ; à plus de 40 m du dessin, pas de carte. Circuits de mod : panneau masqué.
8. **Virages** : numéros officiels de l'app (D-94), noms seuls au Mans, sinon rang de la zone.
9. **Mise en ligne : serveur d'abord.** Un serveur pas à jour ignore la mesure entière et l'app la croit reçue.

Code : `src/lib/brakeZones.ts`, `useBrakeZones.ts`, `liveMeasures.ts` ; `community.rs` (`brake_lap`) ; serveur
`brakes.ts`, migration 13 `brake_laps`, `GET /api/v1/combos/brakes` ; site `combo.js`, `assets/tracks/*.json`
(générés par `community/scripts/tracks-from-game.mts`).

# D-136 — « Un ou deux tours de plus » : la conso à viser, dite à la voix (2027-01-01)

**Décidé le 2027-01-01** par le mainteneur (« Oui, dans cet ordre »). Remplace l'économie fixe de 3 % que citait la réponse « je peux allonger ? ».

1. Après le dernier tour possible, l'ingénieur donne la conso à ne pas dépasser pour **un puis deux tours de plus** : en litres au tour avec le pourcentage en moins, ou en pour cent d'énergie au tour face à la conso actuelle, selon ce qui limite.
2. Au-delà de **8 % d'économie** (`SAVE_MAX_PCT`, déjà la limite pour retirer un arrêt), le tour n'est pas proposé. Si c'est déjà le cas du premier, l'ingénieur dit « c'est trop » et de combien.
3. Jamais au-delà de la falaise des pneus (D-105) ni de l'arrivée.
4. La cible est arrondie vers le bas : la tenir suffit toujours.
5. Répond à une question, n'annonce rien tout seul. Pas de « plan A, B, C » : « un tour de plus » se comprend sans y penser.
6. « Deux tours de plus » est compris dans les langues de l'app ; avant, seul « un tour de plus » l'était.

L'overlay Carburant garde son option « Économie (tours en plus) », désactivée par défaut, qui va jusqu'à trois tours.

Code : `stintAdvice` (`engineer/advice.ts`), `extraLapsText` (`engineer/answers.ts`), textes `spStintMore…`. Tests : `advice.suite.ts`, `audit0101.suite.ts`.

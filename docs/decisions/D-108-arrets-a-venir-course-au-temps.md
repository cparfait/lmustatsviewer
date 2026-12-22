# D-108 — Course au temps : les arrêts à venir sont déduits du temps restant (2026-12-22)

**Décidé le 2026-12-22**, demande du mainteneur (« Corrigé tout ») après l'audit du 22/12, point C-03.
Avant, le nombre de tours restants ignorait le temps passé aux stands : 210 tours annoncés pour 207
faits sur 6 h, 412 pour 402 sur 24 h, avec parfois un arrêt de trop.

1. **Ce qui est retiré** : le temps des arrêts encore à faire, pour le leader **et** pour le joueur.
2. **Le joueur** : autonomie et relais mesurés, perte d'arrêt retenue par l'app (`sc.race_stops`).
3. **Le leader et les autres** : relais **estimés**, de même durée que les nôtres, ramenés entre les
   bornes que donnent leurs arrêts déjà faits. Pour la distance à couvrir, un arrêt du leader est
   laissé de côté : mieux vaut un tour d'essence en trop qu'un tour manquant.
4. **Donnée absente** (perte d'arrêt ou relais inconnus) : rien n'est déduit, le calcul d'avant reste.
5. **Inchangé** : D-103, la marge de fin ne provoque jamais un arrêt à elle seule.

Code : `timedRaceLaps`, `carStint` (`src/lib/strategy.ts`), `race_stops` (`liveRange.ts`, `lmuRest.ts`).
Tests : `raceSim.suite.ts` (courses simulées tour après tour).

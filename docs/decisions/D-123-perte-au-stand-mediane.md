# D-123 — Perte au stand : médiane des derniers vrais arrêts, sec et pluie à part

- **Date** : 2026-12-30
- Précise D-92 (mesure à l'horloge) et D-109 (arrêts à venir dans les courses au temps).

## Problème

Un drive-through remplaçait la perte du circuit (22 s au lieu de 60 s). Une réparation réglée au menu comptait à chaque arrêt à venir. Les overlays comptaient 25 s partout (audit du 28/12, C-3 à C-5).

## Décision

1. La perte d'un circuit est la **médiane des 5 derniers vrais arrêts** (au moins 1 s immobile). Un simple passage ne donne que le temps de voie.
2. Mesures sur piste mouillée rangées à part. Sans mesure sous la pluie, celle du sec sert.
3. Le menu du jeu ne vaut que pour le **prochain** arrêt ; les suivants comptent un arrêt type.
4. L'app, les overlays et les pages de widget suivent la même règle.

## Où

`src/lib/storedPitLoss.ts`, `pitLoss.ts`, `lmuRest.ts`, `strategy.ts`, `usePitLossSetting.ts`. Tests : `auditCalc3012.suite.ts`.

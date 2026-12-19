# D-103 — Marge de fin de course au temps : jamais seule cause d'un arrêt (2026-12-19)

**Décidé le 2026-12-19** sur délégation du mainteneur, revue du code de l'audit des calculs.

En course au temps, on compte une demi-tour de marge (`FINISH_MARGIN_LAPS`), parce qu'on ne sait pas au
centième quand le drapeau tombera. Ajoutée à la distance, elle pouvait demander un arrêt pour quelques
dixièmes de litre alors que la voiture finit, comme la réserve avant D-99.

1. La marge entre dans **ce qu'on remet** quand on s'arrête (litres, énergie, ordres « pour finir »).
2. Elle **ne déclenche jamais** la fenêtre d'arrêt ni « box box » : « il manque » seulement si la marge de
   carburant est sous −(marge de fin). Même règle que la réserve (D-99).
3. Course au nombre de tours : marge nulle.

Code : `finishMarginLaps` (`StrategySnapshot`), `stopLapsToCover`, `finishVerdict` (4ᵉ argument)
dans `strategy.ts` ; `answers.ts`, `spotter.ts`, `coach/service.ts`.
Test : `auditCalc.suite.ts`, section « Marge de fin de course au temps ».

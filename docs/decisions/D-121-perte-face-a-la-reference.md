# D-121 — Coach : une grosse perte face à la référence suffit pour parler

- **Date** : 2026-12-30
- Assouplit la règle « moins bon que la référence **et** que d'habitude ».

## Problème

Une erreur refaite à chaque tour devient l'habitude du pilote. Freiner 25 m trop tôt à tous les passages : rien en 12 tours, et l'exercice félicitait (audit du 28/12, A-4).

## Décision

1. Si le virage coûte à lui seul au moins le plancher du niveau (0,4 / 0,15 / 0,1 s), la référence suffit.
2. Seuil élargi sur pneus usés, comme les autres.
3. Sous ce seuil, la double condition reste : elle évite de reprendre un pilote pour un écart sans effet.
4. L'habitude, la dispersion et la vitesse de relais repartent de zéro quand la piste change (pluie, séchage).

## Où

`src/lib/coach/diagnostics.ts` (`lossAlone`), `service.ts` (`rebaseOnTrackChange`). Tests : `auditCoach3012.suite.ts`.

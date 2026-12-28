# D-117 — Ordre du stand : il n'attend le « oui » qu'une fois relu

- **Date** : 2026-12-28
- **Complète** : D-42 (ordres du stand à la voix), qui reste valable.

## Problème

Un ordre donné au freinage était ouvert tout de suite, alors que sa relecture attendait la fin du virage. Le « reçu » que le pilote
répondait à « je te dis ça après le freinage » écrivait donc dans le jeu un ordre jamais entendu (audit du 28/12, R-5).

## Décision

1. Un ordre n'est ouvert qu'à l'instant où sa relecture est dite. Avant, « oui » ou « reçu » n'écrit rien.
2. Une question posée entre-temps ne perd pas l'ordre : sa relecture suit la réponse.
3. Une phrase qui commence par un refus (« non », « annule », « attends »…) ferme l'ordre, et l'ingénieur le dit.
4. L'app ne propose rien au menu (ratio d'essence) tant qu'un ordre du pilote attend, et sa proposition ne s'ouvre qu'une fois entendue.
5. « Enlève 10 litres » part de l'ordre en attente s'il y en a un, sinon du menu.

## Où

`engineer/answerHold.ts` (`HeldOrder`), `engineer/ask.ts` (`sayOrder`), `engineer/answerPick.ts` (`refusesOrder`),
`engineer/useRaceEngineer.ts` (`ratioOffer`), `engineer/fuelLess.ts`. Tests : `audit2812.suite.ts`.

# D-119 — Drapeaux et voitures arrêtées : coupables à la voix, hors course seulement

- **Date** : 2026-12-29
- Complète D-82 §3 (« toujours dits, quel que soit le menu »).

## Problème

« Ne me parle plus des voitures arrêtées », « des drapeaux », « des accidents » : aucun sujet connu, donc toute la radio se taisait.

## Décision

1. Deux sujets de plus à la voix : voitures arrêtées et accidents (`hazards`), drapeaux (`flags`, jaunes de secteur et bleus compris).
2. Ils ne se coupent qu'en essais et en qualif. En course ils sont toujours dits, et l'ingénieur répond qu'il les garde.
3. Partout, même coupés : drapeau rouge, neutralisation, voiture à contresens, dégâts.
4. Pas d'interrupteur dans le menu : la ligne « Sécurité » reste « toujours » et dit seulement ce qui est coupé à la voix.
5. Tout sujet peut être coupé « en essais » ou « en course » seulement. Retenu d'un lancement à l'autre ; « reprends les annonces » ou « remets les drapeaux » les rouvre.
6. « Ne me parle plus du spotter » coupe le spotter, pas la radio.

## Où

`src/lib/engineer/radioMutes.ts`, `radioMuteReplies.ts`, `policy.ts`, `router.ts`. Tests : `fixes2912.suite.ts`.

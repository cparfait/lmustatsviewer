# D-104 — Paliers : version du jeu de référence (2026-12-19)

**Décidé le 2026-12-19** sur délégation du mainteneur, audit
[`AUDIT-2026-12-19-CALCULS.md`](../audits/AUDIT-2026-12-19-CALCULS.md), constat X-1.

Juste après un patch du jeu, la version la plus récente n'a qu'un ou deux pilotes : un seul tour lent y
devenait la référence, et un tour moyen sortait « Alien ».

1. Référence = **la version la plus récente qui a au moins 20 pilotes** (`RANKED_MIN_DRIVERS`, le seuil
   du classement).
2. Si aucune n'y arrive : la version qui a **le plus de pilotes** (la plus récente à égalité).

Code : `latestOf` (`community/api/src/insights.ts`). Test : `insights.test.ts`, « paliers juste après un
patch ».

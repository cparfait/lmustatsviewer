# D-102 — Un abandon, c'est le statut « DNF » du jeu (2026-12-19)

**Décidé le 2026-12-19** sur délégation du mainteneur, audit
[`AUDIT-2026-12-19-CALCULS.md`](../audits/AUDIT-2026-12-19-CALCULS.md), constat S-5.

Le Rust comptait `finish_status = 'DNF'`, le TS « tout sauf une arrivée ». Statuts réels du joueur dans la
base : Finished Normally 52, DNF 24, DQ 3, Driver Swap 1, aucun statut 2. Une disqualification, un
changement de pilote ou un résultat sans statut ne sont pas des abandons.

1. **Abandon = `finish_status === "DNF"`**, partout (app et Rust). Fonction unique `isDnf` (`career.ts`).
2. Les autres statuts ne comptent ni comme arrivée ni comme abandon.

Test : `auditCalc.suite.ts`, section « Abandons : le DNF du jeu seul ».

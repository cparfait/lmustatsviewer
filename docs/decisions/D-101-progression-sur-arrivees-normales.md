# D-101 — Meilleure progression : arrivées normales seules (2026-12-19)

**Décidé le 2026-12-19** sur délégation du mainteneur, audit
[`AUDIT-2026-12-19-CALCULS.md`](../audits/AUDIT-2026-12-19-CALCULS.md), constat S-8.

D-73 disait « abandons compris ». C'est impossible : `progression` n'est calculée que pour
« Finished Normally » (§3.2), et une place d'abandon n'est pas une place gagnée en course.

1. La meilleure progression (accueil, Profil, coach) se calcule sur les **arrivées normales seules**.
2. Le texte de D-73 est corrigé ; le code ne change pas, il appliquait déjà cette règle.

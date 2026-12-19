# D-100 — Carburant de départ : inconnu quand le jeu écrit 50 % pile (2026-12-19)

**Décidé le 2026-12-19** sur délégation du mainteneur (« décide au plus juste des données du jeu »), audit
[`AUDIT-2026-12-19-CALCULS.md`](../audits/AUDIT-2026-12-19-CALCULS.md), constat S-2.

Constat sur la base réelle : au premier tour chronométré, `fuel + fuelUsed` vaut **exactement 0,500**
dans 649 courses en ligne sur 818, et dans **0** course hors ligne sur 934. En ligne, le jeu écrit une
valeur de remplissage, pas le carburant de départ.

1. La règle §3.7 reste `(fuel + fuelUsed) × 100` ; une valeur à 50,0 % (± 0,05) est **inconnue** :
   `start_fuel` vide, affiché « — ». Jamais deviné à partir d'un autre tour.
2. Recalculé au prochain réindexage ; rien à migrer.

Limite : un vrai départ à 50,0 % est aussi effacé. Hors ligne, il n'arrive jamais dans la base.

Code : `is_placeholder_start_fuel` (`indexer.rs`). Test Rust : `start_fuel_placeholder_is_unknown`.

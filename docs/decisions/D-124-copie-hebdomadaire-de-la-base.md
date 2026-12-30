# D-124 — Base : journal vidé à la fermeture et copie chaque semaine

- **Date** : 2026-12-30
- Complète D-106 et D-115.

## Problème

La base n'était jamais refermée proprement : copier `lmu_cache.db` seul perdait les dernières séances (audit du 28/12, B-1).

## Décision

1. Journal `-wal` vidé à la fermeture (1,5 s d'attente au plus), une minute après le lancement, puis chaque jour. Base occupée : l'app se ferme quand même, rien n'est perdu.
2. Une copie `…-hebdo.db` par semaine dans `backups/`, trois gardées. Chacune pèse à peu près autant que la base.
3. Une base sans séance n'est pas copiée : elle chasserait les bonnes copies.

## Où

`src-tauri/src/db.rs` (`flush_on_exit`, `start_maintenance`, `weekly_backup`).

# D-115 — Copies de la base : gardées tant qu'elles contiennent des séances perdues (2026-12-27)

**Décidé le 2026-12-27**, demande du mainteneur (« corrige tout ») après l'audit du 27/12, points D-4 et D-9.
Complète D-106 (copie automatique avant une opération lourde, effacée si elle réussit).

1. **Réindexation** : la copie n'est effacée qu'après une relecture sans erreur, et seulement si elle ne contient
   plus aucune séance manquante (fichier devenu illisible, dossier vidé). Son nom est noté dans la base :
   l'app fermée entre-temps la retrouve au lancement suivant.
2. **Dossier de résultats vidé ou changé** : si plus de la moitié des séances (et au moins 10) n'ont plus leur
   fichier, une copie `…-retrait.db` est faite avant leur retrait, et **gardée**. La règle §3.2 ne change pas : un
   fichier disparu quitte la base. Aucune question posée à l'écran, une ligne dans le journal.
3. **Trois copies au plus par motif** (migration, réindexation, retrait), et non plus trois en tout.
4. **Remise à zéro deux fois de suite** : la bonne copie n'est pas remplacée par celle d'une base vide.

Code : `auto_backup`, `reset_index_in`, `release_pending_backup_if_safe` (`db.rs`), `backup_before_massive_removal`
(`commands/indexer.rs`). Tests : `pending_backup_survives_a_restart`, `backup_with_lost_sessions_is_not_released`,
`backups_are_pruned_per_reason`, `massive_removal_keeps_a_copy_of_the_database`.

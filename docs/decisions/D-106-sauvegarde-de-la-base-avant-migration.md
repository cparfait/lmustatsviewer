# D-106 — Sauvegarde de la base avant une migration ou une réindexation complète (2026-12-19)

**Décidé le 2026-12-19 par le mainteneur** (« Oui, ajoute-la », puis « il faut la supprimer ensuite si
tout va bien »), après l'incident du jour : base locale abîmée, sans aucune copie, réglages et
historique des setups en partie perdus.

1. **Avant une migration** (base remplie dont le rang est derrière l'app) et **avant une réindexation
   complète** (`reset_index`), l'app copie la base dans `backups/` à côté de `lmu_cache.db`
   (`VACUUM INTO` : copie cohérente, même app en marche).
2. **Opération réussie → copie effacée.** Migration : dès qu'elle est passée. Réindexation : à la
   prochaine indexation réussie (`release_pending_backup`, appelée par `sync_index_in`).
3. **Opération échouée ou interrompue → copie gardée**, 3 au plus (les plus récentes).
4. Une copie impossible (disque plein, droits) est journalisée et ne bloque pas l'opération.

Code : `auto_backup`, `needs_migration`, `release_pending_backup`, `drop_backup`, `prune_auto_backups`
(`db.rs`) ; `sync_index_in` (`indexer.rs`). Test : `database_is_backed_up_and_copy_dropped_on_success`.

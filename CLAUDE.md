# Claude — LMU Stats Viewer V3

Les consignes de ce dépôt vivent dans **un seul fichier** : [`AGENTS.md`](AGENTS.md).
Il est commun à tous les assistants (Claude, Codex, autres) — ne rien dupliquer ici.

Résumé, pour mémoire :

1. Lire `SUIVI.md` (≈ 340 lignes), puis **la première entrée** de `SUIVI-JOURNAL.md`.
2. Toute session laisse une entrée datée **en tête** de `SUIVI-JOURNAL.md`, avec une « Prochaine étape ».
3. Toute décision structurante crée un fichier `docs/decisions/D-43-….md` et une ligne dans §2.
4. Toute modification visible par l'utilisateur va aussi dans `src/lib/changelog.ts` (5 langues).
5. La V3 fait foi ; les règles sont verrouillées en `SUIVI.md` §3, pas dans le PHP de la V1.

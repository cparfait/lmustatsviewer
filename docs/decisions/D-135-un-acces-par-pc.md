# D-135 — Partage : un accès par PC, et aucun effacement annoncé s'il n'a pas eu lieu (2027-01-01)

**Décidé le 2027-01-01**, demande du mainteneur (« Corrige la liste ») après l'audit du même jour, point P-1.

Avant : se connecter avec Steam sur un second PC coupait l'accès du premier. Sur celui-ci, « Supprimer mes données » et « Désactiver » annonçaient un succès, alors que le nom et les tours restaient en ligne.

1. **Un accès par PC** : chaque PC connecté au même compte Steam garde le sien. Cinq au plus ; au sixième, le PC vu le moins récemment perd son accès.
2. **Effacer depuis un PC efface tout** et retire l'accès de tous les PC.
3. **Accès refusé par le serveur** : l'app ne dit plus que c'est fait. Elle annonce « Rien n'a été changé sur le serveur » et propose « Effacer avec Steam ». Même règle pour « Désactiver » et le passage en anonyme.

Conséquence à connaître : un ancien PC (vendu, prêté) garde son accès tant que les données ne sont pas effacées. Il peut envoyer des tours, passer en anonyme ou tout effacer, mais pas se connecter à Steam.

Serveur **en ligne depuis le 2027-01-01** (migration 17), avant la 1.2.2. La règle vaut donc déjà pour les joueurs en 1.2.1. Un PC coupé avant cette date doit se reconnecter une fois avec Steam.

Code : `community/api/src/{ingest,steam,migrations}.ts` (table `install_tokens`) ; `src-tauri/src/commands/community.rs` ; `src/components/CommunitySettings.tsx`.
Tests : « deux PC, un compte Steam » (`community/api/test/steam.test.ts`), `a_refused_pc_never_claims_the_data_is_gone`.

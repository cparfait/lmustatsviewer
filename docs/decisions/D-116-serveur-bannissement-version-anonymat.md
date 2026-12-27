# D-116 — Serveur : bannissement qui tient, version du jeu confirmée, nouveau repère en anonyme (2026-12-27)

**Décidé le 2026-12-27**, demande du mainteneur (« corrige tout ») après l'audit du 27/12, points W-1, W-2, W-5 et §3.2.

1. **Compte banni qui supprime ses données** : tout est effacé, sauf l'empreinte de son compte Steam (table `bans`,
   une seule colonne). À la reconnexion, l'installation renaît masquée. Levée : `unban-steam`. La FAQ du site le dit.
2. **« Dernière version » du jeu** : la plus récente qui compte 20 pilotes sur toute la base (règle de D-104). Une
   version inventée par un client ne prend plus la place de la vraie. Conséquence : après une mise à jour du jeu,
   l'étiquette « actuelle » attend 20 pilotes ; les tours, eux, restent au classement tout de suite.
3. **Version peu roulée** : un temps sous 90 % du p1 toutes versions est refusé (97 % sinon, inchangé).
4. **Passer en anonyme change le repère public** (`rotate_tag`, réponse `tag`). L'app n'envoie ce champ qu'au
   passage ; face à un serveur plus ancien (400), elle renvoie la demande sans lui.
5. **Lectures lourdes gardées 45 s en mémoire**, vidées aussitôt à chaque effacement, changement de profil ou
   commande d'administration : effacé ou anonyme, le joueur disparaît tout de suite.

Reste ouvert : une **séance** masquée seule peut revenir après suppression du compte et reconnexion.
Code : `community/api/src/{gameversion,cache,ingest,steam,app}.ts`, migration 15 ; `src-tauri/src/commands/community.rs`.
Tests : `community/api/test/hardening.test.ts`, `going_anonymous_asks_for_a_new_tag`.

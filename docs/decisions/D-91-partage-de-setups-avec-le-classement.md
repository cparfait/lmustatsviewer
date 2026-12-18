# D-91 — Le partage de setups suit le partage de classement (2026-12-18)

**Décidé le 2026-12-18 par le mainteneur** : « ça doit s'activer dès que l'on active le partage de
classement ». Constat : dans la 1.2.0, le partage de setups était une option à part, coupée par défaut
(Config › Setups) ; personne ne l'a vue, aucun setup n'est publié, et la page Setups du site reste sur
« Bientôt disponible ».

1. **Une seule clé.** `FLAG_SETUP_SHARING` vaut désormais `community_enabled`, la clé du partage de
   classement (`configFlag.ts`). Côté Rust, `sharing_token` ne lit plus que `community_enabled`.
   L'ancienne clé `lab_setup_sharing` n'est plus lue.
2. **Plus d'interrupteur.** La ligne « Partage de setups (communauté) » de Config › Setups est retirée.
3. **Rien ne part tout seul.** Publier un setup demande toujours le clic du pilote sur Partager. Seules
   les tables de crans (données du jeu, sans nom ni notes) sont mises en commun automatiquement.
4. **À chaud.** `community.enable`, `disable` et `deleteData` (`api.ts`) préviennent les pages déjà
   ouvertes (évènement `lmusv:config-flag`) : l'onglet Partager et la vue Communauté apparaissent ou
   disparaissent sans relancer l'app.
5. **Site.** Aucun changement : la page Setups passe seule à la liste au premier setup publié.

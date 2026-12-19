# D-98 — Version corrective : une petite page des corrections (2026-12-19)

**Demandé le 2026-12-19 par le mainteneur** (« pour le passage en 1.2.1 on va leur ajouter une petite page pour les
corrections », « pour les autres on laisse comme c'est pour la 1.2.0 », « on ajoute merci aux pilotes de la
communauté pour leur aide »).

1. **Version corrective** : une entrée du journal marquée `patch: true` (`changelog.ts`). La 1.2.1 est la première.
2. **Joueur déjà sur la version complète qui précède** (1.2.0 → 1.2.1) : la fenêtre « Mise à jour installée »
   montre les ajouts de la version corrective en titres courts, puis toutes ses corrections, en entier, sans titre
   ni accroche. Ses autres lignes sont comptées (« Et aussi : 2 changements ») avec le lien vers le journal complet.
3. **Les autres** (venus d'une version plus ancienne, ou dernière version vue inconnue) : la fenêtre de la version
   complète, telle quelle. La version corrective n'est pas montrée par-dessus.
4. **Merci** : la page des corrections porte « Merci aux pilotes de la communauté pour leur aide. » (10 langues).
5. Le journal complet, les notes GitHub et le site ne changent pas : la version corrective y garde toutes ses lignes.
6. **Complément du 2026-12-19** (« le passage 1.2 à 1.2.1 juste les qq ajouts », d'où les ajouts du point 2). Pour
   « ceux qui installent la 1.2.1 » depuis une version plus ancienne, la page de la 1.2.0 cite aussi les unités :
   ligne « Langues et unités », mise en avant, 7ᵉ et dernière montrée (fusionnée avec les langues : 4 lignes au plus
   par thème, D-89). La ligne d'origine reste dans la 1.2.1.

Code : `pendingEntries`, `fixesDigest` (`whatsNew.ts`), `FixesBlock` (`WhatsNewModal.tsx`). Tests : `whatsnew.suite.ts`.

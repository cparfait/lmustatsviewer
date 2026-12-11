# D-48 — Le plugin mémoire reste la source par défaut du live

**Décidé le 2026-12-10 par le mainteneur** (« on laisse le plugin »), après avoir mesuré ce
qui manque sans lui. Complète [D-47](D-47-memoire-native-lmu-source-primaire.md) : la
mémoire native reste disponible, mais elle n'est plus la source par défaut.

1. **Le plugin d'abord** : `rFactor2SharedMemoryMapPlugin64.dll`, celui que l'app installe
   elle-même, reste la source du live. Il est le seul à publier `Extended` (textes du centre
   de messages, dégâts détaillés, vitesse limite des stands) et `Rules` (voiture de sécurité,
   ordre figé, colonnes), que `LMU_Data` ne contient pas.
2. **La mémoire native en repli** : si les maps du plugin sont absentes, l'app reconstruit
   scoring et télémétrie depuis `LMU_Data` ; le direct ne casse donc plus. `LMU_LIVE_SOURCE=native`
   force ce chemin pour les essais, sans désinstaller quoi que ce soit.
3. **Aucun plugin tiers** : la DLL installée par CrewChief (`LMU.3.8…`) n'est ni lue ni
   mentionnée par le code ; celui-ci ne nomme que le plugin que l'app installe.
4. Le guide du plugin reste donc une étape d'installation recommandée, mais son absence
   n'empêche plus le direct : elle retire seulement les messages du jeu et les règles de piste.

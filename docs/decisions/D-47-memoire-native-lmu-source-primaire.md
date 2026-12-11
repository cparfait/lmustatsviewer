# D-47 — Live : la mémoire native de LMU devient la source primaire

et le choix « 4.2 puis 4.1 ».

1. **Source primaire** : `LMU_Data`, la mémoire partagée publiée par le jeu lui-même
   (`Support\SharedMemoryInterface\SharedMemoryInterface.hpp`), devient la source du live
   (scoring, télémétrie, séance, météo, drapeaux, limites de piste, énergie virtuelle).
   Le plugin `rFactor2SharedMemoryMapPlugin64.dll` n'est plus une condition d'utilisation.
2. **Plugin optionnel** : il reste lu, quand il est présent, pour ce que la mémoire native
   ne contient pas — textes du centre de messages (`Extended.mLastHistoryMessage`) et
   règles de piste (`Rules` : voiture de sécurité, ordre figé, colonnes). Sans plugin, ces
   fonctions se taisent ; elles ne disent jamais de valeur fausse.
3. **Migration progressive**, chaque étape derrière un garde-fou de taille
   (`LMU_DATA_SIZE`) et de version (`generic.gameVersion`), avec repli plugin :
   lecture alignée sur les événements de trame (`LMU_Data_HoldEvent` / `_DataEvent`),
   puis scoring natif, puis télémétrie native.
4. **Diagnostic visible** : l'écran Live indique la source réellement utilisée
   (`native`, `plugin`) et l'état de la mémoire native ; aucune valeur n'est affichée
   quand la disposition ne correspond pas.
   analyses restent dans `docs/analyses/`.

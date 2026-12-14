# D-78 — Studio 3D : silhouettes génériques par classe, rouge réservé au freinage (2026-12-14)

**Contexte.** La vue Studio 3D montrait une seule voiture-prototype. Cris a demandé « un modèle
existant, un par classe ». Une voiture de marque modélisée à la main serait une caricature (pas de
plans fiables) ; extraire les modèles du jeu n'est pas couvert par D-75, qui ne porte que sur les
rendus 2D livrés avec l'app.

**Décision.**

- Une silhouette **générique par classe**, modélisée par script Blender
  (`scripts/blender/studio-car.py <sortie> <hypercar|lmp2|lmp3|gt>`) : proportions de la classe,
  jamais la forme d'une voiture de marque. Fichiers `public/models/studio-car-{hypercar,lmp2,lmp3,gt}.glb`.
  Classe lue dans `TelemetryFileInfo.car_class` (`carKind`, `lib/telemetry/studio3d.ts`) ; inconnue → Hypercar.
  Le fantôme prend la classe de la référence.
- Les modèles ont des nœuds animables : `Wheel_XX` (braquage), `Spin_XX` (rotation), matériaux
  `BrakeDisc` et `TailLight` (freinage). Le sens du braquage est appris sur le tour (corrélation volant ↔ lacet).
- Sur la trajectoire 3D, **le rouge est réservé au freinage** dans tous les modes de couleur
  (pédales, vitesse, rapport, gain / perte) : aucune rampe ne l'emploie, la perte de temps est en orange
  (demande de Cris).

**Révisable.** Si des modèles 3D sous licence ou fournis par le studio deviennent disponibles, ils
remplacent ces silhouettes sans changer les noms de nœuds attendus.

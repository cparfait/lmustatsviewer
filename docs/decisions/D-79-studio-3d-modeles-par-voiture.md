# D-79 — Studio 3D : un modèle par voiture, fait main d'après les images du jeu (2026-12-14)

**Contexte.** D-78 avait retenu des silhouettes génériques par classe, faute de plans fiables. Cris
préfère des voitures reconnaissables : « juste prendre les noms des voitures pour trouver des images
pour créer les voitures », puis « s'il y a des éléments du jeu qui peuvent être utiles pour créer le
modèle il faut les utiliser » et « pas de textures, juste une voiture unie ».

**Essais (BMW M4 GT3).**

1. Modèle fait main par script Blender.
2. Génération image → 3D en local (TRELLIS.2, déjà installé sur le PC), une fois sur une photo libre
   (Commons) et une fois sur l'image du jeu.

La photo a donné une voiture déformée (perspective). L'image du jeu a donné la bonne silhouette, mais une
surface facettée, et les roues étaient soudées à la caisse. **Cris garde le modèle fait main.**

**Décision.**

- Une voiture peut avoir **son propre modèle**, fait main par script Blender
  (`scripts/blender/studio-car-<voiture>.py`, outils communs dans `studio_car_lib.py`) ; sinon, la silhouette de sa classe (D-78) s'affiche.
  Correspondance nom → modèle : `carModel` (`lib/telemetry/studio3d.ts`), d'après `car_model` ou
  `car_name`. Le fantôme prend le modèle de la voiture de la référence.
- **Références autorisées** : les images 2D du jeu (`Bin\UI.zip` : vue de trois quarts `frontAngle`, vue
  de dessus `topDownRotated`), dans la lignée de D-75. La vue de dessus sert à relever la largeur de la
  caisse, ligne par ligne. Les photos libres (Commons) servent de complément.
  Les fichiers 3D du jeu (`.mas`) sont chiffrés et signés : on ne les ouvre pas.
- **Forme seule, couleur unie** : aucune texture, aucun logo ni sponsor. La caisse (matière « Body »)
  prend la couleur de l'app. Seules les parties techniques sont sombres : vitres, carbone, pneus.
- Mêmes nœuds et matières animés que D-78 (`Wheel_XX`, `Spin_XX`, `BrakeDisc`, `TailLight`). Cotes
  publiques de la voiture (longueur, largeur, empattement). Environ 25 000 triangles au plus.
- Premiers modèles : BMW M4 GT3 (`studio-car-bmw-m4-gt3.glb`, ~650 Ko, versions LMGT3 et LMGT3 Evo) et
  Chevrolet Camaro ZL1 NASCAR, Garage 56 (`studio-car-chevrolet-camaro-nascar.glb`, ~560 Ko). La Camaro
  n'avait pas de silhouette de classe adaptée (classe « Innovative » → prototype par défaut).

**Révisable.** Droits des constructeurs sur les formes assumés comme pour D-75 (choix de Cris). La
génération par IA reste écartée tant que la surface n'est pas propre.

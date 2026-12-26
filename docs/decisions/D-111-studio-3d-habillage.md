# D-111 — Studio 3D : décor sobre, une couleur par tour aux couleurs de l'app (2026-12-26)

**Contexte.** Cris trouvait notre Studio 3D moins beau qu'un rendu vu en vidéo, alors que le moteur et les
données sont les mêmes. L'écart venait de l'habillage. Demande : refaire l'habillage, sans reprendre les
couleurs de l'autre outil.

**Décision.**

- **Décor** bleu nuit de l'app, bords de piste blancs, vibreurs en deux gris, fondu au loin ; plus de
  quadrillage ni d'herbe. La couleur est gardée pour les tours.
- **Une couleur par tour** (`LAP_COLORS`, `lib/telemetry/studio3d.ts`) : rose de l'app pour mon tour, cyan pour la
  référence. Elle vaut pour la trajectoire, la voiture, les repères de freinage, les étiquettes, le nom sur la
  carte pilote, et la voiture et le fantôme de la carte 2D (la ligne de référence y reste blanche, lisible sur le vert).
- **Coloration « Par tour »**, par défaut. Pédales, vitesse, rapport et gain / perte restent au choix.
- **Peint au sol** : trajectoires en rubans de 45 cm (18 cm en vue embarquée), points de freinage en barres au
  lieu de poteaux.
- **Une étiquette par voiture**, à côté d'elle : vitesse, rapport et pédale pour moi ; écart et pédale pour la
  référence.

**Précise D-78.** Le rouge reste réservé au freinage. En mode « Par tour », la ligne garde une seule couleur au
freinage : il se lit sur la barre et sur l'étiquette. Les autres modes gardent le freinage en rouge.

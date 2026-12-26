# D-112 — Studio : quatre repères par virage, quatre tours, relief ; courbes du coach tirées des données

**Date** : 2026-12-26 · **Demande de Cris** : « Ajoute les repères », puis « fais tout ».

- **Quatre repères par virage** (`cornerMarkers`, `brakeZone.ts`) : début du freinage, frein lâché, point le plus lent,
  retour à fond, avec l'écart en mètres face à la référence (− = plus tôt). Un repère absent d'un tour reste vide.
  Frein relâché puis repris sur moins de 40 m sans reprendre de vitesse = un seul freinage. « À fond » = 85 % tenus
  15 m : le canal du jeu plafonne entre 88 et 98 % en ligne droite.
- **Quatre tours au plus** : le mien, la référence, et deux tours ajoutés (même fichier que l'un des deux), dans le
  Studio seulement. Orange et vert citron ; tous les écarts restent mesurés face à la référence.
- **Murs de relief** sous la piste, en vue d'ensemble seulement ; hauteurs réelles, sans exagération.
- **Courbes du coach** : les virages cités sont lus dans la réponse et l'app trace la vitesse enregistrée. Le modèle
  n'écrit aucun chiffre. Deux courbes au plus.
- **Transfert de charge** au bilan au box : part prise par l'essieu avant, d'après la charge des pneus donnée par le jeu
  en direct. Affichée comme un fait, comparée au relais d'avant ; elle ne choisit pas le réglage proposé, qui vient
  toujours de l'équilibre mesuré. Les fichiers de télémétrie n'ont pas ce canal : rien n'est calculé pour eux.

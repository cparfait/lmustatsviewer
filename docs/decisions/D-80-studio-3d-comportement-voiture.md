# D-80 — Studio 3D : la voiture bouge d'après la télémétrie, glisse estimée (2026-12-14)

**Contexte.** Cris : « est-ce que la voiture a le bon comportement par rapport à la télémétrie, car je
veux voir les glissements de l'arrière ». Jusque-là, la voiture était posée dans l'axe de sa trajectoire,
roues tournant toutes à la même vitesse, sans mouvement de caisse.

**Ce que le jeu enregistre (fichier DuckDB d'un tour de Spa, 101 canaux).** Ni orientation de la caisse
(lacet), ni vitesse latérale, ni angle de dérive : `TCSlipAngle` est un réglage, pas une mesure. En
revanche, à 100 Hz : vitesse de chaque roue (`Wheel Speed`, m/s, ordre AVG, AVD, ARG, ARD) et débattement
de chaque suspension (`Susp Pos`, m, compression positive). L'ordre et le signe ont été vérifiés sur ce
tour : compression à l'extérieur du virage (corrélation 0,79 avec le volant), à l'avant au freinage
(0,74).

**Décision.**

- **Roues** : chaque roue tourne de la distance qu'elle a vraiment parcourue (`wheelTravel`). Une roue
  bloquée s'arrête, une roue qui patine s'emballe. Au-dessus de la voiture, une étiquette signale
  « Blocage avant / arrière » quand une roue tourne 15 % moins vite que la voiture avance, et
  « Patinage » quand une roue arrière tourne 12 % plus vite (`wheelSlipRatio`).
- **Caisse** : roulis et tangage tirés des quatre suspensions, après retrait de la position médiane du
  tour (`bodyMotion`). La caisse bouge seule, les roues restent au sol. En GT, ces mouvements ne dépassent
  guère 1°, ils sont donc **multipliés par 3** à l'écran pour être visibles.
- **Glisse, estimée** (`bodySlip`), pour pallier l'absence de mesure du lacet :
  - le cap de la caisse est reconstruit en intégrant son lacet, lu sur l'écart de vitesse des roues
    arrière divisé par la voie (1,6 m) ;
  - quand une roue arrière patine ou bloque, l'app lit les roues avant, et si les deux essieux glissent,
    l'écart à la trajectoire est gardé tel quel ;
  - glisse = cap de la caisse − cap de la trajectoire ;
  - la dérive de l'intégration est retirée en deux temps : biais moyen, puis médiane glissante sur 10 s ;
  - le sens des roues gauche / droite est appris sur le tour. Si le lacet des roues ne suit pas celui du
    tracé (corrélation < 0,6), l'app n'affiche aucune glisse plutôt que d'en inventer une.

  La voiture pivote de cet angle sur sa trajectoire. Au-delà de 6°, l'étiquette affiche
  « Glisse ≈ x° (estimée) ».
- Chargés en plus pour la vue Télémétrie : `Wheel Speed`, `Susp Pos`.

**Contrôle sur trois tours réels de Spa (2026-06-08).**

- Tour propre : la glisse estimée reste sous 5° dans 99 % des cas, ce qui correspond aux 4-5° habituels
  d'une GT en virage lent. Elle monte à 13° à la sortie de la chicane, avec le volant presque droit.
- Les deux tours avec incident montent à 18° et 50°, au moment et à l'endroit des incidents.
- Roulis réel au 99e centile : 0,8°.
- Tests `maps.suite` : slalom synthétique avec un pivot de 10° retrouvé à ±1,5° ; sens des roues
  inversé ; roues sans rapport avec le tracé, qui ne donnent aucune glisse.

**Limites.**

- L'angle reste approximatif : le rayon effectif des pneus et la voie réelle ne sont pas connus, et la
  trajectoire GPS est enregistrée à 10 Hz.
- Le fantôme bouge de la même façon (roues, caisse, glisse), d'après les canaux de son propre tour (chargés
  comme ceux du tour affiché) ; il n'a pas d'étiquette de blocage ou de glisse, pour ne pas charger l'écran.

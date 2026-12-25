# Tours du banc d'essai des virages

95 vrais tours de Le Mans Ultimate (29 tracés), enregistrés à 50 Hz entre mai et octobre 2026 par
l'auteur de Lap Telemetry, et publiés sous licence MIT : <https://github.com/vasco-duarte-oikosofy/lap-telemetry>
(commit `0ddb568`, fichiers `product/data/reference-laps` et `dev/sessions`). Licence : `LICENSE-lap-telemetry.txt`.

Ce ne sont pas des tours de l'utilisateur de l'app. Ils sont ré-échantillonnés tous les 6 m :
vitesse (km/h × 10), frein et gaz (%), volant (× 100), position x et z (m × 10), temps (ms).
Tours gardés : complets, valides, à moins de 105 % du meilleur tour de la même voiture, 8 au plus par tracé.
L'horloge d'origine avance par pas de 0,2 s environ : les écarts de temps sont justes à quelques centièmes.

Utilisés par `suites/cornerBench.suite.ts`. Tableau détaillé : `CORNER_BENCH=1 npm test`.

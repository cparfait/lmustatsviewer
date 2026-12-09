# D-43 — Alerte de blocage / plat possible retirée

**Décidé le 2026-12-09 par le mainteneur** (« non il est en 1.0.10 donc je pense que ça marche pas et qu'il faut
supprimer ça »).

L'annonce « Gros blocage, plat possible » (famille `tyreEvents`, clé `lock:*`, réglage « Alerte de blocage »
strict/sensible) est **retirée**. Raison : l'app ne mesure pas un plat sur le pneu, elle le déduisait d'un long
blocage, et l'annonce se déclenchait encore sur des pneus intacts même en mode strict. Une alerte fausse coûte
plus cher que pas d'alerte : un vrai plat se sent dans la voiture.

Ce qui reste de la famille : pneus sales (« tu ramasses des débris ») et prise de nouvelles après un choc.
Le coach par virage ne signale plus de blocage quand c'est l'ABS qui module (déjà en place).

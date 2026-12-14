# D-76 — Courses coupées par une reconnexion : reliées, jamais fusionnées (2026-12-14)

**Contexte.** Une course en ligne interrompue par une déconnexion laisse deux fichiers de résultats
(ou plus). La base réelle en contient deux cas : Spa (séances 1136 et 1137) et Watkins Glen (1163 à 1165).

**Décision.**

- Les fichiers d'une même course sont **reliés à la lecture** (`session_links.rs`) : bandeau
  « Partie N » dans le détail de séance et bilan (arrivée de la dernière partie, meilleur tour,
  tours cumulés sans doublon). Rien n'est modifié en base ; « Ne pas relier » masque le lien.
- Règle (toutes les conditions) : courses en ligne de même type, même circuit et même tracé ;
  même heure de départ serveur à 120 s près ; joueur présent dans chaque fichier ; au moins 50 %
  de pilotes communs ; fichiers écrits à moins de « durée prévue + 2 h » d'écart.
- Les statistiques globales comptent toujours chaque fichier comme une séance.

**Écarté.**

- Fusion des tours : le fichier suivant reprend les premiers tours des autres pilotes, avec des
  heures et chronos décalés ; les mettre bout à bout les compterait deux fois.
- Critère « départ peu après la fin du premier » : il reliait deux manches enchaînées sur un même
  serveur (Monza 1101 et 1102).

**À décider plus tard.** Dédoublonner les courses reliées dans les statistiques globales.

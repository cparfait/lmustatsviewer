# D-73 — Accueil : résultats de course en ligne et week-end séparés (2026-12-13)

**Contexte.** Demande de Cris : « pour les stats il faut faire la différence en ligne et week-end ».
Le bandeau de l'Accueil (§3.4) mélangeait les portées : « Meilleur résultat » ne comptait que
l'en ligne, alors que Podiums, Victoires, Top 10 et Meilleure progression additionnaient en ligne
et hors ligne.

**Décision.**

- Records et Combos explorés restent une seule valeur (temps au tour, pas de résultat de course).
- Meilleure progression, Meilleur résultat, Podiums, Victoires, Top 10 : deux valeurs par tuile,
  « En ligne » (ambre, `setting = 'Multiplayer'`) puis « Week-end » (bleu, tout le reste), mêmes
  couleurs que les cartes du Profil. Jamais de total additionné.
- Mêmes règles qu'au Profil : arrivée normale pour les positions ; la progression est la plus forte
  d'une **course** (abandons compris, comme `bestProgression` §3.4), par portée
  (`online_best_progression`, `offline_best_progression` dans `get_dashboard_stats`).
- Les champs globaux (`best_progression`, `podiums`, `wins`, `top10`) restent calculés : le coach
  et le Profil s'en servent.

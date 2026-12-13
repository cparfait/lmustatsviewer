# D-57 — Index voitures : médiane de tous les pilotes (2026-12-12)

**Décidé le 2026-12-12 par le mainteneur.** Cris : « il faut prendre TOUS les temps pas seulement
les 3 premiers », puis « je pense que oui car on parle de classement de la commu ».

1. Sur chaque tracé, le temps d'une voiture est la **médiane des meilleurs tours de tous ses
   pilotes** (un tour par pilote, comme partout), et non plus la moyenne de ses 3 pilotes les plus
   rapides (`community/api/src/insights.ts › carIndex`, `CAR_TOP_N` supprimé).
2. **Médiane plutôt que moyenne** : tous les temps comptent, mais un tour très lent isolé (pilote
   qui découvre, tour gêné) ne tire pas la voiture vers le bas.
3. **Lecture** : l'index mesure le rythme réel de la communauté avec chaque voiture (voiture *et*
   pilotes qui la choisissent), pas le potentiel pur de la voiture. Une voiture très roulée par des
   débutants paraît plus lente qu'elle ne l'est entre les mains d'un rapide.
4. Réponse de l'API : `method: "median_all"` remplace `top_n`. Test `index des voitures` : une
   voiture à 5 pilotes que la moyenne des 3 meilleurs aurait classée 2e passe 3e.
5. Effet en ligne seulement après déploiement de l'API communautaire.

# D-127 — Textes de l'IA vérifiés avant affichage, réflexion courte pour les analyses

- **Date** : 2026-12-30
- Complète D-41 et D-125. Demande de Cris : « corrige je veux du 100% fiable, ne jamais rien inventer ».

## Problème

Banc du jour, course fictive, prompts de l'app (étude : `docs/analyses/ETUDE-MODELES-COACH-2026-12-30.md`) :

- Des modèles inventaient : « 67 km/h », « 104 km/h », virages « Madsik » et « Malorda », pneus « trop froids » sans température. La radio était contrôlée (`voiceGuard`), pas les analyses écrites.
- Notre propre consigne donnait un exemple chiffré (« vise 92 km/h à la corde au lieu de 86 ») : un modèle l'a recopié comme un conseil.
- 8 modèles sur 18 rendaient une analyse complète vide, et facturée : réflexion laissée libre, budget épuisé.

## Décision

1. **Contrôle par le code** de tout texte d'IA écrit : analyses, réponses du coach (direct compris), comparaison et audit de réglages, test de Configuration. Une phrase est retirée, avec la fin de sa ligne, si elle contient :
   - un chiffre absent des données (ni égal, ni arrondi, ni calculé entre deux chiffres cités dans la même ligne, ni écart à un temps de référence), ou d'une autre grandeur ;
   - un temps donné au mauvais secteur ou au mauvais tour ;
   - un virage ou un nom propre absent des données ;
   - une cause que rien ne mesure, sauf si elle est dite supposée.
   Rubriques, tableaux, graphiques et objectifs suivent la même règle.
2. Le contrôle passe **avant** l'affichage, la lecture à voix haute, la copie et l'épinglage. Le nombre de passages retirés est affiché sous la réponse. Rien n'est réécrit.
3. Une cible est une valeur déjà présente dans les données (meilleur secteur, tour optimal). Exemples chiffrés retirés des consignes, dans les 10 langues.
4. **OpenRouter et Kilo** : analyses en réflexion courte (`low`), marge portée à 4 096 jetons, et une seule relance sans réflexion si rien n'est écrit.

## Limites

- Une interprétation fausse **sans chiffre, sans nom et hors des causes surveillées** n'est pas détectée. Un nombre en toutes lettres (« deux secondes ») non plus.
- Un vrai chiffre attribué à la mauvaise chose n'est vu que pour les secteurs et les tours. Exemple réel (DeepSeek) : les secteurs du pilote présentés comme ceux de la classe.
- En allemand, un nom propre inventé n'est reconnu que près du mot « Kurve » ou s'il figure dans notre liste de virages.
- Un calcul juste dont les deux chiffres ne sont pas cités est retiré : on préfère perdre une phrase.

## Où

`src/lib/ai/writtenGuard.ts`, `coach.ts` (`converseStream`, `checkWritten`), `providers/openai-compat.ts`. Tests : suite `writtenGuard`.

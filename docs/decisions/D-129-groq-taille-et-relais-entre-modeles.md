# D-129 — Groq : demandes raccourcies, relais entre ses modèles

- **Date** : 2026-12-30
- Complète D-41 et D-128. Demande de Cris : « Fais les deux ».

## Constat (`npm run ai:bench -- limits`, clé de Cris)

- 7 000 tokens en entrée et 8 000 au total par minute, 100 demandes par jour, **par modèle**.
- Analyse de l'essai : 6 674 tokens. Une longue course peut en faire 11 000 et une suite d'analyse 8 000 (calculé) : refusées.

## Décision

1. **Taille maximale par service** (`maxInputChars`, Groq : 17 000 caractères, consignes comprises). Appliquée à l'envoi (`fitInput`), pour ce service seulement : un relais vers un autre reçoit la demande entière.
   - Partent dans l'ordre : rubriques les moins utiles, vieux échanges du fil, puis le reste des données. Jamais les consignes ni la dernière question.
   - Encore refusée pour sa taille : un seul autre essai, réduit d'après les chiffres du refus (« Limit 7000, Requested 7158 ») avec 5 % de marge ; 65 % s'il n'en donne pas.
2. **Relais entre modèles** (`perModelQuota`, `withModelQuota`) : quota atteint sur le modèle choisi, un autre modèle connu de Groq répond, même clé. Le modèle épuisé est mis de côté le temps annoncé par le refus (1 min à défaut, 1 h au plus). Les trois épuisés : autre service, comme avant.
3. Suit le réglage « Bascule » : coupé, un seul modèle est essayé.

## Essai réel (même jour, `npm run ai:bench -- long`)

- Longue analyse (31 479 caractères) : refusée à 16 872 (7 158 tokens, texte dense en chiffres), réussie au second essai, encore à 65 % ce jour-là.
- Suite d'analyse aussitôt après : Qwen à sa limite, réponse de gpt-oss-120b. Question radio ensuite : réponse de gpt-oss-20b.

## Limites

- La réduction d'après les chiffres du refus est testée hors ligne seulement.

- Le nombre de tokens est estimé d'après les caractères (2,4 à 3,3 par token aux essais).
- Une analyse raccourcie a moins de détails ; le modèle est prévenu des rubriques retirées.

## Où

`context/budget.ts`, `freeFallback.ts`, `coach.ts`, `providers/free.ts`, `errorKind.ts`. Tests : suite `freeai` (`ai.groq.*`).

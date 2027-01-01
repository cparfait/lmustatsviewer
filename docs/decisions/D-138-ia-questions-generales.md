# D-138 — IA à la radio : questions générales, limite des stands, dictée redite (2027-01-01)

**Décidé le 2027-01-01** par le mainteneur (« Fais les trois »), après « j'ai l'impression que l'IA ne répond qu'à des choses bien définies ».

Constat, journal du 31/12 : trois réponses de l'IA, aucune utile. Deux dictées ratées, et la limite de vitesse des stands, que le jeu donne mais que l'IA ne recevait que dans la voie des stands. En plus, « comment chauffer mes pneus ? » lisait l'état des pneus, et « la différence entre medium et hard » partait en ordre de stand.

1. **Limite des stands** jointe à l'IA sur toute la piste, quand le jeu la donne.
2. **Questions générales** (définition, fonctionnement, utilité, différence, façon de faire) : à l'IA quand elle est branchée, sans passer par le tri des sujets. Elle répond avec ses connaissances, **sans chiffre** et sans prétendre l'avoir mesuré.
3. **Ce qui reste au moteur** : toute question sur l'état de sa propre voiture (« comment vont mes pneus ? »), les écarts entre pilotes, les conseils mesurés (« comment aller plus vite ? »), les commandes.
4. **Une question générale n'est jamais un ordre de stand**, avec ou sans IA.
5. **Dictée ratée** : l'ingénieur redit ce qu'il a entendu avant de faire répéter, avec ou sans IA. Dix mots au plus, jamais un juron.
6. **Le contrôle des réponses** reste : un chiffre absent des données est toujours retiré.
7. **LMU seulement**, et l'endurance qu'il simule (WEC, ELMS, IMSA, 24 Heures du Mans). Tout le reste est dehors, même en comparaison : autre championnat (F1, IndyCar, MotoGP ou n'importe lequel), autre sport, autre jeu. C'est une règle d'inclusion : une liste d'exclus aurait toujours un trou.
8. **Questions de base** (sous-virage, freiner, relais) : réponse libre. **Le reste** s'appuie sur nos fiches : lexique LMU, effet des réglages, règles des catégories (Hypercar, LMP2, LMP3, LMGT3, GTE, et la « NASCAR », la Camaro du Garage 56). Hors fiches et pas certain : il dit qu'il n'est pas sûr.
9. **Idées fausses connues** retirées par le code, pour ces questions seulement : changer la pression pour chauffer les pneus, DRS, pneus intermédiaires, autre championnat. Si rien ne reste, l'app dit la phrase de sa fiche, ou qu'elle n'est pas sûre.
10. **Lexique** : n'y mettre que du vérifié, sans chiffre. Ce qui n'est pas confirmé dans LMU est écrit comme tel (graining).

Limite : une explication fausse qui n'est ni dans nos fiches ni dans la liste passe encore. Chaque erreur trouvée en jeu devient une fiche et une question piège du banc (`npm run ai:bench`, ou en dev : Configuration › Maintenance › Outils de développement › Banc du Coach IA).

Sans IA branchée, « comment chauffer mes pneus ? » donne toujours l'état des pneus.

Code : `engineer/knowledgeAsk.ts`, `engineer/ask.ts`, `engineer/askRules.ts` (`heardQuote`), `ai/prompts/briefs.ts` (`KNOWLEDGE_BRIEF`), règle 11 de `ai/prompts/radio*.ts`, `ai/context/live-context.ts`. `ai/knowledge/lmu-glossary.ts`, `ai/voiceMyths.ts`. Tests : `knowledge.suite.ts`, pièges dans `ai/bench/reference.ts`.

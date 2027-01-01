# D-142 — Slicks, pneus froids, ABS : l'app corrige l'IA (2027-01-01)

**Décidé le 2027-01-01** par le mainteneur (« comment corriger ? »), sur trois erreurs du petit modèle relevées au banc.

Constat, en rejouant ces mauvaises réponses dans la chaîne complète, neuf langues : pas une affaire de modèle. L'app laissait passer, ou se trompait avant l'IA.

1. **« Je passe en slicks ? » est une demande de conseil.** Elle était prise pour un ordre de stand en français, espagnol, allemand, italien et portugais, et allait à l'IA en anglais, polonais et russe. L'app répond, dans tous les modes, avec l'humidité mesurée : garde les pneus pluie, reste en slicks, change, ou c'est déjà fait.
2. Sans « ? » ni « est-ce que je dois », « je passe en slicks » reste un ordre, relu. « Tu peux mettre les slicks ? » aussi.
3. **« Oui, ils sont froids » à 87 degrés** : le contrôle regarde aussi la question, qui nomme les pneus. L'app dit la mesure à la place. En mode normal, elle répondait déjà elle-même.
4. **ABS dans une LMP2, LMP3 ou GTE** : si l'IA oublie que la voiture n'en a pas, l'app le dit en premier.

Règle : une erreur de l'IA qu'une donnée du jeu ou une règle de classe peut contredire se corrige dans l'app, pas dans la consigne.

Le banc interroge le modèle seul : ces questions peuvent y rester fausses, l'app les corrige ensuite.

Code : `engineer/compoundAsk.ts`, `tyreTempLie` (`ai/voiceGuard.ts`), `asksMissingAbs` et `saysNoAbs` (`ai/knowledge/lmu-glossary.ts`), `engineer/ask.ts`. Tests : `knowledge.suite.ts`.

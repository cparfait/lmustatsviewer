# D-143 — « J'ai l'arrière qui décroche » : où dans le virage, puis un conseil (2027-01-01)

**Décidé le 2027-01-01** par le mainteneur (« fais les trois »). Constat : sans défaut mesuré, l'ingénieur répondait seulement ce qu'il ne voyait pas. Jusque-là, aucun conseil sans mesure.

1. Défaut mesuré, ou expliqué par la température des pneus : réponse habituelle, inchangée.
2. Sinon il demande « en entrée, au milieu ou en sortie de virage ? ». La réponse vaut 45 secondes ; toute autre phrase ferme la question.
3. Le moment est déjà dit (« je survire en sortie ») : conseil tout de suite. « Au freinage » demande quand même la précision.
4. Le conseil est un geste de pilotage, puis un réglage **au conditionnel** (« si ça continue, à essayer au garage »), seulement si le setup chargé est lu et que le réglage n'est pas en butée.
5. Pas de seconde question pendant qu'un ordre de stand attend son « oui ».
6. Réponse de l'app, avec ou sans IA, sauf en mode « tout à l'IA ». Ce conseil vient du ressenti du pilote : l'app ne dit jamais qu'elle a mesuré le défaut.

Code : `carFeel.ts` (`parseFeelPhase`, `advisedPhase`), `answers.ts` (`feelToAsk`, `feelAdvice`), `ask.ts`. Tests : `planFeel.suite.ts`.

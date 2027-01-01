# D-144 — « S'il pleut, pneus pluie » : une consigne pour plus tard (2027-01-01)

**Décidé le 2027-01-01** par le mainteneur (« fais les trois »). D-42 et D-117 restent valables.

1. Trois conditions, celles que le jeu donne sans ambiguïté : **il pleut**, **la piste est sèche**, **course neutralisée**. Une autre (« si les pneus sont morts ») n'est pas retenue.
2. L'ingénieur confirme ce qu'il a retenu et dit que rien ne change au stand. Une question (« s'il pleut je mets quoi ? ») n'est pas une consigne.
3. La condition arrive et tient 3 secondes : il repose l'ordre. **Le menu n'est écrit qu'après le « oui ».** Pas entendu : reposé au bout de 40 secondes, 5 essais au plus.
4. Un ordre attend déjà, voiture arrêtée au stand ou coéquipier au volant : la consigne patiente.
5. Condition déjà vraie quand le pilote parle : l'ordre est relu tout de suite. Exception, « si la piste sèche » dit au sec en slicks : il faut d'abord qu'elle ait été mouillée.
6. Une consigne par condition, la nouvelle remplace. « Oublie la consigne », « annule mes alertes » ou une nouvelle session l'effacent.
7. Écriture dans le jeu coupée, ou « on rentre » : simple rappel, avec les mots du pilote.

Écarté : régler le menu tout seul quand la pluie arrive. Une averse courte ou une phrase mal entendue changerait l'arrêt sans accord.

Code : `conditionalOrder.ts`, `planOffer.ts`, `ask.ts`, `useRaceEngineer.ts`. Tests : `planFeel.suite.ts`.

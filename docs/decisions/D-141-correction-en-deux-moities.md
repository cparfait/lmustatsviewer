# D-141 — Ordre au stand : les deux moitiés d'une correction, toujours relu (2027-01-01)

**Décidé le 2027-01-01** par le mainteneur (« fais les trois »). Complète D-140 et **remplace sa règle 2**.

Constat : « prépare 40 litres et 4 pneus neufs », puis « garde les pneus et mets-en seulement 25 » n'était pas compris en entier.
Et après une question bien comprise, l'ordre n'était plus relu : le « oui » suivant pouvait porter sur un ordre oublié.

1. Une correction d'essence peut contenir autre chose (« garde les pneus », « répare tout ») : les deux s'appliquent, le reste de l'ordre est gardé, et le tout est relu. Toutes les langues de l'ingénieur.
2. « Seulement 25 » corrige aussi la quantité.
3. Tant qu'un ordre attend, **toute** autre réponse se termine par sa relecture. Le « oui » porte toujours sur ce qui vient d'être dit.

Limite connue : « mets 40 litres et donne-moi l'écart devant » ne garde que l'ordre.

Code : `orderAmend.ts` (`amendedWithRest`), `ask.ts` (`orderFix`, `recalled`). Tests : `planFeel.suite.ts`, `orderFix.suite.ts`.

# D-140 — Ordre au stand mal corrigé : il est relu avant le « oui »

- **Date** : 2027-01-01
- **Complète** : D-42, D-117, D-122, qui restent valables.

## Problème

« Mets 40 litres », « mets-en 30 » : l'ingénieur répondait « pas compris », l'ordre de 40 litres attendait toujours, et le « oui »
suivant l'écrivait. Même chose avec « la moitié suffit », ou après « tu veux dire : météo ? ».

## Décision

1. Un ordre attend et la phrase n'est pas comprise (ou seulement devinée) : la réponse se termine par l'ordre relu,
   « Ton ordre attend toujours : 40 litres. Dis oui, ou corrige-moi ». Avec ou sans IA, IA en panne comprise.
2. Une question bien comprise garde sa réponse seule, sans relecture en plus. *(Remplacé par D-141 : l'ordre est relu après toute autre réponse.)*
3. Pas de « tu veux dire… ? » pendant qu'un ordre attend : un « oui » ne peut répondre qu'à une question.
4. Un verbe et un nombre sans unité (« mets-en 30 ») corrigent l'essence de l'ordre, le reste est gardé. Avec l'unité
   (« mets 30 litres »), c'est un ordre entier qui remplace l'ancien (D-122).
5. « La moitié » seule : la moitié de l'ordre qui attend. « La moitié du réservoir » : la moitié du réservoir, comme avant.
6. « Enlève 10 litres et mets 25 à la place » : 25 litres, pas un retrait.

Écarté : annuler l'ordre dès qu'une phrase n'est pas comprise. Un bruit dans le micro l'aurait fait perdre.

## Où

`src/lib/engineer/orderAmend.ts` (`amendedAmount`, `carryUnit`), `pitVoice.ts` (`planHalf`), `ask.ts` (`recalled`, `withRecall`),
`pitOrderFlow.ts` (`waitingPitOrder`), texte `live.spPitOrderStill`. Tests : `orderFix.suite.ts`.

# D-122 — Ordres au stand : « et… » complète l'ordre en attente

- **Date** : 2026-12-30
- Complète D-42 et D-117.

## Problème

« Mets 20 litres », puis « et change les pneus » : seul le second ordre était gardé, l'essence était perdue sans le dire.

## Décision

1. Une phrase qui commence par « et » (« and », « y », « und »…) s'ajoute à l'ordre en attente.
2. Sans ce mot, le nouvel ordre remplace l'ancien, comme avant : le pilote s'est repris.
3. Même réglage demandé deux fois : le dernier l'emporte.
4. L'ordre complet est relu, et attend un seul « oui ». Rien n'est écrit avant.

## Où

`src/lib/engineer/quickAsk.ts` (`addsToOrder`), `pitVoice.ts` (`stillPending`). Tests : `auditEngineer3012.suite.ts`.

# D-45 — Le service de la pénalité s'écrit sans relecture (exception à D-42)

**Décidé le 2026-12-09 par le mainteneur** (revue de l'audit des modes : « corrige tout »).

**Exception assumée à D-42** : les *ordres du stand dictés à la voix* restent relus puis écrits après le
« oui ». En revanche, **quand le jeu notifie une pénalité** (stop-and-go, drive-through), l'app écrit
elle-même le menu des stands pour la purge, **sans demander confirmation** (`src/lib/engineer/pitVoice.ts`, `servePenaltyInMenu`, appelée par `useRaceEngineer.ts` à la réception du message du jeu).

Pourquoi : la purge a une fenêtre courte et coûte cher si elle est manquée (tour supplémentaire, puis
disqualification). Une relecture vocale (« je mets la purge, dis oui ») ajouterait un aller-retour pendant
lequel le pilote peut ne pas répondre, et la pénalité ne serait pas servie. Le pilote garde la main : il
peut changer le menu lui-même, et l'ordre en attente (essence, pneus) est mis de côté puis restauré
(`restoreDeferredMenu`).

Portée : uniquement l'écriture du **service** de la pénalité. Toute autre écriture dictée par le pilote
reste soumise à D-42 (relecture + « oui »). Les écritures restent conditionnées au réglage
`gameWrites` (désactivé par défaut) et tracées dans le journal radio.

# D-126 — OVHcloud et LLM7 retirés des fournisseurs gratuits

- **Date** : 2026-12-30
- Complète D-41 et D-125. Demande de Cris : « Retire-les ».

## Problème

Essais du jour, sans clé, avec une demande de la taille d'une analyse (données inventées) :

- **OVHcloud** : Qwen 3.8 refuse au-delà de 1 000 caractères (« Prompt too long, max size allowed for unauthenticated users ») ; Llama 3.3, gpt-oss-120b et Qwen 3.5 presque toujours en 429.
- **LLM7** : 429 à chaque essai, quota gratuit épuisé.
- **Kilo** : irrégulier, 3 réponses sur 3 (13 à 24 s), puis 0 sur 2.

## Décision

1. OVHcloud et LLM7 ne sont plus proposés à l'ajout et ne servent plus de relais (`freeTier.dropped`).
2. Un joueur qui les a déjà garde sa carte et sa clé. Sans clé, la carte et l'erreur disent de changer de fournisseur ; la bascule part toujours d'eux vers un autre.
3. Kilo reste, présenté « pour essayer », réponses irrégulières.

## Où

`src/lib/ai/providers/free.ts` (`DROPPED_FREE_PROVIDERS`), `freeFallback.ts`, `coach.ts`, `AiProvidersPanel.tsx`. Tests : suite `freeai`.

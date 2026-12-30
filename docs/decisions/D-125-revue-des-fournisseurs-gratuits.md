# D-125 — Fournisseurs IA gratuits : revue du 30/12 et modèle par défaut

- **Date** : 2026-12-30
- Complète D-41 (sélection, bascule). Demande de Cris : « on s'appuie sur un projet pour les fournisseurs gratuits, mets à jour ».
- Source : `awesome-free-llm-apis` (état du 2026-12-22), recoupée avec les catalogues en direct et les pages officielles.

## Décision

1. **Plus gratuits** : Hugging Face (« Monthly Credits: None ») et Mistral (clé réservée à un forfait avec accès API, moyen de paiement demandé). Ils restent proposés avec les classiques, sans étiquette ; clés et réglages des joueurs gardés.
2. **Limites** : Groq 10 req/min, 100 req/jour, 8 000 tokens/min. Google, NVIDIA et LLM7 n'en publient pas : l'app écrit « limites non publiées » au lieu d'un chiffre périmé.
3. **Z.ai** : trois modèles gratuits nommés (GLM-4.7-Flash, GLM-4.5-Flash, GLM-4.6V-Flash). « Flash » dans le nom ne suffit plus : GLM-5.3-Flash et les FlashX sont facturés.
4. **LLM7** : une clé est facturée ; la bascule appelle donc sans clé, comme pour OVHcloud.
5. **Modèle choisi d'office** : chez OpenRouter et Z.ai, leur modèle gratuit ; dans une offre toute gratuite, le plus récent des modèles **connus de l'app**. Avant, le plus récent du catalogue : un modèle payant (OpenRouter), de code (NVIDIA) ou inconnu (OVHcloud). Un choix déjà fait n'est jamais changé.
6. **Écartés** : CLōD (8 000 tokens par demande) et Inpherio (4 000), trop courts pour une analyse ; Vaaya et Runcrate (compte GitHub ancien) ; AxForge et Aion Labs (carte bancaire).

## Où

`src/lib/ai/providers/free.ts`, `index.ts`, `openai-compat.ts`, `google.ts`, `src/lib/ai/models.ts` (`defaultModel`). Tests : suite `freeai`.

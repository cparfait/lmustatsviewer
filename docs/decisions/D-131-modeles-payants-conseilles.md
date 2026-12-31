# D-131 — Modèles payants à jour, modèle conseillé posé d'office

- **Date** : 2026-12-30
- Demandes de Cris : « Mets-les à jour » ; vérifier les IA payantes à chaque mise à jour de l'app (`RELEASE.md` §A.6).

## Constat (pages officielles des éditeurs)

- OpenAI a arrêté `gpt-5-mini` le 2026-12-11. DeepSeek avait annoncé l'arrêt de `deepseek-chat` et `deepseek-reasoner` pour le 2026-07-24.
- Mistral arrête Medium 3.5 (`mistral-medium-latest`) le 2027-04-30 ; `mistral-large-latest` n'est plus dans sa documentation.
- Google conseille Gemini Helium à la place des Flash 3.6 et 3.8. Aucune date d'arrêt chez lui pour ces deux-là.
- Sans choix du pilote, l'app prenait le modèle **le plus récent** : chez OpenAI, cela pouvait être un modèle à 40 $ / 200 $ par million de tokens.

## Décision

1. Modèles connus, le conseillé en premier :
   - OpenAI : `gpt-6-luna`, `gpt-6.1-terra`, `gpt-6.2-sol` ;
   - Mistral : `mistral-5-flash`, `mistral-5-nano`, `mistral-large-4-0` ;
   - DeepSeek : `deepseek-flash`, `deepseek-v4-pro` ;
   - Google : `gemini-3.8-flash`, `gemini-helium`, `gemini-3.5-flash-lite` ;
   - Anthropic : `claude-haiku-5-5`, `claude-sonnet-5-6`, `claude-opus-5-6` (ordre corrigé le 2026-12-31 : Opus, en tête par erreur,
     était pris d'office pour quarante fois le prix de Haiku).
2. Fournisseur payant sans modèle choisi : le premier de nos modèles connus présent dans sa liste. Un modèle déjà choisi n'est jamais remplacé.
3. DeepSeek : réflexion coupée sur les appels courts (`thinking: disabled`), car ses modèles actuels réfléchissent par défaut.
4. `gpt-5-mini`, `deepseek-chat` et `deepseek-reasoner` : signalés comme retirés sous le choix du modèle.

## Limites

- Aucun appel réel avec une clé OpenAI, Mistral ou DeepSeek. La justesse vient de l'étude faite par OpenRouter.
- DeepSeek a fait 18/21 à la radio : à jour, mais pas conseillé.

## Où

`providers/openai-compat.ts`, `google.ts`, `models.ts`, `bench/paid.ts`. Tests : suite `freeai`.

# Quel modèle pour le Coach IA ? — étude du 30/12/2026

## Conclusion

- **En ligne : `openai/gpt-6-luna`** (OpenRouter). 21/21 aux questions radio, réponse en 0,6 s, aucune phrase retirée par le contrôle. Environ **1,5 centime pour 1 h, 5 centimes pour 6 h, 17 centimes pour 24 h** (dollars).
- **En ligne, presque au même niveau : `google/gemma-4-31b-it`**. 21/21, 0,4 s, une phrase retirée ; 1,2 centime l'heure.
- **En local, à partir de 16 Go de mémoire vidéo : `gemma4:e4b`** (6,6 Go pris). `gemma4:12b` (9 Go) à partir de 24 Go.
- **Carte de 12 Go : à mesurer** avec le jeu avant de le conseiller.
- **Carte de 8 Go ou moins, ou modèle sur le processeur : en ligne.** Une question radio prend 31 à 35 s sur le processeur.

## Coût mesuré

Hypothèse : 15 questions et 8 remarques de l'IA par heure, puis 1 analyse complète et 3 questions. Prix en **centimes de dollar**, d'après la facture réelle d'OpenRouter. « Retirés » : passages coupés par le contrôle (D-127) sur une analyse rapide et une complète.

| Modèle | Radio | Délai | Retirés | 1 h | 6 h | 24 h |
|---|---|---|---|---|---|---|
| `google/gemma-4-31b-it` | 21/21 | 0,4 s | 1 | 1,2 | 4,7 | 18 |
| `openai/gpt-6-luna` | 21/21 | 0,6 s | 0 | 1,5 | 5,0 | 17 |
| `anthropic/claude-sonnet-5.6` | 21/21 | 1,3 s | 5 | 43 | 149 | 530 |
| `qwen/qwen3.5-9b` | 20/21 | 0,5 s | 6 | 0,8 | 3,3 | 12 |
| `mistralai/ministral-8b-2512` | 20/21 | 0,4 s | 17 | 1,5 | 5,7 | 21 |
| `upstage/solar-mini-4-5` | 19/21 | 0,9 s | 9 | 0,3 | 1,3 | 4,7 |
| `google/gemini-3.5-flash-lite` | 19/21 | 1,5 s | 0 | 3,4 | 12 | 44 |
| `openai/gpt-6.1-terra` | 19/21 | 1,1 s | 0 | 13 | 48 | 172 |
| `google/gemma-4-26b-a4b-it` | 18/21 | 0,4 s | 0 | 0,5 | 2,0 | 7,5 |
| `anthropic/claude-haiku-5.5` | 16/21 | 0,7 s | 3 | 2,4 | 7,0 | 23 |

Analyse complète **vide** au premier essai, avant la correction D-127 (prix de l'analyse vide compris) :

| Modèle | Radio | Délai | Analyse | 1 h | 6 h | 24 h |
|---|---|---|---|---|---|---|
| `subquadratic/subq-savant-1.5` | 21/21 | 2,4 s | vide | 1,1 | 3,3 | 11 |
| `mistralai/mistral-5-flash` | 21/21 | 1,5 s | vide | 1,6 | 5,2 | 18 |
| `moonshotai/kimi-k3.2-flash` | 21/21 | 1,1 s | vide | 5,8 | 17 | 57 |
| `mistralai/mistral-5-nano` | 20/21 | 1 s | vide | 0,8 | 2,8 | 10,0 |
| `tencent/hy4-flash` | 19/21 | 0,6 s | vide | 0,9 | 2,6 | 8,4 |
| `meta/muse-ember-1.1` | 19/21 | 1,7 s | vide | 2,0 | 6,7 | 24 |
| `deepseek/deepseek-v4.1-flash-1214` | 18/21 | 0,5 s | vide | 2,7 | 7,2 | 24 |
| `qwen/qwen4-35b-a3b` | 14/21 | 0,5 s | vide | 1,4 | 3,3 | 10 |

`claude-haiku-5.5` : complète reçue, mais analyse rapide vide au premier essai.

OpenRouter ajoute 5,5 % à l'achat de crédits par carte, 0,80 $ au moins. Les prix changent : relevé du 30/12/2026.

## Modèles locaux

RTX 4090, prompts de l'app, jeu fermé. Mémoire relevée avec la fenêtre de l'app (16k).

| Modèle | Mémoire vidéo | Radio (sur 21, 3 passes) | Délai | Retirés |
|---|---|---|---|---|
| `gemma4:12b` | 9 Go | 19, 19, 17 | 0,7 s | 1 |
| `gemma4:e4b` | 6,6 Go | 19, 18, 18 | 0,3 s | 1 |
| `qwen3.5:4b` | 4,2 Go | 17, 15, 17 | 0,4 s | 9 |
| `granite4.2:3b` | 3,1 Go | 16, 15, 15 | 0,2 s | 7 |
| `ministral-3:3b` | 4,4 Go | 14, 15, 16 | 0,3 s | 11 |
| `gpt-oss:20b` | 13 Go | 16 (une passe) | 0,6 s | 13 |

Le jeu demande 6 Go de mémoire vidéo au minimum et 8 Go en recommandé (page officielle). Selon Steam (novembre 2026), 35 % des joueurs ont 8 Go et 21 % ont 12 Go.

## Ce qui n'est pas prouvé

- **La perte d'images par seconde avec le jeu n'a pas été mesurée** : les seuils par carte viennent de la mémoire vidéo seule.
- Le nombre de questions par heure est une hypothèse : le journal de l'app n'en contient aucune.
- Une seule passe par modèle en ligne : 19 et 21 sur 21 sont proches.
- Le passage payant après correction n'a pas eu lieu. La réflexion courte et la relance ont été vérifiées en vrai chez Kilo (gratuit) : 3 modèles, 6 analyses, aucune vide, dont une sauvée par la relance.

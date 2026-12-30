# D-128 — Fournisseurs gratuits triés après essai avec clés

- **Date** : 2026-12-30
- Complète D-41, D-125 et D-126. Demande de Cris : « il faut tester », puis « Fais les six ».

## Mesures

Un passage par clé (`npm run ai:bench -- free`), une question radio, une analyse rapide par modèle et une analyse complète (19 000 caractères, course inventée).

| Service | Radio | Rapide | Complète |
|---|---|---|---|
| Groq | 0,3 s | 1 s, 3 modèles sur 3 | 3 s |
| Cohere | 1 s | 3 et 9 s ; Command A+ vide | refusée : 9 024 tokens de sortie demandés, 8 192 au plus |
| NVIDIA | 3 s | vide, 2 modèles sur 2 | 24 s |
| Kilo | 1 s | 9 à 41 s ; Lightning sans réponse | 111 s, puis rien en 2 min |
| Google (2 clés) | saturé (503) | Flash-Lite 7 s ; 3.6 Flash 39 s ou rien ; 3.8 Flash rien | saturé |
| Z.ai | saturé (429) | saturé | saturé |

## Décision

1. **Groq** en tête de la section et de la bascule, étiquette « Conseillé ». Kilo en dernier.
2. **Cohere** : plafond de sortie par modèle (`maxOutput`, valeurs de sa documentation). Command A+ n'est plus dans nos modèles connus.
3. **NVIDIA** : marge large pour les analyses, réflexion coupée sur les appels courts et à la relance d'une réponse vide (`thinkingOff`).
4. **Google** : un Flash saturé (503, 504, 529 ou délai dépassé) passe à Flash-Lite, même clé, et reste de côté 5 minutes (`withBusyRelay`). Indépendant du réglage « Bascule » : on ne change pas de service. Le test de connexion ne l'utilise pas.
5. **Kilo** : « pour essayer », sans Nemotron 3.5 Lightning.
6. **Z.ai** : plus proposé comme gratuit ni pris en relais. Il reste dans la liste classique pour ses modèles payants. Une carte ajoutée depuis la section gratuite passe dans la liste classique, clé et modèle gardés. La double liste (`ai_free_section_ids`) n'existe plus.

## Second essai, après correction (même jour, avec clés)

- **Cohere** (Command A) : radio 1 s, rapide 3 s, complète 11 s, entière. R7B : analyse rapide trop longue, coupée ; il reste dans la liste, jamais choisi d'office lors de l'essai.
- **NVIDIA** : radio 1 s, rapide 8 s (Ultra) et 15 s (Lightning), complète 23 s. Plus aucune réponse vide : NVIDIA est gardé.

## Limites

- Un seul moment de la journée ; justesse des analyses non relue.
- `chat_template_kwargs` est documenté par NVIDIA pour un serveur à soi, pas pour son service en ligne.
- Passage de Google à Flash-Lite : testé hors ligne seulement.

## Où

`providers/free.ts`, `openai-compat.ts`, `google.ts`, `freeFallback.ts`, `AiProvidersPanel.tsx`, `commands/ai.rs` (« timeout » dit dans l'erreur). Tests : suite `freeai`.

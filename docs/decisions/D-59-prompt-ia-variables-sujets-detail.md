# D-59 — Prompt du coach IA : variables d'identité, consigne par sujet, mode détaillé (2026-12-13)

**Décidé le 2026-12-13.** Cris : « revoir le prompt configuré et voir s'il ne peut pas intégrer des
variables », « des prompts différents peut-être pour chaque type de questions », « un mode pour avoir
les réponses les plus complètes et réalistes avec les vraies data », puis « ne prends pas ce que je
dis comme source, cherche pour voir si c'est une bonne solution ».

Vérification faite (code + lectures publiées) avant de trancher :
- trier les questions par type aide (travaux sur le routage par type de tâche) ;
- un contexte chargé de données sans rapport fait baisser la justesse, surtout quand l'information
  utile est noyée au milieu (« lost in the middle », Liu et al., TACL 2024 ; effet moins net sur
  les très longs contextes).

1. **Variables : oui, mais l'identité seulement** : `{{pilote}}`, `{{voiture}}`, `{{classe}}`,
   `{{circuit}}`, `{{session}}`, `{{langue}}` (synonymes anglais acceptés), remplacées à chaque
   question dans le prompt personnalisé (`prompts/briefs.ts › fillPromptVars`). **Jamais de chiffres
   live en variable** : figés au moment de l'appel, ils doubleraient la section « Live data » et
   contourneraient les « Facts computed by the app », seule source des nombres.
2. **Pas un prompt complet par type de question** (6 langues × N types : dérive assurée entre
   copies), mais une **consigne courte par sujet** ajoutée au message (stratégie, pilotage, setup,
   rivaux, règlement ; `questionKind`, `questionBrief`) et les **faits du sujet** calculés par le
   moteur (`facts.ts › KIND_FACTS`). Le prompt de base garde les règles communes.
3. **Mode détaillé automatique** : voiture à l'arrêt (garage, box, pause) ou détail demandé
   (« explique », « pourquoi », « en détail ») → 3 à 6 phrases, jusqu'à 6 faits joints, 450 jetons.
   En roulant, la radio reste à 1–2 phrases : une réponse longue au freinage est dangereuse.
4. **Questions non reconnues** : l'IA choisit seulement le sujet dans une liste fermée de réponses
   chiffrées (`aiTopicChoices`, consigne stricte), le moteur local répond ; rien qui colle → réponse
   libre de l'IA comme avant.
5. **Prompts séparés** (Cris : « Oui, sépare-les ») : le prompt personnalisé sert à l'**analyse et
   au chat** ; la **voix garde toujours le prompt radio** tant que le réglage « Prompt radio dédié »
   est actif (défaut). Avant, un prompt personnalisé coupait le prompt radio, et celui de Cris,
   écrit pour l'analyse (méthode, rubriques), faisait perdre à la radio ses règles propres (dictée
   approximative, aucune promesse, 1 à 2 phrases). Réglage coupé : la voix reprend le prompt
   d'analyse, personnalisé compris. `usesRadioPrompt(radioPrompt)` ne lit plus le prompt perso.

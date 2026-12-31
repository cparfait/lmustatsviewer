# D-132 — Utilisation de l'IA suivie, questions non comprises gardées et envoyées si le pilote le veut

- **Date** : 2026-12-30
- Demandes de Cris : « ajouter un compteur de crédits / tokens, un historique, gratuit ou pas », ne compter que LMU Stats Viewer, puis « fais l'option d'envoi des phrases non comprises pour améliorer l'app ».

## Utilisation de l'IA

1. Chaque réponse est comptée sur ce PC (table `ai_usage`) : un cumul par jour, service, modèle et usage. La table survit à une réindexation. Rien n'est envoyé.
2. Tokens : ceux que le service annonce (`usageOf`), sinon une estimation d'après la longueur (2,9 caractères par token, mesuré chez Groq), marquée « ≈ ».
3. Coût fixé **au moment de l'appel** : coût réel d'OpenRouter, sinon prix du modèle, heures pleines comprises. Prix ou facturation inconnus (Google : gratuit ou payant selon la clé) : « prix inconnu », jamais deviné. Les remises de cache ne sont pas déduites.
4. Reste gratuit affiché là où le service publie un nombre de demandes : Groq, Cohere, modèles gratuits d'OpenRouter. Approché : le service remet son compteur à zéro à son heure.
   « Tout remettre à zéro » efface tout l'historique et le compteur de la voix en ligne ; toujours visible, grisé quand tout est à zéro (2026-12-31).
5. Remise à zéro au choix : un modèle sur la période affichée, un jour, ou tout. Le reste gratuit est calculé d'après l'historique : il repart plus haut que la réalité, la confirmation le dit.
6. Les voix en ligne avaient déjà un compteur, jamais montré : il est dans le même bloc.

## Questions non comprises

1. Gardées : question sans réponse, ou réponse à côté (le pilote corrige ou redemande dans les 30 s). Pas gardées : dictée sous 55 % de confiance (`heardWell`, dans les deux cas ; Parakeet ne donne pas de mesure, ses phrases sont gardées), plus de 14 mots, adresse ou long numéro. 150 au plus.
2. Le pilote peut dire ce qu'il demandait : la tournure est retenue, comme après un « tu veux dire… ? ».
3. Noms du joueur et des pilotes de la séance masqués **avant** d'être gardés : la liste montre exactement ce qui partirait.
4. Envoi volontaire : un bouton, ou un réglage **coupé par défaut** qui envoie au démarrage suivant, le temps de relire.
5. Partent : texte, langue, nombre de fois, sens indiqué, version de l'app. Jamais la voix.
6. Serveur (`POST /api/v1/phrases`, migration 16) : **sans jeton ni installation**. Rien ne relie une phrase à un joueur ; l'IP ne sert qu'au limiteur, en mémoire. En contrepartie, une phrase envoyée ne peut plus être retirée par le joueur : l'écran le dit. Effacée après un an sans être redite.
7. Lecture : page `/cris`, ou `admin.js phrases` ; `delete-phrase <id>` pour en effacer une.

## Limites

- Un nom mal transcrit par la dictée peut échapper au masque : l'écran demande de relire.
- Avec le Coach IA actif, une question que seule l'IA a su traiter n'est pas dans la liste.
- L'envoi échoue tant que le serveur n'est pas mis à jour ; les questions restent dans la liste.

## Où

`src/lib/ai/usage.ts`, `coach.ts`, `commands/ai_usage.rs`, `components/config/AiUsagePanel.tsx` ; `src/lib/engineer/missedPhrases.ts`, `ask.ts`, `components/config/MissedPhrases.tsx` ; `community/api/src/phrases.ts`. Tests : suite `aiUsage`, `phrases.test.ts`, `ai_usage.rs`.

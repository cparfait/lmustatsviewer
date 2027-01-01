# D-139 — Questions sur la communauté posées à la radio (2027-01-01)

**Décidé le 2027-01-01** par le mainteneur (« on doit pouvoir poser des questions sur la communauté »).

Avant : le Coach écrit connaissait le classement de la communauté, la radio non. « Je suis combien dans la communauté ? » donnait la place en course.

1. Une question qui nomme la communauté (ou le classement mondial, en ligne) lit le **classement public**, au sec, sur le circuit et la classe en cours, ou ceux cités. « Classement général » reste celui de la course.
2. **Questions simples : l'app répond elle-même**, avec ou sans IA : rang, meilleur temps, premier, voiture la plus rapide, nombre de pilotes, secteur où tu perds le plus. Essayé sur le vrai classement, un petit modèle se trompait de rang, de temps et de sujet.
3. **Questions ouvertes** (« comment me rapprocher des meilleurs ? ») : à l'IA, avec le classement **seul**. Avec la course jointe, elle mélangeait les deux.
4. **Un rang faux n'est jamais dit** : place en course donnée pour le rang, rang inventé ou écrit en lettres (invérifiable). L'app dit alors le vrai.
5. Le « tour idéal » de la communauté n'est pas donné à la radio : un secteur aberrant dans la base suffit à le fausser.
6. Serveur injoignable ou circuit inconnu : il le dit, l'IA n'est pas appelée. Un pilote qui partage sans nom reste anonyme.
7. Tour de la séance sur piste mouillée : pas comparé au classement du sec.

Envoyé au serveur : circuit, tracé, classe et un temps au tour, comme le Coach écrit.

Non traité : classement sous la pluie, rival de la semaine, autre pilote nommé, recherche par nom.

Code : `ai/context/community-voice.ts`, `ai/voiceRank.ts`, `engineer/ask.ts`, `COMMUNITY_BRIEF`. Tests : `knowledge.suite.ts`, deux questions au banc des IA.

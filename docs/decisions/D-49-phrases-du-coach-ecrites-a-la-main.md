# D-49 — Phrases du coach écrites à la main, sans IA ; pénalités sans explication

**Décidé le 2026-12-10 par le mainteneur.**

1. **Plus de génération par IA des phrases du coach.** La banque « Phrases variées (via IA) »
   (un appel au Coach IA par combo circuit × voiture) est retirée : il fallait relancer la
   génération à chaque combo, et l'on ne pouvait pas relire ce que l'IA écrivait (sens inversé,
   case du chiffre perdue, ton qui change). Mainteneur : « il faut être cohérent et c'est
   compliqué à gérer pour éviter les erreurs ».
2. **À la place, des variantes écrites et relues** dans les fichiers de traduction : jusqu'à
   **6 formulations** par conseil du coach par virage (`live.vCorner*`), 5 langues, chacune
   avec exactement les mêmes `{{variables}}` (test `variantTemplatesSuite`). Les autres
   annonces restent à 3 au plus. Mainteneur : « on peut même en préparer plus pour rendre ça
   encore plus réaliste ».
3. **Pénalités : type et cause seulement.** L'annonce « pour la purger : … » et le conseil par
   cause (`live.penHow.*`, `live.penTip.*`, clé `pen:how`) sont retirés : « les pilotes le
   savent déjà ». Modifie [D-44](D-44-aucun-doublon-voix-du-jeu.md), qui gardait `pen:how` à
   l'app quand le directeur de course du jeu parle.
4. La table SQLite `coach_phrasebank` reste créée (bases existantes) mais n'est plus lue ni
   écrite ; ses commandes Tauri sont retirées.

**Conséquence pour Derek** : une formulation absente du paquet Derek installé est dite par la
voix de secours (Henri). Les nouvelles formulations du coach n'y seront qu'au prochain paquet
(v6), ou une fois le choix de variante selon la voix fait
(`docs/specs/PAQUET-PIPER-2026-12.md` §4, étape 2).

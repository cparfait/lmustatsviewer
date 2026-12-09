# D-44 — Aucun doublon avec les voix du jeu

**Décidé le 2026-12-09 par le mainteneur** (« non je veux pas de doublons donc vérifie »).

Quand le directeur de course de LMU est actif (profil du jeu), l'app lui laisse **toutes** les annonces qu'il
dit déjà, y compris celles qui avaient été reprises pour être sûres : **pénalités**, **disqualification**,
**avertissements de limites de piste**. Relevé fait dans `docs/lmu-sounds/RACEDIRECTOR.md` (sons
`SayPenaltyReason`, `PlayerReceiveDQ`, `LaptimeDeleted`, `14_track_limits.WAV`) : le directeur les dit.

L'app garde ce que le directeur ne dit pas : **comment purger** une pénalité (`pen:how`), qu'elle est **purgée**
(`pen:served`), le rythme des coupures (`limits:pace`), la stratégie, les pneus, la météo à venir, le briefing.

Mise en œuvre : `src/lib/engineer/coexist.ts` (`DIRECTOR_EXACT`, `DIRECTOR_PREFIX`, `DIRECTOR_KEEP`).
Conséquence assumée : si le directeur est coupé dans le jeu, l'app ne les dit pas non plus — c'est le réglage
du joueur qui décide. Le mode radio « Complet » ignore ce filtre (comportement historique, D-33).

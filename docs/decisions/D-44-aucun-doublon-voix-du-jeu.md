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

**Complément 2026-12-09** : le jeu ne dit l'avertissement de limites de piste (`TrackLimits`) qu'au niveau
directeur **« complet »** (`Race Director Audio` = 2 ; 1 = limité). En « limité », l'app garde ses annonces
`limits:N` (`overlapsGameDirector(key, full)`, `GameVoices.directorFull`), sinon personne ne les disait.

> **Modifié par [D-49](D-49-phrases-du-coach-ecrites-a-la-main.md) (2026-12-10)** : l'explication « comment purger » (`pen:how`) est retirée ; l'app garde « pénalité purgée » et le rythme des coupures.

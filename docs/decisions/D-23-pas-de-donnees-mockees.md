# D-23 — Pas de données mockées

> Décision verrouillée, contenu repris **mot pour mot** de `SUIVI.md` §2 (déplacement du 2026-12-09).
> Ne pas modifier sans demande explicite du mainteneur ; une nouvelle décision crée un nouveau fichier.

**Aucune donnée d'exemple/simulée.** On travaille uniquement sur les données de production (vrais fichiers du jeu). Supprimer `mockData.ts`, `webMock.ts` et tous les fallbacks web du bridge IPC. Pas de « mode web » avec données simulées. Tests faits sur les fichiers réels de `D:\SteamLibrary\...`.

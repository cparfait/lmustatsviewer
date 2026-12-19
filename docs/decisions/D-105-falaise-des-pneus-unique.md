# D-105 — Falaise des pneus : un seul seuil, 20 % (2026-12-19)

**Décidé le 2026-12-19 par le mainteneur** (« cherche la vraie valeur et applique »), audit
[`AUDIT-2026-12-19-CALCULS.md`](../audits/AUDIT-2026-12-19-CALCULS.md), constat I-12.

Avant : 25 % pour les alertes et le conseil de pousser (`CLIFF_PCT`), 20 % pour la courbe de perte qui
chiffre l'intérêt de pneus neufs (`WEAR_LOSS_CLIFF_PCT`). Entre 25 et 20 %, l'ingénieur disait « falaise »
pendant que le calcul de l'arrêt voyait encore peu de perte.

Sources vérifiées :
- **Jeu** : la courbe d'adhérence selon l'usure est dans les fichiers de pneus des voitures, chiffrés dans
  les archives `.mas` de LMU : non lisible.
- **Base locale du joueur** : 13 903 tours avec usure ; 9 seulement sous 45 % de gomme. La perte croît
  dès 75 % (+1,2 s en médiane), mais rien ne permet de placer la falaise.
- **Outil de télémétrie de référence pour LMU** (analyse privée, `docs/prive/analyses`) : 22 % tendre,
  20 % medium, 18 % dur.

1. **Un seul seuil** : `CLIFF_PCT` = 20 % (medium et pluie), 22 % en tendre, 18 % en dur (`cliffFor`).
2. La courbe de perte atteint sa perte de falaise au même point : `WEAR_LOSS_CLIFF_PCT = CLIFF_PCT`.
3. À revoir si le jeu publie un jour sa courbe, ou si la base accumule des relais sous 30 %.

Code : `tyres.ts`, `advice.ts` ; libellé `vTyreWear` (10 langues). Tests : `advice.suite.ts`.

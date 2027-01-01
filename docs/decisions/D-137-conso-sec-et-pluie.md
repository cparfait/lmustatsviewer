# D-137 — Conso mesurée : sec et pluie à part (2027-01-01)

**Décidé le 2027-01-01** par le mainteneur (« Oui, dans cet ordre »). Même idée que la perte au stand (D-123).

Avant : la dernière conso mesurée remplaçait la précédente, quelle que soit la météo. Des essais sous la pluie faussaient la conso attendue d'une course au sec.

1. Carburant et énergie sous la pluie ont leurs propres valeurs (`fuelWetPerLap`, `energyWetPerLap`, rangées en x1). « Pluie » : piste mouillée à plus de 10 %, ou pneus pluie montés.
2. Après un changement de temps, rien n'est rangé avant **3 tours mesurés** : la conso est une médiane de 5 tours, elle mélangeait les deux.
3. **Ingénieur, sous la pluie** : ta conso sous la pluie si elle est connue, sinon rien avant la mesure (comme avant). Jamais celle du sec. La communauté ne mesure que le sec.
4. **Page Stratégie** : la conso du sec ; celle de la pluie si la séance en cours est mouillée et qu'elle est mesurée. La ligne « Rythme sur piste mouillée » l'affiche.
5. La tâche « Consommation mesurée » ne compte plus que les tours sur le sec ; son explication le dit.

Les valeurs déjà enregistrées sont supposées prises sur le sec ; le prochain tour sec les remplace.

Non traité : l'usure des pneus et le rythme moyen mélangent encore sec et pluie.

Code : `racePlan/prep.ts` (`WetStreak`, `wetRun`, `fuelAtMult`), `useRacePrep.ts`, `useCommunityPriors.ts`, `routes/Strategy.tsx`. Tests : `plan.suite.ts`.

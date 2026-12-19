# D-99 — Réserve de carburant : jamais une raison de s'arrêter (2026-12-19)

**Décidé le 2026-12-19 par le mainteneur** (option A, après l'audit
[`AUDIT-2026-12-19-MESSAGES.md`](../audits/AUDIT-2026-12-19-MESSAGES.md), constats M-1 et M-4).

Contexte : la réserve réglée (`fuelReserveLaps`, 1 tour par défaut) n'était comptée que par la réponse
« essence ». Au même instant, l'ingénieur disait « il te faut 1,5 L de plus pour finir » et « pas d'arrêt
nécessaire », et le Coach IA recevait les deux comme faits.

1. **Un seul verdict** `finishVerdict` (`strategy.ts`) : marge = autonomie de la ressource limitante −
   `lapsToCover`.
   - **Il manque** (marge < 0) : arrêt nécessaire. C'est exactement `pitWindow().required`.
   - **Sous la réserve** (0 ≤ marge < réserve) : ça passe sans arrêt. L'ingénieur le dit et conseille de
     lever le pied ; la fenêtre d'arrêt reste muette.
   - **Assez** : la marge en tours.
2. **La réserve ne déclenche jamais la fenêtre d'arrêt ni « box box ».** Elle s'ajoute à ce qu'on remet
   quand on s'arrête : litres annoncés quand il en manque, ordres « pour finir » au stand, briefing de grille.
3. **Énergie virtuelle** : même verdict, même réserve (en tours). Énergie à remettre annoncée réserve comprise.
4. **Coach IA** : `strategyToText` reçoit la réserve et l'autonomie en énergie, et donne le même verdict que la
   radio, sur la ressource limitante. Sous la réserve : « do NOT call a pit stop for it ». Énergie limitante :
   jamais « retire de l'essence ».

5. **Ordres « pour finir » et énergie automatique** (ajout du 2026-12-19, audit M-9) : la même réserve, et le
   même niveau visé, celui qu'il faudra en quittant le box (tours après la fin du tour en cours). La marge fixe
   de 0,5 tour (`ENERGY_MARGIN_LAPS`) ne sert plus qu'à défaut de réserve donnée.

Non couvert : le widget Carburant garde une marge fixe d'un tour (la réserve réglée n'est pas lue par les
fenêtres d'overlay) ; c'est la valeur par défaut de la réserve.

Code : `finishVerdict`, `fuelRangeLaps`, `strategyToText` (`strategy.ts`) ; `buildAnswer` « fuel »
(`spotter.ts`) ; réponse énergie (`answers.ts`) ; `live-context.ts`. Clés `live.spFuelTight`,
`live.spEnergyTight` (10 langues). Tests : `strategy.suite.ts`, section « Réserve de carburant ».

# D-107 — Verdict d'un essai de réglage dit à la radio (2026-12-19)

**Décidé le 2026-12-19 par le mainteneur** (« Oui, le verdict »), après l'étude de ce que nos données
permettent déjà (le verdict au chrono existait dans `chassis/trial.ts` sans être dit).

1. **Ce qui est jugé** : le dernier changement de setup de la séance (A → B), sur la moyenne des
   3 meilleurs tours propres de chaque côté. Mieux ≤ −0,05 s, moins bien ≥ +0,2 s, sinon pareil
   (seuils de `trial.ts`, inchangés).
2. **Ce qui s'y ajoute** : un effet mesuré sur la voiture (`chassis/effect.ts`), par essieu :
   le talonnage apparaît ou disparaît ; les rebonds sur vibreurs sont divisés ou doublés (au-dessus
   d'un quart des passages, 4 passages et 2 tours au moins). Seul un effet **dans le sens du chrono**
   est dit ; à chrono égal, n'importe quel effet net.
3. **Quand** : annoncé une fois par essai, au tour où le verdict tombe, **jamais en course**, ni aux
   stands. Réglage radio « Verdict des essais de réglage » (groupe Coach), actif par défaut.
4. **À la demande** (« le nouveau réglage marche ? », 9 langues) : le verdict, sinon les tours propres
   qui manquent, sinon « pas assez de tours avec l'ancien », sinon « rien à comparer ».
5. **Limites connues** : le changement est repéré par le nom du fichier de setup chargé et le
   drapeau « non enregistré » (`garage/summary`). Une 2ᵉ retouche non enregistrée garde la même clé
   et n'ouvre pas de nouvel essai ; les réglages du volant (répartition, TC, ABS, cartes) et le
   menu des stands ne sont pas des changements de setup. Une empreinte des valeurs
   (`getPlayerGarageData`) est à vérifier en jeu avant de s'en servir.

Code : `chassis/effect.ts`, `trialProgress` (`chassis/trial.ts`), `ChassisSession`
(`chassis/useChassisMeasure.ts`), `engineer/setupTrial.ts`, intention `setupTrial` (routeur).
Tests : `setupTrial.suite.ts`.

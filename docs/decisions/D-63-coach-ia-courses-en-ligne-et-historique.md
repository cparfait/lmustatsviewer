# D-63 — Coach IA : résultats des courses en ligne seulement, historique des discussions sur le PC (2026-12-13)

**Décidé le 2026-12-13 par le mainteneur** (« ma P1 est en course locale donc pas d'intérêt […] ne donner
que le classement des courses en ligne », « et des courses sur serveurs privés » ; « ajoute l'historique
de discussion avec la possibilité de supprimer / purger »).

1. **Places en course = en ligne seulement.** Pour le coach IA, une place en classe, une moyenne, un
   podium ou une victoire ne viennent que des courses `setting = Multiplayer` (serveurs publics **et**
   privés). Une course hors ligne contre l'IA ne dit rien du niveau du pilote.
   - `get_track_car_summary` (`records.rs`) : `races`, moyenne, meilleure place, podiums, victoires
     filtrés sur `Multiplayer`. Sert la page Coach (Bilan complet, circuits cités), le coach d'une
     séance et le coach en direct.
   - Listes de séances envoyées au coach (`recentSessionsText`, `trackSessionsText`) : une séance hors
     ligne garde son meilleur tour mais pas sa place (`classPosText` : « offline session (position not
     counted) »).
   - Les temps au tour, eux, restent comptés quelle que soit la séance.
2. **Historique des discussions (page Coach).** Chaque discussion est enregistrée dans le stockage
   local de l'app (`localStorage`, clé `coach.history.general`), jamais envoyée ailleurs : fil complet
   (le 1er message porte les données, nécessaires pour la reprendre) et liens (noms et temps
   cliquables). 40 discussions au plus ; place insuffisante → les plus anciennes partent. Chacune se
   rouvre pour continuer, se supprime seule ; « Tout supprimer » demande confirmation.
   Le coach d'une séance n'a pas d'historique : son fil reste celui de la séance.
3. **Lecture à voix haute et dictée hors séance** (même jour, « il faut lire automatiquement les
   réponses à l'oral », « le bouton de coach […] qu'il amène à la section coach et crée une discussion »).
   - Les réponses du Coach IA sont lues automatiquement par défaut ; le bouton casque coupe, choix gardé.
   - Hors séance (jeu fermé ou pas de séance), une question au bouton du volant / à la touche radio va
     au Coach IA : au fil affiché s'il y en a un, sinon à une **nouvelle discussion** de la page Coach.
     Coach IA désactivé, ou page Live affichée (on y attend une séance) : l'ingénieur répond, comme avant. En séance, l'ingénieur garde toujours la main.

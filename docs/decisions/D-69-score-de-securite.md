# D-69 — Score de sécurité de session calculé depuis le fichier de résultats (2026-12-13)

(« Oui, point 4 »). Le débrief de session comptait déjà limites de piste, pénalités et contacts, sans
les peser.

**Décision.** Le débrief calculé (`src/lib/debrief/safety.ts`, module pur, sans IA) donne un score sur
100 = 100 − contacts − limites de piste − pénalités, borné à 0..100 :

- **Contacts** : lignes `Incident` que le joueur **signale** (`Nom(id) reported contact (x) with …`) ;
  un contact voiture-voiture est signalé par les deux pilotes, on ne compte que le sien. Intensité
  plafonnée à 15 000 ; 0 → 20 points entre 0 et 3 000, 20 → 100 jusqu'à 15 000 ; somme × 2 / (1 + heures
  de pilotage) ; retrait plafonné à 100. Heures = somme des temps au tour connus (stands compris).
- **Limites de piste** : somme des `WarningPoints` du joueur (points de chaque avertissement ;
  `CurrentPoints` est le cumul, jamais additionné), divisée par le nombre de tours, sur la courbe
  0 / 0,025 / 0,05 / 0,125 / 0,25 / 0,5 / 1 / 2 points par tour → 0 / 0,5 / 1 / 3 / 8 / 20 / 50 / 100.
- **Pénalités** : chaque drive-through **reçu** −25, chaque stop-and-go −40, quel qu'en soit le motif ;
  purge, pénalités en temps et disqualification ne coûtent rien.
- Doublons exacts (même heure, même texte) comptés une fois.
- **Jamais de chiffre inventé** : contacts sans aucun temps au tour → « non mesurable » ; points de
  limites sans tour → « non mesurable ».

pas de son code. Toutes les sessions (essais compris), une ligne dans le débrief avec infobulle, et une
ligne dans le texte du débrief envoyé au Coach IA.

**Conséquence connue.** Le facteur de durée (× 2 à durée nulle, × 1 à une heure) rend les sessions
courtes sévères : sur les 40 dernières sessions de Cris, beaucoup de courses sprint de 5–15 min
tombent à 0 avec 5 à 15 contacts. À revoir si le score paraît injuste à l'usage (plancher de durée,
autre référence).

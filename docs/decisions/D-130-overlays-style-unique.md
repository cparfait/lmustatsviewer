# D-130 — Overlays : un seul style, lignes du classement et du relatif refaites

- **Date** : 2026-12-30
- Demandes de Cris, après la maquette : « impec », « non mets le par défaut », « pas besoin de conserver l'ancien je pense », « peut-être une option pour choisir quoi afficher », puis, sur le widget Secteurs : « pas très sexy / lisible », « il faudrait la différence en live en gros si on gagne ou perd du temps ».
- Remplace le choix Classique / Instrument. Ne change ni les widgets existants ni leurs données (D-46).

## Décision

1. **Un seul style** pour tous les widgets : panneau sombre et neutre, sans cadre coloré. La couleur est réservée à l'information. Classique, Instrument, « Police d'affichage » et « Texture fibrée » n'existent plus. Restent la hauteur des lignes et les animations de record.
2. **Classement** : temps restant à la place du titre, un bandeau par classe, écarts au leader de la classe. La classe du joueur a au moins la moitié des lignes (`shareRows`).
3. **Classement et relatif** : numéro sur fond de la couleur de classe, logo de la marque, gomme, énergie restante (carburant, barre en pointillé, si la classe n'a pas d'énergie virtuelle).
4. **Relatif** : écart sur fond blanc sous une seconde, en course, même classe, même tour, personne au stand.
5. **Choix de l'affichage** : chaque information se coche dans les réglages du widget. Nouvelles cases : temps restant, bandeaux par classe, numéro, logo, énergie. La gomme est cochée par défaut.
6. **Secteurs** : le temps gagné ou perdu en ce moment sur le meilleur tour, en grand, puis les trois secteurs. Un secteur bouclé dans le tour en cours s'affiche tout de suite, ceux du tour précédent sont atténués (`sectorCells`).
7. **Donnée inconnue : rien n'est affiché**, jamais une valeur devinée. Une colonne sans aucune donnée disparaît.

## Données

- Le nom de voiture en direct est un nom d'équipe, sans la marque. Le modèle de chaque voiture est lu dans la mémoire du jeu (`mVehicleModel`, déjà lu pour le joueur), toutes les 5 s.
- Secteurs du tour en cours : `mCurSector1` et `mCurSector2` du jeu, jamais utilisés jusqu'ici.
- Énergie des autres : pont REST du jeu (`rivalState`), valable 8 s. Joueur : mémoire du jeu.

## Réglages déjà enregistrés

Positions, tailles et cases cochées sont gardées. Seule la gomme est recochée une fois (elle était coupée par défaut, `upgradeStored`), profils compris. Un choix fait ensuite est respecté.

## Limites

- Le classement est plus haut qu'avant pour le même nombre de voitures : un widget placé juste dessous peut être recouvert. Les profils tout faits sont replacés.
- Pas essayé en jeu : marques et énergie des adversaires en ligne à vérifier.

## Où

`src/components/overlay/look.ts`, `look.css`, `widgets/rowParts.tsx`, `StandingsWidget.tsx`, `RelativeWidget.tsx`, `SectorsWidget.tsx` ; `src/lib/overlayCalc.ts`, `lmuRest.ts` (`carReserve`) ; `src/stores/overlays.ts` ; `src-tauri/src/commands/live.rs` (`VehicleModels`). Tests : `overlayLines.suite.ts`, `vehicle_models_are_read_per_car`, `current_lap_sectors`.

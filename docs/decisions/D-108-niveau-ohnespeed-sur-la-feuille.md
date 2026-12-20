# D-108 — Niveau OhneSpeed : la feuille OhneSpeed par défaut (2026-12-19)

**Décidé le 2026-12-19** par le mainteneur : « il faut laisser le niveau OhneSpeed sur les données
OhneSpeed ». Revient sur le choix du 2026-12-12 (base communautaire par défaut, journal du jour).

Constat : depuis la 1.0.11, la colonne « Niveau OhneSpeed » de la page Classements (et les autres
niveaux Alien → Hors rythme) était calculée sur la base communautaire quand le joueur n'avait rien
choisi. Le titre disait OhneSpeed, les chiffres ne l'étaient pas ; un joueur l'a pris pour une régression.

1. Clé `tier_source` **absente = feuille ohne_speed** (`ohne_speed.ts › currentTierSource`,
   `ClassementOptions.tsx › TierSourceSelect`). Les widgets par adresse lisent la même clé : même défaut.
2. Un « community » déjà enregistré (choix explicite) est respecté.
3. La base communautaire reste au choix : Configuration › Affichage › Analyse des sessions et de la
   télémétrie › Niveaux des pilotes › Source des paliers. Son repli sur la feuille est inchangé.
4. **Les titres suivent la source réellement servie** (`benchmarkSource`, repli compris) : colonne
   « Niveau OhneSpeed » / « Niveau communauté » (« Niveau » tant qu'elle est inconnue), onglet et page
   « Références OhneSpeed » / « Références communauté ». Crédit OhneSpeed seulement sur les temps de la feuille.
5. Page Classements de l'app : la colonne des niveaux passe **après « Où vous êtes »**, juste avant
   « Version », avec un trait de séparation : ce n'est pas le classement communautaire. « Où vous êtes »
   reste (jauge de la position communautaire).

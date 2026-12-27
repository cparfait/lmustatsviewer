# D-114 — Carburant de départ : lu au tour 1 du fichier, ou inconnu (2026-12-27)

**Décidé le 2026-12-27**, demande du mainteneur (« corrige tout ») après l'audit du 27/12, point D-1.
Complète D-100. Avant, l'app prenait le premier tour **chronométré** : quand le tour 1 n'a pas de chrono
ou porte le départ fictif du jeu (50 % pile), le niveau du tour 2 ou 3 s'affichait comme un départ.

1. **Un seul tour compte** : le plus petit numéro de tour du fichier, chronométré ou non.
2. **Inconnu** si `fuel` ou `fuelUsed` manque, ou si leur somme fait 50,0 % (D-100). Jamais un autre tour.
3. **Même règle partout** : l'indexation et le direct appellent la même fonction.
4. **Arrivée inchangée** : dernier tour chronométré.
5. **Vérifié sur les fichiers réels** : tour 1 présent chez les 3 017 pilotes qui ont des tours. En course, 135
   tours 1 sans chrono : 38 plausibles, 97 à 50 % pile. Les 24 courses du joueur sont plausibles (30,8 à 100 %).
6. **Effet** : tous les fichiers sont relus une fois (`INDEX_LOGIC_VERSION` = 3).

Code : `start_fuel_pct` (`commands/indexer.rs`), `apply_fill` (`commands/live_record.rs`).
Tests : `start_fuel_only_comes_from_the_first_lap`, `start_fuel_is_never_taken_from_a_later_lap`.

# D-77 — Écran du jeu lu en mémoire partagée, aucune requête pendant un chargement (2026-12-14)

**Contexte.** Le jeu plante sur certaines requêtes REST faites aux écrans de transition
(SUIVI.md, D-65). L'app demandait `navigation/state` toutes les 5 s aux menus pour savoir où en
est le jeu. La mémoire native `LMU_Data` donne la même information sans rien demander :
`generic.appInfo.mOptionsLocation` (0 interface, 1 chargement, 2 moniteur, 3 en piste).

**Décision.**

- `live.rs` lit cet octet à chaque trame (offset 96, recoupé par l'en-tête officiel du jeu
  `Support\SharedMemoryInterface` : 72 + 260 = 332 = `paths.userData`) et l'expose
  (`LiveData.game_screen`).
- `lmu_rest.rs` : quand la mémoire dit « chargement » (valeur de moins de 3 s), ni la lecture de
  `navigation/state` aux menus, ni les lectures ponctuelles (`game_loading`) ne partent.
- `navigation/state` reste lu hors chargement : il donne ce que la mémoire n'a pas (mode replay,
  `gameState`).

**Même source, même session.** La température optimale de chaque pneu (`mOptimalTemp`, roues à
l'offset 848 de chaque voiture, pas de 260 o) est lue au même endroit et colore l'overlay pneus.
L'unité n'est pas donnée par l'en-tête : une valeur au-dessus de 200 est prise pour des kelvins,
hors 30–200 °C elle est ignorée. **À vérifier en jeu.**

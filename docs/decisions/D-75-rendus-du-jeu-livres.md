# D-75 — Rendus des voitures du jeu livrés avec l'app (2026-12-13)

**Contexte.** Les images de `public/cars/` étaient des rendus d'une autre origine ; les rendus du jeu
n'étaient que mis en cache localement (`lmu_car_images.rs`), jamais livrés, car ils sont sous droits
du studio et des constructeurs. Demande de Cris : « remplace mes images par celles du jeu », option
« Livrer les rendus du jeu » choisie en connaissance de cause.

**Décision.**

- 32 images de `public/cars/*.png` remplacées par le rendu du jeu (`FrontLarge/<veh>_frontAngle`,
  recadré sur la voiture, 700 px de large). Oreca 07 : rendu `oreca-07` sous le nom `oreca-07-gibson`.
- Gardées faute de rendu en cache : Aston Martin Valkyrie, Glickenhaus 007, Lamborghini Huracán Evo 2,
  Vanwall 680.
- Le cache local du jeu reste en place pour les voitures sans image livrée.

**Risque assumé.** Distribution d'images protégées : à retirer si le studio ou un constructeur le demande.

## Extension du 2026-12-14 : logos de marques du jeu

Demande de Cris (« peut-on prendre les logos du jeu ? »). Les logos de marques de l'interface du jeu
(`Bin/UI.zip`, `start/images/manufacturer/webp/128/`) sont livrés dans `public/logos/game/` (24 marques,
≈ 170 Ko), même logique et même risque assumé que les rendus.

- Extraction : `python scripts/extract-game-logos.py [UI.zip]` → `<slug>.webp` (fond sombre),
  `<slug>-light.webp` (version « Dark » du jeu, pour fond clair) et `index.json`.
- L'app **et le site communautaire** n'utilisent plus que les logos du jeu ; les anciens PNG de
  `public/logos/` sont supprimés (Audi, Bentley, Acura n'ont pas de voiture dans LMU).
- Thème clair : version claire du jeu si elle existe ; sinon un logo tout blanc (ADESS) est inversé.

# Catalogue des circuits et tracés du jeu (relevé 2026-12-13, LMU 1.5 build 15000)

(D-65). Rien de ceci n'est lu par l'app aujourd'hui : décision du 2026-12-13 de ne pas brancher le
catalogue (l'app a déjà la longueur par les XML et les virages officiels par `cornerNames.ts`), ni de
précharger les tracés (voir § 2). Ce document garde les formats pour un besoin futur.

Schéma de l'API du jeu à cette version : [`docs/lmu-api/swagger-schema-1.5000.json`](../lmu-api/swagger-schema-1.5000.json)
(184 routes ; seule nouveauté depuis 1.4200 : `GET /rest/multiplayer/join/failure`).

## 1. `GET /rest/sessions/getTracksAll`

Tableau de 42 tracés (~115 Ko, accents en Windows-1252 : passer par `decode_body`). Un objet par tracé :

| Champ | Exemple | Remarque |
|---|---|---|
| `id` | `9d60915acec388c95cedfe4ad78e5a0cb2ddddec` | identifiant du tracé, utilisé par `race/track/{id}/…` |
| `properTrackName` | `Algarve International Circuit`, `Bahrain Endurance Circuit` | **= `TrackCourse` des XML** (même slug que les tracés appris) |
| `trackName` | `Bahrain International Circuit` | nom du site |
| `layoutName` | `Endurance Circuit` | absent pour le tracé principal |
| `sceneDesc` | `PORTIMAOELMS`, `PORTIMAOWEC` | scène ; ELMS et WEC = deux entrées, même géométrie |
| `cmpName`, `version` | `PortimaoWEC_2023`, `1.29` | composant et version du circuit |
| `trackLength` | `"4.653"` | km en texte ; `"0.0 KM / 0.0 Miles"` pour le showroom |
| `corners` | `"15"` | texte |
| `countryCode`, `location`, `openingYear` | `PT`, `Portimão, Portugal`, `2008` | |
| `eventName`, `grandPrixName`, `officialEvent` | `4 Hours of Portimao`, …, `false` | |
| `type` | `Road Course` | |
| `isOwned`, `dlcAppID`, `premId` | `true`, `0`, `999998` | possession du DLC |
| `default{Practice,Qualify,Race}StartTime` | `660` (minutes depuis minuit) | |
| `default{Practice,Qualify,Race}Weather` | tableau de 5 nœuds | météo par défaut |
| `defaultRaceLengthTime`, `defaultRaceLengthLaps` | `600`, `0` | |
| `image`, `thumbnail` | `/rest/race/track/{id}/image` | images du tracé |
| `sceneSig` | empreinte | |

Entrée à ignorer : `Livery Showroom` (scène `LIVERYSHOWROOM`).

## 2. `GET /rest/race/track/{id}/trackmap`

Répond **au menu**, pour n'importe quel tracé (100 à 290 Ko). Même forme que `watch/trackmap` :
tableau `{type, x, y, z}`, type 0 = boucle de course (≈ 1 point / 5 m), type 1 = voie des stands,
types ≥ 2 = emplacements de la zone des stands (78 à 148 types selon le circuit).

Comparaison avec les 14 tracés appris en roulant (`app_data/tracks/*.json`) :

- **Forme excellente** : une fois recalé, écart médian 1 à 8 m (20,8 m à Watkins Glen).
- **Le point 0 n'est pas la ligne de départ** : décalage le long du tracé de 20–35 m (Interlagos,
  Barcelone, COTA, Watkins Glen), 235 m (Indianapolis), 625 m (Fuji), 860–895 m (Spa), 1 025 m (Le Mans),
  et jusqu'à 4 550 m sur 5 711 (Daytona), 5 095 m sur 5 360 (Lusail). Sens de parcours toujours celui
  de la course.
- **Aucun type de point ne marque la ligne** : les points les plus proches sont des emplacements de box.

Conséquence : sans échantillons (position, distance-tour) pris en piste, le tracé du jeu donne la forme
d'un circuit mais rien ne peut y être placé à une distance-tour. En séance, `track_align.rs` fait déjà ce
recalage avec `watch/trackmap`. Préchargement abandonné.

Longueur de la boucle du jeu : 0,5 à 2,6 % plus courte que la longueur officielle (axe de la piste).

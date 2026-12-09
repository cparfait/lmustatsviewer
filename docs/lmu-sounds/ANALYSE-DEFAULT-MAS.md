# `Default.mas` — LMU v1.5 (Core 1.5000) : copie, analyse, décodage

Demande (2026-12-08) : copier `Default.mas` de la mise à jour v1.5 (supposé porter les
phrases du spotter), puis « déchiffrer » la copie pour lister les phrases et les moments.

## Résultat en deux lignes

- ✅ **Copie faite** : `docs/lmu-sounds/Default.mas` (octets identiques à l'original, SHA-256 vérifié).
- ❌ **Liste des phrases impossible depuis ce fichier** : c'est une archive **MAS chiffrée
  Studio 397** (comme tout `Core\Sounds\*.mas`), sans aucune partie lisible ; il n'existe
  ni clé ni outil public. Voir §4 (blocage) et §6 (options pour obtenir réellement les
  phrases).

## 1. Identité du fichier copié

| Champ | Valeur |
|---|---|
| Source | `D:\SteamLibrary\steamapps\common\Le Mans Ultimate\Core\Sounds\Default.mas` |
| Copie | `docs/lmu-sounds/Default.mas` (non versionnée, cf. `.gitignore`) |
| Taille | 157 886 135 octets (≈ 150,6 Mio) |
| Date du fichier | 08/12/2026 16:15:23 (installation de la v1.5) |
| SHA-256 source = copie | `B4D7057743562410A2209FBE14175015133569B3E47302AF98453B8F9918D159` |
| Composant (manifeste `default sounds.mft`) | `Name=Default Sounds`, `Version=15`, `Type=3`, `Author=Studio 397`, `ID=AAA9999`, `Flags=2101250` |
| Date du composant | `Date=134407141124930000` (FILETIME) → **2026-12-02 19:41:52 UTC** |

Le manifeste `Core\Sounds\default sounds.mft` est en **texte clair** et donne :

```
Signature=58578f2b1c3540f3e66e23531cc38e18ad094a8a977eef4b6b3726e4b29b6f5b
MASFile=Default.mas ad72d60da3de6776a3c115cd1a7ad9934d2591cfd47d848d09a704733a50a8e8
```

⚠️ **L'empreinte `ad72d60d…` du manifeste ne correspond pas au fichier installé**
(`B4D70577…`). Le même digest apparaît pourtant **en clair dans l'en-tête du `.mas`**
(voir §3) : le manifeste décrit donc une autre forme du paquet que les octets livrés.

Le jeu est bien en 1.5 : `Core\Version.txt` = `1.5000` / `5000`.

## 2. Ce que la v1.5 ajoute côté voix (sources en clair, vérifiées)

Le fichier demandé est le **paquet de sons par défaut** (moteur son rFactor 2). La v1.5
ajoute deux voix d'ingénierie, dont les réglages et libellés sont en clair :

**a) String de `Le Mans Ultimate.exe` (ASCII)**
- `Spotter Volume` (0.0–1.0) · `SOUNDOPT_spotter_vol` · `APP_Slider_Sound_SpotterVolume`
- `Spotter Detail` — « Spotter detail: 0=off 1=limited 2=full » · `GAMEOPT_spotter_detail` ·
  `APP_SpinBox_GameOpt_SpotterDetail` · classes `Options_SpotterSpinBox`, `PFData<PFSpotterLapTimes>`
- `Spotter Laptimes` — « Report laptimes: 0=never 1=non-race 2=always » · `GAMEOPT_spotter_laptimes`
- `Spotter Behind` — « Range behind at which spotter may comment on vehicles around you
  (range ahead is 40% of this value because those vehicles are easier to see) »
- `GAMEOPT_race_director_audio` (directeur de course parlé)

**b) Réglages réels du joueur — `UserData\player\Settings.JSON`**
```
"Spotter Detail": 2,      "Spotter Detail#": "Spotter detail: 0=off 1=low 2=medium 3=high 4=full"
"Spotter Laptimes": 2,    "Spotter Laptimes#": "Report laptimes: 0=never 1=non-race 2=always"
"Spotter Behind": 10.0,   "Spotter Behind#": "Range behind at which spotter may comment on vehicles around you …"
"Spotter Volume": 0.7,    "Spotter Volume#": "0.0-1.0"
"Race Director Audio": 2, "Race Director Text": 2, "Race Director Type": 0
```
→ Les « moments » que le spotter peut commenter sont ainsi **définis par le moteur** :
voitures autour (rayon `Behind` = 10 m derrière, 40 % devant), chronos au tour
(`Laptimes`), rallongés par le directeur de course (« Race Director Audio/Text/Type »,
voix d'Eduardo Freitas : drapeaux, pénalités, départ, voie des stands — cf. journal du
2026-12-08). Ce sont des **conditions de déclenchement**, pas la liste des phrases.

## 3. Analyse du format : archive chiffrée, rien d'exploitable

Tests conduits sur la copie (`docs/lmu-sounds/tools/scan_mas.py`) :

| Test | Résultat |
|---|---|
| Magic en tête | `6D 31 1F 21 5F 1F 3F 45` — **pas** `MAS2`/`MAS3`/`MAS4` |
| 2ᵉ famille (autres paquets) | `CE FE F7 CB CA CA 28 1F` : `Core\Shared\DLC.mas`, `Installed\Vehicles\*\car.mas`, `assets*.mas` |
| Entropie Shannon (64 Kio) | 2 410 blocs : min 7,588 (1er bloc = en-tête) / max 7,998 / moyenne **7,997** |
| `RIFF`, `OggS`, `PK\x03\x04`, `MAS2` | **aucune occurrence** dans 150 Mo |
| `1f 8b` / `78 9c` (zlib/gzip) | occurrences comptées = coïncidences statistiques, pas de flux valide |
| Partie en clair | le digest du manifeste, offset **0x58** (88), 32 octets |

Structure reconstituée de l'en-tête (120 octets) :

```
0x00  : 8 octets  magic de famille  (6D 31 1F 21 5F 1F 3F 45)
0x08  : 80 octets obfusqués/chiffrés (2D 37 08 5A 29 3F 08 55 … ; les 8 premiers
        octets 2D 37 08 5A 29 3F 08 55 sont communs aux paquets récents)
0x58  : 32 octets digest du manifeste, en clair
0x78+ : données chiffrées (entropie ≈ 8)
```

Preuve du schéma : `Installed\Commentary\RaceDirector\1.0\RaceDirector.mas` porte **son**
digest de manifeste au **même offset 0x58** (`9a6a5176…`), et `Core\RaceDirector\RaceDirector.mas`
est **byte-identique** à cette copie (SHA-256 `3AE38AAC…` tous deux) → le paquetage est
**déterministe**, pas un chiffrement propre à l'installation.

En-tête de la copie :

```
6D 31 1F 21 5F 1F 3F 45 2D 37 08 5A 29 3F 08 55 08 DC 61 85 C7 E0 51 3F 76 A0 75 68
D9 00 7A 01 B4 28 05 B2 70 45 D4 4A D0 D4 6B 9B E0 39 84 A4 2E F0 1D 97 9F 00 32 A5
08 2D 45 BF E6 0C 5F C6 E7 1E 9F 40 71 59 D1 B2 79 10 F6 6D E8 D3 BF B8 88 06 D4 AD
72 D6 0D A3 DE 67 76 A3 C1 15 CD 1A 7A D9 93 4D 25 91 CF D4 7D 84 8D 09 A7 04 73 3A
50 A8 E8 0C 0D 01 00 08 00 02 01 8D 01 70 10 48 EA 34 1B 00 00 86 83 42 6F …
```

(À l'offset 0x58 on lit bien `AD 72 D6 0D A3 DE 67 76 … A8 E8` = digest du manifeste.)

## 4. Pourquoi le décodage est bloqué

1. **Chiffrement propriétaire Studio 397** : le contenu de tous les `Core\Sounds\*.mas`
   est chiffré (entropie ≈ 8, aucun magic, aucun en-tête MAS d'origine lisible).
2. **Aucun outil public** ne le lit : [MAS2Extract](https://github.com/nlhans/MAS2Extract)
   ne traite que les `.mas` **non chiffrés** d'rFactor 2 ; les archives officielles
   chiffrées n'ont pas de décodeur public.
3. **Contexte projet** : la règle « casser le chiffrement de Studio 397 est exclu » a été
   **retirée de `docs/analyses/ANALYSE-JEU-LMU-2026-12-07.md`** le 2026-12-08 (demande du mainteneur) ;
   le constat du journal du 2026-12-08 (« répliques audio dans `Core/Sounds/*.mas`
   chiffrés : non lues ») reste descriptif, et l'EULA Steam §2.1.4 (rétro-ingénierie) est
   une contrainte externe indépendante du dépôt.
4. **Aucune trace texte** ailleurs : ni l'UI (`Bin\UI.zip`, 5 124 entrées), ni les
   `locales\*.pak`, ni `UserData` (`Settings.JSON`, logs) ne contiennent les phrases ;
   l'exe ne cite que les réglages. Les `*.wav` nommés dans l'exe (`click.wav`,
   `announcer_1.wav`…) ne concernent pas le spotter.

**Conclusion** : sans casser la protection (décision exclue par le projet), il est
impossible de produire « les phrases et les moments » à partir de `Default.mas`.
Conformément à `docs/analyses/ANALYSE-JEU-LMU-2026-12-07.md` : **on n'invente pas** de liste de phrases.

## 5. Ce que la v1.5 annonce publiquement (pour mémoire)

- v1.5 = **système de directeur de course** (audio + texte) + US Track Pack 3
  ([traxion.gg](https://traxion.gg/le-mans-ultimate-v1-5-patch-notes-more-online-improvements-promised/),
  [motorsport-total.com](https://www.motorsport-total.com/games/news/le-mans-ultimate-v15-update-kommt-mit-race-director-feature-und-us-track-pack-3-26120603),
  [17173](https://news.17173.com/content/12082026/232141836.shtml)).
- Dans l'app, la v1.0.11 a déjà été alignée (`game_voice_status`, `gameVoicesOn`,
  `GameVoicesBanner` — journal du 2026-12-08).

## 6. Options pour obtenir réellement les phrases (à décider par le mainteneur)

- **A. Écoute en jeu + transcription** (sans extraction, conforme) : dans LMU 1.5, passer
  `Spotter Detail` à 3–4 et `Race Director Audio`/`Text` au maximum, rouler (AI de
  proximité, chronos), relever chaque déclencheur et sa réplique. On enregistre la sortie
  audio du PC et on transcrit — liste fiable des phrases **et** des moments, issue du jeu
  lui-même (pas du fichier).
- **B. Statu quo applicatif** : l'app possède déjà son propre ingénieur/spotter (catalogue
  `live.v*`/`sp*`), documenté et testé ; rien à extraire du jeu.
- **C. Étude d'ingénierie inverse** du déchiffrement dans `Le Mans Ultimate.exe`
  (Ghidra/REA) pour retrouver la routine MAS : la règle interne d'exclusion a été
  retirée (2026-12-08) ; restent l'EULA §2.1.4, la lourdeur (exe 32 Mo, chiffrement
  propriétaire, aucune clé publique) et l'absence de garantie → **évaluée au §8 :
  non retenue à court terme**.

## 7. Livrables

- `docs/lmu-sounds/Default.mas` — copie exacte (150,6 Mo, non versionnée).
- `docs/lmu-sounds/ANALYSE-DEFAULT-MAS.md` — ce rapport.
- `docs/lmu-sounds/tools/` — **outil `mas-extract.ps1`** (auto-suffisant, 32 bits) :
  `-List` (table des fichiers d'une archive) / `-Extract` (déchiffre + zlib + écrit les
  fichiers, avec recherche des clés de fichiers par signature + PRNG). Dépendances une
  fois : `tools/dl/rfactor2dec/rfactor2dec.dll` (aluigi) et `tools/dl/rfactor2.bms`.
  Exemple : `& $env:WINDIR\SysWOW64\WindowsPowerShell\v1.0\powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\mas-extract.ps1 -Mas "<archive>.mas" -Extract -OutDir .\out\X`
- `docs/lmu-sounds/PHRASES-ET-MOMENTS.md` — **phrases du spotter et moments**, sortis
  de `Core\RaceDirector\RaceDirector.mas` (40 clips `engineer_*`, 88 événements de
  `Commentary.json`, clips numérotés, chiffres/classes/raisons).
- Scripts historiques (pré-outil) : `scan_mas.py`, `mas_crack.cs`, `run_mas_crack.ps1`,
  `dec_header_ps32.ps1`…

## 8. Étude de faisabilité du déchiffrement (2026-12-08)

Question : peut-on retrouver l'algorithme/la clé de ces `.mas` (demande mainteneur,
règle d'exclusion retirée du rapport du 2026-12-07) ?

**Faits établis**

- **Moteur rFactor 2** : chemins PDB internes
  `…\ISI Code Library\MASLib\Source\Masfile.cpp`, classes `Mas::IMasFileReader`,
  `CMasFileSimpleReader`, `CMasFileSteamReader`, fonctions `LoadMASFiles` /
  `AddMASFiles` / `DeleteMASFiles`, parseur `.mft` (`MASFile=%[^`), messages
  `Invalid MAS file header for %.*s`.
- **Deux familles chiffrées** dans l'installation : A `6D 31 1F 21 5F 1F 3F 45`
  (`Default.mas`, `Ambient.mas`, `Secondary.mas`, `RaceDirector.mas`, Core) ; B
  `CE FE F7 CB CA CA 28 1F` (`DLC.mas`, `car.mas`, `assets*.mas`). Ces magics
  n'apparaissent **pas** littéralement dans l'exe (0 occurrence) → pas de constante
  à ancrer.
- **Crypto presente** : OpenSSL 3 embarqué (`EVP_*`, tables de chiffrements) +
  imports `bcrypt.dll`, `crypt32.dll`, `WINTRUST` ; chaînes `AES`, `ChaCha`.
- **Aucun outil MAS livré** (ni `mas2.exe`, ni exécutable moddev ; `Support/` = SDK
  mémoire partagée, gabarits livrées, licences).
- **Statut public** : le déchiffreur public rF2 (`rfactor2dec_dll` + `rfactor2.bms`
  0.1.4) ne couvre que l'« usual encryption » dont la signature attendue est
  `66 31 05 44 20 7D` — présente dans LMU **uniquement** pour
  `Installed\Commentary\Commentary\1.0\CommentaryEnglish-USA.mas` (vieux composant
  commentaire rF2). La famille B est citée mot pour mot dans le fil
  [ZenHAX](http://aluigi.zenhax.com/viewtopic.php@t=4714.html) comme signature
  inconnue, et son auteur (aluigi) écrit : « I checked a couple of mas files and I
  confirm that the algorithm is different… it was a huge work and I don't plan to
  redo the same now », « nobody has expressed interest in working on this
  encryption yet » → **non résolu publiquement**, fil ouvert depuis des années.
- **Outils locaux** : aucun décompilateur (ni Ghidra, ni IDA, ni radare/capstone) ;
  REA non connecté ; HTTPS sortant bloqué pour les téléchargements
  (raw.githubusercontent, guide.lemansultimate.com) → pas d'installation rapide.

**Verdict : faisabilité faible à court terme.** `Default.mas` (famille A) relève de
l'algorithme « nouveau » jamais déchiffré. Le seul chemin serait une recherche
originale (retrouver la routine de `MASLib` dans l'exe 32 Mo, en extraire clé/cipher,
réimplémenter) — l'algorithme *précédent* a coûté « a huge work » à un RE confirmé et
le nouveau n'intéresse personne : des jours à semaines, sans garantie, sous EULA §2.1.4.
Point bonus : `CommentaryEnglish-USA.mas` est en format **ancien** (signature
`66 31 05 44 20 7D`) et serait, lui, compatible avec les outils rF2 publics — mais ce
n'est pas la voix du spotter.

**Recommandation** : pour « lister les phrases et les moments », passer par l'écoute
en jeu (§6 option A) ; les réglages du jeu disent déjà *quand* le spotter parle.

## 9. Décodage effectif (2026-12-08, suite) — le spotter est dans `RaceDirector.mas`

La piste publique s'est révélée exploitable : les vieux déchiffreurs rFactor 2
d'aluigi (`rfactor2dec_dll` + `rfactor2.bms`) ont été retrouvés et rejoués hors
réseau. Résultat sur LMU 1.5 :

- **En-têtes** : la fonction de déchiffrement d'en-tête (`00475BD0`) est **toujours
  valable** telle quelle. Les tables de fichiers des `.mas` se lisent donc
  (flags, nom 228 o, offset/size/zsize) ; `Default.mas` = **269 sons communs**
  (`COAST`, `CONEHIT`, `CRASH`, `GT3_*`…) — **ce n'est pas le spotter**.
- **Le spotter et le directeur de course** sont dans
  **`Core\RaceDirector\RaceDirector.mas`** : 149 fichiers, dont **40 clips
  `engineer_*`** (voix du spotter) + les clips « moments » numérotés
  (`13_green_flag`, `15_yellow_flag_sector`, `33_wrong_way`…) + chiffres/classes/
  raisons de pénalité, et **`Commentary.json`** (88 événements → séquences de fichiers).
- **Extraction** : cette archive n'applique **pas de chiffrement par fichier**
  (signature = sign des clés d'en-tête) ; ses données sont du **zlib pur**
  (`78 DA`) → extraites intégralement : **149/149 WAV** (vraie voix, 8 kHz mono,
  ex. `engineer_car_inside.wav` = 0,7 s).
- **Validation du pipeline** : l'archive legacy rF2 `CommentaryEnglish-USA.mas`
  (ancien format, chiffrement par fichier) s'extrait aussi **114/114** → l'outillage
  est correct ; seules les archives LMU à chiffrement par fichier (dont
  `Default.mas`) restent partiellement bloquées (le chiffreur 2008 ne correspond
  plus à la variante LMU 2.9x), mais ce ne sont pas les voix du spotter.

Livrables : `docs/lmu-sounds/PHRASES-ET-MOMENTS.md` (tableaux complets),
`docs/lmu-sounds/tools/out/RaceDirector/` (148 WAV + JSON), outils
`docs/lmu-sounds/tools/` (mas_crack.cs + scripts 32 bits). Sorties non versionnées.

### 9.1 Inventaire précis de `Default.mas` (ce que l'en-tête révèle)

- **269 entrées** : **268 WAV** + **`SampleEvents.json`** (le branchement événement → fichiers,
  équivalent de `Commentary.json`, mais dans la partie chiffrée donc illisible).
- En-tête **68 876 o** → données à `0x7C + 68 876 = 69 000` ; table contiguë sans trou
  (dernier `off + zsize` = 157 817 135 = taille du fichier − 69 000).
- Décompressé : **176,9 Mo** ; stocké (chiffré+zlib) : **150,5 Mo**.
- Contenu = **sons de véhicule / environnement / interface**, pas de voix :
  `GT3_*` (106), `LMP_*` (101), `LMHd/LMDh/LMH*` (16), `h_*` héritage rF2 (21),
  `UI_*` (4, dont les deux boucles d'ambiance de menu de 44,2 et 18,0 Mo = 40 % du poids),
  `Dummy_*` (2), génériques (19 : `COAST`, `CONEHIT`, `CRASH`, `GRAVEL`, `RUMBLE`, `SCRUB`,
  `SKID`, `STARTER`, `IDLE`, `POWER`, `seat`, `*_RAIN_INSIDE`, `TURBO_*`).
- **Chiffrement par fichier confirmé** (`sans-chiffrement-fichier=False`) : les payloads commencent par
  des octets non-zlib (`COAST` = `0E CE 89 F7…`) et ne se décompressent pas ; aucune extraction possible.

Détail complet (les 269 noms + tailles + offsets, par famille) :
`docs/lmu-sounds/DEFAULT-MAS-INVENTAIRE.md` (+ `DefaultMas.inventory.json`, générés par
`tools/build_default_inventory.py`).


# Le plugin mémoire partagée (rFactor2SharedMemoryMapPlugin64.dll)

> Doc de référence pour LMU Stats Viewer. Sources : README officiel du plugin
> (<https://github.com/TheIronWolfModding/rF2SharedMemoryMapPlugin>) et page LMU de
> CrewChief (<https://mr_belowski.gitlab.io/CrewChiefV4/GettingStarted_GameSpecific_rFactor2.html>).

## 1. À quoi il sert

Le plugin tourne **dans le processus de LMU** et recopie l'état interne du jeu dans des
les lisent sans ralentir la boucle du jeu. C'est un miroir, pas une API de pilotage.

Ce que LMU publie **sans** lui (`LMU_Data`, header `Support\SharedMemoryInterface`) :
séance, voitures, télémétrie, météo, drapeaux, chemins. Ce que le plugin ajoute et que
`LMU_Data` ne contient pas :

- `$rFactor2SMMP_Extended$` : dernier message du centre de messages, bandeau d'état,
  dégâts suivis, vitesse limite des stands, état de session ;
- `$rFactor2SMMP_Rules$` : règles de piste (voiture de sécurité, ordre figé, colonnes,
  qui suivre).

## 2. Installation

1. Copier `rFactor2SharedMemoryMapPlugin64.dll` dans
   `<LMU>\Plugins\` (notre app le fait avec le bouton « Installer automatiquement »).
2. L'activer dans `<LMU>\UserData\player\CustomPluginVariables.JSON` :

```json
{
  "rFactor2SharedMemoryMapPlugin64.dll": {
    " Enabled": 1,
    "DebugISIInternals": 0,
    "DebugOutputLevel": 0,
    "EnableDirectMemoryAccess": 1
  }
}
```

- **`" Enabled"` avec l'espace initial** : c'est le nom exact de la clé ; `"Enabled"`
  sans espace est ignoré.
- **`EnableDirectMemoryAccess`** : `1` est **nécessaire** pour le centre de messages, le
  bandeau d'état et la vitesse limite des stands (l'auteur les garde hors du mode
  standard, « off by default »). Sans lui, ces trois-là restent vides.
- **Runtime** : le plugin est compilé pour VC12 (VS 2013), il lui faut `MSVCR120.dll`.
  Les installeurs sont dans `<LMU>\Support\Runtimes\` (`vcredist_2013_x64.exe`).
- Le jeu doit être **relancé** : un plugin se charge au démarrage, pas à chaud.

## 3. Zones et cadences

| Zone | Contenu | Cadence |
|---|---|---|
| `$rFactor2SMMP_Telemetry$` | télémétrie de chaque voiture | 50 Hz |
| `$rFactor2SMMP_Scoring$` | classement, tours, secteurs, positions | 5 Hz |
| `$rFactor2SMMP_Rules$` | règles de piste, voiture de sécurité | 3 Hz |
| `$rFactor2SMMP_Extended$` | messages, dégâts, limiteur, session | 5 Hz + rappels |
| `$rFactor2SMMP_PitInfo$`, `_Weather$`, `_ForceFeedback$`, `_Graphics$` | stands, météo, FFB, caméra | 100 / 1 / 400 / 400 Hz |

Les buffers sont protégés par des compteurs de version en début de zone : lire
`begin`/`end` et vérifier `begin == end != 0` évite une trame à moitié écrite.

## 4. Réglages utiles

`UnsubscribedBuffersMask` désactive des zones en additionnant des drapeaux :

```
Telemetry = 1, Scoring = 2, Rules = 4, MultiRules = 8,
ForceFeedback = 16, Graphics = 32, PitInfo = 64, Weather = 128
```

`160` = 128 + 32 → météo et graphismes désactivés (c'est la valeur présente dans la
config du mainteneur ; notre app ne lit ni l'une ni l'autre).

`Extended` **ne peut pas** être désactivé. Désactiver `Scoring` désactive aussi l'entrée
« Plugin Control ».

## 5. Limites connues

- 128 voitures maximum, identifiants positifs, écart max-min ≤ 512.
- Une trame télémétrie ne doit pas dépasser 2 ms de temps simulé (≈ 50 Hz).
- Le binaire est **remplacé par CrewChief** à chaque mise à jour de celui-ci : il peut
  donc changer de version sous nos pieds. Le plugin incrémente ses deux premiers chiffres
  de version quand la disposition mémoire change ; `Extended` est le plus fragile.
- Licence de redistribution : inclure le DLL est permis si la distribution est gratuite
  **et** si le README du plugin est inclus.

## 6. Dépannage

| Symptôme | Cause probable |
|---|---|
| « Failed to initialize … Shared Memory » | DLL absente du dossier `Plugins`, ou `Enabled: 0` |
| Le jeu ne voit pas le plugin | jeu non relancé après modification du JSON |
| Erreur au chargement | `MSVCR120.dll` absent (installer `vcredist_2013_x64`) |
| Zones présentes mais figées | jeu fermé, ou mapping maintenu par un autre outil (SimHub) |
| Messages/pénalités absents alors que le reste marche | `EnableDirectMemoryAccess: 0` |
| Deux DLL concurrentes (`LMU.3.8…` de CrewChief) | sans effet sur nous : nous ne lisons que les noms `$rFactor2SMMP_*$` |

## 7. Ce qu'en fait LMU Stats Viewer

- Sources lues : `Scoring`, `Telemetry`, `Extended`, `Rules`.
- Depuis D-48, le plugin est la source **par défaut** ; `LMU_Data` sert de repli si ses
  zones sont absentes (`LMU_LIVE_SOURCE=native` force ce repli pour un essai).
- Sans plugin : le direct tient, mais perdent les messages du jeu, les règles de piste,
  les dégâts détaillés et la vitesse limite des stands.

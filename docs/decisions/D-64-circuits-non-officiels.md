# D-64 — Circuits non officiels : l'app installe et retire un circuit modé, avec contrôle de version (2026-12-13)

**Décidé le 2026-12-13 par le mainteneur** (« peut on ajouter une option sur l'app pour passer en mode
circuits non officiels en faisant les copies de fichiers nécessaires ? » ; « il faut une vérif de la
version des mods et un check pour les mises à jour, juste un lien »).

Contexte : les circuits modés pour LMU (Overtake : Jalan Pekeliling / Sepang, Bathurst 2024, Le Grand
Circuit 1967, Nordschleife3) ajoutent un dossier sous `Installed\Locations` et **remplacent**
`Core\Shared\BoP.mas` et `Core\Shared\Championship.mas`. Un seul à la fois (chacun a son propre
`Championship.mas`). Fichiers modifiés → le jeu refuse le multijoueur jusqu'à leur retour.

1. **Première écriture de l'app dans les fichiers du jeu**, limitée à ces deux `.mas` et aux dossiers
   de circuit ajoutés. Rien d'autre n'est copié du mod (scripts `.bat`, autres fichiers : ignorés et
   signalés). Aucun programme du mod n'est lancé.
2. **Chemins fixés côté Rust** : dossier du jeu = `lmu_path` de la config ; dossier du mod choisi dans
   une boîte ouverte par Rust et retenu par lui. La page ne transmet jamais de chemin.
3. **Un mod actif au plus.** Installer exige le mode officiel ; jeu lancé → refus. Un dossier de
   circuit déjà présent n'est jamais écrasé. Échec en cours de copie → tout est défait.
4. **Sauvegarde datée par le build Steam** (`appmanifest_2399420.acf`, `buildid`) et par
   `Core\Version.txt`, avec l'empreinte SHA-256 des deux `.mas` d'origine et de ceux du mod.
5. **Retour au mode officiel** :
   - `.mas` du mod en place et même build → la sauvegarde est remise ;
   - `.mas` déjà remplacés (mise à jour du jeu) → la sauvegarde, périmée, n'est **pas** remise ;
   - `.mas` du mod en place mais build changé → la sauvegarde n'est pas remise : l'app demande de
     « Vérifier l'intégrité des fichiers » dans Steam.
   Dans tous les cas, les dossiers de circuit ajoutés par l'app sont retirés.
6. **Vérification de version** : le catalogue (`public/data/track-mods.json`) donne pour chaque mod la
   version du jeu visée. Version du jeu différente → avertissement avant l'installation (installation
   possible quand même). Une mise à jour du jeu détectée pendant qu'un mod est actif est signalée.
7. **Mises à jour des mods : un lien** vers la page du mod, rien de plus (pas de lecture du site).
8. **Interrupteur dans la Vue d'ensemble** (même jour, « il faut aussi un on / off » → « Oui, ajoute-le »).
   Coupé = retour au mode officiel (§5). Rallumé = le **dernier mod installé**, recopié depuis son
   dossier : l'app retient ce dossier (`track_mods/last.json`, chemin venu de la boîte ouverte par Rust)
   et la fiche du mod, gardés après le retour. Version du jeu différente → confirmation (§6). Dossier
   supprimé ou aucun mod encore installé → l'interrupteur ouvre la section pour en choisir un.
9. **Scan du jeu** (même jour, « on peut le scanner pour voir si des circuits sont déjà installés ? et
   connaître leur version ? » → « Oui, ajoute-le »). Chaque dossier de `Installed\Locations` a une fiche
   `.mft` dans son sous-dossier de version : officiel = `Author=Studio 397` et `Origin=0`, tout le reste
   est listé (nom, auteur, version, installé par l'app ou non), ainsi que les `LMU_Mod_Backup\*` des
   scripts des mods. Un circuit posé **hors de l'app** bloque l'installation (`foreign_mod`) : ses `.mas`
   sont peut-être déjà en place, la sauvegarde ne serait pas celle du jeu. L'app ne le retire pas
   elle-même (elle n'a pas les fichiers d'origine) : elle explique comment. La version lue est celle du
   circuit, pas celle de la publication ; le catalogue note la correspondance (`circuitFolder`,
   `circuitVersion`) à mesure que les archives sont vues.
10. **Changer de circuit d'un clic** (même jour, « donc on doit vider le répertoire pour le remplacer
    par un autre circuit ? » → « Oui, ajoute-le »). La bibliothèque `track_mods/library.json` remplace
    `last.json` (relu une fois, puis effacé) : chaque mod déjà installé y garde son dossier et sa fiche,
    le plus récent en tête. « Installer » / « Passer à ce circuit » sur chaque ligne = retour au mode
    officiel (§5) puis installation, en une commande (`track_mods_switch`). Refusé (`switch_unsafe`) si
    ce retour ne remettrait pas les fichiers d'origine (jeu mis à jour entre-temps) : on ne bascule
    jamais d'un mod à l'autre sans repasser par les fichiers du jeu. Toujours un seul circuit à la fois.
11. **Import d'un `.zip`** (même jour, « est-ce que l'on peut importer les zip » → « Oui, ajoute-le »).
    Boîte ouverte par Rust (filtre `.zip`), extraction **à côté de l'archive** dans un dossier du même nom
    (`Bathurst_LMU.zip` → `Bathurst_LMU\`), puis même aperçu et même installation qu'un dossier. Seuls
    sont extraits `Installed/Locations/<circuit>/…` et les deux `.mas` de `Core/Shared` : jamais les
    scripts ni le reste. Chemins filtrés par `enclosed_name` (zip-slip). Extraction dans
    `<nom>.extracting` puis renommage ; dossier déjà extrait repris ; dossier homonyme sans mod → refus.
    Deflate seulement (format des mods connus) : pas de `.7z` ni `.rar`.
12. **Dossier d'attente `LMU_Mods`** (même jour, « il faut les installer dans un autre répertoire
    temporaire et à l'activation les mettre dans le bon »). Remplace la recopie à chaque activation et
    l'idée de laisser tous les circuits dans le jeu (les auteurs demandent de retirer le dossier avant de
    rejouer en ligne). `LMU_Mods` est à la racine de la bibliothèque Steam du jeu
    (`D:\SteamLibrary\LMU_Mods`) : même disque, **hors** du dossier du jeu. Chaque mod y est rangé une
    fois (copie des seuls circuits et `.mas` depuis le dossier choisi, laissé intact ; un `.zip` y est
    extrait directement). Activer = **déplacer** le dossier du circuit dans `Installed\Locations` et
    copier les deux `.mas` ; revenir = le redéplacer dans `LMU_Mods`. `ActiveMod.staged` garde l'origine ;
    une installation d'avant (sans `staged`) est supprimée au retour, comme avant. D'un disque à l'autre,
    le déplacement devient copie + suppression.
13. **Dossier d'attente réglable et mémorisé** (même jour, « il faut proposer à l'utilisateur le
    répertoire puis le conserver en mémoire comme les autres chemins […] l'ajouter à partir du moment où
    on l'a utilisé »). Clé de configuration `track_mods_dir`. Tant qu'elle est vide, la section **propose**
    `LMU_Mods` à la racine de la bibliothèque Steam du jeu, avec « Changer… » (boîte ouverte par Rust, la
    page ne passe jamais de chemin). Elle est écrite au premier usage (import, installation, bascule) ou
    au choix explicite. Le champ n'est que dans la section des circuits (Cris : « il ne le faut qu'en bas » ; d'abord aussi mis dans les chemins de la Configuration, retiré). Refus d'un
    dossier **dans** le dossier du jeu (`staging_in_game`). Autre disque que le jeu → avertissement
    (l'activation redevient une copie). Changer de dossier ne déplace pas les mods déjà rangés : la
    bibliothèque garde leur chemin.
14. **Alerte au lancement hors de l'app** (même jour : un mod laissé actif, jeu lancé par Steam →
    erreur puis réparation des fichiers par Steam ; « il faut une alerte »). `launch_lmu` note l'heure
    de chaque lancement par l'app ; `track_mods_watch` (relevé léger toutes les 4 s, fenêtre principale)
    dit si le jeu tourne, quel circuit est actif et si l'app l'a lancé il y a moins de 3 minutes. Jeu
    qui démarre avec un circuit actif sans lancement de l'app → boîte d'alerte : fermer le jeu et le
    relancer par « Lancer », doublée d'une annonce vocale (priorité critique : le pilote est peut-être déjà dans le jeu). L'app ne peut pas empêcher Steam de démarrer le jeu, seulement prévenir.
15. **Activation bloquée à partir de LMU 1.5** (même jour, essai de Cris puis « Oui, bloque »).
    LMU 1.5 contrôle 392 fichiers d'installation au démarrage (`ContentInteg`) et se ferme si
    `BoP.mas` ou `Championship.mas` a changé, en programmant une vérification Steam ; constaté avec un
    lancement direct de l'exe. `checks_its_files(version) = version ≥ 1.5` : `install_into` et
    `switch_to` refusent (`game_checks_files`) avant de toucher au jeu ; le statut porte `blocked`.
    Restent permis : le retour au mode officiel, l'import et le rangement, la liste, les versions.
    Bandeau rouge dans la section ; « Lancer » et « Installer » grisés (sauf le circuit déjà actif) ;
    interrupteur de la Vue d'ensemble : on peut couper, plus allumer. À lever le jour où un mod passe
    ce contrôle. Au passage, l'interrupteur ouvre la section quand plusieurs circuits sont installés.

# Paquet de phrases Piper pré-générées — étude (2026-12-10)

> Demande de Cris (10/12) : « on ne peut pas faire comme Derek avoir des packs Piper, pour éviter
> de le faire faire au joueur ? ». Statut (10/12, soir) : **validé et fait, sauf le paquet Derek**
> (« fais tout sauf les paquets Derek pour le moment ») — décision
> [D-50](../decisions/D-50-beaucoup-de-variantes-pour-la-radio.md). Ce qui a été fait : § 7.

## 0. En bref

- **Le paquet Derek couvre déjà presque tout.** Mesuré le 10/12 avec le paquet v5 installé :
  sur les **589 phrases** que « Phrases Piper préparées » génère (`buildPrepList(...).phrases`),
  **11 seulement** sont absentes du paquet Derek (FR, EN, ES, IT ; 3 en DE). Quand le paquet est
  actif, Piper ne dit que ces 11 phrases-là. Générer les 589 phrases est donc du travail perdu
  pour un joueur qui a Derek.
- **La préparation actuelle a un défaut de clé** (FR) : 80 phrases sur 589 changent avec
  `localPronunciation` (« je » → « jeu », « Le Mans », « podium »). La préparation calcule la
  clé sur le texte brut, la lecture (`synthBuffer`) sur le texte prononcé : ces 80 fichiers ne
  sont **jamais relus**, et ils sont générés sans la bonne prononciation.
- **Recommandation** : (1) corriger la préparation pour qu'elle ne génère que ce que le paquet
  Derek n'a pas (≈ 11 phrases, quelques secondes, plus de fenêtre « 551 phrases ») et sur le
  texte prononcé ; (2) **seulement ensuite**, si on veut couvrir les joueurs sans paquet Derek,
  un paquet Piper par langue pour la voix par défaut, en **Opus**, **≈ 5,5 Mo par langue
  (≈ 27 Mo pour les 5)**, proposé au téléchargement de la voix Piper par défaut.
- **Beaucoup plus de variantes** (consigne de Cris, § 6) : ≈ 2 000 phrases par langue au lieu
  de 589, soit **≈ 18 Mo par langue en Opus (≈ 90 Mo pour les 5)**. À ce volume, la préparation
  sur le PC prendrait 10 à 30 min par langue : le paquet Piper devient utile, et l'ordre du § 4
  change.

## 1. Mesures (10/12/2026, machine de Cris)

| Langue | Phrases préparées | Caractères | Absentes du paquet Derek v5 | Changées par `localPronunciation` |
|---|---|---|---|---|
| FR | 589 | 23 209 | 11 (« des pneus tendres neufs »…) | **80** |
| EN | 589 | 20 045 | 11 (« new soft tyres »…) | 0 |
| ES | 588 | 23 489 | 11 | 0 |
| DE | 588 | 22 478 | 3 (« die komplette Reparatur »…) | 0 |
| IT | 589 | 23 255 | 11 | 0 |

Les phrases absentes de Derek sont les morceaux de relecture des ordres au stand ajoutés après
le paquet v5 (gommes, réparations) : elles disparaîtront au prochain paquet Derek.

Taille par phrase, mesurée sur 40 WAV du cache `tts_piper` de chaque voix, réencodés avec ffmpeg :

| Voix | WAV (format du cache) | Opus 24 kb/s (voip) | MP3 48 kb/s |
|---|---|---|---|
| Tom (`fr`, 44,1 kHz) | 262 Ko | 9 Ko | 18 Ko |
| UPMC (22 kHz) | 137 Ko | 9 Ko | 19 Ko |

Pour 589 phrases et une voix : **WAV 80 à 155 Mo**, **MP3 ≈ 11 Mo**, **Opus ≈ 5,5 Mo**.
Le paquet Derek est en MP3 (≈ 32 Ko par phrase, 44 Mo pour 1 359 fichiers).

## 2. Réponses aux questions

### Voix et langues
La voix **par défaut** de chaque langue (`<code>.onnx`, ligne `is_default` de `assets.rs`),
locuteur 0 :

| Langue | Voix | Licence (MODEL_CARD Hugging Face) | Paquet possible ? |
|---|---|---|---|
| FR | **UPMC, locuteur Pierre** (D-16 ; Tom n'est plus la voix par défaut) | CC BY-SA 4.0 | Oui, paquet sous la même licence |
| EN | Ryan | **CC BY-NC-SA 4.0** | Oui si l'app reste gratuite ; paquet sous la même licence |
| ES | DaveFX | CC0 | Oui |
| DE | Thorsten | CC0 | Oui |
| IT | Paola | CC0 | Oui |

Les autres voix (Siwis CC BY 4.0, UPMC CC BY-SA 4.0, Alan « tous droits réservés, pas d'usage
commercial », Sharvard CC BY 3.0, Serena CC BY 4.0, Claude Apache-2.0, Eva K et Riccardo M-AILABS
non vérifiée) gardent la préparation sur le PC : un paquet par voix multiplierait les fichiers
pour peu de joueurs.

### Vitesse et locuteur
La clé (`piperCacheKey`) = sha256(`locuteur|vitesse|langue|texte`), rangée par voix. Le curseur va
de 0,6 à 1,6 par pas de 0,05 (21 valeurs) : un paquet par vitesse n'a pas de sens.
Proposition : le paquet est rendu à **1,05** (défaut), locuteur 0, et n'est lu **que si la voix,
le locuteur et la vitesse du joueur sont ceux du paquet**. Sinon, comportement actuel
(préparation sur le PC). Contrairement à Derek (lu à toutes les vitesses, D2 du plan), on ne
mélange pas : la même voix Piper à deux vitesses dans une même phrase recollée s'entendrait.

### Format
**Opus** (Ogg, 24 kb/s, mono) : 30 fois plus petit que le WAV de Tom, voix parlée sans perte
audible à la radio (filtre radio appliqué ensuite). `decodeAudioData` de WebView2 lit l'Ogg/Opus.
MP3 48 kb/s reste possible (même chemin que Derek, déjà éprouvé) pour 2 fois plus lourd. Le
backend ne dépend pas du format : `tts_synthesize` renvoie les octets lus, le front décode.

### Où le ranger, comment le lire
Pas dans `tts_piper/` (c'est un cache, effacé avec la voix par `clear_voice_cache`, et
qu'on peut vider). Dossier à part, comme Derek : `app_data/piper_pack/<langue>/` avec
`manifest.json` (voix, locuteur, vitesse, format, liste des clés) et `<clé>.audio`.
Dans `tts_synthesize` : si `cache_key` est donnée, chercher d'abord `tts_piper/<voix>/<clé>.wav`,
puis le paquet si son manifeste correspond à la voix demandée. `tts_piper_cache_missing` compte
les deux, donc la préparation n'a plus rien à faire quand le paquet est là.

### Téléchargement
À l'installation de la **voix Piper par défaut** (`VoiceDownloads.tsx`, déjà là où la
préparation est proposée) : la voix (≈ 63 Mo) et son paquet (≈ 5,5 Mo) en une fois ; même
mécanique que `voicepack` dans `assets.rs` (zip, taille + SHA-256, VPS `/packs/`). Pas dans
l'installateur : les voix n'y sont plus (README `resources/tts`), et 5 langues = 27 Mo pour
une seule utilisée.

### Script de génération
`scripts/piper-pack/build.mjs`, calqué sur `scripts/voice-pack/build.mjs` (bundle esbuild de
`entry.ts`) :
1. `buildPrepList(lang, t, live, []).phrases` avec les textes par défaut — exactement ce que
   `piperPhrases` donne dans l'app ;
2. **texte prononcé** = `localPronunciation(texte, lang)` ; clé = sha256(`0|1.05|<langue>|<texte prononcé>`)
   (même formule que `piperCacheKey`), phrases non fixes (`isFixedPhrase` faux) écartées ;
3. synthèse avec le `piper.exe` de `src-tauri/resources/tts/piper` et le modèle par défaut
   téléchargé (mode `--json-input`, `--length_scale 0.952`), puis `ffmpeg -c:a libopus -b:a 24k` ;
4. reprise du cache `tts_piper/<voix>/` du mainteneur quand la clé y est ;
5. `--zip` : `piper-pack-<langue>-v<N>.zip`, la ligne à coller dans `assets.rs`.
Coût : nul (local), quelques minutes par langue.

## 3. Licences : ce qu'il faut faire

- Redistribuer des sorties d'une voix, c'est diffuser une œuvre dérivée du jeu de données :
  **créditer** chaque voix (page Crédits + `manifest.json`), et mettre le paquet sous la même
  licence quand elle est « SA » (Ryan : CC BY-NC-SA 4.0 ; l'app étant gratuite, le « NC » est
  respecté tant qu'elle le reste).
- **Tom (AGPLv3)** : licence logicielle appliquée à une voix, portée incertaine sur les sorties.
  Sans objet : la voix française par défaut est UPMC (Pierre), en CC BY-SA 4.0. Chaque zip
  contient un `LICENSE.txt` (licence et source du jeu de données).
- Alan : ne jamais publier de paquet (« All Rights Reserved »).

## 4. Proposition d'ordre

1. **Corriger la préparation** (`piperPrep.ts`, après la session qui enquête sur le blocage
   0 / 551) : clé et synthèse sur `localPronunciation` ; quand le paquet Derek est actif, ne
   préparer que `voicePackMissing(...)`. Effet immédiat : plus de fenêtre « 551 phrases » pour
   un joueur qui a Derek, ≈ 11 phrases faites en quelques secondes. Aucun téléchargement.
2. **Choix de variante selon la voix** (§ 6.4) : indispensable avant d'ajouter des variantes,
   sinon un joueur qui a Derek entend Piper sur toute variante absente du paquet.
3. **Variantes** : nouvelle décision qui relève les plafonds des tests, puis textes enrichis,
   langue par langue (§ 6).
4. **Paquet Piper** (ce document), qui devient utile avec ≈ 2 000 phrases par langue :
   ≈ 2 sessions (script, lecture dans `tts.rs`, ligne `assets.rs`, test du catalogue),
   ≈ 90 Mo sur le VPS pour les 5 langues. Republier le paquet Derek en même temps (v6) pour
   qu'il ait les mêmes variantes.

Sans variantes supplémentaires, l'étape 4 se limite aux joueurs qui coupent Derek
(≈ 27 Mo pour les 5 langues), et on peut l'attendre.

## 5. Décisions à prendre (Cris)

| # | Question | Proposition |
|---|---|---|
| P1 | Faire l'étape 1 (préparation limitée à ce que Derek n'a pas) ? | Oui, d'abord |
| P2 | Faire un paquet Piper ? | Oui si on enrichit les variantes (P6) ; sinon plus tard |
| P3 | Format | Opus 24 kb/s |
| P4 | Langues | ES, DE, IT (CC0), EN (Ryan, NC-SA) ; FR à trancher (Tom AGPLv3) |
| P5 | Vitesse / locuteur différents | Paquet ignoré, préparation sur le PC comme aujourd'hui |
| P6 | Plafond de variantes (§ 6.1) | 8 pour les phrases fréquentes, 4 pour les autres, réflexes inchangés |
| P7 | Le paquet Derek suit-il ? | Oui, régénéré avec les mêmes textes (≈ 15 $ pour les 5 langues) ; en attendant, le choix de variante évite le mélange des voix |

## 6. Variantes : beaucoup plus, pour Piper

Consigne de Cris (10/12) : « il faut énormément de variations pour Piper car ça ne coûte rien,
juste du stockage ».

### 6.1 Où on en est, combien viser
Mesuré sur le bundle `live` (même répartition dans les 5 langues) : 1 169 textes, dont **179 à
variantes** (72 à 2, 95 à 3, 12 à 5 ou 6), tout le reste en une seule formulation. Les tests
(`radio.suite.ts`, `variantTemplatesSuite`) verrouillent aujourd'hui : **3 variantes au plus**,
6 pour le coach par virage (`vCorner*`, D-49), 2 au plus pour `vBoxBox` et `vPuncture`,
**aucune** pour les réflexes (`vSpot*`, `vFlagYellow`, `vFlagFcy`, `vFlagStopped`), et les
mêmes textes à variantes dans les 5 langues. Relever ces plafonds demande une décision.

Le `VariantPicker` tourne dans la liste sans redire deux fois de suite la même : avec N
variantes, une phrase ne revient qu'à la N-ième fois. Proposition, selon la fréquence :

| Catégorie | Exemples | Variantes visées |
|---|---|---|
| Très souvent dites | accusés (« reçu »), réponses à une question, coach par virage, encouragements, tour record, changement de place, confirmations des ordres au stand | **8** |
| Assez souvent | fin de relais, météo, carburant, pneus, écarts, accueil au circuit | **4** |
| Rares | pénalités expliquées, dégâts détaillés, fin de course | 1 à 2 (inchangé) |
| Réflexes | spotter, jaune, FCY, voiture arrêtée, « box box », crevaison | **inchangé** : on doit reconnaître la phrase sans la lire, et vite |

Les gabarits **à chiffres ou à noms** (`{{…}}`) peuvent aussi en recevoir : ils ne sont jamais
dans un paquet (Piper les dit en direct), ça ne coûte donc rien en stockage, mais chaque
variante doit garder les mêmes `{{variables}}` (test existant).

### 6.2 D'où elles viennent
- Des **textes i18n** (`src/i18n/fr.ts`, `en.ts`, `es.ts`, `de.ts`, `it.ts`, clés `live.v*` et
  `coach.voice*`), au format `A | B | C` existant : une seule source pour toutes les voix,
  aucun code à changer pour les lire, et `buildPrepList` les reprend déjà toutes.
- **Écrites dans chaque langue**, pas traduites mot à mot : une tournure radio naturelle en
  allemand n'est pas la traduction de la française. Le test « mêmes textes à variantes dans
  les 5 langues » reste valable ; le nombre de variantes peut différer d'une langue à l'autre.
- Ordre : FR d'abord (relu par Cris, qui l'entend en piste), puis EN, ES, DE, IT par lots de
  catégories. Chaque lot : textes, tests (`npm test`), changelog.

### 6.3 Ce qu'elles coûtent
Phrase moyenne : 34 à 40 caractères, ≈ 9 Ko en Opus 24 kb/s, ≈ 18 Ko en MP3, 137 à 262 Ko en WAV.

| Phrases fixes par langue | Opus / langue | Opus, 5 langues | MP3, 5 langues | WAV (cache actuel), 1 langue |
|---|---|---|---|---|
| 589 (aujourd'hui) | 5,5 Mo | 27 Mo | 54 Mo | 80 à 155 Mo |
| ≈ 2 000 (proposition 6.1) | 18 Mo | 90 Mo | 180 Mo | 270 à 520 Mo |
| ≈ 4 000 (deux fois plus) | 36 Mo | 180 Mo | 360 Mo | 0,5 à 1 Go |

Un joueur ne télécharge que sa langue : **≈ 18 Mo** dans la proposition, moins qu'un tiers
d'une voix Piper (63 Mo). Génération par le mainteneur : 0,2 à 0,9 s par phrase, donc 10 à
30 min par langue, gratuite. C'est aussi pourquoi la préparation sur le PC du joueur ne tient
plus à ce volume (et que le cache WAV devrait passer en Opus si on la garde).
Paquet Derek au même volume : ≈ 1 400 phrases de plus par langue × 39 caractères ≈ 55 000
caractères ≈ 2,8 $ par langue, ≈ 15 $ pour les 5 (prix du plan, § 2 de `PLAN-VOIX-PREPAREE.md`).

### 6.4 Le piège : deux voix dans la même course
Les textes sont communs à toutes les voix. Si on ajoute des variantes sans régénérer le paquet
Derek, chaque variante nouvelle est absente du paquet : **un joueur qui a Derek l'entend dite
par Piper**, une fois sur deux ou plus. À faire **avant** les nouveaux textes : le
`VariantPicker` ne tourne que parmi les variantes présentes dans la source qui va parler
(paquet Derek actif → ses variantes ; paquet Piper → les siennes ; Piper en direct ou voix
Windows → toutes). Si aucune n'est dans le paquet (texte réécrit), on revient à toutes :
Piper parle, comme aujourd'hui. Le même filtre protège à chaque nouvelle version de l'app, jusqu'au paquet suivant.

## 7. Fait le 10/12 (D-50)

- **Préparation sur le PC** (`piperPrep.ts`) : clé et synthèse sur le texte prononcé
  (`localPronunciation`) ; avec le paquet Derek en service, seules les phrases qu'il n'a pas.
- **Choix de variante selon la voix** (`variantAvailability.ts`, `setVariantFilter` dans
  `engineer/variants.ts`) : paquet Derek en service → seulement ses formulations (phrases fixes
  et parties fixes des annonces recollées) ; aucune → toutes.
- **Variantes** : 108 annonces `live.v*` enrichies dans les 5 langues (≈ 306 formulations de
  plus par langue, 353 en DE) : 8 pour les fréquentes, 4 pour les autres, accueil compris. Plafond
  des tests : 8. Accueil : nouvelle phrase `vArrivalCommunityGap` (écart du record au meilleur temps
  de la communauté dans la classe, demande de Cris).
- **Paquet Piper** : lecture dans `tts.rs` (`piper_pack/<voix>/<clé>.audio`, après le cache),
  `tts_piper_cache_missing` le compte ; catalogue `piperpack` dans `assets.rs` (`PIPER_PACKS`,
  **vide tant que les archives ne sont pas en ligne**) ; téléchargé avec la voix par défaut
  (`VoiceDownloads.tsx`) ou par le bouton « Télécharger » de la ligne « Phrases Piper préparées »
  (`PiperPrepare.tsx`) ; supprimé avec la voix.
- **Script** : `node scripts/piper-pack/build.mjs --langs fr,en,es,de,it,pt --zip --version 1`
  (sortie `piper-pack/`, hors git) ; dépôt : `bash community/scripts/upload-packs.sh --piper`.
  Générés le 10/12 (v1) : FR (UPMC Pierre) 716 phrases 5,2 Mo · EN 715 / 4,3 Mo · ES 715 / 5,2 Mo ·
  DE 715 / 4,9 Mo · IT 715 / 4,8 Mo · PT (Faber, CC0, D-51, généré le 11/12) 716 / 5,0 Mo —
  **30,9 Mo de zips pour les 6**, ≈ 3 à 4 min par langue.
  Moins que les ≈ 2 000 phrases estimées au § 6.3 : la plupart des nouvelles formulations sont
  chiffrées (Piper les dit en direct), seules les phrases fixes vont dans le paquet.

**Reste à faire (Cris)** : déposer les archives (`upload-packs.sh --piper`), coller les lignes
`PiperPackAsset` affichées par le script dans `PIPER_PACKS`, puis tester un téléchargement.
Paquet Derek v6 (nouvelles formulations) : plus tard, à sa demande.


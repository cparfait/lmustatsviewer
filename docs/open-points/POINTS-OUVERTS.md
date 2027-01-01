# Points ouverts — liste de travail

> Repris **verbatim** de `SUIVI.md` §7 (état au 2026-12-09). Le tri par état et les arbitrages
> se font dans `SUIVI.md` §7 ; ce fichier garde le détail et l'historique de chaque point.
> Marqueurs : ⏳ ouvert · ✅ fait · 🔴 risque/danger · ℹ️ information · 🔒 verrouillé.

- ⏳ **Audit du 2027-01-01** — [rapport](../audits/AUDIT-2027-01-01.md), 185 points. Les 25 à corriger avant la 1.2.2 le sont, dont les 15 graves (§15). À faire :
  1. ⏳ Essais en jeu : `VALIDATION-EN-JEU.md`, section du 1er janvier.
  2. 🔴 Passer `zbus` en 5.19.3 avant la sortie : le contrôle « audit » de GitHub échoue (RUSTSEC-2026-0752, Linux seulement) et la publication attend des contrôles verts. Serveur : ✅ en ligne (migration 17, D-135) et sur GitHub (`6c03555`).
  3. ⏳ Six décisions de Cris, §14.
  4. ⏳ À confirmer en jeu, §12 : arrêt au stand du joueur (C-7), neutralisation complète (V-18), setup « vide » (T-20), amortisseurs (T-23), tour de référence du coach (K-3).
  5. ⏳ 160 points moins graves, ordre conseillé au §14, et trois remarques en fin de §15.
  6. ⏳ 32 propositions, §13, à commencer par une seule fonction par règle (I-1, faite pour « même tour ») et le banc de prédiction (I-2).
- ✅ **Audit du 2026-12-31, avant la 1.2.2** — [rapport](../audits/AUDIT-2026-12-31.md) corrigé le jour même (§10). Reste :
  1. ⏳ Publication : date et `dev` du changelog, `version.json`. Serveur : en ligne depuis le 2027-01-01.
  2. ⏳ Essais en jeu : `VALIDATION-EN-JEU.md`, section du 31 décembre.
  3. ⏳ Choix de Cris : page Classements au tutoiement (U-5, page verrouillée 🔒).
  4. ⏳ Régénérer les paquets de phrases de Nina (`scripts/piper-pack`) : leurs phrases accordées au féminin n'y sont pas encore.
- ⏳ **Audit du 2026-12-28** — [rapport](../audits/AUDIT-2026-12-28.md). Les 8 points graves et les ordres au stand (R-5 à R-9) sont corrigés. À faire :
  1. ⏳ Le reste du rapport : R-10 à R-19, E-1, C-2 à C-8, A-4 à A-15, B-1, tests et code mort. Essais en piste : `VALIDATION-EN-JEU.md`, section du 28 décembre.
  2. ⏳ Deux choix de Cris, §8 : erreur répétée à chaque tour (A-4), deux ordres de stand de suite.
  3. ⏳ À confirmer en jeu : stands fermés (R-14), dernier choc gardé par le jeu (A-5), distance négative avant la ligne (C-8).
- ✅ **Audit du 2026-12-27** — [rapport](../audits/AUDIT-2026-12-27.md) corrigé le jour même. Reste :
  1. ✅ Serveur déployé (migration 15, D-116) : vu en production le 2027-01-01.
  2. ⏳ Essais en piste : `VALIDATION-EN-JEU.md`, section du 27 décembre.
  3. ⏳ Séance masquée seule : peut revenir après suppression du compte et reconnexion. Piste : garder une empreinte de la séance.
  4. ⏳ Ajout d'un outil : confirmation affichée par Rust, pour qu'une page compromise ne puisse rien ajouter.
  5. ⏳ Phrase « efface toutes vos données » sous les Classements du site : inexacte pour un compte banni. Page verrouillée 🔒, à valider par Cris.
  6. ⏳ Racine du dépôt : environ 70 images de livrées et `_lmgt3_work/` (2,6 Go), à ranger par Cris.
- ✅ **Huit défauts relevés par lecture de code (2026-12-15)** : tous corrigés le jour même ; à essayer en jeu :
  1. ✅ `strategy.ts` : tours restants en course au temps = `ceil(temps / mon tour) + 1`, sans position ni leader. Simulation : +0,5 à +1 tour en moyenne, parfois un peu trop court si on n'est pas leader. `finishEstimate` (`overlayExtras.ts`) fait le bon calcul. Corriger **avec** une marge explicite : le surplus en tient lieu aujourd'hui.
  2. ✅ `measure.ts` / `setupAssistant.ts` : blocages avant et arrière additionnés ; le premier conseil (répartition vers l'avant) aggrave un blocage avant.
  3. ✅ (flèche retirée sans attendre la vérification en jeu, décision de Cris) `setupVersion.ts` : « ← #id » écrit dans les notes du `.svm`. Un caractère hors Latin-1 cacherait le setup dans le jeu : **à vérifier en jeu** (Barcelone « Alpine A424 Coach Qualif », Spa « BMW M Hybrid V8 Coach Agressif » et « BMW M4 Coach Course »). `isWorkingVersion` lit cette marque : garder l'ancienne lisible.
  4. ✅ `setupAudit.ts` : écopes « + = bigger duct », alors que l'index 0 s'affiche « Open » ou « 0% Closed » sur nos `.svm`.
  5. ✅ « Combien d'arrêts j'ai fait ? » donne les arrêts restants (`router.ts`, `answers.ts`).
  6. ✅ Planning des relais (`Strategy.tsx`) gardé en mémoire seulement : perdu à la fermeture.
  7. ✅ `lmu_rest_write.rs` : réglage du menu des stands confirmé par l'index, pas par le libellé.
  8. ✅ `recommend()` ignore l'effet mesuré d'un réglage déjà essayé et perdant.
- ⏳ **Banc de test Ollama + LMU, avant le tuto (2026-12-13)** — Cris veut un tuto pour que les joueurs bien équipés installent Ollama avec un modèle léger, mais aucune mesure ne dit quelle config suffit sans dégrader LMU. Cris : « on fera les tests ». À mesurer sur un replay fixe (circuit lourd, grille pleine, réglages graphiques figés), avec CapFrameX ou PresentMon (FPS moyen, 1 % low, temps d'image au 99ᵉ centile) et `nvidia-smi` (mémoire GPU dédiée et partagée). 4 passages : A LMU seul · B modèle chargé au repos · C modèle qui répond en boucle (requête type coach toutes les 10 s, `num_ctx` 16384 comme `ollama.ts`, 24576 en réflexion) · D comme C sur le processeur (`num_gpu 0`). Critère : 1 % low à moins de 5 % de baisse, mémoire partagée qui ne monte pas, délai avant le premier mot et tokens/s acceptables. Vérifier aussi l'ordre de lancement (Ollama avant ou après LMU) et le gain de `OLLAMA_FLASH_ATTENTION=1` + `OLLAMA_KV_CACHE_TYPE=q8_0` (cache de contexte en 8 bits au lieu de 16, environ 1 Go gagné sur un 8B à 16k ; la flash attention est nécessaire pour que `q8_0` s'applique, et certains modèles ne la gèrent pas). Repères provisoires à confirmer : 8 Go de VRAM → modèle 3–4B sur le processeur ou fournisseur en ligne ; 12 Go → 3–4B Q4 ; 16 Go → 7–8B Q4 ; 24 Go → 12–14B ; `gemma-4-26b-a4b-it` (environ 17 Go) seulement sur 32 Go. Ensuite : rédiger le tuto avec un formulaire de retours des joueurs (carte, VRAM, modèle, résultat). Lié au point « Voix locale haut de gamme pour grosses configs ». **2026-12-30** : qualité, délai et mémoire mesurés sans le jeu (`docs/analyses/ETUDE-MODELES-COACH-2026-12-30.md`). Candidats : `gemma4:e4b` (6,6 Go) et `gemma4:12b` (9 Go) ; les modèles 3–4B inventent trop et le processeur prend plus de 30 s. Reste la mesure des images par seconde.
- ⏳ **Coach en direct (D-90), à essayer en jeu (2026-12-17)** — Fait et testé hors du jeu.
  - Seuils des trois conseils aux pédales : trop bavards ou trop discrets ?
  - « Retiens que… » : la dictée rend-elle bien la phrase, et la note est-elle redite après l'accueil ?
  - Remarques spontanées de l'IA : utiles ou gênantes, et combien d'appels par course ?
- ⏳ **Idée pour plus tard : travail en équipe sur plusieurs PC (2026-12-16)** — Cris : « à mettre sur les idées intéressantes pour plus tard ». Gros chantier, rien de commencé. Pour l'endurance à plusieurs :
  1. disponibilités de chaque pilote dans le plan de relais, en heure réelle et en heure du jeu ;
  2. plan recalculé pendant la course ;
  3. données de la voiture visibles par le coéquipier qui ne roule pas (place, écarts, arrêts, carburant, gomme).
  4. ordre court envoyé par le coéquipier (rentre, économise, attaque, défends), dit par l'ingénieur et abandonné s'il arrive trop tard ;
  5. repos entre relais et temps de volant mini / maxi pris en compte ; le plan recalculé est une proposition à accepter.
  Existant : la feuille de relais (`stintPlan.ts`, `Strategy.tsx`), sur un seul PC. À faire d'abord : relever en jeu `is_player`, `control` et `mID` côté pilote au repos (l'app part aujourd'hui de la voiture du joueur). À décider avant de coder : par où passent les données (service en ligne ou autre), et qui voit quoi. Plan à écrire avant tout code.
- ⏳ **Rival de la semaine mis de côté (2026-12-12)** — Cris : « désactive rival de la semaine pour le moment, mets ça dans un coin pour que l'on s'en rappelle ». Onglet retiré de la page Classement (`Classement.tsx`, liste `available`) ; le code (`RivalTab` dans `ClassementInsights.tsx`), les textes `insights.rival*` et l'API (`/rival`) sont gardés. À reprendre : décider s'il revient, puis remettre `"rival"` dans la liste (l'option « Onglets communautaires avancés » n'existe plus depuis le 2026-12-12 : l'onglet serait visible de tous).
- ✅ **Portugais du Portugal (D-53, 2026-12-11 ; clos le 2026-12-14 par Cris : voix locale pt-PT Tiago terminée, D-58)** — app en `pt-PT` (dictionnaire, Atelier, garage, consigne IA, voix Piper Tugão). Restent : **Derek pt-PT** (mainteneur : « on fera la voix Derek plus tard » ; voix Cartesia européenne à choisir, le paquet `pt` étant brésilien, et `voicePack`/`VOICE_PACKS` sont par langue à deux lettres) ; le **site** (`site.js`, `js/i18n.js`, hreflang : pages verrouillées, à proposer) ; les modules du coach à texte en dur (router, ordres au stand, spotter, Vosk) reprennent le brésilien ; changelog sans champ pt-PT (repli `pt`) ; relecture par un joueur portugais.
- ✅ **Derek en portugais (D-51, 2026-12-10 ; clos le 2026-12-14 par Cris : voix locale pt-BR Felipe terminée, D-58)** — mainteneur : « tu ne génères pas la voix Derek pour le moment, tu prépares les textes et on génère plus tard ». Textes `pt` prêts (`src/i18n/pt.ts`, `live.*`). Reste : choisir la voix Cartesia portugaise (`cloudVoiceProviders.ts`, `defaultVoiceByLang.pt`), générer le paquet (`scripts/voice-pack/build.mjs --zip`), le publier (`community/scripts/upload-packs.sh`), puis seulement ajouter la ligne `pt` à `VOICE_PACKS` (`assets.rs`). Aussi : relecture des textes par un joueur brésilien, essai au micro du Vosk pt (ajouté le 2026-12-11).
- ⏳ **Classe Innovative — Camaro NASCAR (LMU 1.5, 2026-12-08)** — **relevé sur la 1.5 installée** (fichiers seulement) :
  `Core/Version.txt` 1.5000 ; dossier `Installed/Vehicles/Camaro_ZL1_2023` (`car.mas` chiffré) ;
  résultats XML : `<CarClass>Innovative`, `<Category>WEC 2023, Innovative, Chevrolet Camaro ZL1`,
  `<CarType>Chevrolet Camaro ZL1`, `<VehName>Hendrick Motorsport 2023 #24:LM`, `<VehFile>24_23_HEND…VEH`.
  Circuits : `Indianapolis_2026` (« Indianapolis Road Course », lieu « Indianapolis Motor Speedway »),
  `WatkinsGlen_2026` (« Watkins Glen International » + dossier « Watkinsglen Short ») — **aucun ovale**.
  Aucun terme NASCAR/Innovative dans les `.dic`. Pas encore de tour roulé ni de `.svm` de la Camaro.
  Constat initial (avant installation) : la 1.5 n'était **pas installée** (jeu en 1.42) : aucune
  trace de NASCAR dans `Installed/Vehicles`, `Core`, les `.dic` ni les 226 résultats XML. Sources publiques
  (Traxion, 7 déc. 2026 ; DrivingItalia) : **une seule voiture**, la Chevrolet Camaro ZL1 NASCAR Garage 56
  (Le Mans 2023), gratuite ; **aucun ovale** (Indianapolis = circuit routier, Watkins Glen GP + court) ;
  ni caution, ni stages, ni safety car annoncés. Classe en jeu, énergie virtuelle, pneus et BoP : non dits.
- ⏳ **Plan d'ajouts LMU 1.5 (audit du 2026-12-08)** — `docs/lmu-1.5/PLAN-AJOUTS-1.5.md`. Audit : mémoire partagée inchangée (SDK `SharedMemoryInterface.hpp` du 22/09/2026, avant la 1.5), 176 routes REST identiques au Swagger 1.4200, résultats XML stables (2025-07 → 2026-12), contenu circuits/voitures déjà connu de l'app → **aucune migration obligatoire**. Ajouts proposés, par priorité : annonces du directeur 1.5 (départ/formation, qualif, damier+merci, piste glissante, phares, pneus pluie), « voiture N + classe », commissaires live (`Steward Penalties`, pénalité retirée/ajoutée, tours retirés), lecture des réglages son (`Race Director Audio/Text/Type`, `Spotter Detail/Laptimes/Behind/Volume`) + mode « l'app remplace le spotter LMU », panneau « directeur de course » + timeline FCY/SC, rafraîchissement du catalogue officiel (tracks/vehicles 1.5). **Lot A, 2026-12-14** (Cris : « fais si c'est possible et utile ») : faits la place sur la grille au tour de formation (`gridSlot`) et les appels de phares répétés (`HeadlightFlashWatch`, 4 en 10 s). Non faits : « pneus pluie autorisés » et consigne « passe par la voie des stands » (texte exact du jeu inconnu : à relever au centre de messages en jeu, puis `gameMessages.ts`) ; « stands fermés pendant la formation » (fait non vérifié dans LMU) ; « voiture N + classe » (les rivaux sont déjà nommés par leur pilote, option `rivalNames`) ; début des qualifications (retiré à la demande de Cris le 2026-12-08).
  Reste à relever après quelques tours (fichiers d'abord) : `VehicleClassSetting` d'un `.svm`,
  énergie virtuelle ou carburant seul (résultats / télémétrie), gommes, freins (seuils `brakes.ts`), image
  voiture (`public/cars/`), rythme réel face aux LMP3/GT3 (`classRank`), prononciation « Innovative » par Piper,
  référence OHNE (`ohne_speed.ts`, `References.tsx` : pas de NASCAR dans la source).

- ⏳ **Ordres du stand en une phrase (2026-12-08)** — vérifié sur LMU en marche (lecture seule, en piste) :
  options du menu **traduites dans la langue du jeu** (noms d'éléments en anglais), gommes « Neuf Medium »,
  « Neuf Mouillé », « INVALID », « Pneus mixtes », énergie virtuelle de 0 à 100 % sans « aucun changement »,
  « DAMAGE: N/A » sans dégâts ; stock de pneus **par gomme introuvable** (seul `newTires` total) ;
  `mPitState` 3 = arrêté (en-tête officiel) → « trop tard » au bon moment ; « FUEL: » en LMP2 = niveau
  total visé (« 5l/0 laps » … « 75l/12 laps », sans « + » ni « aucun changement »). Reste : ordres à la voix
  en piste.

  `Support/SharedMemoryInterface`, 226 fichiers de résultats `UserData/Log/Results`, code de l'interface
  du jeu `Bin/UI.zip`) : position du flux et de sa taille, `mPitState`, `mCountLapFlag`, `mPitLapDist`,
  format des lignes du flux, forme de `strategy/overall` (`[[équipe, [arrêt…]]]`), `tireInventory`,
  `PUT garage/setup` (`Dossier\Nom`), ligne « FUEL RATIO: » et son unité (L par % d'énergie).
  Reste à voir **en roulant** : `strategy/overall` répond 400 en essais (sans doute course / multi
  seulement) ; moment exact où `mCountLapFlag` passe à 0 dans un tour ; changements de pilote hors ligne
  (`<Sent>` vu seulement en ligne) ; ressenti des phrases retenues avant le freinage. Interroger les écrans
  du garage peut faire planter LMU : chargement du setup refusé en piste, et au garage seulement avec
  « Interroger le jeu hors piste ».

  service, réponse retenue jusqu'après le freinage, setups par séance : tests hors jeu seulement. À voir
  **en roulant** : la clé `currentTrackFolder` du jeu vaut-elle bien le dossier `Settings` du setup ? le
  chargement au garage passe-t-il au changement de séance (essais → qualif → course) ? le seuil pluie
  (0,3) est-il le bon ? Limite connue : il faut avoir roulé sur le circuit depuis l'ouverture de l'appli
  (ou « Interroger le jeu hors piste ») pour connaître dossier et voiture ; rien n'est chargé à la toute
  première séance vue par l'appli.

- ⏳ **Setup complet depuis le Coach IA (2026-12-07)** : à essayer dans l'app avec le jeu et un modèle local (carte, explication du plan par le modèle, fichier chargé au garage). Limite connue : sans borne haute connue (jeu fermé, voiture jamais lue), une montée est bornée à 2 crans, comme les profils.

- ⏳ **Audit V3 (2026-11-23)** — [rapport et ordre de traitement](../audits/AUDIT-2026-11-23.md). ✅ Lot intégrité traité le 2026-11-23 (liens setup/session stables, dernier import valide conservé, verrou et revalidation disque de la purge, scan incomplet) ; ✅ Dépendances npm (communauté + application) et garde-fous de signature traités le 2026-11-23. ✅ Constats restants traités le même jour (crates Rust, multiclasse, valeurs du jeu, atelier, homonymes, modales, chargement, régie). Reste : validation dans l'app et en piste, mise à jour signée, restauration PostgreSQL, redéploiement du service communautaire. Les parcours en piste et l'auto-update signé restent à valider.

- ✅ **Ordre de la classe « LMP2 » seule (2026-12-02, trouvé par les tests)** : `classOrder("LMP2")` valait 99
  côté TS contre 3 côté Rust. **Aligné sur le Rust** (mainteneur : « Oui, aligner ») : LMP2 seule = 3. Sources : la
  LMP2 se classe après l'Hypercar et avant LMP3 / LMGT3 (WEC au Mans, ELMS). Les 224 XML du jeu n'ont aucune
  LMP2 « seule » (WEC 2023-2026 ou ELMS 2025) : filet de sécurité, sans effet visible aujourd'hui.
- ⏳ **Tests, lots 2 et 3 (2026-12-02)** : calculs TS de télémétrie et du coach, puis site (`esc()`, formats) et
  `/health`. Détail dans le journal du 2026-12-02.

- ✅ **Libellé des classes (2026-10-21 ; fait le 2026-12-14)** — Cris : « mets les libellés du jeu ». Noms relevés dans les menus de LMU 1.5 (`Bin/UI.zip`) : Hypercar, LMP2, LMP3, LMGT3, « LMGTE AM » dans un menu et « LMGTE » dans les descriptions (retenu : LMGTE), Innovative ; le jeu appelle les deux LMP2 « LMP2 » (l'app garde « LMP2 ELMS » pour les distinguer). App : `CAR_CLASS_LABELS` + `classLabel()` (badges, filtres, overlays) ; site : `CLASS_LABELS` (`site.js`) + titres SEO (`seo.ts`). Clés, filtres et adresses inchangés. Constat d'origine : : les XML du jeu écrivent
  `<CarClass>` = `GT3` / `GTE` / `Hyper` / `LMP2` / `LMP2_ELMS` / `LMP3` (227 fichiers vérifiés) ;
  « LMGT3 » n'apparaît que dans les noms de voitures (`<CarType>`). Option : afficher « LMGT3 » (et
  « LMGTE ») sur les badges seulement — `CAR_CLASS_LABELS` (app), `classBadge` (site) — sans toucher
  aux valeurs stockées, filtres ni adresses.
- ⏳ **Atelier setup (2026-10-21)** : tout est derrière Config › Atelier (désactivé par défaut) et
  n'a pas roulé en jeu. À valider : `maxValue` de `getPlayerGarageData` = nombre de crans ; octet
  `mIsFixedSetup` (1980) sur un serveur à setup imposé ; le jeu relit un `.svm` dont l'index change
  mais pas le commentaire ; signe et ordre de grandeur de `slip_angle` AV/AR (sonde du bilan au box,
  seuils 1° / 140 km/h) ; rapprochement circuit / voiture du bilan au box (`setups.entries` n'est
  à jour qu'après un rescan). S12/S5 (partage des setups) codé et déployé le 2026-10-22. Page du site `setups.html` **non liée** (`noindex`) : à la sortie de la
  **1.0.11** (décision de Cris le 2026-12-11, la 1.0.10 étant déjà publiée), ajouter le lien (menu et pied de page, `site.js`), retirer le `noindex` et l'ajouter au sitemap. À voir aussi en roulant : bandeau « setup imposé » (page Live) et
  carte « Bilan au box » (≥ 2 tours puis stands). Commité le 2026-10-21 (`79f9a59`) ; note de
  passation `REPRISE-ATELIER-SETUP.md` supprimée le 2026-10-22 (son contenu restant est ici).
- ⏳ **Noms de setup en ASCII (2026-10-22)** : réglage actif par défaut sur la foi d'un relevé chez un
  outil du marché (« LMU n'affiche pas un `.svm` au nom accentué ou avec « · » »), **non vérifié chez
  nous**. À tester : un fichier « Été · test.svm » dans `Settings/<circuit>/` apparaît-il au garage ?
- ⏳ **Setup chargé reconnu en piste (2026-10-22)** : codé, testé hors jeu (Rust + suite atelier),
  **pas encore roulé**. À valider en jeu : forme réelle de `garage/summary` (`activeSetup`
  « Dossier\Fichier », `unsavedChanges`) et sa taille (~26 Ko annoncés) ; aucun plantage en piste
  avec cette lecture toutes les 5 s ; numéro de tour XML = compteur `mTotalLaps` (sinon le décalage ±1
  le rattrape) ; chrono `mLastLapTime` identique au XML à 2 ms ; bandeau Live (setup, « non
  enregistré ») ; bloc « Roulé avec » du détail de session ; liste des sessions de la fiche setup ;
  coût CPU de la lecture live en arrière-plan quand l'app est ouverte sans page Live.
- ⏳ **Fournisseurs IA gratuits (2026-10-21)** : vérifié dans `npm run tauri dev` (OVHcloud et Kilo sans clé, bascule OVHcloud → Kilo en vrai). Clés gratuites Groq / NVIDIA / Z.ai / Cohere / Hugging Face / Ollama Cloud non testées (seuls OVHcloud, Kilo et LLM7 ont répondu à un vrai appel sans clé). Les catalogues gratuits bougent vite (Kilo, LLM7) : revérifier les listes de repli à chaque version. OVHcloud sous charge : jusqu'à 28 s par réponse, plus de 2 min pour une question d'analyse avec Qwen3.8-27B (raisonnement long) → le pilote peut choisir `Mistral-Small-3.2-24B-Instruct-2506` ou `gpt-oss-120b` à la main (défaut gardé : le plus récent, décision du 2026-10-21). **Revue du 2026-12-30 (D-125)** : Hugging Face et Mistral ne sont plus gratuits, limites Groq abaissées. LLM7 a refusé tous nos appels sans clé ce jour-là (quota gratuit épuisé, 429) : retiré le jour même avec OVHcloud (D-126). Groq, NVIDIA, Z.ai et Cohere toujours pas essayés avec une clé.
- ✅ **Coach IA : modèle enregistré absent d’Ollama (2026-12-06)** : le catalogue local décide des choix possibles. Une liste reçue qui ne contient pas `gemma-4-26b-a4b-it` retire ce réglage, même si l’identifiant ne figure dans aucun catalogue de repli.
- ⏳ **Branche `feat/veille-pistes` (2026-10-17)** : fusionnée dans `main`, serveur déployé depuis
  (migrations jusqu'à la 9, le 2026-10-22). Reste la validation en jeu (`VALIDATION-EN-JEU.md` § Veille).
- ℹ️ **Règles de cut** : absentes des XML de résultats (vérifié sur les fichiers réels) ;
  le badge « tours comparables » ne les vérifie pas. Lecture REST possible
  (`SESSSET_cut_rules`) mais non validée en jeu → non faite (prudence plantages LMU).
- ℹ️ **Correspondance live → base** (briefing, bips) : `mTrackName` / classe brute vs
  `TrackVenue`/`TrackCourse` / classe normalisée, par heuristique (`lib/briefing.ts`) — à
  vérifier circuit par circuit en jeu.

  couche OpenXR implicite **signée** (Sectigo) et annonce LMU compatible en VR → EAC semble
  tolérer une couche signée. La décision « Overlays en VR » (§2) reste OpenKneeboard tant que
  le test Pimax n'est pas fait et qu'on n'a pas de certificat de signature de code ; à
  rediscuter ensuite (couche maison = intégration plus fine).
- ⏳ **Piper sous forte charge CPU** (2026-10-15, `voice-eval/README.md`) : avec 12 threads
  saturés, 1 à 5 s par phrase (medium) en priorité basse, car `piper.exe` ne borne pas ses
  threads onnxruntime. **Atténué le 2026-10-18** (`tts.rs`) : worker limité à 2 cœurs
  (affinité, les plus hauts) et passé en priorité normale le temps d'une phrase urgente
  (sécurité, spotter) ; nouvelles alertes urgentes pré-synthétisées. **Insuffisant en course
  le 2026-12-31** (PC à 100 %) : 13 à 26 s en priorité basse pour charger et dire la première
  phrase, 6 phrases de la course jamais dites. Toute phrase à dire passe maintenant au-dessus
  de la normale (1,3 s, puis 0,1 à 0,2 s), toujours sur 2 cœurs ; seules les phrases préparées
  d'avance restent en priorité basse. Reste à **vérifier en jeu** ; piste suivante : `ort`.
- ✅ **Voix locale haut de gamme pour grosses configs** (2026-12-06 ; sans objet depuis D-55, constaté le 2026-12-14 : l'app n'installe plus de serveur de voix, le joueur peut seulement ajouter le sien) :
  fournisseur « Local (ce PC) » livré (serveur compatible OpenAI). Chatterbox Multilingual
  mesuré : trop lent pour le direct (4-8 s par phrase sur RTX 4090, 3,7 Go de VRAM), seul
  « Préparer la voix » est envisageable. Décision après écoute des WAV par le mainteneur.
- ⏳ **Branche `feat/radio-parity` (2026-10-18)** : annonces de course, stands à la voix,
  son, diagnostic — fusionnée dans `main` depuis. Rien n'a roulé en jeu → `VALIDATION-EN-JEU.md` § 00. Points
  à vérifier en priorité : textes du centre de messages traduits ou non par le jeu ; zone
  « Rules » remplie en ligne ; libellés du menu des stands par classe ; CSP sur un build
  installé (`tauri.conf.json`, retour à `"csp": null` si une page casse).
- ✅ **Voix par défaut IT / ES** (2026-10-15 ; sans objet depuis D-58, constaté le 2026-12-14 : l'app n'utilise plus les voix Piper d'origine, seulement Derek par langue et Allan) : Serena et Sharvard sont nettement plus
  claires que Paola et DaveFX (transcription), et sont au catalogue. Passage en défaut à
  décider après écoute.
- ℹ️ **Licence** : la voix EN par défaut (Ryan, `en_US-ryan-medium`) est sous CC BY-NC-SA
  (pas d'usage commercial). Sans effet tant que l'app est gratuite ; à revoir sinon.

- `zz_V1` ne contient pas le code source PHP (seulement l'`.exe`) — la référence est `OLDLMU_Stats_Viewer_095\htdocs\`.
- `zz_V2` contient un backend Rust complet (`src-tauri/src/`) — utilisable comme référence d'inspiration, mais à réécrire/vérifier contre la V1.
- Le `.git` de `zz_V1` est verrouillé (fichiers `.lock` périmés) — non bloquant, le code est ailleurs.
- ohne_speed : CSV public Google Sheets, mapping circuits/classes, calcul tier + delta vs Alien.
  - ℹ️ **Revu le 2026-10-17** : ApexPoints toujours 12 circuits, Paul Ricard toujours faux (rien repris) ; HYMO Academy / GO Setups couvrent Barcelone, Paul Ricard (1A-V2, 1A-V2 Short), Silverstone (WEC, ELMS) et la LMP3 (bloc manuel de `video-guides-data.ts`).
  - ⚠️ **ApexPoints Road Atlanta était faux** (données pré-sortie) → remplacé à la main le 2026-09-25. Si ApexPoints corrige sa fiche, re-comparer avant de reprendre sa donnée. **Ne pas régénérer `braking-guide-data.ts` à l'aveugle** : le générateur écraserait Road Atlanta + le bloc manuel et réintroduirait les 7 fiches retirées pour tracé erroné.
  - ✅ **Altitude mesurée dans le jeu** (2026-12-13) : le tracé appris garde la hauteur `mPos.y` (`{appdata}/tracks/{circuit}.alt.json`) et la vue 3D l'utilise en priorité. Les profils écrits à la main ne servent plus que de secours pour un circuit jamais roulé avec l'app ouverte : plus besoin d'attendre des profils externes (Road Atlanta, Long Beach, Watkins Glen, Indianapolis). Le profil **Daytona** externe reste écarté (repères de virages faux, creux de 9 m inexistant à la chicane).
  - 🔒 **Règle : aucune donnée à tracé erroné** (mainteneur, 2026-09-25). Avant d'intégrer une fiche circuit, croiser numérotation + nature des virages avec le tracé en jeu et une source officielle ; si ça ne colle pas, on n'en prend rien. ApexPoints : 7 fiches sur 12 retirées à ce titre (cf. journal du 2026-09-25).
  - ⏳ **Panneaux ApexPoints suspects** sur les 4 fiches conservées (Le Mans, Monza, Spa, Imola) : marqueurs génériques 75/100/125 m, écarts relevés avec le wiki LMU et un guide GT3 (La Source, Roggia, Lesmo 1, chicanes Mulsanne). Annoncés en vocal par le coach → à vérifier.
- **API REST locale de LMU (pont ⑳, 2026-10-16)** — faits relevés sur le jeu réel (Hypercar Alpine, Road Atlanta, essais de 6 h ; réponses brutes rangées hors dépôt dans le dossier de notes des sessions, `lmu_rest_captures_2026-10-15/`) :
  - `127.0.0.1:6397`, GET en ~5-10 ms en séance ; **ne répond pas pendant le chargement d'un circuit** (connexion qui pend) et renvoie **200 + corps vide** dans les menus → états « absent » puis « vide » du pont, recul exponentiel jusqu'à 60 s.
  - ⚠️ `watch/sessionInfo.endEventTime` **n'est pas** la fin de séance (600 s dans une séance de 6 h). Fin = `startEventTime + maxTime` (recoupé par `currentEventTime + timeRemainingInGamePhase`). `maximumLaps` = 4294967295 pour une séance au temps.
  - ⚠️ **Encodage variable selon la route** : `sessions/weather` en UTF-8, `UIScreen/RepairAndRefuel` en Windows-1252 (« Mouillé ») → décodage UTF-8 strict sinon Latin-1.
  - Table du menu des stands : `"99% 39 laps"`, `"3% 1 tour"` (mots mélangés, tours **tronqués** ; `getPlayerGarageData.VM_VIRTUAL_ENERGY.lastSavedStringValue` donne `"100% (39.8 laps)"`). Pente par moindres carrés + ½ tour → erreur < 1 %.
  - `getVehicleCondition.brakeCondition` ≈ 1 sur plaquettes neuves (fraction restante) ; `RepairAndRefuel.wearables.brakes` ≈ 0,038 = **autre grandeur** (épaisseur ?), non utilisée.
  - `watch/trackmap` : points typés — 0 = boucle de course (816 pts, 4 038 m à Atlanta), 1 = voie des stands, 2..53 / 106..159 = paires de points de box. **Même repère monde que `mPos`** (écart médian 5,7 m après recalage sur le tracé appris, test `align_real_road_atlanta`).
  - ✅ **Tour de formation** (course de 10 min, 2026-10-16) : phase 3, `startEventTime` = **0**, `maxTime` = 600, `timeRemainingInGamePhase` = −1 ; au vert (phase 5, 105 s) `startEventTime` = 104,9. Avant le vert, fin = maintenant + `maxTime` (`restSessionEnd`). En vert, `mEndET` (mémoire partagée) = 705 = départ + `maxTime` ✅.
  - ✅ `pitStopLength.timeInSeconds` suit le menu en direct : ~2 s (rien de sélectionné), **186,6 s** avec « Tout réparer » après un choc. Avec carburant + pneus seuls : ⏳ non relevé.
  - ✅ Dégâts : `getVehicleCondition.vehicleDamage` = `wearables.body.aero` = **1,89** après un gros choc (suspension AR D à 1, pneu AR D à 0) → **l'échelle dépasse 1**, bornée à 100 % côté app. `suspensionDamage` = 1 sur la roue cassée.
  - ❌ **`mSectorFlag` (mémoire partagée) n'indique pas les jaunes locaux** dans LMU : essais **sans aucun incident** = `[1,11,1]` constant ; course : `[11,1,11]`, `[11,11,1]`, `[1,11,11]` (> 3 min en vert, `yellow_flag_state` 0), `[1,11,3]`, `[1,2,2]` (phase 8). Ni « > 0 » ni « === 1 » ne tiennent → `isSectorYellow` renvoie **faux** (carte, widget Drapeaux, coach) en attendant une source fiable. Le `sectorFlag` REST (`UNKNOWN`/`YELLOW` sur les 3 secteurs à la fois) ne colle pas non plus.
  - ✅ `mSector` des voitures : 1 = S1, 2 = S2, **0 = S3** (frontière S2/S3 ≈ 2 535 m à Atlanta). Sur la **grille**, les voitures passent de 2 à 0 **sur place** vers 3 999 m → bornes mesurées seulement en phase 5/6 et si la voiture avance.
  - 🔴 **LMU plante au lancement si on interroge `garage/*` pendant son initialisation** (2/2 le 2026-10-16, à 14,9 s, rapport BugSplat ; 2/2 lancements sans interrogation OK) : serveur REST ouvert à 13,7 s pendant `Game::Setup`, `sessionInfo` répond vide, `getVehicleCondition` reste pendante, le jeu meurt. La mémoire partagée existe dès 9,4 s → pont actif **seulement en séance chargée** (`data.session`), 5 s de délai, `sessionInfo` d'abord, `garage/*` et `watch/trackmap` seulement après une séance confirmée (44757c0). Pendant le chargement d'un circuit, `sessionInfo` ne répond pas (curl en délai dépassé).
  - 🔴 **Écrans d'interface aussi** (veille 2026-10-16) : LMU 1.4130 plante quand on l'interroge au garage / sur les écrans de réglage, jamais en piste. → `garage/*` **seulement joueur en piste** (`PlayerSpot::Driving` : ni `mInGarageStall`, ni horloge figée, ni joueur absent du scoring) ; `watch/trackmap` (une lecture par circuit) en piste **ou au box**, jamais en pause ni aux menus ; `sessionInfo` et `sessions/weather` libres. Au box, lecture ponctuelle (≤ 1 / 30 s par route) des bornes de setup (question de réglage) et de `getVehicleCondition` (« plaquettes ? »). Réglage `rest_poll_off_track` (Config → Maintenance) = ancien comportement. ⏳ À valider en jeu (garage ↔ piste, pause, retour aux menus ; voiture du joueur présente dans le scoring au garage avant le premier « Rouler » ?).
  - ✅ Conso « jeu » au 1er tour **sans** énergie virtuelle (LMP2) : 1,98 L/tour, `rest_used.fuel` = « game », 37,8 tours (menu « 75l/37 laps »).
  - ✅ Bornes S1/S2 apprises = transitions observées (588 / 2 540 m à Atlanta). ⚠️ `get_live_data` (spotter, coach vocal, Coach IA à la demande) avait un **2e `PollState`** sans tracé sauvegardé → valeurs différentes de la page Live ; renvoie désormais la dernière trame du flux.
  - ✅ Voie des stands du jeu (`watch/trackmap` type 1) en **deux tronçons** séparés de 540 m (bouts les plus proches à 261 m) → tracée coupée aux sauts > 60 m (plus de corde).
  - ⚠️ La version **installée** et la version de dev partagent `{appdata}/tracks/` (écrasements croisés) et le profil WebView2 : fermer l'une pour tester l'autre.
  - ⏳ Non vérifié : `pitStopLength` avec carburant + pneus, `pit_lane_loss_map` (arrêt réel), alertes plaquettes + question « plaquettes ? » (STT absent du build de dev), formation avec le correctif (`rest_used.sessionEnd` = « game »), chance de pluie ≠ 0, carte dès la sortie des stands en roulant.
- **Virages officiels sur les cartes (2026-10-16)** : table `src/data/cornerNames.ts`, une fiche
  par circuit avec ses sources officielles ; chaque virage posé à sa distance-tour, sens contrôlé
  sur le tracé (D-94). Ajouter un circuit = source officielle numéro → nom, sinon numéros seuls,
  sinon rien. Liste des circuits écartés et des raisons en tête du fichier.
- Live : plugin shared memory rF2 (`$rFactor2SMMP_Telemetry$` / `$rFactor2SMMP_Scoring$`) — l'utilisateur doit l'installer dans `<LMU>/Plugins/`.
- ~~**À faire — badge Online/Solo**~~ : **abandonné** (2026-06-03). Redondant : la distinction est déjà visible via le type de réglage « En ligne » (Multiplayer) vs « Week-end de course » (Race Weekend) affiché dans les tableaux.
- **Idée future — plugin SimHub** (pour les fans de SimHub) : proposer un **plugin SimHub** apportant les annonces vocales « ingénieur de course » (et/ou des propriétés de données) dans l'écosystème SimHub. ⚠️ Sous-projet **séparé en C#** (SimHub Plugin SDK / `IDataPlugin`), distinct du code Tauri/Rust : la logique de callouts (`useVoiceCallouts`) serait **réimplémentée** côté C# à partir de la télémétrie que SimHub fournit déjà. Indépendant de l'app principale. À planifier plus tard. Alternative plus légère côté app : fenêtre **overlay transparente always-on-top** (Tauri) au lieu d'un vrai plugin SimHub.
- **Base communautaire des meilleurs tours** (2026-09-25) : spec v1 dans `COMMUNITY-SPEC.md` (opt-in, VPS du mainteneur, section `/communaute` de la vitrine) — en attente des réponses §12 puis des maquettes. Répond aussi à l'idée ci-dessous sans dépendre d'une API tierce.
- **« parler au spotter » (façon CrewChief)** — **Couche 1 FAITE** (2026-06-02), **Couche 2 FAITE** (2026-06-03).
- **Télémétrie post-session — format DuckDB** (2026-06-07) : LMU écrit nativement en `.duckdb` dans `UserData/Telemetry/` quand l'utilisateur active Telemetry Recording en jeu (Settings → Controls → Gameplay). Pas de parsing binaire `.bt` nécessaire. La crate Rust `duckdb` peut lire ces fichiers directement. Structure interne : table `metadata` (key/value) + tables continues (`value` float, alignées sur `GPS Time` via rowid) + tables événementielles (`ts` + `value`). ~60 canaux à 50-100 Hz.
- **URLs officielles LMU à surveiller** (2026-06-07) : Manuel télémétrie `https://guide.lemansultimate.com/hc/en-gb/articles/14524956311695-Telemetry-Recording` — Release notes `https://guide.lemansultimate.com/hc/en-gb/categories/13278904445967-Release-Notes`. Scraper périodiquement pour détecter nouveaux circuits/voitures.
- **Phases télémétrie recommandées** (2026-06-07) : T7.1 Fondation DuckDB (crate Rust + commands Tauri) → T7.2 Graphes uPlot → T7.3 Heatmap carte 2D → T7.4 Comparaison/delta → T7.5 Export .svm → T7.6 3D ghost car.
  **Cible retenue** : *push-to-talk + reconnaissance vocale par **commandes** (grammaire fermée), avec repli touche→statut*. Le vocabulaire restreint = beaucoup plus fiable/léger/hors-ligne que la dictée libre, et plus naturel que des touches seules.
  - **Couche 1 — MVP touches (facile, sans STT)** : ✅ **implémentée** — raccourcis globaux (`tauri-plugin-global-shortcut`) **Statut · Mute · Répète** → réponse parlée via la voix Piper à partir des données Live (`live.getData()` à la demande). Modules `src/lib/spotter.ts` (constructeur de phrases) + `src/lib/useSpotter.ts` (enregistrement). Touches configurables en Config.
  - **Couche 2 — reconnaissance par commandes** : ✅ **implémentée** avec **Vosk** en sidecar (offline, grammaire fermée). Push-to-talk (`spotterKeyTalk`, défaut `Alt+T`) : maintenir → capture micro (`src/lib/mic.ts`, `getUserMedia` → PCM 16 kHz Int16), relâcher → `stt_recognize` (Rust `commands/stt.rs`, modèle caché + `Recognizer::new_with_grammar`) → `matchIntent` (`src/lib/spotterCommands.ts`) → `buildAnswer` (`src/lib/spotter.ts`) → `announce`. Repli **Statut** si reco vide/échec. Assets via `scripts/fetch-vosk.ps1` (libvosk + modèles small FR/EN/ES/DE dans `resources/stt/`, gitignorés). Indicateur d'état `stt_available` en Config.
    - ~~`vosk` derrière une feature Cargo `stt`~~ : **obsolète** — `vosk` est désormais une dépendance standard (`Cargo.toml`, `MAINTENANCE.md` §4.4) ; seuls les modèles par langue se téléchargent à la demande.
    - **Linking Windows** : le crate lie `libvosk.lib`. Si l'archive ne fournit que la DLL, générer l'import lib (`lib /def:… /out:libvosk.lib /machine:x64`) — cf. en-tête de `fetch-vosk.ps1`.
  - **Commandes & réponses** (toutes calculables depuis `LiveData`) : **statut** · **écart** (`time_behind_next` joueur + suivant) · **carburant** (`fuel_laps_remaining`) · **pneus** (`wheels` temp/usure) · **position** (`time_behind_leader`) · **rythme** (`last_lap`/`best_lap`/`lap_delta`) · **restant** (`max_laps`/`end_et`) · **météo** (`weather`) ; + contrôle : **répète / mute**.
  - **Reste possible** : streaming continu (au lieu de batch au relâchement), variante « boutons radio » (1 touche/question), presets de phrases.

## Découverts le 2026-12-09 (audit des modes) — traités le même jour

- ✅ **Confirmation orale du stand sans mot déclencheur** — l'annonce dit « Dis oui pour confirmer », mais
  `voice_input_expect_answer` ne pouvait rien écouter sans mot déclencheur (le reconnaisseur n'existait que
  si `wake_word` était fourni, or il est coupé par défaut). **Corrigé** : `voice_input.rs` construit un
  reconnaisseur dédié à la fenêtre de réponse, avec la liste fermée `answerGrammar`, et le libère dès que la
  fenêtre se referme (pour que « oui » ne soit jamais pris pour un mot déclencheur). À **vérifier en jeu** :
  micro ouvert, **dicter un ordre** (« mets 40 litres ») puis dire « oui » sans toucher au clavier ; et,
  séparément, une **pénalité reçue** : le service est écrit sans relecture, puis l'ordre en attente restauré.

  ⚠️ Le « oui » ne concerne jamais la pénalité elle-même (elle est imposée, l'app ne peut pas la refuser) :
  il valide l'**écriture du menu des stands** par l'app. Aujourd'hui la pénalité est écrite d'office quand
  le jeu la notifie (D-45), mais une demande **dictée** (« sers la pénalité ») passe encore par la relecture
  et le « oui » de D-42 — à aligner si le mainteneur le souhaite (servir une pénalité n'est pas un choix).
- ✅ **Latence de la radio** — le décalage de 130 ms ne s'applique plus que si l'habillage radio est actif ;
  le rendu « Radio stand » est mémorisé par (tampon, profil) au lieu d'être refait à chaque lecture
  (`radioFx.ts`) ; `ptt_end_dual` lance les **deux** reconnaissances en parallèle (`voice_input.rs`) ;
  `prewarmSpeech` est devenu annulable (génération par propriétaire) et s'arrête dès qu'une vraie annonce
  attend. Reste possible : un lot de synthèse côté Rust (une requête multi-textes) et un cache disque des
  phrases chiffrées fréquentes.
- ✅ **Budget de contexte du Coach** — objectifs épinglés plafonnés (3 × 700 caractères), transcription vidéo
  ramenée de 16 000 à 6 000 caractères, 40 → 24 tours dans le tableau post-course, et un plafond global
  `capContext` (24 000 caractères, début + fin conservés, omission annoncée) appliqué aux trois chemins
  d'envoi. Reste possible : calculer `num_ctx` d'Ollama à partir de la taille réelle du prompt.
- ✅ **Service de la pénalité écrit sans « oui »** — tranché par **D-45** : exception assumée à D-42 pour le
  **service** d'une pénalité (fenêtre courte, un tour raté = disqualification), avec trace dans le journal
  radio ; toute autre écriture dictée reste relue et confirmée. À **vérifier en jeu** : pénalité reçue,
  service écrit sans relecture, puis ordre en attente restauré.
- ✅ **Paquets de phrases Piper à publier (D-50, 2026-12-10 ; remplacé par D-58 §4, constaté le 2026-12-14 : les phrases préparées sont maintenant celles des voix Derek, publiées avec la voix ; le garde-fou Cartesia de D-58 §8 reste)** — code prêt (lecture `tts.rs`, catalogue
  `piperpack` dans `assets.rs`, téléchargement avec la voix par défaut). Archives générées par
  `node scripts/piper-pack/build.mjs --langs fr,en,es,de,it,pt --zip --version 1` dans `piper-pack/`.
  Reste (mainteneur) : `bash community/scripts/upload-packs.sh --piper`, coller les lignes
  `PiperPackAsset` dans `PIPER_PACKS`, tester un téléchargement. Les nouvelles formulations ne sont pas
  dans le paquet Derek (v5) : avec Derek, seules ses formulations sont dites (`variantAvailability.ts`)
  jusqu'à un paquet v6.

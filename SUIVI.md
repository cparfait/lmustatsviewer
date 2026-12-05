# SUIVI — LMU Stats Viewer V3

> **Document de reprise du projet. À LIRE EN PREMIER.**
> Mettre à jour la section « Journal de bord » à chaque session de travail.
> Dernière mise à jour : 2026-11-23 (audit de l'application, voir le journal en section 8)

---

## 1. Objectif

Construire la **V3** de LMU Stats Viewer :

- **Visuel + stack** = repris de la **V2** (jugée plus aboutie graphiquement).
- **Règles de calcul, d'affichage, fonctionnalités, onglets, tableaux** = repris **strictement de la V1** (référence fonctionnelle).
- Toutes les informations de V1 doivent être présentes et **calculées exactement comme en V1**.

### Sources

| Élément | Emplacement |
|---|---|
| Code V1 (PHP — référence fonctionnelle) | `C:\tmp\__DEV__\OLDLMU_Stats_Viewer_095\htdocs\` |
| **Jeu LMU installé** (fichiers réels de test) | `D:\SteamLibrary\steamapps\common\Le Mans Ultimate\` |
| → Résultats XML (180 fichiers réels) | `...\UserData\Log\Results\*.xml` |
| → Setups `.svm` (par circuit) | `...\UserData\player\Settings\[Circuit]\` |
| → Plugin shared memory (déjà installé) | `...\Plugins\rFactor2SharedMemoryMapPlugin64.dll` |
| Métadonnées V1 (changelog, mockups) | `C:\tmp\__DEV__\_LMU_V3\zz_V1\` |
| Code V2 (Tauri/React — base visuelle + technique) | `C:\tmp\__DEV__\_LMU_V3\zz_V2\` |
| **V3 (projet en cours)** | `C:\tmp\__DEV__\_LMU_V3\` (racine) |

---

## 2. Décisions verrouillées

| Sujet | Décision |
|---|---|
| **Stack** | Tauri 2 + React 19 + TypeScript + Vite 6 + Tailwind v4 + shadcn/ui + Zustand + Recharts + react-i18next + react-router v7 |
| **Backend** | **Réécrit à neuf** (Rust) à partir des règles PHP de la V1. Le backend Rust de V2 n'est PAS réutilisé tel quel — il sert de référence d'inspiration uniquement. La V1 PHP est la source de vérité. |
| **Base** | SQLite locale (rusqlite bundled). Schéma calqué sur la V1. |
| **Initialisation** | Code V2 copié à la racine `_LMU_V3\` comme point de départ visuel/technique. |
| **Périmètre** | **Toutes** les fonctionnalités V1 + 3 nouveautés V2 retenues : (1) comparaison ohne_speed, (2) distinction LMP2 WEC / LMP2 ELMS, (3) Live amélioré (shared memory rF2/LMU). |
| **NON retenu de V2** | Multi-profils — V3 reste **mono-profil** comme la V1 (un seul nom de joueur). |
| **Garage / car_config** | **Exception à la règle V1** : la gestion des configs/garage est reprise de la **V2** (plus poussée — parser/writer `.svm`, scan dossier Settings, CRUD, comparaison diff A/B). |
| **Langues** | FR / EN / ES / DE / **IT** (i18n complet). Italien ajouté le 2026-10-05 (app, voix, commandes vocales, coach IA, site communautaire, vitrine). Toute nouvelle chaîne/annonce/entrée de changelog = **5 langues**. |
| **Thèmes** | Dark + Light, toggle header. Palette « Le Mans dark » (#0A0E1A + #FFB400). **Défaut = Light** depuis la préparation « public large » (clé `lmu-theme-v2`, cf. `stores/theme.ts`) ; l'ancien défaut Dark est conservé comme thème au choix. *(Màj 2026-07-06 — supersède « dark par défaut ».)* **Révisé le 2026-11-23 (mainteneur) : défaut = Dark** pour les nouvelles installations (`index.html` démarre déjà en `class="dark"` : les premières fenêtres et l'assistant étaient sombres puis basculaient en clair). Les installations existantes gardent leur thème (valeur déjà enregistrée). |
| **Distribution** | `.exe` Windows, installeur Tauri (NSIS), auto-update GitHub. |
| **Langue de travail** | Réponses + docs en FR ; code/variables/fichiers en anglais. |
| **Cadence** | Développement autonome jusqu'à blocage ou point de décision. |
| **Pas de données mockées** | **Aucune donnée d'exemple/simulée.** On travaille uniquement sur les données de production (vrais fichiers du jeu). Supprimer `mockData.ts`, `webMock.ts` et tous les fallbacks web du bridge IPC. Pas de « mode web » avec données simulées. Tests faits sur les fichiers réels de `D:\SteamLibrary\...`. |
| **Overlays en VR** | 🧪 **Décidé (2026-09-23), en attente de validation anti-triche** — la VR passe par **OpenKneeboard** (signé, OpenXR + SteamVR) via ses **Web Dashboards** : l'app sert chaque widget sur une URL locale (fond transparent, données live par WebSocket). **Pas de couche OpenXR maison** tant qu'on n'a pas de certificat de signature de code : une DLL non signée chargée dans LMU se heurterait à Easy Anti-Cheat (actif depuis LMU 1.2). Cibles de test : Pimax (Pimax Play OpenXR) + Quest 3 (Virtual Desktop / VDXR). Rouvre partiellement la Phase 9. **Étape 1 livrée (2026-10-17, branche `feat/veille-pistes`)** : widgets servis par adresse locale + WebSocket (`widget_server.rs`, section « Widgets par adresse » de `/overlays`), aussi pour OBS et un 2ᵉ écran. |
| **Annonces de course (passe 2026-10-18)** | **Décidé (mainteneur, 2026-10-18)** — issues de l'analyse REA d'un ingénieur radio du marché (rapport hors dépôt, `C:\tmp\rea-crewchief\`). **Informations activées par défaut** (pénalités détaillées, limites de piste, avertissements du jeu, voiture de sécurité, pressions, stands, fin de course, pneus, choc, noms de virages et de rivaux, notes vocales), chacune désactivable (Configuration › Audio / Voix › Annonces). **Actions désactivées par défaut** : son du jeu baissé, écritures dans le jeu (menu des stands à la voix), mode cohabitation. Supersède, pour cette passe seulement, « Nouveautés issues de la veille : désactivé par défaut ». Lecture **seule** de deux nouvelles sources : zone « Rules » du plugin et dernier message du centre de messages (`Extended`). Aucune ligne de code tiers reprise : les comportements ont été réimplémentés ; les dispositions mémoire viennent du format public du plugin rF2. Développé sur `feat/radio-parity`, **fusionné dans `main` le 2026-10-18** (demande du mainteneur) avant la validation en jeu : `VALIDATION-EN-JEU.md` § 00 reste à dérouler. |
| **Ingénieur : 8 réglages de la veille du 2026-12-02** | **Décidé (mainteneur, 2026-12-02 : « il faut les activer »)** — `pitReadback`, `penaltyMenu`, `cautionPit`, `lapReports`, `fuelEnergy`, `pitEntry`, `hazards`, `limitsPace` sont **activés par défaut** (exception à « Nouveautés issues de la veille : désactivé par défaut ») ; chacun se coupe dans Config › Voix › Annonces. `penaltyMenu` et `pitReadback` restent sans effet tant que les écritures dans le jeu (désactivées par défaut) ne sont pas autorisées. |
| **Analyse : 9 fonctions de la veille du 2026-10-21, toujours actives** | **Décidé (mainteneur, 2026-12-02 : « mettre tout ça actif et ne pas permettre de désactiver »)** — `an_telemetry_link`, `an_official_laps`, `an_evidence_cards`, `an_consistency_dots`, `an_best_session`, `an_peak_pedals`, `an_telemetry_diag`, `an_corner_bubble`, `an_chassis_lanes` n'ont plus d'interrupteur (exception à « Nouveautés issues de la veille : désactivé par défaut ») : `ALWAYS_ON` dans `configFlag.ts`, la valeur enregistrée n'est plus lue. Le bloc « Analyse : nouveautés » de la Config disparaît ; restent les cibles des objectifs de la semaine (0 = objectif masqué). **Exceptions : `an_weekly_goals`** (objectifs de la semaine) reste désactivable, actif par défaut ; **`an_fine_corners`** (détection fine des virages) garde son interrupteur, éteint par défaut, en mode expert — elle change les virages du coach en direct et n'a jamais été validée en piste (les 10 autres : tests automatiques, plusieurs jamais vues à l'écran, à contrôler avant de publier la 1.0.10). |
| **Config : vue d'ensemble + 9 menus (Crédits à part, Coach IA, Outils fusionné dans Maintenance), tout visible (plus de « Plus de réglages » depuis le 2026-12-03 soir, demande de Cris)** | **Décidé (mainteneur, 2026-12-03 : « s'il faut changer tout pour une meilleure lisibilité, propose » → « tout »)** — remplace « mode simple / mode expert » du 2026-12-02. La Config s'ouvre sur une **vue d'ensemble** (cartes : joueur et jeu, voix, annonces, conseils, Coach IA, version ; un clic ouvre le bon endroit) avec une **recherche** de réglages en haut du menu (`ConfigSearch`, index généré par `scripts/gen-config-search.py`). **8 menus** au lieu de 10 : Le jeu et moi, Ingénieur radio, Coach, Affichage, Régie tablette (menu à part, demande de Cris le même jour), Partager, Outils & diagnostic (menu à part, demande de Cris le même jour), Avancé (`lib/configNav.ts`) ; les anciens liens `?cat=voice|ai|lab|community|regie|tools|maintenance|credits…` restent valables et descendent à la section. Même gabarit partout : intertitres de section (`PageSection`), **ni sous-onglets ni sections repliables**. L'interrupteur global « Mode expert » disparaît : un bouton **« Plus de réglages »** en bas des pages Ingénieur radio et Avancé (retiré de Coach le 2026-12-03 : la page ne garde que le Coach IA, tout affiché), retenu par page sur ce PC (`lmu-config-more`) ; l'ancien `expert_mode` à vrai ouvre tout au premier lancement. Aucun réglage enregistré n'est modifié. |
| **Setup chargé reconnu en piste** | **Décidé (mainteneur, 2026-10-22 : « je veux absolument ça, c'était mon objectif de base »)** — l'app lit `activeSetup` / `unsavedChanges` dans `garage/summary` (lecture seule, en piste seulement, même régime que `getPlayerGarageData`) et note chaque tour bouclé avec le setup chargé (`setup_laps`). **Activé par défaut** (exception à « Nouveautés issues de la veille : désactivé par défaut ») ; Config › Atelier › « Reconnaître le setup chargé » le coupe (ancien comportement : lien manuel seul). Quand il est actif, la lecture live tourne en arrière-plan (consommateur Rust `setup-watch`) même page Live fermée. Sessions reconnues par **empreinte des chronos** (2 ms, numéro ±1), jamais « au plus proche » ; le lien de référence `linked_session_id` n'est rempli **que s'il est vide**. |
| **Débit des annonces live** | **Décidé (2026-09-25)** — deux modes, **mêmes annonces** : `Ingénieur` (défaut : arbitre radio, point de tour fusionné, anti-radotage, ton « pousse/gère ») et `Complet` (comportement historique exact). Règle : une amélioration du coach ne supprime jamais une annonce existante ; elle la filtre dans le mode Ingénieur et la laisse intacte en Complet. |
| **Références circuit** | **Décidé (2026-09-25)** — aucune donnée circuit (freinages, vidéos, altitude, virages) dont le tracé ou la numérotation ne correspond pas au circuit du jeu : on n'en prend rien, même partiellement. Croiser avec une source officielle avant intégration. ApexPoints : 7 fiches sur 12 retirées à ce titre. |
| **Base communautaire** | **Décidé sur le principe (2026-09-26), spec `COMMUNITY-SPEC.md` en validation** — meilleurs tours partagés en **opt-in** (désactivé par défaut), hébergés sur le **VPS du mainteneur** (Docker + Nginx Proxy Manager, 8 Go partagés → < 400 Mo). Classements **ouverts à tous**, consultables dans une page **« Classement » de l'app** ET sur un **site dédié séparé** de la vitrine : **`lmu.cparfait.ovh`** (site + API). Joueur affiché sous son **nom LMU tel qu'écrit par le jeu, non modifiable** (reconnaissance des pilotes), option « Rester anonyme » **décochée par défaut** à l'activation (décision 2026-09-27, remplace « cochée » du 2026-09-26). **Connexion Steam obligatoire pour partager** (décision 2026-09-27) : un compte Steam = une installation (ni doublon, ni données orphelines) ; seule une empreinte HMAC du SteamID est stockée. **Invitation** au lancement puis une seule relance après un record — jamais d'activation sans clic (consentement explicite). Désactiver = anonymiser les temps déjà partagés ; « Supprimer » = effacement réel. La vitrine reformule « 0 donnée envoyée » en « 0 donnée envoyée sans votre accord ». **Échanges** : n'afficher que ce qui a été entièrement reçu (empreinte, transaction, accusé, renvoi idempotent — spec §4 bis). **Lot 1 (serveur) livré le 2026-09-26**, déploiement en attente. **Pays et avatar (décision 2026-09-29)** : pays = `Nationality` du profil du jeu (comme le nom, non modifiable) ; **avatar Steam affiché par défaut** (arbitrage mainteneur, option « 2 » : pas de lecture silencieuse des fichiers Steam du joueur) → le **SteamID64 est conservé** à chaque connexion Steam (seulement pour lire l'avatar), sauf si le joueur retire l'avatar (`avatar_off`, SteamID effacé) ; joueurs déjà inscrits : un clic (connexion Steam) dans l'app 1.0.9 ; « Ce qui part » le mentionne. Ni pays ni avatar publiés en mode anonyme ; images relayées par le serveur (aucune requête des visiteurs vers Steam). |
| **Site unique** | **Décidé (2026-10-09)** — supersède « site dédié séparé de la vitrine » (ligne « Base communautaire ») et l'hébergement de la vitrine sur le Docker domestique. **Un seul site, `lmu.cparfait.ovh`, sur le VPS** (même conteneur que l'API) : vitrine à la racine (`/`, `/changelog.html`), classements sur `/classements.html` (`/combo.html`, `/pilote.html` inchangés : liens des apps installées valables). `lmustatsviewer.cparfait.ovh` **redirige en 301** (chemin conservé). **Palette de l'app partout** (orange `#D93B00`, clair par défaut), en-tête / pied de page / langue / thème communs. La vitrine vit désormais dans le dépôt (`community/site`) ; `C:\tmp\__DEV__\lmusv-site` est obsolète. |
| **Aides de pilotage publiques** | **Décidé (2026-10-08)** — les aides (TC, aide au freinage/direction, boîte auto) sont envoyées au serveur mais **jamais publiées pilote par pilote** (classements, comparaison `combos/compare`, fiche pilote). Elles ne servent qu'aux filtres et agrégats (ex. « Sans aide au freinage »). |
| **Mémoire des filtres** | **Décidé (2026-09-30)** — filtres, tris, page et vue de chaque page conservés **le temps que l'app tourne** (`usePageState`, en mémoire) ; remis à zéro au redémarrage. Un lien profond (`?track=…`) impose ses filtres. **Révisé le 2026-12-02 (retour utilisateur relayé par le mainteneur : « sauver les filtres appliqués quand on relance l'app »)** : les clés déclarées `persist` (filtres de liste, tris, cases d'affichage) sont aussi gardées d'un lancement à l'autre, dans une seule entrée `localStorage` `lmu-page-filters-v1` ; même hook, même état. Une valeur relue inconnue (`allowed`, type) ou disparue des données (`useDropStaleChoice`, vérifié une fois à l'arrivée de la liste, jamais sur liste vide) revient au défaut. **Non persistés** : recherches texte, numéro de page, groupes repliés, Live, Stratégie, VR, assistant setup, année de la carrière (défaut = année en cours). La version du jeu reste réglée par Config (`default_since_version`). |
| **Overlays in-game** | ~~🔒 Figé (2026-07-03)~~ **Rouvert de fait** : développement repris depuis (24 widgets, widgets par adresse pour VR/OBS, apparence, et le 2026-11-19 masquage aux stands / par type de séance sur retour testeur). Limite inchangée : fonctionne en borderless, pas en plein écran exclusif. *(Archi : fenêtre Tauri transparente unique `label = overlay`, always-on-top, click-through, config SQLite `overlays_config`, event `overlays-config`, pipeline `live-data`.)* |
| **Moteurs de voix** | **Décidé (2026-10-15)** — **Piper reste le moteur par défaut et le repli**. La **voix en ligne** (clé de l'utilisateur : OpenAI, ElevenLabs, Cartesia) est un réglage **désactivé par défaut**. **Révisé le 2026-10-16 (demande du mainteneur : « si on active voix IA il faut qu'elle dise tout »)** : information et réponses en direct ; sécurité (`critical`), spotter, coach et « Répète » **seulement depuis le cache** (phrase préparée), jamais en attente du réseau, Piper sinon (`cloudModeFor` : live / cached / off). Réglage « Alertes en voix locale » = ancien comportement (jamais pour l'urgent). Piper reprend la phrase en cas d'erreur ou au-delà de 3 s. Le relais Rust n'accepte que les hôtes de la liste blanche. « Préparer la voix » génère, sur clic et après affichage du coût estimé, les phrases fixes de l'information **et** les phrases urgentes (`CLOUD_PREP_ALERT_KEYS`) **et** les morceaux des annonces chiffrées, **quels que soient les réglages** (décision du mainteneur 2026-10-18 : « peu importe le réglage il faut tout générer ») ; « Alertes en voix locale » et « Annonces chiffrées » ne règlent plus que la lecture en course. **Annonces chiffrées (2026-10-16)** : assemblées à partir de morceaux préparés (parties fixes des gabarits `live.v*`/`sp*`/`in*` + nombres en toutes lettres par langue, `cloudVoiceSegments.ts`), lus dans le cache disque et recollés, jamais de réseau ; réglage « Annonces chiffrées » `alerts` (défaut) / `all` / `off` (ancien comportement). Noms propres et textes libres → Piper. **Kokoro-82M écarté** pour l'instant (pas d'allemand, 4 à 8 fois plus lent que Piper, 325 Mo) ; détail dans `voice-eval/README.md`. |
| **Fournisseurs IA gratuits** | **Décidé (2026-10-21, demande du mainteneur)** — les fournisseurs à **offre gratuite permanente** de la liste publique « awesome-free-llm-apis » sont **ajoutés à la liste existante** des fournisseurs (`providers/free.ts`, même fabrique compatible OpenAI, aucun changement Rust). Retenus : OVHcloud AI Endpoints, Kilo Gateway, LLM7 (**sans clé**, clé facultative), Groq, NVIDIA NIM, Ollama Cloud, Z.ai, Hugging Face, Cohere (clé gratuite). Écartés : Cloudflare Workers AI (id de compte dans l'URL → fournisseur personnalisé), ModelScope / SiliconFlow (vérification d'identité chinoise), Aion Labs (20 k tokens/jour). Rien n'est ajouté ni activé sans clic : aucun fournisseur gratuit pré-configuré (pas d'envoi de données à un tiers sans geste du joueur). Étiquette « Gratuit » + limites + mentions entraînement / journalisation / UE / non commercial à l'ajout (`AIProvider.freeTier`). Limites affichées = ordres de grandeur, à revoir quand la liste source change. **Offres mixtes** (OpenRouter, Google, Mistral, Z.ai, Hugging Face : seuls certains modèles / un quota gratuits) → étiquette « Modèles gratuits » (bleue), pas « Gratuit » (remarque du mainteneur : « OpenRouter n'est pas gratuit forcément »). **Bascule automatique** (`lib/ai/freeFallback.ts`, réglage `ai_free_fallback`, activé par défaut, coupé = ancien comportement) : 429/402 chez un fournisseur gratuit → rejoué chez un autre fournisseur gratuit **configuré par le pilote**, **jamais sur un modèle payant** (offre mixte prise seulement avec son `fallbackModel` sûrement gratuit — OpenRouter `openrouter/free`, Z.ai `glm-4.7-flash` ; Google, Mistral, Hugging Face jamais) et sans clé quand la clé déclenche la facturation (`keyBills`, OVHcloud). Les tests de connexion n'utilisent jamais la bascule. |

---

## 3. Règles métier extraites de la V1 (SOURCE DE VÉRITÉ)

### 3.1 Schéma SQLite (cf. `includes/db.php`)

Tables : `xml_index`, `session_classes`, `player_sessions`, `player_laps`, `db_meta`, `car_configs`.

- **xml_index** : 1 ligne / fichier XML. `filename` UNIQUE, `mtime`, `timestamp`, `track`, `track_course`, `setting`, `game_version`, `has_any_laps`, `event_id`, `indexed_at`.
- **session_classes** : classes présentes par (xml_id, session_type) — pour les filtres.
- **player_sessions** : 1 ligne / session du joueur (Practice1/Qualify/Race). Contient tous les agrégats (best_lap + secteurs, abs_best_sN + dates, optimal_lap, vmax, progression, total_laps_valid, total_lap_time, class_position, grid_pos, finish_status, pitstops, participants, car_type/class/name, unique_car_name).
- **player_laps** : tours du joueur (lap_num, lap_time, s1/s2/s3, top_speed, is_pit).
- **db_meta** : clé/valeur (ex. `player_name`).
- **car_configs** : setups voiture (nombreuses colonnes setup — cf. db.php lignes 180-233).

### 3.2 Indexation delta (cf. `includes/indexer.php`)

- Sync delta par `mtime` : seuls fichiers nouveaux/modifiés parsés ; fichiers disparus supprimés (cascade).
- Changement de joueur → `DELETE player_sessions` + reset des `mtime` (réindex complet).
- Sections parsées : `Practice1`, `Qualify`, `Race`.
- `game_version` : `_format_game_version` — split sur `.`, `major` + mineur 4 chiffres paddé droite (ex. `0.9200`).
- Normalisation classe : `Hyper` reste `Hyper` ; `LMP2 ELMS` / `LMP2_ELMS` / `LMP2 Elms` → `LMP2 ELMS` ; sinon trim.
- `unique_car_name` : `Peugeot 9x8` + catégorie `WEC YYYY` → `Peugeot 9x8 (2024/25)` si 2024/2025, sinon `... (YYYY)` ; sinon = car_type.
- `has_any_laps` = 1 si un pilote (toute section) a ≥ 1 tour.
- **Driver Swap** : section Race + `FinishStatus=DNF` + dernier tour `pit=1` ET temps > 0 → `FinishStatus = "Driver Swap"`.
- **progression** : Race + `classGridPos > 0` + `finishStatus = "Finished Normally"` → `classGridPos - classPosition`.
- **best_lap** : tour valide = `lapTime>0 ET s1>0 ET s2>0 ET s3>0`. best_lap = min lapTime parmi les valides ; on stocke ses s1/s2/s3.
- **abs_best_sN** : min de chaque secteur > 0 (tous tours), avec date = timestamp session.
- **optimal_lap** : `s1+s2+s3` des abs_best (null si un secteur manquant).
- **total_laps_valid** : nb de tours 4-chronos-valides. **total_lap_time** : somme de leurs temps.
- **vmax** : max topspeed.

### 3.3 Groupement d'événements (cf. `functions.php::compute_event_groups`)

Seuil 7200 s. Une session rejoint le groupe courant si : `event_id≠0` ET même `track` ET ( (`Multiplayer` ET `|ts - tsPremier| < 7200`) OU (`ts === tsPremier`) ). Sinon nouveau groupe, `event_id = ts`. Toute session non-Multiplayer hors timestamp identique démarre un nouveau groupe.

### 3.4 Stats globales Dashboard (cf. `queries.php::get_player_overview_stats`)

- `totalLaps` = SUM(total_laps_valid)
- `totalDrivingTime` = SUM(total_lap_time) / 3600, arrondi 1 décimale (heures)
- `bestFinish` = MIN(class_position) où Race + Multiplayer + Finished Normally ; 99 → N/A
- `bestProgression` = MAX(progression) ; -99 → N/A
- `podiums` = COUNT(Race + Finished Normally + class_position ≤ 3)
- `favoriteTrack` / `favoriteCar` = track / unique_car_name avec max SUM(total_laps_valid)

### 3.5 Formatage temps (cf. `functions.php::formatSecondsToMmSsMs`)

`m:ss.mmm` (ex. `1:23.456`). `N/A` si null / ≤ 0 / INF. Mode sans minutes : `ss.mmms`.

### 3.6 Ordre des classes

`Hyper(1), LMP2 ELMS(2), LMP2 WEC(3), LMP2 non résolue(3), LMP3(4), GT3(5), GTE(6)`, inconnue = 99.

- **LMP2 ELMS avant LMP2 WEC** (tranché le 2026-12-04, audit 3.8) : même châssis Oreca 07, mais la version ELMS (appui fort sur tous les circuits, plus légère) est la plus rapide en piste. C'était déjà l'ordre de la V1, du Profil, des Setups, de la page Classements et du site.
- **GT3 avant GTE** : ordre V1 conservé (la classe actuelle avant celle retirée fin 2023), bien que la GTE soit plus rapide.
- Une seule table par langage : `CLASS_RANKS` dans `src-tauri/src/models.rs` (`class_order`, `class_order_sql` pour les tris SQL) et dans `src/lib/utils.ts` (`classOrder`, qui accepte aussi « Hypercar » et « LMP2_ELMS »). Exceptions voulues : `classRank` de `lib/engineer/text.ts` (rang de **vitesse** pour la radio, LMP2 fusionnées), la page Classements et le site (motifs sur les noms de la communauté, même ordre), `References.tsx` (ordre de la source).

### 3.7 Détails de course (cf. `functions.php::process_session_data`)

Par pilote : stints (relais), fuel départ/arrivée, usure pneus, compounds, tours en tête (`lap p=1`), best lap + best secteurs, vmax, médiane, écart-type, moyenne des 5 meilleurs tours.
- Fuel départ = `(fuel + fuelUsed) * 100` au 1er tour avec temps > 0 ; fuel arrivée = `fuel * 100` du dernier.
- Usure = `(1 - twXX) * 100` (twfl/twfr/twrl/twrr).
- Stream events : `ChatMessage`, `Penalty` (regex `Penalty given to (.+?):`), `Incident` (regex pilotes impliqués → Vehicle si 2, Other si 1).
- Tableau classement : Pos / Prog / Classe / Pilote / Voiture / Tours / Tours en tête / Temps total (écart) / Best lap / Vmax / Carb. départ / Carb. arrivée / Incidents / Pénalités / Statut.

> ⚠️ Les règles ci-dessus doivent être **réétudiées dans le PHP correspondant** avant chaque implémentation, page par page.

### 3.8 Inventaire EXACT des colonnes de tableaux V1 (à reproduire intégralement)

> ⚠️ **Règle absolue** : toutes ces colonnes, le contenu de chaque cellule et tous
> les filtres DOIVENT être présents en V3. Avant de finir une page, vérifier ici.

**Tableau « Meilleurs temps » — `index.php`** (groupé par circuit, en-têtes pliables,
case « tout déployer/replier », légende couleurs vert/or/violet) :
Détails (icône→race_details) · Records (icône→records.php) · Tracé · Type (Setting) ·
Session (badge) · Classe (badge) · [logo voiture] · Voiture · Livrée · Best lap ·
**S1 · S2 · S3** (colonnes séparées ; or si secteur record absolu) · Optimal (violet) ·
Vmax · Position arrivée · Progression · Date · Version.
Hero : Temps de conduite · Tours · Circuit favori · Voiture favorite · Meilleure
progression · Meilleur résultat en ligne · Podiums.
> **Màj 2026-07-06** : en V3, les 4 premières stats (Temps de conduite, Tours,
> Circuit favori, Voiture favorite) vivent sur la page **/profile** (layout V3
> assumé) ; le Dashboard porte des compteurs de portée (Records, Combos,
> Progression, Meilleur résultat en ligne, Podiums, Victoires, Top 10). Les
> valeurs restent calculées côté Rust (`get_dashboard_stats`), Temps de conduite
> et Tours désormais conformes §3.4 (tours 4-chronos).

**Tableau « Sessions » — `sessions.php`** (striping par événement `event_id`,
toutes colonnes triables) :
Détails (icône→race_details) · Records (icône→records.php) · [drapeau] · Circuit ·
Tracé · Type (Setting) · Session (badge) · Classe (badge) · [logo] · Voiture · Livrée ·
Best lap · Départ (`P{grid}`, Race seulement) · Arrivée (`P{pos} / {participants}`,
ou statut DNF/Driver Swap) · Progression · Arrêts (pitstops) · Date · Version.
Hero : Sessions · Courses · Qualifs · Essais · Voitures · Circuits · Tracés.
Pagination : 15/25/50/100/**200** par page.

**Cellules cliquables-filtres** : dans les tableaux V1, cliquer une cellule
(circuit, tracé, voiture, classe, type, session) applique ce filtre au tableau.

**Filtres (barre de recherche)** `index.php` / `sessions.php` : Circuit · Tracé ·
Voiture · Classe · Session · Type · Version (≥, + case « cette version uniquement »)
· bouton Reset. `records.php` ajoute une **recherche texte**.

---

## 4. Inventaire des pages / fonctionnalités V1 à reproduire

| Page V1 | Route V3 | Contenu |
|---|---|---|
| `index.php` | `/` Dashboard | Stats globales, meilleurs temps par circuit/layout/voiture (+ secteurs, optimal, vmax), favoris, meilleur résultat en ligne, meilleure progression, graphes |
| `sessions.php` | `/sessions` | Liste paginée des sessions, filtres (circuit/layout/classe/voiture/type session/setting/version), lignes cliquables |
| `race_details.php` | `/sessions/:id` | 2 info-cards + 8 onglets : Résultat course, Tours course, Meilleurs tours, Stratégie, Incidents, Pénalités, Chat, Comparaison pilotes |
| `records.php` | `/records` | Records groupés par circuit (drapeau), colonnes complètes, filtres, graphe de progression |
| `car_configs.php` | `/garage` | Garage : liste/création/édition/duplication/export/suppression/comparaison des setups |
| `config.php` | `/config` | Nom joueur, dossier résultats, fuseau, langue, filtre version, maintenance (réindex, purge, vider cache) |
| `changelog.php` | `/changelog` | Notes de version |
| `live.php` (+ live2/live3) | `/live` | Live timing temps réel (shared memory), plein écran |

**Filtres** : circuit / layout / classe / voiture / type session (Essais/Qualif/Course) / type réglage (En ligne/Week-end) / version du jeu.
**Multi-classes** : Hypercar, LMP2 WEC, LMP2 ELMS, LMP3, GT3, GTE.
**Transverse** : nav header (Stats/Records/Garage/Config/Live), toggle thème, sélecteur langue 4 langues, footer Buy Me a Coffee, bouton scroll-to-top, auto-update GitHub, system tray.

---

## 5. Plan d'implémentation (phases)

| # | Phase | Statut | Livrable |
|---|---|---|---|
| 0 | Setup : copie base V2, nettoyage, fichier de suivi | ✅ Fait | Projet `_LMU_V3` initialisé |
| 1 | Backend Foundations : schéma SQLite V1, parser XML rFactor, indexer delta, config | ✅ Fait | Backend Rust compile ; indexation + config opérationnelles |
| 2 | Bridge IPC + Onboarding + Dashboard + Sessions branchés sur données réelles | ✅ Fait | Pages `/`, `/sessions`, onboarding réels — build OK |
| 3 | Race Details : onglets calqués V1 | ✅ Fait | Page `/sessions/:id` (i18n en dur → Phase 7) |
| 4 | Records + ohne_speed : records groupés, graphe progression, tiers communautaires | ✅ Fait | Page `/records` refondue en 2 niveaux |
| 5 | Garage : CRUD setups `.svm`, comparaison — **base = backend Rust V2 `setups.rs`** (plus poussé que V1) | ✅ Fait | Page `/setups` (+ `/setups/:id`, `/setups/compare`) |
| 6 | Live : shared memory rF2/LMU, plein écran | ✅ Fait | Page `/live` |
| 7 | Config + Changelog + i18n + transverse | ✅ Fait | Config, Changelog, i18n complet (4 langues) |
| 8 | Polish : auto-updater, system tray, CI, installeur | ✅ Fait | Updater signé + tray + CI tag + NSIS |
| 9 | Overlays in-game (Trace HUB) : framework + 9 overlays + mode Édition | 🔒 **Figé (2026-07-03)** — 🧪 volet **VR** rouvert le 2026-09-23 (cf. §2 « Overlays en VR ») | **Fonctionnel et livré en l'état** (page `/overlays`, fenêtre transparente, 9 widgets, drag, persistance ; marche en borderless). Développement **arrêté** (plus de widgets ni de correctif plein écran) — cf. journal. |

### AI Coach — ✅ FAIT (2026-06-08) — fondations + live + analyse télémétrie avancée

> Build prod complet vert (`npm run build`), `cargo check` OK (défaut + `stt`). Détail
> d'implémentation : voir le journal (section 8, entrée 2026-06-08). Résumé de l'acquis :
> 6 fournisseurs + `listModels` · Config (clé chiffrée, modèle dynamique, test, on/off,
> prompt éditable par langue) · **post-race** (session + `.svm` réel + référence classe) ·
> **télémétrie** (électronique + virages + **métriques par phase** + **perte par phase** +
> Δ apex + **meilleur théorique self** + **hybride** + **style**) · **live** (snapshot + pit
> + onglet + **push-to-talk vocal `Alt+C`**) · conversation continue · **streaming** ·
> coût · stop · markdown + TTS (lecture auto phrase-par-phrase) · dictée libre (feature `stt`).
> Garde-fou de sujet (LMU/pilotage). i18n FR/EN/ES/DE.
> Restant optionnel : objet JSON strict par virage ; référence communautaire (traces alien, Phase 6).

#### AI Coach — Phase 1 (plan initial, conservé pour référence)

> Item #93. BYO-key, post-race d'abord. Voir entrée journal 2026-06-08 pour le cadrage.
> Corrections de la spec TEST_TROPHY intégrées (Anthropic `system`, appels via Rust,
> SQLite≠DuckDB, `listModels`, setup `.svm` réel).

**Backend Rust — `commands/ai.rs` (nouveau)** : proxy HTTP unique pour les 6 fournisseurs
(évite CORS + sort la clé de la WebView).
- `ai_chat(provider, url, headers, body) -> Value` (non-stream en Phase 1)
- `ai_list_models(url, headers) -> Value`
- `ai_set_key(plain)` / `ai_get_key()` — AES-256-GCM (`ring`), clé dérivée hostname+user
  (= **obfuscation**, pas vraie sécurité).
- Deps : `reqwest` (json, rustls-tls), `ring`. CSP inchangée (appels côté process Rust).

**Frontend — `src/lib/ai/`** :
- `types.ts` ; `providers/{openai-compat,anthropic,google,ollama}.ts` + `index.ts`
  (OpenAI-compat sert OpenAI/DeepSeek/Mistral) ; `models.ts` (filtre chat + tri récence
  + cache `config ai_models_cache_<p>` + fallback statique) ; `cost.ts` (`COST_MAP` par
  préfixe + fallback « inconnu ») ; `coach.ts` (`analyze`, `testConnection`).
- `AIProvider` étend la spec avec `listModels(key)` + `modelsEndpoint`.

**Cœur valeur — `src/lib/ai/context/postrace-context.ts`** : `buildPostRaceContext(sessionId)`
condense en ~600-1000 tokens : (1) résultat session (SQLite `session_detail.rs`),
(2) **setup `.svm` réel** lié (`get_setup_content` via `linked_session_id`), (3) **features**
télémétrie résumées (apex/freinage/deltas pneus — pas de dump brut), (4) référence alien
(ohne_speed). Sections manquantes **omises explicitement** (le system prompt interdit
d'inventer).

**Prompts — `src/lib/ai/prompts/{system,postrace}.ts`** : base FR/EN/ES/DE (spec §4) +
quick (300 tok) / full (1000 tok). Pas de JSON circuits (Phase 2 coupée).

**UI/store/i18n** : `stores/app.ts` (+8 props, clé via `ai_set_key`) ; carte « AI Coach »
dans `Config.tsx` (provider, clé masquée, **dropdown modèle dynamique + Rafraîchir**,
langue, max tokens, Test) ; bouton « Analyser » + panel dans `SessionDetail.tsx` ;
clés i18n dans les `.ts` (pas `.json`).

**Ordre** : 1) `ai.rs` → 2) provider OpenAI + `listModels` (valider sur clé réelle) →
3) autres providers → 4) **extracteur de contexte (valider sur vraie session avant tout
appel IA)** → 5) prompts + `analyze` → 6) UI/store/i18n.

**Hors Phase 1** : streaming SSE, mode Live + triggers + rate limiter (Ph.3), TTS coach
(Ph.4, trivial via `speak()`), comparaison tours / historique analyses (Ph.5), communauté.

---

## 6. Comment reprendre le travail

```bash
cd C:\tmp\__DEV__\_LMU_V3
npm install        # si node_modules absent
npm run dev        # mode web (http://localhost:5173)
npm run tauri:dev  # mode desktop (nécessite Rust + VS Build Tools)
```

1. Lire ce fichier `SUIVI.md` en entier.
2. Vérifier la dernière entrée du Journal de bord (section 8) → « Prochaine étape ».
3. Avant d'implémenter une page, **lire le PHP V1 correspondant** dans `OLDLMU_Stats_Viewer_095\htdocs\` et vérifier les règles de la section 3.

---

## 7. Notes / points ouverts

- ⏳ **Audit V3 (2026-11-23)** — [rapport et ordre de traitement](AUDIT-2026-11-23.md). ✅ Lot intégrité traité le 2026-11-23 (liens setup/session stables, dernier import valide conservé, verrou et revalidation disque de la purge, scan incomplet) ; ✅ Dépendances npm (communauté + application) et garde-fous de signature traités le 2026-11-23. ✅ Constats restants traités le même jour (crates Rust, multiclasse, valeurs du jeu, atelier, homonymes, modales, chargement, régie). Reste : validation dans l'app et en piste, mise à jour signée, restauration PostgreSQL, redéploiement du service communautaire. Les parcours en piste et l'auto-update signé restent à valider.

- ✅ **Ordre de la classe « LMP2 » seule (2026-12-02, trouvé par les tests)** : `classOrder("LMP2")` valait 99
  côté TS contre 3 côté Rust. **Aligné sur le Rust** (mainteneur : « Oui, aligner ») : LMP2 seule = 3. Sources : la
  LMP2 se classe après l'Hypercar et avant LMP3 / LMGT3 (WEC au Mans, ELMS). Les 224 XML du jeu n'ont aucune
  LMP2 « seule » (WEC 2023-2026 ou ELMS 2025) : filet de sécurité, sans effet visible aujourd'hui.
- ⏳ **Tests, lots 2 et 3 (2026-12-02)** : calculs TS de télémétrie et du coach, puis site (`esc()`, formats) et
  `/health`. Détail dans le journal du 2026-12-02.

- ⏳ **Libellé des classes (2026-10-21, reporté par le mainteneur)** : les XML du jeu écrivent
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
  1.0.10, ajouter le lien (menu et pied de page, `site.js`) et retirer le `noindex`. À voir aussi en roulant : bandeau « setup imposé » (page Live) et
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
- ⏳ **Fournisseurs IA gratuits (2026-10-21)** : vérifié dans `npm run tauri dev` (OVHcloud et Kilo sans clé, bascule OVHcloud → Kilo en vrai). Clés gratuites Groq / NVIDIA / Z.ai / Cohere / Hugging Face / Ollama Cloud non testées (seuls OVHcloud, Kilo et LLM7 ont répondu à un vrai appel sans clé). Les catalogues gratuits bougent vite (Kilo, LLM7) : revérifier les listes de repli à chaque version. OVHcloud sous charge : jusqu'à 28 s par réponse, plus de 2 min pour une question d'analyse avec Qwen3.8-27B (raisonnement long) → le pilote peut choisir `Mistral-Small-3.2-24B-Instruct-2506` ou `gpt-oss-120b` à la main (défaut gardé : le plus récent, décision du 2026-10-21).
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
  (sécurité, spotter) ; nouvelles alertes urgentes pré-synthétisées. Reste à **mesurer en
  jeu** (avec OBS en encodage CPU) ; piste suivante si insuffisant : `ort` avec 2 threads.
- ⏳ **Branche `feat/radio-parity` (2026-10-18)** : annonces de course, stands à la voix,
  son, diagnostic — fusionnée dans `main` depuis. Rien n'a roulé en jeu → `VALIDATION-EN-JEU.md` § 00. Points
  à vérifier en priorité : textes du centre de messages traduits ou non par le jeu ; zone
  « Rules » remplie en ligne ; libellés du menu des stands par classe ; CSP sur un build
  installé (`tauri.conf.json`, retour à `"csp": null` si une page casse).
- ⏳ **Voix par défaut IT / ES** (2026-10-15) : Serena et Sharvard sont nettement plus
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
  par circuit avec ses sources officielles ; affichage **tout ou rien** (compte détecté sur le tracé
  du jeu = compte officiel). Ajouter un circuit = source officielle numéro → nom, sinon numéros seuls,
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

### Évolution Coach IA — passer de « analyste » à « entraîneur » (2026-06-22)


#### P1 — Scores de mécaniques par virage (priorité haute)

Ajouter dans `lapMetrics.ts` / `CornerMetrics` :

- `brakeControlScore` (0-100) — régularité de la rampe de freinage (écart-type pente `brake[k+1]-brake[k]` de `brakeIdx` à `peakIdx`)
- `trailBrakingScore` (0-100) — intensité chevauchement frein↔volant entre `peakIdx` et `apexIdx` (actuellement on a juste le booléen `trail` lapMetrics.ts:124)
- `throttleApplicationScore` (0-100) — pente remise des gaz (normalisation de `throttle0to100Ms` déjà calculé lapMetrics.ts:154)
- `trackUsageScore` (0-100) — distance à la ligne médiane. **Nécessite canal `TrackEdge`** : vérifier s'il est exposé par la shared memory LMU. Fallback : `steerCorrections` comme proxy.
- Fusionner `apexSpeedDeltaVsBest` (déjà calculé par `theoreticalBest.ts:compareToBestApex`) dans le `CornerMetrics` pour l'affichage.

Ajouter ligne synthétique dans `summarizeLapMetrics` (lapMetrics.ts:303) pour alimenter le LLM.

**Effort** : ~150 lignes dans `lapMetrics.ts`, 0 nouveau fichier.

#### P2 — Heatmap scores sur trace télémétrie (priorité haute)

Dans `TelemetryView.tsx` : barre colorée par virage (rouge→jaune→vert selon score agrégé P1). Nouveau composant `CornerScoreBar` (~80 lignes), insertion sous graphe existant. Tooltip au hover : "T7 — brake ctrl 78, overlap 5%, throttle 82".

**Effort** : 1 composant + modif mineure `TelemetryView.tsx`.

#### P3 — Détection flags d'erreurs (priorité moyenne)

Générer ces flags dans `cornerMetrics()` :

| Flag | Condition | Icône |
|---|---|---|
| `early_brake` | `brakeIdx` démarre >50m avant point théorique (cf. `trackKnowledge.ts` / ApexPoints) | ⚠️ |
| `overlap` | `overlapPct > 10%` (cf. P1) | ⚠️ |
| `abs_burst` | `absEvents >= 2` (déjà calculé lapMetrics.ts:186) | 🛡️ |
| `tc_burst` | `tcEvents >= 2` (déjà calculé lapMetrics.ts:187) | 🛡️ |
| `understeer_mid` | `steerCorrections > 3` && vitesse apex faible vs best | 🔄 |
| `late_throttle` | `throttleReopenDist` > 30m après apex | ⏱️ |

Affichage : badges discrets dans la table de virages + transmis au LLM dans `summarizeLapMetrics`.

**Effort** : ~50 lignes de heuristiques + intégration UI.

#### P4 — Prompt coach structuré "entraîneur" (priorité moyenne)


```
## Mechanics breakdown (per-lap average scores)
- Brake control: 78/100 (weakest corner: T3, 42)
- Trail braking: detected on 6/12 corners (50%)
- Brake/throttle overlap: 3 occurrences (T3, T9, T12) ← mistake
- Finding brake points: within ±10m of reference on 10/12 corners
- Min corner speed: -3 km/h vs personal best on T7
- Throttle application: 82/100 (fast reopen)
- Track usage: N/A (no track-edge channel)
```

Réécrire `system.ts` pour posture entraîneur :
- 1 chose bien faite (encouragement ancré sur les données)
- 1 priorité d'amélioration (la plus impactante, avec métrique précise)
- 1 objectif chiffré pour la prochaine session (réaliste, basé sur best self)
- 1 drill suggéré (focus sur un seul point)
- Règle : **jamais plus de 3 conseils** par analyse.

**Effort** : ~30 lignes `summarizeLapMetrics` + ajustement `system.ts`.

#### P5 — Plan d'entraînement persistant (priorité haute, différenciant)


**Tables SQLite** (migration `records.rs`) :

```sql
CREATE TABLE training_plans (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  track TEXT NOT NULL,
  car TEXT NOT NULL,
  objectives TEXT NOT NULL,   -- JSON: TrainingObjective[]
  status TEXT NOT NULL,       -- 'active' | 'completed' | 'abandoned'
  updated_at INTEGER NOT NULL
);
CREATE TABLE training_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id TEXT NOT NULL,
  session_file TEXT NOT NULL,
  evaluated_at INTEGER NOT NULL,
  results TEXT NOT NULL,      -- JSON: results par objectif
  best_lap_ms INTEGER,
  FOREIGN KEY (plan_id) REFERENCES training_plans(id)
);
```

**Structure TypeScript** :
```typescript
interface TrainingObjective {
  type: "apex_speed" | "brake_point" | "no_overlap" | "trail_braking" | "throttle_reopen";
  cornerN?: number;        // virage précis ou null = tout le tour
  target: number;
  tolerance: number;
  rationale: string;       // "ton best est 102, tu vises 100 pour commencer"
}
interface TrainingPlan {
  id: string;
  createdAt: number;
  track: string;
  car: string;
  objectives: TrainingObjective[];
  status: "active" | "completed" | "abandoned";
}
```

**Source des objectifs** : déduits automatiquement des faiblesses détectées par P1 (scores mécaniques). Le coach IA propose 1-3 objectifs prioritaires dans son analyse, l'utilisateur valide via bouton "👍 Je prends cet objectif".

**Effort** : 1 migration + store Zustand `trainingPlan.ts` + enrichissement prompt système.

#### P6 — Boucle d'évaluation automatique session-par-session (priorité haute)

**Comportement** :
1. Ouverture nouvelle session télémétrie → détecter `TrainingPlan` actif pour combo track+car
2. Si oui → **évaluer automatiquement** les objectifs sur le meilleur tour
3. Afficher en haut de `TelemetryView` / `AICoachPanel` :
   - "🎯 Objectif T7 ≥ 100 km/h : **RÉUSSI** (101 km/h) ✅"
   - "🎯 Objectif 0 overlap T3 : **ÉCHEC** (2 occurrences) — on réessaie"
4. Mettre à jour le plan + persister dans `training_history`

**Hook** : branche sur l'ouverture de session existante dans `Telemetry.tsx`.
**Nouveau module** : `objective-evaluator.ts` — prend `LapMetrics` + `TrainingObjective[]` → résultats (succès/échec + marge).
**Nouveau composant** : `ObjectiveBanner` affiché en haut de `TelemetryView`.

**Effort** : ~150 lignes + 1 composant UI.

#### P7 — Mémoire & progression (priorité moyenne)

Le coach reçoit en contexte : "Sur les 5 dernières sessions sur ce combo, ton apex T7 est passé de 94 → 99 → 101 km/h. **Tu progresses sur T7** (+7 km/h en 5 sorties). Objectif suivant : stabiliser T3."

**Implémentation** :
- Contexte IA dédié `progress-context.ts` (agrège l'historique)
- Section "Progression" dans `Profile.tsx` ou route `/training` : courbe d'évolution des objectifs sur les N dernières sessions

**Effort** : ~150 lignes + 1 graphe.

#### P8 — Drills ciblés (priorité basse, différenciant)


- "Drill Trail Braking : 10 tours concentrés sur T3-T4. Ignore le chrono. But : garder 15% de frein jusqu'à l'apex."
- "Drill Trajectoire : 5 tours en rouvant tôt à l'apex de T9."

Affiché comme **briefing pré-session** dans `AICoachPanel`. Bouton "Suggère-moi un drill pour la prochaine session".

**Effort** : ~80 lignes (surtout textuel/prompt).

#### P9 — Calibration pédale frein (priorité très basse)


**Effort** : 1 modal + ~100 lignes.

#### Synthèse priorité entraînement

| # | Tâche | Effort | Gain coaching |
|---|---|---|---|
| P1 | Scores mécaniques | 150 lignes | Énorme |
| P2 | Heatmap virages | 80 lignes | Énorme |
| P3 | Flags d'erreurs | 50 lignes | Moyen |
| P4 | Prompt structuré | 30 lignes | Moyen |
| P5 | Plans d'entraînement | 250 lignes + migration | Énorme |
| P6 | Évaluation auto | 150 lignes + UI | Énorme (boucle magique) |
| P7 | Mémoire progression | 150 lignes | Moyen |
| P8 | Drills | 80 lignes | Faible mais différenciant |
| P9 | Calibration pédale | 100 lignes | Marginal |

**Recommandation séquence** :
- **Bloc analytique** : P1 → P4 → P2 → P3 (scores + affichage + prompt)
- **Bloc entraîneur** : P5 → P6 → P7 → P8 (objectifs + boucle + mémoire + drills)
- P9 uniquement si `BrakePressureRaw` est exposé.

**Décision ouverte** : mode unique entraîneur (avec analyse à la demande dans le chat) vs toggle analyste/entraîneur ? Recommandation : **mode unique entraîneur**, le LLM s'adapte si on lui dit "just analyse this lap".

### Critique design (2026-06-05) — tâches suggérées

> Issues de l'analyse `/design-critique`. Priorité : 🔴 haute · 🟡 moyenne · 🟢 basse.

**🔴 Priorité haute (accessibilité / dette structurelle)**
1. ✅ **FAIT (2026-06-05)** — Contraste orange primaire : blanc/`#FF4A0F` = 3.37:1 (échec AA) → token foncé à `#D93B00` (≈4.6:1). Cf. journal.
2. ✅ **FAIT (2026-06-05)** — Couleurs de classe unifiées : helper `classChartColor()` dans `staticData` (basé sur `CAR_CLASS_SOLID_COLORS`), copies inline `CLASS_COLORS` supprimées de Dashboard + Profile. Cf. journal.
3. ✅ **FAIT (2026-06-05)** — Plancher typographique : les 20 `text-[9px]` (8 fichiers) passés à `text-[10px]`. Cf. journal.

**🟡 Priorité moyenne (usabilité)**
4. ✅ **FAIT (2026-06-05)** — Zones cliquables des boutons d'action icône (Dashboard) : classe commune `ACTION_BTN` (24 px, `inline-flex h-6 w-6`). Cf. journal.
5. 🟠 **PARTIEL (2026-06-05)** — `title` → `Tooltip` (helper `Tip`) sur les **boutons d'action des tableaux** Dashboard + Sessions. Reste ~50 `title=` natifs ailleurs (16 fichiers) à migrer.
6. ✅ **FAIT (2026-06-05)** — Affordance « best lap » permanente (Dashboard + Sessions) : `underline` toujours visible + `cursor-pointer`.
7. ✅ **FAIT (2026-06-05)** — `focus-visible:ring-2 ring-ring` ajouté aux `<button>` natifs des cellules (Dashboard + Sessions : actions + best lap).

**🟡 Priorité moyenne (cohérence)**
8. 🟠 **PARTIEL (2026-06-05)** — Hex inline sortis de `SessionBadge` vers des tokens `--color-session-*`. Reste la migration large palette brute → tokens (~187 usages, change les teintes → décision design requise, différée). Cf. journal.
9. ✅ **FAIT (2026-06-05)** — Émojis du hero retirés (`🏆`/`🥇`/`▲`), icônes lucide conservées. ⚠️ Déroge à la fidélité V1 (choix utilisateur explicite).
10. ⏳ Redéfinir les paddings par défaut de `Card` — `p-6` (`card.tsx:43`) systématiquement écrasé par `p-2.5`/`p-3`. *(non retenu pour l'instant — risque de régression Onboarding/Config.)*
11. ✅ **FAIT (2026-06-05)** — Échelle typo via `@utility text-nano/micro/mini` (9/10/11 px) ; 138 `text-[Npx]` migrés. Cf. journal.

**🟢 Priorité basse (raffinement)**
12. ⏳ Hiérarchiser le hero du Dashboard — différencier 1-2 stats clés au lieu de 7 cartes de poids égal (`Dashboard.tsx:302`).
13. ⏳ Adoucir l'en-tête de groupe en thème clair — jaune-700 sur `bg-primary/30` un peu « boueux » (`Dashboard.tsx:608`).
14. ⏳ Gérer le tableau 18 colonnes sous ~1200 px — masquer Vmax/Version ou sélecteur de colonnes (`Dashboard.tsx:632`).

### Propositions classées par type (2026-06-06)

> Priorité : 🔴 critique · 🟡 moyen · 🟢 niche. Statut : ✅ fait · ⏳ en attente · 🟠 partiel.

---

#### T1. Architecture & dette technique

1. ⏳ Éclater `SessionDetail.tsx` (2743 lignes) en ~8 composants par onglet.
2. ⏳ Éclater `Live.tsx` (2308 lignes) : bandeau, standings, télémétrie, carte, voice callouts.
3. ⏳ Cible : aucun fichier route > 500 lignes.
4. ⏳ Mutualiser `CLASS_ORDER` (5 copies) via `staticData.ts`.
5. ⏳ Nettoyer 28 variables mutables module-level dans les libs (invisible React DevTools).
6. ⏳ Unifier les 3 `norm()` aux defaults incohérents ("fr", "en", "en").
7. ⏳ Retirer `raw-window-handle` (inutilisé) + `staticlib` de Cargo.toml.
8. ⏳ Remplacer `chrono` (3 usages) par du formatage manuel ou `time`.
9. ⏳ Uniformiser gestion d'erreur : `xml_parser` retourne `String` → `AppError`.
10. ⏳ Ajouter codes d'erreur structurés au frontend (pas juste texte).
11. ⏳ Logger/afficher les 8 `.catch(() => {})` silencieux du frontend.
12. ⏳ Remplacer `.ok()` / `.unwrap_or_default()` silencieux backend par du logging.
13. ⏳ Définir une CSP minimale (actuellement `null`).
14. ⏳ Remplacer base64 maison (`tts.rs` + `stt.rs`) par crate `base64`.
15. ⏳ Wrapper les modèles Vosk dans `OnceLock`/`Arc` au lieu de `Box::leak`.
16. ⏳ RAII pour les handles shared memory (`live.rs`).
17. ⏳ Factory Zustand : 10 setters identiques → `createSetter(key)`.
18. ⏳ `SELECT *` → nommer les colonnes (`session_detail.rs:233`).
19. ⏳ Lecture SQL par index → lecture par nom de colonne.
20. ⏳ N+1 `recompute_event_ids` → batch UPDATE ou table temporaire.
21. ⏳ SQL dynamique `format!` → builder ou constantes string.
22. ⏳ i18n : 14 strings FR codées dur `Profile.tsx` + 5 `ohne_speed.ts` TIER_LABELS + tooltip `Dashboard.tsx:814` + chaîne graphe tours.
23. ✅ **FAIT (2026-06-21)** — `alert()`/`prompt()`/`confirm()` natifs de `Setups.tsx` + `SetupDetail.tsx` (13) → store `stores/dialogs.ts` (toasts + `confirmDialog`/`promptDialog` promesses) rendu par `DialogHost.tsx`. i18n `config.confirm`/`cancel` réutilisés.
24. ⏳ `window.location.reload()` après suppression setup → invalidation state.
25. ⏳ Extraire 3 patterns dupliqués VoiceMessagesModal/SpotterCommandsModal (escape, CAP, draft).

---

#### T2. Tests

26. ⏳ Tests unitaires parser XML (sans chemin local hardcodé).
27. ⏳ Tests parser SVM.
28. ⏳ Tests agrégats (best_lap, optimal, progression).
29. ⏳ Refaire `smoke_index_real_data` sans `D:\SteamLibrary\…`.
30. ⏳ Tests utilitaires frontend (`formatTime`, `classChartColor`, `computeFuelToFinish`).
31. ⏳ Tests hooks critiques (`useVoiceCallouts`, `useSpotter`).

---

#### T3. Accessibilité (WCAG AA)

32. ⏳ Lignes tableau cliquables : `tabIndex={0}`, `role="button"/"link"`, `onKeyDown` (`Sessions.tsx:665`, `Dashboard.tsx:598`).
33. ⏳ Cellules filtrables focusables + `:focus-visible` (`Sessions.tsx:699-753`).
34. ⏳ Groupes pliables Dashboard → `aria-expanded`.
35. ⏳ Skip-to-content dans `App.tsx`.
36. ⏳ `aria-label` sur `<nav>`, pagination, spinners (5 occurrences).
37. ⏳ `aria-sort` sur `SortHeader` (`table.tsx`).
38. ⏳ `aria-expanded` / `aria-controls` sur boutons pliables Config + Dashboard.
39. ⏳ `role="dialog"`, `aria-modal`, focus trap sur modale confirmation Config.
40. ⏳ `role="tablist"` / `role="tab"` / `aria-selected` sur onglets Live, Setups.
41. ⏳ `role="radiogroup"` sur segmented controls Config (thème, PTT).
42. ⏳ Labels associés aux `<select>` et `<input range>` Config (6 champs).
43. ⏳ `aria-current="page"` sur pagination active.
44. ⏳ Vérifier ratio contraste `muted-foreground` / `yellow-300` / `amber-400/70` / `text-pink-400`.
45. ⏳ Ajouter `@media (prefers-reduced-motion: reduce)` pour `pulse-glow`, `flag-blink`.
46. ⏳ Compléter scrollbar CSS avec `scrollbar-width` / `scrollbar-color` (Firefox).
47. ⏳ `aria-label` + `role="img"` sur tous les Recharts + carte SVG Live.

---

#### T4. Design & UI

48. ⏳ Supprimer hex inline (`#f87171`, `#d946ef`…) → tokens CSS.
49. ⏳ Trancher `--color-success` vs `text-emerald-500` → un seul système.
50. ⏳ Supprimer émojis hero (`🏆`/`🥇`/`▲`) → icônes lucide (`Dashboard.tsx:215-237`).
51. ⏳ Redéfinir padding par défaut `Card` (`p-6` écrasé partout → `p-3`).
52. ⏳ Échelle typographique : `--text-micro: 10px`, `--text-xs: 11px` vs magic numbers.
53. ⏳ Unifier paddings tableaux (3 niveaux : `p-3` défaut, `px-1` forcé, `px-2 py-1` inline) → variant `dense`.
54. ⏳ Hiérarchiser hero Dashboard : 2 stats clés + 5 secondaires (au lieu de 7 égales).
55. ⏳ Adoucir en-tête groupe thème clair (jaune-700 sur `bg-primary/30`).
56. ⏳ Vérifier couleurs hardcodées non-adaptatives (`podiumColor`, `text-pink-400`).
57. ⏳ Tableau 18 colonnes sous 1200px → masquer colonnes ou sélecteur.
58. ⏳ Hamburger menu Header sous 768px.
59. ⏳ Dashboard : vue condensée sous 1200px (masquer Vmax/Version).
60. ⏳ Sessions : vue condensée sous 1024px.
61. ⏳ SessionDetail : 9 colonnes métriques → empiler sous `lg`.
62. ⏳ Page Live : minimum de flexibilité sous 1024px.
63. ✅ **FAIT (2026-06-21)** — Route 404 catch-all dans `App.tsx` (`NotFound.tsx` + `<Route path="*">`).

---

#### T5. Performance

64. ⏳ `Mutex<Connection>` → `RwLock` ou connexion par thread (lectures simultanées).
65. ⏳ Polling live 50ms fixe → adaptatif (lent en menus, 50ms en course).
66. ⏳ `Vec::remove(0)` → `VecDeque` (`live.rs:855`).
67. ⏳ `build_lap` : 13 clones d'attributs → extraction unique.
68. ⏳ Désérialisation JSON complète dans `list_setups` juste pour `vehicle_class` → parser léger.
69. ⏳ Lazy loading routes lourdes via `React.lazy` (SessionDetail, Live, Setups).
70. ⏳ Mémoïser filtres calculés Dashboard/Sessions.

---

#### T6. Robustesse

71. ⏳ Timeout sur `piper.exe` (TTS) → éviter gel si crash.
72. ⏳ Nettoyage fichiers WAV temporaires Piper (pas de cleanup si crash).
73. ⏳ Logging structuré backend (crate `tracing`) — actuellement zéro logs.
74. ⏳ Migrations DB avec vérification d'erreur (pas `let _ =`).
75. ⏳ Toast/feedback après actions CRUD (Setups suppression, liaison).
76. ✅ **FAIT (2026-06-21)** — Error boundary React (`ErrorBoundary.tsx`) autour des `<Routes>` → plus d'écran blanc, Header/Footer préservés.
77. ⏳ Retry fetch ohne_speed avec backoff (actuellement un seul essai).

---

#### T7. Télémétrie & analyse de données

> Lecture des données haute fréquence (fichiers `.bt` et `.duckdb`), visualisation, comparaison.

> **📊 Statut réel (mise au propre 2026-07-03) : T7 ≈ 70 % FAIT.** Le lecteur DuckDB, la
> comparaison de tours + delta, l'analyse assistée, les focus zones, la segmentation de
> piste, les points de freinage et le replay 2D sont livrés ; l'AI Coach + le **coach par
> virage P0→P5** (métriques/virage, diagnostics, heatmap des pertes P5.1, inputs/virage P5.2)
> ont massivement étendu l'analyse. **Restant réel** : export MoTeC `.ld` (#80), rapport PDF
> (#89), comparaison données pros (#91), ghost 3D (#81 reste). #78 (`.bt` binaire) = sans
> objet (on lit le `.duckdb`).

78. ❌ **Télémétrie par canaux `.bt`** — **sans objet** : LMU écrit nativement en `.duckdb`, lu directement (pas de parsing binaire `.bt` requis). Remplacé par #79.
80. ⏳ 🟡 **Export MoTeC .ld** — Convertir la télémétrie LMU au format MoTeC i2 (forte demande communauté). Source : alelosbrigia.
82. ✅ **Comparaison de laps avec delta overlay** — fait (T7.4, 2026-06-07) : 2 tours superposés (réf. en pointillés) + graphe de delta style MoTeC, axe distance. Source : underlines.
83. ⏳ 🟡 **Axe distance** — Afficher la télémétrie par distance sur le tour plutôt que par temps. Source : underlines.
84. 🟠 **Segmentation automatique de piste** — ✅ base faite (2026-06-08, virages depuis brake+vitesse). — Détecter virages et lignes droites depuis les données de steering. Source : underlines.

---

#### T8. Cartes & visualisation circuit


---

#### T9. Statistiques & métriques calculées


---

#### T10. Pneus & motorisation live

> Données temps réel depuis la shared memory (déjà lues partiellement par le backend Rust).

119. ⏳ 🟢 **Température carcasse pneu** — `mTireCarcassTemperature` + `mTireInnerLayerTemperature[3]`. Source : pyLMUSharedMemory.
120. ⏳ 🟢 **Température pneus 3 points (post-session)** — `mTemperature[3]` par roue dans les fichiers XML. Source : pyLMUSharedMemory.
121. ⏳ 🟡 **Virtual Energy fraction live** — `mVirtualEnergy` pas encore affiché dans le Live. Source : pyLMUSharedMemory.
122. ⏳ 🟡 **State of Charge (SoC) live** — `mStateOfCharge` pour Hypercar hybrides. Source : pyLMUSharedMemory.
123. ⏳ 🟢 **Electric Boost Motor state** — 0=indispo, 1=inactif, 2=propulsion, 3=régénération. Source : pyLMUSharedMemory.
125. ⏳ 🟢 **Track Limits Steps live** — `mTrackLimitsSteps` + `mTrackLimitsStepsPerPenalty/Point`. Source : pyLMUSharedMemory.
126. ⏳ 🟡 **Température moteur live** — Eau + huile depuis la shared memory. Source : goLMUSharedMemory.
127. ⏳ 🟢 **Surface type par roue live** — `mSurfaceType` (sec/mouillé/herbe/terre/gravier/kerb). Source : pyLMUSharedMemory.
128. ⏳ 🟢 **Grip fraction par roue live** — `mGripFract` (0.0-1.0), adhérence temps réel. Source : pyLMUSharedMemory.
129. ⏳ 🟢 **Force feedback torque** — `mSteeringShaftTorque` + `FFBTorque`. Source : pyLMUSharedMemory.
130. ⏳ 🟢 **Ride height avant/arrière** — `mFrontRideHeight` / `mRearRideHeight`. Source : pyLMUSharedMemory.
131. ⏳ 🟢 **Downforce avant/arrière + drag** — `mFrontDownforce` / `mRearDownforce` / `mDrag`. Source : pyLMUSharedMemory.
132. ⏳ 🟢 **3rd spring deflection** — `mFront3rdDeflection` / `mRear3rdDeflection`. Source : pyLMUSharedMemory.
136. ⏳ 🟢 **Tire compound type enum live** — `mCompoundType` + `mOptimalTemp`. Source : pyLMUSharedMemory.

---

#### T11. Stratégie & planification course


---

#### T12. Stewarding & incidents


---

#### T13. Spotter & race engineer avancé

> Extensions du système TTS/spotter existant.

> **📊 Statut réel (mise au propre 2026-07-03) : surtout À FAIRE.** Le spotter actuel répond
> déjà (statut/écart/carburant/pneus/position/rythme/restant/météo/répète/mute) et le coach
> couvre le per-corner + lift&coast + risque. **Déjà couvert dans T13** : variantes anti-
> répétition (#155, via phrasebank P4.3 + perso `voiceMessages`), fuel-to-end (#157, partiel
> `strategy.ts`), corner naming (#160, partiel). **Le reste = vrai travail neuf** (attack/
> defend, multiclasse, prédictions stands, benchmark arrêt, compounds…). **✅ FAIT
> (2026-07-03)** : #151 **prédiction position sortie stands** (commande vocale « Stand »).

148. ✅ **Analyse attack/defend** — **fait (2026-07-03)** : commande vocale « Rival » → `sectorEdge` compare tes secteurs au rival le plus proche → « plus fort au secteur 1, plus faible au secteur 3 ». (Par secteur, pas par virage — pas de télémétrie rival.) Source : CrewChiefV4.
149. ✅ **Messages multiclasse spécifiques** — **fait (2026-07-03)** : `classRelation` dans la commande « Rival » → « dans ta classe » vs « classe plus rapide, laisse passer » / « plus lente ». Source : CrewChiefV4.
150. ✅ **Silence dans les virages/zones de freinage** — **fait (2026-07-03)** : `inCriticalZone` (frein > 0,5 ou braquage > 0,4) ; les callouts **non-critiques** de `useVoiceCallouts` sont différés (rejoués à la sortie de zone, péremption 4 s), la sécurité (`critical`) passe toujours. Source : CrewChiefV4.
151. ✅ **Prediction position sortie stands** — **fait (2026-07-03)** : commande vocale « Stand » → `predictPitExit` (les voitures du même tour, à moins de `pitLossSeconds` derrière, passent devant) → « Si tu rentres maintenant, tu ressors P8 ». Perte au stand configurable (Config → Spotter). Source : CrewChiefV4.
152. ✅ **Benchmark temps d'arrêt** — **fait (2026-07-03)** : `PitLossTracker` mesure auto la perte (S3 in-lap + S1 out-lap − meilleurs secteurs), sauvegardée par combo (`pit_loss_map`) et injectée dans `pitLossSeconds` → affine #151. Hook `usePitLoss` (App). Source : CrewChiefV4.
153. ⏳ 🟡 **Comparaison de compounds pneumatiques** — "Les tendres sont 0.8s plus rapides que les durs". Source : CrewChiefV4.
154. ⏳ 🟡 **Alerte "leader s'arrête" / "adversaire sort des stands"** — Info stratégique endurance. Source : CrewChiefV4.
155. ✅ **Variantes de messages (anti-répétition)** — **fait** : banque de phrases LLM à slots (P4.3) + personnalisation `voiceMessages` (rotation des variantes). Source : CrewChiefV4.
156. ⏳ 🟢 **Prediction changement météo** — "La pluie devrait arriver dans ~10 min". Source : CrewChiefV4.
157. ✅ **"Fuel to end" avec réserve configurable** — **fait (2026-07-03)** : `fuelToEnd(strategy, reserveLaps)` + commande vocale « Carburant » enrichie (« il te faut X litres de plus » / « assez, marge N tours ») ; réserve réglable (`fuelReserveLaps`, Config → Spotter). Source : CrewChiefV4.
158. ⏳ 🟡 **Suivi arrêts obligatoires adversaires** — Savoir qui a arrêté et qui doit encore arrêter. Source : CrewChiefV4.
159. ⏳ 🟢 **Compte à rebours emplacement stand** — "5-4-3-2-1" avant l'emplacement. Source : CrewChiefV4.
160. 🟠 **Corner name calling** — base : le coach par virage nomme déjà les virages par n° + noms ApexPoints. Reste : l'associer aux **incidents** ("Incident dans le virage 1"). Source : CrewChiefV4.
161. ✅ **Vérification/installation auto du plugin shared memory** — **fait (2026-07-03)** : commande Rust `install_plugin` (copie le DLL bundlé dans `<lmu>/Plugins/`) + bouton « Installer automatiquement » dans le guide plugin (`Live.tsx`), **après confirmation explicite** (écriture dans le dossier du jeu). Repli sur le guide manuel. Source : CrewChiefV4.

---

#### T14. Overlays in-game

> Widgets affichés par-dessus le jeu (always-on-top, click-through).

> **📊 Statut réel (mise au propre 2026-07-03) : base FAITE (Phase 9), reste 🔒 FIGÉ.** La
> **Phase 9** a déjà livré : fenêtre transparente always-on-top (#164), **click-through** (#163),
> drag-to-position + persistance, et **9 des 16 widgets** (#162). ⚠️ **Décision 2026-07-03 :
> ci-dessous n'est PAS prévue** (7 widgets de plus, radar #167, ahead telemetry #168, ping #169,
> standings enrichi #166, delta transparent #165, combi SHM+REST #170). À ignorer pour la V1.0.

170. ⏳ 🟢 **Combinaison Shared Memory + REST API** — Utiliser les deux sources pour des données plus fiables. Source : InFeRNoGC.

---

#### T15. Social & communauté

175. ⏳ 🟢 **Export / import setups JSON communautaire** — Partage léger sans infrastructure cloud. Source : interne.

---

#### T16. Outils & intégrations

180. ⏳ 🟢 **Chemin plugins folder auto** — `mPluginsFolder` dans `LMUPathData` → détection auto du bon emplacement du DLL. Source : pyLMUSharedMemory.

---

### 

> Classement par menace/opportunité pour LMU Stats Viewer V3.


| Projet | Type | Modèle | Points forts | URL |
|--------|------|--------|-------------|-----|

**🟡 Compléments / Menace partielle**

| Projet | Type | Points forts | URL |
|--------|------|-------------|-----|
| **CrewChiefV4** | Open source (C#) | Spotter/race engineer avancé, milliers de samples voix, multiclasse, fuel/tire/damage | https://github.com/mrbelowski/CrewChiefV4 |

**🟢 Inspirations secondaires**

| Projet | Points forts | URL |
|--------|-------------|-----|

---

> **Priorisation par catégorie** : T1+T6 🔴 fondations → T7+T8+T14 🔴 différenciation → T9+T10+T13 🟡 valeur ajoutée → T3+T4+T5 🟡 qualité → T11+T12+T15+T16 🟢 niche.

- ⏳ **Annonce du studio sur les agrégateurs de données (signalée le 2026-11-05)** : limitation de débit et bannissement d'IP côté RaceControl. L'app n'appelle pas ce backend (cf. journal du jour). Non vérifié : que les routes locales `127.0.0.1:6397` ne le sollicitent pas elles-mêmes (capture réseau, jeu lancé). Garde-fou : ne jamais ajouter d'appel direct au backend, de lecture SR/DR ni d'usage du token de jeu.

---

## 8. Journal de bord

> Format : `### YYYY-MM-DD — Titre` puis ✅ fait / ⏳ en attente / ❌ bloqué / 📋 prochaine étape.

### 2026-12-05 — Page Coach : bilan complet, référence communauté, page plus large

- ✅ **Bilan complet** : `CoachPanel.presets` (type `CoachPreset` : libellé, consigne, budget, `extraContext`) affiche une tuile par analyse préréglée. Sur la page Coach : `generalReportPrompt` (`ai/prompts/general.ts`, 5 langues, 3000 jetons) et `allTracksSummaryText` (bilan par voiture des 20 circuits les plus roulés, marqués dans `sent`).
- ✅ **Référence communauté hors séance** : `communityReferenceFor` (extrait de `buildCommunityReferenceText`, qui y délègue) prend un combo et un meilleur tour. `trackSummariesForQuestion` y ajoute, pour chaque circuit cité, jusqu'à 3 combos (`communityCombos` : meilleur record par tracé × classe, limité à la voiture citée si la question en nomme une). Corrige « temps de la communauté non fourni » sur « mon temps en BMW à Spa par rapport à la communauté ».
- ✅ Page Coach élargie (`max-w-7xl`).
- ✅ **Classe inconnue** (retour utilisateur : « GT2 » répondu avec la GTE) : `unknownClassNote` compare les classes citées (`CLASS_TOKEN`, clé `classKey` : LMGT3 ≈ GT3, Hypercar ≈ Hyper, LMP2 ELMS ≈ LMP2) aux classes des records ; si inconnue, consigne de le dire et de proposer les classes existantes. Ajoutée au contexte initial et aux questions de suivi (`followUpGeneralContext`). En-tête du contexte général : liste des classes + règle « ne jamais substituer ».
- ✅ **Nouvelle discussion** : bouton dans la barre du fil de `CoachPanel` (partout), vide le fil et son cache ; la question suivante renvoie tout le contexte.
- ✅ **Comparer à la communauté** (2ᵉ tuile, demande utilisateur) : `communityCompareText` joint la référence communautaire des 8 combos les plus roulés (`mostDrivenCombos` : séances cumulées par circuit × tracé × classe, meilleur record de chacun) ; consigne `communityComparePrompt` (5 langues, 2000 jetons). Serveur muet → une ligne « indisponible », le modèle ne doit rien inventer.
- ✅ **Drapeaux et lien communauté** dans les réponses : `addTrackMention` (mots-clés `mentionKeywords` : guide de freinage + mots distinctifs + nom complet) déclare les circuits du contexte ; `splitAnswer` découpe la réponse en texte / temps lié / circuit (`TrackMentionChip` : drapeau, lien si la référence communautaire du combo a été envoyée). Le meilleur temps de la communauté est écrit dans la référence (`community best …`) et lié par `addHrefLink` à `/classement?tab=position&combo=circuit|tracé|classe` ; la page Classements applique les filtres du combo, l'ouvre, puis retire `combo` de l'URL.
- ✅ **Demande de setup hors séance** (retour utilisateur : le coach refusait faute de .svm, « il faut partir de la config de base ») : `setupRequestText` reconnaît la demande (`isSetupQuestion`), choisit le setup de départ (`pickBaseSetup` : voiture citée ou seule du garage ; circuit cité ou déjà évoqué dans le fil ; meilleur tour lié puis plus récent ; sinon le plus récent ailleurs) et joint son résumé `.svm` avec la consigne « écarts depuis cette base, 6 au plus, jamais de refus ». Sans setup enregistré : partir du setup par défaut du jeu, en crans/clics relatifs (l'app ne lit pas les valeurs par défaut du jeu).
- ✅ **Modèle Ollama chargé partout** (demande utilisateur, « pour éviter les erreurs ») : `ensureOllamaModel` (coach.ts) vérifie `/api/ps` avant chaque `chatOnce`/`streamOnce` (au plus une fois par minute et par modèle, chargements simultanés fusionnés) et charge le modèle s'il ne l'est pas : couvre coach, ingénieur radio, audit et comparaison de setups, test de connexion. Bandeau partagé `OllamaModelBanner` dans `SetupAuditPanel` et `SetupCompareAiPanel` (CoachPanel garde le sien).
- ✅ **Listes** : prompt système, format « 3 éléments ou plus : liste à puces » (5 langues). FR raccourci ailleurs pour rester sous 6500 caractères (test « prompt compact »).
- ✅ **Dictée au volant** (demande utilisateur : « dicter ses messages sur le coach, pour parler au volant ») : registre `lib/coachDictation.ts` ; `CoachPanel` s'inscrit tant que son fil est affiché (page Coach `inline`, ou fenêtre ouverte) et accepte `ask(override)`. Dans `useCoachVoice`, une prise de parole PTT (touche, volant, mot déclencheur) part au coach affiché **si aucune séance n'est en cours** (`live.getData()` sans `connected`/`session`) ; sinon l'ingénieur radio, comme avant. Réponse en cours : la question attend dans le champ.
- ✅ **Voitures de la communauté** : `isCommunityCarQuestion` + `communityCarsText` joignent l'index `cars` du serveur (fréquentation = pilotes cumulés sur les tracés, rythme en % de la plus rapide, rang) pour les classes citées ou celles du pilote. `normalizeSpokenClasses` : « GT trois », « LMP deux » dictés → GT3, LMP2.
- ✅ **Graphiques** : bloc ```chart``` (JSON bar/line, labels, 4 séries, unité `lap` = m:ss.mmm) écrit par le modèle, retiré du texte par `splitCharts` (`lib/ai/coachCharts.ts`) **avant** `splitObjectives` (sinon son ``` masquait le bloc des objectifs), dessiné par `CoachChart` (recharts) sous la réponse. Consigne `COACH_CHART_HINT` dans l'en-tête du contexte de la page Coach seulement (prompt système plein).
- ✅ **Classement communautaire et OhneSpeed** : `trackLeaderboardText` (questions « qui est le plus rapide… », `LEADER_ASK`) joint les 10 premiers des combos du circuit cité (liste `combos` du serveur, donc même sans tour du pilote), classe citée ou toutes (3 combos au plus), temps liés au classement, plus les paliers OhneSpeed (`ohneSpeedText`, si « Afficher OhneSpeed » est actif). Les références par record (circuit cité, « Comparer à la communauté ») ajoutent le niveau OhneSpeed du record. En-tête : sans ces données, proposer la question ou la page Classements, ne pas demander de rouler.
- ⏸ Non commités (dépendent des cartes copiées) : badges de classe dans les réponses (`TOKEN_RE` groupe 5 → `ClassBadge`), loader compact et ligne « sources » masquée en mode inline. Diff dans le dossier de notes (`coach-cards-colors.diff`).

### 2026-12-05 — Page Coach : réponses dans la page

- ✅ Demande utilisateur : sur la page Coach, le fil s'affiche dans la carte, sans ouvrir de fenêtre. Nouveau prop `CoachPanel.inline`. La barre d'outils (arrêt, lecture auto, écouter, copier, épingler) et le fil sont extraits en constantes `toolbar` et `threadBody`, partagées par la fenêtre et la carte. En mode inline, pas de bouton « Voir l'analyse » ni de fenêtre.
- ✅ Contexte général : une salutation reçoit une réponse courte et amicale au lieu du rappel « je ne réponds qu'au sim racing ».
- 📋 Prochaine étape : décider d'une option « analyse approfondie » sur la page Coach (bilan de tous les circuits, budget plus grand).

### 2026-12-05 — Page Coach hors séance, modèle Ollama chargé, réponse coupée invisible

- ✅ **Page `/coach`** (`routes/Coach.tsx`, menu entre Télémétrie et Stratégie, visible seulement si le Coach IA est activé) : on parle au coach sans séance ni jeu lancé.
  - Contexte (`ai/context/general-context.ts`) : défaut récurrent, style déclaré, digest des records de tous les combos, 25 dernières séances, et bilan complet par voiture des circuits **cités dans la question**.
  - `tracksInQuestion` reconnaît les circuits par les mots-clés du guide de freinage (`trackKeywords` : Le Mans → Sarthe, Imola, Portimão…) ou par un mot distinctif du nom, comparé sur 6 lettres (Barcelone ≈ Barcelona).
  - Questions de suivi : nouveau prop `CoachPanel.followUpContext`, qui joint le bilan des circuits nouvellement cités sans renvoyer ceux déjà envoyés.
  - `CoachPanel` reçoit aussi `modes={false}` (pas de tuiles d'analyse de séance) et `title`.
- ✅ **Ollama, modèle en mémoire** : `GET /api/ps` (`ollamaIsLoaded`), revérifié toutes les 30 s et après chaque réponse. Si le modèle n'est pas chargé, un bandeau propose « Charger maintenant » (`POST /api/generate` sans prompt, `keep_alive` 10 min), et la pastille du modèle passe au bleu. Le contrôle est dans `CoachPanel`, donc valable sur toutes les pages du coach.
- 🐛 **Réponse coupée invisible** (« Mes freinages sont bons ? », gemma4:12b) : le journal Ollama montrait 1 624 jetons générés, soit tout le budget (600 + 1 024), et pourtant rien ne s'affichait. Cause probable : `splitObjectives` masque tout ce qui suit un bloc ```` ```json ```` non refermé. Désormais, si rien n'est lisible hors d'un bloc JSON, le texte brut s'affiche, et un `console.warn` donne le début et la fin d'une réponse coupée. La cause exacte (boucle du modèle ?) reste à confirmer avec ce journal.
- ✅ Menu : Stratégie déplacée juste avant Config (demande utilisateur).
- 📋 Prochaine étape : essayer la page Coach (Monza, Le Mans, Imola), le bandeau de chargement, et relire le `console.warn` si une réponse est de nouveau coupée.

### 2026-12-05 — Coach : meilleur tour du bilan cliquable, bilan aussi en live

- ✅ `get_track_car_summary` renvoie `best_session_id`, la séance du meilleur tour par voiture, obtenue par une sous-requête (BMW 1:53.760 → séance 821 sur la base de test). `trackCarSummaryText(rows, car, links)` en fait un lien.
- ✅ Coach live (texte et ingénieur vocal) : sur une question d'historique, `buildLiveCoachContext` ajoute le bilan du circuit en cours (`liveTrackSummary`), avec le nom du tracé live ramené au circuit via les records.
- 📋 Prochaine étape : essayer une question d'historique en post-course, en télémétrie et à la radio.

### 2026-12-05 — Coach : bilan du circuit calculé en SQL, sans limite

- ✅ Le plafond de 1 000 séances lues par pages ne tenait pas pour des joueurs qui en ont des milliers. Nouvelle commande Rust `get_track_car_summary(track, exclude_session_id)` dans `records.rs` : un seul `GROUP BY unique_car_name` donne séances, courses classées, période, meilleur tour, place moyenne et meilleure place en classe, podiums et victoires. Il n'y a plus aucune limite, et le transfert reste d'une ligne par voiture (28 ms sur la base de test à Monza).
- `trackCarSummaryText(rows, currentCar)` met ces lignes en forme. Il remplace le bloc des records par voiture dans `buildTrackHistoryText`, qui ne sert plus que de repli si la commande échoue. La liste des 12 dernières séances en autres voitures est lue sur une page de 200.
- 📋 Prochaine étape : redémarrage du backend (rebuild Rust par `tauri dev`), puis reposer la question à Monza.

### 2026-12-05 — Coach : bilan de toutes les séances du circuit

- ✅ Les 12 dernières séances seules ne suffisaient pas à un gros joueur. `trackCarSummaryText` résume donc **toutes** les séances du circuit, une ligne par voiture : nombre de séances et de courses, période, meilleur tour, place moyenne et meilleure place en classe en course, podiums. La taille dépend du nombre de voitures, pas du nombre de séances. La liste détaillée des 12 dernières séances en autres voitures reste en dessous. Lecture par pages de 200, jusqu'à 1 000 séances par circuit.
- 🐛 `get_sessions_list` n'accepte que 15, 25, 50, 100 ou 200 lignes par page ; toute autre valeur retombe à 25. La valeur 22 de l'entrée précédente était silencieusement ignorée.
- ✅ Test « gros joueur » (300 séances) dans `feedback.suite`.
- 📋 Prochaine étape : reposer la question à Monza et voir si le coach s'appuie sur ce bilan.

### 2026-12-05 — Coach : sessions du circuit en autres voitures dans l'historique

- 🔎 **Constat** : à « fais-moi un rapport de cette course par rapport à mes autres courses ici » (Monza, qualif Oreca 07), le coach n'a rien comparé. L'historique envoyé ne contenait qu'une autre séance Oreca (la course du même jour) et un record par voiture GT3, alors que la base compte une quarantaine de séances à Monza.
- ✅ `driver-history-context.ts` : `trackSessionsText`, qui donne les 12 dernières séances du circuit avec d'autres voitures (date, type, voiture, classe, meilleur tour, place en classe), avec le rappel que les temps d'une autre classe ne se comparent pas. Les données viennent de `queries.getSessionsList({track}, "Date")`. La fonction est ajoutée à `buildTrackHistoryText` (post-course et télémétrie), et les temps cités deviennent des liens. Test dans `feedback.suite`.
- ⏳ **Non commité, à reprendre dans la copie principale** : coloration des réponses libres et de l'analyse rapide, ajoutée aux cartes non commitées (`AICoachPanel.tsx`). Elle met en couleur les écarts, secteurs, virages et vitesses, colore les puces selon leur libellé et place les réponses libres dans une carte. `SetupCompareAiPanel` utilise `CoachMarkdown`. Le patch est dans le dossier de notes partagé.
- 📋 Prochaine étape : réessayer la question à Monza et voir si le coach compare bien, puis reporter le patch des couleurs dans la copie principale avec les cartes.

### 2026-12-05 — `tsc --noEmit -p .` ne vérifie rien

- ⚠️ **Découverte** : `tsconfig.json` a `"files": []` et ne fait que renvoyer vers `tsconfig.app.json` / `tsconfig.node.json`. `npx tsc --noEmit -p .` ne contrôle donc **aucun fichier** et sort toujours à 0 (constaté : un import vers un fichier absent passait). Contrôle réel : `npx tsc --noEmit -p tsconfig.app.json` et `-p tsconfig.node.json` (ou `npx tsc -b`, utilisé par l'audit du 2026-12-04).
- ✅ Recontrôlé avec la bonne commande : les commits du jour sur `claude/peaceful-mendel-75a193` (numérotation des virages, setup du coach télémétrie, œil Télémétrie, Ollama sans réflexion, option de réflexion) n'ont **aucune** erreur de type.
- 📋 **Prochaine étape** : corriger les consignes et scripts qui citent `tsc --noEmit -p .` (dont les briefs de sessions) pour qu'ils citent `tsconfig.app.json` ou `tsc -b`.

### 2026-12-05 — Ollama : option « Laisser réfléchir le modèle »

**Demande** (Cris) : garder la possibilité de la réflexion en local, désactivée par défaut.

- ✅ **Mesure préalable** (même question « mes freinages sont bons ? », gemma4:12b) : réflexion avec budget large → 2 642 jetons, 17 s, réponse courte avec la même erreur de lecture qu'en direct ; un essai à 4 024 jetons était coupé. Pas de gain mesuré sur un 12B, d'où le défaut désactivé.
- ✅ Config `ai_ollama_think` (« 1 »/« 0 »), store `aiOllamaThink` / `setAIOllamaThink`, posé dans le fournisseur par `setOllamaThink` (même schéma que le port).
- ✅ `providers/ollama.ts` : option active → champ `think` **omis** (pas `true`, refusé par les modèles sans réflexion), marge `OLLAMA_THINK_HEADROOM` 6 144 jetons, fenêtre `OLLAMA_NUM_CTX_THINK` 24 576 pour **tous** les appels (pas de rechargement du modèle) ; réponses ≤ 300 jetons (radio) toujours sans réflexion.
- ✅ Interrupteur dans la fenêtre de la carte Ollama (Config → Coach IA), enregistré avec le bouton, textes 5 langues. Tests `postrace.suite` ; `tsc` propre, `npm test` 9 240/9 240. Changelog 1.0.11 (improved).
- ⏳ Non mesuré : l'effet sur une analyse post-course complète avec un gros modèle local, et la mémoire GPU prise par la fenêtre de 24 576 jetons.
- ⚠️ Les cartes colorées du coach (journal du 2026-12-04) ne sont pas commitées : elles n'existent que dans la copie de travail principale, d'où leur absence dans l'app lancée depuis ce worktree.
- 📋 **Prochaine étape** : essayer l'option avec un modèle local plus grand ; commiter les cartes colorées du coach dans la copie principale.

### 2026-12-05 — Coach IA local (Ollama) : réponse vide sur une question libre

**Constat** (Cris, essai en local, Ollama `gemma4:12b`) : « mes freinages sont bons ? » → « Réponse incomplète : le fournisseur l'a interrompue », sans aucun texte.

- ✅ **Cause mesurée** (sonde hors app, même corps de requête, contexte télémétrie Spa ≈ 5 600 jetons) : la question libre a 600 jetons + 1 024 de marge (`num_predict` 1 624) ; `gemma4:12b` les passe tous à réfléchir → `done_reason: length`, contenu vide. Avec 4 024 jetons : toujours coupé, deux lignes, 24 s. Sans réflexion (`think: false`) : réponse complète, 4 à 14 s.
- ✅ `providers/ollama.ts` : `think: false` sur tous les appels (avant : seulement ≤ 300 jetons). Accepté sans erreur par qwen3.5, gemma4, gpt-oss (qui réfléchit un peu quand même). Test dans `postrace.suite`.
- ✅ `AICoachPanel.tsx` : une réponse coupée **sans aucun texte** affiche `coach.warnEmptyCut` (5 langues : budget épuisé avant d'écrire, réessayer ou changer de modèle) au lieu de « le texte ci-dessus s'arrête » ; `warnTruncated` seulement quand du texte est arrivé.
- ✅ **Clarté du contexte** : la sonde montrait l'IA confondant point de freinage et apex (deux blocs écrivaient « @ x km »). Positions désormais nommées : `braking point at x km` (virages, meilleur théorique), `apex at x km` (métriques, comparaison) ; la note de numérotation le rappelle.
- ⚠️ Même avec ces libellés, `gemma4:12b` lit encore parfois l'apex comme son point de freinage (données de la sonde synthétiques) : limite du modèle, à juger sur une vraie séance.
- ✅ `tsc` propre, `npm test` 9 230/9 230. Changelog 1.0.11 (fixed).
- 📋 **Prochaine étape** : reposer la question dans l'app sur une vraie séance ; si l'analyse reste confuse avec un 12B, comparer avec un modèle plus grand avant de retoucher le contexte.

### 2026-12-05 — Télémétrie : bouton œil devant chaque enregistrement

**Demande** (Cris, pendant l'essai du coach) : ajouter l'œil devant les lignes de la liste Télémétrie.

- ✅ `src/routes/Telemetry.tsx` : première colonne avec la même pastille œil que la liste des sessions (`bg-primary/10`, pleine au survol de la ligne via `group`) ; le clic sur la ligne ouvre toujours l'enregistrement. Changelog 1.0.11 (improved).
- ✅ `tsc` propre, ESLint sans erreur ; rechargé à chaud dans l'app lancée depuis le worktree (`tauri dev` port 5174). Rendu non contrôlé par capture.
- 📋 **Prochaine étape** : confirmation visuelle par le mainteneur.

### 2026-12-05 — Coach IA : une seule numérotation des virages (analyse et radio), setup lié au coach télémétrie

**Demande** (revue des prompts, session parente) : trois numérotations de virages coexistaient dans le contexte IA (ordre de détection, numéros ApexPoints décalés, numéros officiels) ; le coach télémétrie écrivait « setup not linked » en dur.

- ✅ **Règle unique** (`src/lib/ai/knowledge/corner-numbering.ts`) : seul le numéro officiel s'écrit « T… ». Les virages détectés s'écrivent « C1, C2… » et portent le nom officiel entre crochets quand le tracé connu du circuit permet de rattacher le sommet au repère officiel (≤ 80 m, via `officialCornerDists` / `nearestCorner` de `cornerVoice.ts`) : « C3 [La Source (T1)] ». Une note (`DETECTED_CORNERS_NOTE`) explique la convention une fois avant les blocs (C… propres à chaque tour, rapprochement par la position km, jamais de numéro inventé).
- ✅ Appliquée à `summarizeCorners`, `summarizeLapMetrics`, `summarizeTheoreticalBest`, `summarizeLapAnalysis` (paramètre `namer` facultatif) ; `Corner` et `ApexBest` gagnent `apexDist`. Repérage chargé par `loadCornerNamer` (`session-telemetry.ts`, tracé lu une fois par circuit, nul non mis en cache car le tracé peut s'apprendre en roulant) ; post-course et coach télémétrie.
- ✅ **Guide de freinage** (`braking-guide.ts`) : les numéros ApexPoints ne sont plus écrits ; numéro officiel retrouvé par le nom (`officialNumberForName` : exact, puis mots entiers, parenthèse, noms composés « A / B »), sinon nom seul. Ex. Imola « Tosa (T7) » au lieu de « T5 Tosa ». `trackCornerNames` réutilise le même regroupement officiel.
- ✅ **Coach télémétrie** : `loadLinkedSetupText` (session rattachée via `telemetry.linkForFile`, option `FLAG_TELEM_LINK`, puis `setups.getForSession` + `buildSetupSummary`) ; `buildTelemetryContext` prend `setupText` et ne garde « Car setup (.svm): not linked. » qu'en son absence.
- ✅ Suite `numbering.suite.ts` ; `tsc` propre, `npm test` 9 207/9 207 (base `cdcc425`). Changelog 1.0.11 (fixed). Non vérifié dans l'app avec une vraie séance.
- ✅ **Coach vocal aligné** (même jour, demande de Cris) : le bloc « Recent per-corner coaching » du « pourquoi ? » passe par `engineer/recentDiag.ts` (pur) : « C3 [La Source (T1)] » si le virage officiel est connu (`cornerNamer.labelForUid`, `RecentDiag.uid` = `corner_uid`), sinon « C3 », avec une note radio (sans crochets, la radio a dit « virage n » : l'IA reprend ces mots). `coach/windows.ts` n'écrit rien pour l'IA : rien à changer. Les phrases vocales du coach gardent leur numéro (remplacé par le nom officiel quand le réglage « noms de virages » est actif).
- ✅ **Prompts** : rappel court de la convention dans le prompt d'analyse (règle 3) et le prompt radio (règle 10), 5 langues ; le prompt d'analyse reste sous 6 500 caractères (test `postrace.suite`).
- ✅ **Prompt selon le modèle : essayé puis retiré** (même jour). Un bloc « Précisions » réservé aux modèles en ligne ne faisait que répéter `DETECTED_CORNERS_NOTE`, déjà jointe au contexte pour tous les modèles, local compris (≈ 170 jetons sur les 16 384 de `OLLAMA_NUM_CTX`). Décision : un seul comportement, précis partout ; le prompt système reste unique (< 6 500 car.) et les explications détaillées vivent dans le contexte, à côté des données.
- ✅ `numbering.suite.ts` étendue (coaching récent, prompts) ; `tsc` propre, `npm test` 9 225/9 225.
- 📋 **Prochaine étape** : contrôler en jeu une analyse télémétrie à Spa ou Monza (repères officiels présents) : virages en « C… [Nom (Tn)] », setup lié présent ; poser un « pourquoi ? » à la radio avec le réglage « noms de virages » actif.

### 2026-12-04 — Coach IA : fenêtre d'analyse élargie, rubriques en cartes colorées

**Demande** (Cris) : élargir la fenêtre d'analyse et la mettre en page plus lisiblement, avec quelques couleurs.

- ✅ `AICoachPanel.tsx` : modale `max-w-3xl` → `max-w-6xl`, hauteur fixe `92vh` (plus de saut de taille pendant l'écriture).
- ✅ `CoachMarkdown` réécrit (toujours sans dépendance) : la réponse est découpée en rubriques (`## Titre`, ligne entièrement en gras, ou `1. **Titre**`) rendues en cartes sur deux colonnes (`@3xl`), pastille numérotée + icône. Teinte déduite du titre par mots-clés 5 langues (`TONE_RULES`) : forces = vert, axes de progrès = ambre, secteurs = bleu, stratégie = violet, recommandations = orange ; titre non reconnu = neutre. Réponse sans titre (analyse rapide, question de suivi) = texte simple.
- ✅ Écarts signés en secondes (`+0.357s`, `-0.082s`) colorés : rouge = perdu, vert = gagné, `0.000s` neutre (`DELTA_RE`, sans lookbehind). Objectifs mesurables en grille de 3.
- ✅ Vérifié sur une page d'aperçu temporaire (texte de la capture, thèmes clair et sombre, les trois formes de titre) ; `tsc` et ESLint propres. Non rejoué dans l'app Tauri avec une vraie réponse en streaming.
- ✅ **Retour en jeu (même jour)** : une vraie réponse arrivait sans gras ni `#` (« 1. Forces » puis puces indentées) → tout en puces, aucune carte. Ajout des **titres implicites** (`impliedHeading`) : une ligne courte qui introduit une liste est promue en titre (élément suivi de puces plus indentées, élément numéroté suivi de puces simples, ligne seule suivie d'une liste) ; « Libellé : texte » sans gras → libellé mis en gras (`boldLabel`).
- ✅ **Responsive** : modale `max-h-[94vh]` + hauteur mini, marges réduites sous `sm`, en-tête qui passe à la ligne, libellés des boutons masqués sous `md` (icône + infobulle). Cartes : 1 colonne sous `@2xl` (672 px de conteneur), 2 au-delà ; objectifs 1 / 2 / 3 colonnes. Contrôlé à 420, 640, 760 et 1000 px (aucun défilement horizontal).
- ⏳ Page d'aperçu temporaire encore présente (`coach-preview.html`, `src/__coachPreview.tsx`, `export` sur `AssistantTurn`) : à retirer après validation du mainteneur.
- 📋 **Prochaine étape** : validation du rendu dans l'app par le mainteneur, puis retrait de la page d'aperçu ; ajuster `TONE_RULES` si un modèle titre ses rubriques autrement.

### 2026-12-04 — Audit complet de l'application (rapport `AUDIT-2026-12-04.md`)

**Demande** (Cris) : « fais un audit complet de mon application, analyse tout ». Audit en lecture seule sur `52e3641` (v1.0.10), quatre axes (backend Rust, frontend, logique métier et tests, sécurité/livraison), constats P1 revérifiés dans le code.

- ✅ **Rapport livré** : `AUDIT-2026-12-04.md` — constats classés P1/P2/P3 avec preuve `fichier:ligne`, correction attendue, contrôle exécuté et ordre de traitement. Suivi des constats de l'audit du 23/11 inclus.
- ✅ **Contrôles** : `tsc -b` 0 erreur ; ESLint 0 erreur / 8 avertissements ; `npm test` 9 632 assertions ; `npm run build` OK (chunk `index` 3,73 Mo, 1,21 Mo gzip) ; `npm audit --omit=dev` = 5 vulnérabilités de production ; `cargo audit` indisponible ici.
- ⚠️ **Trois risques majeurs** : (1) `_lmu_updater.key` sans phrase de passe et lisible par `Authenticated Users`, actions GitHub non épinglées dans le job qui la détient ; (2) `reset_index` non transactionnel et purge qui efface des XML du jeu sans relecture ni garde-fou ; (3) quatre définitions concurrentes de « tour valide », de « tour optimal », de « médiane » et de « conso » → chiffres divergents entre pages, plus « cohérence 100 % » affichée sur une séance à un tour (`std_dev ?? 0`).
- ⚠️ **Couverture de tests** : 250 tests Rust, mais **0** dans `records.rs`, `session_detail.rs`, `coach.rs`, `ai.rs` ; aucun test de composant ni de route côté interface ; `assert.eq` du testkit compare via `JSON.stringify` (donc `NaN` = `null`).
- 📋 **Prochaine étape** : traiter le lot « chaîne de livraison » (phrase de passe + ACL sur la clé de signature, épinglage des actions par SHA, `npm audit`/`cargo audit` en CI) — aucun changement visible côté utilisateur, effet immédiat sur le risque ; puis le lot « intégrité » (transaction dans `reset_index`, purge en quarantaine avec relecture) à vérifier sur une copie des XML réels.

### 2026-12-04 — Sortie de la 1.0.10

- ✅ `version.json` → 1.0.10 (propagé par `cargo check` dans `package.json`, `Cargo.toml`, `tauri.conf.json`) ; entrée 1.0.10 du changelog datée du 2026-12-04, `dev` retiré.
- ✅ Changelog 1.0.10 : anciens chemins de menus remplacés par les menus actuels dans les 5 langues (Audio / Voix → Ingénieur radio, › Annonces → › Infos de course, Coach par virage / Config › Coach → Conseils de pilotage, Préférences → Affichage, Atelier → Setups, Communauté → Partager, noms de la Régie alignés) : 247 remplacements.
- ✅ `npm test` 9630/9630, `npm run build`, `cargo check` OK. Tout l'état du dossier commité (travail de plusieurs sessions, sur demande du mainteneur), tag `v1.0.10` poussé → CI *Release* (brouillon).
- ⚠️ Revue des sources créditées **non refaite** pour cette sortie (choix du mainteneur ; la dernière date du 2026-12-03, ci-dessous).
- ✅ Site déployé (`deploy.sh --smoke` OK) ; galerie de l'accueil : la vidéo de présentation passe **sous** les captures (`index.html`, `.acc-video` margin haut, `accueil.css?v=81`).
- ✅ `ANNONCES-1.0.10.md` : Discord 5 langues (< 2 000 car.), forum FR/EN/IT, Reddit EN + variante FR. Rien de posté sans feu vert.
- ✅ Décision (mainteneur) : vidéo YouTube 1.0.10 = **une seule vidéo**, textes à l'écran en anglais, 5 pistes audio (voix off Cartesia, voix de Derek) + sous-titres 5 langues + titres/descriptions traduits, pour regrouper les vues.
- ⏳ Projet `brag-output/composition-1010/` (hors git) : `gen.py` génère scènes + `index.html` (76 s, 9 scènes), `vo/script.json` + `vo-build.sh` (voix assemblées), `subs.py` (SRT), `render-all.sh` (fond rendu une fois, puis 5 mixages audio), `youtube/fiche.md`. Images provisoires à remplacer par les captures 1.0.10 (`capture-set.ps1 -Set new`, `config-home` ajouté à la série).
- Prochaine étape : vérifier le brouillon de release (`.exe` + `latest.json`), coller les notes (`node scripts/release-notes.mjs 1.0.10`), publier ; puis captures du site (`capture-set.ps1`), vidéo YouTube selon le format choisi.

### 2026-12-05 (suite 1) — Classements : « Profil sur le site » transmet le repère

- Demande du mainteneur (accord donné, page verrouillée) : pouvoir comparer aussi sur le site. Constat : la fiche pilote du site compare déjà (colonnes Vous / Écart / Comparer) dès que le navigateur connaît le repère « c'est moi » ; le lien de l'app ne le transmettait pas.
- ✅ `Classement.tsx` (`DriverCombos`) : le lien ajoute `me=<repère>` quand il est connu, comme le lien « Classements ». Le site (`getMe`, `site.js`) le mémorise puis le retire de l'adresse. Aucun fichier du site modifié.
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` OK. **Non vu dans l'app ni sur le site** : à confirmer par le mainteneur.
- 📋 **Prochaine étape** : confirmer dans l'app que la fiche s'ouvre avec la comparaison ; reprendre le reste de l'audit (7.1 restant, 7.2, 5.6).

### 2026-12-05 — Classements : lien « Profil sur le site » inerte depuis la liste générale

- Retour d'essai du mainteneur : le lien ne s'ouvre pas en dev.
- Cause : les liens `target="_blank"` sont ouverts par le script du plugin opener, qui écoute les clics sur `window`. Dans `LeaderCell` (suite 28), les clics de la fenêtre sont arrêtés (`stopPropagation`) pour ne pas ouvrir la ligne du combo : ils n'atteignaient plus `window`. Ouvert depuis un classement de circuit, le lien fonctionnait.
- ✅ `Classement.tsx` (`DriverCombos`) : le lien appelle `openExternal` (`lib/widgetServer.ts`) lui-même.
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` 9202 OK. **Non vu dans l'app** : à confirmer par le mainteneur.
- 📋 **Prochaine étape** : confirmer le lien dans l'app ; décider de la suite côté site (comparaison quand le repère « c'est moi » est absent).

### 2026-12-04 (suite 28) — Classements : pilote du record cliquable, colonnes alignées

- ✅ **Demande du mainteneur (page verrouillée, accord donné)** : dans la liste générale, le nom du pilote du record (`LeaderCell`) est un bouton. Pseudo → fenêtre de ses combos (`DriverCombos`) ; anonyme (pas de profil) → comparaison sur ce combo (`RemoteCompare`) ; « Vous » reste un texte. Le clic n'ouvre pas la ligne (`stopPropagation`). Les fenêtres sont rendues dans la cellule : leurs clics remontent l'arbre React jusqu'à la ligne, un `span` enveloppe les arrête.
- ✅ **Retour d'essai (capture)** : dans la fenêtre des combos d'un pilote, les temps et les places n'étaient pas alignés (logos de largeurs différentes). Logo dans une case de 32 px, temps sur 70 px aligné à droite, pour les deux colonnes (lui et vous).
- ✅ **Vérifié dans un navigateur**, banc d'essai temporaire (supprimé), faux backend : clic sur le pilote du record → ses combos, la ligne ne s'ouvre pas, un clic dans la fenêtre non plus ; pilote anonyme → comparaison ; Échap ferme et rend le focus au nom cliqué ; largeurs 32 / 70 px mesurées dans les deux colonnes. Pas vu dans l'app avec de vraies données.
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` OK.
- 📋 **Prochaine étape** : essai du mainteneur ; question ouverte du mainteneur : mêmes informations entre le classement de l'app et celui du site ? (comparaison à faire, voir la réponse en séance).

### 2026-12-04 (suite 27) — Modales de Classements vérifiées dans un navigateur

- ℹ️ Retour du mainteneur « le clic sur un pilote ne fonctionne pas », puis précision : le clic fonctionne une fois un circuit ouvert. **Pas de défaut, aucun code modifié.**
- ✅ Vérifié au passage dans un navigateur, banc d'essai temporaire (supprimé) : page `Classement` montée sous `StrictMode` avec un faux backend (`__TAURI_INTERNALS__.invoke`, trois pilotes). Clic sur un pseudo → fenêtre des combos du pilote ; « Comparer » depuis ses combos → fenêtre de comparaison ; icône de comparaison du classement → idem ; liste de choix du pilote dans la comparaison (Radix `Select` dans la modale) → s'ouvre, le choix est pris en compte ; Échap ferme. Console sans erreur de la page.
- 📋 **Prochaine étape** : inchangée (suite 26) — essai du mainteneur sur les 16 modales ; étudier `GuidedTour`.

### 2026-12-04 (suite 26) — Audit 7.1 : modales de Classements (16 modales)

- ✅ **`Classement.tsx`** (page verrouillée, modifiée avec l'accord du mainteneur) : la fenêtre de comparaison de pilotes (`DriverCompare`) et celle des combos d'un pilote sont migrées sur `ui/modal.tsx`. Leurs `createPortal`, leurs écouteurs Échap et leurs `overlayRef` sont retirés. Aucun changement de mise en page ni de contenu.
- ⚠️ **Changement de comportement** : quand la comparaison est ouverte par-dessus les combos d'un pilote, Échap fermait les deux fenêtres d'un coup (deux écouteurs sur `window`) ; il ne ferme plus que celle du dessus.
- ⏸️ **Voile d'attente de `RemoteCompare` laissé tel quel** (roue sur fond sombre, sans contenu) : le passer en modale ferait perdre le focus à l'arrivée de la vraie fenêtre (le focus serait relevé sur un voile en train de disparaître).
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` OK. **Pas vu dans l'app.**
- ⏳ **Reste de 7.1** : `GuidedTour` (à étudier), `IntroVideo` (laissée exprès) ; `AICoachPanel`, `WhatsNewModal`, `ConfigV2` quand l'autre session aura commité.
- 📋 **Prochaine étape** : essai du mainteneur au clavier sur les 16 modales migrées (Classements : clic sur un pilote, puis sur son pseudo, puis comparaison depuis ses combos) ; étudier `GuidedTour`.

### 2026-12-04 (suite 25) — Audit 7.1 : panneaux maison utilisables dans une modale, `OverlayLookSettings` (14 modales)

- ✅ **`Combobox` et `ColorPicker` dans une modale Radix.** `use-anchored-panel.ts` expose `PanelContainerContext` / `usePanelContainer()` : hors modale le panneau est porté dans `document.body` comme avant ; dans `ui/modal.tsx`, il est porté dans le contenu de la modale (sinon : hors du dialogue, donc clics ignorés, masqué aux lecteurs d'écran, champ hex incapable de garder le focus). Le panneau porte `data-anchored-panel` ; la modale s'en sert dans `onEscapeKeyDown` : Échap ferme d'abord le panneau, puis la modale au second appui.
- 🐛 **Défaut trouvé à l'essai et corrigé** : le style initial du panneau était vide ; le temps d'un rendu, il prenait place dans le flex de la modale, décalait la carte centrée, et le déclencheur était mesuré au mauvais endroit (panneau ouvert 116 px trop à gauche). Le style initial est maintenant `position: fixed`.
- ✅ **`OverlayLookSettings` migrée** sur `ui/modal.tsx`. Vérification faite : elle ne contient en réalité ni `ColorPicker` ni `Combobox` (seulement des `Select` Radix et des interrupteurs) ; le travail sur les panneaux sert aux modales à venir (`ConfigV2`).
- ✅ **Vérifié dans un navigateur**, banc d'essai temporaire (supprimé), `ColorPicker` hors modale puis dans une modale : panneau dans `body` hors modale et dans le dialogue en modale, aligné sous son déclencheur dans les deux cas, clic sur un préréglage pris en compte, champ hex qui garde le focus, Échap ferme le panneau seul puis la modale, focus rendu au bouton d'ouverture, console sans erreur. **`Combobox` non essayé** (même mécanisme, même code de portail). **`OverlayLookSettings` non vue dans l'app.**
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` OK.
- ⏳ **Reste de 7.1** : `GuidedTour` (à étudier : met en avant des éléments de la page), modales de `Classement` (page verrouillée : demander), `IntroVideo` (laissée exprès) ; `AICoachPanel`, `WhatsNewModal`, `ConfigV2` quand l'autre session aura commité.
- 📋 **Prochaine étape** : essai du mainteneur au clavier sur les 14 modales migrées, et des sélecteurs de couleur / listes à suggestions hors modale (Overlays, Config) pour confirmer qu'ils n'ont pas bougé.

### 2026-12-04 (suite 24) — Audit 7.1, quatrième lot (13 modales) + correctif de la coquille

- ✅ **`Overlays.tsx`** : `CreateProfileModal` migrée sur `ui/modal.tsx` (elle n'avait pas d'Échap). Le `ColorPicker` de la page est hors de cette modale.
- ℹ️ **`Live.tsx` : rien à migrer.** Ses deux `fixed inset-0` sont les liserés de drapeau (`pointer-events-none`), pas des modales. Le décompte de l'audit (25) les comptait.
- 🐛 **Correctif de la coquille** : avec un champ `autoFocus` dans la modale (cas de `CreateProfileModal`), le champ prenait le focus au montage, avant le relevé de l'élément actif : c'est lui qui était retenu, et le focus n'était pas rendu à la fermeture. L'élément actif est maintenant relevé au premier rendu (`useState` à initialisation paresseuse), avant le montage du contenu. Vérifié dans un navigateur sur un banc d'essai temporaire (supprimé), modale avec et sans `autoFocus` : focus dans la modale à l'ouverture, Échap ferme, focus rendu au bouton d'ouverture dans les deux cas. Les 12 modales déjà migrées n'ont pas de champ `autoFocus` concerné par le défaut ; elles profitent du même correctif.
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` OK. `CreateProfileModal` elle-même n'a pas été vue dans l'app.
- ⏳ **Reste** : `GuidedTour` (met en avant des éléments de la page derrière elle : à étudier avant de la rendre modale), `OverlayLookSettings` (portail maison du `ColorPicker` à traiter d'abord), modales de `Classement` (page verrouillée : demander), `IntroVideo` (laissée exprès, suite 23) ; `AICoachPanel`, `WhatsNewModal`, `ConfigV2` quand l'autre session aura commité.
- 📋 **Prochaine étape** : essai du mainteneur au clavier sur les 13 modales migrées ; rendre `Combobox` / `ColorPicker` utilisables dans une modale Radix, puis `OverlayLookSettings`.

### 2026-12-04 (suite 23) — Audit 7.1, troisième lot (12 modales sur 25)

- ✅ **Migrées sur `ui/modal.tsx`** : `AiCoachHelpModal`, `CloudVoiceBench`, `CloudVoiceGuide` (guide pas à pas), et la modale locale de `CommunitySettings` (trois usages : aperçu de l'envoi ×2, fenêtre de partage), qui s'appuie maintenant sur la coquille partagée. Son bouton fermer avait `aria-label="close"` en dur : passé à `t("coach.close")`.
- ✅ **Coquille** : nouvelle option `backdropClose={false}` (un clic sur le voile ne ferme pas ; Échap ferme toujours), pour `CloudVoiceGuide` qui refusait déjà la fermeture au clic à côté. Ses flèches gauche / droite gardent leur écouteur ; seule la branche Échap en est retirée (Radix s'en charge, sinon `onClose` partait deux fois).
- ⏸️ **`IntroVideo` laissée telle quelle, exprès** : c'est la vidéo plein écran du lancement (z-200, fondu de sortie, lecture automatique), vue par tous au démarrage, et elle a déjà `role="dialog"`, `aria-modal` et Échap. Il ne lui manque qu'un nom accessible. La passer sur Radix sans pouvoir la voir risquerait le démarrage pour un gain faible.
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` OK. **Aucune de ces modales n'a été vue** dans l'app.
- ⏳ **Reste** : `GuidedTour`, `OverlayLookSettings` (contient sans doute un `ColorPicker` à portail maison), les modales de `Classement` (page verrouillée : demander), `Live`, `Overlays` ; et `AICoachPanel`, `WhatsNewModal`, `ConfigV2` quand l'autre session aura commité.
- 📋 **Prochaine étape** : essai du mainteneur au clavier sur les 12 modales migrées ; traiter le portail de `Combobox` / `ColorPicker` avant `OverlayLookSettings` ; puis `Live` et `Overlays`.

### 2026-12-04 (suite 22) — Audit 7.1, deuxième lot (8 modales sur 25)

- ✅ **Migrées sur `ui/modal.tsx`** : `HelpModal` (son `createPortal` et ses `role` / `aria-*` posés à la main sont retirés), `RadioReviewModal`, `SpotterCommandsModal`, `VoiceMessagesModal`, `VoiceIntroModal`. Écouteurs `keydown` Échap maison retirés.
- ⚠️ **Changement de comportement voulu** : dans `SpotterCommandsModal` et `VoiceMessagesModal`, Échap passait par `onClose` alors que la croix et le clic sur le voile passaient par `handleClose` (qui enregistre les brouillons non validés). Échap passe maintenant aussi par `handleClose` : un texte en cours de saisie est enregistré quelle que soit la façon de fermer. À dire au mainteneur s'il voulait qu'Échap annule.
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` OK. **Aucune de ces cinq modales n'a été vue**, ni dans l'app ni dans un navigateur : seule la coquille l'a été (suite 21).
- ⏳ **Reste 17 modales** : `AiCoachHelpModal`, `AICoachPanel`, `CloudVoiceBench`, `CloudVoiceGuide`, `CommunitySettings`, `GuidedTour`, `IntroVideo`, `OverlayLookSettings`, `WhatsNewModal`, et celles de `Classement`, `ConfigV2`, `Live`, `Overlays`. `OverlayLookSettings` contient sans doute un `ColorPicker` (portail maison, voir le piège noté en suite 21).
- 📋 **Prochaine étape** : essai du mainteneur au clavier (aide depuis l'en-tête, revue radio, commandes et messages vocaux, présentation des voix) ; puis `AiCoachHelpModal`, `CloudVoiceGuide`, `CloudVoiceBench`, `IntroVideo`, `CommunitySettings`.

### 2026-12-04 (suite 21) — Audit 7.1, premier lot (3 modales sur 25)

- ✅ **Coquille commune `components/ui/modal.tsx`** (`<Modal label onClose className>`), posée sur Radix Dialog : `role="dialog"`, `aria-modal`, nom accessible (titre masqué), Tab / Maj+Tab confinés, Échap, clic sur le voile, focus rendu à l'élément actif à l'ouverture (mémorisé à la main comme dans `DialogHost` : sans `Dialog.Trigger`, Radix ne sait pas où le rendre). Le contenu Radix est le voile plein écran : la carte reste centrée par flex, la mise en page des modales ne change pas.
- ✅ **Migrées** : `NewSetupDialog`, `ModalShell` de `SetupDetail` (les trois états), `LapChartModal`. Leurs écouteurs `keydown` Échap maison sont retirés.
- ✅ **Vérifié dans un navigateur** sur un banc d'essai temporaire (supprimé) montant `NewSetupDialog` : focus dans la modale à l'ouverture, 25 Tab et 3 Maj+Tab sans en sortir, Échap ferme, clic sur la carte ne ferme pas, clic sur le voile ferme, focus rendu au bouton d'ouverture, liste Radix `Select` utilisable et Échap ne ferme qu'elle. **Pas vu dans l'app Tauri** (hors de l'app, le bundle ne sert que la page des widgets) : `SetupDetail` et `LapChartModal` n'ont que `tsc` / eslint pour eux.
- ⚠️ **Piège pour la suite** : un panneau porté dans `document.body` par un portail maison (`ui/combobox.tsx`, `ui/color-picker.tsx`) se retrouve hors du contenu Radix, donc inerte (non cliquable). À traiter avant de migrer une modale qui en contient. Noté en tête de `modal.tsx`.
- ⏳ **Reste 22 modales** : `AiCoachHelpModal`, `AICoachPanel`, `CloudVoiceBench`, `CloudVoiceGuide`, `CommunitySettings`, `GuidedTour`, `HelpModal`, `IntroVideo`, `OverlayLookSettings`, `RadioReviewModal`, `SpotterCommandsModal`, `VoiceIntroModal`, `VoiceMessagesModal`, `WhatsNewModal`, et celles de `Classement`, `ConfigV2`, `Live`, `Overlays` (`AICoachPanel`, `WhatsNewModal`, `ConfigV2` : fichiers modifiés par l'autre session).
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` OK.
- 📋 **Prochaine étape** : essai du mainteneur au clavier dans l'app (Setups › Nouveau setup, détail d'un setup, graphe de tours depuis Sessions et Dashboard) ; puis lot suivant de 7.1 : `HelpModal`, `RadioReviewModal`, `SpotterCommandsModal`, `VoiceMessagesModal`, `VoiceIntroModal`.

### 2026-12-04 (suite 20) — Audit 1.2, 1.6, 7.3 (en partie), 7.4 (en partie)

- ✅ **1.2** Toutes les actions de `ci.yml` et `release.yml` épinglées par SHA de 40 caractères, version en commentaire (`checkout` v4.4.0, `setup-node` v4.4.0, `cache` v4.3.0, `rust-cache` v2.9.3, `tauri-action` v0.6.2, `dtolnay/rust-toolchain` au commit de la branche `stable` + `toolchain: stable` explicite). SHA relevés par `git ls-remote` le 2026-12-04. YAML relu par un parseur ; **les workflows n'ont pas tourné** : à confirmer au premier passage de la CI.
- ✅ **1.6** `release.ps1` : nouveau commutateur `-Push`. Sans lui, ni commit du bump, ni push, ni tag : le script affiche les commandes à lancer. `latest.json` construit par `ConvertTo-Json -Depth 5`. Vérifié : syntaxe du script (parseur PowerShell, 0 erreur) et aller-retour JSON avec une signature contenant guillemets, antislash et retour à la ligne. **Le script complet n'a pas été lancé** (il construit et signe). ⚠️ Changement d'habitude : une release qui poussait toute seule demande maintenant `-Push`.
- ✅ **7.3, en partie** : `aria-label` sur les cinq boutons « fermer » icône seule (`LapChartModal`, `NewSetupDialog`, `RadioReviewModal`, `SpotterCommandsModal`, `VoiceMessagesModal`) ; `CarLogo` en `useState` + `useEffect` (plus d'effet de bord pendant le rendu, logo affiché dès que la table des marques est chargée) ; `CarImage` ne demande plus que le `.png` (aucun `.webp` ni `.svg` livré : deux requêtes en échec par voiture sans image). **Non fait** : bouton icône de `ConfigV2.tsx` (fichier modifié par l'autre session).
- ✅ **7.4, en partie** : clés `lapChart.cmpBest` / `cmpLaps` / `cmpDate` (5 langues) à la place de « Best » / « Tours » / « Date » en dur. `leaderboard.nth` : déjà aligné (l'appel passe `sfx`). **Non fait** : pluriel de `live.vLapTime` (phrase lue par la voix : à changer avec un essai vocal et les paquets de voix préparés en tête) ; exports morts.
- ⏳ **7.1 non fait** (25 modales à migrer sur Radix Dialog) : chantier à part, à faire modale par modale avec un essai au clavier dans l'app. **7.2 non fait** : porte surtout sur `ConfigV2.tsx` et `VoiceSetupRows.tsx`, tous deux modifiés par l'autre session.
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` OK. Rien n'a été vu dans l'app.
- 📋 **Prochaine étape** : pousser la branche pour faire tourner la CI (1.2, sommes SHA-256 du 6.5) ; essai du mainteneur ; 7.1 modale par modale ; 5.6, 7.2 et le volet `ConfigV2` de 5.10 et 7.3 quand l'autre session aura commité ; restent au lot 1 : 1.1 (mis de côté), 1.3, 1.4, 1.5.

### 2026-12-04 (suite 19) — Audit 5.7 (en partie) + modèle Google par défaut du coach IA

- ✅ **Retour d'essai — coach IA, Google** : à la saisie de la clé, le modèle amorcé était `gemma-4-26b-a4b-it`. Cause : l'amorçage prend le premier modèle de la liste, et l'API Google liste pêle-mêle Gemini, variantes spécialisées (image, voix, temps réel) et Gemma hébergés. `google.ts` trie désormais la liste (`modelRank` : Gemini Flash stable, Flash-Lite, autres Gemini stables, préversions, variantes spécialisées, le reste ; version décroissante à rang égal). Test dans `freeai.suite.ts`. Un modèle déjà enregistré n'est pas remplacé : à rechoisir à la main dans Config.
- ✅ **5.7, en partie** (page Classements modifiée avec l'accord du mainteneur) : composant `components/LoadError.tsx` (message + « Réessayer », clé `errorBoundary.loadFailed` en 5 langues).
  - Classements, détail d'un combo : un échec de lecture du classement n'affiche plus un tableau vide ni « pas encore fait », mais l'erreur avec « Réessayer ».
  - Classements, « Ma position » : un échec de lecture des combos locaux n'est plus pris pour « aucun combo » ; sans donnée en cache, l'erreur remplace l'attente (avant : sablier sans fin). Avec une donnée en cache, elle reste affichée.
  - Sessions : un échec de lecture de la liste est signalé sous le tableau avec « Réessayer ».
  - `logError` (journal local, donc rapport de bug) à la place des `.catch(() => {})` : Classements (détail, comparaison, statut, positions), Sessions (aperçu, liste), Profil (trois blocs).
- ⏳ **5.7, non fait** : pas de wrapper `safeInvoke` général ni d'état `{loading | error | empty | data}` sur les autres listes (Records, Dashboard, Setups, Profil sans message visible). Les replis `.catch(() => null)` voulus de Classements (colonne vide, hors ligne) sont conservés.
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` 9160 OK. Rien n'a été vu dans l'app (ni essai réseau coupé).
- 📋 **Prochaine étape** : essai du mainteneur (Classements réseau coupé puis « Réessayer » ; modèle Google proposé sur une clé neuve) ; puis 1.2, 1.6, 7.1 à 7.4 ; 5.6 et le volet `ConfigV2` de 5.10 quand l'autre session aura commité.

### 2026-12-04 (suite 18) — Audit lot 5 : 5.9, 5.2, 5.1 (partiel), 5.10 (partiel), 5.4 (partiel), 5.3 (partiel)

- ✅ **5.9** `stores/theme.ts` : état unique au niveau du module + `useSyncExternalStore` (avant : un `useState` par appelant, cinq copies). Le thème enregistré est posé sur la page au premier abonné.
- ✅ **5.2** Dashboard : graphe « Records par classe » sorti dans `components/RecordsByClassChart.tsx`, chargé par `lazy()` comme `LapChartModal`. Recharts n'est plus dans le chunk initial (vérifié sur un build : `recharts` absent de `index-*.js`).
- ✅ **5.1, en partie** : `APP_VERSION` dans `lib/appVersion.ts` (réexportée par `changelog.ts`) ; `WhatsNewHost` en `lazy()` → le journal des versions (~500 Ko) quitte le chunk initial. **Mesuré : chunk `index` 3,73 Mo → 2,86 Mo.**
- ⏳ **5.1, non fait : un seul dictionnaire i18n chargé.** Plusieurs modules lisent une langue autre que celle de l'interface (`{ lng }` dans `cloudVoicePrepList.ts` / `piperPrep.ts`, `getResourceBundle` dans quatre composants de préparation des voix, `changeLanguage` dans la page widget) et `voiceMessages.ts` importe `fr` en dur. Un chargement à la demande mal couvert ferait dire des clés brutes à l'ingénieur radio en course ; à faire avec un essai vocal réel, pas à l'aveugle.
- ✅ **5.10, en partie** : garde `cancelled` sur le chargement de `SessionDetail`. **Non fait** : boucle High FPS des overlays, et tout le volet `ConfigV2` (branches mortes, `SettingRow` / `Segmented`).
- ⏳ **5.6 non fait** (64 écritures de `ConfigV2.tsx`) : une autre session modifie ce fichier en ce moment (prénom, prononciation) ; y toucher maintenant créerait des conflits.
- ✅ **5.4, en partie** : `nearestIndex` par dichotomie quand les distances sont croissantes (tri vérifié une fois par tableau, repli linéaire sinon) ; `IncidentDots` ne refiltre plus les événements à chaque trame. Test d'équivalence avec l'ancien parcours linéaire (tracé complet, troué, à doublons, non trié). **Non fait** : `useMemo` sur la projection de `TrackMap` — les tableaux du tracé changent d'identité à chaque trame et l'emprise inclut les voitures ; mémoriser sans pouvoir profiler ni voir la carte risquait une carte figée ou rognée.
- ✅ **5.3, en partie** : `TelemetryChart` dépend des valeurs du verrou d'échelle (`scale`, `min`, `max`) et plus de l'objet `yRange`, que `TelemetryStudio` recréait à chaque rendu → uPlot était détruit et reconstruit à chaque image de lecture. **Non fait** : `useMemo` sur `lapSelectors`, curseur piloté sur le seul graphe survolé. Pas de compteur posé : non mesuré dans l'app.
- ⏳ **5.7 non fait** : il touche la page Classements (verrouillée) et trois autres pages ; à cadrer avec le mainteneur.
- ⚠️ Incident de commit corrigé : `git add` sur `changelog.ts` et `stores/app.ts` avait embarqué des lignes d'une autre session (Coach IA, prénom) dans le commit 5.1 ; commit local amendé aussitôt, ces lignes restent non commitées dans l'arbre de travail.
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` 9147 OK. Rien de ce lot n'a été vu dans l'app.
- 📋 **Prochaine étape** : essai du mainteneur (thème, Dashboard, fenêtre des nouveautés, lecture télémétrie Studio, carte Live avec incidents) ; décider de 5.7 et du dictionnaire i18n ; 5.6 et le volet `ConfigV2` de 5.10 quand l'autre session aura commité ; puis 1.2, 1.6, 7.1 à 7.4.

### 2026-12-04 (suite 17) — Audit 6.5 : sommes SHA-256 des téléchargements

- Accord du mainteneur pour télécharger les archives ; huit archives hachées le 2026-12-04 (tailles identiques à celles déjà notées dans `assets.rs`).
- ✅ `commands/assets.rs` : `SttModel.sha256` pour les cinq modèles Vosk, passé à `download_file` (avant : `None`). Test `every_download_has_a_full_sha256` (Vosk, voix Piper, paquets de voix).
- ✅ `scripts/fetch-vosk.ps1` (bibliothèque + cinq modèles), `fetch-piper.ps1` (moteur + onze voix), `fetch-sherpa.ps1` : `Get-FileHash` après chaque téléchargement ; somme différente → fichier supprimé et script arrêté (jamais un simple avertissement). Voix Piper figées sur le commit `e21c7de…` au lieu de `resolve/main`, avec les sommes de `TTS_VOICES`.
- ✅ Vérifié : syntaxe des trois scripts (analyseur PowerShell) ; archive intacte acceptée, la même modifiée d'un octet refusée et supprimée ; une voix Piper retéléchargée à l'adresse figée donne la somme attendue. `cargo test --lib` 273 OK.
- ⚠️ **Non exécuté** : les trois scripts en entier (ils sautent ce qui est déjà présent sur ce poste) ni la CI. Les clés de cache de `ci.yml` / `release.yml` dépendent du contenu des scripts : le prochain passage retéléchargera tout, donc exercera ces contrôles. Les `.onnx.json` des voix restent sans somme (figés par le commit seulement, comme dans l'app).
- 📋 **Prochaine étape** : surveiller le premier passage de la CI après poussée ; essais du mainteneur listés en suite 16 ; puis 5.1 à 5.4, 5.6, 5.7, 5.9, 5.10.

### 2026-12-04 (suite 16) — Audit lot 6 : 6.1, 6.2, 6.3, 6.4, 6.6

- ✅ **6.1** (`commands/ai.rs`) : `check_ai_url` valide l'adresse de `ai_chat`, `ai_chat_stream`, `ai_list_models` avant toute requête. Acceptés : `https` vers les 15 hôtes des fournisseurs proposés (`AI_HOSTS`) ; boucle locale en `http`/`https` (Ollama, LM Studio) ; fournisseur personnalisé **enregistré** dans `ai_custom_providers` (même schéma, hôte et port — un serveur du réseau local en `http` reste donc possible s'il est déclaré). Identifiants dans l'URL refusés. `header_map` refuse `Host` et `Cookie` (vaut aussi pour `tts_cloud`). Redirections suivies vers le même hôte seulement. L'erreur ne cite que l'hôte. Tests `ai_url_must_be_a_known_provider_loopback_or_declared_custom`, `host_and_cookie_headers_are_refused`. Limite connue : une page compromise peut encore écrire `ai_custom_providers` par la commande de config.
- ✅ **6.2** (`tauri.conf.json`) : `connect-src` = `https://lmu.cparfait.ovh`, `https://docs.google.com`, `https://*.googleusercontent.com` (feuille ohne_speed et sa redirection) + boucle locale ; `img-src` = `https://lmu.cparfait.ovh` (avatars), `https://i.ytimg.com` (vignettes des guides vidéo) ; `asset:` retiré (aucun `convertFileSrc`). `frame-src` inchangé (déjà limité à la boucle locale). ⚠️ **`devCsp` est `null` : la CSP ne s'applique qu'à l'app compilée** — un oubli ne se voit pas en `tauri:dev`. À contrôler sur un build : classements, avatars, niveaux ohne_speed, vignettes vidéo, overlays, régie.
- ✅ **6.3** : nouveau `commands/save_paths.rs` — `pick_save_path` ouvre la boîte « Enregistrer sous » côté Rust et retient le chemin ; `save_image_file`, `save_text_file`, `export_setup` n'acceptent qu'un chemin retenu, une seule fois (`take`). Front : `queries.pickSavePath` remplace `save()` du plugin dans `recorder.ts`, `SetupDetail.tsx`, `Setups.tsx`. `export_setup` exige `.svm`. `tools_launch_now` : seulement un outil de la liste du lanceur ou un outil reconnu (`launch_allowed`, sinon `not_allowed`). Limite connue : la liste du lanceur vient elle-même de la fenêtre (`tools_set_launcher`). Tests `a_path_is_writable_once_and_only_if_it_was_picked`, `test_button_only_launches_listed_or_known_tools`.
- ✅ **6.4** : nouveau `commands/secret_vault.rs` (Gestionnaire d'identifications, `LMUStatsViewer/secret/<clé de config>`). `store_secret` / `load_secret` dans `ai.rs` pour les trois familles (clé principale, clé vocale, clés par fournisseur dont celles de la voix cloud). Une clé encore chiffrée dans la base est déplacée à la première lecture puis retirée ; l'ancienne clé en clair `ai_api_key` est déplacée puis purgée (`migrate_legacy_key`). Repli sur l'ancien chiffrement hors Windows ou si le coffre refuse. Le jeton communautaire (`community.rs`) garde son propre stockage : hors périmètre. Test `keys_live_in_the_vault_and_old_ones_are_moved_there`.
- ✅ **6.6** (`commands/regie.rs`) : `MAX_ACTIVE = 16` requêtes en cours (l'audit disait ≈ 8 ; 16 parce que deux tablettes qui chargent la page ouvrent jusqu'à six connexions chacune), la suivante reçoit `503` ; pas de pool — le plafond borne déjà le nombre de threads. Jeton inutilisé depuis 12 h refusé puis oublié ; ménage toutes les minutes (jetons, échecs de code, tablettes) ; `POST /api/logout` appelé par « Se déconnecter » ; `clients` = jetons vus depuis 15 s. Tests `connections_over_the_cap_get_503`, `clients_are_live_tokens_and_tokens_expire`.
- ⏳ **6.5 non fait** : figer des sommes SHA-256 demande les vraies sommes des archives (modèles Vosk, Piper, sherpa) ; je ne les invente pas. Il faut télécharger chaque archive une fois pour la hacher — accord du mainteneur attendu.
- ✅ `cargo test --lib` 272 OK, `tsc -b` OK, eslint 0 erreur, `npm test` OK. **Rien de ce lot n'a été essayé dans l'app** : coffre réel, boîte d'enregistrement, régie sur tablette, CSP sur build.
- 📋 **Prochaine étape** : essai du mainteneur (export d'un setup, enregistrement de séance, coach IA avec sa clé, fournisseur personnalisé, régie) + un build pour la CSP ; décision sur 6.5 ; puis 5.1 à 5.4, 5.6, 5.7, 5.9, 5.10.

### 2026-12-04 (suite 15) — Détail de séance : ligne du joueur entourée de bleu

- Retour du mainteneur (capture, onglet Pénalités) : seul le bas de la ligne du joueur était bleu (`border-sky-500` colorait la bordure basse de la ligne, plus le filet gauche).
- ✅ `SessionDetail.tsx` : constante `PLAYER_ROW_CLS` (fond bleu léger + contour bleu complet, `outline` rentré d'un pixel) pour les onglets Chat, Incidents, Pénalités et Limites de piste.
- ✅ `tsc -b`, eslint, `npm test` OK. Non vu à l'écran.
- 📋 **Prochaine étape** : contrôle visuel par le mainteneur ; puis lot 6 de l'audit (6.1 à 6.6).

### 2026-12-04 (suite 14) — Détail de séance : une ligne sur deux colorée

- Demande du mainteneur (capture de l'onglet Chat).
- ✅ `SessionDetail.tsx` : `bg-muted/30` sur les lignes impaires des onglets Chat, Incidents, Pénalités et Limites de piste ; la ligne du joueur garde son bleu. Limites de piste : le fond ambre très léger des tours invalidés (presque toutes les lignes) est retiré au profit de l'alternance, le texte de la résolution reste coloré. Message du joueur dans le chat : `text-sky-600 dark:text-sky-300` (illisible en thème clair).
- ✅ `tsc -b`, eslint, `npm test` OK. Non vu à l'écran.
- 📋 **Prochaine étape** : contrôle visuel par le mainteneur ; puis lot 6 de l'audit (6.1 à 6.6).

### 2026-12-04 (suite 13) — Ouverture d'un filtre : la page ne bouge plus

- Retour du mainteneur (capture, page Sessions) : ouvrir un filtre décale toute la page.
- **Cause** : Radix (`react-remove-scroll-bar`) bloque le défilement à l'ouverture d'une liste ou d'une fenêtre et ajoute au `body` une marge droite égale à `innerWidth − clientWidth`, censée compenser la barre qui disparaît. Avec `scrollbar-gutter: stable` sur `html`, la gouttière reste réservée : rien ne disparaît, la marge s'ajoute en trop.
- ✅ `index.css` : `html body[data-scroll-locked] { margin-right: 0 !important; }`. Vaut pour toutes les listes et fenêtres Radix de l'app.
- ✅ `tsc -b` OK. **Non vu à l'écran** : à confirmer dans l'app (filtres de Sessions, fenêtres modales).
- 📋 **Prochaine étape** : contrôle visuel par le mainteneur ; puis lot 6 de l'audit (6.1 à 6.6).

### 2026-12-04 (suite 12) — Détail de séance : centrage, lisibilité, disqualification, badges

- Retours du mainteneur (captures, thème clair) : texte jaune illisible, valeurs décalées par rapport aux titres, « Disqualification » sans pilote, badges d'en-tête de hauteurs différentes.
- ✅ `TrackLimitsTab`, `PenaltiesTab`, `IncidentsTab` : cellules centrées comme leurs titres ; `text-amber-500` → `text-amber-700 dark:text-amber-400` (points, résolution), tirets en gris.
- ✅ **Disqualification** : le jeu écrit `Disqualify` sans nom (vérifié sur les 7 lignes de la base). Le pilote est affiché seulement si le résultat de la séance compte **un seul** `finish_status = DQ` ; sinon « Non précisé par le jeu » (`penDriverUnknown`, 5 langues). Sur la base réelle : 3 séances sur 5 n'ont aucun DQ au résultat, 1 en a deux pour trois messages → pas de devinette.
- ✅ Badges d'en-tête (`ComparableBadge`, lien télémétrie, `TierBadge` via nouvelle prop `className`) : même hauteur `h-[22px]`, même taille de texte.
- ✅ `tsc -b`, eslint, `npm test` 9124 OK. Non vu à l'écran.
- 📋 **Prochaine étape** : contrôle visuel par le mainteneur dans les deux thèmes ; puis lot 6 de l'audit (6.1 à 6.6).

### 2026-12-04 (suite 11) — Détail de séance : titres de colonnes d'une seule couleur

- Demande du mainteneur (capture « Limites de piste ») : titres tous de la même couleur.
- ✅ `SessionDetail.tsx` : couleur retirée des titres « Pts avert. » / « Pts cumul » (limites de piste) et, par cohérence, de « Carburant » / « Conso » / pneus du tableau des tours. Les valeurs des cellules gardent leur couleur.
- ✅ `tsc -b`, eslint, `npm test` OK. Non vu à l'écran.
- 📋 **Prochaine étape** : contrôle visuel par le mainteneur ; puis lot 6 de l'audit (6.1 à 6.6).

### 2026-12-04 (suite 10) — Setups : œil dans « Tous les setups »

- Demande du mainteneur (captures) : même repère que la liste des séances.
- ✅ `Setups.tsx` (`GlobalView`) : première colonne « Détails » avec l'œil (`sessions.colDetails`, pas de nouvelle clé) ; la ligne entière ouvrait déjà le setup, l'œil le rend visible et s'allume au survol de la ligne.
- ✅ `tsc -b` OK, eslint OK, `npm test` 9120 OK. Non vu à l'écran.
- 📋 **Prochaine étape** : contrôle visuel par le mainteneur ; puis lot 6 de l'audit (6.1 à 6.6).

### 2026-12-04 (suite 9) — Détail de séance : pénalités et incidents en colonnes

- Retour d'essai du mainteneur (captures) : onglets Pénalités et Incidents en texte brut du jeu, noms décalés par la largeur des numéros.
- ✅ `lib/streamEvents.ts` : `parsePenalty` (reçue / purgée / non purgée à l'arrivée / disqualification), `penaltyReasonKey`, `penaltyTypeKey`, `parseIncident` (pilote, force, autre voiture ou objet), `incidentObjectKey`. Formes relevées dans la base réelle (445 pénalités, 15 654 incidents, toutes reconnues) ; une forme inconnue s'affiche telle quelle. Tests dans `postrace.suite.ts`.
- ✅ `SessionDetail.tsx` : `PenaltiesTab` (Temps, Pilote, État, Pénalité, Motif) et `IncidentsTab` (Temps, Sévérité, Pilote, Contact avec) ; `EventListTab` ne sert plus qu'au chat. La colonne « Type » des incidents disparaît (remplacée par « Contact avec »).
- ✅ **Deux compteurs faux corrigés** (`buildSummaries`) : les pénalités par pilote cherchaient `Penalty given to …`, forme absente des fichiers → toujours 0 ; les contacts entre deux voitures donnaient trois captures à l'ancienne expression et n'étaient pas comptés. Règle retenue : une ligne `received` = une pénalité ; un contact = une ligne, comptée pour le pilote qui la signale (83 % des contacts entre voitures sont signalés par les deux pilotes : compter aussi l'autre voiture doublerait).
- ✅ **Seuils de sévérité** : 20 / 50 mettaient presque tout en rouge (médiane réelle ≈ 360, 3ᵉ quartile ≈ 860). Désormais orange à partir de 200, rouge à partir de 1000 — choix de ma part, à ajuster.
- ✅ `CarNumber` : largeur minimale d'un numéro à trois chiffres (`min-w-8`), les noms restent alignés.
- ✅ `tsc -b` OK, eslint 0 erreur, `npm test` 9116 OK. **Non vu à l'écran** : pas de rendu contrôlé dans l'app.
- 📋 **Prochaine étape** : contrôle visuel par le mainteneur (onglets Pénalités / Incidents, tableau « Meilleurs tours par pilote ») ; puis lot 6 de l'audit (6.1 à 6.6).

### 2026-12-04 (suite 8) — Audit 3.4 et 3.11 : carburant, signe, départages

- **3.4, constat de l'audit en partie périmé** : `computeStrategy` ne lit pas une conso « sans garde ». Toute trame live passe par `enrichLive` (`api.ts` : `getData`, `onData` ; `widgetLink.ts`), qui applique `guardPerLap` avant tout consommateur — stratégie, ingénieur, overlays et page Live reçoivent déjà la valeur gardée. Rien à changer côté live.
- ✅ **3.4** Écart réel, sur les séances passées : la carte du détail de séance moyennait `fuel_used` sans filtre, le coach (`postrace-context.ts`) écartait ravitaillements et valeurs > 15 %. Une seule règle, `meanFuelUse` (`lib/utils.ts`) : tours valides, hors stands, conso exploitable (`usableFuelUse`). Libellé « Carb./tour » → « % réservoir/tour » (5 langues).
- ✅ **3.11** `formatSigned` : la meilleure progression du Dashboard ne peut plus s'écrire « +-3 ». Départages fixes dans `dashboard_stats` : favoris par ordre alphabétique, meilleur résultat et meilleure progression sur la séance la plus récente (et `class_position >= 1` pour la séance du meilleur résultat, comme pour le chiffre). Test `dashboard_ties_are_broken_the_same_way_every_time`.
- **3.11, constats non retenus** : pas de sentinelle 99 côté Rust (`best_finish` est une `Option`, `NULL` sans course) — le `< 99` du Profil était un reste sans effet, remplacé par `>= 1` ; l'égalité de flottants de `fastest_laps` compare une valeur stockée au `MIN` de la même colonne, donc exacte — laissée.
- ✅ `cargo test --lib` 261 OK, `tsc -b` OK, eslint 0 erreur. `npm test` : 9093 OK, **1 échec étranger à ce lot** — le garde « aucun secteur inventé » relève `src/__coachPreview.tsx`, fichier non suivi d'un travail en cours sur le Coach IA (autre session).
- ✅ **2.5** Migrations numérotées (`db.rs`) : `MIGRATIONS` + `run_migrations`, rang gardé dans `PRAGMA user_version`, une transaction par migration (rang compris). Migration 1 = tout ce qui était ajouté par les dix `let _ =` ; migration 2 = `FIX_LAP_VALIDITY` (ne tourne donc plus à chaque ouverture). Seule l'erreur « duplicate column name » est ignorée (cas normal d'une base neuve, `SCHEMA` créant déjà toutes les colonnes). ⚠️ **Changement de comportement** : toute autre erreur de migration remonte en `DbOpenError::Other` → l'app refuse de démarrer et laisse le fichier en place (avant : erreur avalée). Règle : ne jamais modifier une migration publiée, en ajouter une à la fin. Tests `migrations_bring_an_old_database_up_to_date_once`, `a_failing_migration_is_reported_and_rolled_back`.
- ✅ **2.7** `recompute_event_ids` : le regroupement reste calculé en mémoire sur tous les fichiers (il dépend de leur ordre), mais seules les lignes dont l'`event_id` change sont écrites ; les séances sont alignées sur leur fichier en une requête, seulement si elles diffèrent. Test `event_ids_are_only_written_when_they_change` (`total_changes()` stable sans nouveauté).
- ✅ `cargo test --lib` 264 OK. Non vérifié sur une vraie base existante ni dans l'app lancée.
- 📋 **Prochaine étape** : **essai réel sur une copie de `lmu_cache.db`** (ouverture d'une base existante : `user_version` passe à 2, rien n'est perdu) ; puis lot 6 (sécurité), 5.6 / 5.7, reste du lot 5, 1.2 / 1.6, lot 7.

### 2026-12-04 (suite 7) — Audit : points en attente de décision (2.2, puis lot 3)

- Décisions du mainteneur : traiter toute la liste en attente **sauf 1.1** (clé de signature : ne pas y toucher) ; purge = quarantaine 30 jours, refus au-delà de 50 %.
- ✅ **2.2** Purge des séances vides (`purge_empty_in`, `commands/indexer.rs`) :
  - chaque candidat encore présent est **relu** juste avant d'agir (`still_empty`) : retiré seulement s'il est toujours vide au sens du mode ; illisible → écarté ;
  - date de modification relevée à la précision du disque avant la relecture, recontrôlée après et au moment du déplacement (une réécriture dans la même seconde ne passe plus) ; un fichier réécrit entre-temps reste en place et sort de `purged_files` ;
  - **seuil** : refus d'un bloc si la purge retirerait plus de 50 % des fichiers indexés (`PURGE_MAX_SHARE_PCT`), sauf si elle porte sur 10 fichiers au plus (`PURGE_SHARE_FLOOR` — ajout de ma part, pour les petites bases) ;
  - **quarantaine** : les XML sont déplacés dans `{app_data}/purged/{date de purge}__{nom}` (copie + suppression si autre volume) au lieu de `remove_file` ; `clean_quarantine` efface ceux de plus de 30 jours, à chaque purge et à chaque `sync_index`.
  - Pas de bouton « restaurer » : pour reprendre un fichier, le remettre dans le dossier de résultats sous son nom d'origine puis « Réindexer tout » (`purged_files` le ferait sinon sauter).
  - Tests `purge_rereads_file_rewritten_in_the_same_second`, `purge_refuses_more_than_half_of_the_files`, `quarantine_is_emptied_after_thirty_days` ; `purge_skips_file_changed_since_scan` vérifie la quarantaine.
- ✅ **3.1** Une seule définition du tour valide : `models::is_lap_valid` (temps + 3 secteurs > 0, §3.2). `laps.is_valid` porte désormais cette valeur (avant : `lap_time > 0` seul) — le lecteur XML et `compute_aggregates` passent par la fonction. `db::fix_lap_validity` remet les bases existantes à niveau à chaque ouverture (sans réindexation). Côté interface rien n'est recalculé : `is_valid` est lu tel quel (graphique des tours, pastilles, régularité, débrief) ; la carte de performance de `SessionDetail.tsx` filtre maintenant sur `is_valid`. Pas de renommage en `is_timed` (écart avec l'audit) : personne n'a besoin de « chronométré mais invalide » ailleurs que par `lap_time > 0`. Test `timed_lap_without_sectors_is_invalid_everywhere`.
- ✅ **3.2** Un seul tour optimal : `SessionDetail.tsx` lit `optimal_lap` / `abs_best_sN` de l'indexation (son `theoBest` recalculé est supprimé). Optimal d'un combo = somme des meilleurs secteurs de toutes ses séances (`models::BestSectors`), sur le Dashboard **et** sur les Records (avant, Records prenait le plus petit des optimaux de séance → valeur plus haute que le Dashboard). Test `group_optimal_sums_best_sectors_across_sessions`.
- ✅ **3.5** Profil : la carte « Tours » devient « Tours parcourus » (tous les tours, anneau = part des valides) ; la sous-ligne du temps de piste dit « tours valides » (c'était « chronométrés » pour le même nombre). 5 langues.
- ✅ **3.6** Médiane : pas de nouveau champ, deux libellés. `median_lap` (Rust) = tous les tours chronométrés, stands compris → « Médiane (tous tours) » ; médiane de `lib/regularity.ts` (sans stands, invalides ni tours > 107 %) → « Tour médian (tours propres) ». Pas de test croisé Rust / TS.
- ✅ **6.7** Service communautaire (`community/api`) : `clientIp` ne lit plus que `X-Real-IP` ; `Permissions-Policy` envoyé par `secureHeaders` ; avatar relayé seulement en jpeg / png / webp ; commentaire de `steam.ts` aligné sur la base (HMAC toujours, SteamID64 tant que l'avatar est affiché, effacé avec `avatar_off`). **Non fait** : jeton sur `/register` (casserait les versions installées — à concevoir). 77 tests API OK. **À déployer** par le mainteneur.
- ✅ **6.8** `community/docker-compose.yml` : le dump quotidien est écrit en `pending.part`, vérifié (non vide, `pg_restore -l`), puis renommé ; dumps de 0 octet retirés ; anciens effacés seulement après un dump réussi. Syntaxe validée par `docker compose config`, **non exécuté**. Restent au mainteneur : chiffrement (`BACKUP_AGE_RECIPIENT` de `scripts/backup.sh`), sortie des dumps du poste, les six fichiers vides de `community/backups/`.
- ✅ **5.8** (page Classements, verrouillée — accord du mainteneur pour la seule partie invisible) : dans `ComboDetail`, les places recalculées par classe passent par `useMemo` (liste triée + `Map` temps → place, au lieu d'un `filter` par ligne à chaque rendu). Places identiques, ex-æquo compris (comparé à l'ancien calcul sur 800 lignes). **Non fait, sur décision** : pagination au-delà de 200 lignes, `React.memo` sur la ligne.
- **1.1** : laissé, sur décision.
- ✅ Page de retour Steam (`steamReturnPage`, `community/api/src/steam.ts`) : le bouton « Voir les classements » pointait sur `/` — la vitrine depuis que le site est unique — au lieu de `/classements.html`. Corrigé, test ajouté (78 tests API OK). Côté serveur : effectif au prochain déploiement, pas de ligne au changelog de l'app.
- ✅ `cargo test --lib` 260 OK, 9078 tests JS OK, `tsc -b` OK, eslint 0 erreur. **Non vérifié dans l'app lancée.**
- 📋 **Prochaine étape** : essai réel (purge sur une copie des XML, détail d'une séance avec tour coupé, Records vs Dashboard) ; réponse sur 5.8 ; déploiement du service communautaire.

### 2026-12-04 (suite 6) — Audit 3.8 : ordre des classes tranché

- ✅ Décision déléguée par le mainteneur (« au mieux d'après le jeu ou la vraie vie ») : **LMP2 ELMS avant LMP2 WEC** — §3.6 réécrit. Le code était partagé : WEC d'abord côté Rust, `classOrder`, contexte IA des records et filtre Live ; ELMS d'abord dans la doc, le Profil, les Setups, la page Classements et le site.
- ✅ Une table par langage (`CLASS_RANKS`) : `class_order_sql` remplace le `CASE` recopié du tri « Classe » des séances ; `Profile.tsx`, `Setups.tsx` et `records-context.ts` passent par `classOrder` (plus de listes recopiées). Page Classements et site **non touchés** (déjà dans cet ordre).
- Effet visible : Dashboard, détail de séance, tri « Classe » de la liste des séances et meilleurs temps listent la LMP2 ELMS avant la LMP2 WEC.
- Non changé : GT3 avant GTE (ordre V1), alors que la GTE est plus rapide — à revoir si voulu.
- ✅ `cargo test --lib` 254 OK, 9074 tests JS OK, `tsc -b` OK. Non vérifié dans l'app lancée.
- 📋 **Prochaine étape** : essai réel ; décisions restantes (3.1, 3.2, 3.5, 3.6, 2.2, 6.7, 1.1).

### 2026-12-04 (suite 5) — Audit : fichiers illisibles, lecture live, correctifs ponctuels (2.6, 4.3, 4.5)

- ✅ **2.6** Table `failed_files` (`filename`, `file_path`, `mtime`, `error`, `app_version`, `failed_at`). Un XML au contenu illisible y est noté ; la sync le saute tant que date, chemin **et version de l'app** sont inchangés (un lecteur corrigé dans une version suivante le retente). Oublié quand il redevient lisible ou disparaît du disque ; vidée par `reset_index` et au changement de joueur. Un fichier qu'on n'arrive pas à **ouvrir** (verrouillé, en cours d'écriture) ou une erreur d'écriture en base ne sont pas mémorisés : retentés au passage suivant. Test `unreadable_file_is_tried_once`.
- ✅ **4.3** `get_live_data` en `#[tauri::command(async)]` : la lecture complète de la mémoire partagée ne se fait plus sur le thread principal. **Écart voulu avec l'audit** : pas de retour « état par défaut » quand le flux est arrêté — les questions à la demande (spotter, coach vocal, Coach IA) appellent cette commande sans la page Live et n'auraient plus de données.
- ✅ **4.5** `from_hex` (`commands/ai.rs`) refuse tout ce qui n'est pas un chiffre hexadécimal (plus de panique sur une valeur non ASCII). Régie et serveur de widgets : l'arrêt attend la fin du thread d'écoute (`Running.accept`, ≤ 200 ms), le port est libre au retour ; `widget_server_stop` passe en `async`. `apply_section_updates` (`commands/setups.rs`) refuse une valeur contenant un caractère de contrôle, sans rien appliquer du lot.
- ✅ Notes de setup (accord du mainteneur) : `upsert_general_notes` applique lui-même `one_line_notes` — une seule ligne, `//` réduit à `/`, 1000 caractères au plus — donc aussi pour `set_setup_notes` et `create_setup` (avant : un saut de ligne ou `//` dans une note abîmait la ligne `Notes=` du `.svm`). Une note réduite à rien retire le paramètre. Test `raw_notes_cannot_break_the_file`.
- ✅ `cargo test --lib` 254 OK. Non vérifié dans l'app lancée.
- 📋 **Prochaine étape** : essai réel (réindexation complète, arrêt/redémarrage de la régie, note de setup sur plusieurs lignes) ; puis points en attente de la « suite 3 ».

### 2026-12-04 (suite 4) — Audit : indexation hors du thread principal (4.1, 4.2)

- ✅ **4.2** `sync_results_with` (`commands/indexer.rs`) : scan du dossier et lecture des XML **hors** du verrou SQLite ; écriture par lots de 25 fichiers (`SYNC_BATCH`), une transaction par lot ; `event_id` et liens de setups recalculés à la fin, même après un lot en échec. Trait `ConnSource` : même code sur une connexion en main (tests) ou sur `&DbState` (verrou repris à chaque étape). `sync_results(conn, …)` reste pour les tests.
- ⚠️ Conséquence : une indexation n'est plus UNE transaction. Un arrêt en cours laisse les lots déjà écrits (repris au passage suivant par la date de modification) ; pendant le passage, les séances neuves ont `event_id = 0` jusqu'à l'étape finale.
- ✅ **4.1** `sync_index`, `reindex_all`, `purge_empty_sessions`, `run_setup`, `scan_setups` : commandes `async` + `spawn_blocking` (`run_blocking`), l'état est repris par `AppHandle`. Garde `INDEX_GUARD` : une seule indexation / purge à la fois. Événement `index-progress` `{ done, total }` émis après chaque lot — **pas encore affiché** dans l'interface.
- ✅ Test `sync_releases_the_database_between_batches` (53 fichiers, 3 lots, base libre à chaque signal). `cargo test --lib` 249 OK, `tsc -b` OK. **Non vérifié dans l'app lancée** : à essayer sur une réindexation complète réelle (fenêtre qui reste peinte, overlays qui continuent de bouger).
- Non fait : la purge tient encore le verrou pendant ses vérifications de fichiers (courtes) ; `clear_index_cache` reste synchrone.
- 📋 **Prochaine étape** : essai en conditions réelles d'une réindexation complète ; barre d'avancement sur `index-progress` si voulu ; puis points en attente de la « suite 3 ».

### 2026-12-04 (suite 3) — Audit externe du 4/12 : premier tri, douze correctifs courts

**Source** : `AUDIT-2026-12-04.md` et `A-FAIRE-AUDIT-2026-12-04.md` (51 tâches, non versionnés). Une quinzaine de constats vérifiés dans le code : presque tous exacts, gravité surévaluée pour une app de bureau mono-utilisateur. Écarts relevés : `npm audit --omit=dev` donnait 2 vulnérabilités (pas 5) ; la clé de signature est ignorée par git et n'a jamais été commitée ; la contradiction d'ordre des classes (§3.6, ligne « `CLASS_ORDER` ») est une ligne de doc périmée face au code (`LMP2 WEC` = 2, `LMP2 ELMS` = 3), à trancher par le mainteneur.

Branche `audit/correctifs-rapides` (locale, non poussée), un commit par item :

- ✅ **1.5** `npm audit fix` : `i18next` 26.7.2, `cross-spawn` 7.1.2 → 0 vulnérabilité.
- ✅ **1.3 / 1.4** `release.yml` : job `release` sauté hors tag `v*` ; `permissions: contents: read` par défaut dans les deux workflows ; job `audit` dans `ci.yml` (`npm audit` bloquant à partir de `high`, `cargo audit` informatif). `target/` reste dans le cache de la release (le retirer = DuckDB recompilé à chaque version).
- ✅ **2.1** `reset_index` dans une transaction. **2.4** `PRAGMA busy_timeout=5000` (mono-instance et dédoublonnage de `setup_laps` non faits).
- ✅ **2.3** `scan_setups` : un `.svm` présent mais illisible garde sa ligne ; une date illisible n'annule plus le scan.
- ✅ **3.3** Constance : `consistencyPct` (`lib/regularity.ts`), `null` sans écart-type → « — » (plus de 100 % sur un tour). Convention population/échantillon non unifiée.
- ✅ **3.7** `lib/streamEvents.ts` (`isPenaltyOf`, `isContactOf`) : nom en tête de ligne + verbe (`received` / `served` / `finished before`), format relevé dans les fichiers de résultats. À noter, non modifié : une pénalité reçue puis purgée compte toujours pour deux lignes.
- ✅ **3.9** Départage `s.id, r.id` sur tous les tris de la liste des séances. **3.10** `versions_at_least_sql` : filtre « version ≥ » par `compare_versions` (séances, records, « mes combos »).
- ✅ **4.4** `lock().unwrap()` → `unwrap_or_else(|e| e.into_inner())` (saisie vocale, STT, assets, serveur de widgets).
- ✅ **5.5** `lib/listenerBag.ts` : écouteurs retirés même si le composant est démonté avant la fin de `listen()`.
- ✅ Changelog 1.0.11 (`dev`), section « fixed ». `tsc -b` OK, lint 0 erreur (6 avertissements existants), 9065 tests JS OK, `cargo test --lib` 248 OK. Non vérifié dans l'app lancée (ni `npm run build`).
- ⏳ **En attente d'une décision du mainteneur** : définition unique du tour valide (3.1), tour optimal (3.2), compteur « Tours » du Profil (3.5), deux médianes (3.6), ordre des classes (3.8), purge avec quarantaine (2.2), SteamID (6.7), clé de signature (1.1 : régénérer la paire impose une version-pont signée par l'ancienne clé).
- ⏳ **À vérifier** : `community/backups/` n'a plus de dump depuis le 2/10 et contient six fichiers de 0 octet (6.8).
- 📋 **Prochaine étape** : relire et fusionner `audit/correctifs-rapides` dans `main` ; trancher les points en attente ci-dessus ; ensuite commandes d'indexation hors du thread principal (4.1, 4.2).

### 2026-12-04 (suite 2) — Préparation du US Track Pack 3 (sortie le 8/12 avec LMU V1.5)

**Annonce officielle (3/12)** : Watkins Glen (tracés GP et court) et Indianapolis Motor Speedway (tracé routier, pas l'ovale), le 8/12/2026 avec la V1.5 (départs par catégorie, voix du directeur de course, refonte RaceControl.gg, écran Daily Race, réseau).

- ✅ `public/data/circuits.json` : drapeau `indianapolis` → us (`watkins`/`glen` y étaient). Liste `circuits` (noms de dossiers de setups) non touchée : noms exacts inconnus avant la sortie.
- ✅ `src/lib/racePlan/sun.ts` : Watkins Glen, Indianapolis, et aussi Daytona et Laguna Seca qui manquaient (pas de lever/coucher du soleil dans le plan de course).
- ✅ `src/lib/engineer/forecast.ts` : alias de dossiers `watkins`, `ims` (à confirmer).
- ❌ Noms de virages Watkins Glen **non ajoutés** : numérotation ambiguë (Bus Stop non numéroté sur les cartes du circuit, 11 virages GP / 7 court, sources contradictoires) → règle §7 « numérotation ambiguë = non listé ». Indianapolis : version du tracé routier du jeu inconnue.
- ✅ Changelog 1.0.11 (`dev`). `tsc -b` OK, lint 0 erreur (6 avertissements existants), 9035 tests OK.
- ✅ Liste des vérifications du 8/12 : section « 00000 » en tête de `VALIDATION-EN-JEU.md` (sessions par tracé, fichiers à ramener, intégration, risques V1.5).
- 📋 **Prochaine étape (8/12, suivre `VALIDATION-EN-JEU.md` § 00000)** : `TrackVenue` / `track_course` exacts → `TRACK_MAP` / `COURSE_MAP` d'`ohne_speed.ts` (tracé court ≠ GP) ; tracés embarqués `src-tauri/src/data/tracks/*.json` + `BUNDLED_TRACKS` (`live.rs`) + `community/site/assets/tracks.js` ; noms des dossiers de setups (`circuits.json`, `FOLDER_ALIASES`) ; détection des virages. Tester la V1.5 : départ par catégorie (détection grille/départ de `live.rs`), doublon voix du directeur de course / nos annonces SC et pénalités, REST et mémoire partagée.

### 2026-12-04 (suite) — CI Rust réparée, retours sur la 1.0.10

- 🐛 **CI Rust en échec depuis le 21/11** (et donc release 1.0.10 jamais construite) : le binaire de test sortait en `STATUS_DLL_NOT_FOUND`. Cause : la nouvelle disposition « build-dir » de cargo (stable récente, CI) place l'exe de test sous `target/<profil>/build/<pkg>/<hash>/out/`, alors que `build.rs` copiait les DLL vosk/sherpa via `OUT_DIR.ancestors().nth(3)` (faux dans la nouvelle disposition) et que seul le dossier vosk était dans le PATH (link-search). Correctifs : `build.rs` remonte jusqu'au dossier `build` et déclare aussi `resources/stt/sherpa` en link-search ; `ci.yml` ajoute les deux dossiers au PATH de `cargo test`. En local (Rust 1.100) l'ancienne disposition masquait le problème.
- 🐛 Test `closed_port_is_unreachable` instable en parallèle (port libéré repris par un mini serveur d'un autre test) : il retente sur 5 ports. 243 tests OK.
- ✏️ Titre des nouveautés 1.0.10 : « L'ingénieur lit le jeu » → « Notre plus grosse mise à jour » (aligné sur la vidéo), intro qui liste Studio, ingénieur, setups, débrief, régie, overlays (5 langues).
- ✏️ Config : la carte « Mes outils » ouvre la liste des outils dépliée (même lanceur coupé) ; l'état déplié n'est plus retenu (`lmu-launcher-open` supprimé) : la liste est repliée à chaque retour dans la Config. Décision : la mémoire des filtres ne concerne pas la Config.
- Le tag `v1.0.10` (aucune release publiée) doit être déplacé sur le commit du correctif pour relancer la release.
- ✅ Tag `v1.0.10` déplacé sur `52e3641` (accord de Cris), CI verte, release relancée.
- 🎬 Vidéo 1.0.10 revue avec Cris : ordre ingénieur (annonces) → répondant → setups → débrief → Live + tablette → overlays VR/OBS (BETA, nouvelle scène) → classements communautaires du site (nouvelle scène, capture EN sombre du site en ligne) → configuration (coach IA + lancement des outils) → télémétrie Studio en dernier → fin. 88,5 s ; timings centralisés dans `gen.py` (`ORDER` en temps de musique) → `vo/timing.json` lu par `vo-build.sh` et `subs.py`. Voix tablette/overlays/classements/config régénérées (clé Cartesia 1 épuisée, clé 2 utilisée). Chapitres YouTube : 0:00, 0:27, 0:42, 0:56, 1:11. Cris fera des captures vidéo en jeu ce soir.
- ✅ **Brouillon de release v1.0.10 prêt** (`.exe`, `.sig`, `latest.json` 1.0.10). Notes complètes trop longues pour GitHub (227 000 car. > 125 000) : le brouillon porte FR + EN, et une ligne renvoie ES/DE/IT vers la fenêtre « Nouveautés » de l'app. Pas de lien vers le changelog du site : cette page lit les notes sur GitHub, elle n'aurait que FR/EN. Pas de redéploiement du site nécessaire pour le nouveau titre.
- ✅ **Vidéo** : diapo Live/tablette, image en double corrigée (`tablet-dark.png` provisoire = carte Live, à remplacer par la vraie capture tablette) ; setups, « no AI needed » retiré (titre « Two setups, side by side », voix off 5 langues régénérée « côte à côte », fiche YouTube, `ANNONCES-1.0.10.md`).
- ✅ **Vidéo 1.0.10 publiée sur YouTube** (https://youtu.be/zzeHS1HGKmE, publique le 2026-12-04 à la demande du mainteneur, release GitHub déjà publiée) : rendu provisoire (images provisoires), titre, description et chapitres EN, tags, langue anglaise, miniature « BIGGEST UPDATE! » (`youtube/miniature.jpg`, écrans de nouveautés seulement). Titre et description FR/ES/DE/IT dans Studio › Langues (titres DE/IT raccourcis sous 100 caractères dans `fiche.md`). Restent à faire par le mainteneur (sélecteurs de fichiers) : pistes audio `out/audio-xx.wav`, sous-titres `youtube/subs-xx.srt`, (la description annonce 5 pistes audio : à ajouter vite).
- ✅ **Annonces simplifiées** (`ANNONCES-1.0.10.md`) : Discord en 5 messages courts au format de la 1.0.9, forum EN court ; lien vidéo à compléter.
- ✅ **Discord** : 5 messages postés dans #annonces (2026-12-04, 11 h), lien GitHub entre `< >` pour ne garder que l'aperçu YouTube.
- ✅ **Pistes audio FR/ES/DE/IT** importées sur YouTube (traitement en cours chez YouTube).
- ✅ **Lien direct de l'installeur** (`releases/download/v1.0.10/LMU.Stats.Viewer_1.0.10_x64-setup.exe`) à la place de `releases/latest` dans les 5 messages Discord (modifiés) et dans tout `ANNONCES-1.0.10.md`.
- ✅ **Overtake** : message de mise à jour FR + EN rédigé (section 5 de `ANNONCES-1.0.10.md`, même format que la 1.0.9), à poster par le mainteneur.
- ✅ **Vidéos de présentation (7/11) → une seule vidéo multilingue** : pas de fusion possible des vues/commentaires sur YouTube. Vidéo principale = EN (176 vues). Voix FR/ES/DE/IT recalées scène par scène sur le montage EN de 81 s (script `realign.py` du scratchpad : passage parlé de chaque scène placé au début de la scène EN, resserré de 12 % max, débordement < 1 s), mixées sur le fond EN sans voix (`work/pres-bed`) → `brag-output/work/pres-multi/audio-{fr,es,de,it}.wav` (81 s, −15,8 LUFS comme les originaux). À faire : import des pistes sur la vidéo EN, titres/descriptions FR/ES/DE/IT, passage des 4 autres en non répertoriée + commentaire épinglé.
- ✅ **Site** : « Captures » et « Installation » retirés du menu (`community/site/assets/site.js`, `NAV`) ; sections conservées sur la page d'accueil ; `site.js?v=83` sur toutes les pages (classements/combo/pilote étaient en v82). Déployé le 2026-12-04 (11 h 39), vérifié en ligne.
- 📋 **Prochaine étape** : pistes audio de la présentation sur la vidéo EN ; poster la mise à jour sur Overtake (version `1.0.10`) ; sous-titres `subs-xx.srt` (facultatif) ; forum LMU et Reddit si voulu. Plus tard : captures réelles (`-Set new`, tablette, Studio) et vidéos en jeu, nouveau rendu et remplacement de la vidéo.

### 2026-12-03 — Revue des sources créditées et mises à jour (non commité)

**Demande** : vérifier si les sources de la carte Crédits ont des mises à jour utiles. Revue précédente : 2026-10-17 (circuits), 2026-10-21 (IA gratuites).

- ⏳ **Unleashed Drivers** : playlist à 46 vidéos (45 dans l'app). Seule nouveauté : « UPDATED Le Mans Lap Guide (GT3) » `UMQXf24G33I` (2026-10-22, 17 min, sous-titres auto) ; l'ancienne `HVb9K1uodtA`, encore pointée par `video-guides-data.ts`, est renommée « CHECK UPDATED LAP GUIDE ». À remplacer (URL + transcription).
- ⏳ **HYMO Academy** (150 dernières vidéos) : combos absents de l'app — Fuji Hypercar `a76E4Klf-f0` (2026-10-13), Paul Ricard Hypercar sans variante `goSvYCYMZgg` (2026-11-24 ; `-7_jyUlbwqc`, même titre, a une description « LMGT3 » : à regarder avant de la classer), Bahrain Paddock LMP3 `C3jJKyT0KGU` (2026-11-18). Rééditions de combos déjà pointés (Silverstone GT3/Hypercar du 2026-12-01, Barcelone Hypercar, LMP3 Sebring/Spa/Monza/Fuji/Portimao) : anciens liens toujours en ligne. Portimao Hypercar : seulement un guide « Genesis GMR » (voiture précise).
- ✅ **GO Setups** : rien de nouveau hors combos déjà couverts par Unleashed. Aucune vidéo LMP2 pour Imola, Interlagos, COTA, Barcelone, Paul Ricard, Silverstone, Long Beach.
- ✅ **OhneSpeed** : feuille du 2026-12-01, patch « 1.4+ », même structure (26 colonnes). Elle couvre désormais Long Beach et Road Atlanta → références affichées sans changement de code (`TRACK_MAP` les prévoyait ; son commentaire « tant qu'elle ne couvre pas » est périmé). Lignes sans correspondance dans `COURSE_MAP` : Paul Ricard (1A), Paul Ricard (3A), Silverstone (National), Silverstone (International) — nom `TrackCourse` du jeu inconnu de la base.
- ✅ **ApexPoints** : toujours 12 circuits, 81 virages ; Road Atlanta toujours faux (T3 « Bus Stop », T10A à fond). Rien à reprendre.
- ⏳ **awesome-free-llm-apis** (données du 2026-11-15, commits jusqu'au 2026-11-30) : **Ollama Cloud retiré le 2026-10-29** (plus d'offre gratuite sur sa page de tarifs) alors qu'il est dans `FREE_PROVIDERS` ; LLM7 ne documente plus son accès gratuit (appel sans clé encore en HTTP 200 ce jour, `gpt-oss:20b`), `DeepSeek-V4-Flash-0731` de son repli est passé en palier `pro` ; OVHcloud annonce la fin de `Mistral-Small-3.2-24B-Instruct-2506` (modèle de repli de l'app) au 2026-11-04, mais il répond encore (HTTP 200 ce jour) ; Kilo : `nemotron-3-super-120b-a12b:free` du repli absent du catalogue. Nouveaux : AxForge (UE, 3 M tokens / 30 j, carte demandée), Gonka Broker (SMS), Runcrate (connexion GitHub). Limites Groq inchangées (30 req/min, 1 000 req/jour).

**Fait (feu vert du mainteneur le jour même)**
- ✅ `video-guides-data.ts` : Le Mans GT3 → `UMQXf24G33I` ; transcription remplacée dans `video-transcripts-data.ts` (19,8 k car., sous-titres auto nettoyés). Ajouts HYMO : Fuji Hypercar, Bahrain Paddock LMP3 (`layout: "Short"`, comme le guide GT3 du même tracé).
- ❌ **Paul Ricard Hypercar HYMO non repris** : hotlap muet, titre sans variante, tracé impossible à confirmer (lecteur YouTube illisible depuis l'outil) → règle « Références circuit ». À regarder à la main : `goSvYCYMZgg`.
- ✅ **Ollama Cloud** : sorti de `FREE_PROVIDERS` et de `FREE_SECTION_PROVIDERS`, `freeTier` retiré, ajouté en fin de `PROVIDERS` (id `ollama-cloud` inchangé : les cartes déjà configurées passent dans la section classique). Retrait repris de la liste, non vérifié avec une clé.
- ✅ **Modèles de repli** (appels réels sans clé, HTTP 200) : OVHcloud `Meta-Llama-3_3-70B-Instruct` (bascule + tête de liste, `Qwen3.8-27B` ajouté) ; Kilo et OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free` ; NVIDIA NIM `nemotron-3-ultra-550b-a55b` et `nemotron-3.5-lightning-30b-a3b` (présents au catalogue, non appelés faute de clé) ; LLM7 `codestral-latest` à la place de DeepSeek (au catalogue en palier `turbo`, mais l'appel de test a répondu 429).
- ✅ **Contrôle de publication** : case « Sources créditées revues » ajoutée à `RELEASE.md` § A.6 (demande : « ajoute ça au contrôle de publication, pour les prochaines fois »).
- ✅ Tests `veille.suite.ts` (+4) et `freeai.suite.ts` ; `npm test` : 9 602 réussis, 0 échec ; `tsc -b` sans erreur. Changelog 1.0.10 (5 langues). Rien vérifié dans l'app lancée.
- 📋 **Prochaine étape** : ouvrir Config › Coach IA dans `npx tauri dev` pour voir Ollama Cloud dans la liste classique ; regarder la vidéo Paul Ricard Hypercar pour trancher son tracé ; proposer le commit.

### 2026-12-03 — Config : refonte « lisibilité » (vue d'ensemble, recherche, 6 menus, non commité)

**Demande** (Cris) : « s'il faut changer tout pour une meilleure lisibilité, propose » ; proposition en 3 étapes, réponse « tout ».

- ✅ **Navigation** : `lib/configNav.ts` (`CatId`, `resolveCat` avec la table des anciens menus, `readMoreOpen` / `writeMoreOpen`). Liens internes `?cat=coach` (Coach IA) passés en `?cat=ai` (AICoachPanel, HelpModal, GuidedTour), qui ouvre Coach › `cfg-ai`.
- ✅ **Vue d'ensemble** (`config/ConfigHome.tsx`) : 6 cartes avec l'état actuel et un bouton qui ouvre le menu et descend à la section.
- ✅ **Recherche** (`config/ConfigSearch.tsx`) : titre + explication au survol, sans accents, 12 résultats max ; un clic ouvre le menu, déplie « Plus de réglages » sans l'enregistrer si le réglage est fin, fait défiler et entoure le réglage. Index `lib/configSearchIndex.ts` (181 réglages) généré par `python scripts/gen-config-search.py` — **à relancer après tout ajout de réglage**.
- ✅ **ConfigV2** : 7 entrées de menu, `PageSection` pour chaque bloc (`cfg-voice`, `cfg-announces`, `cfg-talk`, `cfg-ai`, `cfg-setups`, `cfg-community`, `cfg-regie`, `cfg-maintenance`, `cfg-tools`, `cfg-credits`), onglets audio supprimés (la voix, ce qu'il dit, lui parler à la suite sur Ingénieur radio ; conseils de pilotage sur Coach, avec renvoi vers la voix si elle est coupée), `CollapsibleSection` toujours à plat, bouton « Plus de réglages » / « Moins de réglages » (radio, coach, avancé) à la place de l'interrupteur expert. Phrase de description par page (`config.pageDesc_*`).
- ✅ i18n 5 langues (`config.nav*`, `pageDesc_*`, `home*`, `search*`, `moreSettings*`, `coachTips*`). Changelog 1.0.10 : l'entrée mise en avant décrit la refonte (l'ancienne parlait du mode expert) ; phrase sur les onglets audio retirée.
- ✅ Tests : section « config — menus et anciens liens » dans `pagestate.suite.ts` (anciens liens, taille de l'index, au moins un réglage par menu). tsc, eslint, `npm test` (9 578) OK.
- ⏳ **Pas encore vu à l'écran** : l'accès à la fenêtre de dev n'a pas pu être accordé pendant la session (l'app installée 1.0.9 porte le même nom).
- ⏳ Nettoyage possible : clés `config.simpleHidden` / `expertMode*` et `expertMode` du store (encore lu une fois pour la migration).
- ✅ **Après coup d'œil dans l'app** (Cris : « trop bordélique encore », « toute la Config », « mais surtout la voix ») :
  - Vue simple d'Ingénieur radio : dans « Ce qu'il dit », seule la question Auto / Personnalisé, en premier (records, bips, groupes d'annonces et liste sous « Plus de réglages ») ; un seul test de l'ingénieur (`EngineerTester` en réglage fin) ; texte de la carte Personnalisé sans « mode expert ».
  - Voix : la voix naturelle choisie = une ligne d'état (installée · Tester) au lieu du grand encadré ; « Piper actif », vitesse de parole et bandeau de téléchargement Piper (si la voix choisie n'est pas l'ordinateur) passent en réglage fin.
  - **Style « une option = une ligne »** dans toute la Config, en CSS limité à `#config-content` (`index.css`) : lignes marquées `cfg-row` (ToggleRow, SettingRow, Row des annonces, Row de Communauté, lignes faites main de ConfigV2), icône masquée, description (`cfg-desc`) masquée et reprise dans le « ? » quand l'option n'a pas d'explication propre, sauf pour une option grisée ; les lignes qui se suivent forment un seul bloc. L'assistant de premier lancement garde ses descriptions.
  - ⚠️ Incident : un script a vidé `components/config/VoiceSetupRows.tsx` (non suivi par git). Reconstruit depuis la version commitée de `ConfigV2.tsx` (blocs extraits le 23/11, même script) + retouches du 03/12 (aide « ? ») ; numéros de ligne identiques aux relevés du matin, tsc / eslint / tests OK. Les scripts de patch écrivent désormais tout à la fin, après vérification.
  - ✅ **Vu à l'écran** dans `npm run tauri dev`, page par page, puis corrigé (la fenêtre qui bloquait était la boîte « Erreur système » d'une copie de l'exe lancée sans ses DLL ; ne jamais ouvrir l'exe de dev par `open_application`).
  - `Separator` de ConfigV2 est un espace local (`div h-2`), pas le trait Radix : classe `cfg-sep`, masquée entre deux `cfg-row` (les modules du menu, langue / fuseau forment un bloc). Emplacement d'icône de `SettingRow` marqué `cfg-icon` (masque aussi les emojis).
  - Affichage : « Niveaux des pilotes » = intertitre + 3 lignes (`ClassementOptions` en `cfg-row`, explications sous le « ? »).
  - Le jeu et moi : bandeau d'auto-détection affiché seulement si un champ n'est pas détecté ; explications des dossiers sous le « ? » ; Objectifs + Succès en un bloc.
  - Partager : « Partager mes meilleurs tours » en ligne ; Régie : « Activer la régie » + Port en un bloc, les 4 remarques seulement régie en marche.
  - Avancé : lanceur d'outils réduit à une ligne « Lancer mes outils avec LMU » (liste, suggestions et remarques une fois activé) ; diagnostic du PC = une ligne avec son bouton ; capture brute et rejeu sous « Plus de réglages » (`DiagnosticsRows basic`, restent visibles si une capture ou un rejeu tourne).
  - Index de recherche régénéré (185 réglages). tsc, eslint, `npm test` (9 578) OK.
  - Cris : « Modules du menu, il faut réduire ce type de liste par défaut » → liste repliée derrière une ligne « 8 pages sur 8 affichées dans le menu · Modifier » (`modulesOpen`, non retenu) ; la recherche d'une page du menu la déplie.
  - Cris : « fais un menu Régie tablette à part » → **7 menus** : `regie` ajouté à `CatId` (`configNav.ts`), entrée de menu (icône tablette), page dédiée (`RegieSettings`, explication passée dans `config.pageDesc_regie`) ; `?cat=regie` (bouton du Live) ouvre ce menu ; Partager = communauté seule. Index de recherche (`gen-config-search.py` : RegieSettings → `regie`), test des liens et changelog (« 7 menus ») mis à jour.
  - Cris : « oui, replie-les » → composant `FoldList` (ConfigV2) : ligne de résumé (« 6 réglages · Modifier ») + lignes masquées par `hidden` (toujours dans la page : la recherche les trouve, ouvre la liste via `data-fold` puis entoure le réglage). Appliqué à Modules du menu, Live / overlays / stands, Analyse (avec Niveaux des pilotes). Jonction en CSS (`cfg-fold-head` / `cfg-fold-body`). Changelog : une phrase sur les listes repliées. Vu à l'écran, recherche « nord » OK.
  - Cris : « il faut changer des couleurs ou styles de polices, on confond tout » → 3 niveaux distincts : intertitres de section (`PageSection`, gros, trait au-dessus) ; titres de groupe en petites capitales grises (`h3` d'Affichage, `h4` Niveaux, `Group` de LabSettings, titre des `CollapsibleSection` à plat) ; ligne de résumé des listes repliées sur fond gris, texte gris ; options en noir sur blanc. Vu à l'écran (Affichage, Ingénieur radio).

- ✅ Menu renommé « Le jeu et moi » (demande de Cris), 5 langues.
- ✅ Cartes de la vue d'ensemble : titres parlants (« Annonces » ne disait rien) → Le jeu et moi, Voix de l'ingénieur, Infos de course, Conseils par virage (`config.home*`, 5 langues ; « Ce que dit l'ingénieur » / « Conseils de pilotage » jugés confus par Cris : tous deux sont dits par l'ingénieur). Titre de section Coach aligné (`coachTipsTitle`).
- ✅ Ordre du menu : Régie tablette avant Partager (demande de Cris).
- ✅ « Conseils par virage » déplacé de Coach vers Ingénieur radio, entre Infos de course et Lui parler (`tabCoach` = radio, ancre `cfg-tips`, carte de la vue d'ensemble pointée dessus) — choix de Cris. Page Coach = Coach IA seul, sans « Plus de réglages » (`CATS_WITH_MORE` = radio, advanced) ; descriptions `pageDesc_coach` / `pageDesc_radio` / `moreSettingsDesc_radio` mises à jour, index de recherche régénéré. Clés orphelines possibles : `coachTipsNeedVoice`, `moreSettingsDesc_coach*`.
- ✅ « Outils & diagnostic » devient un menu à part (`tools`, entre Partager et Avancé, icône stéthoscope) : lanceur, diagnostic du PC, rapport de bug ; « Plus de réglages » y montre captures, rejeu et banc de rejeu. Ancien lien `?cat=tools` → ce menu. Avancé = Maintenance + version + crédits. Index de recherche régénéré (183).
- ✅ Voix de secours (voix de l'ordinateur derrière la voix naturelle ou en ligne) repliée en une ligne « Sert seulement pour les noms et les réponses libres · Modifier » ; affichée telle quelle quand la voix de l'ordinateur est la voix choisie (`FoldList unfolded`, clé `voiceBackupSummary`).
- ✅ Voix en ligne : encadré visible « pourquoi préparer » (`cloudVoicePrepWhy`, `CloudVoicePrepare.tsx`) tant que la voix n'est pas prête ni en préparation.
- ✅ Titres de groupe (PRÉFÉRENCES, VOIX DE L'ORDINATEUR…) trop pâles (retour de Cris) : passés en orange gras (`text-primary font-bold`) au lieu de gris.
- ✅ Le jeu et moi : libellés des champs (nom, dossiers) au même style que les options (`text-sm font-medium`, au lieu de petit gris) ; Objectifs + Succès collés en un bloc (wrapper `mt-6` retiré de `WeeklyGoalsSetting`).
- ✅ Ingénieur radio, voix coupée : la page s'arrête à l'interrupteur (demande de Cris) — plus de texte d'aide ni des 4 réglages à bips (record, freinage, angle mort, repères de revue), accessibles voix allumée. **Conséquence** : ces bips ne se règlent plus voix coupée. Clé orpheline : `voiceOffHint`.
- ✅ **Ingénieur radio pas à pas** (demande de Cris : « phase par phase ») : 5 étapes numérotées (`RadioStep` : voice, sound, announces, tips, talk ; ancres `cfg-voice`, `cfg-sound`, `cfg-announces`, `cfg-tips`, `cfg-talk`), une seule ouverte (`StepHeader`), bouton « Suivant : … » en bas de chaque étape, choix actuel affiché à droite des étapes fermées (voix choisie, effet radio, preset d'annonces, présence du coach). « Son et effet radio » sorti de l'étape voix ; « Piper actif » retiré ; « Ce qu'il dit » renommé « Infos de course ». Recherche : ouvre l'étape de l'ancre, ou essaie les étapes une à une pour un réglage cherché par son nom. L'étape ouverte n'est pas retenue (revient à 1 à chaque visite).
- ✅ Suite (retours de Cris) : étape **Voix de secours** à part (n° 2, seulement si la voix naturelle ou en ligne est choisie ; numérotation calculée sur les étapes visibles) ; boutons « Suivant » **retirés** ; **« Plus / Moins de réglages » retiré d'Ingénieur radio** (`CATS_WITH_MORE` = tools, advanced) — tout est rangé dans les étapes ; voix Piper **imposée**, plus de liste de voix ni de choix du moteur (`VoiceDownloads variant="single"` : une ligne « Voix : Pierre · Installée · Tester » ou « Télécharger » ; locuteur imposé `DEFAULT_SPEAKER` = fr → pierre, sélectionné d'office ; le choix du moteur ne reste visible que si la voix Windows est réglée, pour revenir à Piper) ; « Annonces de course » (RadioExtras) au format titre de groupe + ligne repliée, lignes collées ; libellé « Voix naturelle à télécharger » sur la ligne vide du paquet ; « Ce qu'il dit » → « Infos de course ». Prénoms des voix (décision de Cris : pilotes connus, même prénom dans toutes les langues) : **Derek** (naturelle), **Henri** (ordinateur), **Allan** (en ligne) — Bell, Pescarolo, McNish, légendes du Mans (Jacky et Tom refusés, puis Ayrton et Niki : « prénoms F1 »), `lib/voiceNames.ts` ; titres des cartes de l'étape 1, valeur de l'étape fermée, carte de la vue d'ensemble, ligne « Voix : Henri », guide. Nom d'affichage seulement (FR ordinateur = Piper UPMC « Pierre »).
- ✅ **Aide de l'ingénieur** à l'activation de « Ton ingénieur te parle en course » (demande de Cris) : `EngineerGuide` (4 écrans : ce qu'il fait, 3 voix, ce qu'il dit, lui parler ; `engineerGuide.*` 5 langues), même gabarit que l'aide de la voix IA (`StepGuide` commun dans `CloudVoiceGuide.tsx`). Ne s'ouvre pas si la modale « voix à télécharger » s'ouvre à la place. Lien « Comment ça marche ? » sous l'interrupteur pour la revoir.
- ✅ Vérifié à l'écran (app relancée) : cartes Derek / Henri / Allan, guide, étape Voix de secours. Retours traités dans la foulée : « Phrases préparées » (Piper et voix en ligne) **masqué quand tout est prêt** ; « … prêtes avec Henri » (prénom d'affichage) ; **cadre orange autour de l'étape ouverte** (en-tête + contenu, mesuré après rendu : `stepBox`, `useLayoutEffect` + `ResizeObserver`, car le contenu d'une étape n'a pas de conteneur commun) ; « Tester » du profil radio joue une phrase du paquet (drapeau vert, `getMessageText`) pour que Derek la dise lui-même au lieu de Piper.
- ✅ Menu **Setups** à part (après Affichage) : options de la page Setups et du setup en piste (`LabSettings`), ancien lien `lab` redirigé ; Planche illustrée confirmée en place (onglet « Planche » de la fiche setup). Chevron retiré de l'étape ouverte de l'Ingénieur radio (une étape ne se replie pas).
- ✅ « Tester » sous la carte de la voix choisie (`ChoiceCards` prop `below`) : Derek (`VoicePackRow`) et Henri (`VoiceDownloads single noName`) ; en secours, la ligne « Voix : Henri » reste dans l'étape 2. Vérifié à l'écran pour Derek et l'étape 2 ; Henri choisi pas testé à l'écran (aurait changé la voix de l'utilisateur).
- ✅ Vue d'ensemble refaite : 3 cartes (Le jeu et moi, Ingénieur radio, Coach IA ; cartes Infos de course, Conseils par virage et Version retirées) + groupe « Allumer ou couper » (ingénieur — coupe aussi les raccourcis directs —, régie tablette ; seulement les fonctions principales, sans effet radio, demande de Cris : pas d'indexation ni de mises à jour ici). **Régie tablette activée par défaut** : `useRegieAutostart` démarre sauf si `regie_enabled = "0"` (serveur LAN protégé par code, écoute sur l'IP locale). Vérifié à l'écran.
- ✅ « Plus de réglages » supprimé partout (`CATS_WITH_MORE = []`, `MORE` vide dans `gen-config-search.py`) : chaque page montre tout ; changelog ajusté.
- ✅ Avancé harmonisé : `PageSection` en titre de groupe orange (comme partout), `ActionRow` / Version / Notes de version / Vérifier les mises à jour en lignes `cfg-row` jointes (même bloc que les interrupteurs), crédits dans une liste encadrée. Vérifié à l'écran.
- ✅ Voix choisie : coche verte + « Tester » à côté du prénom dans la carte (`ChoiceCard.extra`, carte devenue `div role=radio` pour accepter un bouton) ; la ligne sous la carte ne sert plus qu'au téléchargement / à la mise à jour. Le bouton « Supprimer » de la voix naturelle n'est plus affiché ici. Vérifié à l'écran (Derek).
- ✅ Effet radio retiré de la vue d'ensemble ; Mises à jour auto et Indexation automatique restent dans Avancé (déplacement vers Le jeu et moi annulé à la demande de Cris).
- ✅ Guides pas à pas (`StepGuide` : ingénieur, voix en ligne) refaits plus sobres et plus larges (max-w-3xl) : étapes numérotées à gauche, texte à droite, liste simple, compteur en pied ; plus de pastille d'icône ni de sur-titre. Pas encore vu à l'écran.
- ✅ Allan choisi : coche verte + « Tester » à côté du prénom seulement si la voix est préparée (`CloudVoiceQuick`, hook interne `useCloudPrepPlan` partagé avec `PrepareVoice`) ; le test lit une phrase du cache (pas d'appel payant).
- ✅ Débit des annonces : Phases de course, Limiter le bavardage et Questions de préférences toujours visibles, en fin de liste « Quand l'ingénieur parle » ; un clic sur « Complet » les coupe, « Ingénieur » les rallume, en rallumer une repasse en « Ingénieur » (`pickRadioMode` / `setEngineerLimit` dans ConfigV2 ; le moteur les ignorait déjà en Complet). L'interrupteur reflète donc toujours l'état réel (Cris : « grisé mais actif, pas logique »).
- ✅ « Ton prénom à la radio » : mention « dit par Henri » / « dit par Allan » (la voix naturelle ne sait pas dire un prénom), `radioDriverNameVoice`.
- ✅ « Phrases variées (via IA) » (groupe Phrases du coach) sorti de l'étape « Conseils par virage » (annoncée « sans IA ») : déplacé dans la page Coach, sous l'interrupteur du coach IA, affiché seulement quand il est activé.
- ✅ Guides pas à pas : taille fixe d'une page à l'autre (toutes les étapes superposées dans la même case de grille, une seule visible).
- ✅ Étape « Lui parler » harmonisée : reconnaissance vocale en cartes (`SpeechModels cards`, coche verte dans la carte choisie, téléchargement sous la carte) ; ligne d'état « Reconnaissance vocale active » et paragraphe d'explication retirés ; toutes les lignes en `text-sm font-medium` (touches, mode du « Parler » avec son explication sous le « ? »), Reconnaissance et Bips joints au même bloc. Vérifié à l'écran.
- ✅ Étapes de l'Ingénieur radio repliables : un clic sur l'étape ouverte la referme (`radioStep` peut valoir `null`), chevron revenu (vers le haut quand ouverte). Pas encore vu à l'écran.
- ✅ « Mode du Parler » : l'aide du « ? » décrit les deux modes (Maintenir et Bascule), `HelpTip` en `whitespace-pre-line`.
- ✅ Infos de course : choix Auto / Personnalisé et liste des annonces dans un seul bloc encadré ; la liste n'apparaît qu'en Personnalisé, sans ligne de résumé « Modifier / Fermer » (composant `Section` supprimé) ; unité et fenêtres de pression + mode cohabitation restent affichés dans les deux modes. Texte de la carte Personnalisé corrigé (plus de « Plus de réglages »).
- ✅ Bouton ▶ « Écouter un exemple » à côté de chaque annonce activée (`extraEx_*`, 26 phrases × 5 langues, lues par `announce`).
- ✅ Cadre orange de l'étape ouverte : recalculé aussi sur changement d'un bloc interne (`ResizeObserver` sur chaque enfant + `MutationObserver`) — il débordait / s'arrêtait trop tôt.
- ✅ Voix en ligne : la voix par défaut du fournisseur (exemple) est grisée dans le champ ; texte normal seulement pour une voix choisie par le joueur.
- ✅ « Personnaliser les annonces » avec Derek : ligne grisée « Avec Derek, une phrase modifiée sera dite par Henri. » (`vmNaturalNote` ; conforme à `voicePack.ts` : phrases personnalisées → Piper).
- ✅ Étape « Conseils par virage » renommée **« Conseils de pilotage »** (elle contient aussi le suivi du relais, les silences, la référence) ; description « virage par virage et sur ton relais » ; titre de groupe « Conseils en roulant » retiré (doublon). 5 langues, guide de l'ingénieur, description de page et changelog suivis.
- ✅ Prononciation FR : « drive-through / drive thru » dit « draïve frou » (`normalizeForTts`, 3 tests).
- ✅ Exemples ▶ avec Derek : 12 annonces ont une vraie phrase fixe (`EXTRA_FIXED_KEY` : vScOut, vHeadlights, vExitTraffic, vTyresDirty, vCrashCheck, vDriverSwapAnon, vPenMenuSet, vCautionBox, vFuelBeforeEnergy, vPitEntrySoon, vHazardAhead, vTrackLimitsPace) jouée avec la voix de Derek si elle est dans son paquet (`voicePackMissing`) ; sinon l'exemple écrit (dit par Henri). Les annonces à chiffres ou à noms n'ont pas de phrase fixe. Pas encore écouté.
- ✅ Commandes reconnues : « Prompt radio dédié », « Vérifier les réponses du coach vocal » et « Réponses radio longues découpées » affichés seulement si le Coach IA est activé (ils ne concernent que ses réponses, pas la voix Allan).
- ✅ Calculs (perte au stand, réserve carburant) **retirés de la Config** (demande de Cris : « pas utile comme paramétrage ») : la perte au stand est mesurée à chaque arrêt, la réserve garde sa valeur enregistrée (défaut). Les réglages du store restent, seule l'UI disparaît.
- ✅ Guide du Coach IA (`CoachGuide`, `coachGuide.*`, 4 pages × 5 langues) : ouvert à l'activation et par « Comment ça marche ? » (remplace la modale `AiCoachHelpModal`, désormais inutilisée).
- ✅ « Tester l'IA » : n'exige plus la voix en ligne (`cloudVoiceOn`) ; la réponse est lue par `announceAnswer` (voix en ligne si active, sinon Henri).
- ✅ **Menu « Crédits » à part** (10e menu, après Avancé, icône cœur) : liste des sources + remerciements ; `CatId` `credits`, ancien lien `?cat=credits` → ce menu, trouvable par la recherche ; Avancé = « Entretien des données ».
- ✅ Outils & diagnostic allégé : « Outils de développement » (banc de rejeu) réservé à la version de dev (`import.meta.env.DEV`, retiré de la recherche) ; « Lancer mes outils avec LMU » déplacé dans **Le jeu et moi** et « Diagnostic du PC » dans **Maintenance** (section « Ton PC ») via `ToolsSettings part="launcher" | "diag"`. Le menu ne garde que rapport de bug, capture brute et rejeu de capture. Recherche : `tools.title` ajouté à la main, `DROP` pour les clés à ne pas proposer.
- ✅ **Menu « Outils & diagnostic » fusionné dans Maintenance** (demande de Cris) : section « Diagnostic » = diagnostic du PC + rapport de bug, capture brute, rejeu de capture ; outils de dev en dessous (dev seulement). `CatId` `tools` supprimé, ancien lien `?cat=tools` → Maintenance (`cfg-tools`). **9 menus**.
- ✅ Vue d'ensemble : interrupteur on/off sur les cartes Ingénieur radio (`voiceAnnouncements`, coupe aussi les raccourcis directs) et Coach IA (`aiCoachEnabled`) — cartes en `div role="button"` pour pouvoir y loger le `Switch` ; puis (demande de Cris : « que des blocs, pas de lignes ») Régie tablette et **Mes outils** (lanceur, `saveLauncherConfig`) deviennent aussi des cartes avec interrupteur ; la liste « Allumer ou couper » disparaît (`homeSwitches` retiré).
- ✅ Vue d'ensemble : Coach IA réglé → nom du fournisseur (`getProvider(aiProvider).name`) ; Mes outils → noms des outils (nom connu, sinon fichier sans .exe) ; Régie → noms des appareils vus, jamais « Configurer » (l'activation sans tablette déjà vue ouvre toujours la page). Ces valeurs en orange (`accent`), voix de l'ingénieur comprise ; régie allumée sans appareil : « Activée » en vert.
- ✅ Régie lente à l'écran : la page Régie tablette ne relisait l'état que toutes les 3 s → événement fenêtre `lmu-regie-status` + `regiePending()` (`lib/regie.ts`) : la page affiche l'état demandé tout de suite, même ouverte pendant le démarrage ; son propre interrupteur bascule aussi sans attendre.
- ✅ Régie tablette : port modifiable même allumée ; à la validation (sortie du champ / Entrée) il est enregistré et la régie redémarre sur le nouveau port si besoin.
- ✅ Exemples ▶ (prop `example` de `ToggleRow`) : 7 conseils de pilotage + 6 réglages de l'ingénieur (redite, bilan, rappel du circuit, tendance, préférences, positions de classe). Lecture via `announceAnswer` → voix en ligne (Cartesia…) si activée, sinon Piper (`announce` seul ne lit la voix en ligne que depuis le cache). Paquet de voix (Derek) : `scripts/voice-pack/entry.ts` inclut désormais `config.coachEx_*` / `radioEx_*` → 13 phrases à générer par langue (≈ 0,04 $ chacune), paquet à republier (nouvelle version) pour que Derek les dise. → Généré (13/13 × 5 langues), archives v3 dans `voice-pack/`, `VOICE_PACKS` passé en v3 dans `assets.rs` ; zips v3 en ligne sur le serveur (2026-12-03, tailles vérifiées). Puis exemples des infos de course (extraEx_*) ajoutés au paquet : v4 générée (FR 1018, EN 1007, ES 1027, DE 1012, IT 1010), zips dans voice-pack/, en ligne (tailles vérifiées), VOICE_PACKS en v4.
- ✅ Easter egg insultes (`src/lib/engineer/insults.ts`, branché dans `askEngineer` après le routeur) : juron seul → réponse amusée avec le nom (prénom radio, sinon nom de joueur entier, sinon « pilote ») : coach IA consigne « très drôle » (`insultAiBrief`) s'il est branché, sinon phrase fixe en voix locale (`announceLocal`, aucun coût) ; juron + vraie question → phrase fixe + « bon, je te donne quand même l'info » + la réponse ; 5e d'affilée (< 2 min d'écart) → « dernier avertissement… drive-through », une seule fois. Mots entiers, anglais valable partout, listes par langue (« con » FR seulement). En course et dans Tester l'ingénieur. Tests dans `radio.suite.ts`.
- ✅ Ollama : `think: false` pour les réponses courtes (≤ 300 jetons, radio). Constaté : inkling-2-mini réfléchissait 1 184 jetons / 67 s → contenu vide (et « injoignable » au-delà du délai de 60 s du client non streamé). inkling ignore `think:false` ; gemma4:12b et qwen3.5:9b répondent direct (conseillé : gemma4:12b).
- ✅ Vue d'ensemble : carte Coach IA = fournisseur · modèle. Ingénieur radio : étape « Lui parler » avant « Infos de course ».
- ✅ Tester l'ingénieur : un seul banc (`EngineerRaceTest`) ; « Plus de réglages » ajoute le sélecteur Auto / Sans IA / Avec IA et la source de chaque réponse. `EngineerTester.tsx` supprimé (+ clés `engineerTestDesc` / `engineerTestExamples`). Easter egg IA : consigne « vraie blague » passée dans la question (le prompt radio l'emportait sur le contexte).
- ✅ Piper FR (`localPronunciation`) : « Le Mans » → « Le Man », « podium » → « podiome » (tests dans `voice.suite.ts`).
- ✅ « Enregistrer une session (diagnostic) » déplacé de Conseils de pilotage › Outils vers Maintenance › Diagnostic ; « Vider le cache d'indexation » n'est plus en rouge ; titre/sous-titre de la page Setups réécrits.
- ✅ Audit aide/tuto : textes mentionnant les anciens menus (Audio / Voix, Communauté, Joueur & dossiers, coach par virage, volant, Outils & diagnostic) réécrits dans les 5 langues (+ `lab.share.needCommunity`). `tour.*Voice` volontairement inchangés (narration du paquet de voix). Clés mortes restantes : toolsNav, playerAndDir, audioVoice, aiVoiceKeyMoved.
- Prochaine étape : vérifier en jeu les exemples ▶ avec Cartesia ; décider si l'import du tour de référence (lié au combo live) doit aussi être proposé depuis la Télémétrie ; supprimer les clés i18n mortes.
- ✅ Lanceur d'outils : cadre orange et en-tête teinté seulement à l'arrivée depuis la Vue d'ensemble (`highlight`, ancre `cfg-launcher`) ; sinon présentation sobre. L'activation déplie la liste.
- ✅ « draïve frou » réservé aux voix locales (`localPronunciation` dans `voice.ts`, appliqué avant Piper et la voix système) : Derek / Allan (Cartesia) lisent « drive-through » tel quel, le paquet de voix FR redevient complet (979/979, vérifié avec `scripts/voice-pack/build.mjs` sur une copie du paquet installé).
- ✅ Liste « Tes outils » : nom connu de l'outil (« Crew Chief ») ou fichier sans .exe, en orange.
- ✅ Setups › Tous les setups : tableau au gabarit des Références — en-tête teinté (`bg-primary/30`, titre majuscule, compteur en pastille) au lieu du bandeau orange plein, titres de colonnes alignés sur leur contenu (gauche / droite au lieu de centrés), texte `text-xs`, voiture en gras, zébrage `bg-muted/30`.
- ✅ Lanceur d'outils repliable (chevron à côté de l'interrupteur, retenu dans `lmu-launcher-open`, `tools.collapse/expand`).
- ✅ Ollama ajouté aux outils détectés (`KNOWN` dans `tools.rs` : `%LOCALAPPDATA%\Programs\Ollama\ollama app.exe` ou registre), rôle `tools.role_ollama`. Changelog : entrées Outils & diagnostic / diagnostic PC mises à jour (Le jeu et moi, Maintenance).
- ✅ Vue d'ensemble › Ingénieur radio : allumé sans voix prête (Derek par défaut sans son paquet installé) → « Configurer » et l'activation ouvre l'étape « Sa voix » (`cfg-voice`). Henri et Allan comptent comme choisis.
- ✅ Vue d'ensemble › Régie tablette : l'interrupteur bascule tout de suite (affichage optimiste, retour en arrière si le démarrage échoue) ; lecture du port et écriture de `regie_enabled` en parallèle. `regie_start` / `regie_stop` passés en `#[tauri::command(async)]` (hors du thread principal : QR code et ouverture du port ne figent plus l'app).
- ✅ Lanceur d'outils allumé : en-tête teinté, titre orange (comme l'étape ouverte de l'Ingénieur radio) ; sans outil, plus de phrase d'état ni de « Tes outils » vide quand des outils sont trouvés sur le PC (on passe directement à « Trouvés sur ton PC »).
- ✅ Vue d'ensemble : carte « Le jeu et moi » retirée (inutile, demande de Cris) ; 4 cartes en 2 colonnes (Ingénieur radio, Coach IA, Régie tablette, Mes outils).
- ✅ Vue d'ensemble : « Configurer » (ambre) au lieu de « Changer » tant que rien n'est réglé — Régie : aucune tablette encore connectée (retenu dans `lmu-regie-seen`), Mes outils : 0 outil ; l'activation par la carte ouvre alors la page (Régie, ou Le jeu et moi › lanceur). « Configurer » seulement quand l'interrupteur est allumé ; fonction coupée : valeur « Coupé(e) » et aucun lien dessous (l'interrupteur suffit), Coach IA compris. Plus aucun « Changer » (la carte entière ouvre la page) ; Coach IA réglé : « Actif » (`homeActive`).
- ✅ Le jeu et moi : Objectifs de la semaine, Succès et Lancer mes outils réunis en un seul bloc sous l'intertitre orange « Options » (lanceur en tête, demande de Cris) (`meSecOptions`) ; lanceur coupé = ligne nue collée aux deux autres (`ToolsSettings part="launcher"` renvoie la ligne seule), allumé = cadre orange séparé.
- ✅ Profil › Saison remis au gabarit du Profil : bandeau avec compteur de courses, filtres dessous, puis deux cartes comme Activité / Régularité — « Temps forts » (lg:col-span-3, une icône par type : victoire, meilleur résultat, remontée, plus longue course) et « Progression » (lg:col-span-2, gros chiffre coloré + défaut récurrent dans un encart ambre).
- ✅ Surlignage à l'arrivée depuis la Vue d'ensemble / la recherche : `ring-2` brut remplacé par `.cfg-target` (fond teinté + halo arrondi de 6 px qui s'efface en 2 s, `index.css`).
- ✅ Fenêtres d'aide (`StepGuide` : Ingénieur radio, Coach IA, voix en ligne) au design de la visite guidée : bandeau orange dégradé avec icône, « Étape n sur N », barre de progression cliquable, points cochés en pastilles, pied Passer / ← → Esc / Suivant ; un clic à côté ne ferme plus. Taille fixe conservée (étapes empilées).
- ✅ En-tête : l'icône volant seule devient une petite pastille texte « Lancer LMU » (orange pâle, h-7, même taille de texte que les onglets, ▶) / « LMU lancé » (verte) — `PlayLmuButton`, clés `playLmuShort` / `lmuRunningShort`.
- ✅ Cadre du lanceur d'outils aligné sur la largeur des lignes (plus de débord), marge intérieure p-3.
- ✅ « Lancer mes outils avec LMU » activé : cadre orange (`border-2 border-primary/40`) autour de l'interrupteur et de la liste, comme l'étape ouverte de l'Ingénieur radio.
- ✅ Maintenance › Version et mises à jour : ligne « Notes de version » retirée (déjà accessible en bas de l'app).
- ✅ Cartes de voix : Derek « Textes fixes ; les textes dynamiques sont dits par Henri », Henri et Allan « Textes fixes et dynamiques » (`voiceChoice*Desc`, 5 langues).
- ✅ Menu « Avancé » renommé **« Maintenance »** (`navAdvanced`, id `advanced` inchangé) et page remise au gabarit des autres : trois intertitres orange (`CollapsibleSection`) Sessions · Nettoyage · Version et mises à jour, au lieu d'un seul bloc mêlant tout ; intertitre « Maintenance » retiré (doublon du titre).
- ✅ Menu « Coach » renommé **« Coach IA »** (pas de coach sans IA) : `navCoach` 5 langues, suivi d'un petit « (beta) » (`betaTag`) dans le menu et le titre de page.
- 📋 **Prochaine étape** : vérifier à l'écran le nouveau guide, la carte Henri choisie et Allan préparé, puis commit de la refonte Config sur demande.
- ✅ « Plus de réglages » : avec la voix coupée, la page Ingénieur radio n'avait qu'un réglage fin (Repères de revue) alors que le bouton promettait moteur de voix, annonces… → bouton masqué sur cette page quand la voix est coupée, Repères de revue toujours affiché avec les bips, texte `voiceOffHint` reformulé (nomme le vrai interrupteur). Coach voix coupée : description `moreSettingsDesc_coachNoVoice`. À l'ouverture, les éléments apparus (comparaison du DOM avant/après) sont surlignés 4 s (`.cfg-new`) et la page descend au premier.

**Prochaine étape** : faire valider la Config par Cris dans l'app (vue simple de chaque menu, « ? » au survol) ; ensuite nettoyage des clés i18n orphelines (`aiVoiceKeyMoved`, `simpleHidden`, `expertMode*`) et lot 2 (niveaux Discret / Normal / Bavard).

### 2026-12-02 — Config : mode simple par défaut et mode expert (lot 1, non commité)

**Demande** : retours utilisateurs — trop de paramètres, trop de menus / sous-menus dans la Config. Décision (Cris) : un mode simple par défaut, un « Mode expert » pour le détail, et **les 10 menus de gauche restent affichés dans les deux modes**.

- ✅ Nouveau réglage `expert_mode` (store `expertMode` / `setExpertMode`, **faux par défaut**, y compris pour les installations existantes) ; interrupteur « Mode expert » en bas du menu de la Config. Aucun réglage enregistré n'est touché : le mode simple masque, il ne remet rien à zéro.
- ✅ `ConfigV2.tsx` : contexte `SimpleCtx` + composant `ExpertOnly` (réglage avancé masqué en mode simple) ; `CollapsibleSection` s'affiche à plat (intertitre, rien à déplier) en mode simple.
- ✅ **Audio / Voix** en mode simple : les 4 sous-onglets restent (retour de Cris : « on doit pouvoir régler le principal, les options fines peuvent être en expert » — une première version sans sous-onglets masquait trop). **Voix** : voix, voix IA en ligne, vitesse, volume, effet radio ; en expert : moteur, pré-génération, profil de l'effet radio, sons radio. **Annonces** : bips (records, freinage, angle mort), débit des annonces, annonces sur toutes les pages, positions dans la classe, spotter de proximité, profil de course (`RadioPresetAndExtras presetOnly`) ; en expert : textes personnalisés, zones calmes, phases, budgets, répétition, bilans, chronos, nom du pilote, réglage fin du spotter, annonce par annonce, pressions, cohabitation. **Parler** : reconnaissance vocale, touche, bouton du volant, micro, test de l'ingénieur, raccourcis Statut / Mute / Répète ; en expert : 2ᵉ touche, mode du push-to-talk, micro permanent, mot déclencheur, bips, actions du volant, repères de revue, commandes, calculs. **Coach** : présence, Drill, stint, risque ; en expert : rigueur, limites strictes, notes d'explication, phrases IA, outils.
- ✅ **Préférences** : fuseau, zone de notification, intro, nouveautés, « Modules du menu », « Détail des séances » et « Analyse : nouveautés » passent en expert (retour de Cris : sans cela la page ne changeait presque pas) ; il reste thème et langue. **Maintenance** : restent synchroniser, réindexer, version, notes de version, vérifier les mises à jour ; le reste en expert.
- ✅ Inchangés dans ce lot : Joueur & dossiers, Coach IA, Atelier, Communauté, Régie, Outils, Crédits.
- ✅ i18n 5 langues (`config.expertMode`, `expertModeDesc`, `simpleHidden` — rappel en bas des pages qui masquent des réglages), changelog 1.0.10 (improved, à la une). `tsc`, ESLint propres, 9 536 tests OK.
- ✅ **« Analyse : nouveautés » supprimé de la Config** (décision §2) : 10 fonctions sont toujours actives (`ALWAYS_ON`, `configFlag.ts` — `useConfigFlag`, `readConfigFlag`, `cachedConfigFlag` rendent vrai). `AnalysisNewsSettings` remplacé par `WeeklyGoalsSetting` (cibles de la semaine, visibles dans les deux modes). Changelog 1.0.10 : les 3 entrées « added » de ces fonctions ne disent plus « désactivé par défaut » (version non publiée, pas d'entrée en double). Les clés i18n `news.*Title` / `news.*Desc` des 10 autres fonctions et `news.title` / `news.desc` ne servent plus (laissées en place).
- ✅ Détection fine des virages (`an_fine_corners`) : d'abord forcée avec les autres, puis **remise derrière son interrupteur** (`FineCornersSetting`, Préférences, mode expert, éteint par défaut) après relecture du journal — jamais écoutée en piste.
- ⏳ Les 10 fonctions forcées n'ont pas été contrôlées à l'écran dans cette session (carte « Objectifs de la semaine », **déplacée de la page Records (`Dashboard.tsx`) vers la page Profil** à la demande de Cris, intégrée au bandeau du pilote (`WeeklyGoalsCard inline`, à droite du nom ; sous le nom en fenêtre étroite), cartes et pastilles du débrief, bulle et voies de la télémétrie) : à vérifier avant publication.
- ✅ **Préférences sans mode simple** (demande de Cris : « il faut tout mettre, pas de mode expert ») : `simple = !expertMode && cat !== "display"`, les `ExpertOnly` de la page sont retirés ; elle s'affiche en entier dans les deux modes (remplace la ligne « Préférences » ci-dessus).
- ✅ **Onglet Régularité et badge « tours comparables » actifs par défaut** (`DEFAULT_ON` dans `configFlag.ts` : valeur absente = actif, « 0 » = coupé ; toujours désactivables dans Préférences › Détail des séances). Changelog 1.0.10 ajusté. Le badge indique « serveur inconnu » pour les sessions importées avant cette version tant qu'on n'a pas réindexé.
- ✅ **Objectifs de la semaine** : réglage déplacé de Préférences vers Config › Joueur & dossiers (`WeeklyGoalsSetting`), avec un **interrupteur** (demande de Cris : « il faut pouvoir désactiver ») ; `an_weekly_goals` passe de `ALWAYS_ON` à `DEFAULT_ON` (actif par défaut, « 0 » = coupé). Il reste **9** fonctions d'analyse toujours actives.
- ⏳ Détection fine des virages : interrupteur visible dans Préférences (plus de mode expert sur cette page), **toujours éteint par défaut** en attendant la réponse de Cris.
- ✅ **Réorganisation des menus** (demande de Cris : « analyse tous les menus, remets-les où il faut, quelque chose de simple sans perdre de fonctionnalités ») — aucun réglage supprimé, les 10 menus restent :
  - **Préférences** : 4 blocs à plat, plus de sous-dépliants « Options » (`Disclosure` supprimé) : Apparence et démarrage · Pages du menu (un interrupteur par page) · **Live, overlays et stands** (raccourci overlays, incidents, nord en haut, écritures dans le jeu, énergie auto, événements de course pour les widgets) · **Analyse des sessions et de la télémétrie** (Régularité, tours comparables, zones ABS / TC, vigie de la plateforme, détection fine des virages, niveaux ohne_speed et rythme cible). Clés `config.prefLiveTitle` / `prefAnalysisTitle`.
  - **Atelier → Setups** (libellé `nav.setups`) : ne garde que la fiche du setup, le style de pilotage et le suivi en piste. Succès → Joueur & dossiers (`AchievementsSetting`) ; zones ABS / TC et plateforme → Préférences (`TelemetryAnalysisRows`) ; réponses radio découpées → Audio / Voix › Parler › Commandes reconnues (`RadioSplitSetting`, mode expert) ; événements de course → Préférences (`StreamEventsSetting`). Description `lab.settings.desc` réécrite (5 langues).
  - **Coach IA** : bouton « Tester » (voix Piper locale) retiré — c'est un réglage audio, déjà dans Audio / Voix › Voix. « Tester l'IA » reste.
  - **Diagnostic** (rapport de bug, captures, rejeu) et **outils de développement** : de Maintenance vers Outils & diagnostic (outils de dev en mode expert).
  - Changelog 1.0.10 : entrée « à la une » et entrée « Atelier » réécrites (version non publiée).
- ✅ **Voix compréhensibles** (Cris : « on comprend rien pour les voix (Piper, IA en ligne, IA générée) », « optimise pour qu'un enfant puisse comprendre ») :
  - Onglet « La voix » : nouveau `VoiceChooser` (3 cartes radio) — **Voix naturelle** (paquet préparé, recommandée ; grisée « pas encore disponible dans ta langue » sans paquet ni entrée `voicepack` au catalogue), **Voix de l'ordinateur** (Piper / Windows), **Voix en ligne** (clé payante). Le choix pilote seulement `setVoicePackEnabled` et `updateCloudVoice({ enabled })` : l'ordre de lecture de `voice.ts` ne change pas. Hook `src/lib/useVoiceChoice.ts`.
  - Sous les cartes, seuls les réglages de la voix choisie : `VoicePackRow hideSwitch`, section Piper (titrée « Voix de secours » et en mode expert si la voix choisie n'est pas l'ordinateur), `CloudVoiceSettings hideToggle`.
  - Onglets renommés avec une phrase d'explication : La voix · Ce qu'il dit · Lui parler · Conseils de pilotage. Interrupteur principal : « Ton ingénieur te parle en course ». Clés `config.voiceChoice*`, `voiceBackupTitle`, `voiceTab*Desc` (5 langues).
- ✅ **Cartes de choix réutilisées** (Cris : « Quelle voix pour ton ingénieur est top, fais ça ailleurs ») : composant générique `src/components/ui/choice-cards.tsx` (`ChoiceCards`, une question + une carte titre/phrase par option, rôle radio), repris par `VoiceChooser` et par :
  - « Ce qu'il dit » : **Que doit annoncer ton ingénieur ?** — **Auto** (recommandé) / **Personnalisé**. Voir la ligne « Profil d'annonces Auto » ci-dessous.
  - « Conseils de pilotage » : **Combien de conseils pendant que tu roules ?** — Discret / Normal / Présent / Auto (`setCoachPresence`, inchangé). Clés `config.coachPresenceQuestion`, `coachPresenceCard_*`.
  - Écartés : mode du bouton « Parler » (déjà en mode expert, deux boutons clairs), listes longues (fuseau, micro, sortie audio, voix Windows), profil radio (liste de 6+ profils avec bouton Tester).
- ✅ **Profil d'annonces Auto** (Cris : « Quel genre de course ? ne doit pas être auto selon la course ? » puis « vrai mode auto ») : les préréglages manuels Sprint / Endurance / En ligne disparaissent.
  - `RadioPreset` = `auto` | `custom` ; **valeur absente = Auto** (défaut des nouvelles installations), anciennes valeurs `sprint`/`endurance`/`online`/`custom` lues « Personnalisé » (leurs réglages sont gardés). Choisir Auto remet les familles d'annonces par défaut ; toucher une famille repasse en Personnalisé (inchangé).
  - `src/lib/radioAuto.ts` (pur) : `raceKindOf(session)` → **en ligne** si `game_mode` 2 (client) ou 3 (serveur et client), sinon **endurance** si `end_et` > 3 600 s, sinon **course courte** ; `effectiveExtras` pose les familles du profil (`RACE_PROFILES`, ex-`RADIO_PRESETS`) par-dessus les réglages, en course seulement (`useRaceEngineer`), sans rien enregistrer. Débit, phases, budgets et spotter restent ceux du joueur.
  - Rust : `LiveSession.game_mode` (`mGameMode`, `#[serde(default)]`) exposé au front. Valeurs rF2 à confirmer dans LMU (→ `VALIDATION-EN-JEU.md`).
  - Tests : section « radio · profil d'annonces Auto » (17 assertions) dans `radio.suite.ts`.
- ✅ **Aide au survol de chaque option** (Cris : « il faut une aide qui explique chaque option », « non au survol, sinon ça alourdit ») : composant `HelpTip` (`ui/tooltip.tsx`) — le titre suivi d'un petit « ? » ; l'explication (`tip`, déjà écrite pour la plupart des options) s'affiche au survol du titre ou au focus clavier, au lieu d'être cachée sur l'icône. Branché dans `ToggleRow`, `SettingRow`, `Row` (annonces) et les lignes faites à la main (débit radio, précision des chronos, fantôme, enregistrement, bouton du volant, micro, prénom, fournisseur / modèle du coach vocal). Pages du menu : une explication par page (`config.menuModuleTip_*`, 5 langues) au lieu du texte commun. Aucune ligne de texte ajoutée à l'écran. **2ᵉ passe** (« il manque des ? ») : 30 explications écrites (5 langues, `config.*Tip`) pour les options qui n'en avaient pas — voix (moteur, voix Windows, vitesse, volume, effet et profil radio, voix naturelle, voix en ligne : fournisseur, clé, modèle, alertes locales, phrases avec chiffres, préparation), sortie audio, baisse du son du jeu, blocage de roue, unité et fenêtres de pression, reconnaissance et bips du « Parler », dictée, captures / rejeu, relais IA gratuite, IA des questions en course, régie tablette, raccourci overlays. `CloudVoicePrepare.Row` prend une prop `tip`. Restent sans « ? » : la liste des annonces et les réglages fins du spotter (mode expert, phrase visible sous chacune), le bloc « Tester l'ingénieur » et « Personnaliser les annonces ». **3ᵉ passe** : faits aussi — 25 annonces (`config.extra_*Tip`), 4 réglages fins du spotter (`spotter*Tip`), « Personnaliser les annonces » (`vmTitleTip`) et « Tester l'ingénieur » (`engineerTestTip`), 5 langues. Plus aucune option de Config sans « ? » d'après le script de repérage.
- ✅ **Passe « approfondis les menus »** (Cris : « c'est pas encore top ») :
  - Coach IA : le **prompt système** (instructions du coach) passe en mode expert ; en simple restent activation, fournisseurs, modèle, voix du coach, test de connexion.
  - Audio / Voix › Ce qu'il dit : en mode simple, la question **Auto / Personnalisé en tête** de l'onglet ; en expert, la liste détaillée reste en bas.
  - Libellés sans jargon (5 langues) : « Niveaux de rythme ohne_speed » → Niveaux des pilotes (Alien, Compétitif…) ; « Rythme cible (overlays) » → Temps visé dans les overlays ; « Mode Drill » → Travailler mes virages faibles ; « Coaching de stint » → Suivi pendant un relais ; « Risque & cible de classe » → Éviter les risques inutiles ; « Coach de pilotage (automatique) » → Conseils de pilotage automatiques ; « Synchroniser (delta) » → Chercher les nouvelles sessions ; « Réindexer tous les XML » → Tout relire depuis le début.
  - Suite (Cris : « les trois points ») — passent en mode expert : **débit des annonces** (Engineer / Complet) et **spotter de proximité** (section entière, réglages fins compris) dans « Ce qu'il dit » ; **raccourcis sans parler** (Statut / Mute / Répète, actions du volant, marques de revue) dans « Lui parler » ; **Travailler mes virages faibles / Suivi pendant un relais / Éviter les risques inutiles** dans « Conseils de pilotage ». En mode simple, chaque onglet audio se résume à sa question principale et à 2-4 réglages. Rien de supprimé, valeurs inchangées.
- ⏳ Lot 2 : niveaux Discret / Normal / Bavard (liste des annonces par niveau à valider par Cris). Lot 3 : bandeau à la mise à jour (« tes réglages sont conservés »), assistant de première configuration aligné, passe sur Coach IA / Communauté.

**📋 Prochaine étape** : contrôle à l'écran en `tauri dev` (Audio / Voix : les 3 cartes de voix et le basculement ; Maintenance ; modes simple et expert), puis proposer la liste des annonces de chaque niveau du lot 2.

### 2026-12-02 — Captures du site : liste alignée sur le nouvel accueil

**Demande** : « refaire les captures du site, le site a changé ».
- ✅ Constat : depuis la refonte de l'accueil, le site n'affiche plus que **8 écrans** : `telemetry`, `live-overview`, `overlays`,
  `records`, `sessions`, `leaderboard` (déjà refaite le 2026-12-02), `setup-editor` et `changelog` (page des notes, `og:image`).
  Les 5 écrans 1.0.10 (`strategy`, `telemetry-studio`…) ne sont plus dans la galerie ; 11 images du 9 octobre ne servent plus
  (`profile`, `references`, `config`, `config-ai`, `setups`, `session-detail`, `session-laps`, `telemetry-list`, `live-map`,
  `live-standings`, `live-telemetry`). **Supprimées** (22 fichiers, mainteneur : « Oui, supprime » ; récupérables dans git).
- ✅ `capture-set.ps1` : nouveau jeu `-Set site` (par défaut) avec ces 8 écrans ; `-Set all` garde toute la liste. `RELEASE.md` A.6 à jour.
- 📋 **Prochaine étape** : prendre les captures avec la 1.0.10 (dark puis light ; `live-overview` en séance dans le jeu), redéployer le site.

### 2026-12-02 — Les 8 réglages de l'ingénieur activés par défaut

**Demande** : « les 8 réglages de l'ingénieur ajoutés : il faut les activer ». Décision ajoutée en section 2.
- ✅ `radioSettings.ts` : les 8 clés retirées de `EXTRAS_OFF_BY_DEFAULT` (reste `driverSwap`). Mention « (désactivé par défaut) »
  retirée des 8 descriptions, 5 langues. `race.suite.ts` : `pitReadback` et `cautionPit` attendus actifs. Changelog 1.0.10 réécrit
  (« chacune se coupe dans… »). `tsc -b` propre, `npm test` 9 534 / 0 échec.
- ⚠️ Une valeur déjà enregistrée l'emporte (`parseExtras`) : un PC de test qui a enregistré ces clés à `false` les garde coupées. Les
  joueurs n'ont pas ces clés (1.0.10 non publiée). Avec ces réglages actifs, la validation en jeu (`VALIDATION-EN-JEU.md`, section du
  2026-12-02) devient bloquante pour la sortie.
- 📋 **Prochaine étape** : valider les 8 en jeu, réglages actifs d'office.

### 2026-12-02 — Fenêtre d'aide redessinée

**Demande** : « l'aide est moche, fais quelque chose de plus joli ». Présentation seule : mêmes contenus, mêmes liens.
- ✅ **`HelpModal.tsx`** : raccourcis dans un panneau teinté, une carte par fonction (Spotter, Coach IA, Overlays),
  touches dessinées une à une (« Alt+S » → [Alt] [S]) ; prérequis en lignes avec icône, entièrement cliquables
  (chevron au survol) au lieu de cartes grises avec un lien « Ouvrir ». Notes de version et Discord en boutons bordés.
- ✅ **Aucune clé i18n modifiée** : les libellés « Fonction — détail (précision) » sont découpés à l'affichage
  (`splitLabel`), la forme étant identique dans les 5 langues. Un libellé sans « — » s'affiche tel quel.
- ✅ Vérifié en thème clair et sombre (harnais temporaire hors Tauri, supprimé), `tsc` propre. Changelog 5 langues.
- 📋 **Prochaine étape** : relecture dans l'app réelle (fenêtre étroite, EN/DE/IT plus longs) ; reprendre le même
  langage visuel dans `AiCoachHelpModal` si le résultat plaît.

### 2026-12-02 — Tests : état des lieux et lot 1 (règles verrouillées §3)

**Demande** : conseil d'un utilisateur (« tout couvrir de tests »). État des lieux, plan par risque, puis lot 1
validé par le mainteneur (« Oui, lot 1 + SQL »). Tests seuls : aucun comportement modifié.
- ✅ **État des lieux** : testkit de l'app (23 suites, ~8 500 assertions), Rust (~230 tests), API communautaire
  (76 tests, toutes les routes sauf `/health`). Le live est bien couvert ; le manque était le socle d'indexation :
  règles §3.2 à §3.6 sans test direct. Lots suivants proposés : lot 2 = calculs TS de télémétrie et du coach
  (`lapMetrics`, `theoreticalBest`, `coach/apex`, `coach/predictive`) ; lot 3 = site (`esc()` contre le XSS,
  `fmtTime`, `slugify`, `classKey` via `node:vm`) + `/health`.
- ✅ **Rust, 20 tests** : `models.rs` (normalisation de classe, nom unique Peugeot 2024/25, `format_game_version`,
  `class_order`, tour optimal) ; `indexer.rs` (agrégats §3.2 complets, progression, Driver Swap par XML,
  groupement d'événements §3.3 au seuil de 7 200 s, normalisation écrite en base) ; `queries.rs`
  (`compare_versions`, stats du tableau de bord §3.4 sur 5 séances indexées + base vide).
- ✅ **Refactor mécanique validé** : le corps de `get_dashboard_stats` est passé dans `dashboard_stats(&Connection)`,
  même SQL, pour le tester sans état Tauri.
- ✅ **TS** : nouvelle suite `rules.suite.ts` (`formatTime`, `formatGap`, `formatSectorSeconds`, `classOrder`,
  `compareVersions`, dates avec fuseau, `carNumberPrefix`).
- ✅ `cargo test --lib` : **241 réussis**, 7 ignorés. Le binaire de test a besoin des DLL natives dans le `PATH`
  (sinon `STATUS_DLL_NOT_FOUND`) : `resources/stt/lib` (Vosk) et `resources/stt/sherpa`. API : 76/76.
- ⚠️ `npm test` : 6 échecs dans `radio.suite` (`vHazardAhead`, `vCautionBox`… pas encore dans les phrases
  préparées) et `tsc -b` en erreur sur `Classement.tsx` (`useDropStaleChoice`) : chantiers en cours d'autres
  sessions, hors de ce lot. Aucun échec dans les suites de ce lot.
- ⚠️ **Écart trouvé, non corrigé** (hors périmètre, décision du mainteneur) : `classOrder("LMP2")` vaut 99 côté TS
  (`src/lib/utils.ts`) contre 3 côté Rust (`models.rs`) → une LMP2 sans catégorie WEC/ELMS est triée après la GTE
  dans l'interface. `rules.suite.ts` fige la valeur actuelle : à mettre à jour si on aligne.
- ✅ **Écart aligné ensuite** (mainteneur : « Oui, aligner », après recherche) : `classOrder("LMP2")` = 3 dans
  `src/lib/utils.ts`, `rules.suite.ts` mis à jour, changelog 1.0.10 « fixed » (5 langues). Les 224 XML du jeu
  n'ont aucune LMP2 sans WEC/ELMS : aucun effet visible aujourd'hui. `npm test` : 8 865 réussis, 0 échec ;
  `tsc -b` propre.
- 📋 **Prochaine étape** : lot 2 de tests (calculs TS de télémétrie et du coach).

### 2026-12-02 — Filtres retrouvés au redémarrage de l'app

**Demande** (retour utilisateur relayé par le mainteneur) : « sauver les filtres appliqués quand on relance l'app ». Révise la
décision « Mémoire des filtres » (section 2).
- ✅ **Mécanisme unique** : `usePageState(key, initial, options)` accepte maintenant `{ fresh, persist, allowed }` (le booléen
  `fresh` historique reste accepté). Les clés `persist` sont relues au premier montage depuis une **seule** entrée `localStorage`
  `lmu-page-filters-v1` et réécrites à chaque changement ; la mémoire de session reste prioritaire. `Set` enregistré en `{ $set: [...] }`.
  Fonctions pures `readPersisted` / `writePersisted` / `isStaleChoice` (stockage injecté, erreurs avalées).
- ✅ **Valeurs invalides** : relecture d'un type différent du défaut ou hors de `allowed` (clés de tri, type de séance, mode, vue,
  classe des Références) → défaut. `useDropStaleChoice(value, set, options, "")` remet à « tous » un circuit / tracé / classe /
  voiture / version disparu des données, **une fois** par affichage, à la première liste non vide (liste vide ou hors ligne : rien n'est jeté).
- ✅ **Pages branchées** : Classement (circuit, tracé, classe, voiture, séance, mode, « Mes combos »), Tableau de bord et Sessions
  (circuit, tracé, classe, voiture, type de séance, réglage ; + tri pour Sessions), Télémétrie (filtres, fragments masqués, tri),
  Records (classe), Références (circuit, classe, voiture, version, « Mon niveau »), Setups (vue, type) et setups de la communauté
  (classe, voiture, circuit), carrière du Profil (en ligne, classe). Lien profond Sessions : impose toujours ses filtres (`fresh`).
- ✅ **Exclus volontairement** : recherches texte, numéro de page, groupes repliés, Live (classes du classement live), Stratégie
  (feuille), bouton VR des Overlays, assistant setup, année de la carrière (défaut relatif à l'année en cours), version du jeu (déjà
  réglée par Config › `default_since_version`).
- ✅ Tests : nouvelle suite `testkit/suites/pagestate.suite.ts` (30 assertions : aller-retour disque, Set/booléen/null, entrée
  illisible ou plein, clés de tri disparues, choix disparus, restauration au premier rendu via `renderToString`). `npm test` vert,
  `tsc -b` propre (attention : `tsc --noEmit -p .` à la racine ne vérifie rien ; il a laissé passer un import manquant
  dans `Classement.tsx`, corrigé). Changelog 1.0.10 « improved » (5 langues).
- ✅ **Vérifié dans l'app** (`tauri dev`, binaire `target\debug`) : filtre Voiture des Records et tri par circuit des
  Sessions retrouvés après arrêt forcé + relance et après rechargement ; page Classements OK ; filtres de test remis à zéro.
  Le cas « valeur disparue » n'a pas été rejoué dans l'app (la console DevTools bloque le collage) : il est couvert par les tests.
  `tauri dev` (Git Bash ou PowerShell) : ajouter `src-tauri
esources\stt\lib` et `...\stt\sherpa` au `PATH`, sinon `STATUS_DLL_NOT_FOUND`.
- 📋 **Prochaine étape** : faire valider par le mainteneur la liste des pages / exclusions ci-dessus (ex. persister aussi l'année
  de la carrière ou la version du jeu ?), puis commit.

### 2026-12-02 — ielle 1.2 (build 332), passe 328 → 332 (aucun code modifié)

dont la source est datée du 23/11 au 30/11, 121 modules ; diffs de l'interface web contre leur installation de base du 18/11), 4 agents
- ✅ **Version** : `pack_332`, **v1.2**, installé le 01/12 ; `pack_328` supprimé par leur updater. Le PYZ de base ne contient pas leurs
  modules : pas de diff Python, nouveauté **déduite par différence** avec l'entrée du 21/11. Valeurs des constantes (seuils, délais) illisibles.
- ✅ **Stands / jeu** : pneus du menu **roue par roue selon le stock** (`TireManagement`), repli sur train usé, relecture après écriture ;
  **ratio essence/énergie mesuré** puis proposé à la voix ; **pénalité à servir = menu vidé** puis ordre remis ; **main du pilote respectée**
  (modif manuelle détectée, l'ingé cède) ; plein de départ écrit au garage ; **ligne d'entrée des stands apprise** par circuit + décompte
  limiteur ; relance assistée du jeu après réparation du plugin ; scènes OBS automatiques ; replay instantané en overlay + commande du chat Twitch ;
  capture rejouable des séances (standings en deltas, garage, `/rest/sessions`).
- ✅ **Cerveau** : dangers localisés devant (voiture arrêtée / sortie, lieu, côté, forme courte si le temps manque) ; jaunes par secteur affinés ;
  **conseil d'arrêt sous neutralisation** (box / reste) ; annonces de grip de piste ; **abonnements vocaux par tour** (position, écarts, conso,
  pneus, voiture précise) ; sujets coupables à la voix + silence « hors volant » ; garde anti-yoyo des ordres box ; contrôle du plein sur la grille ;
  limites de piste projetées sur la course restante ; alerte vocale « tu roules mais aucune télémétrie ».
- ✅ **Dialogue / voix / IA** : compréhension par **appels d'outils** sur un petit modèle hébergé (texte libre jamais prononcé, arguments
  validés contre les mots du pilote), réservée à des volontaires ; fil du dialogue (question en attente typée, « redis-moi », reproche, moral) ;
  **read-back avant écriture** d'un ordre (négation / question / hypothèse détectées, unité manquante → question, ordre périmé au changement de tour) ;
  **moteur de stratégie déporté côté serveur** avec mode ombre (comparaison PC / serveur) et « PC léger » ; 5 langues déclarées (allemand livré,
  1,4 Mo) ; lexique de corrections phonétiques, micro muet annoncé ; volet social (bavardage, « X a battu ton temps »).
- ✅ **Interface** : Dojo renommé ; **courbes face au « tour type » d'un palier de la flotte** (médiane → top 1 %) ; comparaison de deux tours
  en 3 groupes de voies (Pilote / Châssis / Pneus) ; **bulle de l'ingé au clic sur un virage** (mesures seules + piste à essayer) + question libre
  par virage (palier payant) ; remise à zéro par voiture ; relecture auto de la page au focus ; carte « Ma régie » en 3 tuiles ; première sortie
  guidée (15 min d'essai) ; parrainage en entonnoir.
- ✅ **Écarts vérifiés chez nous (grep)** : aucun `TireManagement` / `tireInventory` / `VM_FUEL_LEVEL` / obs-websocket ; `pitVoice.ts` sans
  détection de modification manuelle ; `penalties.ts` détecte sans agir sur le menu ; `prefs.ts` = chrono seul ; `RideHeights` lu seulement dans
  `telemetry_lab.rs` ; écouteurs focus/visibilité présents dans `App.tsx` (relecture au focus : à vérifier, pas « absent »).
- 📋 **Idées classées** : K1 pénalité → menu vidé puis remis ; K2 main du pilote respectée sur le menu ; K3 read-back avant écriture + ordre périmé ;
  K4 abonnements vocaux par tour ; K5 conseil d'arrêt sous neutralisation ; K6 pneus roue par roue selon le stock ; K7 ratio essence/énergie mesuré ;
  K8 ligne d'entrée des stands apprise + décompte limiteur ; K9 bulle de l'ingé par virage dans `TelemetryView` ; K10 voies Châssis / Pneus dans la
  comparaison de tours ; K11 dangers localisés devant ; K12 petits gains (anti-yoyo box, limites de piste projetées, alerte télémétrie muette,
  lexique de dictée, relance assistée du jeu). Restent ouverts de la passe précédente : J4 (jaunes par secteur), J8 (contrôles au départ).
  Écartés : moteur déporté côté serveur et carnet social synchronisé (contraire à « rien ne quitte le PC sans accord »), parrainage, écurie ouverte,
  Twitch / replay vidéo, plein écrit au garage (risque d'écrire sur le mauvais setup).
- 📋 **Prochaine étape** : arbitrage du mainteneur ; si go, K1 + K2 + K3 ensemble (même zone `pitVoice.ts`, faible effort, désactivés par
  défaut selon la règle « Nouveautés issues de la veille »), format `TireManagement` à capturer en jeu avant K6.

### 2026-12-02 — Idées K1 à K12 : implémentation (non commité, rien de vérifié en jeu)

**Demande** : « fais tout » sur la liste K1 à K12 de l'entrée précédente. Tout est **désactivé par défaut** (règle « Nouveautés issues de la
- ✅ **Ingénieur, 8 réglages** (`RADIO_EXTRAS`, tous dans `EXTRAS_OFF_BY_DEFAULT`, interrupteurs dans Config › Voix › Annonces) :
  `pitReadback` (K3 : `preparePitCommand` calcule le plan sans écrire, relecture, « oui / non », ordre périmé après 30 s, changement de tour
  ou entrée aux stands — `pitOrder.ts`) ; `penaltyMenu` (K1 : `servePenaltyInMenu`) ; `cautionPit` (K5 : `cautionPit.ts`, box si les arrêts
  restants ne changent pas) ; `lapReports` (K4 : « l'essence tous les 3 tours », 3 abonnements au plus — `lapReports.ts`) ; `fuelEnergy`
  (K7 : essence avant l'énergie, tenu 2 tours, une fois par relais — `fuelEnergy.ts`) ; `pitEntry` (K8 : ligne d'entrée apprise par circuit,
  médiane de 3 entrées, config `pit_entry_lines` — `pitEntry.ts`) ; `hazards` (K11 : voiture immobile 3 s devant, préavis ≤ 12 s —
  `hazards.ts`) ; `limitsPace` (K12 : `limitsOnPace` dans `penalties.ts`).
- ✅ **Voix** : 7 annonces déclarées au catalogue et dans les listes de préparation (`vPenMenuSet`, `vCautionBox`, `vCautionStay`,
  `vFuelBeforeEnergy`, `vTrackLimitsPace` ; urgentes : `vPitEntrySoon`, `vHazardAhead`), plus 7 réponses `live.sp*`. **Voix préparée** :
  relancer « Préparer la voix » une fois, seules les nouvelles phrases sont générées (le cache garde le reste).
- ✅ **Télémétrie, 2 drapeaux** (Préférences › Analyse : nouveautés) : `an_corner_bubble` (K9 : `cornerAdvice.ts`, faits mesurés + une piste
  à essayer, sans IA, carte « Ton ingénieur · T{n} » dans `TelemetryView`) ; `an_chassis_lanes` (K10 : `chassisLanes.ts`, hauteur de caisse
  et température des pneus par essieu, référence en pointillés ; `RideHeights` n'est demandé au backend que drapeau actif).
- ✅ **Déjà couverts, rien à coder** : K2 (main du pilote : `usePitAutoEnergy.ts`, `handsOff`) ; anti-yoyo des ordres box
  (`PitWindowTracker`, une annonce par relais) ; menu des pneus par roue déjà reconnu (`FL TIRE`, `F TIRES`).
- ⏸ **Non faits** : K6 partie « stock de trains » (format jamais capturé, pas de code à l'aveugle) ; voie « glissement » de K10 (aucun canal
  vérifié dans nos fichiers) ; K12 alerte « aucune télémétrie », lexique de dictée, relance assistée du jeu.
- ✅ **Vérifs** : `npm test` 8 870 réussis, 0 échec (tests des nouveaux modules dans `race.suite.ts`, `watch1202`) ; ESLint propre sur les
  fichiers touchés ; `tsc -b` sans erreur hors `src/routes/Classement.tsx` (`useDropStaleChoice`, autre session). Changelog 1.0.10
  « added » (3 items, 5 langues). Points en jeu listés dans `VALIDATION-EN-JEU.md` (section du 2026-12-02).
- ⚠️ **Hypothèses à confirmer en jeu** : nom de l'élément « pénalité » du menu LMU (K1) ; `yellow_flag_state` 1/2 = stands fermés (K5) ;
  `in_pits` vrai dès la ligne d'entrée (K8) ; cadence du classement suffisante pour l'immobilité (K11) ; unité de `RideHeights` (mètres,
  vue dans les tests Rust) à l'écran (K10).
- ✅ **Paquets de voix v2 générés et mis en ligne** : les v1 (sains, identiques en local, en ligne et installés) avaient 41 morceaux de retard
  par langue (21 de ce lot, 21 du lot du 24/11). `build.mjs --langs fr,en,es,de,it --generate --yes --zip --version 2` : 41/41 partout,
  ≈ 0,50 $, 0 manquante, archives `voice-pack/voice-pack-<langue>-v2.zip` (hors git), v1 conservés. La relecture d'ordre
  (`spPitOrderConfirm`, texte variable) n'est pas dans le paquet : dite par Piper. Envoi des seuls `-v2.zip` (commandes de `upload-packs.sh` à la main : le script prend aussi les v1 et s'arrête sur `--keep-old-files`) ; v1 toujours servis ; empreinte publique = locale pour les 5. `VOICE_PACKS` passé en version 2 dans `assets.rs`, `cargo test --lib assets` OK (4/4) :
  - `VoicePackAsset { lang: "fr", version: 2, label: "Cartesia", size: 26031000, sha256: "071c182e287a9543b49b1abe2a9997f96fb5495cfe887af8ed43e15cb4815ef4" },`
  - `VoicePackAsset { lang: "en", version: 2, label: "Cartesia", size: 26615946, sha256: "9d84096645b30d8988d9bfa06dfe5351908826323ccb43860764913e7e894ec7" },`
  - `VoicePackAsset { lang: "es", version: 2, label: "Cartesia", size: 30282766, sha256: "89fd50fe6a144fb54bd301d4c1f0710a6aaa64f6a8acc7cad2c672abe7477ca8" },`
  - `VoicePackAsset { lang: "de", version: 2, label: "Cartesia", size: 29862264, sha256: "c10a4f592b34af97f3223fc3ea0070e7b9c1e5023ffcbc078e34696a330aa51a" },`
  - `VoicePackAsset { lang: "it", version: 2, label: "Cartesia", size: 30761271, sha256: "e506c76c01bd9148c122f50e21b506d421f82cc0c3d33ea87e356e534971c309" },`
  ⚠️ Deux clés Cartesia ont été collées dans la conversation de cette session : à révoquer. Si un texte d'annonce change après la
  validation en jeu, relancer la même commande (seuls les morceaux modifiés sont régénérés) et refaire les lignes.
- ✅ **Mises à jour proposées après une mise à jour de l'app** (demande du mainteneur : « afficher le changelog et proposer les mises à
  jour nécessaires », en tenant compte de la version installée et de la nouvelle). L'app jugeait un paquet « installé » dès que
  `manifest.json` existait, sans version : un joueur en v1 n'aurait jamais reçu le v2.
  - **Rust** : `pack.version` écrit à l'installation (`assets.rs`), lu par `voice_pack::installed_version` (absent = 1, cas des paquets
    déjà installés) ; `AssetInfo.update_to` = version publiée si l'installée est plus ancienne, sinon 0 (`pack_update`).
  - **Système** : `src/lib/postUpdate.ts`, liste de sources `() => Promise<UpdateTask[]>` (aujourd'hui les paquets de voix, toutes langues
    installées) ; ajouter une source = une fonction + ses textes `postUpdate.task_<kind>`. Rien n'est lancé d'office.
  - **Interface** : la fenêtre « Mise à jour installée » (`WhatsNewModal`, déjà pilotée par `lastSeenVersion` → version installée)
    affiche une section « À mettre à jour » au-dessus du changelog, avec bouton, progression et état ; fenêtre désactivée dans les
    réglages → un message à la place ; `VoicePackRow` (Config › Audio / Voix) affiche « mise à jour disponible » et le même bouton.
  - **Vérifs** : `npm test` 8 872 / 0 échec (`whatsnew.suite` : `outdatedVoicePacks`), `cargo test --lib -- assets voice_pack` 8/8, ESLint
    propre, `tsc -b` sans erreur hors `Classement.tsx`. Changelog 1.0.10 « improved » (5 langues). **Jamais vu à l'écran** (Tauri requis).
    Ce PC a les 5 paquets v1 installés sans `pack.version` : cas de test tout prêt pour le premier lancement de l'app de dev.
- ✅ **Vu dans l'app de dev** (lancée avec `resources/stt/lib` et `stt/sherpa` dans le `PATH`) : bouton **DEV · Simuler une mise à
  jour de l'app** en tête du journal (`import.meta.env.DEV`, recule `last_seen_version` d'une version) → la vraie fenêtre s'ouvre avec
  « À mettre à jour » et les 5 paquets ; le mainteneur a lancé les 5 téléchargements : `pack.version` = 2 partout, 979 phrases en
  français. Retours appliqués : nom de la voix sur la ligne (« Voix naturelle de l'ingénieur (français) », sans nom de fournisseur à la demande du mainteneur), fenêtre
  élargie (`max-w-3xl`), section aussi visible dans l'aperçu.
- ✅ **Journal des versions lisible** (retour : « illisible ») : `Changelog.tsx` réécrit — colonne `max-w-3xl`, une carte par version
  repliable (dernière + installée ouvertes) avec titre de version et compte par type, chaque nouveauté = titre court + détail au clic
  (`splitItem` dans `changelogView.ts` : coupe au premier « : », « ( », « — » ou fin de phrase dans les 90 premiers caractères ; les
  mises en avant restent dépliées). `npm test` 9 174 / 0 échec, ESLint propre. Changelog 1.0.10 « improved ».
- ✅ **Journal par thème** (retour : « classer par thème sinon on ne comprend pas ») : `changelogView.ts` — 11 thèmes
  (`CHANGELOG_THEMES` : ingénieur et radio, voix, coach, télémétrie, stratégie et stands, setups, overlays, régie tablette, classements
  et site, sessions et Live, application), déduits du texte **anglais** par mots-clés (`itemTheme` : sujet en tête, puis titre, puis
  texte entier ; `theme` facultatif sur un élément pour l'imposer). `groupByTheme` ; chaque thème est un bloc repliable avec son compte
  par type, déplié d'office si la version a 15 nouveautés au plus ou si le thème a une mise en avant. `splitItem` rend aussi le sujet
  en tête (« Télémétrie · Nouvelle vue Studio »).
- ✅ **Détail raccourci** (retour : « on donne trop d'infos inutiles ») : `shortDetail` n'affiche que la première phrase du détail,
  « Tout lire » pour le reste. C'est un pansement d'affichage : les **textes eux-mêmes restent trop longs** (281 éléments en 1.0.10).
  **Règle pour la suite** : un élément de changelog = ce qui change pour le joueur en une ou deux phrases, sans chiffres de mesure ni
  détails de fonctionnement.
- ✅ **Pied de page fixe** (demande) : `Footer` en `sticky bottom-0`, plus compact ; bouton « haut de page », messages et carte de
  débrief remontés pour ne pas le recouvrir. Vu dans l'app de dev. `npm test` 9 528 / 0 échec, ESLint propre.
- ✅ **Textes de la 1.0.10 réécrits en court** (retour : « le changelog est pour les joueurs ») : les 282 nouveautés, 5 langues,
  au format « Sujet : ce qui change pour le joueur » (142 caractères en moyenne, 212 au plus ; aucun nom de moteur ou de fournisseur,
  aucun chiffre de mesure, emplacement du réglage gardé). Rapport 1 pour 1 : ordre, type et mises en avant inchangés. Les libellés de
  menus cités en es/de/it n'ont pas tous été vérifiés contre `src/i18n` — **à relire**.
- ✅ **Journal en gros blocs** (retours : « fais des grosses sections que l'on déplie », « il faut tout afficher ») : chaque thème est
  un bloc **replié** avec son total ; déplié, il montre **toutes** ses nouveautés rangées par type (ajouts, améliorations, corrections),
  mises en avant d'abord. Un texte de 240 caractères au plus s'affiche en entier, sans clic (`ITEM_INLINE_MAX`). Colonne sur toute la largeur de la page (retour : « on peut utiliser plus de largeur »). Vu dans l'app de dev.
  `npm test` 9 530 / 0 échec, ESLint propre.
- ✅ **Largeur** : journal des versions en pleine largeur (changelog 1.0.10 « improved »). La page Config, élargie à la demande puis
  jugée trop large par le mainteneur, est **revenue à `max-w-4xl`**.
- ✅ **« (Cartesia) » retiré** de la description du paquet de voix (`voicePack.desc`, 5 langues), à la demande. Les listes de
  fournisseurs de la voix IA en ligne (`prefsCloudVoice`, `s1P2`) gardent le nom : c'est un choix proposé au joueur.
- ✅ **Captures du site préparées pour la 1.0.10** (à prendre à la sortie, avec le reste) : `capture-set.ps1` gagne 5 écrans
  (`strategy`, `telemetry-studio`, `setup-compare`, `session-debrief`, `tablet` capturé dans Edge via `p`/`w`) et `-Set new` ;
  la galerie de `index.html` a leurs 5 vignettes (légendes 5 langues dans `i18n.js`), **cachées tant que l'image n'existe
  pas** (`data-pending`, montrées par `app.js` au chargement, filtres compris). Vérifié en local (`community-site`) : 18
  vignettes sans les images ; avec une fausse `strategy-dark.png`, elle apparaît (repli de thème compris), puis retirée.
  `RELEASE.md` A.6 complété. Les 36 captures existantes (9 octobre) restent à refaire avec la 1.0.10 publiée.
- ✅ **Accueil du site refait, direction « course »** (maquette `community/mockups/accueil-lmu.html` validée par le
  mainteneur, qui veut l'ADN de l'app et la page Classements inchangée) : `<main>` de `index.html` réécrit — titre condensé
  incliné « Chaque tour. Chaque secteur. Chaque dixième. » (le `<h1>` porte aussi « LMU Stats Viewer — … Le Mans Ultimate »
  pour le référencement ; `<head>` et SEO du commit `37884c8` intacts), **meilleurs temps en direct** (`assets/js/best.js` :
  pour Hypercar/LMP2/LMP3/GT3, le combo le plus roulé avec pilote nommé, lien vers `combo.html` ; chiffres de `/stats`),
  « Ce que fait l'app » (8 tuiles), 3 écrans forts, vidéo, galerie réduite à la demande (« trop d'info, peu
  lisible ») aux 7 écrans choisis par le mainteneur (records, sessions, classements — nouvelle capture `leaderboard-{light,dark}.png`
  de la page Classements de l'app, ajoutée à `capture-set.ps1` —, éditeur de réglages, live,
  overlays, télémétrie ; 4 puis 3, centrés), titre seul, sans filtres ; les 5 vignettes 1.0.10 en attente n'y sont plus, bande finale d'installation, FAQ réduite à 6
  questions existantes. Styles à part (`assets/css/accueil.css`, classes `acc-*`, variables de `site.css` : clair et
  sombre) ; 53 clés i18n × 5 langues. Retirés de l'accueil : spotlight, communauté, « fonctionnement », tableau des
  prérequis (leurs clés restent dans `i18n.js`). Ancres de l'en-tête (`#features #gallery #install #faq`), `[data-dl]`,
  `#verTag` gardés. `site.css`, en-tête commun, classements/combo/pilote **non touchés**. Vérifié en local : clair, sombre,
  téléphone (pas de débordement, Télécharger visible sans défiler) ; ~5 écrans sur grand écran après la galerie réduite (13 avant). Police des titres : pile système (Bahnschrift sous Windows) — une police condensée auto-hébergée
  reste à télécharger, avec accord. Non déployé, non commité.
- ✅ Accueil, retouches : les grandes images (premier écran, 3 écrans forts) ouvrent la visionneuse sur la même capture
  (`[data-zoom]`, `app.js`) ; titre de la bande finale « Roulez. Analysez. Progressez. » (5 langues, choisi par le mainteneur).
- ✅ Revue de l'accueil face à la 1.0.10 : FAQ a7 corrigée (« Config › Partager », 5 langues). Constats : les captures
  du 9 octobre montrent l'ancien menu (Références, ni Classements ni Stratégie) à côté de la nouvelle `leaderboard` ;
  Overlays vide (0 actif), Télémétrie en vue classique avec le Coach IA non configuré ; Coach IA et Débrief absents des
  tuiles. À refaire à la sortie 1.0.10 (le pied de page de l'app de dev affiche encore v1.0.9).
- ✅ Tuiles de l'accueil : « Records, sessions et débrief » et « Setups et Coach IA » (fournisseurs gratuits), 5 langues.
  `capture-set.ps1` (déjà réduit à `-Set site` = 8 écrans affichés, hors de cette session) : consignes précisées —
  `telemetry` en **vue Studio**, `overlays` avec widgets actifs, `live-overview` en session. 24 captures inutilisées
  supprimées du dépôt (hors de cette session ; plus aucune référence).
- 💡 **Idée (mainteneur) : se connecter avec Steam sur le site** pour voir directement son classement. Le serveur a déjà
  l'OpenID Steam (`api/src/steam.ts`) et le site un repère « moi » (`?me=#xxxx` depuis l'app, « C'est moi ») ; il
  manquerait un mode « site », un cookie de session et un bouton dans l'en-tête — touche la page Classements, donc à
  proposer en détail avant.
- 📋 **Prochaine étape** : relecture de l'accueil par le mainteneur puis déploiement ; relecture des textes courts (surtout es/de/it) et des thèmes ; séance de validation en jeu des 8 réglages un par un, puis capture du menu des stands avec stock de pneus
  limité (course d'endurance) pour décider de K6 ; commit après validation du mainteneur.

### 2026-12-02 — Site communautaire : référencement (« lmu leaderboards »)

**Demande** (suggestion d'un utilisateur) : être trouvé sur « lmu leaderboards » / « lmu stats », pas seulement « lmu stats viewer ».
- ✅ Titres et descriptions orientés recherche, traduits (FR/EN/ES/DE/IT) dans le dictionnaire de `site/assets/site.js`
  (`meta.lbTitle/lbDesc/comboTitle/comboDesc/pilotTitle/pilotDesc`), seule source des textes. `classements.html`,
  `combo.html`, `pilote.html` : `lang="en"` et textes anglais par défaut (langue par défaut de `boot.js`), `og:*`, `twitter:card`.
  `chrome()` gère `data-i18n-attr` ; `setPageMeta()` précise titre/description sur combo (circuit, classe) et pilote (nom).
- ✅ `api/src/seo.ts` (ce qui découle de l'adresse seulement) : `<link rel="canonical">`, `og:url`, `hreflang` (5 langues +
  `x-default`, via `?lang=`) injectés dans les pages indexables ; canonique d'un combo = circuit, tracé, classe (filtres exclus).
  `GET /robots.txt` et `GET /sitemap.xml` (un classement par circuit × tracé × classe, variantes de langue).
- ✅ Version des fichiers du site passée à `?v=76`. Tests : `api/test/seo.test.ts` (9) ; suite API 76/76 ; titres vérifiés
  dans le navigateur (`community-site`) en EN/FR/DE, sans erreur console.
- ✅ Commité (`37884c8`), poussé et déployé. Site déclaré dans Google Search Console et Bing Webmaster Tools (validation DNS
  OVH), `sitemap.xml` envoyé aux deux. Lien « LMU Leaderboards » ajouté au README (`6746804`), au modèle de `release.yml`, aux
  notes de la v1.0.9 (via `gh`) et en pied de `scripts/release-notes.mjs` (toutes les langues sur la page Notes de version).
- ✅ 2026-12-03, avec l'accord du mainteneur : image de partage des pages de classement → `leaderboard-dark.png`, et
  titre/description « toutes classes » (`meta.comboTitleAll/DescAll`) au lieu de « All classes » glissé dans la phrase.
- ⏳ Discord et forum LMU : message prêt, publié à la version finale (choix du mainteneur). Message Reddit prêt, à publier par lui.
- 📋 **Prochaine étape** : vers le 2026-12-16, vérifier que Google et Bing ont lu le sitemap et quelles requêtes amènent des visites.
  Pages de classement verrouillées (mémoire) : toute autre retouche visible (ex. titre H1) se propose d'abord.

### 2026-12-01 — Ménage du projet (caches et builds)

- ✅ Supprimés (tous régénérables, ignorés par git) : `src-tauri/target` (~184 Go), `dist`, `.vite`, `tsconfig.*.tsbuildinfo`, `scripts/stt-eval/__pycache__`, caches hyperframes de `videos/lmu-splash-motion` (`.hyperframes`, `.media`, `.thumbnails`, `.waveform-cache`).
- 📋 Conservés volontairement : `node_modules`, `brag-output`, `videos/*/renders`, `.claude/worktrees`, `voice-pack`, modèles STT/TTS, clés et `.env`.
- 📋 **Prochaine étape** : le prochain `tauri dev`/`build` recompilera Rust depuis zéro (long).

### 2026-11-24 — Télémétrie : vue Studio (non commité)

**Demande** : « je veux la vue que propose [l'outil étudié] pour la télémétrie », construite **à côté** de la vue classique.
- ✅ `components/telemetry/studio/` : `TelemetryStudio` (mise en page), `StudioMap` (carte plein cadre SVG, caméra de poursuite
  qui tourne avec la voiture ou vue d'ensemble, trajectoire colorée par pédales, référence en pointillés, fantôme au même
  instant, numéros de virage redressés), `StudioRadar`. Bouton « Vue Studio » dans `TelemetryView` (`usePageState
  telemetry.studio`) ; même état de données (tour, référence, réalignement, analyse, lecture), sélecteurs réutilisés.
- ✅ Purs et testés : `lib/telemetry/studioGeom.ts` (projection en mètres, cap sur ±20 m, position interpolée, lissage
  angulaire, écart en mètres au même instant), `lib/telemetry/drivingRadar.ts` (5 axes, `null` si incalculable ; points à
  travailler groupés par phase).
- ✅ `TelemetryChart` : options `compact` (ni légende ni graduations X) et `fill` (aire sous la courbe) ; vue classique inchangée.
- ✅ Corrigé après essai du mainteneur (« l'image tremble ») : cap point à point → cap sur ±20 m + rotation lissée + position
  interpolée entre échantillons.
- ✅ Vu dans l'app (`tauri dev`, Spa), avec référence (« Cette session ») : cartes pilote, fantôme, écart en m.
- ✅ Retours du mainteneur (« les graphiques sont sur le tracé », « ça saccade encore ») : carte passée en **canvas**
  (`Path2D` préparés une fois, seule la caméra change), voiture centrée dans la zone libre entre les panneaux (mesurés en
  direct), panneaux opaques, vue toujours sombre (portée `.dark` sur le bloc, design « verre »), écart rapporté au début du
  tour (il partait de −49 s), courbes pleine hauteur, cadrage par défaut 420 m. **Validé par le mainteneur** (« c'est bon »).
- ✅ 2ᵉ retour (« pas top », « le retour à la vue classique renvoie à la liste », « thème pas adapté ») : garde de 600 ms
  sur « Retour » après la sortie de Studio (un double-clic sur « Vue classique » tombait sur « Retour », même place) +
  bouton « Liste » séparé dans Studio ; Studio suit le thème de l'app (plus de sombre forcé, palettes claire et sombre) ;
  courbes en **fenêtre glissante ±300 m** (±9 s en temps) autour du curseur en mode poursuite ; carte : halo de fond,
  bords de piste lumineux, trajectoire « néon » (double trait, pas de `shadowBlur` coûteux), référence en points ronds,
  voiture plus grande. **Validé par le mainteneur** (« c'est mieux »).
- ✅ 3ᵉ retour (« Vue Studio ne fonctionne pas, le bouton doit être sous la carte ») : bouton déplacé sous la carte de la
  vue classique (pleine largeur) ; garde de 600 ms à l'entrée (un double-clic retombait sur « Vue classique », même
  place en haut à gauche, et ressortait aussitôt). Pas revu à l'écran (RustDesk au premier plan).
- ❌→✅ « Toujours pas » : vraie cause = **boucle infinie** introduite par la fenêtre glissante des courbes. uPlot
  signale le changement d'échelle après la garde `applyingZoomRef` ; chaque graphe renvoyait donc le zoom imposé comme
  zoom utilisateur → `setZoom` → nouveau zoom → … (moteur de page à 100 %, fenêtre figée sur la vue classique, F5 sans
  effet). Corrigé dans `TelemetryChart` (dernière plage appliquée mémorisée, jamais renvoyée) + filet dans Studio
  (`onChartZoom` ignore une plage égale à l'affichée). Vérifié dans l'app : Studio s'ouvre, lecture fluide, CPU au repos 0 %.
  Leçon : tout zoom piloté qui change à chaque image doit être neutre côté `onZoom`. **Confirmé par le mainteneur.**
- 📋 **Prochaine étape** : commit de la passe veille + Studio.

### 2026-11-24 — Idées implémentées (non commité)

**Demande** : « fais tout » après l'étude du jour, puis mettre à jour aides, visite, onboarding, prompts.
Toutes les nouveautés sont **désactivées par défaut** (règle « Nouveautés issues de la veille », § 2).
- ✅ **G9 pénalités en attente** : `src-tauri/src/commands/lmu_ui_socket.rs` (client RFC 6455 sans dépendance,
  `ws://127.0.0.1:6398/websocket/ui`, abonnement `LiveStandings`, `penalties.DT/SG/TIME` par `slotID`), lancé avec le pont REST,
  seulement après `session_ready()` ; réglage `lmu_ui_socket` (store `uiPenaltyFeed`, sous « Pénalités détaillées ») ; exposé
  `rest.ui_penalties` ; `PenaltyTracker.update(…, ui)` type la pénalité quand le centre de messages se tait. `b64` de
  `widget_server.rs` passé `pub(crate)`.
- ✅ **G12 relais pilote** : `mSteamID` lu dans `LMU_Data` (`vehScoringInfo` à 1632 + 560, pas 584, +536 ; disposition recoupée
  avec `mIsFixedSetup` = 1980 et `LMU_TELEM_BASE` = 128464), gardé seulement si le nom du pilote concorde avec le bloc rF2 ;
  `LiveStanding.steam_id` (texte) ; `engineer/driverSwap.ts` ; famille radio `driverSwap` (1ʳᵉ de `EXTRAS_OFF_BY_DEFAULT`).
- ✅ **G10 tours suspects** : `LapEligibility.limitsOk/limitsGained`, `state.strictLimits` (réglage `coach_strict_limits`).
- ✅ **G1 conditions** : `coach/conditionsDiff.ts` (paliers 1-3, effet plus dur / plus facile / neutre ; vent en km/h comme
  `LiveWeather`), méta de réf enrichie (`tyreLeft`, `windSpeed`, `windDir`), annonce une fois par réf et par séance
  (`coach_conditions_note`) ; contexte IA « Conditions vs coach reference » + « Pending penalties » ; prompt système (< 6 500 car.).
- ✅ **G2 silences** : `coach/silence.ts`, motif dominant après 2 tours sans diagnostic (`coach_silence_note`).
- ✅ **G13 avis par conseil** : `radioLog.coachSay` (clé `coach:<code>`), conseils du coach dans la revue radio, malus de redite 3 min.
- ✅ **G11 bips** : `brakeCue.ts` (3-2-1 + freinage, repères `brake_dist` de la réf coach chargée par le hook), bip d'angle mort
  (même `ProximitySpotter`), `useDriveCues` dans `App` ; drapeaux `brake_cues` / `blind_spot_beep` (Voix › Annonces + onboarding « Sons »).
- ✅ **Assistant setup** : gravité (1 ou 2 crans), virages moyens (chaînes lentes/rapides alternées), 4ᵉ verdict + conseil de suite.
- ✅ **Stratégie** : tour de formation en option (1er relais + total). **Overlay Météo** : élément « Prévision » (off).
- ✅ Corrigé : contexte IA « wind … m/s » alors que la valeur est en km/h.
- ✅ Visite guidée (coachP1, setupsP2), changelog 1.0.10 (5 langues), `VALIDATION-EN-JEU.md` § 000.
- ✅ Tests : 8 517 TS, Rust OK (dont 5 du websocket) ; typecheck `tsconfig.app.json` et lint propres. Pas d'essai en jeu.
- ⏳ Écarté après analyse : outil de pression à froid (déjà couvert par la fenêtre de pression de l'ingénieur), chat de stream,
  Event Booth, abonnement. **G3 vidéo par tour** non commencé : demande ffmpeg (téléchargement à valider) ou Media Foundation.
- 📋 **Prochaine étape** : dérouler `VALIDATION-EN-JEU.md` § 000 en jeu (surtout le websocket 6398 au chargement), puis décider de G3.

### 2026-11-24 — ielle 3.1.0 (lecture statique REA, aucun code modifié)

- ✅ **Cible** : `%LOCALAPPDATA%\GOFast\current` (Velopack), `GOFast.App.dll` 3.1.0, .NET 9, WPF + Blazor WebView2, SQLite/EF Core,
  Kestrel local (source navigateur OBS, accès LAN). Multi-jeux : LMU, iRacing, ACC, AC, AMS2, F1. Lecture des métadonnées (REA
  `inspect_managed_artifact`) et des chaînes ; membres trop volumineux pour REA (budget 64 Mo). App non lancée, aucun appel réseau.
- ✅ **LMU** : shared memory rF2 + lecteur natif, import des `.duckdb` du jeu (via le `duckdb.dll` de LMU), REST (`/rest/watch/*`,
  `/rest/garage/getPlayerGarageData`, `/rest/garage/UIScreen/RepairAndRefuel`, `/rest/sessions/weather`), **websocket `/websocket/ui`**,
  installation auto des `.svm`, fin de séance LMU auto, touche « cache-setup » pour le stream.
- ✅ **Neura** (ingénieur IA, cloud `neura.gofast.gg`) : analyse par virage contre un tour de comparaison (Pro Lap / classement / perso),
  phases Braking/Coasting, points de focus + « habitudes », radar de compétences, **refus explicites** quand la preuve manque, correction des
  conditions (piste, vent, carburant plus lourd que la référence).
- ✅ **Autres** : vidéo par tour (capture D3D11 + ffmpeg, buffer tournant, quota disque) synchronisée au replay avec épingles Neura ;
  optimiseur de setup par questionnaire (problème / zone / vitesse / gravité, puis suivi « résolu / autre problème ») ; outil pression pneus ;
  overlays (bips avant point de freinage, angle mort, météo prévue, chat Twitch/Kick/YouTube) ; mode événement (rig, classement) ; VR OpenXR.
- 📋 **Idées retenues pour arbitrage** : G1 correction conditions/carburant dans la comparaison au tour de référence ; G2 refus motivés du coach ;
  G3 vidéo par tour liée à la télémétrie ; G4 questionnaire « problème de comportement » → réglages ; G5 bip d'angle mort ; G6 mode « cache-setup »
  pour le stream ; G7 sonder `/websocket/ui` ; G8 radar de compétences. Détail : réponse de session du 24/11.
- 📋 **Prochaine étape** : arbitrage du mainteneur ; si go, G1 + G2 (logique coach seulement, sans nouvelle dépendance).
- ✅ **Passe approfondie (même jour)** : REA refuse les membres de `GOFast.App.dll` même filtrés (budget de 64 Mo) → désassembleur IL
  maison en Python (scratchpad, `ildump.py` : chaînes, appels, champs, constantes par méthode, 28 897 méthodes). REA utilisé sur
  `GoFastOverlays.Components.dll` (`ev_d0d50a1f…`) et le JS `wwwroot` (`ev_a8c52112…`, JS lisible et commenté).
  Constats vérifiés dans le code IL :
  - **Websocket LMU** `ws://127.0.0.1:6398/websocket/ui`, envoi `{"messageType":"SUB","topic":"LiveStandings"}`, lecture
    `body[].slotID` + `penalties.{DT,SG,TIME}` → type de pénalité par voiture. Chez nous : rien sur 6398.
  - **REST** : `VM_STEER_LOCK` (angle de braquage, pour l'échelle du volant à l'import), `WM_COMPOUND-W_FL…RR` (gomme par roue),
    `wearables.body.aero/suspension`, `/rest/watch/sessionInfo` (`endEventTime`, `maxTime`), prévision `WNV_*` sur 5 nœuds (déjà chez nous).
  - **Tours** : un tour « valide » qui gagne des pas de limites de piste pendant le tour est marqué SUSPECT ; la complétion attend la
    confirmation du jeu (`mTotalLaps`) et rejette les « téléportations ». Changement de pilote détecté par steamId (relais).
  - **Conditions vs référence** (`ConditionsDiffService`) : piste, air, carburant (poids), âge des pneus, humidité, densité de l'air,
    vent (force + direction, 8 secteurs), gomme (5 niveaux LMU), humidité de piste (sec < 0,33 humide < 0,66 mouillé), composé ;
    seuils par jeu sur 3 paliers ; phrase « plus facile / plus dur / mixte » + effet du vent sur les lignes droites.
    Chez nous : `staleness.ts` bascule seulement fresh/indicative (temp > 8 °C, humidité > 0,1, composé, build), sans rien dire au pilote.
  - **Neura** : radar local à 3 axes (virages = vitesses mini/moyennes vs réf ; volant = variation totale du braquage normalisé ;
    pédales = écart de traces sur une grille filtrée médiane) ; contrôle « tour complet » d'une réf (≥ 90 % de points X/Y, longueur
    ±5 % de la carte) ; taxonomie de 17 constats (brakePoint, peakBrake, brakeRamp, brakeRelease, trailBrake, entrySpeed, turnIn,
    apexLine, apexPoint, coast, throttlePickup, fullThrottle, exitLine, steering…) ; résumés en cache marqués FRESH/STALE selon la
    version du moteur ; avis sur un constat avec 5 raisons (inexact, mauvais endroit, peu clair, inutile, autre).
  - **Overlays** : compte à rebours sonore 3-2-1 avant le point de freinage de la réf (Web Audio, 3 styles, avance réglable, position
    extrapolée entre deux lectures) ; analyse du virage en direct (temps et vitesse à l'apex vs réf) ; alerte « classe plus rapide »
    avec ETA ; mesure de fraîcheur des données affichées (lecture → affichage, horloges calées).
  - **Vidéo** : capture de la fenêtre du jeu, ffmpeg `h264_nvenc/amf/qsv` sinon CPU, segments en anneau (`ringMinutes`), son du seul
    jeu (repli « tout ce que j'entends »), découpe par tour, diagnostic de saccades, lecture synchronisée de 2 vidéos côte à côte.
  - Hors sujet pour nous : boutique de setups, outil de pression ACC (cibles 27/30 psi), tâches internes, Event Booth (QR par relais).
- 📋 **Idées révisées** (détail dans la réponse de session) : G1 conditions vs réf montrées au pilote ; G2 refus motivés ;
  G9 pénalités par le websocket 6398 ; G10 tour « suspect » (limites gagnées pendant le tour) ; G11 bip de freinage 3-2-1 ;
  G12 relais pilote par steamId ; G13 avis par constat du coach ; G3 vidéo par tour (gros chantier).

### 2026-11-23 — Voix préparée : noms de classe recollés depuis le paquet (non commité)

**Demande** : « c'est Piper qui me donne les messages de test » / « on a les phrases enregistrées pour ça », puis « Oui, ajoute-les ».

- ✅ **Diagnostic** (journal `absent du paquet de voix, Piper : …` + empreintes du paquet FR installé) : les réponses chiffrées du banc d'essai sont bien recollées (« 42 minutes restantes », « pneus à 85 degrés »…). Piper ne prenait la main que sur les phrases avec une classe (« Position 2 en LMP2… ») ou un nom de pilote (« Devant toi, J. Weber… », voulu). Cause : `cls` figurait dans `FREE_TEXT_VARS`, donc tout gabarit avec `{{cls}}` était écarté.
- ✅ `cloudVoiceSegments.ts` : `buildLexicon(…, classNames)`. Avec une liste, `{{cls}}` est un morceau nommé (comme le circuit de l'accueil), accepté sans chiffre si le texte cite une classe connue (`mentionsClass`) ; `classPieces` → morceaux à préparer. `voice.ts` passe `RADIO_CLASSES` (nouvel export de `engineer/text.ts` = Hypercar, LMP2, LMP3, GT3, GTE, les noms que `radioClass` peut dire) et ajoute les morceaux à `cloudSegmentPrepTexts` (donc à « Préparer la voix » et au script du paquet). Classe hors liste → Piper comme avant.
- ✅ Tests : `radio.suite` (+7 : deux gabarits enchaînés, classe sans chiffre, classe hors liste, nom de pilote). `voice.suite` « liste du banc : toute préparée d'un coup » prépare maintenant `list.all` comme le bouton (l'ancien raccourci `prepare` filtrait les textes à chiffre, « L M P 2 »). `tsc`, eslint, `npm test` 8350/8350.
- ✅ **Paquets regénérés** (clé fournie par le mainteneur dans la conversation, passée en variable d'environnement seulement ; ⚠️ à révoquer) : 31 FR, 28 EN, 30 ES, 32 DE, 31 IT morceaux, 0 échec, ≈ 0,10 $. Archives `voice-pack/voice-pack-<langue>-v1.zip` refaites (on reste en v1 : jamais publiés dans une version de l'app), `VOICE_PACKS` (tailles + sha256) mis à jour dans `assets.rs`. Copiés dans `%APPDATA%/com.cparfait.lmustatsviewer/voice_pack/<langue>` du poste de dev : « Position 2 en LMP2, 1.7 sur le leader », « En tête en Hypercar », « GT3 derrière, 2 secondes » entièrement couverts.
- ✅ **Mis en ligne** (demande du mainteneur) : les 5 anciens `voice-pack-*-v1.zip` supprimés sur le VPS, nouveaux envoyés par `upload-packs.sh`, tailles publiques vérifiées, sha256 du FR public = celui de `VOICE_PACKS` (pas de cache intermédiaire, openresty seul). Un navigateur qui aurait déjà téléchargé un paquet v1 dans la semaine peut le garder en cache (`immutable`) : l'app vérifie le sha256 et refuserait l'ancien.
- 📋 **Prochaine étape** : relancer l'app (manifestes relus au démarrage), rejouer « quelle position » dans le banc d'essai (voix du paquet attendue) ; révoquer la clé Cartesia donnée dans la conversation.

### 2026-11-23 — Page Stratégie refondue en 3 étapes (non commité)

**Demande** : « je ne trouve pas que la page soit bien explicite actuellement et optimisée », puis « Tout (points 1 à 4) ».

- ✅ **Parcours en 3 étapes** (`Strategy.tsx` réécrit) : bandeau cliquable Essais → Plan de course → En course, chaque étape avec son état ; chaque carte numérotée avec une ligne « pourquoi ».
- ✅ **Valeurs mesurées en essais** : `PrepState.m?: PrepMeasures` (rythme moyen glissant sur 20 tours propres, meilleur tour, L/tour, réservoir, énergie/tour, usure du pneu le plus usé, perte au stand), fusion pure `mergeMeasures` (renvoie le même objet si rien ne change), relevé à chaque tour bouclé dans `useRacePrep` (`PrepTracker.lastClean`). Stocké dans `race_prep_map` existant (champ optionnel, rétrocompatible). Bouton « Utiliser ces mesures dans le plan ».
- ✅ **Feuille de relais** : un seul état `strategy.form` (usePageState, mémoire seulement), champs groupés Course / Voiture et rythme / Équipe (réglages d'équipe masqués en solo), badge « jeu » / « essais » sur les champs pré-remplis (effacé à la saisie), bouton « Reprendre depuis le jeu » (écrase) + alerte si le circuit du jeu ≠ celui de la feuille, tours par relais calculés si vides (réservoir ÷ conso, ou énergie), erreurs par champ, liste de ce qui manque. Nouveaux champs conso L/tour, réservoir, énergie %/tour. `planStints` calcule `fuelL` / `energy` par relais (tours + 1 tour de marge `FUEL_MARGIN_LAPS`, plafonnés au plein), `totalLaps`, `fuelTotalL`. Résumé chiffré + colonne carburant/énergie + légende.
- ✅ **Menu des stands** : interrupteur `gameWrites` sur place (même réglage que Config), bloc « Arrêt prévu » (arrêt par défaut = `num_pitstops` de la séance de course), bouton « Préparer cet arrêt dans le jeu » → `planStop` (nouveau `racePlan/stopPlan.ts`, réutilise `planPitCommand` : `pitFuelEnd` avec besoin d'énergie ou litres à embarquer, `pitTyresAll` / `pitTyresNone`), chaque écriture confirmée puis menu relu.
- ✅ i18n 5 langues (≈ 75 clés `strategy.*` ajoutées, 6 obsolètes retirées), changelog 1.0.10 (improved). Tests : `plan.suite` + carburant par relais, `plan.measures`, `plan.stop`. `tsc` propre, eslint propre, `npm test` 8343/8343.
- ⏳ Pneus neufs : la gomme choisie est la première du menu hors « No Change » / pluie (pas la gomme montée). Pas vérifié dans le jeu (écriture du menu, relevé des mesures en vraie séance).
- ✅ **Retour utilisateur (capture)** : les placeholders (6:00, 1:58.4, 20, 25, 3.2, 90) passaient pour des valeurs saisies, d'où « il manque : Durée… » sur des champs qui semblaient remplis. Les exemples s'affichent maintenant « ex. … » en italique pâle ; les champs requis vides ont un bord pointillé ambre et un badge « à remplir » ; perte au stand vide → indication « Vide : 25 s, la valeur de Config » ; volant max vide → « sans limite ». Curseurs demandés puis abandonnés par l'utilisateur (« Reprendre depuis le jeu » suffit).
- 📋 **Prochaine étape** : en `tauri dev` avec LMU, rouler 5-6 tours puis un arrêt en essais, vérifier les valeurs de l'étape 1, « Utiliser ces mesures », puis en course « Préparer cet arrêt » sur une voiture à énergie et une GT sans énergie.

### 2026-11-23 — Onboarding : bouton dev « Rejouer l'assistant » + icône voix déplacée (non commité)

- ✅ **Config › Maintenance** : action « Rejouer l'assistant de configuration (dev) », visible seulement si `import.meta.env.DEV` (absente des builds de release). Nouvelle action de store `replayOnboarding()` (`onboardingActive: true`, `onboardingSkipped: false`) : la config enregistrée n'est pas touchée, mais terminer l'assistant relance `runSetup` (import complet). Libellés `config.replayOnboarding(Tip)` en 5 langues.
- ✅ **Assistant** : le bouton haut-parleur (voix de l'assistant) n'est plus en haut à droite de l'en-tête. Il est posé **dans** le bloc de l'étape courante, en haut à droite (position absolue ; à l'étape Préférences, il se cale sur le bandeau d'import). Fonctionnalité pas encore publiée, donc pas d'entrée de changelog.
- ✅ **Phrase radio `coach.voiceUnavailable`** réécrite (5 langues, 3 variantes ≤ 70 car.) : elle explique que la question demande le coach IA en ligne et qu'il ne répond pas (avant : « Coach IA injoignable, vérifie qu'il est bien branché », peu parlant). Même clé, donc même logique (`noAnswerKey` / `radioErrorKey`). La voix préparée en ligne se régénère depuis le nouveau texte. Entrée de changelog 1.0.10 ajoutée.
- ✅ **Banc d'essai de l'ingénieur** (assistant, Config — `askEngineer` en `dryRun`) : sans réponse locale, hors test « sans IA », il dit la nouvelle phrase `coach.voiceTestNeedsAi` (« Pour cette question, il me faut le coach IA. Tu pourras le configurer plus tard dans Config, rubrique Coach IA. »), que le coach soit coupé ou incomplet. En course, rien ne change. `noAnswerKey(enabled, mode, testing)`. La clé est ajoutée à `CLOUD_PREP_ANSWER_KEYS`, 3 cas de test en plus.
- ✅ **Visite guidée** : `tour.welcomeVoice` ne salue plus (« Salut, et bienvenue… » retiré, 5 langues). Elle commence par « Je vais te faire le tour du propriétaire… », car l'assistant vient déjà d'accueillir. ⚠️ Les paquets de voix préparée v1 (`VOICE_PACKS`) contiennent l'ancien texte entier (empreinte du texte complet). Sans nouveau paquet, l'intro de la visite est donc dite par Piper.
- ✅ `tsc` propre, `npm test` 8329/8329. ⏳ Non vérifié dans l'app.
- ✅ **Paquets de voix regénérés** (jamais publiés, donc on reste en version 1) : 5 phrases par langue générées (≈ 0,12 $), archives `voice-pack/voice-pack-<lang>-v1.zip` refaites, `VOICE_PACKS` (taille + sha256) mis à jour dans `assets.rs`. ✅ **Uploadés** : les 5 adresses `https://lmu.cparfait.ovh/packs/voice-pack-<lang>-v1.zip` répondent avec la bonne taille. Sur le VPS, `docker/lmustatsviewer/packs` appartenait à root (créé par Docker au montage), d'où un `tar: Permission denied` ; il appartient maintenant à `debian` (`sudo chown`). Le premier essai a échoué (`Load key … error in libcrypto`) car `~/.ssh/id_ed25519` est une clé PuTTY. `deploy.sh` et `upload-packs.sh` acceptent maintenant `DEPLOY_SSH_KEY` (option `-i`), réglée dans `community/.deploy.env` sur `~/.ssh/id_ed25519_openssh`, la même clé au format OpenSSH. Un paquet installé n'est jamais comparé à la version publiée (seul `manifest.json` compte) : sur le poste de dev, il faut supprimer puis retélécharger chaque paquet après l'upload.
- 📋 **Prochaine étape** : en `tauri dev`, rejouer l'assistant depuis Config et vérifier la place de l'icône à chaque écran (accueil, préférences, bilan).

### 2026-11-23 — Prompt système du Coach IA aligné sur le contexte actuel (non commité)

**Demande** : « est-ce que ce prompt système est encore à jour ? » puis « Oui, mets à jour ».

- ✅ Constat : `prompts/system.ts` (réécrit le 18/10, 7957a7c) ignorait les sections ajoutées depuis au contexte. `radio.ts` les connaissait déjà.
- ✅ 5 langues, structure en 5 parties gardée : règle 3 → « Facts computed by the app » et « Computed tyre/brake insights » priment, sans recalcul ; méthode étape 3 → noms de virage seulement depuis « Corners of this track », secteurs sinon ; exemple « freine 10 m plus tard au virage 1 » → sans virage nommé ; tours `invalid` / `pause` / `partial` exclus du rythme ; pneus **et freins** ; « Fixed setup » → aucun changement de setup ; nouvelles puces Références (Ideal braking reference, Video lap guide, Engineering notes = cibles, pas des mesures, source citée) et « estimate » (arrêts des rivaux). Ligne « Question radio » gardée : sert encore quand le prompt radio dédié est désactivé.
- ✅ Taille : FR 6 303 caractères (max des 5), sous la borne de 6 500 du test. `postrace.suite` : +8 contrôles par langue (renvois aux sections, pas de « virage 1 » inventé). 8 319 tests, `tsc` OK. Changelog 1.0.10 (improved), 5 langues.
- ⏳ Un prompt personnalisé dans Config › Coach IA n'est pas touché (voulu). Pas testé sur un vrai modèle.

**📋 Prochaine étape** : lancer une analyse post-course sur une session avec virages et setup fixe, et vérifier que le coach cite les noms de la liste et ne recalcule pas les « Facts ».

### 2026-11-23 — Config : tailles de texte harmonisées (non commité)

**Demande** : « la taille des polices n'est pas la même pour tous les menus principaux » (capture : Config › Maintenance).

- ✅ `ConfigV2.tsx` : `ActionRow` en `text-sm font-medium` (comme `ToggleRow`) ; titre de `CollapsibleSection` en `text-sm font-semibold` (était en taille de base, plus gros — vaut pour toutes les sections repliables de la Config) ; « Version » en `text-sm` (était `text-xs`) ; « Notes de version » en `font-medium`, icône 16 px ; « Vérifier les mises à jour » en `text-sm`, hauteur 36 px (était `text-xs`). Changelog 1.0.10 (fixed), 5 langues. `tsc`, ESLint OK.
- ⏳ Non vérifié à l'écran (la Config ne s'affiche pas hors Tauri).

**📋 Prochaine étape** : contrôle visuel de Config › Maintenance et Audio / Voix (sections repliables) dans l'app.

### 2026-11-23 — Voix préparée : lots A et C en français, en local (non commité)

**Demande** : « Oui, lot A + C FR » ([PLAN-VOIX-PREPAREE.md](PLAN-VOIX-PREPAREE.md)).

- ✅ **Lot A** : `scripts/voice-pack/build.mjs` + `entry.ts` (bundle esbuild, comme les tests du coach). Liste = `buildPrepList` sur les textes par défaut + noms de circuit du catalogue ; empreinte = `cloudPhraseKey` (nouvelle fonction exportée de `cloudVoice.ts`, même formule que le cache : un fichier du cache se reprend tel quel) ; voix Cartesia par défaut de la langue (`defaultVoiceByLang`), `sonic-3.6`, vitesse 1,05. Reprend le cache local (`%LOCALAPPDATA%\com.cparfait.lmustatsviewer	ts_cloud`), génère le reste seulement avec `CARTESIA_API_KEY` + `--generate --yes` après devis (clé jamais écrite ni affichée). Sortie `<out>/<langue>/<empreinte>.audio` + `manifest.json` (+ `missing.txt`). **FR : 318/318 repris du cache, 9,4 Mo, 0 $.** `/voice-pack/` ignoré par git.
- ✅ **Lot C** : `commands/voice_pack.rs` (`voice_pack_manifest|missing|read`, dossier `<app_data>/voice_pack/<langue>/`, lecture seule, langue et empreinte validées, 2 tests) ; `lib/voicePack.ts` (manifestes chargés au démarrage, réglage `voice_pack` activé par défaut) ; `voice.ts` : `packOn(code)` = pas de voix en ligne active + paquet installé et activé → phrase entière ou annonce chiffrée recollée depuis le paquet, **toutes priorités**, jamais le réseau, Piper sinon ; trace `absent du paquet de voix, Piper : …` dans `app.log`. Paquet lu quelle que soit la vitesse réglée (D2). `localOnly` (visite, « Tester ») reste en Piper. Moteur « voix système » : pas de paquet.
- ✅ Tests `voice.suite` (+7) : paquet pour l'urgent et l'info, aucune requête, Piper pour une phrase absente, couverture, réglage coupé, joueur avec sa clé. `tsc -b`, ESLint, 8277 tests, `cargo test voice_pack` OK.
- ✅ Paquet FR installé en local dans `%APPDATA%\com.cparfait.lmustatsvieweroice_packr` pour écoute.
- ⏳ Pas de changelog : rien de visible pour les joueurs tant que le paquet n'est pas distribué (lots B et D). Non vérifié à l'oreille.

- ✅ **Lot B + début du lot D** (« faire un pack téléchargeable pour ne pas avoir à le refaire pour les joueurs ») : script `--zip [--version N]` → `voice-pack/voice-pack-<langue>-vN.zip` (racine `<langue>/`, PowerShell `Compress-Archive`) + taille + sha256 + ligne à coller. `assets.rs` : type `voicepack`, `VOICE_PACKS` (vide tant que rien n'est publié), URL `github.com/cparfait/lmustatsviewer/releases/download/voice-packs-vN/voice-pack-<langue>-vN.zip`, extraction dans `<langue>.new` puis remplacement, suppression ; test `voice_packs_are_pinned`. `VoicePackRow` (télécharger, interrupteur, Tester, supprimer) dans Config › Audio / Voix › Voix et dans l'assistant ; rendu seulement si un paquet est publié ou installé. Changelog 1.0.10, 5 langues.
- ✅ Mesure : **≈ 318 phrases et morceaux par langue** (pas 850). FR complet depuis le cache (archive v1 : 9 786 138 octets, sha256 `a5e4b7b9…dd5a`). EN/ES/DE/IT : 0 dans le cache, 1 271 à générer, ≈ 2,15 $ (devis du script).
- ⏳ Génération EN/ES/DE/IT : à lancer par le mainteneur avec sa clé (`CARTESIA_API_KEY`). Publication (release `voice-packs-v1` + lignes `VOICE_PACKS`) : attend la réponse écrite de Cartesia.

- ✅ **Hébergement sur le VPS, pas GitHub** (demande du mainteneur) : `VOICE_PACK_BASE = https://lmu.cparfait.ovh/packs`, URL `…/packs/voice-pack-<langue>-vN.zip`. Serveur : option `packsDir` (`PACKS_DIR`), route `/packs/*` en lecture seule, `Cache-Control: public, max-age=604800, immutable` (noms versionnés), test API (67/67) ; compose : volume `./packs:/app/packs:ro` ; `update.sh` ne touche pas `packs/`. Dépôt : `community/scripts/upload-packs.sh|.cmd [langues]` (même `.deploy.env` que deploy.sh, une connexion SSH, `tar --keep-old-files` : jamais d'écrasement, puis vérification de la taille publique). **Ordre de mise en ligne** : `deploy.cmd` une fois (volume), puis `upload-packs.cmd`, puis lignes `VOICE_PACKS` + release de l'app.
- ✅ Cartesia en tête de la liste des voix IA et fournisseur par défaut (`DEFAULTS.provider`) ; listes de fournisseurs des textes réordonnées (5 langues) ; changelog.

- ✅ **Génération lancée avec la clé fournie par le mainteneur** (passée en variable d'environnement seulement ; ⚠️ clé visible dans la conversation : à révoquer et remplacer après coup).
- ✅ **Voix off de la visite guidée dans le paquet** : `entry.ts` ajoute les `tour.<étape>Voice` (normalisés par `normalizeForTts`, désormais exporté) ; `SpeakOpts.packOnly` (texte long dit entier depuis le paquet, sinon Piper, jamais le réseau ni le recollage) ; `tourNarration.narrate` → `announce(…, { packOnly: true })`. Test `voice.suite`.
- ✅ **Voix de l'assistant du premier lancement** (« il faut une voix à l'arrivée pour expliquer les paramétrages ») : textes `onboardingVoice.{welcome,app,voice,sound,mic,test,done}` × 5 langues ; **livrée avec l'app** (`public/voice/onboarding/<langue>/<écran>.mp3` + `manifest.json` = sha256 du texte : texte modifié → fichier non lu) car aucune voix n'est installée au premier lancement ; `--onboarding` dans le script (régénère seulement les textes changés) ; 35 fichiers, 4,4 Mo, ≈ 0,25 $. `lib/onboardingNarration.ts` (HTMLAudio, même préférence que la voix de la visite, silence si fichier absent ou lecture refusée avant tout geste) ; bouton haut-parleur sur l'assistant ; `SetupPreferences.onPage`. Changelog 5 langues. ⚠️ Mêmes conditions Cartesia que le paquet (fichiers distribués dans l'installeur).

- ✅ **5 paquets complets** (voix off de la visite comprise), 0 échec, ≈ 3,25 $ au total (paquets + visite + assistant). Archives `voice-pack/voice-pack-<langue>-v1.zip` (hors git), lignes prêtes pour `VOICE_PACKS` :
  - `VoicePackAsset { lang: "fr", version: 1, label: "Cartesia", size: 12590815, sha256: "02404d0050c2213c088debb84c21d2365b07af951fd12db6cdcb071014d24bc2" },`
  - `VoicePackAsset { lang: "en", version: 1, label: "Cartesia", size: 12825453, sha256: "382f607acbe42c76e18126d9b0b75039cbd5aef5e2c266ddafcb2e0134ad1fc8" },`
  - `VoicePackAsset { lang: "es", version: 1, label: "Cartesia", size: 14785758, sha256: "46c64b8f960a350aeded825b69817bf5c5d143f768bd277d724310b25c0c7398" },`
  - `VoicePackAsset { lang: "de", version: 1, label: "Cartesia", size: 14523815, sha256: "1fd6ffb9acba9fa1b2b6a451238c66f4871c43995e1a998103b9faebf68e160f" },`
  - `VoicePackAsset { lang: "it", version: 1, label: "Cartesia", size: 14813497, sha256: "e001a2bc7abf20c0ced2aeb535cd8b6fb2889d5d54530dd7b89fd0f8305cf353" },`
  Paquet FR à jour copié dans `%APPDATA%\com.cparfait.lmustatsvieweroice_packr` pour écoute.

- 🐛 **Retour du mainteneur (banc de test en Piper)** : cause principale = paquet **sans morceaux** (le script n'appelait pas `setCloudSegmentSource(segmentTemplates)` → `cloudSegmentPrepTexts` vide : 318 phrases entières au lieu de ≈ 900 avec nombres, unités et parties fixes ; aucune réponse chiffrée ne se recollait). Corrigé dans `entry.ts`, ≈ 570 morceaux par langue générés en plus (≈ 2,45 $), archives refaites (les lignes `VOICE_PACKS` ci-dessus sont **périmées**, cf. sortie du script). Vérifié par sonde : « position » et « qui est devant » contiennent un nom de pilote → Piper (attendu). Dans le test sur base vierge, le paquet n'était de toute façon pas installé (pas publié).
- ✅ **Morceaux générés** (2ᵉ passe) : FR 906, EN 898, ES 916, DE 899 complets ; **IT d'abord 855/898 : crédits Cartesia épuisés, complété ensuite (898/898)** (HTTP 402 `quota_exceeded`) sur les 43 derniers (surtout des noms de circuit, `voice-pack/it/missing.txt`) → archive IT non créée. Relancer `--langs it --generate --yes --zip` après recharge (≈ 0,03 $). Lignes `VOICE_PACKS` à jour (remplacent les précédentes) :
  - `VoicePackAsset { lang: "fr", version: 1, label: "Cartesia", size: 23378043, sha256: "7bb8443be535e5572fb61854bfa83cb8997c6421dee91eb9b70f74739719c9cc" },`
  - `VoicePackAsset { lang: "en", version: 1, label: "Cartesia", size: 24043529, sha256: "574b5470b17b4f68bffb17ea63f3a60ded3341508171f1e3110734e88332073e" },`
  - `VoicePackAsset { lang: "es", version: 1, label: "Cartesia", size: 27228057, sha256: "6d339253cf946d9aed45a9d5b9c28c7692c0b07bb8dbb66a0d3a800c8d02a60c" },`
  - `VoicePackAsset { lang: "de", version: 1, label: "Cartesia", size: 26822085, sha256: "b93790402116d07c1d8b6743b1fc274b34d33cc2c3f73cbdcd7f28046b85c57a" },`
  - `VoicePackAsset { lang: "it", version: 1, label: "Cartesia", size: 27683034, sha256: "e61a147c2d9d976637888e609ab4b32ef7d8f46beab8431d9dc11adbb4224a78" },` (43 derniers morceaux générés avec une 2ᵉ clé fournie par le mainteneur, elle aussi à révoquer.)
- ✅ Banc : « tu es combien », « on est combien » → position (`router.ts`) ; question non comprise : la réponse « pas compris » s'affiche aussi dans le fil (`emit coach-voice`, avant : « … » sans fin).

**📋 Prochaine étape** : écouter (assistant sur base vierge, visite guidée, banc de test) ; révoquer la clé Cartesia exposée ; après accord écrit de Cartesia : `deploy.cmd`, `upload-packs.cmd`, coller les 5 lignes ci-dessus dans `VOICE_PACKS`, publier.

### 2026-11-23 — Premier lancement : préférences réglées pendant l'import (non commité)

**Demande** : « des réglages qu'on pourrait demander au lancement la première fois ? micro, sons, voix à télécharger… liste tout et ajoute ça au parcours ».

- ✅ **Inventaire retenu** (ce qui sert au premier lancement, le reste reste en Config) : langue ; thème, icône de la barre des tâches, mises à jour auto, intro, voix de la visite ; ingénieur vocal (activation, voix Piper de la langue à télécharger + génération des phrases proposée après téléchargement, débit Ingénieur/Complet, volume, effet radio, prénom à la radio, écoute d'un exemple) ; sons (sortie audio, son du jeu baissé, bips PTT) ; micro et commandes vocales (modèle Vosk, dictée Parakeet, micro + vumètre, touche « Parler », bouton du volant, Maintenir/Bascule). **Écartés** : coach IA (clé tierce, renvoyé à Config › Coach IA dans le bilan), communauté (déjà proposée au lancement par `CommunityInvite`, après l'assistant), overlays (masquage auto déjà par défaut), fuseau horaire, raccourcis secondaires.
- ✅ `Onboarding.tsx` : sélecteur de langue (drapeaux) sur l'écran d'accueil. L'import part puis l'assistant enchaîne sur l'étape `prefs` **pendant** l'import (`startImport`) ; bilan quand les deux sont finis (sinon écran d'attente). Erreur d'import → écran d'erreur comme avant. Étape `indexing` supprimée. Le bilan rappelle la visite et le coach IA (`onboarding.doneNext`).
- ✅ `components/onboarding/SetupPreferences.tsx` (chargé en `lazy`) : 4 écrans, Sons et Micro seulement si l'ingénieur vocal est activé ; tout facultatif.
- ✅ Refactor : `ShortcutCapture`, `WheelButtonRow`, `MicDeviceRow` (+ vumètre), `WakeWordRow`, `DriverNameRow`, `ToggleRow` sortis de `ConfigV2.tsx` vers `components/config/VoiceSetupRows.tsx` (partagés, comportement inchangé).
- ✅ Textes `onboarding.prefs*` × 5 langues, changelog 1.0.10 (added). `tsc -b`, ESLint, 8270 tests OK. Rendu des 4 écrans vérifié au navigateur (montage manuel, hors Tauri : catalogues de voix vides).
- ⏳ Non vérifié dans l'app Tauri : téléchargements pendant l'import, vumètre, capture du bouton volant, sélecteur de langue de l'accueil.

- ✅ **Retours du premier essai** : (1) écran Micro incompréhensible (Vosk / Parakeet / moteur de dictée) → `onboarding/SpeechModels.tsx` : un seul choix « Complète (recommandée) » (Vosk + Parakeet, dictée Parakeet) ou « Légère » (Vosk seul), un bouton qui télécharge ce qui manque ; le détail reste en Config. (2) « tester l'ingénieur comme si on était en course pour qu'il réponde à des questions test » → `EngineerRaceTest.tsx` : course d'exemple (`sampleLiveData`, déjà utilisée par « Tester »), questions à la voix **ou** tapées, fil questions / réponses (événement `coach-voice`). Pendant qu'il est affiché, `lib/engineer/testMode.ts` (compteur) fait passer la touche « Parler », le bouton du volant et le mot déclencheur en `dryRun` (`useCoachVoice`) : course d'exemple hors séance, commandes reconnues non exécutées. Placé à la fin de l'écran Micro et dans Config › Parler › Tester (au-dessus de l'ancien testeur local / IA). Une « course de démo » scriptée a été essayée puis retirée (ce n'était pas la demande). Changelog 1.0.10, 5 langues ; tsc, ESLint, 8270 tests OK.
- ✅ **Retours suivants** : banc de test **au micro** avec des **questions sûres** (pour ne pas entendre « pas compris ») : `engineerTest.questions`, 8 questions par langue vérifiées une à une (routeur + réponse sur `sampleLiveData`, sonde esbuild hors dépôt) — carburant, écart, position, dernier tour, temps restant, température des pneus, pilote devant, arrêt. Bouton « Maintenir pour parler » qui émet `ptt-wheel` (même chemin que le volant). Banc en **dernier écran** (`test`) de l'assistant, **seulement si l'ingénieur vocal est activé** (demande : « si la personne l'active »). Config › Parler : `SpeechModels` remplace `DictationEngine` + liste Vosk (« pareil sur la config pour alléger »). Thème sombre par défaut (section 2).
- ✅ Choix de la voix dans l'assistant (« utiliser Pierre par défaut ou faire tester les voix pour faire choisir ») : `lib/usePiperPick.ts` (sorti de `ConfigV2`, partagé) → l'écran Ingénieur vocal liste chaque voix installée et chaque locuteur (UPMC › Jessica, Pierre) avec « Tester » et un bouton radio. **Pierre par défaut (décision du mainteneur 2026-11-23)** : la préférence FR valait déjà UPMC / locuteur 1 (`stores/app.ts`, non persistée), mais le catalogue proposait Tom au téléchargement → on entendait Tom. `assets.rs::default_voice_id` : en FR, la voix proposée (étiquette « voix par défaut », bandeau, accueil de la voix) est UPMC ; test du catalogue étendu. Choix explicite existant inchangé ; un joueur qui n'a que Tom garde Tom (repli de `resolve_model`).
- ✅ Voix IA en ligne expliquée (« il faut l'expliquer ») : ligne + bouton « Comment ça marche ? » (`CloudVoiceGuide`) sur l'écran Ingénieur vocal de l'assistant ; guide complété (`cloudGuide.s1P4` : visite et « Tester » toujours en voix locale ; `s3P4` : phrases préparées seulement avec la voix IA activée).
- 💡 **Redemandé (2026-11-23)** : « proposer les voix Cartesia par défaut, sauf quand on n'a pas la phrase » = la demande du 2026-11-06 (voix préparée livrée avec le logiciel). Plan rédigé : [PLAN-VOIX-PREPAREE.md](PLAN-VOIX-PREPAREE.md) (paquet par langue téléchargeable, lu « paquet d'abord, Piper sinon », 5 lots, 6 décisions D1-D6). Conditions Cartesia lues le 2026-11-23 : redistribution ni autorisée ni interdite, usage commercial selon l'abonnement → mail à Cartesia avant toute publication ; dev et tests locaux possibles avant.
- ⚠️ Bases de test dans `%APPDATA%\com.cparfait.lmustatsviewer` : vraie base = `test_bak_lmu_cache.db*`, voix/modèles d'origine = `test_bak_tts` / `test_bak_stt` ; premier essai = `test_run1_lmu_cache.db*`. À restaurer après les tests.

**📋 Prochaine étape** : sur base vierge dans l'app, dérouler accueil (changer de langue) → import → 4 écrans (télécharger la voix et le modèle Vosk pendant l'import, tester micro et volant) → bilan → visite guidée narrée avec la voix téléchargée.

### 2026-11-23 — Overlays : masquage automatique global « Masquer hors piste » (non commité)

- ✅ Nouveau réglage global `OverlaysConfig.autoHide` (**activé par défaut**, y compris pour les configs existantes sans la clé ; hors profils) + bouton « Masquer hors piste ON/OFF » dans la barre de la page Overlays.
- ✅ `overlaySituation` expose `offTrack` = jeu non connecté, `paused` (pause ou séance quittée), pas de séance, ou pas de voiture joueur. `overlayHidden(v, sit, autoHide)` masque tout si `autoHide && (offTrack || inPits)` ; les filtres par overlay (stands, séances) restent cumulables. Jamais appliqué en Mode Édition. Appliqué à la fenêtre overlay et aux pages VR/OBS.
- ✅ Conséquence : jeu fermé ou en menu → plus aucun overlay par-dessus les pages de l'app.
- ✅ Page Overlays ouverte = aperçu : elle émet `overlay-preview` (true au montage, false au démontage ; la fenêtre overlay redemande l'état via `overlay-preview-request` à son ouverture) → tous les overlays activés restent visibles pour les régler, malgré le masquage. Retour utilisateur : sans ça, plus rien ne s'affichait sur la page une fois la conf validée.
- ✅ Correctif aperçu : en revenant sur la page, les overlays restaient masqués (StrictMode envoie true/false/true coup sur coup, et les `emit` Tauri peuvent arriver dans le désordre → dernier reçu = false). Message `{ open, seq }` (`overlayPreviewMsg`, seq croissant) : la fenêtre overlay ignore tout message plus ancien que le dernier appliqué ; renvoi de sécurité 500 ms après l'ouverture de la page. ✅ Confirmé par l'utilisateur dans l'app (2026-11-23).
- ✅ Textes 5 langues, entrée changelog 1.0.10, 9 tests (`overlays.visibility`) ; tsc, ESLint, 8267 tests OK.
- ⚠️ Non vérifié en jeu : valeurs de `paused`/`connected` dans les menus LMU et en replay.
- ✅ **Choix utilisateur** (« il faut avoir le choix ») : options globales `autoHideGarage` (défaut ON, box du garage) et `autoHidePitLane` (défaut OFF, voie des stands), affichées sous la barre quand « Masquer hors piste » est actif. `overlayHidden(v, sit, OverlayAutoHide)` ; `OverlaySituation.inGarage` séparé de `offTrack` (hors jeu seulement). Helper `autoHideOf(cfg)` (store).
- ↩️ Essai annulé (même jour) : limiter l'aperçu de la page Overlays au hors-jeu pour voir l'effet de « garage/stands ». Choix utilisateur : **sur la page Overlays, tout reste affiché** ; on teste le masquage en changeant de page.
- ✅ Page Overlays : cartes triées actifs d'abord, puis ordre alphabétique du titre traduit (`localeCompare`, langue courante) — demande utilisateur.

**📋 Prochaine étape** : valider en jeu (menus, garage, sortie des stands, replay) puis publier la 1.0.10 pour que les testeurs aient le masquage aux stands, le filtre par séance et ce réglage.

### 2026-11-23 — Vue 3D : hauteurs des bordures de piste fiabilisées (non commité)

**Demande** : « améliorer les soucis de hauteurs de routes bordure ».

- ✅ **Cause** : `Track3D` donnait à chaque sommet de bord l'altitude du point de trajectoire le plus proche **en 2D, sur toute la boucle** (sous-échantillonné rn/1200), gauche et droite cherchés séparément. Là où deux portions se frôlent (épingle, droites parallèles, pit lane), le bord prenait l'altitude de l'autre portion → lames, marches, ruban vrillé.
- ✅ `trackSurface.ts` : `TrackSurface.progress` (0→1, index source / longueur du tour) par section.
- ✅ `Track3D` : recherche **guidée par la progression** (fenêtre ±6 % du tour, bouclée), repli global si le point trouvé est à > 40 m (tour partiel, stands) ; altitude **projetée sur le segment** (plus d'escalier) ; **une altitude par section** (milieu L/R, dévers ignoré) ; lissage circulaire ±4 sections.
- ✅ `tsc` propre. Changelog 1.0.10 (fixed), 5 langues.
- 📋 **Prochaine étape** : contrôle visuel en vue 3D sur Spa (La Source / pit lane) et Sebring ; si un décalage persiste sur des tours très différents du plus rapide, passer la progression en distance (`Lap Dist`) plutôt qu'en index.

### 2026-11-23 — Visite guidée : un passage par menu, et ouverture après l'onboarding réparée (non commité)

**Demande** : après un test de l'onboarding sur base vierge, « il faudrait [une visite] pour expliquer comment utiliser l'app et expliquer chaque menu ».

- ✅ **Bug** : la visite ne s'ouvrait jamais après la première configuration. `runSetup` passe `isConfigured` à vrai dès la fin de l'import → `App` démontait `Onboarding` avant l'écran « Configuration terminée », dont le bouton (`handleFinish`) ouvre la visite. Correctif : `onboardingActive` (store `app`), mis à vrai au lancement de l'import (`doSetup`, `handleManualSetup`), levé par `handleFinish` ; `needsOnboarding = (!isConfigured || onboardingActive) && …`.
- ✅ **Contenu** (`GuidedTour.tsx`, `tour.*` × 5 langues) : 15 étapes — accueil (navigation ← → / Échap), puis **une par menu dans l'ordre de la barre** (Profil, Records, Sessions, Classements, Setups, Live, Stratégie, Overlays, Télémétrie, Config), puis ingénieur vocal et coach (Config), bouton de lancement du jeu, aide. Chaque étape ouvre sa page et entoure `nav-<clé>`. **Live sans `route`** : la page `/live` est plein écran sans barre (`isLive`), la visite y perdrait ses cibles. Anciennes clés `stats|refs|garage|tele` retirées (textes datés : « page Références ») ; `spotter|coach|play|finish` conservées. Contrôle : toutes les clés présentes dans les 5 langues.
- ✅ Changelog 1.0.10 (« added ») ; `tsc -b` et ESLint OK.
- ⏳ Non vérifié à l'écran : parcours complet de la visite dans l'app (une autre fenêtre était au premier plan) et enchaînement onboarding → bilan → visite sur base vierge.
- ✅ Voix off de la visite : texte FR de référence dans [VISITE-VOIX.md](VISITE-VOIX.md) (écrit pour la synthèse vocale, ~4 min 30). **Décision : voix Piper d'abord, Cartesia ensuite.** Intégré : `tour.<étape>Voice` + `tour.voiceOn|voiceOff` (5 langues) ; `src/lib/tourNarration.ts` = point unique (`narrate`, `stopNarration`, préférence `lmusv.tour.voice` en `localStorage`), moteur actuel `previewVoice(…, { localOnly: true })` (Piper, repli voix système), comme « Tester » en Config. `GuidedTour` lit l'étape 350 ms après son ouverture (le changement d'étape coupe la phrase), coupe la voix à la fermeture **seulement au passage ouverte → fermée** (au démarrage, `cancelSpeech` couperait l'ingénieur), bouton haut-parleur dans la bulle. Persona première personne (étapes 12 et 15) gardée : même voix que l'ingénieur.
- ✅ **Bulle redessinée** (retours à l'écran) : bandeau dégradé `primary` (icône, « Étape n sur 15 » `tour.stepOf`, titre, icône en filigrane), barre de progression en 15 segments cliquables (remplace les points), points en cartes cochées, transition par étape, égaliseur animé dans le bouton voix pendant la lecture (`onSpeechEvent`), pied avec rappel ← → Esc. **Liseré `ring-2 ring-primary` + halo** : la bulle se perdait en thème sombre. ⚠️ Le jeton CSS est `--color-primary` (Tailwind 4) : un `var(--primary)` dans un `box-shadow` invalide **toute** la déclaration — l'assombrissement autour de l'élément entouré avait disparu (corrigé, vérifié à l'écran). Animations maison dans `index.css` (`tour-pop-in`, `tour-step-in`, `tour-eq`, coupées si `prefers-reduced-motion`) — `tw-animate-css` n'est **pas** installé, les classes `animate-in` présentes ailleurs dans le code sont sans effet. Pastilles des menus à l'accueil essayées puis retirées (demande).
- ✅ **Prononciation FR** (`normalizeForTts`, voix française, texte affiché inchangé) : « LMU Stats Viewer » → « L M U Stat vieweur », « Le Mans Ultimate » → « Leman ultimète », « Overlay(s) » → « Oveurlaid », « Salut » → « Salu » — graphies données après écoute ; valent aussi pour l'ingénieur.
- ✅ `tour.recordsP2` : « … de la communauté et OhneSpeed » (5 langues).
- 📋 **Prochaine étape** — Sur base vierge : onboarding jusqu'au bilan, clic « Accéder au dashboard », parcourir les 15 étapes (cibles entourées, pages ouvertes, Live sans quitter la barre). Écouter la narration Piper (FR, puis au moins une autre langue) : prononciation, durée par étape, coupure au changement d'étape et à la fermeture. Ensuite : narration Cartesia dans `tourNarration.ts`.

### 2026-11-23 — Audit : constats restants (crates Rust, multiclasse, atelier, homonymes, modales, chargement, régie) (non commité)

**Demande** : « fais ce qu'il reste à faire » → fin de l'[audit](AUDIT-2026-11-23.md).

- ✅ **Crates Rust** (OSV) : `quick-xml` 0.36 → **0.42**, `rusqlite` 0.31 → **0.41** (`libsqlite3-sys` 0.39.1), `zip` 2 → **9**. OSV : 0 avis sur ces versions. `quick-xml` ≥ 0.38 émet les entités à part (`Event::GeneralRef`) et les noms en `str` : `xml_parser.rs` accumule texte + entités par nœud (`field_text`, `resolve_ref`) et applique les champs à la **fermeture** de la balise ; `trim_text(false)` + rognage du texte complet ; attributs gardés **bruts** comme avant. **Non-régression : empreinte `Debug` du parseur sur les 224 XML réels identique à l'octet entre 0.36 et 0.42** (65 Mo, 2 755 entités ; test `#[ignore] dump_real_corpus`, `LMU_XML_DUMP=<fichier>`). `rusqlite` 0.41 et `zip` 9 : aucune adaptation.
  - Restent dans `Cargo.lock`, acceptés : `zip` 2.4/6.0 (build-deps de `sherpa-onnx-sys` / `libduckdb-sys`, compilation seulement), `quick-xml` 0.39 (`plist` de `tauri-utils`, macOS), `zip` 4.6 (`tauri-plugin-updater` 2.10.1, dernière stable ; inutilisé sous Windows avec `createUpdaterArtifacts: true`, artefact signé vérifié avant usage).
- ✅ **Multiclasse** : `SessionListRow` gagne `class_grid_pos` et `class_participants` (voitures de la classe du joueur). Liste : départ = `class_grid_pos`, arrivée = `class_position / class_participants`, tri « Départ » sur `class_grid_pos`. Détail : « Toi : P{classe} / {voitures de la classe} ». Rang général / plateau (bloc résultat du détail) inchangé, cohérent.
- ✅ **Valeurs du jeu** : `src/lib/finishStatus.ts` (`finishStatusLabel`, `settingLabel` partagé avec le Dashboard) ; `None`/vide → « — », `DNF`/`DQ`/`Finished Normally` traduits (`sessions.statusDnf|statusDq|statusFinished`, 5 langues), « Race Weekend » → Week-end. Appliqué : liste, détail (bloc + classement), Dashboard.
- ✅ **Atelier** : `scan_setups` → `scan_setups_in` (testable) ; **mise à jour en place par `svm_path`** (UPDATE / INSERT / DELETE des seuls disparus et doublons) au lieu de vider la table : identifiants et métadonnées stables. **Encodage** : `decode_svm_bytes` (UTF-8 sinon Windows-1252, table 0x80–0x9F) aux trois lectures ; `write_svm_atomic` réécrit dans l'encodage d'origine (`svm_bytes_for`). Les nouveaux fichiers restent en UTF-8.
- ✅ **Homonymes** : l'index delta compare aussi `file_path` (homonyme de même date dans un nouveau dossier → réindexé, chemin mis à jour) ; `purged_files.file_path` (migration `ALTER TABLE`, NULL = ancienne purge → repli nom + date).
- ✅ **Modales** (`DialogHost`) : `@radix-ui/react-dialog` (déjà en dépendance, inutilisé) — titre/description reliés, confinement Tab, Échap/clic extérieur = annuler, focus initial sur **Annuler** si `destructive`, restitution du focus à l'élément d'origine (`rememberFocus`/`restoreFocus` : pas de `Dialog.Trigger`). Vérifié au navigateur (Vite 5174, `DialogHost` monté à la main) : Tab/Maj+Tab bouclent, Entrée sur destructive → `false`, focus rendu, prompt présélectionné puis Entrée → valeur.
- ✅ **Chargement** : 15 pages en `React.lazy` + `Suspense` (Dashboard, Onboarding, NotFound restent immédiates) ; `preloadMyPositions` via `import()` dynamique. Chunk principal **5,06 Mo → 3,71 Mo** (gzip 1,58 → 1,23 Mo). Le reste du chunk : hooks live de `App`, dictionnaires i18n (5 × 4 466 chaînes) — piste suivante si besoin.
- ✅ **Régie** : note `config.regieNoteNetwork` (5 langues) dans `RegieSettings` ; `MAINTENANCE.md` §5 « Serveurs réseau locaux : modèle de confiance » (widgets 127.0.0.1, régie LAN + code/jeton/verrouillage, HTTP clair assumé en réseau domestique, HTTPS écarté à ce stade : certificat autosigné incompatible avec le QR code).
- ✅ Tests : 4 nouveaux (`entities_keep_surrounding_spaces`, `homonym_in_new_folder_is_reindexed`, `rescan_keeps_ids_and_metadata`, `cp1252_setup_round_trips`). `cargo test --lib` : **213 réussis**, 7 ignorés (corpus réel 224/224 compris). `tsc -b`, ESLint (0 erreur, 8 avertissements inchangés), 8 258 assertions, `npm run build` OK. Changelog 1.0.10 : 4 entrées « fixed » + homonymes ajoutés à l'entrée « données ».
  - Les tests Rust ont tourné dans un `CARGO_TARGET_DIR` séparé (l'app de dev lancée verrouille les DLL sherpa de `target/debug`), avec `resources/stt/lib` et `resources/stt/sherpa` dans le `PATH`.
- ⏳ Non vérifié dans l'application Tauri : pages Sessions/Détail sur une vraie course multiclasse, rescan de l'atelier sur un setup accentué réel, navigation entre pages chargées à la demande, téléchargement d'un modèle vocal (extraction `zip` 9), ouverture d'une base existante avec `rusqlite` 0.41.
- 📋 **Prochaine étape** — Passe de validation dans l'app (`npm run tauri dev` après fermeture de l'instance en cours) sur les points ⏳ ci-dessus, puis validation en piste ([grille](VALIDATION-EN-JEU.md)) avant la diffusion de la 1.0.10.

### 2026-11-23 — Audit : lot sécurité et livraison (dépendances, signature de release) (non commité)

**Demande** : « fais la suite » → lot 2 de l'[audit](AUDIT-2026-11-23.md) (§3).

- ✅ **Service communautaire** : `zod` 3.25.76 → **4.6.7** (`shared` + `api`, avis élevé GHSA-mrhx-c7xc-m3w5), `hono` → 4.13.20, `@hono/node-server` → 2.1.11. Aucune adaptation de code nécessaire (`z.ZodIssueCode.custom`, `.strict()`, `.superRefine`, `.refine(fn, "msg")` toujours acceptés). `npm audit --omit=dev` : 0. Typage OK, **66/66 tests** (validation des envois, Steam, ingestion, suppression).
- ✅ **Application** : `react-router` 7.15.0 → 7.18.6, `fflate` (via `three-stdlib`) 0.6.10 → 0.6.11 ; outillage (vite 6.4.6, postcss, babel, js-yaml…) corrigé sans changement majeur. `npm audit` : 0 (prod + dev). Seul `package-lock.json` change. Build, 8 258 assertions, lint (0 erreur, 8 avertissements comme avant).
- ✅ **Release** : `release.yml` gagne un job `versions` (Ubuntu, secondes) qui exige `package.json` = `tauri.conf.json` = `Cargo.toml` = `version.json` et tag = `v<version>` ; puis `ci` (`ci.yml` rendu appelable par `workflow_call`, rejoué sur le SHA du tag : lint, typage, coach, **tests Rust Windows**, **communauté**) ; `release` `needs: [versions, ci]`. Les étapes lint/typage/tests du job `release` sont retirées (doublon). Script de versions testé localement (cohérent, mauvais tag, dispatch, `Cargo.toml` en retard). `RELEASE.md` §A.3 mis à jour.
- ⏳ Non vérifié : exécution réelle du workflow sur GitHub (premier tag), navigation (liens profonds) et carte 3D dans l'application après la montée de version, déploiement de l'image communautaire sur le VPS (version déployée à comparer).
- ⏳ Dépendances Rust (OSV : `quick-xml`, `libsqlite3-sys`, `zip`) non traitées dans ce lot.
- 📋 **Prochaine étape** — Trier les avis Rust par usage (import XML, archives de ressources, SQLite) et monter les crates concernées ; puis lot 3 « qualité d'usage » (positions multiclasse, rescan de l'atelier, focus des confirmations).

### 2026-11-23 — Audit : lot intégrité des données (4 constats P1 + 1 P2) (non commité)

**Demande** : traiter le lot « intégrité » de l'[audit](AUDIT-2026-11-23.md) (§1).

- ✅ **Purge figée** : `purge_empty_sessions` délègue à `purge_empty_in(&mut Connection, mode)`. Le garde-fou « player » lit `player_name` via la connexion déjà verrouillée (avant : `db::config_get` reprenait le `Mutex` non réentrant → application figée au lieu du message prévu).
- ✅ **Purge sur état passé** : revalidation du `mtime` disque juste avant d'agir ; un XML modifié depuis le scan (ou présent mais illisible) est écarté, ni retiré de l'index ni supprimé. Suppression par `id` des seules entrées revalidées. La commande renvoie désormais `PurgeReport { indexRemoved, filesRemoved, filesFailed, skippedChanged }` (avant : nombre de lignes en base présenté comme fichiers supprimés). Message de fin enrichi (`config.purgeSkippedChanged`, `config.purgeFilesFailed`, 5 langues).
- ✅ **XML en échec** : `sync_results` lit le fichier entièrement (`parse_xml_file`) **avant** toute écriture, puis remplace l'entrée dans un `SAVEPOINT index_file` (rollback du seul fichier en cas d'erreur SQL). L'ancienne séance garde son ancien `mtime` → retentée au passage suivant. Le parseur refuse un fichier vide ou tronqué (profondeur d'imbrication ≠ 0 à `Eof`).
- ✅ **Liens setup → séance** : nouvelles colonnes `setups.linked_xml_filename / linked_session_type / linked_session_ord` (clé stable : fichier, type, rang parmi les séances de même type). `db::remember_setup_links` les rafraîchit avant toute suppression (début de `sync_results`, `reset_index`) sans écraser la clé d'un lien déjà orphelin ; `db::restore_setup_links` rattache en fin de sync les liens orphelins (jamais un lien `NULL`). Le rescan de l'atelier (`scan_setups`) reporte la clé avec les autres métadonnées.
- ✅ **Scan incomplet (P2 partiel)** : une entrée de dossier illisible suspend le retrait des séances « disparues » et le nettoyage de `purged_files` pour ce passage. L'identification des homonymes entre dossiers (nom + mtime) reste à traiter.
- ✅ Tests : 5 nouveaux (`purge_guard_returns_error_instead_of_locking`, `purge_skips_file_changed_since_scan`, `unreadable_xml_keeps_previous_session`, `setup_link_survives_reindex_and_xml_update`, `truncated_or_empty_xml_is_rejected`). `cargo test --locked --lib` : 209 réussis, 6 ignorés. Corpus réel (`smoke_index_real_data`) : 224/224 XML, 0 erreur avec le contrôle de fin de fichier. `tsc -b` et ESLint (fichiers touchés) OK. Changelog 1.0.10 : 2 entrées « fixed ».
- ⏳ Non vérifié dans l'application : purge et réindexation sur une copie des XML via l'interface.
- 📋 **Prochaine étape** — Lot « sécurité / livraison » de l'audit : Zod 4 et Hono corrigés côté `community/api` (rejouer validation, Steam, ingestion), puis conditionner la signature de release aux tests Rust du SHA du tag et vérifier tag ↔ `version.json`.

### 2026-11-23 — Audit de l'application V3 et du service communautaire

- ✅ Revue du dépôt V3 au commit `74b1f98`, des parcours Windows sur les données du jeu, du service communautaire, des dépendances npm et Rust, et de la livraison. Résultats et constats priorisés dans [le rapport](AUDIT-2026-11-23.md).
- ✅ Build web réussi. ESLint : 0 erreur, 8 avertissements. 8 258 assertions TypeScript, 204 tests Rust Windows après relance avec accès au bouclage et au coffre de test, 66 tests communautaires. Import en mémoire de 224 XML réels sans erreur.
- ⏳ Défauts prioritaires : références de sessions instables, remplacement d'XML sans isolation par fichier, verrou repris dans le garde-fou de purge, suppression disque fondée sur un index ancien, dépendances de production à mettre à jour. Contrôles restants : piste réelle, services tiers, restauration PostgreSQL et mise à jour signée. Changements de cette session limités à la documentation.
- 📋 **Prochaine étape** — Corriger le verrou et la revalidation de la purge sur une copie des XML, puis faire passer la réindexation d'un XML incomplet sans perdre la séance précédente ni ses liens de setup.

### 2026-11-21 — J1 + J2 : multiplicateurs de séance, diagnostic du plugin (non commité)

**Demande** : « J1 + J2 ».
- ✅ **J1 recadré** : chez nous la conso et l'usure sont **mesurées en séance** (multiplicateur déjà inclus) ; le menu des stands du jeu
  donne sa propre estimation. Pas de calcul faussé à corriger, contrairement à ce que disait la veille. J1 réduit à : lire, afficher, donner à l'IA.
- ✅ **J1** : route `ROUTE_SESSION_SETTINGS` (`/rest/sessions`, toutes les 60 s, comme la météo) dans `lmu_rest.rs` ; `parse_session_settings`
  ne garde que `SESSSET_Fuel_Usage` et `SESSSET_Tire_Wear`, lus dans le libellé `stringValue` (« x2 », « 2x », « ×1,5 ») ; un nombre nu est
  refusé (peut être un rang de liste). Objet, tableau (`settingID`) ou un niveau d'imbrication acceptés. `LmuRestLive.settings`.
  Front : `sessionMultipliers` (frais ou vieilli), ligne du contexte IA dans `restContextLines`, bandeau `SessionMultipliersBadge` sur Live
  (seulement si ≠ x1). Les `mFuelMult`/`mTireMult` de la mémoire partagée (options du joueur rF2) restent non utilisés.
- ✅ **J2** (`tools.rs`, page Outils › Diagnostic) : `plugin_dma` (`EnableDirectMemoryAccess` du bloc de notre DLL : 0 = ok, 1 = info avec
  bouton « Remettre à 0 ») ; `plugin_runtime` (`%SystemRoot%\System32\msvcr120.dll`, notre DLL l'importe, vérifié dans le binaire ; lien
  Microsoft) ; `plugin_host` (`PluginsAdapter.exe` à la racine du jeu, présent sur ce PC ; jeu lancé sans ce processus = warn).
  Commande `fix_plugin_dma` : refus si LMU tourne, sauvegarde `CustomPluginVariables.JSON.lmusv-<horodatage>.bak`, seule la valeur est
  réécrite (mise en forme et autres plugins intacts), confirmation en ligne dans l'UI.
- ✅ **Décision** : DMA laissé au choix du pilote (statut info, pas warn). À 1, le plugin rF2 alimente `m_current_pit_speed_limit` et
  `m_status_message`, que nous lisons : le remettre à 0 coûte la limite des stands et les messages de course. Les plantages en 1.4.1.3 sont
  une affirmation de la veille, non constatée ici.
- ✅ Textes 5 langues (`tools.diag_plugin_*`, `tools.diagDma*`, `live.sessionMult*`), changelog (2 entrées, version en cours).
- ✅ Tests : `npm test` 8 258 OK (`rest.suite` : `sessionMultipliers`, contexte IA) ; `cargo test --lib` 204 OK (`session_settings_multipliers`,
  `tools_plugin_dma`, `tools_plugin_host_status`) ; `tsc -b` et eslint propres ; clippy : rien de nouveau.
- ✅ **Format réel capturé** (jeu lancé, menus puis week-end hors ligne) : 62 clés `SESSSET_*`, chacune `{currentValue, numStepsTotal,
  settingID, stringValue, uiSelectionType, valueType}`. Réglage normal = `stringValue` **« Realistic »** (`currentValue` 1, `numStepsTotal` 3),
  pas « x1 » : `mult_label` le lit comme 1 (correctif `fix(rest)` + test sur ce relevé). Certains libellés sont traduits (« Par défaut ( 10 ) »).
- ✅ **Cran x2 relevé** (week-end créé par le mainteneur, conso x2) : `stringValue` « X2 », `currentValue` 2 ; lu x2 par `mult_label`.
  Échelle déduite : 1 Realistic, 2 X2, 3 X3 probable, 0 non vu (Off ?). Prise en main de LMU par l'outil d'automatisation impossible :
  le jeu ignore les clics simulés.
- ✅ **Bandeau Live vu dans l'app** (`npm run tauri:dev`, week-end Spa, conso x2) : « Réglages de la séance : conso ×2 » sous le setup chargé.
- ✅ **Diagnostic vu par le mainteneur** (jeu lancé) : « Accès direct à la mémoire : Désactivé » (`EnableDirectMemoryAccess=0`, pas de
  bouton), « Runtime Visual C++ 2013 : Présent », « Hôte des plugins : PluginsAdapter.exe est présent » (processus vu, sinon warn).
- ⚠️ **Non vérifié** : crans 0 et 3 ; bouton DMA sur un fichier à 1 ; cas d'erreur (runtime absent, hôte bloqué) ; lien `aka.ms`.
- 📋 **Prochaine étape** : jeu lancé, `curl http://127.0.0.1:6397/rest/sessions` pour confirmer le format (libellés des multiplicateurs),
  puis lancer le diagnostic de la page Outils et le bouton DMA sur une copie de `CustomPluginVariables.JSON` à 1.

### 2026-11-21 — ielle 1.1.2 (build 328), passe 316 → 328 (aucun code modifié)

- ✅ **Version** : `pack_328`, **v1.1.2**, installé le 21/11 ; `pack_316` supprimé par leur updater (pas de diff direct, datation par les
  souches `.py` et les commentaires datés). ~210 souches sur 420 changées entre le 05/11 et le 20/11. Patch note servi par leur serveur, absent.
- ✅ **Site** : aucun changelog public. **Starter gratuit sans ingénieur vocal** (Paddock, Moments, Carrière, overlays OBS) ; Sprint 11,99 €/mois
  (ingé, spotter, entraînement, Régie Live) ; Performance 19,99 €/mois (setup à la voix, Top 1 %, écuries). Jeux : LMU + iRacing, sources ACC,
  AMS2, R3E, F1 25, AC, AC Evo, AC Rally, rF2 présentes dans le pack.
- ✅ **Acquisition** : diagnostic du plugin LMU (`EnableDirectMemoryAccess` remis à 0 jeu fermé après sauvegarde, VC++ 2013, `PluginsAdapter.exe`
  en quarantaine antivirus, jamais d'écriture sans geste du pilote) ; REST `/rest/sessions` (~60 `SESSSET_*` : multiplicateurs conso/usure/dégâts,
  couvertures, pneus dispo), `TireManagement`, `brakeinfo`, `chat` ; menu des stands rempli automatiquement avec ratio d'essence ; tables de repli
  limite des stands et conso par circuit ; « Éclaireur » (missions participatives, enregistrements bruts envoyés) et envoi des `.duckdb` du jeu ;
  événements poussés aux overlays (arrêt + durée, record, damier).
- ✅ **Cerveau/radio** : I3 (jaunes de secteur), I4 (spotter : même classe qui prend un tour, freinage du rival), I6 (lecture d'un ordre) faits
  chez eux. Nouveau : aide au retour en piste et compte à rebours box (`radio_immediate`), concentration selon la durée de la phrase avant le
  prochain freinage (`concentration`), encouragements après dépassement, retardataire « pas une menace », alerte setup de qualif chargé / non
  sauvegardé, avant-course avec objectif et option d'économie, bascule jour/nuit, première séance guidée.
- ✅ **Interface** : Dojo (« Ça se joue ici » = 3 virages les plus coûteux cliquables sur la carte + geste à essayer ; filtre tour raté : >10 % de
  la référence ou virage <70 % de la vitesse mini) ; débrief court (record battu de…, verdict mesuré des réglages essayés) ; ~80 succès avec fonds
  d'écran générés depuis l'historique ; cinématiques V1 ; fonctions payantes floutées ; parrainage.
- ✅ **Écarts vérifiés chez nous (grep)** : `/rest/sessions` lu seulement pour `weather` ; `fuel_mult` seulement dans `postrace-context.ts`
  (pas dans `strategy.ts`) ; rien sur `EnableDirectMemoryAccess` / `PluginsAdapter` ; `mTimeOfDay` non lu ; un seul `vFlagYellow`.
- 📋 **Idées classées** : J1 multiplicateurs de séance (`/rest/sessions`) dans carburant/pneus/stratégie ; J2 diagnostic plugin complet ;
  J3 filtre « tour comparable » dans le coach par virage ; J4 jaunes par secteur filtrés ; J5 concentration selon durée de phrase ;
  J6 aide au retour en piste ; J7 « Ça se joue ici » dans `SessionDetail` ; J8 contrôles au départ (setup de qualif, plein en tours) ;
  J9 événements de course poussés aux widgets ; J10 argumentaire « ingénieur vocal gratuit » sur le site. Écartés : Éclaireur et envoi des
  télémétries (contraire à « rien ne quitte le PC sans accord »), chat du jeu à la voix.
- 📋 **Prochaine étape** : arbitrage du mainteneur ; si go, J1 + J2 (faible effort, format `/rest/sessions` à capturer en jeu).

### 2026-11-19 — Retours testeur beta.2 : alerte de blocage, overlays aux stands / par séance, beta.3 (non commité)

- **Constat** (testeur sur `1.0.10-beta.2`, qui contient déjà le mode Strict du 19/10) : « flat-spotting » encore trop fréquent ; overlays : plus de lignes, disparaître aux stands, distinguer essais / qualif / course.
- ✅ **Blocage** (`tyreEvents.ts`, profil `strict`) : frein ≥ 20 % exigé (`minBrake`, `tel.brake` 0-1 passé par `useRaceEngineer`) — sans ça un tête-à-queue, une roue en l'air ou une glissade comptaient ; **une annonce par roue et par train de pneus** (`oncePerTyreSet`), réarmée quand la gomme restante remonte d'au moins 1 point (`NEW_TYRE_WEAR_GAIN`, suivi aussi aux stands). Profil `sensitive` inchangé. Tests `race.suite` (+4).
- ✅ **Overlays** : `OverlaySettings` gagne `rows?`, `hideInPits` (faux par défaut), `sessions` (tout coché) ; registre `OverlayDef.rows` (classement 12 par défaut, 6-40 ; relatif 3 de chaque côté, 1-10) ; filtre pur `overlaySituation` / `overlayHidden` dans `lib/overlays.ts` (stands = `in_pits` du joueur ou `pit_state` ≥ 2 ; séance via `mSession`, warm-up = essais ; hors session rien filtré), appliqué dans `OverlayRoot` (jamais en Mode Édition) et `WidgetPage` (VR/OBS). UI : onglet Contenu › « Quand l'afficher » + curseur de lignes. i18n 5 langues, changelog 1.0.10 (ajout + correction). Tests `pure.suite` (+13).
- ✅ Décision « Overlays figés » (section 2) mise à jour : rouverte de fait.
- ✅ `tsc -b` propre, ESLint propre, `npm test` : 8 252 réussis, 0 échec.
- ⏳ Non vérifié dans l'app (page Overlays et fenêtre overlay nécessitent Tauri + le jeu).
- ✅ **Bêta `1.0.10-beta.3`** (2026-11-20) : build LOCAL non signé (pas de clé updater → pas de `latest.json`, erreur de signature attendue en fin de build), seul `version` de `version.json` passé à `1.0.10-beta.3` (propagé par `build.rs`, `cargo check` ×2), puis les 5 fichiers de version remis à 1.0.9 (`git checkout`). Contient ces correctifs et tout le travail non commité. Installeur : `src-tauri/target/release/bundle/nsis/LMU Stats Viewer_1.0.10-beta.3_x64-setup.exe` (52 Mo).
- 📋 **Prochaine étape** : envoyer la beta.3 au testeur et la faire valider (blocage en course longue avec arrêt pneus ; overlays masqués à l'entrée des stands et réaffichés en sortie ; filtre course / qualif ; classement à plus de 12 lignes).

### 2026-11-07 — Vidéos de présentation (/brag + Hyperframes), aucun code de l'app modifié

**Demande** : « installe brag et fais moi une vidéo de mon projet », puis une présentation de toutes les fonctionnalités, en 5 langues, avec voix.

- ✅ Outils installés hors dépôt : skills `brag` / `brag-slim` (`~/.claude/skills`), CLI **Hyperframes 0.9.20** (`npm -g`) et ses skills mis à jour.
- ✅ **Vidéo courte** (22 s, musique + bruitages) : `brag-output/brag.mp4`, projet `brag-output/composition/`.
- ✅ **Présentation complète** (12 scènes, 93 à 110 s selon la langue) : `brag-output/presentation-{fr,en,es,de,it}.mp4` + affiches `.jpg`. Projets : `composition-long/` (FR, modèle) et `composition-{en,es,de,it}/`, textes dans `brag-output/strings.json`.
- ✅ Voix **Cartesia** (Sonic 3, émotion « happy », clé du mainteneur, non stockée dans le dépôt) : Jules (FR), Finn (EN), Carlos (ES), Leander (DE), Lorenzo (IT). Chaque scène est calée sur la durée de sa phrase (aucune accélération).
- ✅ Captures du site (`community/site/assets/img/shots`) avec curseur avant/après sombre → clair ; noms des autres pilotes floutés sur la capture de course.
- ✅ Formulation retenue (mainteneur) : « Local : rien ne quitte votre PC **sans votre accord** » (classement en ligne opt-in) ; « Vos données restent sur votre PC » retiré.
- ✅ `brag-output/` ajouté au `.gitignore`. Musique CC BY 4.0 : créditer « Music: Sascha Ende, ende.app (CC BY 4.0) » en cas de publication.
- ✅ Révisions du mainteneur : voix plus énergique (émotion « excited », pauses 0,3 s), intro avant l'accroche, curseur avant/après sombre → clair sur chaque écran, mention « thème clair ou sombre », scène Records sur le **classement communautaire** (capture du site, pseudos floutés) au lieu d'ohne_speed, « setup » sans s dans la voix FR.
- ✅ **Déployé** (2026-11-07 21 h 03, `d0df059`, test de bout en bout OK). Puis, demande du mainteneur : la vidéo **remplace la capture d'accueil** (fenêtre du hero), la section `#video` séparée est supprimée (`?v=72`, non commité).
- ✅ **Vidéo sur le site** (`community/site`) : d'abord une section `#video` sous la capture d'accueil, `assets/video/presentation-{fr,en,es,de,it}.mp4` (~10 Mo chacune, 1080p) + affiches `.jpg` ; la source suit la langue de la page (`setPromoVideo` dans `assets/js/app.js`, repli anglais), `preload="none"`. Textes `video.*` dans `i18n.js` (5 langues), `?v=71`. Aperçu local : `serve-site.mjs` sert désormais `.mp4` / `.jpg`. Aucune modification de la CSP (`media-src` hérite de `'self'`).
- 📋 **Prochaine étape** : commit + déploiement du site par le mainteneur (54 Mo de vidéos ajoutés au dépôt) ; captures de l'app en EN/ES/DE/IT et une capture des overlays en jeu si on veut les montrer.

### 2026-11-06 — Phrases Piper générées d'avance, proposées à l'installation (non commité)

**Demande** : « à l'installation de piper il faut générer les phrases ou le proposer avec la voix que l'on a choisi ».
- ✅ **Cache disque** : `<cache>/tts_piper/<voix>/<clé>.wav`, voix réelle résolue par Rust, clé (locuteur, vitesse, langue, texte) calculée par le front. `tts_synthesize` relit avant de lancer Piper et écrit toute phrase fixe dite (lecture à travers). Effacé à la suppression de la voix.
- ✅ **Génération** (`piperPrep.ts`) : phrases fixes de `buildPrepList`, sans les morceaux, une à une ; reprise possible ; arrêt si voix, locuteur ou vitesse changent, ou après deux échecs.
- ✅ **Proposition** : à l'installation, seulement si la voix installée est celle qui parlera. Sinon ligne « Phrases Piper préparées » dans la Config, qui suit la voix choisie.
- 📏 **Mesure** (UPMC, ce PC, un seul processus Piper) : 269 phrases, 31 s, 25 Mo, 115 ms par phrase en moyenne. En ~300 phrases, d'où « environ une minute et 30 Mo » annoncés. Non mesuré dans l'app, où Piper tourne en priorité basse.
- ⚠️ **Gain modeste une fois le moteur lancé** : ~0,15-0,2 s par phrase (déjà préchauffées pour les alertes). Le vrai gain : pas de chargement du modèle et phrases non préchauffées. Une vitesse changée crée une autre série de fichiers, jamais purgée tant que la voix reste installée.
- ⏳ **Non vérifié** : le dialogue et la ligne à l'écran (Config hors Tauri), la génération dans l'app, y compris pendant une séance.
- 📋 **Prochaine étape** : installer ou choisir une voix dans l'app, lancer la génération, vérifier `tts_piper` dans le cache et le départ des phrases ; puis commit de mes lignes seules.

### 2026-11-06 — Banc d'écoute : toutes les phrases générées (non commité)

**Demande** : « ajoute toutes les phrases qui sont générées sur le banc ».
- ✅ `cloudVoicePrepList.ts` : `buildPrepList`, liste unique du devis et du banc, pour qu'ils ne divergent pas. Section en bas du banc : phrases entières puis morceaux, filtre, état et écoute (IA, Piper).
- ✅ Un seul sondage du cache pour toute la liste (`cloudCacheMissing`), pas un par ligne comme les exemples du haut ; composant `memo` pour ne pas redessiner des centaines de lignes à chaque touche.
- ✅ `playBench(..., exact)` : le texte de la liste est déjà celui du cache, il n'est pas renormalisé. Le filtre ignore la casse, mais pas les accents (« generee » ne trouve pas « générée »).
- ✅ `tsc -b`, `npm test`, lint, build, dont `voice.suite` (liste, préparation, écoute). Non vu à l'écran : la page Config ne s'affiche pas hors Tauri.
- ✅ **« Alertes en voix locale » coupé après préparation complète** (demande : « il faut désactiver ça si on a tout préparé ») : à la fin d'une génération par le bouton, sans échec (`prepFreesLocalAlerts`). Pas si rien n'était à générer, ni si des phrases ont échoué : le pilote peut le réactiver et son choix tient. Une alerte non préparée (autre langue, autre vitesse) part en Piper, jamais sur le réseau. Le cas « tout déjà prêt, réglage encore activé » reste manuel.
- 📋 **Prochaine étape** : ouvrir le banc dans l'app, vérifier le compte (il doit égaler le devis) et la fluidité ; lancer « Préparer la voix » et voir le réglage se couper.

### 2026-11-06 — Ollama en tête, port modifiable (non commité)

**Demande** : « mets ollama en premier », « il faut pouvoir changer le port de ollama ».
- ✅ **Ordre** : Ollama en tête de `PROVIDERS`, donc du menu d'ajout, où il est présélectionné. Les barres de fournisseurs configurés gardent l'ordre d'ajout (`ai_provider_list`).
- ✅ **Port** : `ai_ollama_port` (11434 par défaut), champ dans le formulaire d'Ollama, ajout comme édition. Port invalide : enregistrement bloqué. Voyant de la carte et liste des modèles relus au changement. Hôte non réglable : toujours `localhost`.
- ✅ `tsc -b`, `npm test`, lint, build (`freeai.suite`, section `ai.ollama`). Non essayé avec un vrai serveur Ollama sur un autre port, ni à l'écran dans l'app.
- ✅ **Boutons de test du Coach IA** (demande : griser « Tester l'IA » sans voix IA, « Tester » = voix locale) : « Tester » joue une phrase en `localOnly`, « Tester l'IA » grisé si `cloudVoiceOn()` est faux. Décision prise sans demander : l'ancien « Tester » vérifiait la connexion au modèle, sans son ; gardé sous le libellé « Connexion », sinon un pilote sans voix IA n'aurait plus aucun test du modèle. Aide (`aiHelpStep`) corrigée dans les 5 langues.
- 📋 **Prochaine étape** : essayer un port modifié avec Ollama lancé (`OLLAMA_HOST=127.0.0.1:11500`) ; puis commit de mes lignes seules.

### 2026-11-06 — Accueil au circuit préparé en amont (non commité)

**Demande** : « la voix arrive qq secondes après l'arrivée sur le circuit ».
- ✅ **Préparation** en tête de l'effet de `useRaceEngineer` : dès que tracé et voiture sont connus, même jeu en pause ou horloge arrêtée. `prewarmSpeech` synthétise la phrase (5 s au plus) avant de la rendre disponible.
- ✅ **Communauté** : attente 4 s → 1,5 s (`COMMUNITY_TIMEOUT_MS`) ; la réponse tardive est gardée pour l'accueil suivant (`communityBests`, tant que l'app tourne).
- ✅ **Mesure** dans `logs/app.log` : durée des données, de l'audio, et attente avant transmission.
- ✅ `tsc -b`, eslint, `npm test` 7 719/7 719. Le hook n'est pas exécuté par les tests : gain à mesurer en jeu. Limite : rien avant que le jeu expose le tracé et la voiture du joueur.
- ⚠️ **Voix IA en ligne** : cette préparation ne suffisait pas. `prewarmSpeech` ne fait aucune requête, et l'accueil n'était jamais assemblable car le nom du circuit n'est pas un morceau : il partait donc en direct sur le réseau (réglages du mainteneur : Cartesia, `numbers: all`, `alertsLocal`).
- ✅ **Morceaux de l'accueil dans « Préparer la voix »** : noms de circuits (`KNOWN_TRACK_NAMES` + tracés déjà roulés, `arrivalTrackNames`), `vRecallIntro` et `vArrivalCommunityTop` sans ponctuation de bord. `{{track}}` reconnu comme nom sur `vArrival` et `vArrivalFirst` seulement (ailleurs, une température) ; `namePiece` refuse chiffres et ponctuation, pour qu'il n'avale pas une phrase. 38 noms du catalogue : 784 caractères, ≈ 0,04 $ chez Cartesia.
- ✅ **Lecture** : option `preferAssembled` posée sur `recall:track` : recollé en réglage « alertes » aussi, jamais en « rien de recollé » ; morceau manquant → en direct, comme avant. Trace `accueil recollé…` ou `accueil non recollé…`. Phrase fusionnée par l'arbitre avec une autre annonce : pas d'option, donc en direct.
- ✅ `tsc -b`, `npm run lint` (0 erreur), `npm test` 8 186/8 186, dont `voice.suite` (file vocale jouée, 0 requête une fois préparé) et l'accueil dans les 5 langues (`radio.suite`). Une idée écartée : une phrase rédigée par l'IA (le mainteneur parlait de la voix IA).
- ⏳ **Non vérifié** : rendu à l'oreille des raccords autour du nom du circuit, gain réel en jeu. Il faut relancer « Préparer la voix » pour générer les nouveaux morceaux.
- 💡 **Demande suivante du mainteneur** : livrer la voix préparée dans le logiciel, 5 langues, comme voix par défaut. Mesures : 1 716 fichiers = 46 Mo dans le cache local (≈ 25 Ko par fichier), ≈ 850 phrases par langue, soit ≈ 4 250 fichiers et ≈ 100 Mo au plus. Rien de commencé : conditions Cartesia à faire confirmer (bundle dans un installeur non traité explicitement, licence commerciale à partir du plan Pro).
- 📋 **Prochaine étape** : lancer « Préparer la voix », rejouer une séance, lire `accueil recollé` et les durées dans `logs/app.log`, écouter les raccords ; puis commit de mes lignes seules.

### 2026-11-06 — Accueil au circuit absent sur une séance de week-end

**Signalé par le mainteneur** ; cause exacte **non établie** (le journal ne traçait pas les annonces, rien de reproduit en jeu). Réglage actif et séance `Race Weekend / Practice1` confirmés dans la base.
- ✅ **Fragilités corrigées** : `readHistory` rejeté (`computeDebrief` non protégé) annulait l'accueil en silence → circuit seul ; durée de vie de 4 s dans la file vocale → 30 s ; clé jamais réarmée à une nouvelle épreuve au même combo → `arrivalRearms`.
- ✅ **Trace** dans `logs/app.log` (source `front:radio`) : `accueil préparé`, `accueil non préparé`, `accueil transmis à la file radio`.
- ✅ `tsc -b`, `npm test` 7 719/7 719 (`coachvoice.suite`). Le hook n'est pas exécuté par les tests. Une autre session a des changements non commités dans ce dossier (rivaux REST) : ne commiter que les fichiers et lignes de ce correctif.
- ✅ **Essai du mainteneur (13 h 08)** : accueil entendu, et journal cohérent (`accueil préparé`, séance 1, puis `accueil transmis`). Un seul essai : laquelle des corrections a joué reste inconnu.
- 📋 **Prochaine étape** : si l'accueil manque encore, lire `logs/app.log`.

### 2026-11-07 — ielle : fin de bêta, aucun nouveau pack (aucun code modifié)

- ✅ **Rien de nouveau à analyser** : pack actif toujours `pack_316` (0.9.29), `pack_300` → `pack_316` déjà vu le 05/11. App non lancée par
  nous, écran de fin de bêta non contourné. Lancée le 07/11 à 00:41 : `beta_coupee.flag`, accès réservé aux Pionniers jusqu'à la V1.
- ✅ **Dates confirmées** (message de l'app + site) : bêta fermée le 06/11 à 18 h, V1 publique le **10/11 à 18 h** ; `portes_v1` encore
  en `ombre` côté app au 07/11 ; offre Pionnier close le 10/11 à 17 h 59.
- ✅ **Prix publics** (site, code de la page) : Starter gratuit ; Sprint 11,99 €/mois ou 119,90 €/an ; Performance 19,99 €/mois ou
  199,90 €/an, essai 7 jours ; Pionnier (Performance −40 % à vie) 11,99 €/mois ou 119,90 €/an. Annoncés plus tard : ACC, AC Evo, rF2, AMS2.
- ⚠️ **Conditions d'utilisation** : celles du site citent la « tentative de reverse engineering » parmi les manquements sanctionnés.
  Texte lu en extrait, pas d'avis juridique. **Décision du mainteneur (2026-11-07)** : les passes sur leurs fichiers continuent.
- 📋 **Prochaine étape** : après le 10/11 à 18 h, passe `pack_316` → pack V1 dès que l'app s'est mise à jour normalement. Reste en attente : capture réelle de `watch/standings` et `strategy/usage` en course.

### 2026-11-06 — État et conso des rivaux lus au jeu par REST (non commité)

- ✅ **Pont REST** (`lmu_rest.rs`) : `watch/standings` toutes les 5 s (carburant, énergie, phase aux stands, arrêts, pénalités) et
  `strategy/usage` toutes les 10 s (conso médiane sur 12 tours au plus, mêmes relais, hors stands). En piste ou au garage, jamais en
  pause ni aux menus. `usage` a son plafond (4 Mo) et son échec ne fait jamais reculer les autres routes. Une valeur 0 reste inconnue.
- ✅ **Ingénieur** : `StintRegistry.estimate` prend l'énergie et la conso du jeu quand elles sont fraîches (`rivalState`,
  `rivalEnergyLaps`), sinon l'historique des relais comme avant. Réponse vocale « arrêts d'un rival » et contexte du coach IA enrichis.
- ✅ **Décision** : aucune annonce spontanée tant que le format réel n'a pas été constaté.
- ✅ Tests : `npm test` 7 714 OK, `cargo test --lib lmu_rest` 31 OK, `tsc -b` et eslint propres ; clippy : rien de nouveau sur `lmu_rest.rs`.
- ⚠️ **Format non vu sur le vrai jeu** : noms de champs repris de commentaires de la veille, jamais capturés ici (jeu fermé, aucune
  capture trouvée). Si les noms diffèrent, rien ne s'affiche et le comportement d'avant reste.
- 📋 **Prochaine étape** : course en ligne ou hors ligne en cours, lire `watch/standings` et `strategy/usage` sur `127.0.0.1:6397`,
  corriger le parsing si besoin, poser la question des arrêts d'un rival à la radio, puis commit.

### 2026-11-05 — Accueil au circuit enrichi (fusionné sur `main`, `99178aa`)

- ✅ `trackRecall.ts` : `arrivalPhrase` nomme le circuit, donne le record avec cette voiture sinon celui de la classe, la mémoire du
  tracé, puis le meilleur temps de la communauté au sec (`loadCommunityBest`, attente bornée à 4 s, à la place du chrono des premiers).
  Circuit jamais roulé dans cette classe : il le dit, et seulement si la base a répondu. Hors course, comme avant ; redit au
  changement de voiture.
- ✅ **Modèle de voiture** : le direct ne donne que la livrée (`Team WRT 2026 #32:LM`, vu dans la base locale) ; `carModelOf` la cherche
  dans les livrées déjà roulées, sinon cherche un modèle dans son nom ; au moindre doute, record de la classe.
- ✅ **Décision** : le meilleur temps de la communauté peut se dire à la radio (chrono réel) ; la règle « paliers jamais à la parole,
  ni centile ni nombre de pilotes » reste entière.
- ✅ Textes 5 langues, catalogue des annonces, description du réglage, changelog 1.0.10. Tests ajoutés à `coachvoice.suite.ts`.
- ✅ **Accueil muet au garage, défaut antérieur corrigé** (signalé au 1ᵉʳ essai : « je n'ai rien eu en arrivant ») : phases de course
  actives (défaut), `policy.ts` ne laissait passer aux stands que `pit:`, `vigie:`, `watch:` ; `recall:track` était jeté puis effacé,
  donc jamais dit au garage. `recall:` ajouté à la liste. Horloge arrêtée : la phrase attend au lieu d'être perdue ; `retryS: 30` si
  une autre annonce passe devant. Correctif trouvé à la lecture du code, cause non observée directement à l'exécution.
- ✅ **Accueil entendu en jeu par le mainteneur** (« ça fonctionne ») après ce correctif.
- ✅ **« Vert, vert, vert » à l'arrivée, défaut antérieur corrigé** (2026-11-06) : le passage de `none` à `green` était annoncé même sur
  une séance déjà verte. `greenIsNews` : annoncé pour une relance après jaune, FCY ou rouge, et pour un départ de course vu en direct.
  Effet voulu : plus d'annonce du vert à l'ouverture des essais et des qualifs. Pas encore réécouté en jeu.
- ⚠️ À vérifier à l'oreille : longueur de la phrase, voix en ligne, départ de course toujours annoncé.
- 📋 **Prochaine étape** : arriver en essais sur un circuit roulé, puis sur un circuit jamais roulé, et écouter l'accueil.

### 2026-11-05 — ielle 0.9.29 (build 316), passe 300 → 316 avant leur V1, avec REA (aucun code modifié)

dans le code. App non pilotée, aucun appel à leur serveur.
- ⚠️ **REA** : serveur MCP et skill absents de cette session (`~/.claude.json`, `~/.claude/skills`) ; CLI 6.5.0 lancée depuis le
  cache npx, sans toucher à la configuration. `analyze-javascript-application` sur `studio\web` : 33 JS, 0 erreur, aucun
  point d'accès ni stockage nouveau repéré ; scripts en ligne non couverts. Le Python est lu comme donnée.
  `<app>Capture.exe` a changé, non analysé. Après l'analyse, REA réinstallé à la demande du mainteneur
  (`npx -y rea-agents@6.5.0 setup --client claude_code --yes`, serveur `rea` et skill présents) : actif à la prochaine session.
- ✅ **V1** : offres STARTER / SPRINT / PERFORMANCE (prix servis par le site, absents du pack), portes en ombre activables par
  drapeau serveur sans nouveau pack, fonctions payantes floutées, carte pilote et parrainage, refus de paiement signalé. Le code
  mentionne la V1 au **10/11** (commentaires du 02-03/11) : date à confirmer face au « demain » du mainteneur.
- ✅ **Nouveautés** : social de l'ingé (F1, pronos, paris, carnet ; LLM relu par un garde des faits), ligue hebdo LMGT3 (groupes de
  20, 3 montées / 3 descentes), popup de virage à l'échelle, carte Créateur, bases de setup de réserve, Team Radio dans les Moments.
- ✅ **Écarts vérifiés chez nous (grep)** : routes `strategy/usage`, `watch/standings`, `strategy/pitstop-estimate`,
  `strategy/overall` et `mTimeOfDay` non lus. T1, T3, T5, T6 de la veille du 31/10 ont bien leurs fichiers (`trafficPredict`,
  `rounding`, `questions`, `paceTiers`).
- 📋 **Idées** : I1 état et conso des rivaux par REST (à constater en jeu, eux-mêmes ne l'ont prouvé que sur banc) ; I2 fiche de
  notre arrêt + détail poste par poste ; I3 jaunes de secteur filtrés (tenue 3 s, préavis 12 s, un par tour) ; I4 spotter
  (freinage du rival, silence sous neutralisation, même classe qui prend un tour) ; I5 un seul chiffre du plein entre brief et
  constat ; I6 question ouverte seulement une fois lue en entier, relecture d'un ordre au mot douteux ; I7 heure et ciel du jeu.
- 📋 **Accueil à l'arrivée sur un circuit** (apprécié par le mainteneur) : nous avons `trackRecall.ts`, mais il se tait sans
  historique, ne nomme pas le circuit, range le record par classe (eux : par modèle depuis le 02/11) et ignore le record
  communautaire. Le contenu de leur ouverture est produit par leur serveur (le PC n'en garde que la mémoire anti-redite,
  `donnees/accueil_radio.json`) : son texte n'est pas lisible dans le pack.
- 📋 **Prochaine étape** : arbitrage du mainteneur ; si go, enrichir l'accueil de `trackRecall.ts`, puis I1.

### 2026-11-05 — Décisions du mainteneur appliquées (« ok sur tout », non commité)

- ✅ **Alt+C** : comportement gardé (raccourcis non réservés sans annonces, après relance).
- ✅ **Base abîmée** : `copy_identity` (`db.rs`) reprend en lecture seule, tout ou rien, identifiant, tag, jeton, puis mode anonyme, Steam et avatar. **Pas `community_enabled`** : le partage reste à réactiver. Notes du coach non reprises. L'accueil dit si l'identité a été retrouvée.
- ✅ **Tables de crans** : `learnableEntries` et `learnSelf` : seuls les fichiers du jeu apprennent. Les couples faux déjà en table ne sont pas effacés ; un fichier du jeu les écrase au cas par cas.
- ✅ **Logos** : repris de `@lobehub/icons-static-svg` 1.102.0 (MIT d'après son `package.json`), avec Groq, NVIDIA, Hugging Face, Cohere et Kilo en plus ; README dans `src/assets/provider-icons`. OVHcloud et LLM7 absents du paquet : initiale. Exception : `openrouter.svg` vient du dossier Kiro, celui du paquet étant illisible à 18 px (licence non indiquée pour ce fichier). Les logos restent des marques.
- ⏳ **Non vérifié** : reprise sur un vrai fichier abîmé (une corruption peut toucher `config`, dans ce cas rien n'est repris) et jeton relu après mise de côté ; rendu des nouveaux logos dans l'app.
- 📋 **Prochaine étape** : commit + push, déployer le site, puis `VALIDATION-EN-JEU.md` § 000.

### 2026-11-05 — CI entièrement verte sur `42b35a4`

- ✅ `checks`, `community` et `rust` (compilation et tests compris) passent, pour la première fois depuis le 2026-10-16. `release.yml` n'a pas été rejoué : son étape sherpa-onnx utilise le même script, à vérifier à la publication de la 1.0.10.
- 📋 **Prochaine étape** : déployer le site, puis `VALIDATION-EN-JEU.md` § 000.

### 2026-11-05 — CI Rust : dossier Piper manquant (commité `42b35a4`)

- ✅ **`326daf9` : sherpa-onnx réglé**, l'étape passe en 5 s avec 7z (`tar -xjf` était bien en cause).
- ✅ **Échec suivant, dans le journal** : `resource path resources\tts\piper doesn't exist` à la compilation. `tauri.conf.json` déclare ce dossier, que le job de tests ne télécharge pas. Ajout d'un dossier temporaire dans `ci.yml`, sans téléchargement.
- ⏳ **Non vérifié** : le build complet et les tests Rust sur le runner, jamais allés au bout depuis le 2026-10-16 ; d'autres échecs peuvent apparaître (tests qui dépendent des fichiers de ce PC, par exemple).
- 📋 **Prochaine étape** : commit + push, puis lire le job `rust`.

### 2026-11-05 — CI Rust : blocage de sherpa-onnx localisé (commité `326daf9`)

- ✅ **Journal de `ee32bc3`** : téléchargement réussi, blocage juste après `[sherpa-onnx] extracting`, donc dans `tar.exe -xjf`. Délai de 10 min atteint, tests Rust non lancés. Cela corrige la note du journal plus bas (« cause inconnue »).
- ✅ **Correctif** (`scripts/fetch-sherpa.ps1`) : si `7z` existe (attendu sur le runner, à confirmer au prochain passage), il retire la couche bz2, puis `tar -xf` extrait. Sinon, ancien chemin, qui marche sur le poste du mainteneur.
- ⏳ **Non vérifié** : la cause exacte du blocage de `tar -xjf` (hypothèse : `bzip2` externe) et le correctif lui-même, qui ne se prouve que sur le runner.
- 📋 **Prochaine étape** : commit + push, puis lire le job `rust` ; s'il passe, le premier build est long (DuckDB, ~25 min).

### 2026-11-05 — Limites restantes de l'audit (commité `ee32bc3`)

- ✅ **Note vocale sans « Micro prêt »** : `useVoiceNotes.ts` ouvre le micro à l'appui si le moteur est arrêté, `voice_note_keep_capture` garde la capture ; `stt_recognize_free` la garde aussi pour « note pour ce virage ».
- ✅ **Micro branché après un échec** : nouvel essai toutes les 15 s, sans répéter l'erreur, message quand il revient (`useCoachVoice.ts`).
- ✅ **Phrase fusionnée dominée** : chaque fragment suit sa règle dans `arbiter.ts` ; un chrono à `retryS` revient, un fragment sans `retryS` est abandonné.
- ✅ **Faux abandon** : voiture à plus de 20 km/h sous statut « abandon », au-delà de 1,5 s = course rechargée, retenu jusqu'à la sortie du statut (`dnfStillDriving`). ⏳ Seuil non vérifié en jeu ; **le format des sauvegardes reste à confirmer avec un vrai fichier** ; un rechargement où la voiture reste à l'arrêt, sans autre indice, annonce encore l'abandon.
- ✅ Section 7 nettoyée : migration 9, migrations 6 à 8, `layoutMap`, Interlagos.
- 📋 **Prochaine étape** : commit + push, déployer le site, puis `VALIDATION-EN-JEU.md` § 000.

### 2026-11-05 — Défauts de l'audit corrigés, icônes des fournisseurs IA (non commité)

**Demande** : « corrige tout » puis « utilise les icônes comme sur l'outil kiro ». Quatre sous-agents par domaine, puis relecture des parties risquées.
- ✅ **Radio** : budget et préférences de chronos (`exempt`), question des chronos marquée une fois entendue, plafond des dégâts, tour de sortie, faux abandon (2ᵉ lecture, `player_retired`, `RaceSeen`), nombres allemands, objectif arrondi vers le bas, plafond de relance, repères par combo avec nouvel essai, « oui/non » stricts, testeur, garde du coach.
- ✅ **Micro et voix** : `voicePolicy.ts` (micro permanent seulement avec annonces vocales), raccourcis, messages uniques, mot déclencheur et modèle absent, « l'ingénieur », bandeau de voix, erreurs de voix en ligne, libération de la voix supprimée.
- ✅ **Setups et coach** : `apply_section_updates` (texte fourni écrit ; sinon gardé si la valeur ne change pas, retiré si elle change), édition manuelle limitée aux réglages changés, `setup_link_cleared`, vidéos de variantes, commandes async de l'onglet Coach, autres voitures en Télémétrie, priorité au circuit courant, dates de record, saisie du modèle IA.
- ✅ **Stratégie, tablette, base, site** : `EnergyWatch`, préremplissage et relais, violet par classe sur la séance, carte de la tablette, envois périmés, base mise de côté seulement si abîmée (`quick_check` à l'ouverture), bandeau de combo, préchargement, catégorie de Config suivant l'adresse, source des paliers, carte des overlays, site en `?v=70`.
- ✅ **Icônes** : `ProviderIcon.tsx` et `src/assets/provider-icons/` (11 SVG repris de `Downloads\Kiro v4.0\images`, sans script). Fournisseurs sans logo : initiale.
- ⏳ **Décisions du mainteneur** :
  - Alt+C ne répond plus après relance avec annonces coupées.
  - Identité communautaire et `coach_notes` perdues quand une base abîmée est mise de côté.
  - Tables de crans déjà polluées : aucune détection sûre, les `.svm` existants les réapprennent. Piste : ne plus apprendre des fichiers portant une lignée.
  - Licence des 11 logos non vérifiée (format proche de LobeHub Icons, à confirmer) ; 7 fournisseurs sans logo.
- ❌ **CI Rust jamais aboutie depuis le 2026-10-19** : l'étape `Fetch sherpa-onnx` reste bloquée (8 exécutions sur 8 annulées, une après ~6 h ; dernière CI verte le 2026-10-16). L'archive répond (8 Mo), journaux de la CI illisibles sans authentification : **cause inconnue**. Fait : `curl.exe` à délais bornés, code de sortie de `tar` contrôlé, délai de 10 min sur l'étape (`ci.yml`, `release.yml`), 90 min sur le job. Si elle échoue encore, le message donnera la cause. La même étape est dans `release.yml` : **à régler avant de publier la 1.0.10**.
- ⏳ **Non vérifié** : rien vu dans l'app Tauri ni en jeu sauf la barre d'icônes, vue dans un aperçu temporaire. Le hook de l'ingénieur n'est pas exécuté par les tests. À valider : lignes `Clé=Valeur` relues par le jeu, icône micro de Windows, tablette réelle, lecture du menu à chaque tour (énergie automatique), coût du `quick_check` sur un disque lent.
- 📋 **Prochaine étape** : relire le changelog, commit + push, déployer le site, puis `VALIDATION-EN-JEU.md` § 000.

### 2026-11-05 — Menu des stands : erreurs traduites (commité `bb2bb76`)

- ✅ `lmu_rest_write.rs` renvoie des codes `pit_menu:*` au lieu de phrases en français ; `pitMenuErrorKey` (`lib/lmuRest.ts`) les traduit (`strategy.pitErr*`, 5 langues). La carte Stratégie affiche la vraie cause, à la lecture comme au changement. Élément absent et refus HTTP restent détaillés dans le journal de l'app (`app_warn!`).
- ✅ Test : chaque code du Rust doit avoir son texte dans les 5 langues (`rest.suite.ts`). Lint 0 erreur, `tsc -b`, `npm test` 7 261/7 261, tests Rust 179. Rien vu dans l'app Tauri.
- 📋 **Prochaine étape** : commit + push, puis micro et texte de garage.

### 2026-11-05 — Menu des stands et bornes du setup : plus de lecture au garage (C40, commité `cbf6471`)

- ✅ **Menu des stands** : `get_pit_menu` et `set_pit_menu_item` passent par `route_allowed_now` (`lmu_rest_write.rs`), même règle que le polling. Hors piste, refus sans requête au jeu, sauf avec le réglage `rest_poll_off_track`. Couvre la page Stratégie, les commandes vocales et l'énergie automatique.
- ✅ **Bornes du setup** : `get_lmu_garage_bounds(question)`. Lecture ponctuelle seulement avec `question = true`, utilisé par la question de réglage du coach (`records-context.ts`). Les panneaux Assistant, Profils et Audit et le bilan au box lisent la dernière valeur connue. Au garage, ils travaillent donc sans bornes.
- ✅ Textes `strategy.pitNone` et `live.pitCmdNoGame` (« seulement en piste », 5 langues), changelog 1.0.10, ligne ajoutée à `VALIDATION-EN-JEU.md` § 00.
- ✅ `npm run lint` 0 erreur, `tsc -b`, `npm test` 7 220/7 220, tests Rust 179 (nouveau : `pit_menu_routes_follow_the_on_track_rule`).
- ⏳ **Non vérifié** : rien vu dans l'app Tauri ni en jeu ; le plantage n'a jamais été reproduit sur cette route. Le test couvre la règle, pas l'appel depuis les commandes.
- ℹ️ La carte Stratégie reste lue à l'ouverture et sur « Relire » : page ouverte au garage, il faut cliquer une fois en piste. Erreur Rust en français dans le toast d'un changement refusé (`Strategy.tsx:91`), comme les autres messages de ce module.
- 📋 **Prochaine étape** : commit + push (avec le lot rapide), puis micro et texte de garage.

### 2026-11-05 — Audit des 83 améliorations et 45 correctifs de la 1.0.10 (aucun code modifié)

- ✅ **Méthode** : changelog comparé au code, par lecture seule ; rien n'a tourné. Correctifs : bug écarté dans le code pour 31 sur 45. Améliorations : 53 contrôlées à fond, 30 sur le branchement seulement.
- ❌ **Bugs prioritaires confirmés** :
  - C40 : `get_pit_menu` n'exige qu'une séance (`lmu_rest_write.rs:80`), donc menu des stands encore lu au garage et en pause (`Strategy.tsx:73`, `pitVoice.ts:258`) ; `SetupAssistantPanel.tsx:43` lit les bornes à l'ouverture. Risque de plantage visé par ce correctif.
  - C4 : le tour de sortie peut encore donner « meilleur temps » (`useRaceEngineer.ts:1685`, sans garde `outLapDone`).
  - A70 : « à chaque tour » limité à un chrono sur trois en course par le budget (`policy.ts:227`) ; question des chronos marquée posée avant d'être dite (`useRaceEngineer.ts:1112`).
  - A41 : le testeur avec IA plante sur les données d'exemple sans `state_of_charge` (`sampleData.ts:186`, `live-context.ts:177`).
  - A19 : secteurs de la régie, violet calculé sur les derniers secteurs et prioritaire sur vert et jaune (`live.rs:2220`).
  - A15 : `onBlur` enregistre une recherche abandonnée comme modèle IA (`AiModelPicker.tsx:85`).
- ⏳ **Autres confirmés par les sous-agents, non recontrôlés** : C2 (faux abandon, sauvegarde de plus de 10 min), C22 (base mise de côté sur toute erreur), C17 (nombres allemands 71-99), C11 (gel partiel de l'onglet Coach), C43 et A67 (carte de la régie), C12, C25, C5, A7, A17/A21, A1 (objectif arrondi), A58 (visite guidée), A4 (filtre Version du site). Une dizaine d'écarts de texte du changelog, dont A47/A72, A5/A6, A25/A26, A16/A20 qui se contredisent.
- 📋 **Prochaine étape** : commit du lot rapide, puis correction de C40 avant toute validation en jeu, puis micro, texte de garage et radio (A70, C4).

### 2026-11-05 — Lot rapide de l'audit : test et CI, cache du site, texte Steam (non commité)

- ✅ **Test** : `radio.suite.ts:565` utilise un vrai `\b`. Lint à 0 erreur (5 avertissements restants) ; `tsc -b` et `npm test` 7 220/7 220 passent.
- ✅ **Site** : fichiers passés en `?v=69` (`c7312a7` l'avait oublié).
- ✅ **Texte Steam, site et app, 5 langues** (`comm.3.d`, `faq.a7`, `faq.a9`, `steamRequired`, `steamDesc`) : une empreinte **et** le SteamID pour l'avatar, sauf si le joueur le retire ; conforme à `steam.ts:144` et `app.ts:354`. Entrée au changelog 1.0.10.
- ⏳ Non fait : commit, push, déploiement du site ; CI à revérifier après le push.
- 📋 **Prochaine étape** : commit + push, puis défauts micro et texte de garage de l'audit ci-dessous.

### 2026-11-05 — Audit des 84 ajouts de la 1.0.10 (aucun code modifié)

- ✅ **Périmètre** : section « added » du changelog 1.0.10, comparée au code ; « improved » (83) et « fixed » (45) non audités. Local : `npm test` 7 220/7 220, `tsc`, build, tests Rust 178 (5 ignorés), community 66 ; les 191 commandes Tauri et les clés i18n des 5 langues sont cohérentes.
- ❌ **CI rouge** : étape Lint en échec, ce qui arrête le job `checks` avant `tsc` et les tests. Cause : octet `0x08` au lieu de `\b` dans `radio.suite.ts:565` (depuis `c42401a`), qui rend ce test inopérant.
- ❌ **Défauts confirmés** :
  - Micro ouvert par défaut, voix coupée comprise ; interrupteur visible seulement avec les annonces vocales (`useCoachVoice.ts:59`, `ConfigV2.tsx:1821`).
  - Le texte de garage n'est pas écrit (`setups.rs:775`) : setups de l'app incohérents, tables de crans polluées, partagées ensuite.
  - `autolink` ignore le réglage et repose un lien retiré à la main (`setups.rs:596`).
  - Énergie automatique : réglage manuel écrasé avant la 1ʳᵉ écriture, échec pris pour un geste du pilote (`usePitAutoEnergy.ts:55-62`).
  - Vidéo du tracé principal pour une variante (`video-guides.ts:98`), contraire au changelog et à la décision « Références circuit ».
  - Parakeet sans score : dictée incertaine jamais redemandée (`askRules.ts:39`).
- ❌ **Oubli de `c7312a7`** : `?v=` du site non incrémenté (`community/README.md:322`) ; à corriger avant déploiement.
- ⏳ **Avant la sortie** : validation en jeu (aucune case cochée dans `VALIDATION-EN-JEU.md`, qui ne couvre pas les ajouts après le 18/10), lien + `noindex` de `setups.html`, version et date du changelog, captures, chiffres de la vitrine (« 7 fournisseurs IA », Régie et Atelier absents). Textes du changelog à corriger (5 → 10 gabarits, LMP3, « Affichage », item « rien n'est jamais modifié »).
- ℹ️ **Points de la section 7 périmés, à retirer** : migration 9 (déployée le 2026-10-22), bug `layoutMap` et entrée Interlagos d'ohne_speed (`ohne_speed.ts:159-175`).
- 📋 **Prochaine étape** : lot rapide (regex du test, `?v=`, texte Steam du site), puis micro et texte de garage, puis séance de validation en jeu.

### 2026-11-05 — Annonce du studio sur les agrégateurs de données : analyse d'impact (aucun code modifié)

- ✅ **Backend du jeu** : aucune adresse RaceControl, aucun token de jeu, aucune lecture SR/DR dans l'app, l'API ou le site (recherche dans le code).
- ✅ **API locale** : `lmu_rest.rs` et `lmu_rest_write.rs` ne parlent qu'à `127.0.0.1:6397`, seulement en séance (lectures de 2 à 60 s selon la route, recul jusqu'à 60 s). Une seule écriture, le menu des stands, opt-in.
- ✅ **Steam** : OpenID 2.0 sert à identifier le joueur sur notre serveur ; il ne donne aucun accès à LMU. Les rangs et « podiums » du site viennent de nos classements, alimentés par les fichiers locaux en opt-in.
- ✅ **EULA Steam de LMU lue via résumé automatique** : rien sur le scraping ; clauses à garder en tête : 2.1.2 (combinaison avec d'autres programmes), 2.1.4 (rétro-ingénierie, œuvres dérivées), 3.1.2.1 et 3.2 (usurpation, partage de compte).
- ⏳ **Risque résiduel** : image (site public de classements avec connexion Steam) et position du studio sur l'API locale non documentée, que l'annonce ne cite pas.
- ✅ **Mention ajoutée au site (demande du mainteneur)** : question `faq.q9` de la FAQ, 5 langues (`index.html`, `i18n.js`), entrée au changelog 1.0.10. Non commité, non déployé.
- 📋 **Prochaine étape** : capture réseau du jeu pendant une séance avec l'app, pour confirmer que les routes locales ne génèrent pas d'appels supplémentaires vers le backend ; déployer le site une fois la mention relue. À corriger aussi : `comm.3.d` et `faq.a7` disent « nous ne gardons qu'une empreinte » de l'identifiant Steam, alors que le SteamID64 est conservé pour l'avatar (décision du 2026-09-29).

### 2026-10-31 — Idées T1-T6 réalisées (ingénieur, coach)

**Demande** : « fais les points intéressants » (T1 à T6 de l'entrée ci-dessous ; T7 profil public non fait).
Tout est désactivable (radio_extras / config), l'ancien comportement reste accessible.
- ✅ **T2 faux abandon** : `commands/race_save.rs` (`recent_race_save`) lit `UserData/Saves` (+ `Backup Saves`),
  fichier ≤ 10 min, `{"compressedData": base64(zlib(json))}sig:…` décodé de façon tolérante (clés cherchées
  partout, sans casse), voiture du joueur comparée ; illisible mais frais = sauvegarde. `useRaceEngineer` :
  `finish_status` 2 → bilan retenu (`saveCheck`) tant que la lecture n'a pas tranché ; sauvegarde non `retired` =
  silence. 4 tests Rust. ⚠️ Format reconstruit d'après la veille : **aucune sauvegarde réelle sur ce PC** pour le
  vérifier (dossier `Saves` vide) — à confirmer en sauvegardant une course.
- ✅ **T1 trafic prédit** : `engineer/trafficPredict.ts` (profil de vitesse par classe, tranches de 50 m, appris
  sur toutes les voitures entre deux trames ; facteur de rythme par voiture ; simulation au pas de 0,25 s, horizon
  180 s). Dit à ≤ 15 s du contact (`vFasterContact`, `vFasterContactAt` avec le virage via `cornerNamer.near`).
  Profils pas prêts (< 80 % du tour vu) ou réglage `trafficPredict` coupé → ancien `fasterBehind` (12 s).
- ✅ **T3 arrondis** : `engineer/rounding.ts` (interrupteur posé par le store, `roundedNumbers`) : freinages 5 m
  puis 10 m, vitesses 1 puis 5 km/h, écart de secteur de la cible de classe au dixième (était `toFixed(2)`),
  `vReportCap` au dixième (était au millième).
- ✅ **T4 présence du coach** : `coach/presence.ts` + `ModePolicy.minLapsBetween` ; config `coach_presence`
  (normal par défaut = inchangé, présent, discret, auto selon l'écart au prochain palier ohne_speed et la dispersion
  des 5 derniers tours propres). Sélecteur dans Configuration › Coach par virage.
- ✅ **T5 carnet des questions** : `engineer/questions.ts` sur `engineer.questions` ; une question s'ouvre quand
  l'annonce part à la voix (`pit:open|closing|box`, `prefs:ask`). Intentions `yes` / `no` (5 langues). « ok » à la
  question des chronos → `spAskLapPrefAgain` ; « ok » sans fenêtre annoncée ne tait plus les rappels d'arrêt ;
  « box », « je rentre » gardent l'accusé direct.
- ✅ **T6 paliers** : `engineer/paceTiers.ts` (`combos` + `combos/detail`, sec, p90 → p1, ≥ 10 pilotes et
  `ranked`, marge 0,1 s). Essais et qualif seulement : « prochain repère » au 1ᵉʳ meilleur tour, « repère passé »
  quand un meilleur tour en franchit un. Jamais de centile à la radio. Réglage `paceTiers`.
- ✅ `npm test` 7 220/7 220 (nouvelle suite `predict.suite.ts` ; 7 029 avant), `tsc -b`, eslint, `cargo check` propres.
  Changelog 1.0.10 (4 ajouts, 1 amélioration, 2 correctifs, 5 langues). Non commité.
- 📋 **Prochaine étape** : essai en jeu (course multiclasse : préavis prédit ; essais : repères ; sauvegarde LMU
  en course pour T2), puis commit.

### 2026-10-31 — ielle 0.9.15 (build 300), passe 290 → 300 avec REA (aucun code modifié)

`%LOCALAPPDATA%\<dossier de l'app>\maj\pack_300` (0.9.15, 31/10) comparé à `pack_290` (0.9.7.1). REA
`analyze_javascript_application` sur `studio\web` des deux packs (27 → 31 JS, 0 erreur ; scripts en ligne des `.html`
- ✅ **Changement de fond — « PC léger » (27-28/10)** : ~100 modules du cerveau (arbitre de conversation, stratégie,
  arrêts, rivaux, construction de setup `chassis`, coaching, fantôme, mémoire du pilote, débrief…) **ne sont plus
  livrés** : ils tournent sur leur serveur (motif écrit : éviter la copie). Le PC ne garde que la mesure, la voix, le
  stand et l'écriture des `.svm` sur ordre du serveur ; secours local réduit au spotter + « carburant bas ». Les
  analyses de code de leur cerveau ne seront donc plus possibles aux prochaines versions.
- ✅ **Nouveautés visibles** : écran **Paddock** (réseau social : fil d'actu, saluts/likes, messages pilote à pilote,
  classement, marché/recrutement d'écurie, essai avec setup joint) + **profil pilote public** (20 thèmes, historique
  des courses, carte notée HOT/MOY/RÉG/PNEU/PLUIE/SOIN dès 10 courses) ; boîte unique messages + notifications ;
  l'ingé annonce au garage les saluts reçus ; **allemand** (catalogue, caché) ; **Forge sur iRacing** (`.sto` recopié
  tel quel, numéro public dans le nom de fichier) ; **overlay setup iRacing** au garage (réglages changés en direct,
  clic par clic) ; carte « Mes overlays » ; interrupteur « Filmer mes courses » ; guide de démarrage parlé ; panneau de
  **fin de bêta** (offre Pionnier −40 % à vie, compte à rebours) ; débrief de séance dans le Dojo.
- ✅ **Nouveautés de l'ingé** : **préavis de trafic prédit** (simulation des deux voitures sur un profil de vitesse
  par classe et par tranche de 50 m appris en roulant ; mesure : l'ancien « écart ÷ vitesse de rapprochement »
  donnait 36 préavis sur 44 suivis d'un drapeau bleu bien plus tard, médiane 105 s) ; **niveau de présence** du coach
  (présent / normal / discret / auto selon l'écart à la cible) ; **paliers** de chrono (p90 → p1 de la classe sur le
  circuit, jamais dits à la radio, cible = palier suivant) ; **arrondis de la parole** (10 m, 5 km/h, dixièmes, écarts
  en mots, jamais d'angle ni de %) ; **carnet des questions** en attente (le « oui » va à la dernière question, une
  question à la fois) et lecture des réponses courtes (« milieu », « 4 tours ») ; **pilote bavard** (« reçu » varié,
  un recadrage par séance en course/qualif) ; **raison de chaque arrêt** gardée pour le débrief ; **parcours de
  première séance** (en ombre) ; **course sauvegardée LMU** : recharger une sauvegarde met `mFinishStatus` à 2 → ils
  lisent `UserData/Saves/*.json` pour ne pas annoncer un faux abandon ; contrôle de la lecture des pneus des rivaux
  sur notre propre arrêt ; fronts de pédales des autres voitures (~25 Hz) et trace fine ~20 Hz du joueur par tour.
- 📋 **Idées pour la V3** (valeur ÷ effort) : **T1 préavis trafic prédit** (notre `lib/engineer/traffic.ts` utilise
  justement écart ÷ rapprochement : même défaut probable) ; **T2 faux abandon après sauvegarde** (`debriefRadio.ts`
  lit `finish_status` 2 = abandon : à vérifier en jeu) ; **T3 arrondis de la parole** pour l'ingénieur vocal ;
  **T4 niveau de présence** réglable (+ auto) ; **T5 carnet des questions** oui/non ; **T6 paliers** depuis nos
  classements communautaires ; **T7 profil pilote public** sur le site (opt-in) ; le Paddock social complet = gros
  chantier, à ne pas viser.
- 📋 **Prochaine étape** : arbitrage du mainteneur ; si go, commencer par T2 (vérification rapide) puis T1.
### 2026-10-22 — Serveur déployé (migration 9) ; page Setups du site en tableau

- ✅ **Déploiement** (`deploy.cmd --smoke`, lancé dans le terminal du mainteneur, mot de passe SSH
  saisi par lui) : version « 2026-10-22_2117 1cad0db+modifié », API « healthy », test de bout en bout
  OK. Le dossier `community/` envoyé contenait aussi le travail non commité de l'autre session (liste
  en lignes, `?v=67`).
- ✅ **Page Setups en tableau** (demande : « adapter le style du tableau comme le reste du site / app ») :
  même gabarit que les classements (`.lb .cg-table`, colonnes à largeur fixe, temps en vert, colonnes
  de performance teintées) — classe, setup (version, type et notes dessous), voiture et logo, circuit
  et drapeau, meilleur tour, tours roulés (pluie dessous), auteur, téléchargements, version du jeu,
  date, bouton ; sur mobile, ligne repliée en grille (règles d'accueil exclues pour `.su-table`).
  Vérifié dans l'aperçu (bureau, mobile, sombre). Fichiers du site passés en `?v=68`. Changelog : la
  ligne « liste en lignes » de l'autre session réécrite pour décrire le tableau.
- 📋 **Prochaine étape** : redéployer (`deploy.cmd --smoke`) pour mettre le tableau en ligne (commité avec
  la refonte « liste en lignes » de l'autre session, les fichiers du site mêlant les deux travaux).

### 2026-10-22 — Tours roulés publiés avec les setups (API, app, site)

**Demande** : « il faut aussi apporter ces modifs sur le site » → choix « tout, serveur compris ».
- ✅ **API** (`community/api`) : migration 9 `shared_setups_laps` (`laps`, `clean_laps`, `wet_laps`,
  NULL pour une app plus ancienne) ; `POST /setups` les accepte (entiers ≥ 0, propres et pluie ≤ total,
  sinon 400) ; liste, fiche, « mes setups » et export les rendent. `COMMUNITY-SPEC.md` à jour.
  `npm test` (community) 66 OK, `typecheck` propre.
- ✅ **App** : la publication envoie les chiffres du setup (`lap_counts`) ; **serveur pas encore
  déployé → schéma strict** : sur un 400, l'app republie sans ces champs (rien ne casse avant le
  déploiement). Tours affichés sous le meilleur tour dans la vue « Communauté » et l'onglet Partager.
- ✅ **Site** (`community/site`) : « 42 tours · pluie 12 » sous le meilleur tour (tours propres en
  infobulle), textes 5 langues dans `site.js` ; nom du `.svm` téléchargé en ASCII. Vérifié dans
  l'aperçu local (ligne injectée : l'API de production n'a pas encore ces champs), bureau et mobile.
- ⚠️ `setups.js`, `site.js`, `site.css` portent aussi des modifications non commitées d'une autre
  session (liste en lignes) : mes ajouts sont posés à part, mais l'affichage des tours est dans sa
  fonction `row()`.
- 📋 **Prochaine étape** : déployer le serveur (`community/scripts/deploy.*`, migration 9) avec
  l'accord du mainteneur, puis publier un setup roulé et vérifier la ligne sur le site.

### 2026-10-22 — Chiffres par setup, publication pré-remplie, noms de fichiers ASCII

**Demande** : « fais les points 2 à 4 aussi » (idées 2-4 de la veille du jour, rapport §8).
- ✅ **Chiffres par setup** (`setup_usage::stats_by_key`, commande `get_setups_stats`) : tours
  reconnus, tours propres (chrono + trois secteurs + non invalidés par le jeu), sec / pluie
  (humidité de trajectoire ≥ 15 %, nouvelle colonne `setup_laps.wet`), course / qualif / essais,
  tours « non enregistrés », sessions, meilleur tour propre + secteurs + session, dernier roulage.
  Colonne « Roulé » dans la vue « Tous » (détail en infobulle), bloc dans l'aperçu rapide et sur la
  fiche (`SetupUsageSummary`).
- ✅ **Publication pré-remplie** (onglet Partager) : meilleur tour **fait avec ce setup** (avant :
  meilleur tour du joueur dans la session liée, quel que soit le setup), version du jeu de sa session ;
  type choisi dans la fiche, pré-rempli d'après la majorité course / qualif des tours quand le setup est
  « Autres » ; avertissement et case décochée si le fichier a été réenregistré après le dernier tour.
  Pas de météo envoyée : le serveur n'a pas ce champ (à ajouter côté `community/` plus tard).
- ✅ **Noms de fichiers ASCII** (réglage `setup_ascii_names`, défaut actif, Config › Atelier › Fiche) :
  `ascii_file_name` (Rust : copie, création, import) et `asciiFileName` (TS : `safeSetupName`, donc
  versions, profils, mix, téléchargements) ; désactivé = nom gardé tel quel.
- ✅ Tests : `cargo test` 174 OK, `npm test` 6 999 OK, `tsc -b`, eslint propres ; clippy : seuls des
  avertissements antérieurs (`setups.rs` 538-548). ⚠️ Rien vérifié à l'écran ni en jeu.
- 📋 **Prochaine étape** : en jeu, vérifier qu'un `.svm` au nom accentué n'apparaît pas au garage
  (sinon le réglage ASCII est inutile mais sans risque) ; rouler sec puis pluie et relire la colonne
  « Roulé » et l'onglet Partager.

### 2026-10-22 — Setup chargé reconnu en piste et relié aux sessions

**Demande** (après la veille ci-dessous) : « Il sait quel setup est chargé dans la voiture. Je veux
absolument ça, c'était mon objectif de base. »
- ✅ Rust : route `garage/summary` dans le pont REST (`LoadedSetup` : nom, dossier, fichier,
  `unsavedChanges`, voiture), lue en piste seulement toutes les 5 s, oubliée hors séance ; réglage
  `loaded_setup_tracking` (défaut actif, `set_loaded_setup_tracking` à chaud).
- ✅ Rust : `setup_usage.rs` + table `setup_laps` (jamais vidée par une réindexation) : un tour bouclé
  = numéro, chrono, setup chargé, « non enregistré ». Reconnaissance des tours du joueur dans les
  sessions XML par empreinte des chronos (comme le lien télémétrie) ; `get_session_setup_usage`,
  `get_setup_session_usage` ; `autolink` au scan des setups (remplit `linked_session_id` vide avec la
  meilleure session roulée, ne remplace jamais un lien). Clés par chemin `Settings\<dossier>\<fichier>`,
  jamais par id (les ids changent au rescan).
- ✅ Interface : bandeau « Setup chargé » sur la page Live (clic = fiche, avertissement « réglages non
  enregistrés », setup intégré au jeu) ; bloc « Roulé avec (reconnu en piste) » dans le détail de
  session (tours, meilleur tour, bouton « en faire la référence ») ; « Sessions roulées avec ce
  setup » sur la fiche ; le bilan au box part du setup chargé (sinon l'ancien choix « le plus
  récent ») ; option dans Config › Atelier › En piste. Textes 5 langues, changelog 1.0.10.
- ✅ Tests : `cargo test` (pont REST + `setup_usage`, 31 OK), `npm test` 6 982 OK, `tsc -b`, eslint et
  clippy propres sur les fichiers touchés. ⚠️ Non vérifié à l'écran : hors Tauri le navigateur
  n'affiche que la page des widgets ; rien de testé avec le jeu.
- 📋 **Prochaine étape** : rouler 5-6 tours avec un setup sauvé, changer de setup au garage, rouler
  encore, puis vérifier bandeau Live, détail de session et fiche (§7 « Setup chargé reconnu en piste »).

### 2026-10-22 — ielle 0.9.7.1 (build 290) : gestion des setups, avec REA (aucun code modifié)

tours les `.svm`, et comparer avec la V3. Rapport complet hors dépôt :
dans le code.
- ✅ Version : socle 0.9.5 (`C:\Program Files\<app>`), pack OTA actif **0.9.7.1 / build 290**. REA
  (`analyze_javascript_application` + `trace_application_feature` sur `studio\web`) + lecture du Python du pack
  comme données ; cible jamais lancée. Côté setups, peu de changements depuis le build 287.
- ✅ Constats clés : setup chargé connu par `/rest/garage/summary` (`activeSetup`, `unsavedChanges`) ; le jeu sauve
  (`POST /rest/garage/setup`) et charge (`PUT`) un setup par son nom ; chaque tour propre est attribué au setup
  roulé (tours invalidés ou sans temps intermédiaire exclus) ; setup partagé identifié par une clé secrète + un
  repère public dans `Notes=` (seule zone que le jeu garde à l'enregistrement), filiation à 50 % des réglages ;
  noms de fichiers ASCII (LMU masquerait sinon le fichier dans la liste du garage) ; écran communautaire « voiture
  d'abord », classement en direct par setup, « Publier la vN ».
- 📋 12 idées classées (rapport §8), toutes désactivées par défaut ; recommandation : setup en piste reconnu →
  chiffres par setup → publication pré-remplie, et nom de fichier ASCII à l'import (à vérifier en jeu).
- ⚠️ Constat V3 hors veille (rapport §9) : `scan_setups` vide puis réinsère la table `setups` (`AUTOINCREMENT`) → les
  ids changent à chaque visite de la page Setups, ce qui casse la lignée « ← #id » et le verdict mesuré de
  l'assistant. Non corrigé (page Setups en cours dans une autre session).
- 📋 **Prochaine étape** : arbitrage du mainteneur sur les idées ; corriger la stabilité des ids de setups.

### 2026-10-22 — Site, page « Setups » : cartes remplacées par une liste en lignes (lisibilité)

**Demande** : carte illisible (« · » orphelin en début de ligne, aide coupée), puis « trop d'info, de
logos » et « toujours très moche » sur une carte allégée. Trois maquettes montrées dans l'aperçu
(fiche, liste en lignes, minimal) : le mainteneur a choisi la **liste en lignes**.

**Fait**
- ✅ `community/site/assets/setups.js` : `card()` → `row()`, un setup par ligne dans un seul panneau
  `.su-rows`, comme un classement : liseré à la couleur de la classe (`--c-<classKey>`, nom de classe
  en infobulle), nom + version (type · notes dessous), voiture · circuit, meilleur tour (infobulle :
  « Meilleur tour signé avec ce setup » + version du jeu), auteur (nom seul, `driverName(…, false)`)
  avec dessous ⬇ téléchargements · date (· N versions), bouton orange icône seule ⬇ (`btn-primary`,
  sans « .svm » à la demande du mainteneur ; « Télécharger le .svm » en `aria-label` et en tête de
  l'infobulle ; le bouton sans variante prenait le style natif, illisible en thème sombre). Plus de
  logo de marque, de drapeau ni d'avatar. Ce qui est coupé (ellipse) est en entier dans l'infobulle.
- ✅ Tout le site : pied de page collé en bas de l'écran sur les pages courtes (`body` en colonne
  flex `min-height: 100dvh`, `body > main { flex: 1 0 auto; width: 100% }` — le `width` évite que
  `main.wrap` (combo, pilote) se rétrécisse à son contenu à cause des marges auto). Mesuré sur les
  6 pages : `main` pleine largeur, pied en bas du document.
- ✅ Le « · » orphelin venait de la ligne des stats en `flex-wrap` ; il disparaît avec les colonnes.
- ✅ Moins de 760 px : la ligne se replie sur trois rangs (nom + bouton / voiture · circuit + temps /
  auteur).
- ✅ Aide « Le fichier se range dans … » déplacée au-dessus de la liste (lisible en entier) et reprise
  en infobulle du bouton. Clés i18n `su.bestLap`, `su.gameVer` (5 langues). Cache `?v=67` sur toutes
  les pages du site.
- ✅ Vérifié dans l'aperçu (serveur `community-site`, API réelle, `?tests=1` + lignes fictives
  longues) : clair/sombre, 375 px. `tsc -b` propre, changelog 1.0.10 (improved, 5 langues).
  Non commité (à la demande du mainteneur).
- 📋 Prochaine étape : validation visuelle du mainteneur, puis commit et déploiement du site.

### 2026-10-22 — Page Setups de l'app : vue « Communauté » et repère « Partagé »

**Demande** : voir dans l'app les setups partagés (pas seulement dans l'onglet de la fiche).

**Fait**
- ✅ `CommunitySetupsView` : 4ᵉ bouton de vue « Communauté » (si Atelier › Partage de setups) dans la
  page Setups : tous les setups publiés, filtres classe / voiture / circuit (`GET /setups/facets`,
  ajouté aux routes publiques Rust et TS) + recherche, auteur, meilleur tour, téléchargements ;
  « Télécharger » = `importShared` (nouveau helper commun avec l'onglet Partager) puis ouverture de
  la fiche. Lecture publique : pas besoin de partager soi-même. App de dev/bêta : essais compris.
- ✅ Vue « Tous les setups » : pastille « Partagé vN » sur mes setups publiés (rapprochement circuit +
  nom via `/setups/mine`, `sharedKey`) ; origine « Communauté » (bleu) pour les setups téléchargés
  (`source = 'community'`, conservée au rescan).
- ✅ Textes 5 langues, changelog 1.0.10 complété. `tsc -b`, eslint, `cargo check`, `npm test` 6971/6971.
- ✅ Vu par le mainteneur dans l'app (setup « DOM » Alpine A424 / COTA publié en essai, listé).
  Retouches demandées : « Partager » devient un bouton de la barre du bas de la fiche (plus d'onglet
  dans la colonne, textes 5 langues et changelog adaptés) ; un setup à soi n'a pas de bouton
  Télécharger : « Ouvrir » ouvre l'original (circuit + nom), auteur affiché « toi ».
- 📋 Prochaine étape : vérifier la pastille « Partagé » sur l'original et le bouton « Ouvrir ».

### 2026-10-22 — Page « Setups » du site (non liée) et publications d'essai cachées

**Demande** : la page du site pour les setups partagés, marquée « arrive à la prochaine mise à
jour », sans montrer les essais du mainteneur ; finalement pas de lien publié pour l'instant, test
en tapant l'adresse.

**Fait**
- ✅ Serveur : migration 8 `shared_setups_test` (colonne `test`). Une publication est un **essai**
  si l'app qui l'envoie (User-Agent `LMU-Stats-Viewer/<version>`) est antérieure à `SETUPS_SINCE`
  (1.0.10), préliminaire (`-beta.N`) ou inconnue (`isTestPublisher`). Essais exclus de
  `GET /setups` et du nouveau `GET /setups/facets` (voitures, circuits, `since`) sauf `tests=1` ;
  `/setups/mine` et l'export les marquent. `GET /setups` : `car` devient facultatif, filtre
  `class`. 3 tests de plus : 65/65.
- ✅ App : `isTestBuild(APP_VERSION)` → une app de développement ou bêta liste aussi les essais
  (onglet Partager) ; « essai, invisible du public » sur ses publications. Suite `sharing` : 4
  vérifications de plus (6971/6971).
- ✅ Site : `community/site/setups.html` + `assets/setups.js` (filtres voiture / circuit, cartes avec
  auteur selon l'anonymat, meilleur tour, versions, téléchargements, notes, bouton « Télécharger
  le .svm » qui compte le téléchargement). **Aucun lien** (menu, pied de page) et `noindex`. Bandeau
  « Arrive avec la prochaine mise à jour de l'app » tant que la dernière version GitHub est
  antérieure à `since` (disparaît seul ; rien si GitHub ne répond pas). `?tests=1` montre les
  essais avec un bandeau qui le dit. Textes `su.*` 5 langues ; assets `?v=66`. Vérifié dans un
  aperçu local (API en mémoire, 4 setups dont 1 essai) : essai caché, visible avec `?tests=1`,
  filtre voiture, téléchargement (200), aucun lien dans le menu, aucune erreur console.
- ✅ **Déployé** le 2026-10-22 à 17 h 21 (`deploy.cmd --smoke`, version `f093a03`) : contrôles locaux
  65/65, image construite, API « healthy », test de bout en bout OK ; en production `GET /setups`,
  `/setups/facets` (`since` 1.0.10) et `setups.html` répondent 200 (listes vides), `/notches` 404 attendu.
- 📋 Prochaine étape : publier un setup depuis l'app de développement et le voir sur
  `https://lmu.cparfait.ovh/setups.html?tests=1` (absent sans `?tests=1`) ; à la sortie de la 1.0.10, ajouter le lien
  (`NAV` et pied de page de `site.js`) et retirer le `noindex` de `setups.html`.

### 2026-10-22 — Commits découpés, `main` poussé, partage des setups (S12/S5)

**Fait**
- ✅ Travail en cours commité en 3 commits (ingénieur `fc11447`, onglet Coach `6adf7b6`, Analyse et
  suivi `c5069c9`) : fichiers partagés répartis par hunk, contenu construit par lignes de l'index
  (un premier essai par `git apply --unidiff-zero` décalait les insertions : refait). Commit Coach
  vérifié seul (`tsc -b`, `npm test`). Points ouverts §7 remis à jour, `REPRISE-ATELIER-SETUP.md`
  supprimée (`d5d538d`). `main` poussé (117 commits ; CI de vérification seulement, aucun tag).
- ✅ **S12/S5 — partage des setups**, derrière `FLAG_SETUP_SHARING` (Config › Atelier, désactivé par
  défaut) ET le partage communautaire (jeton + Steam) :
  - Serveur (`community/api/src/setupshare.ts`, migration 7 `setup_sharing`) : `POST/GET /notches`
    (tables de crans par `<dossier>/<version>`, consensus à la majorité stricte, égalité = vide),
    `POST /setups` (`.svm` validé ligne à ligne, ≤ 64 Ko, version suivante si même nom, 300 max),
    `GET /setups?car=&track=`, `GET|DELETE /setups/item`, `GET /setups/mine` ; écritures avec
    `Content-Digest` + Steam ; export `/me` et effacement en cascade. Doc : `COMMUNITY-SPEC.md` §6.
    Tests `setupshare.test.ts` (10) : 62/62.
  - Rust : `community_notches_push`, `community_setup_publish` (contenu relu en base,
    `shareable_svm` : notes remplacées, `//VEH=` réduit à `\Vehicles\…` — le chemin d'installation
    peut contenir le nom de la session Windows), `community_setups_mine`, `community_setup_delete` ;
    routes publiques `notches`, `setups`, `setups/item` ; `import_setup_content` (texte relu par
    `parse_svm` puis réécrit par `write_svm`, nouveau fichier seulement, `source = 'community'`).
    `new_svm_path` extrait de `create_setup`. 3 tests (`share_tests`).
  - App : `lib/setupSharing.ts` (nettoyage, empreinte FNV, fusion où notre table l'emporte, cache
    10 min) appelé à la fin de `learnForCar` ; onglet « Partager » (`SetupSharePanel`) dans la fiche ;
    interrupteur dans Config › Atelier ; textes `lab.share.*` 5 langues ; suite `sharing` (19
    vérifications). `tsc -b`, eslint, `npm test` 6967/6967, `cargo check`.
- ⏳ **Non vu à l'écran ni en jeu** (pas de `tauri dev` : disque C: presque plein) ; serveur **pas
  déployé** (migration 7 appliquée au démarrage du conteneur). Pas de page « setups » sur le site.
- 📋 Prochaine étape : déployer le service communautaire sur le VPS (migrations 6 et 7), puis
  activer l'option dans un `tauri dev` : publier un setup, le retrouver depuis un 2ᵉ compte,
  télécharger, vérifier que le jeu le charge et que le `//VEH=` ne contient plus de chemin local.

### 2026-10-22 — Ingénieur : retours d'un testeur (course de 100 min)

**Retours** : (1) chrono annoncé au bout du tour de sortie en essais / qualif ; (2) « sous attaque »
en essais et qualif privée ; (3) meilleur temps du leader au général (classe la plus rapide), rien
sur les rivaux de classe devant / derrière ; (4) écart au meilleur tour à chaque secteur en course ;
(5) « dégâts importants » répétés malgré des dégâts non réparés.

**Fait** (`useRaceEngineer.ts`, sauf mention)
- ✅ (5) déjà corrigé dans la 1.0.10 non publiée (`alertLatch.ts`, 2026-10-16) : le testeur ne l'a pas.
- ✅ (1) `outLapDone` : le tour bouclé parti des stands (ou 1er tour de la session — `outLap` vaut
  vrai au reset) ne donne ni chrono, ni secteur violet / meilleur secteur, ni débrief de secteur.
  Cause : sans meilleur tour connu, `isPb` était vrai sur l'out-lap → « Meilleur tour… ».
- ✅ (2) `gap:ahead` / `gap:behind` réservés à la course : hors course `time_behind_next` compare
  des meilleurs tours, pas des voitures en piste.
- ✅ (3) meilleur temps de la session limité à la classe du joueur en multiclasse quand
  `classPositions` est actif (clés `vFastestClass` / `vFastestYouClass`) ; nouvelle annonce
  `gap:class` en course, un tour sur `CLASS_GAPS_EVERY` (3), écarts devant / derrière ≤
  `CLASS_GAPS_MAX_S` (30 s), même tour (`scopedPosition`), clés `vGapsBoth/Ahead/Behind` ;
  famille d'annonces `classGaps` (`radioSettings.ts`, active par défaut, réglage Audio / Voix).
- ✅ (4) delta prédictif par secteur coupé en course (gardé en essais / qualif).
- ✅ Ancien comportement conservé en débit « Complet » (1, 2, 4) et réglage « Positions annoncées
  dans la classe » coupé (3). i18n 5 langues (annonces, `vmWhen`, `extra_classGaps*`), catalogue
  `voiceMessages.ts`, changelog 1.0.10 (ajout + correction). `tsc -b` propre, `npm test` : 6 948
  réussis, 0 échec.
- ✅ **Bêta `1.0.10-beta.2`** : build LOCAL non signé (pas de clé updater → pas de `latest.json`),
  version propagée avant le build puis remise à 1.0.9 (`cargo check` lancé deux fois pour Cargo.lock).
  Contient ces correctifs et tout le travail non commité du moment. Installeur :
  `src-tauri/target/release/bundle/nsis/LMU Stats Viewer_1.0.10-beta.2_x64-setup.exe`.
- 📋 Prochaine étape : faire valider en piste par le testeur sur la beta.2 (essais
  avec sortie des stands, qualif privée, course multiclasse) ; vérifier que l'annonce des écarts
  un tour sur trois n'est pas trop bavarde en endurance.

### 2026-10-21 — Voix IA en ligne : message clair quand la clé ElevenLabs manque d'une permission

**Constat** : « Liste des voix indisponible : Internal error: HTTP 401: {"detail":{…
"status":"missing_permissions"… missing the permission voices_read…}} » — clé ElevenLabs à droits
restreints (sans « Voices → Read »), affichée en JSON brut. Rien à voir avec la langue : l'app lit
`GET /v2/voices` et met déjà en tête les voix vérifiées pour la langue (`verified_languages`).

**Fait**
- ✅ `cloudVoiceProviders.ts` : `missingPermission(raw)` (id de la permission, `""` si non nommée,
  `null` sinon) et `permissionLabel` (libellés de la page des clés ElevenLabs : « Voices → Read »…).
- ✅ `CloudVoiceSettings.tsx` : `explainCloudError` aux trois endroits du panneau (liste des voix,
  échec du test, « Dernière erreur ») : « ta clé ElevenLabs n'a pas la permission « Voices → Read ».
  Ouvre la page des clés API (bouton « Obtenir une clé »), modifie la clé… puis clique « Recharger » ».
  Autres erreurs inchangées.
- ✅ i18n 5 langues (`cloudVoiceMissingPermission`, `…Any`), changelog 1.0.10 (corrections).
  Tests dans la suite `freeai` (section « voix-en-ligne.permission », message réel). `npm test` :
  6 773 réussis, 0 échec ; eslint propre ; `tsc -b` sans erreur nouvelle.
- ℹ️ Non reproduit dans l'app : la configuration actuelle du mainteneur charge la liste (42 voix,
  « Jules — Polished Host (fr-FR) ») ; vérification sur une instance de test, en lecture seule,
  fermée ensuite.
- 💡 Piste non faite : chercher dans la bibliothèque publique ElevenLabs filtrée par langue
  (`/v1/shared-voices?language=fr`), voix à ajouter au compte avant usage.

📋 **Prochaine étape** : commiter quand le mainteneur le demande.

### 2026-10-21 — Setups : sélecteur A/B, IA complète avec écoute et questions, setup mixte circuit/type, vues par voiture/circuit refaites (non commité)

**Demandes** : menus de choix A/B « incompréhensibles » (circuit absent), badge GT3 illisible, analyse IA
en haut quand le coach est actif, « l'IA ne fait pas une comparaison totale ? », bouton d'écoute et
question libre, choisir circuit et type du setup mixte, page Setups « Par voiture » « affreuse ».
- ✅ `SetupPicker` : une carte par côté (voiture, catégorie, drapeau + circuit, type, meilleur tour,
  date) ; panneau avec recherche, arbre voiture → circuit → setup, filtre « même voiture que A » (B),
  « déjà en A ». `ClassBadge solid` partout dans la comparaison. Bouton inverser titré, nombre
  d'écarts affiché.
- ✅ Analyse IA en tête (avant les règles) ; mode **complet** par défaut (chaque écart cité, budget
  3000, 700 mots ; `MAX_DIFF_LINES` 60 → 200, un `.svm` réel = 165 réglages) ; **résumé court**
  conservé (ancien prompt 250 mots). Fil de questions (1er échange + 6 derniers tours, budget 800),
  bouton Écouter (`announceAnswer`). `stripMarkdown` sorti dans `lib/ai/stripMarkdown.ts`.
- ✅ Setup mixte : `duplicate_setup` accepte un `circuit` cible (dossier frère sous `Settings`, même
  validation que la création, session liée non reprise hors circuit) ; choix du type (Course / Qualif /
  Autres) via `setType`. Nom libre recalculé pour le dossier choisi.
- ✅ Vues « Par voiture » / « Par circuit » : liste avec recherche à gauche (voitures par classe,
  circuits avec drapeau), bandeau (visuel, compteurs), une carte par circuit/voiture (types colorés,
  meilleur tour en vert), fiche rapide à droite (≥ 2xl) ou dessous. La matrice 3 colonnes disparaît ;
  le type reste visible sur chaque ligne (aucune info perdue).
- ✅ **Classements › clic sur un pseudo** (« voir ses combos avec la possibilité de les comparer aux
  nôtres ») : `DriverCombos` lit `drivers/profile` (route du site, ajoutée à `PUBLIC_ROUTES` Rust et
  `CommunityRoute`) pour lui et pour vous ; combos en commun d'abord, écart, filtre « en commun
  seulement ». « Comparer » : combo affiché → `DriverCompare` existant ; autre combo → `RemoteCompare`
  (tête du classement + voisinage des deux pilotes). Icône à côté du nom = comparaison directe
  (ancien comportement). Pseudo anonyme : pas de profil → comparaison directe. Route vérifiée sur le
  serveur public (0,4 s, 73 combos) ; **fenêtre pas encore vue à l'écran**.
  Puis (« aligne le perso, ajoute le titre, et sur le site ») : icône dans sa colonne « Comparer »
  titrée (app). **Site** : pseudo public → `pilote.html` ; colonne « Comparer » (icônes alignées) ;
  `combo.html?…&cmp=#tag` ouvre la comparaison ; fiche pilote : colonnes « Vous » / « Votre écart »
  (repère « c'est moi » du navigateur), « Comparer », résumé « devant sur X / Y » ; assets `?v=52`.
  Téléphone (≤ 760 px) : colonne « Comparer » masquée, sinon le temps sortait de l'écran (375 px).
  Vu en local (`community-site`, API publique). ⚠️ `combos/compare` répond **404 en production** :
  la route (commit 6be10fc) n'est pas déployée — la comparaison du site affiche « ne répond pas »
  jusqu'au déploiement (l'app a son repli).
- ✅ **Voix Piper bloquée** (vu en écoutant l'analyse IA) : un échec de synthèse marquait la langue
  « Piper indisponible » jusqu'au redémarrage → voix Windows même après téléchargement. Échec retenu
  30 s seulement, oublié au téléchargement/suppression/choix d'une voix (`resetPiperAvailability`).
- ✅ `tsc -b` propre, eslint propre sur les fichiers touchés, `npm test` vert. Changelog 1.0.10.
- ✅ Commit `02b9ab5`, puis **serveur + site déployés** (`deploy.cmd --smoke`, version `baf8042`) :
  test de bout en bout OK, `combos/compare` répond, colonne « Comparer » et fiche pilote en ligne.
- ⚠️ **Bandeau « mise à jour en cours » resté affiché** après le déploiement depuis le PC :
  `update.sh` reçoit un dossier relatif (`docker/lmustatsviewer`), y entre, puis son piège de fin
  efface `$DIR/state/maintenance.json` relativement à ce dossier → fichier jamais trouvé. Corrigé
  (`DIR="$(pwd)"` après le `cd`) — effet au prochain déploiement ; le fichier en place est à retirer
  à la main sur le VPS (`rm -f ~/docker/lmustatsviewer/state/maintenance.json`).
- ✅ Site, cohérence avec l'app : colonne « Classement › » remplacée par l'œil **Détail** (fiche
  pilote et cartes de la page Classements), « Comparer » de la fiche → icône ; squelette de
  chargement sur la fiche (écran vide entre le clic et l'affichage) et profil « vous » demandé en
  parallèle ; assets `?v=53`. Vu en local.
- ✅ Œil « Détail » déplacé **en tête** des tableaux (règles mobiles par position décalées d'une
  colonne, œil masqué sur téléphone comme l'ancien lien) ; corrigé au passage un double échappement
  de l'adresse du lien (page Classements). Pilote sans avatar : **pastille de couleur unie** (teinte
  stable tirée du repère, `lib/driverHue.ts`, même calcul que `site.js`) — les initiales à 16-20 px
  étaient illisibles ; initiales gardées dans le grand avatar de la fiche. Badges de classe de l'app
  aux teintes du site en thème clair (`CAR_CLASS_COLORS.light`), pastel inchangé en sombre.
- ✅ Classe la plus jouée jugée trop lourde côté serveur → **« les couleurs du site pour ne pas
  charger »** : pastille à la couleur de la **classe affichée** (ligne ou classement ; `driverDotColor`,
  palette `CAR_CLASS_COLORS` = variables `--c-*` du site), sur la fiche pilote sa classe la plus jouée
  calculée depuis ses combos déjà chargés (`mainClassOf`) ; repère `#xxxx` en repli (recherche).
- ✅ Setups « Par circuit » : grand drapeau du bandeau (jugé affreux) remplacé par un drapeau de taille
  normale devant le nom (le tracé du site est indexé par nom officiel, pas par dossier du jeu).
- ✅ Déployé `3d934ed` (2ᵉ essai : 1ᵉʳ refusé, mot de passe tapé trop tard) : bandeau de maintenance
  **retiré** par le `update.sh` corrigé (`/status` → `maintenance: null`).
- ✅ « Clic sur une ligne : s'ouvre comme dans l'app, avec le titre, et notre ligne en tête » (app et
  site, choix confirmé) : **ligne « vous » épinglée** avant le P1 (place / effectif, temps, écart au
  1er au tour et par secteur, vert/rouge) — app (`ComboDetail`, carte « Votre position » gardée),
  site (`pinnedRowHtml`, page d'un combo). **Site** : clic sur une ligne (page Classements, fiche
  pilote) → classement **ouvert sur place** (`toggleInlineBoard` : titre, ligne épinglée, 50
  premiers, « Voir les N pilotes »), rendu de ligne partagé (`lbRowHtml`) ; l'œil mène toujours à
  la page. Mobile : tableau intérieur protégé des règles par position des cartes ; `?v=54`. Vu en
  local (bureau + mobile) ; **app pas revue à l'écran**.
- 🔁 **Corrigé à la demande** (« pas la mettre au-dessus du 1er ; sans la ligne en double du 1er,
  notre ligne à la place ») : plus de ligne épinglée dans le tableau (app, site, page d'un combo) ;
  à l'ouverture, la **ligne du combo** devient la vôtre — app : `LeaderCell` reçoit `self` (identité
  remontée du classement ouvert par `onMe`, repli nom + pays), voiture / temps / écart / place y
  étaient déjà ; site : `showSelfInRow` (pilote, voiture, temps + écart, écarts par secteur, place),
  ligne d'origine rendue à la fermeture. Vu dans l'app et sur le site en local.
- ✅ Déployé `2d9cf10`. Puis 2ᵉ correction (« un coup c'est nous en doublon, un coup le vainqueur ;
  ouvre avec le bandeau rouge, drapeau et tracé à sa droite ; si le site ne connaît pas le nom, le
  bandeau propose de le choisir, sinon « tu n'as pas fait ce combo » ») : la **ligne du combo ouvert
  est masquée** ; un seul **bandeau** (position / temps / écart, ou « pas encore fait ») avec drapeau,
  tracé, classe, site et fermeture à droite — app (`ComboDetail` + `onClose`, `leaderboard.notDone`),
  site (`inlineBannerHtml`, choix du nom dans le bandeau puis ré-ouverture) ; mécanique « votre ligne
  à la place du record » retirée. Vu dans l'app (avec / sans temps) et sur le site (avec, sans,
  inconnu → choix du nom, croix, fiche pilote, mobile) ; `?v=55`.
- ✅ Déployé `dbf0cad` (vérifié en ligne). Site, carte « Votre position » d'un combo : bouton
  « Voir dans le tableau » → **« Voir ma position »** (5 langues) ; `?v=56`.
- ✅ Déployé `a426eac` (« Voir ma position », vérifié en ligne). Puis, site : **menus des filtres
  « moches » une fois dépliés** → `enhanceSelect` (le `<select>` reste en coulisse et émet `change` ;
  bouton + menu flottant aux couleurs du site, coche orange, recherche si > 10 choix, ↑ ↓ Entrée Échap
  et lettres ; repositionné au défilement — sinon le clavier du téléphone le refermait) ; filtres à
  choix multiple alignés ; `<label class="fsel">` → `<div>` (le clic sur l'intitulé n'ouvre plus la
  liste native). Bouton de la vitrine « Aller à la page de téléchargement » → **« Télécharger
  l'application »** (il télécharge l'installateur directement), 5 langues. **Pied de page** : le mot
  du développeur sous le nom de l'app, liens à droite. `?v=58`. Vu en local (bureau, clavier, mobile).
- 📋 Captures du site à refaire à la publication de la prochaine version : ajouté à la checklist de
  `RELEASE.md` (A.6).
- ✅ Déployé `e22af39` (vérifié en ligne). Puis, site : **mot du développeur retiré du pied de page**
  (« pas adapté au site ») → bulle au clic sur le **petit personnage** (logo de l'en-tête et du pied ;
  le nom reste le lien d'accueil ; Échap / clic dehors ferme ; lien « Signaler un bug ») ; **menus des
  filtres** : drapeaux (circuit, tracé), logos (voiture), pastilles de couleur (classe), aussi sur le
  choix affiché. `?v=60`. Vu en local.
- ✅ Déployé `f27c810` (vérifié en ligne). Puis, page Classements du site : **légende des couleurs**
  sous la barre du tableau (record vert, provisoire gris, secteur violet, barre de fréquentation à la
  couleur de la classe, jaune en attente de 20 pilotes), 5 langues ; `?v=61`. Vu en local.
- 🔁 Légende jugée « trop moche » → remplacée par un **bouton « i »** dans la barre orange du tableau
  (menu « Comprendre les couleurs », Échap / clic dehors ferme). **Barre de filtres** jugée terne :
  3 maquettes proposées, **style A retenu** (intitulé sur fond saumon et texte orange comme les
  en-têtes de tableau, valeur en gras, filtre actif ≠ « Tous » bordé d'orange) — site
  (`enhanceSelect`, `.fsel.is-set`) **et app** (`FilterField`, actif si la valeur ≠ option vide/`all`).
  Croix « retirer le filtre » essayée puis **retirée** à la demande (le menu suffit). `?v=63`.
  Champs de filtre jugés « trop hauts » : 36 → **32 px** (`FilterField` h-8, site padding 5 px), boutons
  voisins (« Réinitialiser », « Mes combos ») alignés à 32 px (Sessions, Dashboard, Télémétrie, Classements).
- ✅ Commit `e4af8ac` (filtres style A, bouton « i »), **pas encore déployé** (6 onglets de terminal
  de déploiement restés ouverts bloquent le lancement d'un nouveau). Puis, page Classements : bouton
  « Partager mes tours » masqué quand le site connaît le pilote (repère « c'est moi ») — seul « Ma fiche
  pilote » reste ; `?v=64`. Vu en local.
- ✅ Déployé `68b66f3` (filtres style A, « i », partage masqué ; vérifié en ligne). Puis : **menus des
  filtres de l'app** comme le site — `Select` variante `filter` (repère via `decorate`, coche orange à
  droite, recherche au-delà de 10 choix, choix en cours toujours gardé pour le texte du champ) ;
  `FilterField` choisit le repère selon son icône (Flag/Route → drapeau, Car → logo, Tag → pastille) ;
  champs **28 px** (« trop haut ») + boutons voisins. Site : légende reformulée (« mal expliqué »),
  `?v=65`. App **non revue à l'écran** (fenêtre réduite).
- 📋 **Prochaine étape** : commiter et redéployer ce lot ;
  vérifier à l'écran l'analyse IA lancée et la fenêtre des combos d'un pilote dans l'app ; tester en
  jeu un setup mixte enregistré sur un autre circuit.

### 2026-10-21 — Comparaison de setups : tous les réglages couverts, setup mixte A/B, inversion, IA guidée par les règles (non commité)

**Demandes** : « il faut couvrir TOUT ce qui est paramétrable », « quand on clique sur inverser il faut voir
directement la comparaison », « proposer de choisir chaque réglage et pouvoir le sauvegarder », et l'IA
qui se trompait de sens sur la répartition de freinage.
- ✅ **80 règles** : + châssis et géométrie (chasse, décalage de pincement, voies, barre Panhard, centre de
  gravité, poids en croix, réglages châssis), extensions d'ailes, ressorts auxiliaires et leur course,
  caoutchoucs, butées, frein à main, TC/ABS on-off, boost, frein moteur, différentiel pompe et avant,
  répartition du couple, boîte auto, capacité, stratégie d'arrêts, mode simplifié (BASIC). Test de
  couverture sur les **165 couples section/clé des 11 vrais `.svm`** : tous ont une règle.
- ✅ « Nettement » (mal placé en français) remplacé par une étiquette « marqué » après la phrase.
- ✅ **Inverser** refait la comparaison dans l'autre sens au lieu d'effacer le résultat.
- ✅ **Setup mixte** (`lib/setupMix.ts`, `SetupMixBar`) : A | B par ligne différente, « Tout A / Tout B »
  par section, barre collante (nom libre « A + B ») ; copie de A + valeurs ET textes du garage de B,
  lignée dans les notes ; refusé entre deux voitures. Vu à l'écran jusqu'à la barre ; **création non
  cliquée** (écrirait un `.svm` dans le dossier du jeu).
- ✅ **IA guidée** : `ruleFactsText()` met dans le prompt chaque écart mesuré + son effet (anglais) et les
  tendances, « faisant foi » ; essai réel Kilo : la répartition est enfin dite « vers l'arrière ».
- ✅ `tsc -b` propre, `npm test` 6764/6764, eslint propre. Changelog 1.0.10 (ajout + amélioration).
- 📋 **Prochaine étape** : commit des fichiers de ce sujet (en cours de préparation à la demande du
  mainteneur) ; essayer la création d'un setup mixte en jeu.

### 2026-10-21 — Comparaison de setups : analyse détaillée par règles de dynamique, sans IA (non commité)

**Demande** : « il faut un algo qui répond quand même en détail, comme ce sont des règles connues de physique ».
- ✅ `lib/setupCompareRules.ts` (pur) : 44 règles (aéro, barres, ressorts, 3ᵉ éléments, butées,
  compression/détente AV/AR et 3ᵉ éléments, hauteurs, pressions, carrossage en valeur absolue,
  pincement, répartition lue sur la part avant « 52.5:47.5 », pression de frein, écopes, différentiel,
  TC niveau/coupure, régénération, déploiement, carburant, énergie, braquage ; règles descriptives sans
  sens pour gomme, migration, disques/plaquettes, glisse TC, ABS, carto, limiteur, boîte, radiateurs).
  Sens mesuré sur la valeur affichée (même unité), l'index en secours ; gauche/droite réunies ; écarts
  dus à la langue du jeu, notes et stratégie d'arrêts ignorés ; réglages sans règle listés à part.
  12 axes (sous-virage entrée/milieu/sortie/courbes rapides, stabilité et puissance au freinage,
  motricité, vitesse de pointe, vivacité, bosses, chauffe des pneus, autonomie) : bilan B vs A avec
  seuils 0,5 / 1,5 et réglages responsables, puis 4 traits « choisis A / B pour… ».
- ✅ `SetupCompareRulesPanel` sur la page Comparaison, toujours visible, au-dessus de l'analyse IA.
  Textes `lab.cmp.*` en 5 langues (les 13 leviers des profils réutilisent `lab.profiles.why`).
  Vu à l'écran (BMW Gemini Monza vs GT3_M4_Balanced_Spa) : avertissement de circuits différents,
  bilan en 9 points, choix A/B, détail par thème avec crans et phases.
- ✅ Tests (mesure, regroupement, bilan, couverture des textes de chaque règle) ; `npm test` 6759/6759,
  `tsc -b` propre, eslint propre. Changelog 1.0.10 (mis en avant, 5 langues).
- 📋 **Prochaine étape** : joindre ce bilan au prompt de l'analyse IA (cohérence des deux) ; valider en
  piste le sens des règles incertaines (glisse TC, ABS) ; commit des fichiers de ce sujet.

### 2026-10-21 — Comparaison de setups : analyse IA ; Kilo et les modèles à raisonnement obligatoire (non commité)

**Demande** : « peut-on avoir une analyse de comparaison IA quand on a activé l'IA ? » (page Comparaison).
- ✅ `lib/setupCompareAi.ts` (pur, testé) : prompt à partir des écarts déjà calculés (`compare_setups`),
  valeur du garage + index, 60 lignes au plus ; écarts dus seulement à la langue du jeu
  (« Détaché » / « Detached », même index) écartés ; circuits/voitures différents signalés ; aucun
  chiffre inventé. `SetupCompareAiPanel` sous le sélecteur A/B, visible seulement si le Coach IA est
  configuré ; réponse vide dite clairement (`setupCompare.aiEmpty`).
- ✅ Essai réel (Kilo, `minimax/minimax-m3.1-flash:free`, BMW Gemini Monza vs GT3_M4_Balanced_Spa) :
  sans réglage, le modèle épuise son budget en raisonnement et ne répond rien ; `reasoning.effort: none`
  est refusé (« Reasoning is mandatory ») ; `effort: low` donne une analyse complète en français.
- ✅ **Couche IA commune** (à la demande du mainteneur, ici) : Kilo reçoit `quickNoReasoning`
  (raisonnement coupé sur les appels non streamés) ; `fallbackBody` passe d'abord `none` → `low`, puis
  retire l'option si `low` est refusé ; `chatOnce` accepte deux relances sur HTTP 400. Tests : suite
  `atelier` (Kilo) et `feedback` (OpenRouter, repli en deux temps).
- ✅ **Vu à l'écran** (instance séparée, Kilo `minimax-m3.1-flash:free`, BMW Gemini Monza vs
  GT3_M4_Balanced_Spa) : panneau sous le sélecteur, analyse complète en français, titres par thème,
  « Relancer », avertissement. Qualité du modèle gratuit moyenne (quelques mots anglais).
- ✅ `tsc -b` propre, `npm test` 6745/6745, eslint propre. Changelog 1.0.10 (ajout + correctif Kilo).
- 📋 **Prochaine étape** : commit (fichiers de ce sujet seulement, `feedback.suite.ts` et `changelog.ts`
  contiennent aussi des modifications d'autres sessions).
  le panneau à l'écran et commiter.

### 2026-10-21 — Coach IA : Z.ai dans les deux listes, cartes inactives grisées, erreurs de test en entier

**Demandes** : messages coupés à côté de « Tester » ; Z.ai dans la liste des fournisseurs non
gratuits, puis « s'il a une option gratuite, le laisser aussi dans les fournisseurs gratuits » ;
griser les fournisseurs qui ne sont pas l'actif (voyant laissé vert).

**Fait**
- ✅ `ConfigV2.tsx` : « Connexion OK » reste à côté du bouton ; une erreur de « Tester » s'affiche
  en entier dans un encadré sous les boutons (avant : coupée à 180 px, texte complet au survol).
- ✅ Z.ai proposé dans **les deux** menus d'ajout (classique après Mistral, gratuit après Ollama Cloud),
  avec « · Modèles gratuits » (`DUAL_SECTION_IDS`, `FREE_SECTION_PROVIDERS`). Ajouté une seule
  fois : sa carte s'affiche dans la section d'où il a été ajouté, retenue en config
  (`ai_free_section_ids`, store `aiFreeSectionIds` / `setProviderInFreeSection`, nettoyée à la
  suppression ; `cardInFreeSection`).
- ✅ Offres mixtes : `FreeTierInfo.isFreeModel` (OpenRouter : `:free` / `openrouter/free` ;
  Z.ai : modèles « Flash »). `friendlyError(e, t, provider, model)` : limite gratuite seulement sur
  un modèle gratuit, message habituel sur un modèle payant, `coach.errRatePartial` (évoque les deux)
  si on ne sait pas distinguer (Google, Mistral, Hugging Face). Bascule : ne part d'une offre mixte
  que sur un de ses modèles gratuits (un forfait payant ne bascule pas en douce vers un service
  gratuit qui peut journaliser). Corrige « Limite de l'offre gratuite de Z.ai » affiché sur un
  modèle payant.
- ✅ Cartes : celle du fournisseur en service (analyse ou coach vocal distinct) normale, les autres
  à 55 % d'opacité (normales au survol / au focus) ; le voyant garde sa signification (répond).
- ✅ Messages de limite sans parenthèses imbriquées ; mode d'emploi et changelog 1.0.10 à jour
  (5 langues). Suite `freeai` étendue. `npm test` : 6 726 réussis, 0 échec ; eslint propre ;
  `tsc -b` sans erreur nouvelle.
- ✅ Vérifié sur une instance de test **isolée** (identifiant `com.cparfait.lmustatsviewer.test`,
  base neuve, port 5176, débogage 9444 ; supprimée ensuite) : menu classique avec Z.ai, menu gratuit
  sans Z.ai, OVHcloud grisé / Kilo actif normal, erreur de limite OVHcloud affichée en entier.
  Configuration réelle du mainteneur non touchée. 2ᵉ instance isolée pour la double liste : Z.ai
  dans les deux menus ; ajouté depuis la section gratuite → carte dans le bloc vert ; supprimé puis
  ajouté depuis la liste classique → carte classique, place retenue après rechargement.
  `npm test` : 6 740 réussis, 0 échec.

📋 **Prochaine étape** : commiter quand le mainteneur le demande.

### 2026-10-21 — Micro : demande WebView2 revenue sur une instance de dev au port 5175

**Constat** : « http://localhost:5175 souhaite utiliser vos microphones » sur une instance de
développement lancée par une autre session (`tauri dev --config`, Vite sur 5175, compilée dans
`D:/lmu_lab_target`). `mic_permission.rs` n'accordait le micro qu'à `tauri.localhost` et à
`http://localhost:5173` écrit en dur.

**Fait**
- ✅ `mic_permission.rs` : l'origine de dev n'est plus écrite en dur ; c'est celle de
  `build.devUrl` réellement compilée (y compris quand `--config` la change), et **seulement dans
  une version de développement** (`debug_assertions`). Version installée : `tauri.localhost`
  seul (l'ancien `localhost:5173` n'y servait à rien).
- ✅ Tests Rust : pages de prod, serveur de dev configuré (5173 et 5175), ports voisins et faux
  domaines refusés. `cargo test mic_permission` : 2 réussis.
- ✅ Preuve : instance de test sur le port 5176 (`tauri dev --config`, débogage 9444) →
  `getUserMedia` accordé sans demande ; instance de test fermée ensuite.
- ℹ️ Pas d'entrée au changelog : seules les versions de développement étaient touchées.
- ⏳ L'instance 5175 de l'autre session garde l'ancien code tant qu'elle n'est pas recompilée.

📋 **Prochaine étape** : commiter le correctif quand le mainteneur le demande.

### 2026-10-21 — Atelier vérifié à l'écran ; titres de la télémétrie en couleur ; « cran inconnu » expliqué

**Demande** : « lance ta propre instance tauri dev et termine la vérification à l'écran », puis « il faut
mettre des couleurs aux titres des sections pour les faire ressortir » (vue télémétrie).
- ✅ **Instance séparée** : `CARGO_TARGET_DIR=D:/lmu_lab_target`, Vite sur 5175, identifiant
  `com.cparfait.lmustatsviewer.lab` (données dans `%APPDATA%\com.cparfait.lmustatsviewer.lab`, copie
  cohérente de la base par sauvegarde SQLite). Avec le même identifiant, la 2ᵉ instance restait bloquée
  après « démarrage » (dossier WebView2/base partagés avec l'instance de l'autre session).
- ✅ **Vu à l'écran** : Config › Atelier (titre en double retiré, interrupteurs, choix du style), page
  Setups (liste globale avec recherche/filtre/meilleur tour, aperçu rapide rempli), fiche (valeur du
  garage, « par défaut », réglages figés repliés, onglets Audit IA / Profils / Planche), vue télémétrie
  (zones ABS/TC et vigie sur Sebring 7 tours : hauteur mini −87 % / −75 % aux tours 5 et 6), Succès
  du Profil (11/14). Non vu : bandeau setup imposé et carte du bilan au box (il faut rouler).
- ✅ **Bug trouvé** : sur un setup sauvé sans modification (Alpine, 11 réglages « par défaut », seul
  fichier de la voiture), Profils disait « aucun réglage ajustable » et l'audit « 0 réglage ». Nouveau
  `unknownLevers()` + `UnknownNotchesNote` (assistant, audit, profils) : dit que le cran est inconnu et
  comment l'apprendre (ouvrir au garage jeu lancé, ou modifier puis sauver). Test ajouté.
- ✅ **Titres de section de la vue télémétrie** en couleur primaire (`SECTION_TITLE` dans
  `components/telemetry/viewParts.tsx`, repris par le panneau Atelier) ; groupes des Succès aussi.
  Changelog 1.0.10 (amélioration, 5 langues).
- ✅ `tsc -b` propre, `npm test` 6716/6716, eslint propre sur les fichiers touchés.
- 📋 **Prochaine étape** : rouler pour voir le bilan au box et le bandeau setup imposé ; proposer le
  commit (fichiers de ce chantier seulement, l'autre session a des modifications en parallèle).

### 2026-10-21 — Coach IA : bouton « Ajouter un fournisseur gratuit », personnalisé dans le menu, crédit GitHub

**Demandes** : remplacer « Ajouter un fournisseur personnalisé » par « Ajouter un fournisseur
gratuit », n'afficher le bloc vert qu'au clic ; le personnalisé doit être dans la liste des
fournisseurs ; ajouter le projet GitHub aux crédits.

**Fait**
- ✅ Section « Fournisseurs » : boutons « Ajouter un fournisseur » (toujours visible) et
  « Ajouter un fournisseur gratuit » (vert, tant qu'il en reste à ajouter). Le menu d'ajout se
  termine par « Fournisseur personnalisé (compatible OpenAI)… » (`CUSTOM_CHOICE`) : le choisir
  affiche nom + URL dans le même formulaire. Exemples du formulaire : xAI / LM Studio (Groq est
  désormais intégré).
- ✅ Bloc vert « Fournisseurs gratuits » : affiché dès qu'un fournisseur gratuit est configuré, ou au
  clic sur le bouton gratuit (formulaire déjà ouvert, bloc amené à l'écran) ; « Annuler » sans
  rien ajouter le referme. Plus de bouton d'ajout ni d'état vide dans le bloc.
- ✅ Crédits & sources : « awesome-free-llm-apis (mnfst) » — « Liste des fournisseurs IA gratuits »
  (`FREE_LIST_URL`, 5 langues).
- ✅ i18n : `aiCustomOption` remplace `aiCustomAdd` ; `aiFreeEmpty` retiré ; `creditFreeAi`.
  Changelog 1.0.10 complété (crédit GitHub, personnalisé dans le menu).
- ✅ Vérifié dans l'app dev (port WebView2 9333, page d'origine restaurée ensuite) : 2 boutons,
  bloc vert absent puis ouvert au clic avec le formulaire, refermé à l'annulation ; menu classique
  = 7 intégrés + « Fournisseur personnalisé… » qui affiche nom/URL ; ligne de crédit présente.
  `npm test` : 6 709 réussis, 0 échec ; eslint propre ; `tsc -b` sans erreur nouvelle.

📋 **Prochaine étape** : commiter le chantier IA gratuite.

### 2026-10-21 — Coach IA : section dédiée « Fournisseurs gratuits » (lien GitHub, mode d'emploi)

**Demande** : différencier les fournisseurs gratuits des autres, mettre en avant le projet GitHub
dans une section dédiée et expliquer le fonctionnement.

**Fait**
- ✅ `AiProvidersPanel.tsx` en deux blocs : « Fournisseurs » (OpenAI, Anthropic, Google, OpenRouter,
  DeepSeek, Mistral, Ollama + personnalisés) et **« Fournisseurs gratuits »** (cadre vert : les 9 de
  `providers/free.ts`). Chaque bloc a son propre bouton d'ajout et ne propose que son catalogue
  (`ProviderForm` reçoit `catalog`). Google / Mistral / OpenRouter restent dans le premier bloc avec
  l'étiquette « Modèles gratuits ».
- ✅ Section gratuite : présentation, bouton **« Voir la liste sur GitHub »** (`FREE_LIST_URL`,
  github.com/mnfst/awesome-free-llm-apis), **« Comment ça marche »** repliable (étiquettes, clés,
  limites et lenteur, bascule et relais, confidentialité), état vide qui suggère OVHcloud.
- ✅ Réglage de bascule déplacé dans la section gratuite, affiché seulement si
  `freeRelayPossible` (un fournisseur gratuit configuré et utilisable — clé présente si exigée — a
  au moins un relais) ; sinon une ligne dit d'ajouter un 2ᵉ fournisseur entièrement gratuit.
  Corrige l'affichage précédent (« ≥ 2 fournisseurs gratuits », qui comptait les inutilisables).
- ✅ `aiProvidersFreeHint` remplacé par 12 clés `config.aiFree*` (5 langues), changelog 1.0.10
  mis à jour (section dédiée + lien GitHub). Suite `freeai` : appartenance aux sections, lien
  GitHub, cas de relais (fournisseur seul, offres mixtes seules, clé manquante). `npm test` :
  6 708 réussis, 0 échec ; eslint propre ; `tsc -b` sans erreur nouvelle.
- ✅ **Vérifié dans l'app dev** (via le port de débogage WebView2 9333, l'écran étant réservé par
  une autre session) : encadré vert « Fournisseurs gratuits », bouton GitHub, mode d'emploi
  déplié (5 points), cartes Hugging Face (« Modèles gratuits ») / OVHcloud / Kilo (« Gratuit »),
  bouton d'ajout dédié, réglage de bascule affiché (relais OVHcloud ↔ Kilo). Menu d'ajout classique :
  les 7 historiques seulement ; menu gratuit : les 6 gratuits pas encore ajoutés.
- ✅ Remarque du mainteneur : dans le menu de la section gratuite, plus de « · Gratuit » (redondant) ;
  seul « · Modèles gratuits » reste (Z.ai, Hugging Face). Menu classique inchangé
  (`ProviderForm` prop `inFreeSection`).

📋 **Prochaine étape** : commiter le chantier IA gratuite.

### 2026-10-21 — Fournisseurs IA gratuits : « Modèles gratuits », bascule automatique, essai dans l'app

**Demandes** : vérifier OVHcloud sans clé dans l'app ; « OpenRouter n'est pas gratuit forcément » ;
faire la bascule automatique ; question sur les modèles de voix des catalogues gratuits.

**Fait**
- ✅ `FreeTierInfo` : `partial` (offre mixte → étiquette bleue « Modèles gratuits »), `keyBills`
  (une clé déclenche la facturation : OVHcloud), `fallbackModel` (modèle sûrement gratuit pour la
  bascule). Offres mixtes : OpenRouter, Google, Mistral, Z.ai, Hugging Face.
- ✅ `lib/ai/freeFallback.ts` : `withFreeFallback` branché dans `chat()` (vocal, aiguillage, audit
  setup, banque de phrases) et dans le flux de l'analyse (`converseStream`, seulement si l'erreur
  arrive avant le moindre texte). Source injectée par le store (pas d'import du store → pas de
  cycle). Notification « Limite gratuite de X atteinte : réponse fournie par Y (modèle) ».
  `testConnection` et « Tester l'IA » : `noFallback`.
- ✅ Réglage « Bascule si la limite gratuite est atteinte » (`ai_free_fallback`, activé par défaut)
  sous les cartes, affiché dès deux fournisseurs gratuits configurés.
- ✅ i18n 5 langues, changelog 1.0.10 réécrit (deux étiquettes + bascule). Suite `freeai` étendue
  (offres mixtes, cibles de bascule, clé facturée retirée, réglage coupé, 429 → suivant, 401 relancé).
  `npm test` : 6 697 réussis, 0 échec ; eslint propre sur les fichiers touchés ; `tsc -b` sans erreur
  nouvelle.
- ✅ **Essai dans l'app (`npm run tauri dev`)** : menu « · Gratuit » / « · Modèles gratuits » ; ajout
  d'OVHcloud sans clé → voyant vert, modèle choisi seul (Qwen3.8-27B), liste de 10 modèles de chat
  (voix, embeddings, filtres masqués), « Connexion OK », « Tester l'IA » répond en français ; 3ᵉ test
  dans la minute → message « Limite de l'offre gratuite de OVHcloud… » ; ajout de Kilo sans clé →
  modèle `:free` choisi seul ; dans une session, question au coach avec OVHcloud saturé → réponse en
  4 s via Kilo + notification de bascule.
- ℹ️ « Un seul modèle listé » : la flèche ouvre bien les 10 modèles ; cliquer sur le NOM sert à la
  recherche/saisie (décision du 2026-10-20), d'où la confusion possible.
- ⚠️ Pendant l'essai, les cartes Ollama / OpenRouter / OVHcloud ont été supprimées dans l'app (pas
  par l'assistant) : la clé OpenRouter enregistrée est effacée, à ressaisir. État laissé : Hugging
  Face, OVHcloud (actif, Qwen3.8-27B), Kilo.
- ℹ️ Modèles de voix des catalogues gratuits : OVHcloud sert 4 voix NVIDIA Riva (EN, DE, ES, IT —
  **pas de français**) et Whisper (dictée), sans clé mais à 2 req/min ; LLM7 n'a Voxtral/Whisper
  qu'en palier payant. Rien d'utile face à Piper (local, 5 langues) et Parakeet (dictée hors-ligne).

- ✅ **Décision du mainteneur** : chez OVHcloud, on garde le choix automatique du modèle le plus
  récent (Qwen3.8-27B), malgré sa lenteur en analyse ; pas de modèle imposé par défaut.

📋 **Prochaine étape** : ressaisir la clé OpenRouter si besoin ; commiter le chantier IA gratuite.

### 2026-10-21 — Atelier setup, suite : traductions, Config › Atelier, S6–S10, S7/S8, G1–G4, tests (non commité)

**Demande** : « continue le travail sur la section setup » (suite de `REPRISE-ATELIER-SETUP.md`, §4).
- ✅ **Traductions** : `src/i18n/lab.ts` (un objet par langue typé sur le FR → parité vérifiée à la
  compilation), fusionné sous `lab.*` dans `index.ts` ; clés ajoutées aux blocs `setups`,
  `setupDetail`, `setupAssistant` des 5 langues. 202 clés des pages Setups vérifiées.
- ✅ **Config › Atelier** (`LabSettings.tsx`, catégorie `lab`) : un interrupteur par option, groupes
  Fiche du setup / Pilote (style + succès) / En piste / Analyse télémétrie / Radio et stream.
  `FlagRow` exporté d'`AnalysisExtrasSettings.tsx`.
- ✅ **S9** : bandeau « setup imposé » sur la page Live (`FixedSetupBanner`) ; bloc « Fixed setup »
  dans le contexte du Coach IA live/vocal (`lab-context.ts`, via `buildLiveCoachContext`).
- ✅ **S10** : style du pilote dans le contexte live/vocal et post-course (joint à la mémoire du pilote,
  pas au setup, pour ne pas masquer « setup non lié »).
- ✅ **S6 bilan au box** : `balanceProbe.ts` (pur : virages repérés par la dérive ≥ 1°, sans géométrie ;
  phases autour de l'apex ; écart à la médiane du pilote ≥ 1°, même sens sur ≥ 2/3 des tours, ≥ 2 tours ;
  lent/rapide à 140 km/h) + `useBoxDebrief` (App) + carte `BoxDebriefCard` : à l'entrée aux stands,
  phrase radio + « Créer la nouvelle version » sur le dernier setup de la voiture sur ce circuit
  (rapprochement dossier circuit / livrée « contient » + jeton de modèle). Muet si setup imposé.
- ✅ **S7/S8** : `telemetry_lab.rs` (cœur `analyze` pur + 5 tests, dont un sur un vrai fichier),
  commande `analyze_telemetry_lab` ; zones ABS/TC (cases de 50 m fusionnées, ≥ 2 tours propres),
  effet du dernier changement de niveau (2 tours propres avant/après), maxima de plateforme par tour
  (pics > 6 g = chocs écartés). Vigie TS `platformWatch.ts` (bruit = écart médian au meilleur tour,
  signalé au-delà de 1,25 × bruit et ≥ 10 %). Panneau `TelemetryLabPanel` dans la vue télémétrie.
  Sur le fichier Sebring (7 tours) : zones cohérentes avec les freinages.
- ✅ **G1** : `radioSplit.ts` — réponse IA > 180 caractères coupée aux fins de phrase, un morceau par
  ligne droite (ou tout de suite à l'arrêt / aux stands, 20 s max), dans `askEngineer`.
- ✅ **G2** : `raceEvents.ts` (détecteur pur) → évènement `race-event` relayé par `widget_server.rs`.
- ✅ **G3** : vérifié, pas de bug — le meilleur tour exige chrono + 3 secteurs (les vrais XML ont des
  tours chronométrés sans secteurs, écartés) ; test Rust `incomplete_or_garage_laps_never_record`.
- ✅ **G4** : `achievements.ts` (14 succès × 3 paliers, depuis les données déjà chargées par le Profil)
  + `AchievementsSection` en bas du Profil.
- ✅ **Tests** : suite `atelier` (crans, bornes REST, audit, profils, lecture setup, sonde, radio,
  évènements, plateforme, succès, textes) ; `plan.suite` passée à 7 crans. `npm test` 6640/6640,
  `cargo test --lib` 160/160, `tsc -b` propre, eslint propre sur les fichiers du chantier.
- ✅ **Changelog** 1.0.10 (dev, 5 langues) : ajout Atelier, amélioration page Setups, correctifs.
- ⚠️ **Disque C: plein** (260 Mo libres) : l'éditeur de liens échouait (LNK1318). Cache incrémental
  Rust (`target/debug/incremental`, 6,7 Go) supprimé ; `src-tauri/target` pèse ~113 Go.
- ⚠️ Une **autre session** travaillait en parallèle dans ce dossier (insights, telemetry_link,
  fournisseurs IA, `api.ts`, `telemetry.rs`, `changelog.ts`) : commits à séparer par fichier/hunk.
- ⏳ Non fait : **S12/S5** (partage communautaire : serveur + déploiement VPS par le mainteneur, et
  `community.rs` en cours d'édition par l'autre session) ; **vérification à l'écran** (`tauri dev`
  non lancé : disque plein + build concurrent).
- 📋 **Prochaine étape** : `npx tauri dev`, activer chaque option de Config › Atelier, vérifier
  Setups + fiche + onglets, la carte du bilan au box en roulant (≥ 2 tours puis stands), la vue
  télémétrie d'un fichier multi-tours ; puis proposer le commit (fichiers de ce chantier seulement).

### 2026-10-21 — Coach IA : fournisseurs gratuits ajoutés à la liste (awesome-free-llm-apis)

**Demande** : intégrer la liste github.com/mnfst/awesome-free-llm-apis à la partie IA, étude
complète, « ajouter ça à la liste des providers déjà en place », d'une traite.

**Étude**
- La liste recense 16 services à offre gratuite permanente, presque tous compatibles OpenAI.
  L'app a déjà la fabrique `makeOpenAICompatProvider` et un relais Rust générique (URL +
  en-têtes + corps, CSP `connect-src https:`) → un fournisseur = une déclaration TS.
- Appels réels sans clé (2026-10-21) : OVHcloud (`Mistral-Small-3.2-24B-Instruct-2506`),
  Kilo (`kilo-auto/free`) et LLM7 (`gpt-oss:20b`) répondent « OK » en HTTP 200.
  `/models` vérifié pour Kilo (400 modèles, 15 gratuits), LLM7 (palier `turbo`), OVHcloud
  (mélange voix / embeddings / Stable Diffusion), NVIDIA, Hugging Face, Ollama Cloud ;
  Groq, Z.ai, Cohere répondent 401 sans clé (point d'accès valide).
- Écartés : Cloudflare (id de compte dans l'URL), ModelScope / SiliconFlow (identité
  chinoise), Aion Labs (20 k tokens/jour, jeu de rôle).

**Fait**
- ✅ `types.ts` : `FreeTierInfo` (limites, sans clé, entraînement, journalisation, UE, non
  commercial) + `AIProvider.freeTier` / `keyUrl`.
- ✅ `openai-compat.ts` : option `keyOptional` (pas d'`Authorization` sans clé),
  `rawModelFilter` (champs propres au fournisseur), `NON_CHAT` élargi (bge, guard,
  content-safety, stable-diffusion) ; Mistral et OpenRouter marqués gratuits ; repli
  OpenRouter mis à jour (`openrouter/free`, Nemotron 3 Super, Gemma 4 31B). Google marqué.
- ✅ `providers/free.ts` : 9 fournisseurs (OVHcloud, Kilo, LLM7, Groq, NVIDIA NIM, Ollama
  Cloud, Z.ai, Hugging Face, Cohere), ajoutés à la fin de `PROVIDERS` (ids stables).
- ✅ `AiProvidersPanel.tsx` : « · Gratuit » dans le catalogue, `FreeTierNote` à l'ajout,
  étiquette + limites sur la carte, clé facultative pour les sans-clé, lien « Obtenir une
  clé » vers la page de clé (`keyUrl`).
- ✅ `friendlyError(e, t, provider?)` : sur 429/402 d'un fournisseur gratuit, message
  `coach.errRateFree` (nom + limites + changer de fournisseur) ; branché dans le panneau
  Coach, l'Audit setup, l'ingénieur vocal, le test de connexion et le test « fun ».
- ✅ i18n 5 langues (`config.aiFree*`, `config.aiProvidersFreeHint`, `coach.errRateFree`),
  changelog 1.0.10 (entrée mise en avant, 5 langues).
- ✅ Suite `freeai.suite.ts` (catalogue, en-têtes, filtres de modèles, erreurs). `npm test` :
  6 640 réussis, 0 échec. eslint propre. `tsc -b` : aucune erreur dans les fichiers touchés
  (4 erreurs préexistantes dans `achievements.ts` et deux suites, chantier en cours).
- ⏳ Interface non vue dans l'app compilée (aperçu web = index des widgets seulement).

📋 **Prochaine étape** : ouvrir Configuration › Coach IA dans `npm run tauri dev`, ajouter
OVHcloud sans clé, faire « Tester » puis une analyse post-course ; décider ensuite s'il faut
la bascule automatique vers un autre fournisseur gratuit sur limite atteinte.

### 2026-10-21 — Classements : tours de la version récente absents au filtre version (ordre d'envoi)

- ✅ **Retour joueur** : filtre Version ≥ 1.4 → ses tours 1.4 n'apparaissent pas ; contourné en
  supprimant ses vieux fichiers puis en réindexant.
- ✅ **Diagnostic** : le filtre est juste partout (app `my_combos_inner`, serveur `bestPerDriver` /
  `comboList`, site) — il filtre la version *avant* de prendre le meilleur tour, et le serveur
  garde déjà une ligne par session (donc le meilleur de chaque version). La cause est l'**envoi** :
  `pending_payloads` partait des sessions les plus anciennes, et le serveur plafonne à
  **200 sessions/jour** (`DEFAULT_INGEST.dailyQuota`). Avec l'historique complet, les sessions de
  la version actuelle attendaient des jours ; vider les vieux fichiers vidait la file.
- ✅ **Correctif** (`commands/community.rs`) : `send_order` — d'abord, par circuit × tracé × classe ×
  version mineure × sec/pluie × aides propres, la session du meilleur tour ; puis le reste ; du plus
  récent au plus ancien dans chaque groupe. `game_minor` (copie de `gameMinor` du serveur).
  Tests `best_lap_of_each_version_is_sent_first`, `game_minor_matches_server` ; 11 tests community OK.
  Changelog 1.0.10 (fixed, 5 langues).
- ✅ **Quota journalier supprimé côté serveur** (décision utilisateur : « il faut faire des paquets
  mais il faut tout envoyer ») : `ingest.ts` n'a plus `dailyQuota` ni le refus `daily_quota` ;
  restent les lots de 50 et la limite de débit `writePerInstall` (60 envois/h ≈ 3 000 sessions/h,
  réponse 429 + `retry-after` que l'app respecte). L'app garde `is_transient("daily_quota")`
  (inoffensif). Test « aucun plafond journalier » ; 51 tests serveur OK, typecheck OK. README à jour.
- ✅ **Limite d'envoi dédiée** (`app.ts`) : `POST /sessions` a ses propres limites
  `uploadPerInstall` 600 lots/h (≈ 30 000 sessions/h) et `uploadPerIp` 2 400/h (plusieurs PC
  derrière une box), à part de `writePerInstall` (60/h : profil, rival). Lots de 50 inchangés, donc
  aussi valable pour les apps déjà installées : un historique de 5 000 sessions part en ~10 min.
  Test « limite à part des autres écritures » ; 52 tests serveur OK, typecheck OK. Pastille
  « envoi en cours » dans l'app envisagée puis abandonnée (décision utilisateur).
- 📋 **Prochaine étape** : déployer le serveur (`community/`), publier la 1.0.10, répondre au joueur.

### 2026-10-21 — Détection fine des virages étendue au coach en direct

**Demande** : « tu peux l'étendre au coach ».

- ✅ **Constat** (correction de l'entrée précédente) : la mémoire du coach n'est **pas** indexée par
  numéro de virage mais par `corner_uid` = `c<distance d'apex>` (appariement < 40 m) :
  `coach_corner`, `coach_stats`, `corner_history`. Le numéro `n` ne sert qu'à l'affichage (le
  dernier vu). Les réfs stockent leurs fenêtres à la capture ; la base ne contient ici aucune réf
  ni historique (rien à convertir sur cette machine).
- ✅ **Conversion à la volée, sans écriture en base** : `service.loadRefFor` recalcule, si l'option
  est active, les fenêtres de la réf chargée depuis sa grille dense (`windows.refToLapBuffer` +
  `capture.rebuildRefCorners`) ; virages connus = même UID (historique/dispersion/phrases
  conservés), nouveaux virages = UID neuf, doublon d'UID → UID neuf. Captures et imports de
  fantôme restent en détection standard (la base ne dépend jamais de l'option). Changement
  d'option à chaud → réf rechargée (`CONFIG_FLAG_EVENT`). Option coupée = fenêtres enregistrées.
- ✅ Simulation hors appli sur vrais tours (modules du coach empaquetés par esbuild, export Python
  du `.duckdb`) : Spa 11 → 15 fenêtres (Malmedy, Campus, Blanchimont, 2ᵉ élément de chicane),
  Sebring 11 → 15, **identités conservées 11/11** dans les deux cas. Tests : conversion (virage
  lent ajouté, UID connus gardés, uniques, réf illisible → fenêtres d'origine). `npm test` 6 720 ✓,
  `tsc -b` 0. Note : le correctif de résolution du matin s'applique aussi au tampon live (~20 Hz).
- ⏳ Non vu en piste (pas de session LMU ; une autre session occupait l'appli de dev).
- 📋 **Prochaine étape** : rouler avec l'option active sur un combo connu et écouter les annonces
  des nouveaux virages ; commit en séparant du chantier Atelier.

### 2026-10-21 — Détection fine des virages (option) : Spa 6 → 10 virages

**Demande** : « regarde pourquoi seulement 6 virages sont détectés à Spa et propose un réglage, sans
perdre l'ancien comportement ».

- ✅ **Diagnostic** (tour propre 2:31.360, 13 creux de vitesse mesurés) : la proéminence (8 km/h)
  était mesurée dans la seule fenêtre du minimum local (±72 m) ; à la sortie d'un virage lent la
  voiture réaccélère progressivement (3 à 7 km/h sur 72 m) et, en chicane, le second creux tombe
  dans la fenêtre du premier. Manqués : Malmedy (2.93 km), Campus (4.80), Blanchimont (6.14),
  chicane (6.59) — tous avec un vrai freinage.
- ✅ **Réglage** : `detectCorners(…, { fine })` mesure la remontée sur ±150 m
  (`FINE_PROM_WINDOW_M`). Option « Détection fine des virages » (`an_fine_corners`), **désactivée par
  défaut** ; ancien comportement intact. Appliquée à l'analyse après la session seulement
  (lecteur, coach IA post-course, meilleur théorique) ; **pas** au coach en direct
  (`coach/windows.ts`, `useLiveDelta`) dont les références enregistrées sont numérotées par virage.
- ✅ Résultats : Spa 10 virages stables à 1 000 et 4 000 points, freinages = les 10 freinages réels
  (0.13 … 6.58 km) ; Sebring 8-9 par tour (contre 4-7, variable). Tests : virage à sortie lente
  ignoré en standard / trouvé en fin, virages nets inchangés. `npm test` 6 713 ✓, `tsc -b` 0.
  Changelog 1.0.10 (phrase ajoutée, 5 langues).
- 📋 **Prochaine étape** : si l'option convainc à l'usage, étudier son passage au coach en
  direct avec une migration des références par virage (sinon décalage de numérotation) ;
  commit en séparant du chantier Atelier.

### 2026-10-21 — Preuves de zone de freinage vérifiées ; détection des virages réparée

**Demande** : « vérifie les preuves de zone de freinage dans le lecteur en choisissant une référence ».

- ❌→✅ **Bug trouvé (antérieur)** : `detectCorners` ne trouvait **aucun** virage sur nos `.duckdb`
  à 4 000 points (lecteur) ni en pleine résolution (coach IA) — 6 virages à Spa et 5 à Sebring
  seulement à 1 000 points. Cause : fenêtres comptées en points (±12 pour la proéminence de
  8 km/h, soit ±0,45 s à 27 pts/s). Points faibles, liste des virages, virages du coach IA et
  meilleur théorique étaient vides. Correctif : fenêtres converties en distance (réglage
  d'origine ≈ 6 m/point), jamais plus petites qu'avant → identique en basse résolution
  (Road Atlanta 13 virages inchangé). Test « même nombre de virages à 1 000 / 4 000 / 15 000 pts ».
  Changelog 1.0.10 › Corrigé.
- ✅ Libellés de la comparaison alignés sur « chronos officiels » : meilleur tour de chaque
  fichier de référence (2:31.360 au lieu de 2:28.880 ; 29/06 : 2:28.580 au lieu de 1:56.400),
  tours de référence au chrono officiel + statut, tour de référence par défaut = meilleur
  tour officiel (au lieu du tour 0 de départ).
- ✅ Vu à l'écran (Spa, tour 3 contre tour 1 = 2:31.360) : temps au tour / secteurs officiels des
  deux tours (S2 1:19.295 contre 1:06.755…) ; points faibles T2 (accident : mini 0 contre 93 km/h,
  +10.262 s), T4 (freinage 3 564 m contre 3 571 m, sortie 162 contre 170 km/h, +1.225 s), T1.
- ✅ `tsc -b` 0 erreur, `npm test` 6 710 ✓.
- 📋 **Prochaine étape** : regarder la pertinence du seuil de 8 km/h (6 virages à Spa sur 19) et
  commit en séparant ce travail du chantier Atelier.

### 2026-10-21 — Vérification à l'écran (course Spa, session 418) + retouches demandées

**Demande** : « lance l'appli, active les 8 options et vérifie les écrans », puis en cours de route :
« mets ça mieux en forme pour être adapté à l'app », « pb sur la page télémétrie » (Coach IA écrasé),
« le patch course est trop grand », « le comparatif course précédente ne sert à rien, il faut
comparer à la meilleure session ». Rien de commité.

- ✅ Méthode : appli de dev (`target\debug`) relancée avec `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=
  --remote-debugging-port=9333` + petit client CDP (`C:	mp\lmusv-probe\cdp.mjs`) : texte exact
  et captures nettes (les captures d'écran du bureau ultra-large sont illisibles). ⚠️ En ouvrant la
  fenêtre, le `tauri dev` d'une autre session s'est arrêté (prévenue) ; Vite relancé (aperçu « dev »).
- ✅ Vu à l'écran : 8 options activées (Config › Préférences), cibles des objectifs ; carte
  Objectifs (0/3, 0/1, 0/100 — exact : un seul essai sans tour valide cette semaine) ; badge
  « Télémétrie » sur la session 418 ; « Voir le tour 3 » ouvre le tour annulé (S1 0:58.475, S2/S3
  vides) ; sélecteur « Tour 4 — 2:28.886 » ; « Voir la session » ; liste Télémétrie (Spa 2:31.360).
- ✅ Corrigé pendant la vérification :
  - session comparée : la course DNF au même horodatage était prise → remplacée, à la demande, par
    la **meilleure session** du combo (`insights::best_session`, autre horodatage, meilleur tour ;
    pastille « Nouveau record » si battue). Interrupteur renommé `an_best_session` ;
  - meilleur tour de référence aligné sur la règle §3 (3 secteurs connus) : constance/progression
    (« meilleur tour au tour 2 » au lieu du tour 5 sans S2), `best_game_lap` (Rust) et
    `fastestOfficialLap` ; la liste prend le chrono officiel seul quand il existe ;
  - accord « 1 tours » (pluriels `_one/_other`) ;
  - Débrief remis en forme au style de la fiche (bandeaux `TableTitle`, mesures en capitales,
    cartes à liseré, boutons) ;
  - page Télémétrie : tuiles du Coach IA en container query (`@md:grid-cols-2`) + pied de saisie
    qui passe à la ligne (code de l'autre session dans `AICoachPanel.tsx`, 2 lignes) ; badge de
    type de session qui ne s'étire plus ; erreur d'un fichier précédent effacée au changement.
- ✅ `tsc -b` 0 erreur, `npm test` 6 709 ✓, `cargo test` télémétrie 18 ✓.
- ⏳ Non vu à l'écran : preuves de zone de freinage (comparaison à une référence), pics de
  pédale, diagnostic de dossier vide (dossier non vide ici).
- 📋 **Prochaine étape** : dans le lecteur, choisir une référence et regarder les preuves sous
  « Points faibles » ; puis commit (en séparant du chantier Atelier de l'autre session).

### 2026-10-21 — Idées 1 à 10 réalisées (analyse et suivi, tout désactivé par défaut)

**Demande** : « fais tout d'une traite » (les 10 idées de l'entrée suivante). Rien de commité ;
une autre session travaillait en même temps sur l'Atelier dans ce dossier (fichiers partagés
modifiés par insertions ciblées : traductions, changelog, `configFlag.ts`, `api.ts`, `ConfigV2.tsx`).

- ✅ **Constat sur nos vraies données** (course Spa du 2026-06-08, `.duckdb` + XML) : l'événement
  `Lap Time` posé au passage de la ligne = chrono du XML au 1/10 000 s, **0 = tour annulé**
  (`--.----`) ; `Last Sector2` est cumulé et parfois à 0 ; le jeu n'écrit pas toujours de S2
  (tour 5) et le XML non plus. **Bug existant** : le lecteur prenait alors le S2 resté du tour
  précédent (S2/S3 faux), et le contexte IA listait les durées de segments (tour de sortie
  de 246 s, dernier segment partiel) au lieu des chronos.
- ✅ **Rust** : `LapInfo` gagne `game_time`, `valid`, `s1..s3` (`apply_official_lap_data` : chrono
  à la ligne, secteurs lus seulement dans les événements du tour, vide plutôt que repris) ;
  `TelemetryFileInfo.lap_times` / `best_game_lap` ; option `peak_pedals` de
  `get_telemetry_channels` (max par case pour frein/gaz/embrayage en vue large) ;
  `telemetry_link.rs` (empreinte des chronos ↔ tours du joueur, à 2 ms, aucun écart toléré,
  un seul lien sinon rien ; diagnostic du dossier) ; `insights.rs` (session précédente même
  circuit + tracé + voiture ; bilan de la semaine). Tests : reproduction exacte du XML de Spa,
  alignement (fragment décalé, tour différent, annulé d'un seul côté, ambiguïté), `bucket_max`.
- ✅ **Interface** (Configuration › Préférences › « Analyse : nouveautés », 8 interrupteurs, tous
  coupés par défaut, décision §2 « veille ») : lien Télémétrie ↔ Session + `?lap=N` ; chronos
  officiels / annulé / pause / non bouclé dans le lecteur, la liste et le contexte IA ; débrief
  en cartes (confiance, preuves dépliables, « Voir le tour N ») + preuves de zone de freinage
  dans les points faibles ; pastilles de constance (0,8 / 1,6 s) et progression depuis le
  premier tour lancé ; « par rapport à la session précédente » ; objectifs de la semaine
  (cibles réglables, 0 = masqué) ; pics de pédale ; diagnostic du dossier + type de session lu
  dans le nom du fichier quand les métadonnées sont muettes. Cache synchrone
  `cachedConfigFlag` pour les contextes IA.
- ✅ Vérifié : `cargo test` 160 ✓, `npm test` 6 673 ✓ (nouvelle suite `analysis.suite.ts`,
  dont le garde-fou « aucune constante un tiers dans le code »), `tsc -b` propre hors
  `src/lib/achievements.ts` (chantier Atelier de l'autre session). Rattachement rejoué sur
  la vraie base : 3/3 enregistrements chronométrés reliés à une seule session (les 22 autres
  sont des fragments sans tour). Changelog 1.0.10 (5 langues).
- ⏳ **Non vu à l'écran** : l'appli n'a pas été lancée (Tauri) ; rendu des cartes, du badge
  Télémétrie, des pastilles et des objectifs à contrôler en activant les options.
- 📋 **Prochaine étape** : lancer l'appli, activer les 8 options, ouvrir la course Spa du
  2026-06-08 (session 418) : badge « Télémétrie », tour 5 sans S2/S3 dans le lecteur, tour 3
  « annulé », cartes du débrief ; puis commit si validé.

### 2026-10-21 » 1.1.2) avec REA (aucun code modifié)

pour voir comment les fonctionnalités sont gérées et quelles idées reprendre. Idées seulement :

**Méthode**
  et koffi dépaquetés). REA `analyze_javascript_application` (résumé, preuve
  `ev_918ac953…`) : 2 707 fichiers, 1 fenêtre, 1 preload, 32 membres exposés, 25 canaux IPC
  appariés, 1 addon natif (koffi). Code applicatif `dist-electron/` (~17 k lignes JS non minifié,
  tests inclus) extrait hors dépôt dans `C:\tmp\rea-apex\extract\` et lu comme donnée (rien exécuté,
  `token.json` jamais ouvert).
- ✅ Site : pages publiques + session LMU de démonstration (Laguna Seca, Oreca 07) dans le
  navigateur intégré (extension Chrome non connectée) ; FAQ dépliée ; JSON public de la session
  (`/api/sessions/<id>` et `/telemetry?view=summary`) ; chaînes des modules `SessionDetail` /
  `SessionTelemetry`. Les blocs Pro (analyse, tour idéal, traces) sont verrouillés dans la démo :
  leur logique est déduite du bundle, pas vue en fonctionnement.

**Ce qu'est le produit**
- Hub **social multi-jeux** (iRacing `.ibt`, LMU `.duckdb`, F1 25 UDP) : fil d'activité,
  **objectifs hebdo** (sessions de course, top 3, tours / semaine), classements globaux (victoires,
  courses, podiums, tours, arrivée moyenne), **défis** (sim + piste + classe, départage à 0,1 s en
  faveur du Pro), communauté (fils, likes, abonnements, blocage), confidentialité par session
  (tous / abonnés / moi), apps mobiles, saisie manuelle, import de fichier ≤ 350 Mo.
- L'**agent** est un pur collecteur : surveille `UserData/Telemetry` et `Log/Results` (chokidar en
  polling), parse le `.duckdb` en JS, lit la mémoire partagée scoring (plugin rF2 requis), envoie
  un JSON par session au cloud. **Aucune analyse affichée en local.** LMU/iRacing = Windows seul.
- **Page session (web)** : position / meilleur tour / voiture ; « meilleur tour au tour N, gagné
  X s depuis le tour M (premier tour lancé) » ; secteurs + tour idéal ; historique des tours avec
  deltas ; **consistance** (pastilles vert ≤ 0,8 s du meilleur, jaune ≤ 1,6 s, rouge au-delà ;
  « 4 tours sur 7 à moins de 0,8 s ») ; usure pneus ; courbe de progression du rythme ; onglets
  Pilotage (traces distance, curseur synchronisé, tour comparé, bandes de secteurs) / Carburant
  (niveau et conso par tour, moyenne, tours projetés) / Pneus (temp. carcasse 4 coins + usure) ;
  bloc « vs session précédente » (écart meilleur tour et tour médian) ; temps de traitement affiché.
- **« Analyse » Pro = règles, pas d'IA** : cartes typées *tendance sur plusieurs sessions*
  (consistance ou meilleur tour), *secteur* (cible vs base, delta), *résumé de session*,
  *zone de freinage* (point de freinage en m, vitesse mini, vitesse de sortie, delta de zone vs
  tour de référence). Chaque carte : titre, **niveau de confiance**, explication, **preuves
  dépliables**, bouton « voir ce tour ».

**Pipeline LMU de l'agent (observé dans le code)**
- Détection : `libraryfolders.vdf` → registre Steam → lecteurs C–Z → Documents ; liste des chemins
  essayés montrée dans l'UI ; dossier présent mais vide → « activer Record Telemetry ».
- Fichier verrouillé : attente de stabilité (taille + mtime figées 10 s), copie temporaire avec
  réessais EBUSY/EPERM, 15 réessais exponentiels sans afficher d'échec tant que c'est un verrou ;
  rattrapage au démarrage des fichiers de 5 s à 24 h.
- Fins de tour en cascade : transitions de `Lap Time`/`Best LapTime` → `Sector3 Flag` (booléen ou
  index 0–3, octets parasites ignorés) → index `Lap` → tour unique reconstruit.
- **Tours de pause/menu** : médiane des tours (hors 1ᵉʳ et out-laps), moyenne de ceux ≤ 2 ×
  médiane ; un tour > 3 × cette moyenne est invalidé et ses secteurs effacés. Out-lap = 1ᵉʳ tour
  < 45 s. Pas de validité « jeu » (limites de piste) ni de vraie détection stands.
- **Secteurs** depuis `Last Sector1/2` cumulés lus en fin de tour, avec détection du
  `Last Sector2` resté sur l'ancienne valeur (ratio ls2/ls1 entre 1,92 et 2,08, ou nouveau
  meilleur S1 avec S2 ≈ S1) et récupérations ; validation (somme ± 0,1 s, S1 ≠ S2) ; **jamais de
  secteurs inventés** (un test interdit les constantes 0,333/0,666 dans le code).
- Traces : 8 canaux (distance, vitesse, gaz, frein, rapport, volant, régime, embrayage), ≤ 600
  points par tour ; sous-échantillonnage qui **garde les pics de pédale** (îlots isolés écrêtés,
  puis dans chaque case le début de la plus longue suite proche du max gaz/frein) ; unités devinées
  par cohérence (distance intégrée vs canal). Pas de X/Z ni de carte.
- Position finale : meilleur instantané scoring noté (course > qualifs, phase 8, statut
  d'arrivée), plateau plausible vs télémétrie, joueur unique exigé ; **le XML fait foi**, la
  position de course du `.duckdb` n'est jamais retenue (valeur de grille possible).
- **XML écrit après le `.duckdb`** : empreinte gardée 7 jours (piste normalisée, type, liste
  exacte des temps au tour à la ms) ; rattachement seulement s'il y a **exactement une**
  correspondance. Fenêtre mtime réduite de 60 s à 15 s après une mauvaise attribution réelle.
- Joueur dans un XML multijoueur : nom de `player/Settings.JSON` → `#nn` du véhicule →
  `isPlayer` unique → sinon rien. Type de session tiré du nom de fichier (`_R_`/`_Q_`/`_P_`)
  quand les métadonnées disent « Practice ». Identifiant de session = SHA-256 des octets ;
  horodatage = `RecordingTime`, jamais la mtime.
- Identité voiture/équipe : `CarName` « Équipe #nn:SÉRIE » ; série réelle (WEC/ELMS) vs
  communautaire ; listes d'engagés + empreinte `Engine Max RPM` (+ setup) — données marquées
  « non confirmées » chez eux.
- Faiblesses : `tasklist` synchrone toutes les 2 s, fichier entier en mémoire, scoring lu sans
  contrôle de version, volant non converti, `team`/`car` perdus à l'envoi, 4xx non persistés.

**Où nous sommes devant** : tout l'outillage local (live, overlays, carte/3D, delta à la distance,
analyse par virage, coach IA et vocal, ingénieur radio, setups, stratégie/relais, régie,
résultats multi-pilotes du XML, incidents/pénalités). **Où ils sont devant** : social, mobile,
multi-jeux, objectifs/défis, présentation « grand public » des chiffres.

**Idées à reprendre (classées), toutes optionnelles et désactivées par défaut (décision §2)**
1. ⭐ **Rattacher un `.duckdb` à sa session XML par empreinte exacte des temps au tour**
   (+ piste, type, une seule correspondance sinon rien) : ouvrir la télémétrie depuis la fiche
   session et l'inverse, sans heuristique horaire.
2. ⭐ **Fiabiliser les secteurs télémétrie** : détecter le `Last Sector2` périmé et valider la
   somme ; vide plutôt que faux (à confronter à `TelemetryView`).
3. ⭐ **Écarter les tours de pause/menu** (règle médiane / 2× / 3×) des moyennes, de la régularité
   et du contexte IA.
4. **Cartes du débrief calculé avec niveau de confiance + preuves dépliables + « aller au
   tour »** ; ajouter une carte *zone de freinage* (point de freinage, vitesse mini et de sortie
   vs tour de référence) — nous avons déjà les données.
5. **Pastilles de consistance** (≤ 0,8 s / ≤ 1,6 s / au-delà) et phrase « N tours sur M » en tête
   de l'onglet Régularité ; phrase « meilleur tour au tour N, +X s depuis le premier tour lancé ».
6. **Bloc « vs session précédente »** (même circuit + voiture) : écart meilleur tour et médiane.
7. **Objectifs hebdomadaires** locaux (sessions, top 3, tours) sur le tableau de bord.
8. **Sous-échantillonnage qui garde les pics de pédale** pour le contexte IA et les exports
   (nos graphes à 4 000 points n'en ont pas besoin).
9. **Diagnostic de détection** : chemins essayés + conseil « Record Telemetry » si dossier vide ;
   type de session tiré du nom de fichier quand les métadonnées sont muettes (filtres Télémétrie).
10. Test garde-fou contre des secteurs synthétiques ; identifiant = SHA-256 des octets pour les
    envois communautaires (déjà proche de notre empreinte).

- 📋 **Prochaine étape** : si le mainteneur retient des idées, commencer par 1 → 3 (fiabilité
  des données), à valider sur nos propres `.duckdb` (dont un fichier avec pause et un avec
  nouveau meilleur S1) ; sinon reprendre `REPRISE-ATELIER-SETUP.md`.

### 2026-10-21 — Atelier setup (S1–S12, G1–G4) + refonte de la page Setups : chantier en cours, non commité

la page setup qui est mal faite », puis « consigne tout dans un fichier pour reprendre ».
- ✅ Écrit (tsc et cargo check propres) : table des crans (S2), correctifs de l'assistant
  (ailerons jamais proposés, butée = nombre de crans − 1), `mIsFixedSetup` et angle de dérive
  par roue lus en direct (Rust), style du pilote (S10, sans écran de réglage), audit IA (S1),
  profils Débutant/Stable/Course/Qualif + Pluie (S3), planche illustrée (S11), refonte de la
  liste (aperçu rapide qui était toujours vide, recherche, filtre, meilleur tour, suppression
  sans recharger l'app) et de la fiche (valeur du garage d'abord, réglages figés repliés, +/−
  qui repartait de 0 sur un réglage « par défaut »).
- ⏳ Reste : traductions (bloquant), Config › Atelier, S6, S7/S8, S9 côté interface, S12/S5,
  G1–G4, tests, vérification à l'écran, changelog.
- 📋 **Prochaine étape** : suivre **`REPRISE-ATELIER-SETUP.md`** (racine), section 4, dans l'ordre.

### 2026-10-20 — ielle 0.9.5 (build 287), passe complète 283 → 287 avec REA (aucun code modifié)

**Demande** : « relance l'analyse, il y a eu une mise à jour », puis « regarde aussi tous les ajouts à faire
au niveau de l'app générale » et « utilise REA pour tout analyser ». Constat : la mise à jour annoncée
(notes de version 0.9.5 envoyées par l'utilisateur) **est** le build 287 déjà sur le disque ; aucun pack
plus récent. Le Studio retélécharge son socle (`_download\<app>-Setup-0.9.5.exe`, 648 Mo).
Comparaison statique `pack_283` → `pack_287` : 16 fichiers `.py` nouveaux, ~70 modifiés. Idées seulement,

- ✅ **REA** : `analyze_javascript_application` sur `studio/web` (24 JS analysés, 343 k nœuds, 0 erreur ;
  scripts en ligne de `index.html`, `regie.html`, `guide.html` et `visualiseur_3d.html` non couverts par
  l'outil) → nouveaux écrans **Forge** et **Atelier/plans**, nouvelle route `/api/forge`, visualiseur 3D
  three.js. `inspect_pe_resources` sur l'installeur : **refusé** (648 Mo > plafond REA de 512 Mo) ; sans
  enjeu, le code qui tourne est celui du pack. Le Python est en clair : lu directement (données seulement).
- ✅ **Setups — nouveau en 0.9.5** :
  - **bilan au box** : à chaque retour aux stands (≥ 2 tours mesurés), l'ingé résume ce que la voiture a
    fait (sonde d'équilibre par virage) et **propose la correction du pire défaut** en question fermée ;
    le « oui » écrit le cran dans un nouveau fichier. La proposition est inscrite au carnet du PC pour que
    le « oui » la retrouve (bug de Bahreïn : « oui » sans question) ; « je corrige quoi ? » = accepter ;
    **deux crans** dans le même fichier si les défauts sont dans des virages différents ;
  - **« elle se comporte bien ? » / « je la trouve instable ici »** : réponse tirée de la télémétrie
    (équilibre vu, sur combien de tours ; sinon combien de tours il faut), plus envoyée à l'IA ;
  - **style du pilote retenu** (« j'aime une voiture stable », « je suis plutôt agressif » → stable / vive /
    agressive), qui choisit la base par défaut ; « fais-moi un setup » demande d'abord le goût ;
  - **setup fixe** (serveur à setup imposé) détecté : plus aucune proposition de réglage, « le garage est
    fermé » ; le bloc du prompt IA le dit aussi ;
  - **vigie de la caisse** : à chaque tour au rythme (≤ 105 % du meilleur), roulis maxi, enfoncement du
    3ᵉ élément arrière, pression de frein maxi AV/AR et écrasement des pneus comparés **au meilleur tour du
    pilote depuis sa sortie des stands** ; écart ≥ 25 % au-dessus du bruit → signalé (hystérésis 15 %),
    jamais une prescription ; référence remise à zéro au stand ;
  - **plateforme au fil rapide** : lecture à la fréquence du jeu (au lieu de 1 Hz) de la pression de frein
    par roue, du roulis/tangage, du 3ᵉ élément, des hauteurs, des efforts et de l'écrasement des pneus,
    résumés par tour (« toujours comparer au meilleur tour ») ;
  - **où l'ABS et le TC travaillent** (lu dans la base de télémétrie du jeu au retour aux stands) :
    l'endroit, sur combien de tours, et l'effet mesuré du dernier cran d'aide (2 tours propres avant/après,
    deux nombres, aucun jugement) ;
  - **Atelier / plans** : écran illustré de l'Hypercar (dessus, profil, arrière) ; chaque pièce cliquée
    donne son rôle, une astuce et les réglages liés par phase (freinage, entrée, milieu, sortie, ligne
    droite) ; sources publiques citées ; pin's à collectionner ;
  - **Forge (hub communautaire de setups)** : clé secrète par setup née localement (vu naître ou modifié
    puis roulé), numéro public dans les Notes du `.svm`, **publication** (sec/pluie, course/qualif, note de
    140 car., meilleur tour et secteurs), **téléchargement en un clic** dans le bon dossier, tours et
    records comptés par setup, « mon setup fait gagner » (victoires), versions v1 → v2 ; un setup
    téléchargé reste au créateur tant qu'au moins **50 %** de ses réglages sont inchangés ; filtre
    « Toutes » météo/séance.
- ✅ **Hors setup — nouveau en 0.9.5** :
  - **réponse radio longue découpée** aux frontières de phrase, un morceau par ligne droite, sans
    réécrire le texte ; accusé immédiat si le pilote parle en plein freinage ;
  - **overlays de stream** (désactivé par défaut) : WebSocket `127.0.0.1:7788` + GET JSON (CORS), séance +
    événements uniques (départ, entrée/arrêt/sortie stand avec durées, damier, meilleur tour, record perso),
    option réseau local pour un 2ᵉ PC ;
  - **stratégie** : la grille n'est pas un arrêt, une voiture remorquée n'est pas une sortie, « la classe
    rentre » annoncé avec rappel du plan, rival au stand dit pour info ; LMP3 : essence de l'arrêt réglée
    en litres ; pas de « lève le pied » si le carburant suffit ;
  - **tours** : retour garage ≠ tour, tour incomplet jamais record, XML de course lu **après** le damier
    (résultats de course enfin remontés) ; coaching muet sur un tour perturbé (sortie, contact) ;
  - **succès** : catalogue v11, 77 succès (Forge, plans secrets) ; **Dojo** : détail des missions,
    suppression d'une voiture ;
  - prévision météo du cerveau rejouée après coup pour la juger ; trace ~20 Hz de chaque tour envoyée à
    leur serveur ; mesure hybride séparée des alertes (alertes côté serveur seulement).
- ✅ **Déjà chez nous** : widgets par adresse locale + WebSocket (`widget_server.rs`, OBS/2ᵉ écran),
  télémétrie du jeu (DuckDB) et talonnage, classements communautaires opt-in, assistant setup un cran.
  **Absents** : succès, partage de setups, zones ABS/TC, comparaison au meilleur tour des canaux de
  plateforme, détection du setup imposé, mémoire du style du pilote, découpage des réponses radio longues.
- 📋 **Idées en plus de S1–S5** (priorité = valeur ÷ effort) :
  - **S6 — Bilan au box** : au retour aux stands, résumé de l'équilibre + **une** correction proposée,
    « Appliquer » = nouvelle version (s'appuie sur S1) ;
  - **S7 — Zones ABS/TC** depuis notre base DuckDB : où les aides travaillent, effet du dernier cran
    (deux nombres avant/après, pas de verdict) ;
  - **S8 — Vigie du meilleur tour** : roulis, 3ᵉ élément, frein, écrasement de chaque tour comparés au
    meilleur tour du relais (hystérésis, aucune prescription) ;
  - **S9 — Setup imposé détecté** : masquer l'assistant et les propositions de réglage, le dire au Coach IA ;
  - **S10 — Style du pilote** (stable / vif / agressif) retenu dans le Profil et passé au Coach IA et à S3 ;
  - **S11 — Planche illustrée des réglages** (rôle de chaque pièce + réglages liés par phase), à relier à
    l'assistant ;
  - **S12 — Partage de setups communautaire** (complète S5, opt-in, sur notre serveur) : publier / télécharger,
    tours et records par setup, versions ; jamais de setup envoyé sans action du pilote ;
  - **G1 — Réponses radio longues découpées** aux frontières de phrase, posées en ligne droite ;
  - **G2 — Événements pour les widgets de stream** (départ, stands avec durées, damier, record perso) sur
    notre WebSocket existant ;
  - **G3 — Garde-fous de comptage** : retour garage ≠ tour, tour incomplet jamais record (à vérifier chez
    nous), aucune remarque de rythme sur un tour perturbé ;
  - **G4 — Succès** (exploration, régularité, records), désactivés par défaut.
- 📋 **Prochaine étape** : arbitrage du mainteneur. Recommandation : **S1 + S6** (même moteur : audit puis
  bilan au box), puis **S7** (données déjà en base) et **S9** (faible, évite des conseils inapplicables).

### 2026-10-20 — ielle 0.9.5 (build 287) : setups complets proposés par l'ingénieur (aucun code modifié)

**Demande** : « regarde ce que l'on peut proposer pour l'amélioration des setups ; j'aimerais que l'IA
Lecture statique du pack actif `%LOCALAPPDATA%\<dossier de l'app>\maj\pack_287` (sources `.py` en clair,
lues comme données, cible jamais exécutée). REA n'apporte rien de direct à cette passe : l'inventaire
de l'exe PyInstaller (passes précédentes, `%TEMP%\rea_tm\pyz_top.txt`) confirme que le code de

  recette est **côté serveur** (`atelier_setup/` : doctrine, recette, catalogue, résolution des
  upgrades ; « protéger la façon de construire »). Le PC n'est qu'un exécutant :
  - **4 profils** (doctrine du 17/10) : *Agressive* (qualif / sprint, dure à piloter), *Competitive*
    (course / endurance), *Safe*, *Ultra safe* (débutant) + une version **pluie** ; profil reconnu dans
    la phrase du pilote (≈ 150 synonymes FR/EN, intensifs, négations « moins agressive ») ;
  - **gabarit obligatoire = le `.svm` du pilote** pour cette voiture (son setup chargé, sinon le
    dernier sauvé de la même voiture dans le dossier) ; sinon « sauve ton setup une fois au garage » ;
  - le serveur reçoit voiture / circuit / `UpgradeSetting` / texte du `.svm` / profil / séance / style,
    et **renvoie le fichier entier** + jusqu'à 80 **explications** (réglage, valeur, raison) + une
    phrase radio ; le PC vérifie que la **version installée** de la voiture et du circuit est celle du
    calcul (chaîne de signatures des `.mft` de `Installed\Vehicles|Locations`), sinon refus « le jeu a
    été mis à jour » ;
  - écrit un **nouveau fichier** « TM - <voiture> <Profil> V<n> » dans le dossier du circuit **en cours**
    (jamais d'écrasement d'un fichier du pilote), puis suit l'état *créé → visible → chargé* ;
  - **carburant / énergie** : le serveur pose le ratio depuis le fichier ; en essais, la **conso mesurée**
    en roulant prime (`poser_ratio`) ;
  - **table des crans** par voiture servie par le serveur (valeur affichée de chaque index, sens prouvé
    des amortisseurs) ; **bornes** de chaque réglage apprises en 3 étages : REST en direct
    (`getPlayerGarageData`), mémoire locale par `<dossier voiture>/<version>`, table « flotte » partagée ;
  - **audit** (nouveau, 19/10) : « regarde mon setup » → le serveur compare au setup visé pour ce
    circuit, l'ingé dit 2-3 écarts + une question fermée ; « oui » = fichier avec **ces seuls** réglages ;
    « pourquoi ? » sur un poste → la raison du choix ;
  - **un setup par séance** (warm-up / qualif / course / pluie) rempli à la voix, rechargé par
    l'ingénieur au garage quand la séance l'appelle ; **bibliothèque** des versions validées (JSON hors
    jeu, lignée, météo, verdict) ; relais d'un setup partagé par un coéquipier en un clic ;
  - **référence personnelle** : effets mesurés d'un levier sur ≥ 5 transitions comparables, abstention
    si la version physique est inconnue.
- ✅ **Contrainte technique relevée sur nos fichiers** : un `.svm` sauvé sans modification ne porte que
  l'affichage (`RWSetting=//7.0 deg`, « commented out if using the default ») ; pour écrire une valeur il
  faut l'**index** (`RWSetting=12//…`). Il faut donc une **table index ↔ affichage** par voiture (et
  version) : on a déjà `value/min/max/text` par réglage via `getPlayerGarageData` (`RestSettingBound`).
  11 `.svm` seulement sur le poste de test.
- ✅ **Chez nous** : parser / writer `.svm` (`setups.rs`), duplication + mise à jour, `setup_type`,
  assistant un-levier-un-cran (`setupAssistant.ts`, 13 leviers, bornes REST), résumé du setup lié pour
  le Coach IA (`setup-context.ts`). L'IA **explique** un setup, elle n'en **produit** aucun.
- 📋 **Propositions** (priorité = valeur ÷ effort) :
  - **S1 — Audit du setup par l'IA** (faible) : le Coach IA reçoit le setup + télémétrie + une doctrine
    maison et répond en **JSON fermé** `{écarts: [{levier, sens, crans, raison}]}` (3 max) ; le moteur
    borne (min/max), écarte les réglages N/A, et « Appliquer » crée une nouvelle version via
    `duplicate_setup` + `update_setup` (l'original jamais touché, lignée dans les notes). L'IA ne pose
    jamais un chiffre elle-même.
  - **S2 — Table des crans apprise** (moyen) : mémoriser `index ↔ texte` par `<voiture>/<version>` à
    chaque lecture REST en piste et à chaque `.svm` portant des index ; prérequis de S3.
  - **S3 — Setup complet par profil** (élevé) : 4 profils maison (*Débutant*, *Stable*, *Course*,
    *Qualif*) + *Pluie* ; doctrine déterministe = position cible de chaque levier en **% de la plage**
    selon profil × type de circuit (appui, bosses, vibreurs) × météo ; carburant / énergie calculés
    (conso mesurée × tours + marge) ; gabarit = un `.svm` du pilote pour la voiture ; nouveau fichier
    « <voiture> <Profil> V<n> » dans le dossier du circuit ; **une explication par réglage modifié** ;
    contrôle de version (`VEH` / `.mft`). L'IA choisit le profil et nuance la doctrine (JSON fermé),
    le moteur écrit.
  - **S4 — Setups par séance** (faible, on a `setup_type`) : cases qualif / course / pluie (+ warm-up)
    par voiture × circuit, rappel au chargement de la séance.
  - **S5 — Partage communautaire des tables de crans / bornes** (opt-in, serveur existant) : une voiture
    jamais conduite a ses bornes tout de suite. Jamais les valeurs d'un setup sans accord.
    (dynamique du véhicule + guides vidéo déjà intégrés), à valider en jeu voiture par voiture ;
    commencer par S1 (changements relatifs depuis le setup du pilote, moins risqués qu'un setup ex nihilo).
- 📋 **Prochaine étape** : arbitrage du mainteneur sur S1–S5 (recommandation : S1 puis S2, S3 ensuite).

### 2026-10-20 — Coach vocal : prompt radio et message optimisés

**Demande** : optimiser le prompt du Coach IA des questions posées en course (coach vocal, page Live).

- ✅ **Constat** : question placée *avant* 3 à 6 k caractères de données (un petit modèle suit mieux
  ce qu'il lit en dernier) ; l'IA pouvait redire « reçu » alors que l'app dit déjà « Reçu, je
  regarde » avant l'appel ; rien n'interdisait d'ajouter un point de course non demandé ; arrondis
  non précisés ; le bloc « Facts » se disait « seule source des chiffres », en contradiction avec
  le prompt radio (« chiffres des données jointes ») → réponses « je ne l'ai pas » pour une valeur
  présente dans le live (températures, pressions…).
- ✅ `lib/ai/prompts/radio.ts` (5 langues, 2,4-2,7 k → 3,0-3,3 k caractères) : 14 règles groupées
  (Format radio / Chiffres, dite prioritaire / Comportement / Vocabulaire LMU) ; ajouts : question
  fermée → oui ou non d'abord, répondre seulement à la question, pas d'accusé ni de formule de fin,
  arrondis radio (écart au dixième ; litres, tours, % entiers — compatibles avec `voiceGuard`),
  stand / garage / pause → ne pas parler comme en roulant ; exemple « Non, reste dehors… ».
- ✅ Message : `voiceUserMessage` — prompt radio : `# Live data` puis `# Driver's question (voice
  dictation…)` puis `radioReminder` (rappel court du format) puis `languageLock`. `ask.ts` met les
  faits calculés en dernier dans le contexte (juste avant la question). Prompt radio coupé ou prompt
  personnalisé (`usesRadioPrompt` faux) : ancien message et ancien ordre **à l'identique** (aucune
  perte, cf. réglage `aiVoiceRadioPrompt`).
- ✅ `lib/ai/facts.ts` : les faits « priment sur tout autre chiffre », les autres chiffres viennent
  des données live telles qu'écrites (s'applique aussi au mode sans prompt radio : correction).
- ✅ Tests : `coachvoice.suite.ts` (14 règles, rappel, `usesRadioPrompt`, ordre données → question,
  ancien message identique) ; `npm test` 6 511 OK, `tsc -b` OK, eslint OK sur les fichiers touchés.
  ⚠️ `npx eslint .` signale une erreur **antérieure** : `radio.suite.ts:565`, regex `/␈announce\(/`
  avec un caractère de contrôle (0x08) au lieu de `\b` → le contrôle « réponses au pilote par
  announceAnswer » passe toujours sans rien vérifier. Non corrigé ici (hors périmètre).
- ⏳ Non vérifié en roulant (aucun appel IA réel dans les tests).
- 📋 **Prochaine étape** : en course, poser 3 questions types (« je rentre ? », « l'essence ? »,
  « pourquoi je perds en S2 ? ») avec le modèle vocal habituel, vérifier la réponse en une phrase
  sans « reçu » ; corriger la regex de `radio.suite.ts:565`.

### 2026-10-20 — Onglet « Coach » (IA + guide vidéo), gel à l'ouverture, temps cliquables

**Demandes successives** : partie Coach IA « brouillonne » → pleine largeur, en-tête orange comme
les autres cartes, zone de saisie plus grande ; guide vidéo dans un onglet → finalement **un seul
onglet « Coach »** moitié IA / moitié vidéo ; miniature moins grosse + message si pas de vidéo ;
« je dois patienter pour taper » ; badges jaunes illisibles ; temps cités cliquables.

- ✅ `CoachPanel` (AICoachPanel.tsx, partagé post-course / télémétrie / live) : `Card` +
  `TableTitle` (pastille fournisseur · modèle → Config › Coach) ; tuiles d'analyse décrites
  (`coach.quickDesc/fullDesc`) ; zone de question `textarea` 3 lignes (Entrée envoie, Maj+Entrée
  à la ligne, `coach.askHint`) ; bandeau « Voir l'analyse » ; pied : données envoyées. Prop
  `showVideoGuide` (faux sur SessionDetail, vrai ailleurs : pas de perte du lien vidéo).
- ✅ `SessionDetail` : onglet `coach` libellé « Coach » (`sessionDetail.tabCoachAll`), grille
  `xl:grid-cols-2` Coach IA + `VideoGuideCard` (vignette 300 px via i.ytimg.com — CSP sans
  `frame-src` externe, pas de lecteur intégré ; sans guide : message + recherche YouTube).
  `getVideoGuide` renvoie aussi `channel`.
- ✅ **Gel** : 7 commandes Tauri appelées à l'ouverture étaient `fn` synchrones → exécutées sur
  le fil principal (fenêtre figée). Passées en `async fn` : `get_records_overview`,
  `get_record_progression`, `get_telemetry_meta`, `list_telemetry_files`,
  `get_telemetry_channels`, `track_outline`, `get_setups_for_session` (`get_setup_content`
  laissée sync : appelée en interne). Verrou `sendingRef` contre l'empilement d'une question
  pendant la préparation du contexte.
- ✅ **Temps cliquables** : `lib/ai/lapLinks.ts` (temps formaté → session ; ambigu = pas de
  lien) rempli par `buildDriverHistoryText` (historique du combo + records du circuit) ;
  `CoachMarkdown` rend les temps en `Link` `/sessions/:id`. Fil gardé par `resetKey`
  (`threadCache`, durée de vie de l'app) pour retrouver la conversation au retour.
- ✅ Badges clair/sombre : `TIER_COLORS` et `ComparableBadge` → texte `-700` en clair, `-300`
  en sombre.
- ✅ tsc OK, 6495 tests OK. Vérifié dans l'app : carte Coach pleine largeur + onglet vidéo.
  ⏳ Non revus à l'écran (PC verrouillé) : gel corrigé, carte « pas de vidéo », liens de temps.
- 📋 **Prochaine étape** : l'utilisateur teste l'onglet Coach (frappe immédiate, clic sur un
  temps cité) ; étendre les liens au digest de records du coach live si utile.

### 2026-10-20 — Coach IA post-course : « aucune donnée Mercedes » malgré 28 sessions à Spa

**Symptôme** : session BMW M4 à Spa, question « je fais mieux en BMW qu'en Mercedes à Spa ? » →
« aucune donnée Mercedes dans ton historique ».
**Cause** : `buildDriverHistoryText` ne joignait que l'historique du combo **exact** (circuit +
voiture de la session). Le digest de tous les records n'existe que côté live/vocal, et seulement
si `isHistoricalQuestion` matche — or « mieux », « plus vite », « compar… » n'y étaient pas
(et l'italien manquait entièrement).

- ✅ `driver-history-context.ts` : nouvelle section `trackOtherCarsText` (records du circuit,
  toutes voitures, via `records.getOverview()`, voiture de la session marquée) jointe à
  l'historique post-course ; omise si seule la voiture courante a roulé là.
- ✅ `records-context.ts` : mots-clés de comparaison FR/EN/ES/DE + IT ajoutés.
- ✅ Tests `ai.history` (feedback.suite) : 6488 OK, tsc OK.
- 📋 **Prochaine étape** : l'utilisateur relance la question sur la session BMW de Spa.

### 2026-10-20 — Sélecteur de modèle IA : un seul champ (flèche = liste, nom = recherche/édition)

- ✅ `AiModelPicker` : fin du double mode `Select` / saisie manuelle. `Combobox` en mode `toggle`
  (flèche → liste complète, modèle actuel coché) ; clic sur le nom → texte sélectionné, la
  frappe filtre. Brouillon local : l'id n'est enregistré qu'au choix, à Entrée ou au blur (avant,
  chaque frappe écrivait la config) ; Échap annule ; champ vidé → modèle conservé.
- ✅ `use-anchored-panel` : largeur `min-trigger` (largeur du contenu ≥ champ, recalée à gauche
  si débordement) → ids OpenRouter lisibles en entier.
- ✅ Combobox : Entrée retient la suggestion **identique** au texte tapé (pas `…:free` à la place
  de `…`). Clé i18n `aiModelManual` retirée (5 langues).
- ✅ Vérifié sur une page de test isolée (liste, choix, recherche, Échap, id libre + Entrée),
  supprimée ensuite. tsc + 6481 tests OK.
- 📋 **Prochaine étape** : l'utilisateur essaie le champ dans l'app (Config › Coach IA et IA des
  questions en course).

### 2026-10-20 — OpenRouter : raisonnement de Qwen 3.5 affiché à la place de la réponse

**Symptôme** : « Tester l'IA » avec `qwen/qwen3.5-35b-a3b` via OpenRouter affichait un long
brouillon anglais (« Final Polish (checking constraints)… ») au lieu du mot radio.
**Cause** : certains hébergeurs écrivent la réflexion DANS `content`, sans `<think>` ouvrant ;
seul un `</think>` final la délimite. Budget court (300 + 1024) épuisé avant ce `</think>` →
`stripThinking` n'avait rien à couper.

- ✅ `openai-compat.ts` : option `quickNoReasoning` (OpenRouter seulement) → appels
  **non-streaming** (test, question vocale, aiguillage, banque de phrases) envoyés avec
  `reasoning: { effort: "none" }`. Streaming (analyse, conversation) inchangé.
- ✅ Repli : nouveau hook facultatif `AIProvider.fallbackBody` ; `chat()` relance une fois sans
  `reasoning` sur HTTP 400 (modèles à raisonnement obligatoire, qui refusent `effort: "none"`).
- ✅ Tests `ai.thinking` (feedback.suite) : corps OpenRouter court/streaming + repli. 6481 OK, tsc OK.
- ⏳ Pas de vérif réelle contre OpenRouter (pas de clé côté assistant).
- 📋 **Prochaine étape** : l'utilisateur relance « Tester l'IA » avec Qwen 3.5 ; si un modèle à
  raisonnement obligatoire fuit encore, envisager un budget plus large pour ce test.

### 2026-10-19 — ielle, 6ᵉ passe REA : comment sont faites les parties graphiques (aucun code modifié)

Lecture statique seulement (build du 2026-09-22, cible jamais lancée). Outillage hors dépôt
dans `C:\tmp\tm_rea` (scripts maison de lecture du PYZ et du bundle .NET). Idées seulement.

- ✅ **Méthode** : REA `analyze_javascript_application` sur `_internal/studio/web` (8 JS, 3 HTML ;
  le JS en ligne d'`index.html` n'est pas couvert par REA → lu directement) ; chaînes des
  modules Python extraites du `PYZ` ; `<app>Capture.dll` sortie du bundle .NET puis REA
  `inspect_managed_artifact` + `inspect_managed_members` (59 types, 314 chaînes).
- ✅ **Six technos de rendu distinctes** :
  1. **Studio = pywebview + WebView2** (`app_web`) : fenêtre `frameless` + `easy_drag`,
     barre de titre et boutons ─ ▢ ✕ dessinés en HTML/SVG, DPI par moniteur, pages servies par
     un petit serveur HTTP local (`ThreadingHTTPServer`, repli de port), pont `js_api` +
     `evaluate_js`, garde au démarrage si le runtime WebView2 est absent ou abîmé.
  2. **Graphes du Studio = SVG fait main** : ni canvas ni bibliothèque. Petits tracés en chaînes
     HTML (`innerHTML`), graphes de carrière construits nœud par nœud (`createElementNS`).
     Détails : zone de clic invisible de 11 px sur chaque point, `<title>` d'infobulle sur la
     zone (pas sur le `<svg>`), chevron « hors échelle » pour les valeurs coupées, rendu
     relancé au redimensionnement.
  3. **Régie tablette** (`regie.html`) : SVG + `fetch('/api/…')`. Carte = tracé tiré de la
     télémétrie (x/z, **axe X inversé** car le repère du jeu est gaucher), voitures placées en
     mètres parcourus ; repli `getPointAtLength` sur une forme type quand le tracé manque.
     `spark()` = mini-courbe avec aire à 12 %, ligne de seuil pointillée et projection.
  4. **Overlay en jeu = tkinter `Canvas`** (`overlay`) : `overrideredirect` + `topmost` +
     `transparentcolor` (couleur clé), opacité à la molette, sauvegardée. **Désactivé** depuis
     les retours bêta du 15/07/2026.
  5. **Visualiseur 3D de livrées = Three.js** (GLB, `OrbitControls`, `RoomEnvironment`/PMREM) :
     `customskin.tga` = couleur ; `customskin_region.tga` classé en 5 zones → cartes de
     metalness/roughness, 6 vues, export PNG ; ne prétend pas reproduire le shader du jeu.
  6. **Images et vidéos** : PIL pour la fiche « carrière » partageable et les calques des clips
     (`moments_rendu`) ; `<app>Capture.exe` (.NET 8) = **Windows.Graphics.Capture** sur la
     fenêtre du jeu (D3D11, bordure jaune retirée), anneau de segments MP4 (défauts lus :
     `--gardees 60`, `--secondes 20`, 1920×1080 à 20 000 kbit/s), son du jeu seul (loopback WASAPI par processus),
     montage 16:9 + 9:16 recadré, calque PNG + logo, vignette JPG ; pause si la VRAM manque
     (`garde_vram`, relevés `nvidia-smi`).
- ✅ **Charte** : fond `#121212`, rouge `#D84A26`, vert `#34D399`, couleurs par classe ;
  polices Space Grotesk (UI) + JetBrains Mono (données) ; fond = halos radiaux + grille 48 px.
  Images des circuits = PNG livrés (déjà écartés : tracés réels, pas ceux du jeu).
- ✅ **Tri « utile pour nous ? »** (comparé à notre code) :
  - 🟢 **Graphe des tours** (`LapChartModal.tsx`) : l'échelle Y va jusqu'à 2,5 × le meilleur
    tour, donc un tour au stand écrase les tours de course. Idée : échelle calée sur les tours de
    course, tours lents **épinglés en bas avec un chevron** « hors échelle » + infobulle.
  - 🟢 **Carte sans tracé** (`regie.html` → `mapSvg` affiche « aucun » sous 8 points ;
    `TrackMapWidget`) : au 1er tour sur un circuit, placer les voitures sur une forme type
    au **% du tour** (distance ÷ longueur) — positions relatives justes en attendant le tracé.
  - 🟡 **Mini-courbes de la Régie** : ligne de seuil pointillée + projection sur les tours à venir
    (ex. carburant).
  - ⚪ Déjà couverts ou moins bons chez eux : fenêtre (Tauri), graphes (recharts/uPlot), overlay
    (le leur est en tkinter et désactivé), carte de partage (`wrappedCard.ts`, portrait inclus),
    WebView2 (installeur `embedBootstrapper`), DPI.
  - 🔴 Gros chantiers, à décider à part : clips vidéo des temps forts (capture Windows + anneau
    MP4 + garde VRAM) ; visualiseur 3D de livrées (Three.js déjà présent via `Track3D`).
- 📋 **Prochaine étape** : aucune implémentation demandée ; l'utilisateur choisira parmi les 🟢.

### 2026-10-19 — Voix IA : toutes les phrases fixes préparées, réponses au pilote en voix IA ; boutons volant/manette visibles

- Retour utilisateur : « Attends, je vérifie et je te redis » sortait en Piper. Cause : l'accusé
  (`ask.ts`) et les réponses aux boutons/commandes (`useRadioAudio`, `useSpotter`, `useVoiceNotes`)
  passaient par `announce` (= alerte : voix IA seulement depuis le cache, jamais avec « alertes en
  voix locale »). Désormais `announceAnswer` ; un test interdit `announce(` dans ces fichiers.
- Audit de « Préparer la voix » : ~60 phrases fixes manquaient (réponses `sp*`, débrief, `note*`,
  garde-fous `coach.guard*`, `voiceUnsure`, `voiceNoAi`, `voiceNotConfigured`). La préparation lit
  maintenant **tout** le bundle `live` (`spokenFixedKeys` : `v*`/`sp*`/`note*` sans variable) en plus
  des listes ; tests : toute phrase fixe préparée, toute clé `coach.voice*/guard*` dite à la radio
  dans les réponses préparées. Crevaison / roue arrachée nommées : rendues pour les 4 roues.
- Reste hors préparation : les gabarits à variable (noms, virages… ; les nombres passent par les
  segments) et le texte libre du Coach IA.
- Config › Raccourcis sans parler : bloc « Boutons du volant ou de la manette » (titré, encadré)
  remonté sous les raccourcis clavier ; il existait déjà (`WheelActionsRows`, winmm + HID).
- **Prochaine étape** : relancer « Préparer la voix » dans l'app et vérifier en roulant que
  l'accusé et les réponses sortent en voix IA ; commit sur main si l'utilisateur le demande.

### 2026-10-19 — Dictée Parakeet intégrée, alerte de blocage plus stricte, roue nommée, nombres 70-99

- **Parakeet** (suite du banc ci-dessous) : `stt_parakeet.rs` (sherpa-onnx 1.13.8, feature `shared`,
  `SHERPA_ONNX_LIB_DIR` dans `src-tauri/.cargo/config.toml`, DLL via `scripts/fetch-sherpa.ps1`,
  copiées par `build.rs`, bundlées à la racine). Modèle 640 Mo téléchargé à la demande (`assets.rs`,
  kind `asr`, SHA-256). `recognize_free_samples_conf` passe par Parakeet s'il est choisi et installé,
  sinon Vosk (repli aussi en cas d'erreur). Réglage `stt_free_engine` (défaut `parakeet`, `vosk` = avant).
  Vosk garde la grammaire des commandes. Section « Reconnaissance vocale » remontée en tête du bloc
  radio (Config › Audio / Voix), ouverte par défaut, avec le choix du moteur (`DictationEngine`).
- CI (`ci.yml`, `release.yml`) : étape `fetch-sherpa.ps1` + cache. Docs : MAINTENANCE §4.4 bis,
  RELEASE, README.
- Routeur : ponctuation de Parakeet neutralisée (`85 %` → « 85 pour cent », points, deux-points) ;
  nombres FR 70-99 et 17-19 (« quatre-vingt-treize » donnait « 4 33 », défaut déjà présent avec Vosk),
  70/80/90 ajoutés en EN/ES/DE/IT.
- **Blocage / plat** (retour utilisateur : l'alerte parlait à chaque freinage appuyé) : profils
  `LockAlertMode` dans `tyreEvents.ts`. « strict » (défaut) : glissement < −0,95 tenu 1 s au-dessus
  de 100 km/h, 5 min par roue, 90 s toutes roues (une annonce par freinage). « sensible » = valeurs
  d'avant (−0,85 / 0,6 s / 80 km/h / 60 s par roue). Réglage `lock_alert_mode`, sous les familles
  d'annonces (Config › Audio / Voix).
- **Crevaison / roue arrachée** : roue nommée quand une seule est touchée (`vPunctureWheel`,
  `vWheelDetachedWheel`, 5 langues) ; sinon phrase générale. Les 4 versions de la crevaison sont
  préchauffées (Piper). Non préparées pour la voix en ligne (gabarits à variable).
- Tests : 6352 OK. Test Rust ignoré `parakeet_transcribes_a_bench_phrase` OK en local.
- **Prochaine étape** : vérifier dans l'app (téléchargement de Parakeet depuis la Config, question
  à la voix, réglage de l'alerte de blocage en roulant), puis commit sur main si l'utilisateur le demande.

### 2026-10-20 — Régie : plusieurs tablettes nommées, un écran par tablette ; pastilles compactes

**Demande** : « afficher des écrans différents quand plusieurs écrans sont connectés, pouvoir
les nommer, sur la tablette ou dans l'outil » ; « les pastilles [Écrans affichés] sont grosses ».

- ✅ **Tablette** : identifiant stable `regie_dev` (`t` + 16 hex, `crypto.getRandomValues`,
  gardé sur l'appareil), nom `regie_name` (réglage « Nom de cet appareil », 40 car. max,
  affiché en tête de la barre du haut) ; envoyés avec la trame principale
  (`/api/live?dev=…&name=…&scr=<écran affiché>&nrev=<dernier renommage appliqué>`).
- ✅ **Serveur** (`regie.rs`) : `DEVICES` (nom, écran, IP, dernière trame ; oubli après
  10 min) et `CMDS` par appareil (écran, nom, horodatés) ; `query_param` (décodage `%XX`,
  `+`), `valid_device_id` (8-64 `[A-Za-z0-9-]`), `clean_device_name` (sans contrôle,
  40 car.) ; `regie_push_screen(screen, device?)` (une tablette ou toutes ; la plus récente
  des deux consignes s'applique), `regie_rename_device` ; un renommage depuis l'app prime
  sur le nom envoyé par la tablette tant qu'elle ne l'a pas appliqué (`nrev`) ;
  `RegieStatus.devices`. `ui_name` dans `/api/live`. Tests 13/13 (dont décodage, écran par
  appareil, renommage).
- ✅ **App** (Configuration › Régie tablette) : « Toutes les tablettes » + une ligne par
  tablette (point en ligne / hors ligne > 10 s, nom modifiable — validé à la sortie du
  champ ou Entrée —, écran affiché, choix d'écran + « Afficher »). 5 langues.
- ✅ **Pastilles** « Écrans affichés » : grille de petits boutons (38 px, coin 9 px, coche
  ✓ si actif) au lieu de grosses pilules.
- ✅ Vérifié : faux serveur (paramètres envoyés, renommage depuis « l'app » appliqué une fois,
  accents) ; `tsc`, `eslint` ✅.

### 2026-10-20 — Régie tablette : delta, secteurs, témoins réglables, daltoniens, OLED, rail, QR, écran imposé

**Demande** : « fais tout sauf le point 8 » (liste des idées restantes ; le point 8 = mode
HTTPS de la régie, écarté).

- ✅ **Barre de delta** (écran Rapport) : `player.lap_delta` (négatif = plus rapide, même
  lecture que le widget Delta), ±2 s, vert à gauche / rouge à droite + valeur ; dans la trame
  rapide `/api/inputs` (`lap_delta`) ; place réservée (`visibility`) pour ne pas décaler la
  mise en page quand il n'y a pas encore de meilleur tour.
- ✅ **Secteurs** : `secCls` — violet `is_class_best_sN`, et pour le joueur seulement (ses
  meilleurs secteurs `player.best_sectors` sont connus) vert = égal à son meilleur, jaune =
  plus lent. Duel (ligne du joueur) et Ingénieur (case Dernier / Meilleur, ligne S1 S2 S3).
- ✅ **Témoins réglables** : allumage dès 75 / 80 / 85 / 90 % du régime max (plein à 97 %),
  remplissage gauche → droite ou bords → centre (couleurs selon la distance au bord).
- ✅ **Daltoniens** (`html.cb`, palette Okabe-Ito) : `--ok` bleu, `--bad` vermillon, orange,
  embrayage rose ; témoins bleu / orange / vermillon, passage en rose ; pneus bleu ciel /
  vert-bleu / orange / vermillon. Drapeaux inchangés (couleurs officielles).
- ✅ **Noir intégral (OLED)** (`html.oled`) : thème sombre imposé sur la tablette, fond
  `#000` ; le drapeau garde sa couleur sur l'écran Rapport (bogue trouvé et corrigé).
- ✅ **Rail** sur téléphone couché (largeur ≥ 761 px, hauteur ≤ 520 px) : onglets en colonne
  à gauche, icônes seules avec pastille.
- ✅ **QR code** : `login_url` = adresse + `#code=…` (fragment, jamais envoyé au serveur) ;
  la page se connecte avec ce code puis l'efface de l'adresse (`history.replaceState`).
  L'adresse affichée dans l'app reste sans code.
- ✅ **Écran imposé depuis l'app** : `regie_push_screen` (écran validé contre `SCREENS`,
  horodatage ms = numéro d'envoi), `ui_push` dans `/api/live` ; la tablette l'applique une
  fois par envoi (`localStorage` `regie_push`), réactive l'écran s'il était masqué, puis
  reste libre. Configuration › Régie tablette : liste des 10 écrans + « Afficher »
  (5 langues) ; note des gabarits mise à jour (10 écrans, QR direct).
- ✅ Tests : `cargo test --lib regie` 11/11 (QR, écran imposé, delta dans la trame rapide) ;
  `tsc`, `eslint` ✅ ; navigateur (faux serveur) : connexion par QR, delta, secteurs,
  témoins bords → centre, daltoniens + OLED, rail, écran imposé (puis libre) ; audit
  10 écrans × 4 formats sans débordement.

### 2026-10-20 — Voix neuronales : boutons « Tester » alignés

**Demande** : « il faut que Tester soient tous alignés » (liste des voix neuronales : les
boutons des locuteurs UPMC étaient décalés à droite, faute de colonne « Installé »).

- ✅ `VoiceDownloads.tsx` : la liste devient une grille à trois colonnes
  (`minmax(0,1fr) | auto | auto` = nom | Tester | état). Ligne d'un pack à plusieurs voix :
  cellule Tester vide ; locuteurs (`PickRow`) : nom en retrait avec le filet, Tester dans la
  colonne commune, état vide. `tsc`, `eslint` ✅.
- ⚠️ Vue dans l'app seulement en partie : l'utilisateur naviguait dans l'app en même temps,
  vérification à l'écran arrêtée pour ne pas le gêner.

### 2026-10-20 — Configuration : sections repliables (onglet Voix) et état retenu

**Demande** : « il faut pouvoir réduire les sections » (capture de Configuration › Audio /
Voix › Voix).

- ✅ `CollapsibleSection` (`ConfigV2.tsx`) : `id` → état ouvert / replié **retenu sur le PC**
  (`localStorage`, clé `lmu-config-sections`) ; `defaultOpen` tant que l'utilisateur n'a rien
  choisi ; `action` = bouton à droite du titre (hors du bouton de repli). Les 15 sections
  existantes ont un `id`. Décision : l'état replié d'un bloc de réglages est une préférence
  d'affichage, retenue d'une session de l'app à l'autre (≠ « Mémoire des filtres », remis à
  zéro au redémarrage).
- ✅ Onglet Voix : trois sections repliables, **ouvertes par défaut** (rien de caché par
  rapport à avant) : Voix locale (sur ton PC), Voix IA en ligne (bouton « Comment ça
  marche ? » dans l'en-tête), Son et effet radio.
- ✅ `tsc`, `eslint` ✅ ; vérifié dans l'app de dev (repli de « Voix locale », aller-retour
  vers Préférences : reste replié).

### 2026-10-20 — Régie tablette : drapeaux par-dessus l'écran Rapport

**Demande** : « il faut afficher les drapeaux par-dessus les rapports ».

- ✅ Écran Rapport : le drapeau en cours (même logique que l'écran Drapeaux, `flagInfo` sur
  la trame principale) colore tout le fond du tableau de bord (`fy` hachuré : jaune, FCY,
  voiture de sécurité ; `fb` bleu ; `fr` rouge ; `chk` damier) avec son nom en pastille
  au-dessus du rapport ; vert / aucun drapeau = affichage normal. Rapport, régime, vitesse et
  témoins restent lisibles (couleurs inversées, ombre sur le damier). Réglage « Drapeaux sur
  l'écran Rapport » (activé) pour revenir à l'ancien affichage. Vérifié sur le faux serveur
  (aucun → voiture de sécurité → bleu).

### 2026-10-19 — Régie tablette : police Barlow Condensed embarquée

**Accord du mainteneur** pour télécharger Barlow Condensed (point ⏳ de l'entrée précédente).

- ✅ Source officielle : API Google Fonts (sous-ensemble latin en woff2, graisses 500 / 600 /
  700, ~22 Ko chacune) ; licence `OFL.txt` du dépôt `google/fonts` (Copyright The Barlow
  Project Authors, SIL OFL 1.1). Fichiers vérifiés (signature `wOF2`) puis copiés dans
  `src-tauri/src/data/fonts/` avec `OFL-BarlowCondensed.txt`.
- ✅ `regie.rs` : routes publiques `/fonts/barlow-condensed-{500,600,700}.woff2`
  (`include_bytes!`, `font/woff2`), CSP `font-src 'self'` ; test de bout en bout étendu
  (9/9 ✅).
- ✅ `regie.html` : `@font-face` « LMU Num » (`font-display:block`), appliquée aux chiffres
  (`.mono`), libellés, onglets, pastilles, drapeaux ; noms hors tableaux en police système.
  Chiffres tabulaires vérifiés (1111 = 0000 = 8888 en largeur) ; tailles des grands chiffres
  relevées (chiffres ~20 % plus étroits). Audit 10 écrans × 6 formats : aucun débordement.

### 2026-10-19 — Régie tablette : refonte visuelle mobile

**Demande** : « optimise pour faire de sublimes pages mobiles ; cherche sur le net et SimHub ».

- ✅ **Veille SimHub** (modèles installés, `DashTemplates/*.djson` lus comme données, synthèse
  par script : résolution, écrans, polices, couleurs, types d'éléments ; rien de repris) :
  tableau « direction de course » bleu nuit (`#0A0C0F` / panneaux `#181D26` / texte secondaire
  `#5C6678`), **police mono pour les chiffres + sans-serif pour les libellés**, jauges
  linéaires ; tableaux de voiture LMU en 1280 × 720 fond noir, rapport ~20 % de la hauteur,
  couleurs sémantiques ; tableau Drapeaux = aplat plein écran, texte à 40-46 % de la hauteur.
- ✅ **Veille web** (agent, sources citées dans son rapport) : ISO 15008 / Android Automotive
  (tailles de caractères au coup d'œil), police humaniste plus lisible qu'une police « techno »
  (étude MIT/Monotype), violet = meilleur de la session / vert = meilleur personnel, témoins
  vert → orange → rouge puis clignotants, Material 3 Expressive (barre d'onglets, pastille
  56 × 32), barres en `transform`, flou de barre déconseillé sur mobile, Wake Lock
  impossible en HTTP (indication à l'utilisateur).
- ✅ **Appliqué** (`regie.html`, bloc « Finitions ») : police système + chiffres tabulaires
  partout (`.mono` = police système `tnum`), rayon 14 px, ombre légère en clair / liseré en
  sombre, barres pleines, onglets en pilule et pastille Material 3 sur téléphone, point
  « en direct » qui respire, transitions 240 ms `cubic-bezier(.2,0,0,1)` (réduites si demandé),
  pastilles de position, ligne du joueur en orange, **violet / vert** sur les tours (classement,
  relatif, duel, ingénieur) et secteurs violets (duel) depuis `is_class_best_*`, en-tête du
  classement collant (mode « selon l'écran »), jauges carburant (`fuel / fuel_capacity`) et
  énergie, drapeaux en aplats (`fy` hachuré, `fg`, `fb`, `fr`, `fn`, damier), témoins lumineux
  + rapport bleu au passage, fond `#05070d` de l'écran Rapport en sombre, barres des pédales
  et du régime en `scaleY/scaleX`, tracé avec bord, connexion en carte sur halo, feuille de
  réglages avec poignée, cibles 44 px, indication HTTP sous « Garder l'écran allumé ».
- ✅ Audit de non-régression (10 écrans × 6 formats) : remplissage 98-99 %, aucun débordement
  ni contenu coupé, aucune erreur JS ; `tsc`, `eslint` ✅.
- ⏳ **Police embarquée non faite** : Barlow Condensed (OFL, ~26 Ko en sous-ensemble latin)
  recommandée par la veille, mais elle demande un téléchargement → en attente de l'accord du
  mainteneur (CSP à compléter par `font-src data:`).
- 📋 **Prochaine étape** : avis du mainteneur sur une vraie tablette ; décider la police
  embarquée et une option couleurs daltoniens (bleu / orange).

### 2026-10-19 — Régie tablette : pages plein écran sans débordement + écran Rapport

**Retour mainteneur** : « les pages ne sont pas toutes responsives et ne remplissent pas bien
l'écran ou débordent » ; « il manque un écran avec les rapports » (rapports de boîte, en plein
écran).

- ✅ **Audit chiffré** (script dans le navigateur, 9 pages × 6 formats : 375 × 812, 360 × 640,
  812 × 375, 768 × 1024, 1024 × 768, 1366 × 1024) : avant, 25-64 % de la hauteur utilisée sur
  tablette (grands vides), 105-230 % sur téléphone (défilement), une carte Ingénieur qui
  débordait (grille `auto-fit` à 8 colonnes de 158 px).
- ✅ **Pages tableau de bord** (tout sauf Classement, qui reste une liste) : `main.fit` +
  `.page` à **hauteur définie** (sinon les `fr` se dimensionnent sur le contenu et une case
  trop remplie fait grossir toutes les autres) ; disposition selon la forme de la zone
  (`data-shape` port / land / wide) ; **chaque case est un conteneur** (`container-type:size`),
  tailles en `cqmin/cqh/cqw` × `--z` (taille du texte) × `--fk` ; repli en rem sans container
  queries. `fitPage()` : case qui dépasse → texte réduit par paliers de 8 % jusqu'à 62 %, puis
  défilement (`main.grow`) plutôt que de couper. Cartes (Carte, TV) dessinées à la taille
  mesurée de leur case. Relatif : nombre de voitures selon la hauteur. Pneus : blocs de
  température étirés sur la hauteur.
- ✅ **Écran Rapport** (`gear`) : rapport engagé sur toute la case, 15 témoins (vert / orange /
  rouge de 80 % à 97 % du régime max de la voiture, bleus clignotants au-delà ; bleus fixes +
  « LIMITEUR » au limiteur), vitesse, régime. Flux rapide `/api/inputs` partagé avec Pédales
  (`FAST`). Masquable comme les autres.
- ✅ Après : **98-99 % de remplissage, aucun débordement ni contenu rogné** sur les 6 formats
  pour les 9 pages tableau de bord ; seule réduction : Drapeaux en téléphone couché (84 %).
  Corrigé en route : trace des pédales dimensionnée par son ratio, noms des leaders TV sur
  3 lignes, classe `rpm` en collision avec la barre de régime.
- ✅ `tsc`, `eslint` ✅ ; app lancée en dev (`npm run tauri:dev`) : compile et démarre.
  `regie.rs` inchangé dans ce lot.
- 📋 **Prochaine étape** : essai sur une vraie tablette / un vrai téléphone en roulant (écran
  Rapport : réactivité des témoins sur le Wi-Fi).

### 2026-10-19 — Régie tablette : écrans activables + Pédales, Drapeaux & stands, Pneus, Relatif

**Demande** : pouvoir activer / désactiver les écrans proposés ; ajouter des écrans
(télémétrie pédales, drapeaux avec les stands intégrés, etc.).

- ✅ **Écrans activables** (réglages de la tablette, `localStorage`, clé `off` = écrans masqués
  → un écran ajouté plus tard est visible par défaut) ; au moins un reste ; onglets, points et
  balayage ne parcourent que les écrans activés ; onglets défilants, en icônes sur tablette
  quand > 5 écrans (libellé sur l'onglet actif) pour garder circuit + temps restant.
- ✅ **Pédales** : barres embrayage / frein / accélérateur, rapport, vitesse, régime (couleur à
  90 / 97 %), volant, TC / ABS / répartition / carto, trace 10 s. Route **`/api/inputs`**
  (`inputs_frame` : télémétrie sans roues ni zones de dégâts + aides), interrogée toutes les
  66 ms seulement sur cet écran (mesuré : ~15 Hz), structure HTML posée une fois puis valeurs
  mises à jour en place. Répartition lue comme le widget Aides (fraction ou %).
- ✅ **Drapeaux & stands** : même logique que l'ingénieur (`flagFromPhase` : phase 6 FCY,
  7 arrêt, 8 fin ; `yellow_flag_state` > 0 et ≠ 6 jaune ; bleu = `player.flag` 6) + voiture de
  sécurité (`rules`) + damier ; état de neutralisation 1-7 (`frozenOrder.ts`) ; pénalités,
  limites de piste (`track_limits` / `_per_penalty`), dernier message du jeu (texte brut) ;
  stands : limiteur, vitesse des stands (m/s × 3,6), vitesse en voie (rouge au-delà), état de
  l'arrêt (`pit_state` 0-4), stands ouverts / fermés, arrêts, arrêt prévu, conso officielle,
  menu des stands (REST, lecture seule). **Drapeaux par secteur non affichés** : donnée LMU non
  fiable (`sectorFlags.ts`, désactivée dans toute l'app).
- ✅ **Pneus & freins** : 4 roues en disposition voiture, températures gauche / centre / droite
  (seuils de la page Live), carcasse, pression, gomme restante, frein, plaquettes, crevaison.
- ✅ **Relatif** : même calcul que le widget Relative (retard au leader − le mien), 5 voitures
  de chaque côté.
- ✅ Vérifié sur le faux serveur (375 × 812, 812 × 375, 1024 × 768) : 4 écrans, choix des
  écrans et garde « au moins un », ~15 Hz sur Pédales. Corrigé en route : barres trop hautes
  sur téléphone, en-tête masqué par 9 onglets sur tablette, libellés des pédales serrés.
- ⚠️ `cargo test` impossible dans le dossier principal : `stt_parakeet.rs` (chantier de
  reconnaissance vocale en cours dans une autre session) ne compile pas. Tests de la régie
  passés sur une copie propre de `HEAD` + fichiers de la régie (`C:\tmp\regie-check`).
- 📋 **Prochaine étape** : essai en piste de Pédales (fluidité sur Wi-Fi) et Drapeaux (FCY,
  voiture de sécurité, drapeau bleu, menu des stands) — ajouté à `VALIDATION-EN-JEU.md` § 2.

### 2026-10-19 — Régie tablette : thème de l'app, mention du logiciel, plein écran sans menus

**Retour mainteneur** : écran d'accueil (connexion) au même thème que l'app en cours, avec une
mention du logiciel ; pas de barre de menu en plein écran ; réglages peu lisibles sur
téléphone couché.

- ✅ Thème : `regie_set_theme` (Rust, `AtomicBool`, clair par défaut) appelé par
  `useTheme` (`stores/theme.ts`) à chaque changement ; injecté dans la page (`data-theme`,
  écran de connexion compris) et renvoyé dans `/api/live` (`ui_theme`) → suivi en direct.
  Palette de l'app (`index.css`) : fond `#f4f5f8` / `#0b101f`, orange `#D93B00` (texte
  `#e06a3e` en sombre) ; pastille joueur de la carte restée `#FFB400` comme la page Live.
- ✅ Connexion : logo de l'app + « LMU Stats Viewer » + « Régie » ; petit logo dans l'en-tête.
- ✅ Plein écran (ou ouverture depuis l'écran d'accueil) : menus masqués (`html.bare`), un
  toucher sur le contenu les affiche 4 s, message d'aide la première fois ; réglage
  « Masquer les menus en plein écran » (activé) pour garder l'ancien affichage.
- ✅ Réglages en paysage (hauteur ≤ 520 px) : deux colonnes, boutons côte à côte, 230 px de
  haut sur 375 — plus de défilement.
- ✅ Vérifié (faux serveur, bascule de thème) : connexion claire, passage en sombre en direct,
  réglages 812 × 375, plein écran simulé (le volet refuse le vrai plein écran) : menus cachés,
  toucher → visibles → masqués après 4 s. `cargo test regie` 8/8, `tsc`, `eslint`, `npm test`
  6 268 ✅.
- 📋 **Prochaine étape** : essai sur un vrai téléphone (plein écran Android, écran d'accueil
  iOS) avec `VALIDATION-EN-JEU.md` § 2.

### 2026-10-19 — Régie tablette optimisée pour téléphone et tablette

**Demande** : « optimiser la régie tablette pour smartphone / tablettes, regarde ce que fait
SimHub avec REA ». Veille (installation locale, `Web/` du client tablette, lu comme donnée) :
écran gardé allumé (Wake Lock, sinon vidéo muette en boucle — seul moyen en HTTP simple),
orientation bloquée en plein écran, écran « déconnecté » + reconnexion automatique, commandes
masquées, méta et icônes d'écran d'accueil. Rien de leur code repris.

- ✅ `regie.rs` : routes publiques `/manifest.webmanifest` (`display: fullscreen`) et
  `/icon.png` (icône iOS 180 px) ; CSP de la page + `media-src data:` et `manifest-src 'self'`.
  Test de bout en bout étendu (manifeste, icône, CSP) : 8/8 ✅.
- ✅ `regie.html` réécrite (mêmes 5 gabarits, mêmes calculs) : grille en-tête / onglets /
  actions, seul le contenu défile, `100dvh`, zones sûres (`env(safe-area-inset-*)`) ;
  téléphone en hauteur (≤ 760 px) → onglets en bas avec icônes ; couché (hauteur ≤ 520 px) →
  une barre fine ; tablette portrait → titre masqué au profit du circuit / temps restant.
  Classement « selon l'écran » (colonnes retirées par largeur, classe courte `LMP2`) ou
  « Toutes » (ancien tableau). Tailles en `rem` × `--z` (réglage 80-160 %).
- ✅ Écran allumé : `navigator.wakeLock` en contexte sûr, sinon vidéo H.264 noire 16 × 16 de
  848 octets en `data:` (générée par ffmpeg, plein écran, opacité 0, hors clic).
  Orientation : `screen.orientation.lock(type courant)` après le plein écran. Réglages
  (bouton en haut à droite, `localStorage`) : texte, écran allumé, orientation, colonnes,
  déconnexion.
- ✅ Robustesse : une requête à la fois, délai 4 s (AbortController), pause onglet caché,
  bandeau « Connexion perdue — nouvelle tentative… » + contenu grisé, défilements conservés
  au rafraîchissement, rendu différé pendant un geste, balayage ignoré dans un tableau qui
  défile en largeur, flèches du clavier. Jeton en `localStorage` (valable jusqu'à l'arrêt de
  la régie), connexion au 6ᵉ chiffre, astuce iPhone (pas de plein écran pour une page).
- ✅ Vérifié dans le navigateur intégré sur un faux serveur hors dépôt (`C:\tmp\regie-mock`,
  config `regie-mock` de `.claude/launch.json`, non commitée) : 375 × 812, 812 × 375, 768 ×
  1024, 1024 × 768 ; 5 onglets, réglages, coupure / reprise, balayage, vidéo lue sous la CSP.
  Deux défauts trouvés et corrigés en route (taille du texte écrasée par `font` sur `html`,
  balayage bloqué pendant l'animation).
- ⚠️ Non vérifié sur un vrai appareil : maintien de l'écran par la vidéo (Chrome Android
  exige une vidéo « visible », d'où la vidéo plein écran à opacité 0), verrouillage
  d'orientation, ajout à l'écran d'accueil iOS. Ajouté à `VALIDATION-EN-JEU.md` § 2.
- 📋 **Prochaine étape** : dérouler `VALIDATION-EN-JEU.md` § 2 sur un téléphone Android et un
  iPad ; si la vidéo ne suffit pas sous Android, passer la régie en HTTPS local (certificat
  auto-signé) pour l'API Wake Lock.

### 2026-10-19 — Banc de reconnaissance vocale : Vosk, Parakeet, Whisper (aucun code de l'app modifié)

**Demande** : « analyse tout ça et dis-moi si on change » (moteur de dictée libre), premier tri
sur voix de synthèse, liste à enregistrer le soir. Compte rendu complet : `stt-eval/README.md`.

- ✅ Banc : `scripts/stt-eval/` (corpus de 40 phrases avec mots-clés, synthèse Piper 3 voix ×
  propre / bruit 10 dB / 5 dB, mesure par moteur dans son propre processus, outil
  d'enregistrement `record.py`) ; audio ignoré par git (`stt-eval/wav/`) ; bibliothèques et
  modèles hors dépôt (`%LOCALAPPDATA%\stt-eval`).
- ✅ Résultats (synthèse, 360 prises) : Parakeet v3 int8 = 17,5 % d'erreurs par mot, 51 % de
  phrases exactes, **303 ms** de délai médian, 0,24 s de CPU par seconde d'audio, 717 Mo de
  mémoire ; Vosk small = 22,2 %, 32 %, **1 712 ms**, 0,61, 125 Mo ; Whisper small + amorce de
  vocabulaire = 16,1 %, 57 %, 2 643 ms, 1,83, 298 Mo (meilleur sur les virages, 78 %, mais trop
  lourd en course).
- ✅ Constat à part : notre dictée Vosk est décodée en entier au relâchement (1,7 s ici) ; la
  décoder pendant l'appui réduirait ce délai sans changer de moteur.
- ❌ Mots favorisés pour Parakeet (sherpa-onnx) : inutilisables sans le vocabulaire BPE
  d'origine (dérivé de `tokens.txt` : sans effet, ou phrases cassées à poids fort).
- ✅ **Vraie voix** (40 phrases de l'utilisateur, micro Pimax) : Parakeet 12,1 % d'erreurs par
  mot, 62 % de phrases exactes, 87 % des mots-clés, 272 ms ; Vosk 17,8 %, 42 %, 83 %, 1 460 ms ;
  Whisper 12,5 %, 55 %, 84 %, 2 572 ms (avec amorce : 12,6 %, 3 147 ms). Seule commande ratée
  par Parakeet : « Répète. » seul.
- ⚠️ **Confiance Vosk inopérante** : 0,88 de moyenne sur les phrases réussies contre 0,85 sur
  les ratées, aucune prise sous 0,55 : le réglage `sttConfirmUnsure` (18/10) ne se déclenche
  presque jamais. À revoir avec le changement de moteur (Parakeet n'a pas de score).
- ✅ **Autres langues** (synthèse, 20 phrases traduites, `corpus_xx.json`, erreurs par caractère) :
  Parakeet ≥ Vosk partout — EN 3,5 % contre 10,4 %, ES 2,6 % contre 4,6 %, DE 6,5 % contre 13,0 %,
  IT 6,3 % contre 7,3 % — en 320 à 380 ms contre 580 à 1 260 ms ; aucune confusion de langue sur
  420 prises. Pas de vraie voix mesurée dans ces langues.
- ✅ **Décision recommandée** : Parakeet pour la dictée libre (modèle téléchargeable, Vosk en
  repli tant qu'il n'est pas installé), Vosk gardé pour la liste fermée des commandes.
- 📋 **Prochaine étape** : sur demande, étude puis intégration Rust (sherpa-onnx ou sa crate,
  onnxruntime à faire cohabiter avec celui de Piper 1.14, téléchargement du modèle de 641 Mo
  comme les voix, réglage pour revenir à Vosk), et décision sur `sttConfirmUnsure`.

### 2026-10-18 — Idées ㉟–㊿ réalisées : coach vocal fiabilisé, débrief calculé, variantes radio

« peut-on aussi ajouter des phrases ? ». Fait dans le dossier principal, sur `main`, sans commit :
la session de la fenêtre des nouveautés modifie en même temps les mêmes fichiers partagés
(`i18n/*.ts`, `changelog.ts`, `stores/app.ts`, `ConfigV2.tsx`, `testkit/run.ts`).

- ✅ **Coach vocal** (`lib/ai/prompts/radio.ts`, `lib/ai/voiceGuard.ts`, `lib/engineer/ask.ts`,
  `askRules.ts`, `lib/ai/coach.ts`) :
  - ㉟ prompt radio court et dédié, 5 langues (12 règles, exemples sans chiffre) ; un prompt
    personnalisé garde la main ; réglage `aiVoiceRadioPrompt` (off = prompt d'analyse) ;
  - ㊱ rappel de langue en toute fin du message (vocal, analyse et conversation, sur une copie :
    l'historique sauvegardé n'est pas touché) ;
  - ㊲ ㊻ contrôle de la réponse avant la radio : chiffre absent du contexte (égal ou arrondi
    toléré, entiers 0-3 tolérés), promesse ou action (5 langues), réglage dit fait, autre langue,
    accusé à vide (symptôme sans endroit → « entrée, milieu ou sortie ? ») ; réparation par
    phrases saines sinon repli à variantes ; texte écarté montré à l'écran ; réglage `aiVoiceGuard` ;
  - ㊳ relances bornées : après une relance, proposer deux lectures ; après deux, meilleure lecture ;
  - ㊵ fil radio joint (annonces de l'arbitre des 3 dernières minutes + derniers échanges) ;
  - ㊼ confiance Vosk (`set_words(true)`, moyenne des mots, `recognize_free_samples_conf`,
    champ `confidence` de `ptt_end_dual`) : sous 0,55 et ≥ 3 mots, on fait répéter au lieu
    d'interroger l'IA ; réglage `sttConfirmUnsure`. Notre dictée est Vosk, pas Whisper.
- ✅ **Virages** (`lib/ai/knowledge/corner-names.ts`) : ㊴ liste fermée par circuit (table officielle
  + noms du guide de freinage des tracés vérifiés), jointe au vocal ; sans liste, le prompt
  interdit tout nom ; ㊽ façons de dire (Monza, Le Mans, Spa, Imola), « Lesmo » seul = ambigu,
  nom déformé par clé phonétique ≥ 0,85 (« théâtre rouge » → Tertre Rouge). Lexique pneus et
  énergie virtuelle / litres dans le prompt radio (piloté par la présence de la section).
- ✅ **Débrief calculé** (`lib/debrief/compute.ts`, `recurring.ts`, `load.ts`,
  `components/SessionDebrief.tsx`, onglet « Débrief » de la page Session) : ㊷ résultat en classe,
  places depuis la grille (null sans grille), arrêts vs médiane des 3 premiers de la classe, perte
  par arrêt mesurée (bande 8-120 s), meilleur tour / classe / optimal, régularité, pertes par
  secteur, bascules de position **en classe** tour par tour (depuis `et` + chrono) avec leur cause,
  usure du dernier relais (≥ 8 tours), incidents, 7 familles de défaut fermées ; ㊸ défaut récurrent
  (≥ 5 courses, ≥ 3 fois, ≥ 30 %, tendance sur deux fenêtres de 5) ; débrief et défaut joints à
  l'analyse IA d'après-course.
- ✅ **Annonces** (`lib/engineer/debriefRadio.ts`, `trackRecall.ts`, `paceOutlook.ts`,
  `useRaceEngineer.ts`, `policy.ts`) : ㊶ ㊾ bilan au damier, résultat en première phrase, une fois,
  seulement si la course a été vue rouler, seul message permis après le damier ; ㊹ ㊾ mémoire du
  tracé (par `track_course` et classe, courses quittées ≥ 2 tours comprises) dite hors course au
  garage ; ㊿ tendance de rythme (dès le tour 8, ≥ 5 tours restants, ≥ 3 rivaux mesurés, médiane
  des 3 derniers tours, jamais de place promise, redite seulement si mieux et 8 tours plus tard) ;
  historique du tracé (record, dernière course, perte au stand et usure mesurées) joint au vocal.
  Réglages `debriefRadio`, `trackRecallRadio`, `paceOutlookRadio`. La stratégie garde sa propre
  perte au stand apprise (`pitLaneLossByCombo`) : l'historique n'y est pas branché.
- ✅ **Phrases** : 35 annonces passent à 3 formulations (5 langues, mêmes variables), 22 nouvelles
  phrases à variantes (bilan, mémoire, rythme) ajoutées au catalogue personnalisable.
- ✅ Vérifs : `tsc` OK, `cargo check` OK, eslint OK sur les fichiers touchés, `npm test`
  6 268 OK (nouvelle suite `coachvoice.suite.ts`). Changelog 1.0.10 (dev) : 5 entrées, 5 langues.
- ⏳ Non vérifié à l'écran : l'app Tauri n'était pas lancée (le navigateur seul n'affiche pas l'app).
- 📋 **Prochaine étape** : lancer `npm run tauri dev`, ouvrir une course dans Sessions › Débrief,
  tester une question vocale floue et une demande « préviens-moi » au coach IA, puis commiter
  (après le commit de la fenêtre des nouveautés, qui partage les mêmes fichiers).

### 2026-10-18 — Fenêtre « Mise à jour installée » (nouveautés après une mise à jour)

**Demande** : un affichage des nouveautés quand les gens mettent l'app à jour, sur le modèle

- ✅ **`components/WhatsNewModal.tsx`** : `WhatsNewHost` ouvre la fenêtre au premier
  lancement dont la version (`APP_VERSION`) dépasse la dernière vue ; ni pendant
  l'onboarding, ni en Live, ni pendant la visite guidée. L'invitation communautaire attend
  qu'elle soit fermée. Contenu tiré de `lib/changelog.ts` : titre et accroche de la version
  (nouveaux champs facultatifs `headline` / `intro`, 5 langues), nouveautés `featured`
  complétées par les premiers ajouts jusqu'à 5 items, le reste compté par type (« Et aussi :
  51 ajouts · 53 améliorations · 29 corrections »), lien vers le journal, lien Discord.
  Au plus 3 versions si le pilote en a sauté plusieurs.
- ✅ **Dernière version vue** : `last_seen_version` dans la config (`stores/app.ts`).
  Première installation : rien n'est montré, la version courante est retenue. Installation
  déjà configurée sans ce suivi : elle voit les nouveautés de la version installée. Retenue
  en mémoire avant l'écriture (pas de réouverture en boucle si l'écriture échoue).
- ✅ **Réglage** « Nouveautés après une mise à jour » (Configuration › Préférences, actif
  par défaut, `whats_new`). Coupé : la version est marquée vue en silence (le réactiver ne
  ressort pas l'historique). Bouton **« Aperçu »** sur la dernière carte et la carte de la
  version installée de la page Notes de version (revoir la fenêtre sans rien marquer).
- ✅ Logique pure dans `lib/whatsNew.ts`, présentation partagée dans `lib/changelogView.ts`
  (au passage : deux-points sans espace avant hors français, sur la page Notes de version
  aussi). Suite `whatsnew.suite.ts` (+ `__APP_VERSION__` défini dans le banc) : 4 938 tests OK.
  Vérifié à l'écran via une page d'essai temporaire (supprimée) : FR / EN / DE, ouverture
  automatique, fermeture, défilement d'une grosse version (1.0.10).
- ✅ 1.0.10 (en développement) : titre « L'ingénieur lit le jeu » + accroche (5 langues),
  entrée du changelog pour la fenêtre.
- ⏳ Pas vu dans l'app Tauri elle-même (l'app ne s'affiche pas hors Tauri).
- 📋 **Prochaine étape** : à chaque version publiée, écrire `headline` / `intro` et marquer
  2-4 items `featured` : c'est ce qui fait la fenêtre. Relire le titre proposé pour 1.0.10.

### 2026-10-18 — ielle 0.9.2 (build 283) : ce qui change pour l'IA, les phrases et le débrief (aucun code modifié)

`pack_278` → `pack_283` (158 fichiers modifiés, 32 nouveaux), cible jamais exécutée. Ne liste
que le nouveau par rapport à l'entrée de la 5ᵉ passe ci-dessous. Idées seulement.

- ✅ **IA : les promesses deviennent des outils.** Cinq outils s'ajoutent à la réponse avec
  outils : quantité de radio (plus / moins), voix (vitesse / volume), annonce à chaque tour
  (liste fermée de 8 sujets, **seulement ceux que le pilote nomme**), spotter, fichier de setup
  (enregistrer / charger). Le prompt dit « sans l'outil, ne promets jamais ». Nouveaux blocs :
  annonces déjà en place, setup en place (ce qui a été changé, pour ne plus répondre « je n'ai
  rien modifié »), position du pilote toujours fournie (distance, tiers, prochain freinage),
  plan d'arrêts unique (le relais ne contredit plus le plan) ; le mot « flotte » et la source
  des repères ne se disent jamais. **Seul le moteur parle setup** : toute prescription de
  réglage par l'IA est écartée et le moteur la redit lui-même.
- ✅ **Contrôles de sortie élargis** (`garde_invention_ia`, motifs « fait » et « accusé ») :
  action promise ou dite faite sur un objet de setup ou de stand (verbe × objet, une
  observation ou une question passent) → « je ne peux pas faire ça d'ici » en variantes ;
  « c'est fait » sur un réglage ; promesse de mémoire (« noté pour les prochaines fois »),
  de fonction en direct, de voix (« je ralentis ») ; spotter nié. **Accusé à vide** : un « Reçu. »
  servi à une question, une demande ou un problème (46 cas relevés, dont 26 sans réponse) est
  remplacé par une demande de précision, ou par « entrée, milieu ou sortie ? » pour un
  symptôme sans endroit. Un « Reçu. » à une demande d'alerte sans alerte armée devient
  « rien n'est posé : je surveille quoi ? ».
- ✅ **Transcription** : seuil de confiance du moteur distant (0,6, mode observation par
  défaut), jamais sous 3 mots → « je n'ai peut-être pas bien entendu » ; noms de virage dits
  par le pilote (alias « la parabolique », « Lesmo un ») et correspondance phonétique ≥ 0,85
  (« théâtre rouge » → Tertre Rouge), réservée aux phrases qui parlent déjà d'un virage.
- ✅ **Dossier du modèle maison** : « besoins avant collecte », seuls les champs qu'exige la
  demande sont lus (catalogue fermé de modes : acquittement, chrono, pneus, setup, virage,
  clarifier…) ; « aucun besoin », « besoin inconnu » et « besoin sans valeur » ne se confondent
  jamais.
- ✅ **Phrases et parole** : la phrase ne démarre que si sa durée estimée (débit, chiffres
  comptés triples) + latence + 1 s tient avant le prochain freinage appris, dans toutes les
  sessions, revérifié au moment de jouer, jetée après 60 s ; **une seule voix au stand**
  (`porte_box` : un ordre de rentrer en couvre d'autres de même cause, « reste dehors » après
  « tu peux rentrer » devient « pas ce tour », pas de contrordre pendant 75 s, un tour d'arrêt
  nommé tient 3 tours) ; limites de piste en 4 paliers de ton (< 40 %, ≥ 40 %, ≥ 75 %, et
  rythme de consommation trop rapide) ; « ça va ? » posé une fois ; 59 nouvelles familles de
  variantes (339 en tout) et une **anti-redite par tournure** (gabarit reconnu chiffres compris,
  écarté pendant 5 tours) ; modules `sens_*` (lecteurs de sens fermés : parole, voix, coupure,
  abonnement, spotter, stand, fichier setup) ; silence de l'entrée des stands à la fin du tour
  de sortie.
- ✅ **Débrief et mémoire** : au damier, la **première phrase porte le résultat** (la radio
  ne lisait que « damier ! » sur 727 arrivées de ~1 400), tirée de variantes, place absente →
  phrase sans place ; si le pilote a parlé en course, une question « bien compris ? » (10 s)
  précède le bilan ; la comparaison aux premiers ne cite plus sa source. Course **quittée**
  (≥ 2 tours) gardée en mémoire jusqu'à la prochaine course finie ; le **record seul** suffit
  au rappel ; mémoire et carrière rangées par **tracé** (Bahrain Outer ≠ International).
- ✅ **Stratégie de base** : phrase d'arrivée « devant ça tourne en X ; un arrêt coûte Y s »
  (silence sous 5 courses) ; coût d'arrêt par circuit et classe = transit + fixe + s/L × litres
  + pneus × n/4, avec seuils d'échantillon et bandes plausibles (erreur médiane 5,8 s contre
  15,6 s) ; coût d'un doublage (Hyper → GT3 0,26 s) ; usure par circuit / classe / gomme ; **un
  seul calcul du tour d'arrêt** pour tous les écrans ; référence d'essais écartée si la course
  consomme > 1,4 × ; plus d'objectif demandé (« on va chercher le maximum ») et « ton rythme te
  fait remonter / te garde à ta place » (dès le tour 8, ≥ 3 rivaux mesurés, jamais une place
  promise).
- ✅ **Nouveaux écrans** : « Dojo » (programme tracé + voiture, rang face aux autres pilotes,
  4 setups, étapes mesurées : coaching / progression) ; audio des messages du pilote gardé 7
  jours en local (qualité de transcription) ; conseils de formulation radio (1 par course).
- ✅ **Chez nous** (code du coach inchangé depuis la 5ᵉ passe) : l'IA vocale n'a aucun outil,
  les commandes passent par le routeur local avant elle (alerte, silence…), donc rien ne
  l'empêche de promettre ce qu'elle ne fera pas ; aucune confiance de transcription utilisée ;
  pas de débrief calculé.
- 📋 **Idées ㊻–㊿** (s'ajoutent à ㉟–㊺) : ㊻ détecter l'accusé à vide et l'action promise ou
  dite faite dans la réponse de l'IA (complète ㊲) ; ㊼ confiance de la transcription Whisper →
  faire répéter au lieu d'envoyer à l'IA ; ㊽ alias et correspondance phonétique des noms de
  virage dits par le pilote (complète ㊴) ; ㊾ phrase de résultat calculée en tête du débrief +
  courses quittées gardées en mémoire, par tracé (complète ㊶ / ㊹) ; ㊿ coût d'arrêt et usure
  tirés des sessions par circuit et classe (seuils, bandes plausibles), indication de rythme
  sans place promise.
- 📋 **Prochaine étape** : arbitrage de l'utilisateur. Recommandation inchangée : ㉟ + ㊱ + ㊲
  (avec ㊻ dans le même lot, même fichier), puis ㊷ avec ㊾.

### 2026-10-18 — ielle, 5ᵉ passe REA : prompts IA, phrases toutes faites, débrief algorithmique (aucun code modifié)

phrases déjà faites », puis « creuse le débrief restant purement algorithmique ». Lecture
statique du pack OTA actif `pack_278` (v0.8.27, sources `.py` en clair) ; cible jamais
le code.

- ✅ **IA = radio seulement** : tous les appels de modèle sont dans `conversation.py`. Haiku
  pour la Q-R, Sonnet pour les questions de plan et le stratège « en ombre ». **Aucune IA
  après la course** : notre analyse rapide / complète n'a pas d'équivalent chez eux.
- ✅ **Prompt assemblé à chaque question**, pas un texte fixe, dans cet ordre : rôle +
  langue + 1-2 phrases / 1-2 chiffres ; stratège prioritaire, à relayer sans recalcul ;
  domaine large (refus en dernier recours, une phrase abîmée par la transcription → faire
  répéter) ; rival désigné par son numéro ; noms de virage **seulement** depuis une liste
  vérifiée ; geste de pilotage **seulement** s'il est mesuré ; lexique pneus LMU ; « voix
  d'équipe » (dire « on », jamais la mécanique interne) ; touche humaine bornée ; périmètre
  « ce que tu fais, et rien d'autre » ; état de course ; virages ; profil circuit ; mémoire
  du pilote ; trajectoire mesurée ; virage courant (lent = mécanique, rapide = aéro) ;
  doctrine de réglages ; carnet ; fil radio (anti-contradiction) ; état de la conversation ;
  concision ; **verrou de langue en dernier** (effet de récence).
- ✅ **9 appels spécialisés** : réponse libre, réponse avec outils (3 allers-retours au
  plus), verdict ancré (seuls les chiffres vérifiés, 1 phrase, 80 jetons), conseil
  stratégique (règles numérotées, branches si → alors préparées, objectif hors d'atteinte,
  appétit du pilote, ~20 mots, 30 au plus), stratège en ombre (JSON à verbe fermé),
  classifieur de symptôme (étiquette fermée), ordres de stand (JSON, température 0), seuil
  d'alerte. Exemples de format écrits **dans la langue de la session**.
- ✅ **Contrôles après la réponse** : `garde_invention_ia` écarte une réponse qui contient
  un chiffre absent de ce que l'IA a reçu, affirme la sécurité sans lecture, s'attribue une
  action, fait une promesse, invente le circuit ou change de langue (garde des chiffres
  active par défaut, 0,5 % de rejets) ; filet « voix d'équipe » + markdown retiré ; phrase
  coupée par la limite de jetons ramenée à la dernière phrase complète ; franglais corrigé ;
  accents rétablis. Relances bornées à 2, puis « meilleure lecture » au lieu d'une 3ᵉ question.
- ✅ **Phrases toutes faites** : variantes déterministes par situation (anti-perroquet),
  « je répète » reformulé pour les ordres qui insistent, touche chaleureuse jamais sur une
  mauvaise nouvelle, phrases découpées en nom / valeur / consigne pour réutiliser l'audio,
  24 fiches de savoir (radio / détail / contexte IA, confiance, source, date de relecture).
  Ils entraînent aussi des modèles maison (7B / 9B) en ombre sur un dossier typé préparé
  sans IA.
- ✅ **Débrief 100 % calculé** (`cerveau/debrief.py`, `carnet.py`, `memoire_pilote.py`,
  `moments.py`, `carriere.py`) :
  - **au damier, une phrase radio** : cri si podium, place en classe « sur N », objectif
    annoncé tenu ou manqué, places gagnées (seulement si la grille est fiable), arrêts +
    meilleur tour, coût de l'usure au dernier relais (≥ 8 tours propres), 2 dernières
    inflexions du plan, contrefactuel d'arrêt (seulement si l'arrêt du rival est observé,
    jamais sur un podium, jamais « tu aurais dû », sans pourcentage), comparaison aux
    premiers de la classe (muette si identique). Abandon / disqualification : phrase sans
    chiffres. Retente 45 s si la radio est occupée ; un faux abandon (retour au garage) est
    rouvert ;
  - **carnet écrit** (`.json` neutre + `.txt` rendu dans la langue) : résultat, plan prévu
    / réalisé, bascules de position ≥ 2 places étiquetées par le moment fort du même tour,
    overcuts, décisions par rival, pic de pluie, graphes ASCII, équipage ;
  - **4 familles de défaut fermées** (abandon, objectif manqué, ≥ 2 places perdues, secteur
    faible tenu jusqu'au damier) avec leurs faits ; « rien vu » ≠ « pas regardé » ;
  - **mémoire par circuit** relue à la session suivante (« je te connais ici » + LA chose
    à reprendre : réglage en cours > défaut signalé > réglage validé), aussi dans le prompt ;
  - **défaut récurrent** (carrière) : ≥ 5 courses diagnostiquées, ≥ 3 occurrences et
    ≥ 30 %, tendance sur deux fenêtres pleines de 5 (± 20 points), preuves datées ;
  - **calibration** : issue réelle de chaque conseil d'arrêt, score de Brier local ;
  - **débriefs de tour** : secteur à reprendre en qualif (muet sous 0,1 s), écart à la
    pole (gardes de plausibilité), zone dominante du fantôme ; bilan de session setup.
- ✅ **Comparé chez nous** : prompt unique pour la radio et l'analyse (`prompts/system.ts`),
  langue dite seulement au début, contexte en anglais ; `stripMd` sur la voix mais **aucun
  contrôle des chiffres** de la réponse ; pas de fil de ce que l'ingénieur local a déjà dit
  dans la question vocale ; ingénieur **muet au damier** ; analyse après la course 100 % IA
  (rien de rédigé sans clé IA) ; déjà présents : dossier de faits (`facts.ts`), classifieur
  d'intention, fiches avec confiance, verdicts pneus calculés (`insights.ts`), rapport
  « 1+1+1 » du coach par virage, tendance de progression.
- 📋 **Idées ㉟–㊺** : ㉟ prompt radio court et dédié, distinct du prompt d'analyse ;
  ㊱ rappel de langue en fin de prompt + 2-3 exemples par langue ; ㊲ contrôle de la réponse
  (chiffres absents du contexte, langue, promesses d'action) ; ㊳ règles voix (ne jamais
  refuser une phrase mal transcrite, 2 relances au plus, proposer deux lectures, ne pas
  citer les noms de sections) ; ㊴ liste fermée des noms de virage + lexique pneus + unité
  énergie / litres selon la classe (à vérifier en jeu pour LMGT3) ; ㊵ ce que l'ingénieur a
  déjà dit joint à la question vocale ; ㊶ bilan calculé dit au damier ; ㊷ débrief écrit
  calculé sur la page Session, joint à l'analyse IA comme seule source des chiffres ;
  ㊸ familles de défaut fermées + défaut récurrent avec seuils ; ㊹ mémoire par circuit
  relue à l'arrivée ; ㊺ plan prévu / réalisé + contrefactuel d'arrêt.
- 📋 **Prochaine étape** : arbitrage de l'utilisateur. Recommandation : ㉟ + ㊱ + ㊲ ensemble
  (fiabilité du Coach IA, effort faible), puis ㊷ (débrief calculé), qui sert de base à ㊶,
  ㊸ et ㊹. L'analyse IA actuelle reste intacte (règle « ne jamais perdre de fonctionnalité »).

### 2026-10-18 — Coach IA : prompt système réécrit

- ✅ `prompts/system.ts` (5 langues, même structure) : rôle ; règles absolues (chiffres seulement issus des sections « ## … », calcul montré, donnée absente → comment l'obtenir, connaissances générales seulement pour expliquer) ; méthode ordonnée (situer, rythme, pertes par secteur puis virage classées en secondes, cause mesurée/supposée, action chiffrée, priorité, tours non représentatifs écartés) ; lecture des données LMU (énergie virtuelle avec calcul de marge, hybride, TC / TC Cut / TC Slip indépendants, ABS/carto/répartition un changement à la fois, limites de piste, pénalités, pneus, multiclasse, setup, communauté sans aides d'autrui) ; formats par demande (radio, rapide, complète + JSON, conversation, unités) ; vérification finale. ~5,7 k caractères (≈ 1,5 k jetons, contre 2,2 k caractères avant). Test : 5 sections et repères clés par langue, taille < 6 500.
- ✅ **Ollama** : `num_ctx` = 16 384 (`OLLAMA_NUM_CTX`) dans **tous** les appels (même valeur partout, sinon Ollama recharge le modèle), validé par le mainteneur. Avant : défaut d'Ollama (souvent 4 096), le début du prompt (instructions) était coupé sur une analyse complète. Mémoire GPU un peu plus haute pour le cache de contexte.
- 📋 Prochaine étape : comparer une analyse complète avant / après sur une même session (Ollama gemma 12B).

### 2026-10-18 — Voix IA : « Phrases avec des chiffres » réécrit

- ✅ Réglage `numbers` jugé incompréhensible par le mainteneur : titre « Phrases avec des chiffres », description avec exemple, choix « Alertes et coach recollés, le reste en ligne » (`alerts`, défaut), « Tout recollé (instantané) » (`all`), « Rien de recollé (alertes par Piper) » (`off` ; l'ancien libellé « Piper (ancien comportement) » laissait croire que tout passait par Piper, alors que l'information reste générée en ligne). Banc d'écoute et guide de la voix IA alignés. 5 langues, aucune logique changée. Description corrigée ensuite : noms propres et phrases non reconnues générés **en ligne**, seules les alertes passent par Piper (l'ancienne phrase « … : Piper » était fausse pour l'information et les réponses).

### 2026-10-18 — Télémétrie : fragments masqués ; banc d'écoute uniforme

- ✅ **Télémétrie** : fragment = aucun tour complet **et** moins de 2 min (`duration_s` ajouté à `TelemetryFileInfo`, bornes GPS déjà lues). Masqués par défaut, case « Masquer les sessions sans tour complet (N) » (libellé demandé par le mainteneur) (mémorisée le temps que l'app tourne). Mesuré sur les 25 fichiers du poste : 18 fragments de 0 à 11 s (+ un tour de sortie de 103 s), les 7 vraies sessions restent visibles, dont 17 min à Paul Ricard sans passage sur la ligne (le critère « sans meilleur tour » seul l'aurait masquée).
- ✅ **Banc d'écoute** : sous « Alertes en voix locale », même présentation que les autres phrases (état de la voix IA) + note « en course : Piper ». Remplace le repère ajouté juste avant.
- 📋 Prochaine étape : vérifier dans l'app de dev la case de la Télémétrie et le banc d'écoute.

### 2026-10-18 — Micro sans demande WebView2, attente Télémétrie, phrases oubliées de la préparation

- ✅ **Micro** (`mic_permission.rs`) : `PermissionRequested` de WebView2 accordé pour le **micro seulement** et pour les **pages de l'app seulement** (`http(s)://tauri.localhost`, `http://localhost:5173`, origine exacte), fenêtre principale et overlay. Plus de « tauri.localhost souhaite utiliser vos microphones » (déclenché par la liste « Sortie audio de la radio », qui ouvre le micro pour lire les noms des sorties). Dépendances directes `webview2-com 0.38` / `windows-core 0.61` (mêmes versions que wry). Test Rust des origines.
- ✅ **Télémétrie** : `TelemetryLoading` (liste et ouverture d'un enregistrement) : message tout de suite, explication et temps écoulé après 3 s.
- ✅ **Préparer la voix** : `vFoFollowSc`, `vTyresToWets`, `vTyresToSlicks` manquaient (le relevé du source ratait les ternaires et le texte choisi avant `say`). Relevé élargi + nouveau test : toute phrase fixe du catalogue `VOICE_MESSAGE_GROUPS` est préparée (exceptions motivées : `vBestLap`, `vLastLap`, `vRepeatPrefix`, `vCornerWatching`).
- ✅ **Banc d'écoute** : repère « prête en voix IA (cache) » / « pas encore préparée » sur les phrases dites par Piper à cause de « Alertes en voix locale ». Bouton « Par défaut » masqué quand la voix choisie est déjà la voix par défaut. Libellés du réglage corrigés dans l'infobulle et le changelog (EN/ES/DE/IT).
- ✅ tsc, eslint, 4 870 tests TS, 137 tests Rust. Changelog 1.0.10 (5 langues).
- 📋 Prochaine étape : vérifier dans une version **installée** que la demande micro ne revient pas (origine `tauri.localhost`).

### 2026-10-18 — « Préparer la voix » génère tout, quels que soient les réglages

- ✅ Demande du mainteneur : alertes de sécurité, spotter, coach et morceaux des annonces chiffrées sont toujours préparés (`cloudPrepKeys()` sans paramètre, `segmentsWanted` supprimée). « Alertes en voix locale » et « Annonces chiffrées » ne changent que ce qui est dit en course. Infobulle du bouton et texte du guide de la voix IA (`s4P3`) corrigés, changelog 1.0.10 (5 langues). tsc, eslint, 4 776 tests verts.
- 📋 Prochaine étape : relancer « Préparer la voix » et vérifier au banc d'écoute que les alertes passent en « Voix IA (cache) » une fois « Alertes en voix locale » désactivé.

### 2026-10-18 — Voix : bandeau « Télécharger » et liste des voix synchronisés

- ✅ Le bandeau du haut et la liste des voix (`VoiceDownloads`, deux rendus) avaient chacun leur état : une voix téléchargée depuis la liste laissait le bandeau proposer de la retélécharger (61 Mo de nouveau, ou « téléchargement déjà en cours » pendant le transfert). État commun (`useDownloads`, zustand) : modèle en cours, progression, rechargement du catalogue après installation ou suppression. Changelog 1.0.10 (5 langues). tsc, eslint, 4 781 tests verts.
- 📋 Prochaine étape : vérifier dans l'app de dev que le bandeau disparaît dès la fin d'un téléchargement lancé depuis la liste.

### 2026-10-18 — Fusion de `feat/radio-parity` dans `main`

- ✅ `feat/radio-parity` (qui contient aussi `feat/veille-pistes`) fusionnée dans `main` à la demande du mainteneur : 63 commits, 160 fichiers. Rien n'est poussé.
- ⏳ La validation en jeu (`VALIDATION-EN-JEU.md` § 00) n'est pas faite : les nouveautés sont dans `main` sans avoir roulé.
- 📋 Prochaine étape : dérouler § 00 en séance réelle avant de publier la prochaine version.

### 2026-10-18 — Test de fumée de la CSP sur un build compilé (`feat/radio-parity`)

- ✅ Build `npx tauri build --debug --no-bundle` dans un dossier cible séparé, servi en `http://tauri.localhost` avec la CSP de `security.csp`. Pilotage par le débogage distant de WebView2 (`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=…`), écouteur `securitypolicyviolation` injecté avant chargement.
- ✅ Aucune violation CSP : toutes les routes, télémétrie 2D/3D, classement communautaire et ohne_speed, Configuration › Audio / Voix (Annonces, Son, Parler), Maintenance › Diagnostic (rapport zip dans `reports\`, capture `.lmurec`, rejeu), widget Radio dans /overlays et par adresse. IPC par le protocole personnalisé (le repli postMessage ne se produit que lors d'un rechargement forcé).
- ⏳ Non vérifié : voyants de la page Live (ils ne s'affichent que dans la vue live active, pas sur l'écran « Jeu en pause »), voix Piper/IA, fenêtre d'overlay, version installée.
- 📋 Prochaine étape : installer l'installeur NSIS de la branche et cocher la ligne CSP de `VALIDATION-EN-JEU.md` § 00 après un essai de la voix.

### 2026-10-18 — Limites de piste situées dans le tour (virage estimé)

- ✅ **Découverte** : l'attribut `Lap` des `<TrackLimits>` compte les tours BOUCLÉS (0 pendant le 1er
  tour, vérifié sur Spa 21/07/2026 et un essai du 16/10) → onglet et coach décalés d'un tour, corrigé
  (`trackLimitLap` = Lap + 1).
- ✅ **Début de chaque tour** : attribut `et` du `<Lap>` = heure de session au DÉBUT du tour (et(5) −
  et(4) = temps du tour 4). Parse (`ParsedLap.et`), colonne `laps.et` (schéma + migration), insertion ;
  sessions déjà indexées complétées à la 1ʳᵉ lecture du détail (`backfill_lap_starts`, relit le XML).
- ✅ **Commande `track_outline`** (`live.rs`) : tracé livré + appris (`tracks/<slug>.json`), points
  20 m, bornes S1/S2 apprises en roulant. Slug = `track_course`, puis `track`.
- ✅ **Calcul** (`trackLimitsLocate.ts`, pur) : tour par l'heure, secteur (temps du tour, sinon meilleur
  tour à l'échelle de la durée réelle), distance par 1) bornes de secteurs + profil télémétrie,
  2) bornes de secteurs linéaire, 3) profil seul au prorata, 4) longueur au prorata (« rough », sans
  virage nommé). Virage = repère officiel le plus proche (`officialCornerLabels` : seulement si le compte
  colle au tracé — règle « pas de donnée fausse »). `eventLocator.ts` assemble (tracé, profil, tours).
- ✅ Onglet Limites de piste : colonne « Lieu (estimé) » (i18n 5 langues) ; Coach IA : lieu sur les
  limites de piste et les 5 contacts les plus forts, avec mention d'estimation (±150 m).
- ✅ 15 vérifications ajoutées (4781 tests verts), 136 tests Rust verts, `tsc` / ESLint propres.
- ⏳ Spa : l'utilisateur n'a que le tracé « Endurance » appris → la course sur le tracé principal reste
  au secteur / prorata (aucun tracé d'un autre layout utilisé). Non vérifié dans l'app.
- 📋 **Prochaine étape** : ouvrir l'onglet Limites de piste d'une session Road Atlanta ou Laguna Seca
  (tracés connus) et contrôler les virages proposés.

### 2026-10-18 — Coach IA : la question posée après une analyse restait hors de vue

- ✅ Cause : la fenêtre se rouvrait en haut (sur l'analyse) et la réponse s'écrivait en bas sans
  défilement — le fil lui-même était correct. `AICoachPanel` : `lastUserRef` sur la dernière question +
  `scrollIntoView` à chaque envoi (`scrollTick`), après ouverture de la fenêtre.
- 📋 **Prochaine étape** : virage des limites de piste (entrée suivante).

### 2026-10-18 — Coach IA post-course : unités justes, événements, télémétrie et communauté

- ✅ **Unités** (`postrace-context.ts`) : carburant = fraction du réservoir (start/finish déjà ×100 par
  l'indexeur) → texte en % + conso par tour (`fuel_used` 0…0,15, ravitaillement < 0) et autonomie ;
  `track_length` en mètres → km ; `session_laps` ≥ 1 000 000 (INT_MAX) → « no lap limit ».
- ✅ **Régularité** : médiane / écart-type du backend (tous tours chronométrés, départ arrêté inclus)
  remplacés par `computeRegularity` (valides, hors stands, ≤ 107 %) ; < 3 tours → consigne explicite
  « ne pas juger la régularité ». Gomme(s) utilisée(s) ajoutée(s).
- ✅ **Événements** (`buildPlayerEventsText`) : limites de piste du joueur (tour, heure de session,
  points), pénalités le nommant, contacts (mur vs voiture, 5 plus forts). Le XML ne donne pas le virage.
- ✅ **Historique** (`driver-history-context.ts`) : dernier PB daté par rapport à la session analysée
  (« set in this session », « N days before this session ») ; tag « ← this session (PB) ».
- ✅ **Télémétrie de la session** (`session-telemetry.ts`) : fichier `.duckdb` retrouvé par lettre de
  session + heure UTC du nom de fichier (fenêtre −10 min / +8 h autour de `sessions.timestamp`, qui est
  le début de l'événement, commun Q/R), circuit, voiture ; plusieurs candidats (redémarrages) → meilleur
  tour le plus proche du résultat. Chargeurs `load*Text` partagés avec le coach de la page Télémétrie
  (code dupliqué retiré d'`AICoachPanel`). Météo de l'enregistrement transmise.
- ✅ **Communauté** (`community-context.ts`) : routes publiques existantes `combos/position` +
  `combos/leaderboard` (aucun changement serveur) → rang / percentile, « palier au-dessus » = moyenne des
  secteurs des ≤ 5 pilotes juste devant (sa propre ligne exclue par repère), meilleurs secteurs de la
  communauté, meilleur temps avec la même voiture. Filtres serveur par défaut (sec, aides propres).
- ✅ Palier ohne « Offline » précisé au modèle (= plus lent que le palier tail-ender).
- ✅ Suite `postrace.suite.ts` (23 vérifications) ; 4765 tests verts, `tsc` et ESLint propres.
- ⏳ Non vérifié dans l'app : chargement réel d'une télémétrie et réponse du serveur communautaire.
- 📋 **Prochaine étape** : ouvrir le Coach IA d'une session avec télémétrie (ex. Sebring R du 08/06/2026)
  et relire le contexte envoyé ; envisager de localiser l'événement de limite de piste dans le tour via
  les temps de tour si le jeu ne donne toujours pas le virage.

### 2026-10-17 — Guides vidéo : Barcelone, Paul Ricard, Silverstone, LMP3, choix par tracé

- ✅ **Sources revues** (navigateur + `ytInitialData`, chaque ID vérifié via oEmbed) : playlist
  Unleashed Drivers (3 nouveaux guides commentés : Long Beach Hypercar, Road Atlanta GT3 et
  Hypercar → remplacent les ajouts HYMO du bloc manuel), HYMO Academy (Barcelone, Paul Ricard
  1A-V2 / 1A-V2 Short, Silverstone WEC / ELMS en GT3 + Hypercar ; Hypercar Lusail / Imola /
  Interlagos ; LMP3 sur 8 circuits dont Fuji Classic), GO Setups (COTA Hypercar). 70 entrées.
  Titre sans variante = tracé principal (HYMO nomme toujours Outer / Paddock / Mulsanne / Classic).
- ✅ `video-guides.ts` : mots-clés barcelona / paul-ricard / silverstone **avant** spa (« spain »
  contient « spa »), classe `lmp3` (`/p3/` avant `/p2/`), `pickGuide` choisit la variante dont
  le `layout` figure dans le `track_course` du jeu (le plus long gagne : 1A-V2-Short > 1A-V2 ;
  alias `LAYOUT_COURSE_WORD` Sebring « Short » → school, Bahreïn « Short » → paddock), sinon
  le principal, et **`null` sans principal** (Paul Ricard ELMS : aucun guide, jamais un autre
  tracé). 9 cas ajoutés à `veille.suite.ts` ; 3962 tests OK, `tsc` propre.
- ✅ **ApexPoints** : toujours 12 circuits (ni Barcelone, ni Silverstone, ni Lusail, ni les US).
  Fiche Paul Ricard toujours fausse (Sainte-Baume en T1, « Club » et « Pont de Fos » inexistants)
  → rien intégré, `braking-guide-data.ts` inchangé.
- ✅ **Transcriptions** (2026-10-18) : sous-titres des 3 nouveaux guides Unleashed (Long Beach
  Hypercar, Road Atlanta GT3 / Hypercar, 9 à 11 k caractères, vrais commentaires) ajoutés à
  `video-transcripts-data.ts` via `youtube_transcript_api` ; test d'injection dans `veille.suite.ts`.
- 📋 **Prochaine étape** : re-vérifier playlist Unleashed + ApexPoints au prochain pack de circuits.

### 2026-10-17 — Logos et textes lisibles dans les bandeaux de couleur primaire

- ✅ `SessionDetail.tsx` (cartes des tours, `TableTitle` orange) : logo voiture dans ses couleurs
  sur une pastille blanche (`bg-white rounded px-0.5`), nom en `text-primary-foreground/85`, numéro
  `CarNumber` en blanc — avant, `text-muted-foreground` + logo d'origine (souvent sombre, ex.
  Genesis) étaient illisibles sur l'orange. Silhouette blanche (`brightness-0 invert`) essayée puis
  écartée : les logos ronds (BMW) devenaient un simple disque blanc.
- ✅ `Records.tsx` : compteur « (n) » du bandeau circuit, même correction.
- 📋 **Prochaine étape** : règle à suivre — jamais `text-muted-foreground` ni logo en couleurs
  d'origine dans un `TableTitle` variante `primary`.

### 2026-10-18 — Annonces de course (`feat/radio-parity`), en une passe

Issu de l'analyse REA (statique + décompilation vérifiée de 436 méthodes) d'un
ingénieur radio du marché ; rapport et comparaison hors dépôt (`C:\tmp\rea-crewchief\`).

- ✅ **Lecture live** (`shm.rs`, `live.rs`) : vues gardées ouvertes (refermées chaque
  seconde pour voir la fermeture du jeu), copies partielles (voitures présentes), relecture
  d'une trame déchirée, plage seule de `LMU_Data` + contrôle de taille et de **plausibilité**
  (voyant « Données LMU » sur la page Live si une mise à jour du jeu déplace les offsets).
  Zone **« Rules »** lue (taille 45 272 octets testée) ; **dernier message du centre de
  messages** exposé (`history_message`, déjà déclaré mais jamais lu).
- ✅ **Captures brutes** `.lmurec` (deflate, 10 min max) + **rejeu** à la place du jeu ;
  test Rust : capture synthétique rejouée à travers `extract()`.
- ✅ **Ingénieur** (modules purs testés) : `gameMessages`, `penalties` (type/cause,
  purgée, limites de piste), `pressures`, `frozenOrder`, `pitTraffic` (box partagé, sortie),
  `endgame` (attaque/défends, position finale), `tyreEvents` (pneus sales, blocage, choc),
  `pitVoice` (menu des stands à la voix, écritures relues), `alarm`, `coexist`,
  `cornerVoice` (numéro + nom officiels dans le coach). Spotter réglable. Routeur : 14
  commandes de stand à motif strict (jamais déclenchées par une question), pressions,
  pénalité, position finale, réveil, note vocale — 5 langues.
- ✅ **Son** : sortie audio de la radio (`setSinkId`), son du jeu baissé (WASAPI, marqueur
  de restauration après plantage), sous-titres radio (widget « Radio », relayé à OBS),
  boutons du volant par action (`wheel_watch_actions`), notes vocales par virage.
- ✅ **Dette** : journal fichier + panic hook + rapport de bug zip (`applog.rs`), base
  illisible mise de côté au démarrage (plus de `expect`), job CI Windows `cargo test`,
  CSP définie (dev : aucune), Piper borné à 2 cœurs + priorité normale pour l'urgent,
- ✅ **Bug trouvé en comparant les noms de virages** : « Jose Carlo**s Pa**ce » contenait
  « spa » → Interlagos prenait la fiche de Spa. `cornerTableFor` garde désormais le
  fragment le plus long. Aucune donnée de virage tierce reprise (comparaison seulement).
- ⏳ Validation en jeu : `VALIDATION-EN-JEU.md` § 00 (rien n'a roulé).
- 📋 Prochaine étape : rouler une course avec formation + FCY (capture brute activée),
  vérifier les messages du jeu en interface française, puis fusionner.

### 2026-10-17 — Audio / Voix : onglets en sections repliables, aide des variables

- ✅ Onglets Annonces, Parler à l'ingénieur, Coach par virage : `CollapsibleSection` (option
  `defaultOpen`), réglages encadrés (débit, chronos, prénom, ghost, enregistrement compris).
  Parler : bips PTT dans « Parler », repères dans « Raccourcis sans parler », « Réponses
  instantanées sans IA » dans « Commandes reconnues ». Coach : Conseils en roulant / Phrases du
  coach / Outils. Sous-onglets masqués quand les annonces vocales sont coupées (bips de record
  et repères gardés).
- ✅ Personnaliser les annonces : encart « Comment écrire une annonce » et exemple de valeur
  par variable (`def.sample`). Le `{{n}}` des textes d'aide est passé en valeur (sinon
  i18next l'interpole).
- ✅ Bouton « Personnaliser » : icône stylo. Titres des widgets « LMU · <nom> ».

### 2026-10-17 — Voix : choix dans la liste, test radio sur la voix active, « médium », titres des widgets

- ✅ Liste des voix neuronales : choix (radio) et « Tester » sur chaque voix installée, locuteurs
  d'UPMC (Jessica, Pierre) en sous-lignes ; plus de ligne « Auto » ; bloc « Voix » réservé à la
  voix Système. « Tester » de l'effet radio sans `localOnly` (l'habillage s'applique aussi à la
  voix IA, `styleVoiceBuffer` sur tous les tampons).
- ✅ `normalizeForTts` FR : « medium(s) » → « médium(s) » (prononciation Piper).
- ✅ Coach IA : « Fournisseur et modèle vocal » → « IA des questions en course » (choisit le
  modèle qui répond, pas une voix).
- ✅ **Widgets servis** : `<title>` réécrit par le serveur (`titled_page`, noms envoyés par
  l'interface via `widget_server_set_titles`) ; test Rust. ⚠️ En dev, les pages servies
  viennent du paquet `dist` embarqué à la compilation : `npm run build` puis relancer l'app de
  dev pour y voir les changements d'interface (le `dist` datait de 11 h 20, reconstruit).
- ℹ️ Voix Piper non incluses dans l'installeur ; en dev, lues dans le dossier du projet
  (donc « installées » et non supprimables, `deletable: false`).

### 2026-10-17 — Audio / Voix : ordre logique, aide voix IA, suppression des voix, profils radio

- ✅ Onglet Voix : bloc « Voix locale (sur ton PC) » (moteur → téléchargement → choix), bloc
  « Voix IA en ligne » + bouton « Comment ça marche ? » (`CloudVoiceGuide`, 6 étapes : deux voix,
  direct, préparation, alertes urgentes, annonces chiffrées, coût), puis « Son et effet radio ».
  Bips PTT → « Parler à l'ingénieur » ; « Personnaliser les annonces » → « Annonces ».
- ✅ Moteur de synthèse : une ligne par moteur (nom en gras), repli dessous, liste alignée en
  haut ; « Embarqué » → « Piper (voix neuronale) » (il faut la télécharger).
- ✅ Suppression d'une voix / d'un modèle Vosk téléchargé : commande `asset_delete` (id du
  catalogue seulement, dossier des téléchargements seulement ; `in_use` si Windows garde le
  fichier ouvert, `not_downloaded` pour une voix fournie avec l'app), poubelle + confirmation.
- ✅ Effet radio : profils paramétrés (`radioFx.ts`, `PROFILES`) — « Radio stand » inchangé, +
  `walkie`, `dirty` (tenue d'échantillon ×3, 6 bits), `broken` (décrochages de 40 ms, craquements) ;
  liste déroulante + « Tester » (remplace « Comparer ») ; config `voice_radio_style` validée par
  `toRadioStyle`. Vérifié : 5 profils rendus sans NaN ni dépassement.
- ℹ️ « Alertes en voix locale » est déjà désactivé par défaut (`DEFAULTS.alertsLocal = false`) ;
  activé chez l'utilisateur par son réglage (ou reprise de `scope: "info"`), laissé tel quel.
- 📋 **Prochaine étape** : écoute réelle des nouveaux profils radio en course.

### 2026-10-17 — Onglet Régularité lisible ; « session » partout (FR, DE)

- ✅ **Régularité** (`SessionExtras.tsx`) : phrase d'explication, verdict sous l'écart-type
  (< 0,4 s très régulier, < 0,8 s régulier, < 1,5 s irrégulier, sinon très irrégulier), aide sous
  le tour médian et les bandes, secteurs en cartes (« le plus stable » / « à travailler »),
  couleurs lisibles en thème clair, libellés sur une ligne. **Bug** : largeur des barres
  `"25 %"` (avec espace) ignorée par le navigateur → barres toujours pleines ; corrigé.
  Onglet déplacé avant « Coach IA ».
- ✅ **Vocabulaire** : « séance(s) » → « session(s) » dans `fr.ts` (34) et les lignes FR de la
  1.0.10 ; allemand « Sitzung » → « Session » (composés « Session-Details », « Session-Zeit »…).
  ES / IT / EN disaient déjà « sesión / sessione / session » (« tanda larga » = relais, gardé).
  Description du badge « tours comparables » réécrite (5 langues). Règle mémorisée.

### 2026-10-17 — Bloc « Analyse : nouveautés » supprimé, options rangées où elles agissent

- ✅ `AnalysisExtrasSettings.tsx` découpé : `SessionDetailSettings` (Préférences › « Détail des
  séances » : Régularité, tours comparables), `RecordAnnounceSetting` (Audio / Voix › Annonces,
  affiché même sans annonces vocales puisque les bips marchent seuls), `ReviewMarksSetting`
  (Audio / Voix › Parler à l'ingénieur, section après les raccourcis sans parler). Clés i18n
  `extras.title/desc` remplacées par `extras.detailTitle/detailDesc`. Mêmes drapeaux de config :
  aucun réglage perdu.

### 2026-10-17 — Configuration au style du bloc « Analyse : nouveautés »

- ✅ `SettingRow` / `ToggleRow` (ConfigV2) : chaque réglage dans un encadré (`rounded-md border
  p-3`), icône en couleur d'accent, description en clair ; les `Separator` de la page
  deviennent un espacement (alias local). Toutes les catégories en profitent (composants
  communs). « Modules du menu » déplacé sous Préférences, dans un bloc repliable
  (`CollapsibleSection`, fermé par défaut). Vérifié dans le navigateur (page Préférences).
- 📋 **Prochaine étape** : passer les autres catégories en revue dans l'app (Audio / Voix,
  Coach IA) pour les blocs qui ne passent pas par `SettingRow` / `ToggleRow`.

### 2026-10-17 — Aide, visite guidée sur l'app réelle, bouton volant, outils en cartes

- ✅ **Aide** (`HelpModal`) rendue par portail dans `document.body` : l'en-tête (`backdrop-blur`)
  servait de cadre aux éléments `fixed` → fenêtre coupée en haut à gauche. Deux colonnes
  (raccourcis + « Régler les raccourcis », prérequis avec lien « Ouvrir » vers le bon écran),
  prérequis VR (OpenKneeboard, UAC) et classements (partage), fournisseurs IA à jour.
- ✅ **Visite guidée** (`GuidedTour`) sur l'app réelle : chaque étape ouvre sa page (`route`),
  entoure l'élément `data-tour` (entrées de menu `nav-<clé>`, `play`, `help`) avec un anneau
  qui pulse et le reste assombri (ombre portée 9999 px), bulle placée dessous/dessus avec
  flèche ; élément absent (module masqué) → bulle centrée. Nouvelle étape « Lancer le jeu »,
  point VR dans Overlays. Vérifié dans le navigateur (en-tête + visite montés, 10 étapes).
- ✅ **Bouton Jouer** : icône volant (SVG maison, pas de volant dans lucide).
- ✅ **Outils & diagnostic** : programmes trouvés en cartes (rôle, chemin, Ajouter), section
  « Tes outils », bouton « Ajouter un autre programme… » pleine largeur.
- 📋 **Prochaine étape** : faire la visite dans l'app (vraie taille de fenêtre, menus masqués).

### 2026-10-17 — Bouton « Jouer » (lancer LMU) dans l'en-tête ; port des adresses locales à l'étape 1

- ✅ **Bouton Jouer** (icône Play, en-tête, avant l'aide ; seulement dans l'app et si le dossier
  LMU est connu) : commande `launch_lmu` (`tools.rs`) — `steam://rungameid/2399420` par
  `cmd /C start` (Steam gère mises à jour, anti-triche, options de lancement ; AppID lu dans
  `appmanifest_2399420.acf` chez l'utilisateur), repli sur `Le Mans Ultimate.exe` du dossier
  détecté (même lancement sans élévation que les outils) ; rien si le jeu tourne déjà.
  `lmu_is_running` sondé toutes les 5 s → pastille verte. Toasts 5 langues.
- ✅ Port des adresses locales déplacé à côté de l'interrupteur (étape 1) ; « Plus d'options »
  devient « Toutes les adresses ».
- 📋 **Prochaine étape** : essai réel du bouton Jouer (Steam ouvert / fermé).

### 2026-10-17 — Carte « Widgets par adresse » recentrée sur OBS et le 2ᵉ écran

- ✅ Destination « Casque VR » retirée de la carte (doublon du mode VR) : une ligne
  « Pour la VR, utilise le mode VR » + bouton « Passer en mode VR » (active le mode et remonte
  en haut de la page). Titre « Widgets par adresse : OBS, 2ᵉ écran », explication réécrite,
  destination par défaut OBS, interrupteur « Fond opaque » toujours visible. `vr3` neutre
  (« Colle l'adresse du widget voulu ») : il sert aussi à la page d'index des widgets servis.

### 2026-10-17 — Page Overlays : bouton « VR » (mode VR en un clic)

- ✅ **Bouton « VR »** dans la barre du haut (`usePageState("overlays.vr")`) : démarre le serveur
  de widgets s'il ne tourne pas (`ensureWidgetServer`, réglage retenu comme activé), affiche un
  bandeau en 4 gestes (installer OpenKneeboard, copier, onglet « Web Dashboard » avec
  transparence, placer en VR ; rappel UAC) et remplace l'interrupteur de chaque carte par
  « Copier l'adresse VR » + ouvrir (adresse transparente, échelle 1). Nouveau clic = page normale.
  Composants `components/OverlayVr.tsx`, hook `useVrBase` (`lib/widgetServer.ts`). Vérifié dans
  le navigateur avec un serveur simulé (démarrage, réglage enregistré, bandeau, bouton actif).
- ℹ️ La transparence en VR est assurée par OpenKneeboard (fenêtre de navigateur virtuelle
  transparente, option par onglet activée par défaut) et par notre page widget (fond transparent).
- 📋 **Prochaine étape** : essai dans le casque une fois l'UAC réactivé (OpenKneeboard).

### 2026-10-17 — Widgets par adresse en 3 étapes ; rappels limiteur dans la préparation de la voix

- ✅ **Carte « Widgets par adresse »** réécrite en étapes numérotées : ① activer ;
  ② destination (Casque VR / OBS / 2ᵉ écran), le mode d'emploi affiché est celui de la
  destination choisie (nouveau : 2ᵉ écran, fond opaque proposé d'office) ; ③ un sélecteur de
  widget (affichés à l'écran en tête), **une seule adresse** + « Copier l'adresse » / « Ouvrir
  dans le navigateur », échelle, fond opaque. Port et liste complète des 23 adresses dans
  « Plus d'options » (rien de retiré). Vérifié dans le navigateur (serveur simulé).
- ✅ **Préparation de la voix** : `vPitEntryLimiter` / `vPitExitLimiterOn` ajoutés à
  `CLOUD_PREP_ALERT_KEYS` (oubli : la phrase passe par `VIGIE_PHRASE`, que le test de
  couverture des alertes ne voit pas). Compte FR : 71 gabarits d'information préparés avec
  « Alertes en voix locale », 102 sans (+ 8 réponses) — d'où « 85 phrases » chez l'utilisateur.
- 📋 **Prochaine étape** : faire reconnaître `VIGIE_PHRASE` par le test de couverture des
  alertes de la préparation de la voix.

### 2026-10-17 — Overlays : vignettes animées dans les cartes, texture visible, option retirée

- ✅ **Vignettes** : chaque carte de la page Overlays montre le vrai widget réduit
  (`components/overlay/OverlayThumb.tsx`), animé sur des données d'exemple partagées
  (`components/overlay/sampleData.ts` : course multiclasse sur un tracé fictif, pédales,
  pneus, météo, aides, carburant, record en S2) et rendu avec l'apparence choisie. Une seule
  horloge à 8 images/s pour toutes les vignettes, arrêtée quand aucune n'est affichée. Les
  23 widgets vérifiés dans le navigateur. La fenêtre « Apparence » réutilise ces données.
- ✅ **Texture fibrée** rendue visible (trame sur tout le panneau, plus forte en tête).
- ✅ **Secteurs** : libellés « Tour complet / optimal » sur une ligne (colonne 88 px).
- ✅ **« Agrandissement net » retiré** : comparé côte à côte à 150 / 200 %, `zoom` et
  `transform: scale` donnent le même rendu dans WebView2 (le texte est déjà redessiné net).
- ⏳ **Classements branchés sur un serveur de test** : la clé `community_url` vaut
  `http://127.0.0.1:3080` dans la base de l'utilisateur (posée pour la démo locale) → la page
  ne montre que ses combos et « personne n'a partagé ». À retirer par l'utilisateur (aucun
  réglage dans l'interface ; modification refusée côté assistant).
- 📋 **Prochaine étape** : retirer `community_url` puis vérifier la page Classements contre
  le site ; éventuellement un réglage « Serveur communautaire » visible en mode développeur.

### 2026-10-17 — Classements préchargés, rappels limiteur, Régie tablette, correctifs ingénieur / IA

- ✅ **Classements préchargés** : `fetchMyPositions` sorti de l'effet de `MyPosition`
  (Classement.tsx), cache mémoire par filtres + `dataVersion` (8 jeux max), requêtes en vol
  partagées ; `preloadMyPositions()` appelé par `App.tsx` 3 s après le chargement de la
  config et après chaque `dataVersion`, jamais sur `/live`. La page affiche le cache tout de
  suite et ne recharge que si la donnée a plus d'une minute.
- ✅ **Rappels limiteur** (`vigie.ts`) : `pitEntryNoLimiter` (entrée dans la voie, pas de
  limiteur après 1,5 s) et `pitExitLimiterOn` (retour en piste, limiteur encore actif après
  1 s), sur passage de ligne `in_pits` (rien au départ du garage), une fois par passage ;
  coupent les doublons « voie sans limiteur » / « limiteur oublié ». Phrases à variantes
  `vPitEntryLimiter`, `vPitExitLimiterOn` (5 langues, `vmWhen`, catalogue, préchauffage) ;
  `vPitExitLimiter` reformulée (« garde le limiteur jusqu'à la ligne »). 8 cas de test.
- ✅ **Écart devant / sous attaque** : plus d'annonce sous 60 km/h (accident, arrêt).
- ✅ **Modèle IA d'un autre fournisseur** (Gemini avec Ollama) : réponse `/models` d'un ancien
  fournisseur ignorée (course entre deux sondages qui ré-amorçait le modèle) ; modèle connu
  d'un autre fournisseur remis à zéro (`isForeignModel`).
- ✅ **Lien Régie tablette** sur la page Live (barre du haut → `/config?cat=regie`).
- ✅ **Régie tablette** (`regie.html`) : ma voiture épinglée en tête du classement, balayage
  gauche/droite entre les pages + points, plein écran au premier toucher ou par bouton (et
  méta « web app » pour l'écran d'accueil), page Carte réduite à la carte, orientée dans le
  sens de l'écran (portrait = axe vertical). Vérifié dans le navigateur (données factices).
- ℹ️ Questions de l'utilisateur : la demande orale libre part au Coach IA (le routeur ne
  reconnaît pas « que me conseilles-tu comme pneus et pression ») ; « 2 spotters » : une seule
  instance de l'app, CrewChief (spotter actif par défaut) tournait aussi.
- 📋 **Prochaine étape** : essai en piste des rappels limiteur (entrée / sortie des stands) et
  de la Régie sur une vraie tablette (plein écran iPad / Android, balayage).

### 2026-10-17 — Ingénieur sans réponse : « pas compris » / « vérifie que le coach IA est branché »

**Demande utilisateur** : sans Coach IA actif (hors phrases locales), une phrase qui dit
qu'il ne comprend pas ; coach IA activé mais qui ne répond pas → « vérifie que ton
connecteur est bien branché ».

- ✅ `ask.ts` étape 5 (sans IA, rien de local) : plus le point de course précédé de
  `coach.voiceLocalFallback` (clé retirée des 5 langues), mais `radioLine(noAnswerKey(…))` :
  `coach.voiceNotUnderstood` (« Désolé, je comprends pas la question »…) si le coach est coupé
  ou en test « sans IA », `coach.voiceUnavailable` s'il est activé mais incomplet. Le toast
  explicatif (`voiceNoAi` / `voiceNotConfigured`) reste. Le point de course reste à la demande
  (« le point », touche Statut) ; le mode « reconnaissance stricte seule » garde son repli
  sur le point (ancienne touche du spotter).
- ✅ `coach.voiceUnavailable` réécrit (5 langues) : « Je peux pas te répondre, vérifie que le
  coach IA est bien branché | Pas de réponse, vérifie la connexion du coach IA | Coach IA
  injoignable, vérifie qu'il est bien branché ». Rappels uniques modèle / clé inchangés.
- ✅ `noAnswerKey` pur (`radioErrors.ts`) + tests ; `voiceNotUnderstood` dans « Préparer la
  voix ». Changelog 1.0.10 (citations mises à jour + nouvelle entrée). `tsc -b`, ESLint,
  `npm test` (3887) OK.
- 📋 **Prochaine étape** : essai vocal (coach IA coupé : « raclette » → « pas compris » ;
  activé avec modèle retiré → rappel modèle puis « vérifie… branché ») ; commit après accord.

### 2026-10-17 — Micro de l'ingénieur : plus de réouvertures en boucle

- ❌ **Constat** (journal `tauri dev`) : « [voice_input] micro « … RØDE NT-USB Mini » perdu :
  réouverture » ~1 fois toutes les 20 s (83 en une demi-heure), sans erreur du flux.
- ✅ **Cause** : le micro était déclaré perdu quand la boucle du moteur n'avait **consommé**
  aucun bloc depuis `STALL_S` (3 s). Or cette boucle transcrit elle-même la dictée après le
  mot déclencheur (`recognize_free_samples`, plusieurs secondes en build de dev) : le micro
  continuait d'envoyer, la file se remplissait, et le moteur le rouvrait quand même — en
  coupant la phrase en cours.
- ✅ **Correctif** (`voice_input.rs`) : la panne n'est jugée qu'à l'attente d'un bloc
  (`recv_timeout` sans rien, et rien reçu depuis 3 s) ; après un long traitement, les blocs
  en attente arrivent tout de suite. Vérifié : 0 réouverture en 4 min après relance (contre
  ~12 attendues). `cargo test voice_input` (5) OK. Changelog 1.0.10.
- 📋 **Prochaine étape** : surveiller le journal en roulage (wake word + push-to-talk) ;
  commit après accord de l'utilisateur.

### 2026-10-17 — Overlays : bouton « Apparence » avec aperçu, carte « Widgets par adresse » repliée

**Retour de l'utilisateur** : réglages d'apparence perdus en bas de page, aucun effet visible
(0 overlay actif), page qui change de largeur à chaque réglage, carte VR/OBS trop longue et
peu claire.

- ✅ **Bouton « Apparence »** dans la barre du haut de la page Overlays → fenêtre
  `OverlayLookDialog` (réglages + **aperçu en direct** : Classement, Secteurs, Télémétrie sur
  des données d'exemple multiclasse, pédales animées, record de classe en S2 toutes les 4 s
  pour voir l'animation). La carte en bas de page est retirée.
- ✅ **Saut de largeur** : l'indicateur « Enregistré » apparaissait/disparaissait dans la barre
  d'actions (non repliable) à chaque sauvegarde → la barre débordait et la page s'élargissait.
  Place désormais toujours réservée (opacité seulement) et barre en `flex-wrap`.
- ✅ **Carte « Widgets par adresse »** repliée par défaut (`Afficher les réglages` / `Masquer`,
  pastille « Actif » quand le serveur tourne) ; description réécrite « à quoi ça sert » (VR où
  les overlays d'écran sont invisibles, OBS, 2ᵉ écran ; inutile sinon). 5 langues, changelog.
- ⏳ **OpenKneeboard refuse de démarrer** chez l'utilisateur : UAC désactivé dans Windows
  (exigence d'OpenKneeboard, pas de notre app). À réactiver par l'utilisateur (réglage de
  sécurité Windows), puis redémarrage.
- 📋 **Prochaine étape** : l'utilisateur précise le lien voulu sur la page Live (à côté de
  « Régie tablette ») ; essai en jeu du style Instrument.

### 2026-10-17 — Apparence des overlays : style Instrument et options d'affichage

**Contexte** : suite de la veille du jour sur le dessin des overlays tiers. Demande explicite de
l'utilisateur (« Fais tout ça ») : la phase 9 (overlays) est rouverte pour l'apparence seulement.
Tout est désactivé par défaut ; le style **Classique** reste l'apparence d'origine, au pixel près
(aucune règle CSS ne s'applique sans les classes `ov-instrument` / `ov-font-display` / `ov-texture`).

- ✅ **Socle** `components/overlay/look.ts` + `look.css` : `OverlayLook` (style, police
  d'affichage, agrandissement net, densité, texture, animations de record) rangé dans
  `OverlaysConfig.look` (`mergeLook` : anciennes configs → défauts), setter `setLook`. Contexte
  `OverlayLookContext` fourni par la fenêtre overlay (`OverlayRoot`) et par la page de widget
  servie (`WidgetPage`) ; classes posées sur la racine (`lookClasses`).
- ✅ **Style Instrument** : panneaux à angles de 3 px sans flou, filets de relief 1 px, bande
  d'accent à gauche du titre ; palette sémantique `SEMANTIC` (gain / meilleur de la séance /
  perte / accélérateur / frein) via `toneColor(look, tone, couleurClassique)` dans Delta,
  Secteurs, Relatif, Delta virage, Vitesse, Carburant, G, Lift & coast, Télémétrie. Les couleurs
  d'état (pneus, dégâts, drapeaux, radar) ne changent pas.
- ✅ **Classement et relatif** : lignes `ov-row` teintées par la couleur de classe (dégradé en
  biais), joueur en teinte d'accent, 3 densités (20 / 23 / 27 px) ; meilleur tour de la classe
  en violet.
- ✅ **Animations de record** (`RecordFlash`, ui.tsx) : remplissage bref puis couleur du record
  (vert = perso, violet = classe), rejoué à chaque nouveau record, rien au montage ; Secteurs
  (S1–S3 + tour, `is_class_best_s*` / `is_class_best_lap`) et meilleur tour du classement.
  Respecte `prefers-reduced-motion`.
- ✅ **Graphes HD** `components/overlay/TraceCanvas.tsx` : canvas dimensionné sur la taille
  affichée × `devicePixelRatio` (net avec zoom ou scale), dégradé sous l'accélérateur, halo,
  points de blocage ; Delta et Télémétrie en style Instrument (le SVG reste en Classique).
- ✅ **Police d'affichage** : Bahnschrift (police de Windows, rien à télécharger) en chiffres
  tabulaires, `.font-mono` compris. **Agrandissement net** : `zoom` au lieu de `transform: scale`
  (cadre de l'overlay et page servie) ; la position et le glisser ne changent pas.
- ✅ **Réglages** : carte « Apparence des overlays » (`components/OverlayLookSettings.tsx`) sur
  la page Overlays ; densité et texture grisées hors style Instrument. i18n `overlays.look.*`
  5 langues, changelog 1.0.10 (dev).
- ✅ Aucun nom de logiciel tiers dans le code, les textes ou le changelog ; aucun code ni
  ressource repris (sources de la veille lues seulement).
- 📋 **Prochaine étape** : essai en jeu, style Instrument + police d'affichage + agrandissement
  net à 150 % sur un écran 4K : lisibilité du classement en multiclasse, netteté des graphes,
  animation au premier record perso ; puis dans OpenKneeboard (page servie).

### 2026-10-17 — Ingénieur vocal : choix du micro (écoute continue, push-to-talk, dictée)

**Constat** : le moteur d'écoute natif (`voice_input.rs`, WASAPI via cpal) et la capture
navigateur (`mic.ts`, `getUserMedia`) prenaient tous deux le micro par défaut de Windows.
Les deux chemins sont concernés : `ptt_begin` / `ptt_end_dual` passent par le moteur quand
« Micro prêt » ou le mot déclencheur est actif ; sinon (et pour le Coach IA et la fenêtre des
commandes) la capture passe par la WebView.

- ✅ **Clé `voice_input_device`** (store `micDevice`) : nom Windows du micro, vide = micro
  par défaut de Windows (comportement historique, défaut).
- ✅ **Rust** : `voice_input_devices` (liste, nom + `is_default`), `voice_input_status`
  (micro qui écoute, repli, niveau crête pour le vumètre). `voice_input_start` prend
  `device` (il entre dans la clé du moteur → relance à chaud au changement) et renvoie
  `{ name, fallback, restarted }`. Micro choisi absent ou refusant de s'ouvrir → défaut.
  **Micro perdu en route** (`StreamError::DeviceNotAvailable` ou plus aucun bloc pendant
  3 s) → réouverture avec la même préférence, nouvel essai toutes les 2 s s'il n'y a plus
  aucun micro ; événement `voice-input-device` (`fallback` / `reconnected` / `none`)
  seulement si quelque chose a changé. **En repli**, le retour du micro choisi est guetté
  toutes les 2 s (`wanted_present`) : passage absent → présent = réouverture sur lui (un
  micro présent qui refuse de s'ouvrir n'est pas retenté en boucle). Briques pures
  testées : `pick_device` (nom exact, puis sans casse), `peak_level`.
- ✅ **Navigateur** (`mic.ts`) : micro retrouvé par son libellé dans `enumerateDevices`
  (mêmes noms que Windows ; entrées virtuelles `default`/`communications` ignorées) →
  `deviceId: { exact }` ; libellés cachés avant la 1ʳᵉ autorisation → nouvel essai après
  ouverture puis bascule ; introuvable → défaut.
- ✅ **Config › Audio / Voix** : ligne « Micro » (Radix `Select`, « Micro par défaut de
  Windows » en premier, micro choisi débranché affiché « (débranché) », bouton
  Actualiser) + vumètre (sondage de `voice_input_status` à 120 ms, seulement quand le
  moteur tourne ; sinon ligne d'aide). Toasts : repli, reconnexion, plus aucun micro.
- ✅ 5 langues, changelog 1.0.10 (dev). `tsc -b`, ESLint, `npm test` (3834) propres ;
  `cargo test --lib` OK (111, puis les 5 tests `voice_input` après la dernière retouche),
  lancé avec un `CARGO_TARGET_DIR` temporaire : l'app de dev verrouille une DLL de
  `resources\stt\lib` dans `target\debug` (os error 32). Travail sur `feat/veille-pistes`
  (choix de l'utilisateur), non commité.
- 📋 **Prochaine étape** : essai réel avec deux micros (casque USB + micro webcam) :
  changer de micro moteur lancé, débrancher le micro choisi en séance (toast de repli,
  l'écoute continue), le rebrancher (toast « Micro de l'ingénieur : … ») ; vérifier aussi le
  push-to-talk « Micro prêt » décoché (chemin navigateur). Commit après accord.

### 2026-10-17 — Ingénieur vocal : plus de message d'erreur technique lu à la radio

**Constat** : une question libre partait au Coach IA, l'appel échouait (modèle retiré,
404) et `ask.ts` lisait à la radio le message écran `coach.errModel` (« … Configuration →
Coach IA → Modèle (lien …) »). Rien ne s'affichait à l'écran. Même chose quand la capture ou
la reconnaissance vocale échouait (`useCoachVoice.ts`).

- ✅ **Tri des causes, module pur** `src/lib/ai/errorKind.ts` (`aiErrorKind` : model, key,
  quota, rate, server, network, other) ; `friendlyError` (coach.ts) s'en sert, messages
  inchangés.
- ✅ **Radio** : phrases courtes à variantes « A | B | C » (`VariantPicker`), via
  `radioLine` (ask.ts) : `coach.voiceUnclear` (rien reconnu, transcription vide, capture en
  échec) et `coach.voiceUnavailable` (coach IA en échec). **Rappel de cause dit une seule
  fois** pour modèle (`coach.voiceHintModel`) et clé (`coach.voiceHintKey`)
  (`src/lib/engineer/radioErrors.ts`) ; redit seulement après une réponse IA réussie.
- ✅ **Écran** : le message détaillé passe en `toastError` (rien de perdu) ; le testeur
  « Tester l'ingénieur » de la Config affiche toujours ce détail.
- ✅ 5 langues, changelog 1.0.10 (corrigé), test `radio — phrases d'échec` (42
  vérifications : causes, rappel unique, 3 variantes courtes par langue). `tsc -b`, ESLint,
  `npm test` (3767) propres. Travail sur `feat/veille-pistes` (demande de la session
  principale), non commité.
- ✅ **Fausses détections du mot déclencheur** (retour utilisateur : « je ne lui parle pas
  et Piper me dit qu'il ne peut pas répondre »). Le guet Vosk à grammaire fermée
  `[mot, "[unk]"]` prend souvent une autre voix pour le mot ; la dictée libre qui suit
  (« douze pour cent ») partait quand même, car `after_wake` renvoyait la dictée entière
  sans le mot. `after_wake` → `Option` : `None` si le mot (à « s/e/es » près) n'est pas
  dans la dictée libre → `wake-timeout`, rien n'est envoyé (voice_input.rs + test Rust).
- ✅ **Voix IA en ligne** : accusés `coach.voiceAck1-3`, `voiceUnclear`, `voiceUnavailable`,
  `voiceHintModel/Key` ajoutés à « Préparer la voix » (`CLOUD_PREP_ANSWER_KEYS`, clés i18n
  complètes) ; les phrases d'échec passent par `announceAnswer` (voix en ligne, cache
  sinon direct) ; l'accusé reste `announce` (instantané : préparé → voix IA, sinon Piper).
- ✅ **Validé par l'utilisateur** (app de dev) : plus de réponse fantôme quand il ne parle
  pas ; « ingénieur… raclette » → phrase courte + toast détaillé (modèle retiré).
- 📋 **Prochaine étape** : mettre à jour le modèle du Coach IA (Configuration → Coach IA →
  Modèle) ; relancer « Préparer la voix » pour que les réponses de l'ingénieur passent en
  voix IA.

### 2026-10-17 — Records et repères dits par l'ingénieur, lien de téléchargement OpenKneeboard

- ✅ **Annonces** : avec les annonces vocales de l'ingénieur actives (même règle que
  `RaceEngineerHost` : interrupteur, partout ou page Live), les records au volant (perso,
  catégorie en séance, communauté) et la confirmation d'un repère de revue sont **dits**
  (`live.vRecord*`, `live.vReviewMark`, 3 variantes, `engineer/sideCallouts.ts`) ; sinon
  les bips d'avant restent. Ces 4 phrases sont dans « Préparer la voix » IA
  (`CLOUD_PREP_EXTRA_KEYS`), tests de cohérence dans `radio.suite.ts`.
- ✅ **OpenKneeboard** : lien vers sa page de téléchargement (Overlays → Widgets par adresse,
  page `127.0.0.1:8791`, outil manquant dans Outils & diagnostic) + note : il exige l'UAC de
  Windows activé (réglage laissé à l'utilisateur).
- ✅ Commits sur `feat/veille-pistes`, un par sujet : micro, phrases radio, annonces
  vocales / OpenKneeboard, analyse des overlays.
- 📋 **Prochaine étape** : en jeu, voix active : battre son record perso (phrase dite, pas
  de bip), poser un repère (« Repère noté ») ; voix coupée : retour des bips.

### 2026-10-17 — Veille (REA, aucun code modifié)

- ✅ **Méthode** : REA `analyze_javascript_application` (overlay_host_window + chunks) ; le
  `css-loader` a laissé le **SCSS d'origine** dans les source maps → 290 fichiers de style
  relus (hors dépôt, `C:\tmp\rl_design_out\scss`, lecture seule, rien à reprendre tel quel).
  Capture REA en direct impossible : les overlays reçoivent leurs données par
- ✅ **Système visuel observé** : React + SCSS ; unité unique `pxToEmRel(px)` (= px/14 em,
  2 341 usages) → tout l'overlay se met à l'échelle avec `font-size` ; thèmes par variables
  CSS (`data-theme`), densités compact/comfortable/cosy (26/30/34 px de ligne) ; police
  quasi unique Montserrat (graisses), chiffres `tabular-nums` (130) ; palette serrée
  (rouge marque, cyan, violet record de séance `#dd61ff`, vert record perso `#81ff61`, rouge
  `#ff4747`, gris 101010→e0e0e0) ; **texture « carbone »** = 2 `linear-gradient` à ±45° de
  4,24 px en pseudo-éléments, masqués en fondu vertical ; **lignes « Lumina »** : fond
  `linear-gradient(108deg, couleur de classe → fond)` sur ~90 px, liseré 1 px blanc 10 % en
  haut et 1 px noir 90 % en bas ; rayons 1-2 px (pas d'arrondis larges) ; animations de record
  (fond qui se remplit en largeur puis vire au vert/violet), apparition glissée 1,5 s ;
  graphes Delta Trace / pédales en **Canvas 2D maison** (HiDPI, dégradés, `shadowBlur`),
  carte en SVG + `drop-shadow`.
- 📋 **Prochaine étape** : choix utilisateur des pistes graphiques (rapport du 2026-10-17 en
  chat) ; rien n'est implémenté.

### 2026-10-17 — Les 13 pistes, en une passe, sur `feat/veille-pistes`

**Demande** : « fais tout sur une branche séparée, en une passe ; pose les questions
avant ». Réponses : les 13 pistes ; VR = OpenKneeboard seul (piste 3, couche OpenXR
maison, **exclue**) ; branche + un commit par lot ; tout désactivé par défaut.

- ✅ `64a0a4f` **Pistes 1-2** — widgets servis par adresse locale (127.0.0.1:8791,
  WebSocket RFC 6455 maison, lecture seule), page widget autonome `?w=<id>` (fond
  transparent/opaque, échelle, `SetPreferredPixelSize` pour OpenKneeboard), section
  « Widgets par adresse » de `/overlays` avec pas-à-pas OpenKneeboard et OBS.
- ✅ `04eee9a` **Serveur communautaire** — `insights.ts` : `/tiers` (référence = moyenne
  des 5 meilleurs pilotes, version la plus récente), `/cars` (index voitures, moyenne des
  3 meilleurs par voiture), `/patch` (écart médian par pilote entre 2 versions),
  `POST /briefing` (noms dans le corps ; anonymes jamais renvoyés), `/rival` + opt-in
  `PATCH /me {rival}` (migration 6 `rival_pairs`, appariement hebdo par indice de rythme,
  3/1/0 points sur 12 semaines, export RGPD). 51 tests PGlite.
- ✅ `4103b36` **Pistes 4-5-11-13 (app)** — source des paliers au choix (ohne_speed par
  défaut, base communautaire avec repli sur la feuille), onglets Classement « Index
  voitures », « Effet du patch », « Rival de la semaine » (option `community_insights`),
  briefing des adversaires dans Live › Classement (option `live_briefing`).
- ✅ `fe9fe6a` **Piste 7** — « Points faibles du tour » en télémétrie (1 à 5 zones,
  `analyzeLap(…, {focusCount})`, défaut 3 = inchangé), bouton « comparer à mon meilleur
  tour » (la référence reste choisie par l'utilisateur).
- ✅ `9aa475a` **Pistes 6-8-9-10-12** — `<ServerName>`/`<Dedicated>` lus et stockés
  (`xml_index`, migration + schéma), badge « tours comparables » ; onglet « Régularité » ;
  bips de record (1/2/3, `recordBeeps`) ; repères de revue (raccourci + 2ᵉ bouton volant
  via `wheel_watch_mark`, sans toucher au PTT ; stockés `review_marks`, listés dans
  Incidents) ; catégorie Configuration « Outils & diagnostic » (`tools.rs` : lanceur avec
  LMU via ToolHelp32, fermeture douce des seuls outils lancés ; diagnostic en lecture seule
  : dossier, plugin présent+activé, `Config_DX11.ini` WindowedMode/Borderless/VSyncMode,
  API REST si le jeu tourne, OpenKneeboard, versions). Options dans Configuration ›
  Préférences (`lib/configFlag.ts`).
- ✅ Vérifié : `npm test` 3725 (suite `veille` ajoutée), `cargo test --lib` 109, tests
  serveur 51 + typecheck, `npx tsc -b`, ESLint, `npm run build`.
- ⏳ Non vérifié : rien en jeu ni dans l'app réelle (une instance de l'app tournait :
  `cargo clippy`/`cargo check` complets bloqués par une DLL verrouillée, os 32 — les
  tests compilent toute la lib). Mapping Config_DX11 → modes du jeu déduit ; chemins
  d'installation d'OpenKneeboard non confirmés (pas installé ici). Serveur à déployer.
- 📋 **Prochaine étape** : relecture par l'utilisateur ; tests en jeu
  (`VALIDATION-EN-JEU.md` § Veille) ; déployer le serveur ; puis fusion dans `main`.

### 2026-10-17 — Veille (site + MSR Connector 3.0.95) — analyse REA, aucun code modifié

dans son Chrome) et l'exe installé (`%LOCALAPPDATA%\Programs\MSRConnector`).

**Méthode** : bundle .NET single-file extrait par script (520 fichiers, rien exécuté) →
REA `inspect_managed_members` sur les 7 assemblies `MsrConnector.*` ; site : 29 pages lues
par requêtes GET same-origin (hors déconnexion, aucun formulaire soumis) + capture REA
`capture_browser_scenario` non connectée (tout redirige vers le login, API publique
`/api/stats.php`). Exe **non signé**, .NET 8, WinForms (fenêtre) + WPF (overlays) + WebView2.

**MSR Connector** ([O] observé / [D] déduit) :
- ✅ Données : **uniquement le plugin rF2** (`$rFactor2SMMP_Scoring/Telemetry/Extended$`), pas
  `LMU_Data` ; il **installe lui-même** la DLL du plugin et patche `CustomPluginVariables.JSON`.
  Pas de lecture des XML. Détection de tour par sondage 100 ms (`TotalLaps`/`LastLapTime`,
  10 s ≤ tour ≤ 10 min) ; « valide » = simplement pas au stand [D].
- ✅ **API REST du jeu** : lit `GetGameState`, `sessionInfo`, `SESSSET_cut_rules` et, au menu,
  **écrit** `POST /rest/sessions/settings` pour forcer les règles de cut « Default/Strict » ;
  tour bloqué si cuts laxistes. Le serveur classe officiel / non officiel (online, IP:port du
  serveur, type de séance, aides TC/ABS/SC, version du jeu, pneus, carburant).
- ✅ Envoi : file SQLite `pending_laps` (WAL, rejet permanent vs transitoire, N essais) →
  `POST /api/submit_lap.php` (réponse : PB, record voiture, record de classe). Clé API
  chiffrée DPAPI, en-tête `X-API-Key`, version minimale imposée (`X-Connector-Version`, 403).
  ⚠️ Pas de signature des tours ; clé API aussi passée en clair dans des URL.
- ✅ **Bips** au volant après chaque tour : 1 = record perso, 2 = record de catégorie,
  3 = « MASTER » (meilleur chrono de la catégorie). Pas de TTS.
- ✅ Overlays écran (7) : Pilote (dernier tour, PB, record de catégorie + détenteur, rang),
  Meilleurs temps (autour de soi), Carrière, Connexion, **« Delta cover »** (rectangle opaque
  qui masque le delta du jeu), **Race Control** et **Race Radio** (pages web distantes en
  WebView2). Fenêtres transparentes topmost, pas de click-through.
- ✅ **Direction de course en ligne** : flux **Mercure (SSE)** avec JWT court (drapeaux
  verts/jaunes/FCY/VSC/rouge, pit ouvert/fermé, messages info/avertissement/pénalité) ;
  **radio pilote ↔ direction de course** : push-to-talk sur bouton volant (DirectInput),
  10 s max, upload `audio/webm` ; **relais de positions** : un seul client par course,
  désigné par le serveur, envoie toutes les 500 ms les positions X/Z, vitesse, place, stand
  de tous les pilotes → carte live de la direction de course.
- ✅ **VR = OpenVR seulement** (`OpenVR.NET`, pas d'OpenXR) et **seulement Race Control + Race
  Radio** : capture de la WebView2 ~3 fois/s (`CapturePreviewAsync` → PNG → `SetOverlayRaw`),
  ancrage tête ou fixe (pose capturée au recentrage), largeur/avance/hauteur/côté réglables,
  manifeste SteamVR enregistré. Rudimentaire comparé à une couche OpenXR.
- ✅ Diagnostic auto-réparateur (DLL bloquée « Mark of the Web », copie « (1).dll », JSON mal
  encodé, VC++ 2013, double install) + rapport envoyé au serveur ; démarrage avec Windows,
  surveillance de LMU, canal testeur, normalisation des noms de voitures (regex).

- Classement hotlap (catégories HY/P2/P2 ELMS/P3/GT3/GTE, filtres sec/pluie, online/local,
  P/Q/R, **seuls les tours sur serveurs officiels comptent**, colonne règle de cut, tour
  optimal, pneus ; demande de correction de voiture avec capture) ; records officiels,
  palmarès, matrice, **infographies/cartes à partager** (MSR Cards) ; classement par nation
  et par équipe.
- **Rival** : duel hebdomadaire automatique entre pilotes de même niveau (appariement le
  mardi, +3/+1/0, bonus Daily Race, 75 %/50 % si l'adversaire ne roule pas), classement
  cumulé sur 12 semaines, « Rival Mates » entre amis.
- **MSR Index** : indice pilote 0–999 (1 point = 0,01 % d'écart au temps de référence mondial,
  dès 5 combos circuit + catégorie) et classement d'équipes (moyenne des 5 meilleurs).
- **Progression** : pace, régularité (écart-type, % de tours à < 1 s du meilleur, conversion
  < 0,3/0,5/1 s), stabilité par secteur, temps théorique, « pilote à battre », delta vs top 10 %,
  « coach virtuel ». **Comparateur** pilote vs pilote. **BOP** : effet réel d'un patch
  (V1.2.3 → V1.2.4) par comparaison pilote à pilote.
- Défis hebdomadaires sur les courses officielles, calendrier des courses LMU (compte à
  rebours), statistiques Steam du jeu, 34 tracés de circuits avec secteurs, OhneSpeed
  (diffusé avec accord de l'auteur), **Guardian** (quarantaine des chronos suspects),
  **pack vocal CrewChief en français**, Draft/Coop (recrutement d'équipes, endurance
  6/12/24 h), gestion d'Opens et championnats, **Race Control Academy** (Rookie → Spotter →
  Commissaire → Directeur de course), Event Crew, boîte aux lettres, suggestions avec votes,
  profil (matériel, casque, réseaux, export RGPD, suppression de compte).

1. **Bips de record** au volant (1/2/3) — trivial avec notre audio ; option dans la voix.
2. **Tour « comparable »** : lire `SESSSET_cut_rules` / online / serveur (lecture seule, sans
   rien imposer au jeu — notre REST reste en lecture) et étiqueter chaque tour ; filtre
   « tours comparables » dans `/records` et `/classement`. À vérifier : ce qu'on stocke déjà.
3. **Régularité / conversion** dans le profil ou le détail de session (écart-type, % de tours
   à < 0,3/0,5/1 s du meilleur, secteur le plus instable) — si absent.
4. **Rival hebdomadaire** sur notre base communautaire (appariement par palier).
5. **Effet d'un patch** (BOP) : comparaison avant/après par pilote ayant roulé sur les deux
   versions — nous stockons déjà la version du jeu.
6. **Assistant de diagnostic** qui répare (plugin bloqué MOTW, JSON, doublons).
7. **Cartes à partager** (image de record) depuis `/records`.
- ℹ️ Notre avantage : ingénieur vocal complet, télémétrie DuckDB, données `LMU_Data`
  (énergie virtuelle, ABS/TC…) que MSR n'utilise pas.

### 2026-10-17 — Veille VR 3.0.12 + pitlane (classement) — analyse REA, aucun code modifié

la vidéo de présentation, et `lmulead.pitlane.gr` pour la partie classement ; en tirer
des idées pour la communauté. Rien n'est repris de leur code (règle veille, §2).

**Méthode** : REA `analyze_javascript_application` (app Electron, 112 fichiers, couverture
partielle : main et grosses fenêtres en bytecode V8 `.jsc`) ; `inspect_pe_resources` +
imports/exports/chaînes PE pour les binaires VR (pas de Ghidra installé → pas de
pseudo-code, l'architecture se lit sans) ; `capture_browser_scenario` pour pitlane
(réseau + accessibilité) ; doc et vidéo lues dans le navigateur (chapitres + description,
sous-titres non récupérés).

- ✅ **Deux pièces, toutes deux signées** (Authenticode valide, Sectigo, « Pace Engineering
  **couche OpenXR implicite** enregistrée dans `HKLM\SOFTWARE\Khronos\OpenXR\1\ApiLayers\Implicit`
  `OnAcceleratedPaint`) et charge **les mêmes pages web que les overlays écran/OBS**
  « TRANSFORM POSITION / ADJUST » en édition). Limite 60 FPS (`chromiumFrameRateLimit`),
  `resolutionScale` (utile surtout Varjo).
- ✅ **Transport vers le jeu** : mémoire partagée (PID du « feeder » + keepalive : la couche
  retire les overlays si le process meurt) + **textures D3D11 partagées et fences**
  (`DuplicateHandle`, `OpenSharedResource1`, `OpenSharedFence`). Dans `xrEndFrame`, la couche
  crée un swapchain par overlay et **ajoute un `XrCompositionLayerQuad`** aux couches du jeu.
  Espaces VIEW (head-locked) / LOCAL / STAGE (world-locked) ; option `useWorldLockedPositions`
  = contournement d'un bug Varjo Base ≥ 4.4. **Jeux D3D11 uniquement** (« Game is not
  supported: not D3D11 ») — LMU est en D3D11.
- ✅ **SteamVR** : chemin séparé via `openvr_api.dll` / `IVROverlay` (`SetOverlayTransformAbsolute`,
  `…TrackedDeviceRelative`, courbure, alpha). La doc annonce OpenXR + OpenVR + OpenComposite.
- ✅ **Abonnement** : l'exe *et* la DLL vérifient l'abonnement « Professional » par WinHTTP ;
- ✅ **Origine** : licence tierce « OpenKneeboard » (Fred Emmott) **concédée uniquement pour
  réutilisable chez nous.
  pied de page ; raccourcis **Toggle VR** et **Recentrer** (à mettre sur le volant, *même
  bouton que le recentrage du jeu*) ; **mode édition** clavier/souris (Tab entrer, Espace
  overlay suivant, M position/ajustement, molette = transparence, Échap ×5 = sortie de
  secours qui libère les hooks) ; **overlay d'accueil** qui s'estompe ; **jeux d'overlays**
  (« sets ») par jeu, commutables par raccourci même en course ; **transparence selon le
  regard** (distance angulaire au rayon de vue, début/fin, opacité mini) ; démarrage auto
  avec cette couche **signée** injectée dans le jeu → fort indice qu'Easy Anti-Cheat tolère
  une couche OpenXR implicite **signée** dans LMU. Lève en partie l'inconnue de l'option A
  (étude du 2026-09-23) *à condition d'avoir un certificat de signature de code*. À confirmer
  par le test Pimax prévu (☐ toujours pas fait).

- Architecture : Electron + bytenode ; serveur local `:8080` (overlays par URL, `/api/command`,
  `/api/status`, WebSocket `/ws/status` pour Stream Deck) ; QR code pour ouvrir un overlay sur
  tablette ; chaque overlay = source navigateur OBS (double PC : remplacer `localhost` par l'IP).
  standard), mémoire `$lmuSMMP_*$` (Telemetry, Scoring, Rules, Extended, Graphics, PitInfo,
  Weather…), API REST `:6397` (`/rest/watch/trackmap`, `/rest/strategy/usage`,
  `/rest/garage/UIScreen/RepairAndRefuel`, `/rest/watch/focus`) ; borderless exigé (lecture
  regex de `Config_DX11.ini`).
- 45 overlays : Standings (multiclasse, SOF, **Virtual Energy NRG**, Race Briefing), Relative,
  Track map (121 réglages), Mini/Flat map, Input telemetry (comparaison PB/ami/percentile),
  **Delta Trace** (delta sur tout le tour + **« Weak Spot »** 1–5 zones à travailler), Delta bar,
  Fuel calculator (+ **partage carburant** d'équipe par jeton), Pitbox helper, Head-to-head,
  Radar / Blind spot / Overtake alert (classe plus rapide), Flags, Weather, G-meter, Data blocks
  (~80 widgets)… ; aperçus non sortis : Trend chart, Race Control Info, Battle prediction.
- **Race Events** : chronologie incidents / dépassements / sorties / stands / drapeaux +
  **« Review Mark »** posé par raccourci, clic → saut dans le replay.
- Communauté : amis, **driver tags** (CLEAN, DIRTY, RIVAL… + notes, vus dans Standings/Relative),
  layouts communautaires publiables.
- Layouts : éditeur par écran, **règles d'activation auto** (classe, voiture, type de session,
  spectateur). **Tools Manager** : lance/ferme SimHub, Crew Chief, Fanatec, MOZA… avec la sim.
- `graphics.exe` : lit (sans modifier) les réglages GPU NVIDIA/AMD par jeu (VSync, low latency,
  G-Sync, limiteur) dont `Le Mans Ultimate.exe` → diagnostic « Game Setup ».
- Streaming : chat Twitch/YouTube, StatBot `!rl`, Chat Race, garage cover, visualiseur micro.
- **Aucun spotter vocal ni TTS** (Crew Chief seulement en outil externe) → notre ingénieur
  vocal reste un net avantage.
- Modèle : gratuit limité / **Pro** (tous overlays, layouts, Race Briefing, fuel sharing,
  **VR**). 17 langues. Mode démo par enregistrement iRacing rejoué (`demodata/race.json`).

**pitlane (lmulead.pitlane.gr) — classement** (capture REA, API JSON publique) :
- ✅ API : `/api/v1/meta` (saisons, classes, circuits/variantes, paliers), `/api/v1/board?track&layout&class`
  (lignes : pilote Steam, vérifié, voiture, tour + S1/S2/S3, écart, **air/piste/pluie/mouillé/grip**,
  version du jeu, date), `/api/v1/tiers?class`, `/api/v1/cars?class`, `/api/v1/me` ; connexion Steam.
- ✅ **Paliers auto** : référence = **moyenne des 5 meilleurs tours valides** de la classe sur la
  variante (se recale seule après chaque patch) ; seuils ALIEN 100,5 % · COMPETITIVE 101,5 % ·
  GOOD 102,5 % · MIDPACK 104 % · TAIL-ENDER 107 % ; « PROVISIONAL » si trop peu de pilotes ;
  calculateur « tape ton temps → ton palier » sans uploader.
- ✅ **Car Index** : chaque voiture d'une classe sur chaque circuit en % de la plus rapide,
  moyenne + pire circuit → quelle voiture choisir.
- ✅ Tour optimal (meilleurs secteurs), vues Tour / Podium / Cartes, saisons (« Season 1 »
  depuis le 2026-10-14), uploader tray de 80 Ko non signé qui lit les XML de résultats.
  Volume encore faible (4–14 entrées par circuit).
- ℹ️ Notre `/classement` couvre déjà : paliers (ohne_speed), percentiles/distribution,
  comparaison avec tour optimal, filtre version, provisoire. Manquent : paliers *calculés sur
  notre base*, Car Index, conditions du tour, calculateur manuel.

**Pistes retenues pour nous** (classées par effet pour la communauté — à valider) :
1. **Widgets servis par URL locale + WebSocket** (déjà prévu 2026-09-23) : une seule brique
   débloque **la VR (OpenKneeboard Web Dashboards)**, **OBS** (streamers), **tablette/2ᵉ écran**
   (la régie existe déjà en HTTP pur, port 8790 → y ajouter une route par widget, loopback, et
   un push WebSocket de `live-data`) + une classe `vr` (marges, pas d'ombres, contraste).
2. **VR niveau 1 = OpenKneeboard** (zéro DLL chez nous) : section « VR » dans `/overlays` avec
   URLs à copier, guide pas à pas, raccourcis Recentrer / Afficher-masquer, lancement auto
   d'OpenKneeboard avec LMU.
3. **VR niveau 2 = compagnon natif signé** (seulement si certificat + test EAC OK) : process
   séparé qui rend les widgets hors écran + couche OpenXR implicite D3D11 (un quad par widget,
   textures partagées + fences, keepalive) + overlay OpenVR pour SteamVR ; mode édition,
   sets, transparence selon le regard, overlay d'accueil, sortie de secours.
4. Classement : **paliers calculés sur notre base** (top N, recalage par version, l'ancien
   barème ohne_speed reste choisissable), **Index voitures**, conditions du tour,
   calculateur de palier manuel.
5. **Points faibles du tour** (style « Weak Spot ») : 1–5 zones où l'on perd le plus face à la
   référence — à recouper avec le coach par virage existant.
6. **Repères de revue** : bouton volant « marquer ce moment » pendant la course → liste
   horodatée dans le détail de session (avec incidents, limites de piste, stands).
7. **Briefing adversaires** : palier communautaire / historique des pilotes du lobby avant la
   course (base communautaire opt-in).
8. **Notes sur les pilotes** (propre / dangereux / rival) visibles dans le live.
9. **Partage énergie/carburant d'équipe** en endurance (relié à T15 Social).
10. **Lanceur d'outils** (OpenKneeboard, SimHub, Crew Chief… avec LMU) et **diagnostic PC**
    (borderless, VSync, limiteur) en lecture seule.
- ❌ Écarté : mode démo à données simulées (décision « pas de données mockées » ; un rejeu
  de *vraies* sessions reste possible via le banc de rejeu).
- 📋 **Prochaine étape** : choix utilisateur des pistes ; pour la VR, faire enfin le test
  implémenter la piste 1 (prérequis commun à toutes les variantes VR).

### 2026-10-16 — Tout fusionné dans `main` ; on ne travaille plus que sur `main`

**Demande** : « fusionne tout et ne travaille que sur main ».

- ✅ `main` avancée sur `feat/coach-audio` (`3434d59`), dossier principal passé sur `main`, puis
  fusion des variantes (`claude/reverent-jackson-5325c8`, `872b014`) ; conflit du journal : toutes
  les entrées gardées. Seule `v1-legacy` reste à part (voulu).
- ✅ **Décision** : désormais, tout le travail se fait directement sur `main` dans le dossier
  principal (plus de branche `feat/*` ni de worktree, sauf demande explicite).
- 📋 **Prochaine étape** : relancer « Préparer la voix » (nouvelles variantes à générer), écouter en
  jeu le coach par virage et les annonces fréquentes.

### 2026-10-16 — « Préparer la voix » : plus d'arrêt sur « error decoding response body »

**Signalé** : Cartesia (sonic-3.6), 434 phrases dont 376 morceaux ; la préparation s'arrête au bout
d'un moment (« Internal error: voix en ligne: error decoding response body »), 320 restantes.

- ✅ Cause : reqwest annonce un **délai dépassé pendant la lecture du corps** par ce message. 3 requêtes
  en parallèle + délai 15 s : dès que le fournisseur ralentit (limite de débit), deux échecs et la pause
  de 60 s coupaient la préparation.
- ✅ `tts_cloud.rs` : `net_error` (délai → « délai dépassé (le fournisseur répond trop lentement) »,
  sinon cause d'origine ajoutée) ; `synth_timeout` borné à 1-60 s (test `synth_timeout_bounds`).
- ✅ `cloudVoice.ts` : préparation à 30 s par phrase ; échec → nouvel essai après 3 s et passage à une
  seule requête à la fois ; ses échecs ne déclenchent plus la pause de la voix en course (option
  `prep`) ; arrêt seulement après 2 phrases ratées d'affilée malgré le nouvel essai.
- ✅ npm, tsc, eslint ; cargo dans un dossier target séparé (l'app ouverte verrouille le principal).
  Changelog 1.0.10.
- ✅ Question « il devrait reprendre là où il manque des choses ? » : c'était déjà le cas (`planCloudPrep`
  n'envoie que les clés absentes du cache), mais la barre repartait de 0/N. `CloudPrepState.ready` +
  texte « reprise : N déjà prêtes, pas renvoyées » (5 langues).
- ✅ « Pourquoi je ne peux pas préparer ? » (434/434 prêtes, bouton grisé) : repère vert « Voix prête »
  (icône coche) à la place du bouton, info-bulle « rien à générer… » (`CloudVoicePrepare.tsx`, 5 langues).
- 📋 **Prochaine étape** : relancer « Préparer la voix » (reprend les 320 restantes) avec l'app
  relancée (le changement Rust demande une recompilation).

### 2026-10-16 — « Tester l'IA » et le point de course lus par la voix IA

**Demande** : « comment tester avec la voix IA car là ça utilise Piper » (bouton « Tester l'IA » du Coach IA).

- ✅ `ConfigV2.tsx` : la réponse de test passe par `announceAnswer` (voix IA en direct si active, Piper
  en secours) au lieu de `announce` (mode « cache » : un texte unique n'y est jamais → Piper).
- ✅ `useSpotter.ts` : le point de course de la touche Statut, réponse à une demande du pilote, idem.
  Les messages d'erreur et « Répète » restent sur `announce` (alerte possible).
- ✅ tsc, eslint, npm. Changelog 1.0.10 (5 langues).
- 📋 **Prochaine étape** : cliquer « Tester l'IA » avec la voix IA activée et vérifier le timbre.

### 2026-10-16 — Profil : menus Saison à la largeur du contenu ; avatar à gauche du pied de page

**Demandes** : « les menus ne sont pas adaptés à l'app » (filtres Saison tronqués, sous-titre qui
citait encore carte récap et championnats) ; « mets le logo plutôt à gauche devant le numéro de version ».

- ✅ `ProfileCareer.tsx` : filtres année / en ligne / classe sans largeur fixe (comme les filtres de
  Records), libellés accessibles ; sous-titre `career.subtitle` mis à jour (5 langues).
- ✅ `Footer.tsx` : avatar (easter egg) déplacé devant « LMU Stats Viewer · vX ».
  Puis, à la demande (« entre GitHub et Buy me a coffee, pas plus haut que le Buy me ») : placé entre
  les deux liens, `h-7` (hauteur du bouton jaune), plus de grossissement au survol (rotation seule).
- 📋 **Prochaine étape** : coup d'œil dans l'app (Profil → Saison, pied de page).

### 2026-10-16 — Voix IA : voix choisie visible, banc d'écoute plus clair

**Demandes** : « on ne voit pas la voix que l'on a sélectionnée » ; « pourquoi tout n'est pas fait en
IA ? » (banc : alertes en « Piper — pas encore préparée », toast « Rien à jouer… »).

- ✅ Cause du « pas tout en IA » : la seule préparation faite l'a été dans l'ancienne version (36
  phrases d'information) ; les gabarits urgents et les morceaux ne sont générés qu'en relançant
  « Préparer la voix » dans la version actuelle. Rien de cassé.
- ✅ `CloudVoiceSettings.tsx` : le champ de recherche affiche la voix retenue (texte normal), taper
  cherche toujours. `CloudVoiceBench.tsx` : « Préparer la voix » en tête du banc ; bouton IA grisé tant
  que la phrase n'est pas en cache (info-bulle explicite) ; toasts distincts IA / Piper (5 langues).
- ✅ `isFixedPhrase` : plafond 70 → 160 caractères (la question `vAskLapPref`, 88 caractères, était
  « dite en direct » faute d'être préparable). npm 2555, tsc, eslint. Changelog 1.0.10.
- 📋 **Prochaine étape** : relancer « Préparer la voix » dans l'app, vérifier le banc (alertes et
  spotter en « Voix IA (cache) », phrases chiffrées « Assemblée »).

### 2026-10-16 — Profil : sans carte récap ni championnats ; avatar du pied de page sans cercle

**Demande** : « n'entoure pas le logo et supprime Championnats et Carte récap du profil ».

- ✅ `ProfileCareer.tsx` : la section Saison garde temps forts, progression et défaut récurrent
  (pleine largeur) ; `WrappedCard` et `Championships` retirés. Logique conservée (`lib/career.ts`,
  `lib/wrappedCard.ts`, tests `plan.suite.ts`) ; les championnats déjà saisis restent dans la config
  (`championships`). Changelog 1.0.10 (entrée Saison, pas encore sortie) raccourcie, 5 langues.
- ✅ `Footer.tsx` : avatar (easter egg) sans anneau orange ni ombre ; anneau seulement au focus clavier.
- 📋 **Prochaine étape** : vérifier le Profil et le pied de page dans l'app.

### 2026-10-16 — Annonces moins rébarbatives : variantes « A | B | C » sur 38 gabarits

**Demande** (mainteneur) : « il faudrait plusieurs variantes pour certains messages pour éviter que ce
soit rebarbatif ».

- ✅ 38 gabarits `live.v*` passent à 2–3 formulations dans les 5 langues (la 1ʳᵉ = l'ancien texte) :
  coach par virage (`vCornerBrakeEarly/Late`, `OverSlow`, `LateThrottle`, `EntryFast`, `GripUnused`,
  `NoTrail`, `Lockup`, `Wheelspin`, `Clean`, `Resolved`, `Consistency`, `vDrillClean/Streak`), delta,
  secteur perdu, écarts (`vClosing*`, `vPullingAway`, `vDroppingBehind`, `vFasterBehind`, `vGapLeader`),
  carburant, temps restant, pneus, freins, pluie, drapeau bleu, mi-course, dernière minute, demande
  d'arrêt, ravitaillement ; `vBoxBox` / `vPuncture` : 2 formulations très proches. Inchangés (réflexe =
  même phrase) : `vSpot*`, `vFlagYellow`, `vFlagFcy`, `vFlagStopped`.
- ✅ **Bug trouvé** : le coach par virage (`useCornerCoach.ts`) ne tirait aucune variante — un gabarit
  « A | B » (personnalisé par l'utilisateur) était lu avec ses `|`. Il a maintenant son `VariantPicker`
  (remis à zéro à chaque démarrage du service) sur tous ses chemins (conseil, drill, débrief, stint,
  risque, rappel) ; les callouts prédictifs pré-synthétisent chaque variante. Idem : préchauffage Piper
  des alertes (`PREWARM_KEYS`, une entrée par variante) et réponse « coach-moi » (`answers.ts`, 1ʳᵉ
  formulation).
- ✅ « Préparer la voix » et l'assemblage des phrases chiffrées passaient déjà par `splitVariants` :
  chaque formulation est préparée / assemblable (test de couverture existant vert). Inventaire des
  morceaux ≈ 420 / ≤ 6 900 caractères par langue (plafonds du test : 700 / 10 000).
- ✅ Test `variantTemplatesSuite` (suite radio) : mêmes `{{variables}}` dans chaque variante, ≤ 3
  variantes, réflexes sans variante, ≤ 2 pour box box / crevaison, ≥ 40 gabarits à variantes et la même
  liste dans les 5 langues. `npm test` 3694 OK, tsc, eslint. Changelog 1.0.10 (« improved »).
- 📋 **Prochaine étape** : écouter en jeu (Piper puis voix IA après « Préparer la voix ») une séance
  de coach par virage et une course : vérifier que l'alternance s'entend et qu'aucune formulation ne
  sonne faux (surtout DE/ES/IT, rédigées sans relecture native) ; ajuster les formulations dans les
  fichiers i18n si besoin.

### 2026-10-16 — Tout fusionné : `feat/coach-audio` = `main`

**Demande** : « merge et commit tout ».

- ✅ Branches déjà dans `main` (vérifié avec `git branch --no-merged main`) : pont REST au garage
  (`ba912fe`, `981272a`), voix IA qui dit tout (`9f28887`), annonces chiffrées assemblées (`3291dad`),
  banc d'écoute (`beb5246`), section « Coach IA » (`1c4c872`). Seule `v1-legacy` reste à part (voulu).
- ✅ Entrée de veille « 4ᵉ passe REA » (non commitée dans le dossier principal) commitée (`f39db03`),
  puis `main` fusionnée dans `feat/coach-audio` (conflit du journal : toutes les entrées gardées) et
  `main` avancée au même commit.
- 📋 **Prochaine étape** : validation en jeu du banc d'écoute et de la voix IA après « Préparer la
  voix » ; pont REST au garage (ouverture de séance au box, pause, menus) ; nettoyer les worktrees
  `_LMU_V3-garage-gate` et `_LMU_V3-voice-all` (`git worktree remove`) une fois validé.

### 2026-10-16 — Config : section « Coach IA » (sans « Voix IA »)

**Demande** : « il ne faut pas mettre coach IA / voix IA car les réglages de la voix IA sont dans voix ».

- ✅ Libellé `config.aiCoach` : « Coach IA » / « AI Coach » / « Coach IA » / « KI-Coach » / « Coach IA »
  (avant : « Coach / Voix IA »…). La voix IA en ligne reste dans Audio / Voix. Entrée changelog 1.0.10
  du renommage précédent corrigée (version pas encore sortie).
- 📋 **Prochaine étape** : compiler l'app depuis `main` et valider en jeu la voix IA (préparer, banc
  d'écoute, une alerte, un message chiffré).

### 2026-10-16 — Toutes les branches fusionnées dans `main` (2ᵉ passe)

**Demande** : « merge toutes les branches ».

- ✅ `main` ← `claude/distracted-franklin-e5ed64` (avance rapide : régie tablette, notation des
  annonces, cartes, `integration-veille`, pont REST hors piste) ← `feat/rest-garage-gate` (plaquettes
  au garage, tracé du jeu au box) ← `claude/elastic-bose-a13534` (contient `feat/cloud-voice-all` et
  `feat/coach-audio` : voix IA qui dit tout, annonces chiffrées assemblées, banc d'écoute) ←
  `claude/frosty-agnesi-895f79`. `v1-legacy` toujours exclue. Seules les modifications **commitées**
  sont fusionnées (non commitées laissées en place : `SUIVI.md` du dossier principal, `Cargo.toml` de
  `distracted-franklin`).
- ⚠️ **Deux implémentations du même besoin** (« une seule voix ») : `frosty-agnesi` (réglage `scope`,
  alertes et coach en ligne avec 1,5 s d'attente, spotter pré-synthétisé par requête en arrière-plan)
  et `cloud-voice-all` (`cloudModeFor` : urgent **seulement depuis le cache**, jamais de réseau).
  **Retenu : `cloudModeFor`** (consigne « jamais de requête réseau pour l'urgent », socle des annonces
  chiffrées et du banc). `voiceRoute.ts` retiré ; `scope: "info"` d'une config de développement lu
  comme « Alertes en voix locale ». Repris de `frosty-agnesi` : suivi `inflight` dans `voice.ts`
  (anti-doublon pendant la synthèse, préemption par une annonce plus urgente sans « Je répète » ni
  requête payée deux fois, `cancelSpeech` libère la file), `localOnly` (« Tester » de la voix locale),
  jeton de démarrage du service coach, suite `voice.suite.ts` adaptée (préparation simulée, cas
  « chiffrée assemblée »). Changelog : l'entrée « une seule voix » réécrite en « plus d'annonce en double ».
- ⚠️ Changelog : l'entrée « Données du jeu… hors piste » avait disparu dans une fusion antérieure ;
  rétablie avec le texte à jour (`rest-garage-gate`).
- ✅ Tests : npm 2555, tsc, eslint, `cargo check` (1 avertissement préexistant).
- 📋 **Prochaine étape** : compiler l'app depuis `main` et valider en jeu la voix IA (préparer, banc
  d'écoute, une alerte, un message chiffré) et `VALIDATION-EN-JEU.md`. Les accusés de l'ingénieur
  (« Bien reçu », `coach.voiceAck*`) ne sont pas dans « Préparer la voix » : encore en Piper.

### 2026-10-16 — Voix IA en ligne : banc d'écoute

**Demande** (mainteneur, via la session parente) : « il faudrait avoir une page pour tester et voir ce
que ça donne en local ».

- ✅ `cloudVoiceBench.ts` (pur) : familles du banc (information = `CLOUD_PREP_KEYS`, sécurité / spotter /
  coach = `CLOUD_PREP_ALERT_KEYS`, 8 exemples chiffrés à valeurs modifiables), `benchText`,
  `benchRoute(faits)` → moteur (`cloud` / `assembled` / `piper`) + motif (`cached`, `assembled`,
  `cloudOff`, `alertsLocal`, `notPrepared`, `liveOnly`, `numbersOff`, `notAssemblable`,
  `segmentsMissing`) = ce que `trySynthAndPlay` ferait **réseau coupé**. `assembleAllowed` sorti dans
  `cloudVoicePrep.ts`, partagé avec `voice.ts`.
- ✅ `voice.ts` : `probeCloudPlayback` (mode, présence en cache via `cloudCacheMissing`, morceaux) et
  `playBench(raw, lang, cloud|assembled|piper)` — aucune requête, hors compteur « servies par le cache »
  (`count: false`).
- ✅ `CloudVoiceBench.tsx` : bouton « Banc d'écoute » dans le bloc Voix IA ; phrase libre + priorité,
  familles, badges moteur + motif (morceaux manquants listés), ▶ IA / ▶ Assemblé / ▶ Piper ; seul envoi
  possible : `PrepareVoice` (sorti avec `Row` dans `CloudVoicePrepare.tsx`). Source des gabarits posée
  au chargement du module `stores/app.ts` (et non plus dans le chargement de la config).
- ✅ i18n 5 langues ; changelog 1.0.10 ; tests npm 2212 (verdicts, textes, familles × 5 langues,
  exemples chiffrés assemblables), tsc, eslint. Rendu vérifié dans le navigateur (Tauri simulé, sans
  clé : verdicts « voix IA désactivée »).
- 📋 **Prochaine étape** : dans l'app compilée depuis cette branche, avec une clé : « Préparer la voix »
  depuis le banc, puis ▶ Assemblé sur « Carburant : environ 3 tours restants » et une phrase libre ;
  ajuster `PAUSE_*_MS` / `trimSilence` à l'oreille.

### 2026-10-16 — Voix IA en ligne : annonces chiffrées assemblées par morceaux

**Demande** (via la session « voix IA dit tout ») : « enregistrer la voix pour servir des choses en
local » → les phrases à chiffre (carburant, écarts, positions, tours restants, coach par virage)
étaient toujours dites par Piper en urgent, faute d'être préparables.

- ✅ `cloudVoiceSegments.ts` (pur) : reconnaissance d'une annonce **brute** parmi les gabarits effectifs
  (`live.v*`, `sp*`, `in*`, personnalisés compris, variantes `|`), découpe en parties fixes + valeurs ;
  nombres 0–999 en toutes lettres FR/EN/ES/DE/IT avec accord selon le nom qui suit (une minute, una
  vuelta, eine Runde) ; décimaux (« zéro virgule quatre » d'un morceau sous 10, sinon composés ;
  chiffre par chiffre en EN/DE), signes, suffixe « s », chronos `m:ss.mmm` ; valeurs imbriquées
  (`vLapTime` dans `vGapLeader`, `inMinutes` dans `vRainForecast`) ; annonces fusionnées « A, B »,
  prénom ou « Je répète : » en tête (DP sur les ponctuations, puis sur les mots). Refusés : variables
  `name/driver/cls/what/wheels/marker/sector/car/no`, ordinal collé (« 3ᵉ »), > 999.
  `segmentInventory` : ~360 morceaux / ~5 500 caractères par langue. `trimSilence` + `joinPcm`
  (silence rogné, 20/50/170 ms selon nombre / mot / ponctuation, fondu 6 ms).
- ✅ `voice.ts` : `QueueItem.raw` (texte avant normalisation, conservé par la reprise et « Répète ») ;
  mode `cached` + phrase non fixe → `assembledBuffer` (mémoire ~200 morceaux puis disque via
  `cloudCachedAudioMany` : présence vérifiée d'un coup, aucune requête), sinon Piper (+ compteur
  « relais » si la phrase était assemblable). Réglage `all` : l'information chiffrée essaie l'assemblage
  avant la requête en direct. `prewarmSpeech` charge aussi les morceaux des callouts chiffrés.
  `setCloudSegmentSource(segmentTemplates)` posé dans `stores/app.ts` ; `TTS_WORDS` sorti dans
  `ttsWords.ts` (partagé).
- ✅ « Préparer la voix » : morceaux ajoutés au devis (`cloudSegmentPrepTexts`, `segmentsWanted`),
  ligne « Dont N morceaux… » ; génération 3 requêtes à la fois (`PREP_CONCURRENCY`).
- ✅ Réglage « Annonces chiffrées » (`voice_cloud.numbers` : `alerts` défaut, `all`, `off` = ancien
  comportement). i18n 5 langues ; textes d'aide « phrases à chiffre non préparables » corrigés ;
  changelog 1.0.10 (nouvelle entrée + entrée « elle dit tout » corrigée).
- ✅ Tests : npm 1859 (nombres par langue, accords, valeurs, découpe, imbrication, fusion, gabarit
  personnalisé, couverture de tous les gabarits chiffrés sans nom propre × 5 langues avec morceaux
  tous dans l'inventaire, recollage PCM), tsc, eslint. Aucun changement Rust. Branche de worktree
  `claude/elastic-bose-a13534`, basée sur `feat/cloud-voice-all` (9f28887), `main` non fusionné.
- ⏳ Non vérifié à l'oreille : naturel du recollage (prosodie d'un mot isolé, « P » seul), seuil de
  rognage (0,006) selon les fournisseurs. Prénom du pilote en tête → Piper (non préparé).
- 📋 **Prochaine étape** : en jeu avec une clé, « Préparer la voix » puis écouter « Carburant : environ
  2 tours restants » (alerte), un conseil du coach « Virage 4 : freine 10 mètres plus tôt » et, en
  réglage « Tout assemblé », « P3, place gagnée » ; ajuster `PAUSE_*_MS` et le seuil de
  `trimSilence` si les raccords s'entendent.

### 2026-10-16 — Voix IA en ligne : elle dit tout (alertes depuis le cache)

**Demande** : « si on active voix IA il faut qu'elle dise tout » ; « le bouton préparer la voix peut
servir à ça ? » → oui : une phrase préparée se joue sans délai, donc l'urgent peut passer par la voix
IA sans jamais attendre le réseau.

- ✅ `cloudVoicePrep.ts` : `cloudModeFor(priorité, cloudOk, alertsLocal)` → `live` (information,
  réponses), `cached` (critical, spotter, coach, « Répète »), `off` (urgent avec « Alertes en voix
  locale »). `CLOUD_PREP_ALERT_KEYS` (21 gabarits : drapeaux, box, crevaison, roue, pénalité, dégâts,
  surchauffes, limiteur, 7 phrases du spotter, 2 conseils fixes du coach de relais) ; `cloudPrepKeys`.
- ✅ `voice.ts` : mode `cached` = cache mémoire puis cache disque (`cloudCachedAudio` : présence via
  `tts_cloud_cache_missing`, relecture sans réseau), jamais de requête ; phrase fixe non préparée →
  Piper + compteur « relais ». `prewarmSpeech` charge aussi en mémoire les phrases déjà préparées
  (drapeaux, spotter… au début de séance). Utilisable même pendant la pause réseau (`cloudVoiceOn`).
- ✅ Réglage « Alertes en voix locale » (`voice_cloud.alertsLocal`, défaut non) dans le bloc Voix IA ;
  textes sécurité / préparation selon le réglage. i18n 5 langues ; changelog 1.0.10 (2 entrées voix IA
  corrigées, version pas encore sortie).
- ⏳ Limite : les conseils du coach par virage et les alertes à chiffre (« carburant pour 3 tours »)
  ne sont pas préparables → Piper. Aucun changement côté Rust.
- ✅ Tests : npm 692 (dont mode par priorité, couverture des gabarits urgents relue dans
  `useRaceEngineer.ts`, 5 langues), tsc, eslint. Branche `feat/cloud-voice-all`.
- 📋 **Prochaine étape** : en jeu avec une clé, « Préparer la voix » puis vérifier qu'un drapeau
  jaune et « voiture à gauche » sortent en voix IA sans retard, puis couper le réseau (cache encore lu).
### 2026-10-16 — Régie tablette (⑪), notation des annonces (④), cartes : orientation, heatmap, duel, virages officiels

**Demande** : « à faire » sur ④ (notation des interventions du coach), ⑪ (régie 2ᵉ écran /
tablette) et les pistes cartes (heatmap live, mini-secteurs pour tout le plateau, numéros/noms
officiels des virages, orientation commune, box, couleurs de classe), puis « proposer plusieurs
gabarits pour la régie » et « liste tout ce que je dois valider quand je pourrai rouler ». Choix du
mainteneur : notation à la voix **et** après séance ; régie opt-in avec code ; virages depuis des
sources officielles vérifiées ; rotation automatique + réglage « nord en haut ».

- ✅ **Régie (⑪)** : `commands/regie.rs`, serveur HTTP/1.1 maison (aucune dépendance réseau),
  **désactivé par défaut**, écoute sur l'IPv4 du réseau local (pas `0.0.0.0`), code à 6 chiffres
  (temps constant), 5 essais ratés → 60 s de blocage par adresse, `Host` limité à une IP ou
  `localhost` (anti DNS rebinding), corps ≤ 4 Ko, **lecture seule** (aucune route d'écriture,
  jamais `lmu_rest_write`). Page autonome `data/regie.html` (5 langues, CSP stricte) avec
  **5 gabarits** : Classement, Ingénieur, Carte, Duel, TV. Flux live maintenu sans fenêtre
  (`live::acquire(app, "regie")`). Réglages : Configuration › Régie tablette (QR code SVG via la
  crate `qrcode`, port, appareils connectés), relance au démarrage (`lib/regie.ts`). Vérifié à
  l'écran sur un faux serveur local (5 gabarits) ; test de bout en bout Rust sur la boucle locale.
- ✅ **Notation (④)** : `engineer/radioFeedback.ts` (pur) : journal des annonces retenues par
  l'arbitre (200 max), notes « utile / inutile / trop tard / faux » ; à la radio (intentions
  `rateUseful…`, phrases exactes 5 langues, sur la dernière annonce ≤ 2 min, traitées dans
  `ask.ts` sans IA) ; fenêtre « Radio de la séance » (bouton « Radio » de la page Live). Cumul
  par famille de clé persisté (`radio_feedback`) ; famille ≥ 3 notes négatives et > 2 × les
  utiles → délai de redite ≥ 3 tours / 3 min et priorité −25, **jamais** pour la sécurité.
- ✅ **Cartes** :
  - Rust `minisectors.rs` : zones égales ~350 m (8-24), franchissements interpolés entre deux
    mesures de scoring, coupés aux stands ; `LiveStanding.id` (mID) et `mini` ; `mini_zone_len`.
  - `lmu_rest` : points de la zone des stands (types ≥ 2 de `watch/trackmap`) → `pit_spots`.
  - `trackMapGeom.fitTransform` : projection commune (ACP → plus large que haut, départ en bas,
    échelle identique sur les deux axes — la carte Live étirait le tracé) ; réglage
    `map_north_up`. Appliquée à la carte Live, à l'overlay (cache `lmu_trackmap_v3_*` en
    coordonnées du monde) et à la télémétrie (GPS). La régie applique la même règle en JS.
  - Carte Live : surcouches Vitesse / Écart (`liveHeat.ts`, buckets 20 m, référence = meilleur
    tour) / Duel (clic sur une voiture, mini-secteurs) ; couleurs de classe centralisées dans
    `staticData.ts` (`classSolidColor`, teinte stable tirée du nom pour une classe inconnue ;
    copies retirées de `Live.tsx` et `format.ts`).
  - Virages officiels : `data/cornerNames.ts` (sources citées par fiche) + détection
    géométrique `trackCorners.ts` (rayon < 250 m, ≥ 10°, fusion 40 m) ; numéros posés **seulement
    si le compte détecté = le compte officiel**. Réglage validé sur le tracé réel de Road Atlanta
    (13 détectés = 13 repères 1-9, 10A, 10B, 11, 12) ; Long Beach : 9 détectés / 11 → rien affiché.
- ✅ **Recherche des numérotations officielles** (agents web, sources officielles seules) :
  retenus Spa (19, F1 + circuit), Monza (11), COTA (20), Silverstone (18), Lusail (16, sans nom),
  Sebring (17, noms ACO numérotés), Interlagos (15, noms partiels), Imola (21, carte du circuit ≠
  F1 19), Bahreïn (15, T1 « Michael Schumacher »), Road Atlanta (1-9, 10A, 10B, 11, 12, sans nom),
  Barcelone (14, sans nom), Laguna Seca (1-11 + 8A), Long Beach (11, sans nom), Daytona (12).
  **Écartés** : Le Mans (l'ACO ne numérote pas), Fuji (16 ou 17 selon la source), Portimão (15 F1
  / 16 circuit), Paul Ricard (numérotation non séquentielle, variante V2 ambiguë).
- ✅ Tests : `cargo test --lib` 88 ✅ (8 régie dont bout en bout, 3 mini-secteurs) ; `npm test`
  868 ✅ (suite `maps.suite.ts` : orientation, heatmap, duel, virages sur tracés réels, notes
  radio) ; `tsc -b` ✅ ; `eslint .` ✅. Changelog 1.0.10 (5 langues).
- ⚠️ Non testé en jeu : tout ce qui précède (régie sur une vraie tablette et pare-feu, notation à
  la voix, surcouches avec de vraies données, numéros de virages contre les cartes officielles,
  rôle des deux séries d'emplacements des stands). Liste complète : **`VALIDATION-EN-JEU.md`**.
- ⚠️ Incident : deux agents de recherche ont ouvert des PDF officiels dans le navigateur intégré,
  ce qui a déclenché des boîtes « Enregistrer sous » chez l'utilisateur (rien enregistré).
- ✅ **Plan** : ⑫ (calendrier Special Events) et ⑬ (programme d'entraînement pré-rempli par
  l'historique) **retirés du plan** à la demande du mainteneur.
- 📋 **Prochaine étape** : dérouler `VALIDATION-EN-JEU.md` en roulant (garage → piste → course).
  Ensuite : calibrage par circuit de la détection des virages (Long Beach), noms des emplacements
  de box une fois leur rôle confirmé, duel par mini-secteurs dans le gabarit Duel de la régie.
### 2026-10-16 — Voix IA en ligne : une seule voix, plus d'annonce en double

**Retour mainteneur** (séance de validation du pont REST, build de dev 4214da0 + 8db5f5b) : « quand
j'active le coach IA », deux voix différentes (Piper et une autre) et certains messages dits en double.

- ✅ **Diagnostic** (config locale lue en lecture seule) : `voice_cloud` activé (Cartesia, 0 repli
  noté), aucun fournisseur d'IA configuré → le « coach IA » du retour est la **voix IA en ligne**. Les
  deux voix étaient le routage voulu de la bêta : en ligne pour `normal`/`chatty` et les réponses,
  Piper pour `critical` (drapeaux, box, « Répète », accusés « Reçu, je regarde »), spotter et coach.
- ✅ **Doublons** : la phrase en cours de synthèse n'était ni en file ni `current` → l'anti-doublon de
  `speak` ne la voyait pas ; ce trou durait ~0,2 s avec Piper, jusqu'à 3 s avec la voix en ligne.
  Même trou : une alerte attendait la fin d'une requête en ligne (le spotter y périmait),
  `announce` restait bloquée jusqu'à l'annonce suivante après un `cancelSpeech` en vol, et un repli
  voix Windows pouvait jouer une annonce annulée. En plus, `startCoachService` laissait deux
  abonnements `live-data` sur arrêt/redémarrage pendant l'`await` (StrictMode du build de dev).
- ✅ **Correctif** :
  - `voice.ts` : `busy`/`generation` → `inflight` (annonce en synthèse) ; anti-doublon dessus ;
    préemption par une annonce plus urgente (l'autre reprend telle quelle, audio et requête en ligne
    réutilisés, sans « Je répète ») ; `cancelSpeech` libère la file ; jamais de repli pour une
    annonce annulée ; prise de parole du pilote = synthèse non critique remise en file.
  - Nouveau `voiceRoute.ts` (pur) + réglage `voice_cloud.scope` : « Toutes (une seule voix) » par
    défaut (alertes et coach : attente ≤ 1,5 s ; spotter : jamais de réseau, audio pré-synthétisé ou
    rempli en arrière-plan, Piper cette fois-là) ; « Infos et réponses seulement » = ancien
    fonctionnement. `prewarmSpeech` prépare aussi la version en ligne en portée « toutes » ;
    « Préparer la voix » ajoute alertes fixes + spotter (`CLOUD_PREP_SAFETY_KEYS`). Bouton
    « Tester » de la voix locale : `localOnly`, reste en Piper.
  - `coach/service.ts` : jeton de démarrage, abonnement de trop libéré.
- ✅ Tests : nouvelle suite `voice.suite.ts` (file réelle, faux Tauri + faux Web Audio ; 12 échecs sur
  l'ancien code : 2 lectures au lieu d'1, voix mélangées, alerte bloquée, 2 abonnements), contrôle
  des clés préparées dans `radio.suite.ts`. `npm test` 922, `tsc -b`, `eslint .`, `cargo test --lib`.
  Changelog 1.0.10 (correctif + deux entrées voix en ligne mises à jour, 5 langues).
- ⏳ Non vérifié en jeu. Pas de requête à 127.0.0.1:6397 pour ce travail.
- 📋 **Prochaine étape** : une sortie de 10 min avec voix en ligne en portée « toutes » (Config →
  Audio / Voix), d'abord « Préparer la voix » : vérifier une seule voix (drapeaux, accusé, coach) et
  aucune phrase en double ; le compteur de replis de la Config dit combien de phrases Piper a dû dire.

### 2026-10-16 — Toutes les branches ouvertes fusionnées dans `main`

**Demande** : « je veux que tout soit merge sur main ».

- ✅ `main` ← `feat/coach-audio` (avance rapide, 97f4518 : coach audio + pont REST et validations) ←
  `claude/integration-veille` (509f9ff : idées ㉑–㉞, menu des stands du jeu en opt-in, `brakeTemp`,
  « pas compris ») ← `claude/wizardly-maxwell-b41068` (11d7d08, aucun fichier changé). `distracted-franklin`
  (3f2c2da) et `determined-shirley` étaient déjà inclus. **`v1-legacy` volontairement exclue** (V1 PHP
  abandonnée, la V3 fait foi).
- ✅ Conflits (run.ts, ask.ts, router.ts, changelog.ts, SUIVI.md) : deux côtés gardés, entrées en double
  (pont REST intégré séparément des deux côtés) gardées une seule fois.
- ✅ Vérifié sur le résultat : `tsc -b`, `eslint .`, `npm test` 832, `cargo test --lib` 77.
- ⏳ Rien n'est poussé sur `origin`. Le Rust a changé : relancer `tauri dev` depuis une copie à jour.
- 📋 Prochaine étape : pousser `main` (sur accord), puis la course de validation des 4 points restants
  du pont REST (session dédiée) et une release 1.0.10.

### 2026-10-16 — Idées ⑰–㉞ enchaînées (branche `claude/integration-veille`)

**Demande** : « enchaîne tout » (les idées ⑰–⑲ et ㉑–㉞ de la veille), puis « pas de Discord » (㉙
abandonnée). Base choisie par l'utilisateur : **branche d'intégration** dans un worktree
(`.claude/worktrees/integration-veille`) = `feat/coach-audio` + pont REST
(`claude/determined-shirley-160cbb`, fusion `0b351fd` : conflits résolus en gardant les deux côtés
— spotter de proximité + tracé du jeu dans `live.rs`/`api.ts`, intentions coach + plaquettes dans

- ✅ **㉑ Registre des arrêts du plateau** (`engineer/rivalStints.ts`, pur) : tour de chaque arrêt
  (compteur `num_pitstops`), relais = médiane des relais complets (< 3 tours ignorés, 1er relais
  seulement si la voiture est vue dès le départ), repli sur le relais type de la classe ; prochain
  arrêt, arrêts restants (tours restants par voiture, course au temps ou aux tours). Rust :
  `pit_state` par voiture dans `LiveStanding`. Annonce « le leader rentre » (front de `in_pits`,
  `pit_state` 1 = simple demande ignorée ; pas si je suis P2, l'annonce de rival direct suffit) —
  familles radio situation + stratégie (gel de fin de course). Intention vocale `rivalStops`
  (« quand s'arrête le leader ? », « arrêts de la voiture devant ? », voiture citée), grammaire Vosk
  5 langues ; contexte Coach IA (« Rival pit stops in my class »). Suite `strategy.suite.ts`.
- ✅ **㉒ + ㉓ Pneus** (`engineer/tyres.ts`, pur) :
  - usure par roue et par tour (6 tours, remise à zéro quand la gomme remonte de 10 points) ;
    **pneus à changer** = roues qui passeraient sous 25 % au bout du relais suivant (relais à
    plein carburant ou énergie, borné par la fin de course), la plus usée d'abord ;
  - **pluie / slicks** : humidité de trajectoire + tendance sur 2 min, hystérésis (pluie si
    ≥ 0,40, ou ≥ 0,12 en hausse avec pluie ; slicks si ≤ 0,06, ou ≤ 0,12 en baisse sans pluie) ;
    annonce `tyres:crossover:*` tenue 30 s ;
  - **chauffe mesurée** (㉓) : sur toutes les voitures, surcoût S2 + S3 du tour de sortie vs
    leurs meilleurs secteurs + tour suivant vs leur meilleur tour (0,2-25 s), médiane par classe,
    mémorisée par circuit × classe (`tyre_warmup_map`). Le « temps de service appris » n'est pas
    refait : la durée d'arrêt du jeu (`pitStopLength`, pont REST) le donne déjà.
  - intention `tyreChange` 5 langues ; contexte Coach IA « Tyre strategy (measured) ».
- ✅ **㉚ Radio concise** (`policy.ts`, couche « Phases de course ») : épisode d'incident = 60 s après
  un choc, au plus 2 annonces `mech:`/`vigie:` non critiques (constat + bilan) ; qualif : tour lancé
  (ni stands, ni tour de sortie, > 400 m après la ligne) → situation et confort muets. **Noms
  courts** : rien à faire, la radio ne lit jamais la livrée ni le nom officiel du circuit (pseudo
  nettoyé par `radioName`, voiture citée par son numéro).
- ✅ **㉛ Préférences apprises** (`engineer/prefs.ts`) : chronos `auto / every / best / none` par
  type de séance (`radio_lap_prefs`), posés à la voix (4 commandes locales, 5 langues ; entrées
  `exact` séparées des locutions car `score` ignore les locutions d'une entrée `exact`) ; question
  unique par type de séance au 2ᵉ tour (`prefs:ask`, famille confort), réglage `radioAskPrefs`
  (`voice_ask_prefs`, défaut actif) dans Audio / Voix.
- ✅ **⑰ Fiches de savoir** (`ai/knowledge/engineering-cards.ts`, contenu maison) : 11 fiches
  (sous-virage d'entrée, survirage de sortie, instabilité au freinage, écart de température, pluie,
  économie, pneus froids, trafic multiclasse — `high` ; répartition, undercut/overcut — `medium` ;
  pressions — `low`), mots-clés 5 langues (préfixe de mot pour les mots seuls). Jointes au contexte
  de `buildLiveCoachContext` (panneau Coach IA + voix) avec la confiance ; sans IA, seule une fiche
  `high` est dite à la radio (`radioCard`).
- ✅ **㉜ Dossier de faits typé** (`ai/facts.ts`) : avant l'appel IA d'une question vocale, `status`
  + jusqu'à 3 intentions candidates du routeur répondues par le code (commandes jamais exécutées),
  faits absents marqués `UNKNOWN`, consigne « seule source des chiffres ».
- ✅ **Page Stratégie** (`/strategy`, `routes/Strategy.tsx`, entrée de menu masquable) :
  - **㉖ Préparation de course** (`racePlan/prep.ts` pur + `useRacePrep.ts` monté dans App,
    `race_prep_map` par circuit × voiture) : obligatoires rythme (3 tours propres ≤ 102 %), conso
    (3), usure (pente mesurée), plein (3 tours propres d'un relais parti à ≥ 55 %), perte au stand
    (combo connu) ; facultatifs relais long (8 d'affilée), chauffe (mesurée/mémorisée), pluie (3 tours
    ≥ 0,12). Badge « Prêt », bouton Recommencer.
  - **㉔ Feuille de relais** (`racePlan/stintPlan.ts` + `sun.ts`, purs) : relais pleins, perte au stand
    dans le temps de course, dernier relais au damier, pneus tous les N, rotation (×1/2/3) ou
    équilibrage, épinglage par relais, volant max signalé, nuit = > 50 % du relais après le coucher
    (soleil calculé : 15 circuits avec lat/long, fuseau, heure d'été UE/US). Valeurs initiales lues
    dans la séance en cours.
  - Vérifié dans le navigateur (serveur de dev sur 5176, état forcé par import du store) : Le Mans
    16/10 → lever 08:18, coucher 19:11 ; 6 h / 3:28,5 / 14 tours / 2 pilotes → 7 arrêts, 2 relais de
    nuit, volant max 2:30 dépassé signalé. Suite `plan.suite.ts`.
- ✅ **㉕ Assistant setup** (`lib/setupAssistant.ts` pur + `components/SetupAssistantPanel.tsx`, onglet
  « Assistant » de `SetupDetail`) : table maison symptôme (7) × phase (entrée/milieu/sortie, pour
  sous/survirage) × type de virage (lent = mécanique, rapide = aéro) → chaîne ordonnée de 13 leviers
  `.svm` (sens : index ↑ = raideur, incidence, blocage, hauteur, aide ; `RearBrakeSetting` ↑ =
  arrière), 3 au plus, réglages « N/A / fixed » écartés (« Detached » = cran 0, réglable), butée basse
  = index 0, butée haute via `getPlayerGarageData` (clé REST rapprochée par fragment). « Essayer » =
  `duplicate` + `update` d'un cran (deux roues pour ressorts/hauteurs) + lignée dans les notes
  (`<nom> V<n+1> ← #id : levier ±1 (symptôme)`), l'original jamais modifié. Verdict : ressenti noté +
  meilleur tour/secteurs des sessions liées (version précédente vs celle-ci), checklist de
  comparabilité (± 3 L, pneus de même âge, 3 tours propres, même piste). Le A-B-A et le verdict par
  virage restent à faire (il faudrait relier les tours de télémétrie à une version de setup).
  ⚠️ Non vérifié à l'écran : la fiche setup exige le backend Tauri (tests purs seulement).
- ✅ **㉗ Page Carrière** (devenue section Saison du Profil, voir plus bas ; `lib/career.ts` pur, `lib/wrappedCard.ts`) :
  Rust `get_career_races` (courses du joueur + taille de classe), `get_class_results` (tous les
  pilotes d'une classe sur une liste de courses), `save_image_file` (PNG/JPG seulement, ≤ 20 Mo).
  Bilan filtré (année / en ligne / classe) : courses, circuits, victoires/podiums (courses terminées),
  meilleur résultat, taux d'arrivée, places gagnées en classe, progression (5 premières vs 5
  dernières, 10 courses minimum) ; temps forts (victoire, meilleure remontée ≥ 2 places, plus longue
  course) ; défaut récurrent (≥ 5 courses, ≥ 30 % d'abandons ou de courses à −2 places vs grille).
  Carte récap 1080 × 1350 (canvas, 3 courses minimum) enregistrée via la boîte « Enregistrer sous ».
  Championnats (`championships` en config) : manches circuit + date, rattachement à ±7 jours dans la
  classe, classement de tous les pilotes de la classe (WEC ou top 10, abandon = 0 pt), « ce qu'il
  me faut » (mène / titre acquis / à X points sur N manches / hors de portée). Vérifié à l'écran
  (données simulées injectées). ㉙ Discord : **abandonné** (demande utilisateur).
- ✅ **㉘ + ㉝ Incidents et temps forts** : la carte Live traçait déjà toutes les voitures. Nouveau
  `lib/liveEvents.ts` (pur) : contact (nouvel impact ≥ 1 500, 3 s), limites de piste (compteur du
  jeu), sortie (≥ 2 roues herbe/terre/gravier 0,5 s), et en course dépassement / place perdue
  (position de classe, les deux en piste), roue dans roue (`nearby` latéral 1,2-4 m, ≤ 5 m, 4 trames,
  60 s), départ (≥ 3 places au tour 1). `useLiveEvents` (App) : `live_events` en config (1 500 max,
  écriture différée 2 s). Carte Live : `IncidentDots` (300 derniers incidents du circuit, placés par
  distance-tour ; une ligne ajoutée dans `Live.tsx`), réglage `mapIncidents` (Affichage › options
  Live). Fiche session, onglet Incidents : `SessionMoments` (même circuit, même type de séance, début
  à durée + 15 min de l'horodatage du fichier). ⚠️ Non vérifié en jeu (seuils d'impact et surfaces à
  confirmer sur une vraie séance).
- ✅ **⑲ + ㉞ Écritures dans le jeu (opt-in)** : module Rust séparé `lmu_rest_write.rs` (le pont reste
  GET seul) : `get_pit_menu` (`PitMenu/receivePitMenu`, tableau nu ou sous `pitMenu`), et
  `set_pit_menu_item(name, index)` = lecture → copie avec `currentSetting` changé (index borné) →
  POST `PitMenu/loadPitMenu` → **relecture** (renvoie si le jeu a pris la valeur). Réglages
  `gameWrites` (`game_writes`, défaut **off**) et `pitAutoEnergy` (`pit_auto_energy`, off, exige le
  premier), dans Affichage › options Live. Page Stratégie : carte « Menu des stands du jeu » (lecture
  en direct, sélecteurs si écritures autorisées). `usePitAutoEnergy` (App) : en course, une fois par
  tour, si autonomie ≤ 6 tours et arrêt nécessaire → besoin = (tours restants après l'arrêt + ½) ×
  conso, plafonné au plein → plus petite option qui couvre (`lib/pitMenu.ts`) ; réglage manuel du
  pilote détecté → plus rien jusqu'au prochain arrêt. **Setup chargé/sauvé par l'API : non fait**
  (sémantique des routes `garage/setup` non confirmée ; à relever en jeu avant de l'écrire).
  ⚠️ Écritures jamais testées contre le vrai jeu (format POST déduit des lectures).
- ✅ **⑱ Banc de rejeu** : `lib/replay/format.ts` (pur), `recorder.ts` (2 Hz, trames allégées sans
  tracé/REST, 8 h max) + `ReplayBenchPanel` (Config › Maintenance : Enregistrer / Arrêter /
  Enregistrer le fichier…, commande Rust `save_text_file` `.jsonl`/`.json` ≤ 200 Mo) ; `bench.ts`
  rejoue dans `EventDetector`, `StintRegistry`, `WarmupTracker`, `WetnessTrend`, `TyreWearTracker` ;
  `npm run replay -- seance.jsonl` (esbuild → node). Vérifié sur un fichier synthétique.
- ✅ **Contrôles** : `tsc -b` ✅, `eslint src` ✅, `npm test` **633** ✅ (nouvelles suites
  `strategy.suite.ts`, `plan.suite.ts`), `cargo test --lib` ✅. Pages Stratégie et Carrière vérifiées
  dans le navigateur (serveur de dev 5176, état simulé). Commits `7d11b25` → dernier lot, branche
  `claude/integration-veille` (worktree `.claude/worktrees/integration-veille`), **non fusionnée**
  dans `feat/coach-audio` ni poussée.
- ✅ **Refusion du pont REST** (alerte de la session de validation : LMU planté 2 fois au lancement
  avec `0600c92`) : `claude/determined-shirley-160cbb` refusionnée jusqu'à `3ec85c6` (`44757c0`
  pont actif seulement en séance confirmée par `sessionInfo` + 5 s ; `60941ea` jaunes par secteur
  désactivés, trame du flux, voie des stands sans corde ; `05fb0aa` carte asphalte). Conflits : carte
  Live = nouvelle version + `IncidentDots`, changelog et journal = les deux. Les commandes
  `get_pit_menu` / `set_pit_menu_item` passent par la même garde (`session_ready`, rendu public) :
  refus « Aucune séance chargée » hors séance. 635 tests TS, 71 Rust ✅.
- ✅ **Bug signalé en jeu** (« ingénieur, température des freins » → « Coach vocal incomplet ») :
  aucune intention, et toute question non reconnue sans IA prête renvoyait vers la configuration.
  Nouvelle intention `brakeTemp` (grammaire Vosk + routeur 5 langues, tournures possessives pour ne
  pas tomber sur `brakeWear`) : avant / arrière max, verdict < 250 °C froid, > 850 °C (carbone) ou
  750 °C (fonte) chaud — seuils sortis dans `engineer/brakes.ts`. Sans IA, une question courte
  (≤ 6 mots) non reconnue → « Je n'ai pas compris la question » (`coach.voiceNotUnderstood`).
  Test de cohérence : chaque phrase de grammaire `brakeTemp` donne la même intention par
  `matchIntent` et `route`. Refusion du pont REST (`8db5f5b`, `97be05a`). 728 tests ✅.
- ✅ **Voix en ligne absente de la branche** (signalé par l'utilisateur : « plus de menu des
  fournisseurs IA de voix ») : elle n'existait qu'en modifications non commitées du dossier
  principal ; commitée entre-temps sur `feat/coach-audio` (`6326a98`), puis **fusionnée** ici.
  Remaniement côté `feat/coach-audio` : logique des questions dans `engineer/ask.ts`, push-to-talk du
  spotter retiré de `useSpotter.ts`, Audio / Voix en sous-onglets. Résolution : versions
  `feat/coach-audio` reprises, puis portés dans `ask.ts` la perte au stand du pont REST
  (`effectivePitLoss`), le dossier de faits (㉜) et les fiches sûres sans IA (⑰) ; interrupteur
  « Questions de préférences » replacé dans le sous-onglet Radio ; `vAskLapPref` ajouté aux phrases
  préparées de la voix en ligne. La réponse « Je n'ai pas compris la question » est retirée :
  `ask.ts` répond déjà toujours en local (meilleure supposition ou point de course, le message de
  configuration n'est plus qu'une notification). 832 tests TS, 77 Rust ✅.
- ✅ **Page Carrière supprimée** (demande de l'utilisateur : doublon du Profil). Retirés : route
  `/career`, entrée de menu et module masquable `career`, clé `nav.career`. Ce que le Profil n'avait
  pas passe dans une section **Saison** du Profil (`components/ProfileCareer.tsx`, sous l'activité) :
  filtres année / en ligne / classe, temps forts, progression 5 premières vs 5 dernières, défaut
  récurrent, carte récap PNG, championnats. Non repris (déjà dans le bilan du Profil) : courses,
  victoires/podiums, meilleur résultat, taux d'arrivée, places gagnées (≈ progression moyenne) — ils
  restent sur la carte récap. `lib/career.ts` et les clés i18n `career.*` inchangés (titre de section
  « Saison »). Entrée du changelog 1.0.10 réécrite. 832 tests ✅.
- 📋 **Prochaine étape** : course de test en jeu sur cette branche (`npm run tauri dev` depuis le
  worktree) — vérifier dans l'ordre : « le leader rentre » + « quand s'arrête le leader ? », « quels
  pneus changer ? », silence en tour lancé de qualif, question des chronos au 2ᵉ tour, préparation
  qui se coche, points d'incidents sur la carte Live, puis (écritures autorisées) le menu des stands
  modifié depuis la page Stratégie et relu dans le jeu. Enregistrer la séance au banc de rejeu pour
  rejouer les seuils hors piste.

### 2026-10-16 — Validation en jeu du pont REST (2e séance) : plantage au lancement corrigé

**Contexte** : le mainteneur peut lancer le jeu mais pas rouler ; LMP2 en essais avec IA, voiture
arrêtée. Au 1er essai, **LMU plante au lancement** deux fois de suite.

- ✅ **Cause** (traces `UserData/Log` + horodatage de la sonde) : requête `garage/getVehicleCondition`
  envoyée 0,5 s après l'ouverture du serveur REST du jeu, pendant `Game::Setup` → plantage 1,2 s plus
  tard. Le pont faisait pareil dès la mémoire partagée présente. Correctif `44757c0` (séance chargée,
  délai 5 s, `sessionInfo` d'abord, garage seulement après séance confirmée) ; relancé avec l'app
  active pendant le chargement : plus de plantage. Session « intégration » prévenue (sa branche n'a
  que `0600c92`).
- ✅ Conso « jeu » sans énergie virtuelle validée ; bornes S1/S2 validées (588 / 2 540 m).
- ✅ `get_live_data` = trame du flux (2e état sans tracé → écarts S2 2 590 m, carte de 3 points).
- ✅ Jaunes par secteur **désactivés** (`[1,11,1]` en essais sans incident ; capture du mainteneur :
  S3 + S1 en jaune). Changelog 1.0.10 corrigé.
- ✅ Voie des stands en deux tronçons → plus de corde (`pathOfRuns`, Live + overlay).
- ✅ Tests : npm 386, cargo 45, tsc, eslint. Commits `44757c0`, `60941ea`.
- ✅ Sans rouler (mainteneur indisponible pour la course) : durée d'arrêt retenue aux stands = **la plus
  haute vue** pendant le passage (`keepPlannedStop`) — si le jeu décompte `pitStopLength` pendant le
  service, la dernière valeur aurait gonflé le temps de voie ; routage « plaquettes ? » testé dans les
  5 langues (+ « température des freins » ≠ usure). npm 394.
- 📋 **Prochaine étape** : la course de test se fait sur `claude/integration-veille` (session
  principale) — y intégrer `44757c0` + `60941ea` **avant** ; y observer `pitStopLength` carburant +
  4 pneus, formation (`rest_used.sessionEnd` = « game »), « plaquettes ? », arrêt réel →
  `pit_lane_loss_map`.

### 2026-10-16 — Validation en jeu du pont REST (1re séance) + Coach / Voix IA

**Demande** (session lancée par « Pont REST LMU ») : valider 3f2c2da en conditions réelles (7 points)
et corriger ; puis, en direct, retours du mainteneur sur le Coach IA et les annonces de dégâts.
Séance : Road Atlanta, Hypercar, essais puis course de 10 min ; le mainteneur roule au clavier
(débutant), accident dans le 1er tour, voiture bloquée en S1 jusqu'à la fin. Méthode : app en
`tauri dev` avec port de débogage WebView2 (lecture de `live.getData()` sans toucher à la fenêtre)
+ sonde REST GET une route à la fois ; journaux hors dépôt (`live_2026-10-16/` du dossier de notes).

- ✅ Point 1 : pont joignable, données fraîches (météo « périmé » = normal, lue toutes les 60 s) ;
  point « API du jeu » vert (capture du mainteneur).
- ✅ Point 4 corrigé : avant le vert `startEventTime` = 0 → l'app aurait sous-estimé le temps restant
  de toute la formation. `restSessionEnd` : phase < 5 → maintenant + `maxTime` (test sur relevé).
- ✅ Bornes de secteurs (point 2) : fausse fin de S2 à 3 999 m apprise sur la grille, puis protégée par
  le rejet des aberrants. `record_sector` : phase 5/6 seulement, voiture qui avance (0,5–150 m) ;
  5 mesures concordantes remplacent une borne fausse (2 tests Rust).
- ✅ Point 7 (partiel) : `sector_flags` = 11 hors jaune, le test `> 0` allumait tout (widget Drapeaux,
  coach `frame.ts` : tous les tours « sous jaune », carte Live). Règle unique `isSectorYellow` (=== 1).
- ✅ Point 6 (partiel) : dégâts aéro 1,89 → bornés à 100 % ; **annonces de dégâts en boucle** sur le
  bas-côté (retour mainteneur) → `engineer/alertLatch.ts` : une annonce, réarmement après 5 s de
  retour à la normale continu, 60 s mini entre deux ; donnée REST manquante = inconnue.
- ✅ **Coach / Voix IA** (retours mainteneur) : section renommée « Coach / Voix IA » ; « Ouvrir la
  Config » → `/config?cat=coach` ; sans fournisseur ajouté, plus de « Google / Gemini » fantôme
  (ancienne valeur par défaut) ni de modèle, ligne d'aide à la place ; réglage vocal « Fournisseur et
  modèle vocal » + ce qu'il utilise ; fournisseur local sans clé (Ollama) interrogé à l'ouverture
  (éteint / modèle absent → bandeau, voyant dans le pied).
- ✅ Tests : `npm test` 384, `cargo test --lib` 44, `tsc -b`, eslint. Changelog 1.0.10 (5 langues).
  Commit `0600c92`.
- 📋 **Prochaine étape** : 2e séance (LMP2 sans énergie virtuelle, course 15 min avec formation) :
  conso « jeu » au 1er tour, formation avec le correctif (`rest_used.sessionEnd` = « game »), carte
  dès la sortie des stands + corde de la voie des stands, arrêt carburant + 4 pneus (`pitStopLength`,
  `pit_lane_loss_map`), « plaquettes ? », jaune local situé pour l'ordre des index.

### 2026-10-16 — Carte Live : route asphalte, secteurs lisibles, jaune corrigé

**Demande** : la route de la carte Live est « olive, pas beau » ; les secteurs se voient mal, S1
absent ; faut-il supprimer l'ancien répertoire de tracés locaux maintenant que le jeu fournit le tracé ?

- ✅ **Cause de l'olive** : ce n'était pas la couleur de la route mais le surlignage « secteur sous
  jaune » (`#facc15` à 55 % sur `#1c2533`), allumé sur les 3 secteurs : `sector_flags` = `[1, 11, 3]`
  relu en mémoire partagée (Road Atlanta, phase 8, `yellow_flag_state` 0) et test `> 0`. Carte :
  `showSectorYellow` = `isSectorYellow` (helper `lib/sectorFlags.ts` de la session de validation)
  **et** phase 5/6 (en fin de séance le jeu laisse des 1). Surlignage plus net (90 %, 14 u).
  Sonde de la session de validation en course : 11 presque tout le temps, `[1,11,11]` > 3 min en
  vert sans jaune global → « 1 = jaune » reste la meilleure lecture, non prouvée (ordre des index aussi).
- ✅ **Couleurs** (`Live.tsx::TrackMap`, classes Tailwind `dark:` → suivent le thème sans prop) :
  bord `#374151`/`#4b5565`, asphalte `#6b7280`/`#2b3240` (clair/sombre), ligne médiane blanche
  50 %/25 %, voie des stands `#9ca3af`/`#3a4250` (12 u).
- ✅ **Secteurs** : barre blanche cerclée de noir en travers de la route + pastille noire « S2/S3 »
  posée côté extérieur ; **S1** sur la ligne de départ (barre en damier) — remplace le point blanc.
- ✅ Vérifié dans l'app (`tauri dev` du worktree, HMR) en thème clair et sombre ; `tsc -b`, `eslint`
  OK. Changelog 1.0.10 (5 langues).
- ✅ **Répertoires de tracés — à garder** : `src-tauri/src/data/tracks/` (2 JSON, 16 Ko, embarqués
  par `include_str!`) = base hors API et fixture du test `track_align` ; `{appdata}/tracks/` = tracé
  recalé persistant + seul stockage des bornes S1/S2 mesurées ; `community/site/assets/tracks.js`
  sert le site. L'API REST ne répond qu'en séance (rien au chargement, dans les menus, ni sans
  voitures en piste pour le recalage).
- ⏳ Vu sur la carte : la voie des stands du jeu a une **corde** (segment droit de la sortie des
  stands vers la piste) — donnée `pit_lane_points`, pas la couleur.
- 📋 Prochaine étape : en séance verte, confirmer le surlignage sous un vrai jaune local (valeur 1,
  ordre des index) ; puis traiter la corde de la voie des stands (`trackMapGeom`/`live.rs`).

### 2026-10-16 — Pont REST LMU en lecture seule (idée ⑳) + cartes du circuit

**Demande** (session lancée par la session « coach audio », puis le mainteneur en direct) : implémenter
⑳ — pont REST LMU **en lecture seule** côté Rust, branché sur la prévision, le carburant et la durée de
course ; puis « regarde ce que l'API peut améliorer sur ce qui est déjà en place » (choix : **tout
via REA. Réponses du mainteneur : test sur le vrai jeu (essais Hypercar lancés), garde-fou pour la conso,
indicateur discret sur la page Live.

- ✅ **Rust `commands/lmu_rest.rs`** (écrit à partir de la doc publique des routes et des relevés réels,
  aucune ligne tierce) : thread dédié démarré avec le flux live, client `reqwest::blocking` (feature
  `blocking` ajoutée) **boucle locale forcée** (`127.0.0.1`, sans proxy), redirections refusées, délai
  1,2 s, corps ≤ 512 Ko, recul 2→60 s quand le jeu est muet, interrogation seulement si la mémoire
  partagée est présente. Routes GET : `getVehicleCondition`, `UIScreen/RepairAndRefuel`,
  `watch/sessionInfo` (2 s), `getPlayerGarageData` (5 s), `sessions/weather` (60 s), `watch/trackmap`
  (une fois par circuit). Chaque valeur : **absent / vide / invalide / périmé (> 8 s) / frais**. La boucle
  live ne fait que copier l'instantané (`LiveData.rest`) ; bornes de setup via `get_lmu_garage_bounds`.
  **Aucune écriture** (ni PitMenu ni setup).
- ✅ **Front `src/lib/lmuRest.ts`** (pur) : `enrichLive` appliqué à chaque trame (`api.ts`) → durée de
  séance du jeu quand `mEndET` manque (formation), conso **garde-fou** (mesure prioritaire ; valeur du jeu
  avant mesure ou si écart > 40 %) ; `rest_used` pour l'indicateur.
- ✅ **Branchements** :
  - prévision du jeu prioritaire sur `.wet` si cohérente (`forecast.ts::pickForecast`, `answers.ts::activeForecast`) ;
  - énergie virtuelle : garde-fou officiel sur `EnergyTracker` (fenêtre d'arrêt, « combien d'arrêts ») ;
  - **perte au stand** : temps de voie = perte mesurée − durée de l'arrêt lue en entrant aux stands
    (`pit_lane_loss_map` en config) ; prévision = voie + `pitStopLength` du menu actuel
    (`effectivePitLoss`, utilisé par l'ingénieur, le spotter et le coach vocal) ;
  - **plaquettes** (absentes de la mémoire partagée) : alertes 25 % / 10 %, nouvelle intention vocale
    `brakeWear` (routeur + grammaire Vosk 5 langues) avec verdict « tiendront / à changer » (`PadWearTracker`) ;
  - **dégâts détaillés** : suspension touchée (roue), dégâts aéro ≥ 10 % ;
  - **Coach IA** : section « Game data » dans `live-context.ts` ; bornes `getPlayerGarageData` ajoutées
    aux questions de réglage (`records-context.ts::isSetupQuestion`) ;
  - **indicateur** « API du jeu » (point vert/gris + infobulle des sources) sur la page Live.
- ✅ **Cartes** (`track_align.rs` + `live.rs` + `trackMapGeom.ts`) : tracé `watch/trackmap` recalé sur la
  distance-tour (sens, décalage, échelle, à partir des voitures en piste) → comble les trous et remplace
  les buckets aberrants (> 15 m), persisté avec le tracé utilisateur ; voie des stands
  (`pit_lane_points`) ; bornes S1/S2 mesurées aux changements de `mSector` (moyenne glissante, persistées
  dans le JSON du tracé sous `s1`/`s2`) ; carte Live : tronçons sans cordes, voie des stands, ligne de
  départ, repères S2/S3, secteur sous jaune surligné ; overlay : gel seulement sur tour complet (bug :
  un tracé partiel pouvait rester figé), cache `lmu_trackmap_v2_*`.
  (simple mot-clé d'une sonde) ; carte = ligne médiane de flotte calculée côté serveur, sinon relevé local
  240 points, sinon anneau ; pas de voie des stands ; secteurs en tiers égaux hors ligne ; mini-secteurs
  « duel » de ~350 m chronométrés pour tout le plateau ; orientation incohérente entre leurs vues.
- ✅ **Tests** : `cargo test --lib` 42 ✅ (dont 15 `lmu_rest` avec serveur HTTP simulé : redirection,
  corps trop gros, délai, port fermé ; 5 `track_align` dont recalage sur données réelles) ; `npm test`
  371 ✅ (nouvelle suite `rest.suite.ts`) ; `tsc -b` ✅ ; `eslint .` ✅. Changelog 1.0.10 (5 langues).
- ⚠️ **Testé sur le vrai jeu** : relevés réels des 5 routes + trackmap (formes, encodage, table, bornes,
  recalage), **mais pas l'app elle-même lancée contre le jeu** (séance fermée avant la fin du code ;
  l'app n'a pas été démarrée en `tauri dev` dans cette session). Le jeu a planté une fois pendant le
  chargement d'un circuit, alors que seules 5 requêtes GET avaient été envoyées et que le port ne
  répondait pas encore → a priori sans lien, à surveiller.
- 📋 **Prochaine étape** : lancer l'app (`npm run tauri dev`) contre une séance LMU et vérifier : point
  « API du jeu » vert, carte complète dès la sortie des stands avec voie des stands, conso « jeu » au
  premier tour, puis une **course** avec tour de formation (durée connue avant le départ) et un arrêt
  avec ravitaillement + pneus (perte au stand = voie + arrêt). Ensuite ㉑ (registre des arrêts rivaux),
  puis pistes cartes non faites : heatmap live par bucket, mini-secteurs chronométrés pour tout le
  plateau, numéros/noms officiels des virages, orientation commune app/overlay/télémétrie, emplacements
  de box (types 2..159), couleurs de classe dérivées des données.
### 2026-10-16 — Pont REST au garage : « plaquettes ? » et tracé sans perte

**Demande** : « corrige » les deux pertes laissées par la coupure du polling au garage (entrée
suivante) : « plaquettes ? » au garage sans valeur du jeu, tracé du jeu repoussé à la sortie du box.

- ✅ Lecture ponctuelle généralisée (`read_on_demand`, `ON_DEMAND_ROUTES` = bornes de setup + état de
  la voiture, ≤ 1 lecture / 30 s **par route**, seulement joueur au box, valeur pas fraîche, séance
  confirmée). Nouvelle commande `get_lmu_vehicle_condition` (async + `spawn_blocking`).
- ✅ `ask.ts` : si la question vise les plaquettes (intention, supposition ou candidate `brakeWear`)
  et que l'état de la voiture n'est pas frais, `live.vehicleCondition()` avant de répondre (réponse
  locale et contexte du Coach IA). Une commande perso de la liste de phrases qui mène à `brakeWear`
  n'en profite pas (cas marginal).
- ✅ Tracé : `watch/trackmap` n'est plus traité comme un écran garage (famille `watch/*` comme
  `sessionInfo`, une seule lecture par circuit) → lu au box comme avant ; toujours bloqué en pause et
  aux menus. `reads_game_screens` = `garage/*` seulement.
- ✅ Info-bulle du réglage « Interroger le jeu hors piste » et entrée changelog 1.0.10 mises à jour
  (5 langues).
- ✅ Tests : cargo 79 (+ `track_map_read_in_the_box_but_not_paused_or_in_menus`,
  `on_demand_routes_are_the_garage_ones_needed_in_the_box`), npm 652, tsc, eslint.
- 📋 **Prochaine étape** : valider en jeu — la voiture du joueur figure-t-elle dans le scoring au garage
  avant le premier « Rouler » ? Sinon `PlayerSpot` vaut Absent : le tracé attend la sortie du box et
  « plaquettes ? » n'a pas de lecture ponctuelle (il faudrait alors traiter Absent + séance chargée
  comme le box). Vérifier aussi qu'une seule requête `getVehicleCondition` part par question.

### 2026-10-16 — Pont REST : écrans du jeu interrogés seulement en piste

**Contexte** : veille du 2026-10-16 (4ᵉ passe REA) — un outil du marché coupe l'interrogation REST de
LMU quand le pilote est au garage, car LMU 1.4130 plante si on le sollicite pendant ses écrans
d'interface / de réglage, jamais en piste. Le pont V3 interrogeait `garage/*` toutes les 2-5 s dès la
séance confirmée, garage compris.

- ✅ `lmu_rest.rs` : `PlayerSpot` (Absent / Frozen / GarageStall / Driving) signalé par la boucle live
  à chaque trame (`set_player_spot` ; `paused` → Frozen, pas de joueur → Absent, `mInGarageStall` →
  GarageStall). Décision pure `route_allowed(route, session_ready, spot, poll_off_track)` :
  `sessionInfo` toujours, `sessions/weather` après séance confirmée, `garage/*` + `watch/trackmap`
  (`reads_game_screens`) seulement en piste. Hors piste, échéance repoussée de 2 s (reprise dès le
  départ du box). Le tracé du jeu arrive donc au premier départ du box, plus pendant le garage.
- ✅ Seul consommateur des bornes (`get_lmu_garage_bounds`) : le coach vocal sur une question de
  réglage (`records-context.ts`), qui exige une valeur fraîche — souvent posée au garage. → lecture
  **ponctuelle** dans la commande (`on_demand_due` : valeur pas fraîche, séance confirmée, joueur dans
  son box, ≤ 1 lecture / 30 s), commande passée en `async` + `spawn_blocking` (client bloquant hors
  runtime, pas de gel du fil principal). Risque résiduel : une requête isolée au garage.
- ✅ Pas de perte de fonctionnalité : réglage **« Interroger le jeu hors piste »** (Config →
  Maintenance, clé `rest_poll_off_track`, défaut non) = ancien comportement à l'identique ; appliqué au
  démarrage (`lib.rs`) et à chaud par `set_config`. i18n 5 langues.
- ✅ Hors piste, état véhicule / menu des stands deviennent « périmés » après 8 s : le front retombe sur
  ses replis habituels (mémoire partagée, conso mesurée…), comme quand le jeu ne répond pas.
- ✅ Tests : cargo (`game_screens_only_polled_while_driving`, `garage_bounds_read_on_demand_in_the_box_only`),
  npm 652, tsc, eslint. Changelog 1.0.10 (corrigé, 5 langues). Branche `feat/rest-garage-gate`.
- 📋 **Prochaine étape** : valider en jeu — garage à l'ouverture de séance (aucune requête `garage/*`
  dans les journaux du jeu), départ du box (reprise < 2 s, tracé lu), pause Échap, retour aux menus,
  question de réglage posée au garage (une seule lecture des bornes).

### 2026-10-16 — ielle, 4ᵉ passe REA : acquisition de la télémétrie (aucun code modifié)

pack OTA actif (`%LOCALAPPDATA%\<dossier de l'app>\maj\pack_278`, v0.8.27 build 278, `.py` en clair) :
`commun/sources/*`, `lmu_data.py`, `lmu_rest.py`, `lecture_course.py`, `telemetrie_lmu_disque.py`.
App Python → aucun outil REA natif utile ; cible jamais exécutée. Idées seulement, rien de repris.

- ✅ **Architecture** : interface `SourceTelemetrie` (une par simu : LMU, iRacing, ACC/R3E en bêta
  derrière variable d'env.) → le « cerveau » ne voit que des dicts `(session, joueur, voitures)`.
  Auto-détection du simu qui écrit vraiment. **Cadences séparées** : passe complète 1 Hz, duel/spotter
  ~4 Hz, drapeaux seuls ~4 Hz (lecture de quelques octets), fil haute fréquence dédié.
- ✅ **4 canaux LMU, chacun dans son fil, tous « bonus » sauf le 1er** :
  1. mémoire partagée du plugin rF2 (`$rFactor2SMMP_*$`, plugin 3.7.15.1 — son DMA ne s'arme jamais
     sur LMU, donc Message Center muet) ;
  2. fil « équilibre » qui suit **`mVersionUpdateEnd`** et traite chaque trame une seule fois (pas de
     cadence fixe) : sous-virage/survirage, vibreurs roue par roue (`mSurfaceType`, garde au sol,
     débattement), tête-à-queue, TC/ABS/patinage déduits ; `SimInfo` propre au fil ;
  3. `LMU_Data` à **50 Hz** pour le seul **`scoringStream`** (64 Ko, lignes XML éphémères) :
     pénalités avec **type et cause** (`Penalty="Stop/Go" Reason="Speeding In Pitlane"`), purge,
     décisions limites de piste (`Resolution` 2 = pénalité, 5 = tour annulé, 7 = sans suite).
     Calage du bloc scoring sur le chemin `CustomPluginVariables.JSON` ; ouverture seule, jamais de
     création, jamais le verrou du jeu, relecture jusqu'à 2 lectures identiques ;
  4. REST `127.0.0.1:6397` en worker 2 s, TTL 8 s, recul 60 s, GET seul (allowlist), 5 états.
- ✅ **Fiabilité de lecture** : `lire_coherent` = lecture seulement si `mVersionUpdateBegin ==
  mVersionUpdateEnd`, re-vérifiée après extraction (anti « torn read », surtout en ligne).
  Liaison `absent / fige / vivant` : « vivant » seulement après avoir **vu les compteurs avancer**
  (jamais d'analyse sur la mémoire figée d'une course précédente). Fermeture déterministe des vues
  (sinon handles orphelins qui gardent `$rFactor2SMMP_*$` en vie après fermeture de LMU).
- ✅ **REST coupé au garage** : identité REST = mémoire partagée ; joueur `mInGarageStall` → plus de
  polling (plantages LMU 1.4130 observés dans les **écrans d'interface/setup**, jamais en piste) ;
  liaison perdue → polling coupé dans `etat_liaison()` (sinon il continuait dans les menus).
- ✅ **DuckDB en séance** : le `.duckdb` du jeu se **déverrouille à chaque retour au stand** (12 Ko
  verrouillé en piste → ~10 Mo lisible à l'arrêt) → débrief châssis au stand, toujours **sur une
  copie**. Canaux annoncés mais jamais écrits : `FrontDownForce`, `Drag`, `Yaw Rate`, `Steered Angle`…
- ✅ **Comparaison V3** : déjà présents — 3 cartes rF2 + `LMU_Data` (maps électroniques, seuils
  limites de piste), REST (timeout 1,2 s, TTL 8 s, recul 60 s, `sessionInfo` d'abord), gel par
  `mCurrentET` figé 2 s, DuckDB post-séance, `OpenFileMappingW` sans création.
  **Écarts** : (a) `m_version_update_begin/end` déclarés dans `live.rs` mais **jamais utilisés**
  → pas de protection torn read ; (b) REST non coupé quand le joueur est **au garage**
  (`m_in_garage_stall` déjà lu) ; (c) `scoringStream` non lu → pas de pénalité avec cause ;
  (d) DuckDB lu seulement après séance ; échantillonnage live à cadence fixe 20 Hz.
- 📋 **Prochaine étape** : (b) en premier (risque de plantage, coût minime : suspendre les routes
  `garage/*` quand `m_in_garage_stall`), puis (a) lecture cohérente dans `read_shm`/scoring, puis
  étudier (c) pour le coach/spotter (pénalités annoncées avec leur motif).

### 2026-10-16 — Intro de lancement : seulement le plan du titre

**Demande** : « à l'ouverture de l'app, il ne faut que les 3 dernières secondes de l'animation », puis
« à partir de ce plan là » (capture du titre figé) → l'intro démarre au plan du titre.

- ✅ `public/easter/lmu-intro.mp4` recoupé dans le rendu 1080p (`videos/lmu-splash-motion/renders/video.mp4`,
  10,4 s) : **7,8 → 10,4 s** (2,6 s) au lieu de 7,0 → 10,0 s. 7,8 s = 1re image sans le volet vibreur
  (relevé image par image) : logo qui apparaît → texte → mini-voiture qui trace le soulignement → titre
  figé (~8,9 s → fin). Plus de Raidillon ni de volet. 1280×720, 30 i/s, 78 images, H.264 + AAC, fondu
  audio 0,08 s à l'entrée (pas de clic à la coupe) et 0,5 s en sortie, `faststart`, 0,13 Mo.
- ✅ Projet HyperFrames non modifié (seulement relu). Code inchangé (`LaunchIntro` lit toujours ce
  fichier) ; changelog 1.0.10 ajusté (« le plan du titre, environ 2,5 s », 5 langues).
- 📋 Prochaine étape : vérifier l'intro dans la WebView Tauri (`npm run tauri dev`, son au démarrage).

### 2026-10-16 — Animation intégrée à l'app : intro au lancement + easter egg du pilote

**Demande** : icône du perso dans le pied de page + vidéo en easter egg au clic ; au lancement,
jouer seulement la fin de l'animation (7 → 10 s).

- ✅ `public/easter/lmu-splash.mp4` (vidéo complète, 720p, 1,35 Mo) et `public/easter/lmu-intro.mp4`
  (plan du titre : 7,8 → 10,4 s, fondu audio d'entrée et final, 0,13 Mo — recoupé le 2026-10-16 ;
  l'ancienne coupe 7,0 → 10,0 s montrait le Raidillon et ratait la fin du titre figé), tirés de `videos/lmu-splash-motion/renders/video.mp4`.
- ✅ `components/IntroVideo.tsx` : vidéo plein écran (portail), lecture avec son puis repli muet si
  bloquée, fermeture à la fin / Échap / clic / croix, fondu de sortie.
- ✅ `components/LaunchIntro.tsx` : une fois par lancement (pas aux changements de page), monté dans
  `App` après chargement de la config, jamais en page Live ; fenêtre overlay non concernée
  (`OverlayApp`). Réglage `launch_intro` (défaut on) → Configuration → Préférences →
  « Animation au lancement » (`setLaunchIntro`, i18n 5 langues).
- ✅ `Footer.tsx` : avatar `/logos/avatar.png` avant Discord (pas à droite : masqué par le bouton
  « remonter en haut ») ; clic = vidéo complète. Logo de l'en-tête inchangé (reste le lien Accueil).
- ✅ Vérifié en navigateur (port 5175, hors Tauri) : intro jouée avec son ~0,6 s après l'ouverture et
  fermée à 3 s ; easter egg OK ; Échap ferme ; réglage visible. `tsc` + ESLint OK. Changelog 1.0.10.
- ⏳ Non testé dans la WebView Tauri (lecture auto avec son, protocole `tauri://` pour les MP4) ;
  persistance du réglage non testable hors Tauri.
- 📋 Prochaine étape : `npm run tauri dev` → vérifier intro + son au démarrage, désactivation du réglage.

### 2026-10-16 — Animation de lancement (motion design HyperFrames)

**Demande** : petite animation pro pour le lancement de l'app, hypercar cartoon + personnage du
logo qui monte dans la voiture et grimpe le Raidillon ; finir sur le titre avec ≥ 1 s de pause.

- ✅ Projet HyperFrames autonome `videos/lmu-splash-motion/` (1920×1080, 30 i/s, 9,2 s), hors
  build de l'app. Composition unique `index.html` (GSAP, timeline en pause, tout déterministe).
- ✅ Personnage : `src-tauri/icons/icon.png` détouré (`hyperframes remove-background`) puis
  nettoyé au masque polygonal (`tools/clean_cutout.py`, piste résiduelle retirée) →
  `assets/pilot.png`. Tête et corps = deux calques du même sticker (découpe `clip-path`) pour
  les hochements de tête et le geste « mains au volant ».
- ✅ Voiture : prototype ouvert « chibi » en SVG (livrée blanc/bleu/rouge du casque, nez
  orange `#D93B00` de l'app). Décor : forêt des Ardennes en parallaxe, panneaux La Source /
  Eau Rouge / Raidillon, profil de piste calculé (descente → compression → montée → crête),
  trajectoire et caméra pré-intégrées en keyframes (seek-safe).
- ✅ Déroulé : iris → chute du pilote → salto dans le cockpit → démarrage (phares, pétarade,
  « VROOM ! ») → départ, Eau Rouge, Raidillon, saut à la crête → volet vibreur → titre
  « LMU Stats Viewer » + mini-voiture qui trace le soulignement → image figée de 7,75 s à 9,2 s.
- ✅ `hyperframes check` : 0 erreur ; contraste 24/24. Avertissements restants = faux positifs
  (rotation de la voiture pendant sa translation) et conseils de découpe en sous-compositions.
- ✅ Retouches demandées (même jour) : voiture → **hypercar fermée** à porte en élytre (carrosserie
  percée + porte séparée, casque visible derrière la vitre) ; « VROOM » supprimé ; **3 hypercars
  rivales** (jaune n°7, rouge n°50, verte n°8) : deux passent pendant que le pilote arrive, la
  verte est doublée dans le Raidillon ; **sons** synthétisés (`tools/make_sfx.py`, 14 WAV dans
  `assets/sfx/`, physique du départ reprise du HTML). Durée portée à 10,4 s, titre figé de
  ~8,85 s à 10,4 s. Correctif : `easeEach` ignoré par GSAP en keyframes tableau → easing posé
  par keyframe (sinon micro-saccades sur la trajectoire).
- ✅ Sons synthétisés jugés « cartoon » → remplacés par de **vrais enregistrements** Pixabay
  (passage au Nürburgring, démarrage GT, accélération, montée en régime, portière ; licence
  Pixabay, sources dans `assets/sfx-src/SOURCES.md`) + whoosh/impacts de la bibliothèque
  HyperFrames. Montage reproductible : `tools/build_real_sfx.py` → `assets/sfx-real/`.
  `tools/make_sfx.py` et `assets/sfx/` (synthèse) ne sont plus référencés.
- ✅ Rendu `videos/lmu-splash-motion/renders/video.mp4` : 1920×1080, 30 i/s, 10,4 s, AAC,
  crête −1,6 dB.
- ✅ Son moteur jugé « pas top » → remplacé par l'audio des vidéos **GMR-001 (Genesis Magma Racing)**
  et **McLaren 2027 (short TesfroF1)**, extrait avec `yt-dlp` (`--js-runtimes node`) sur accord des
  ayants droit déclaré par l'utilisateur (obtenu par e-mail). Départ = vraie accélération GMR
  bas régime → rupteur avec passages de rapports ; passages des rivales = son embarqué passé en
  Doppler simulé (`doppler_pass`) + grondement McLaren. Sources et périmètre : `assets/sfx-src/SOURCES.md`.
  Sons du jeu LMU écartés (propriété de l'éditeur, extraction interdite par la licence).
- ⏳ Pas encore intégré comme écran de démarrage de l'app ; son non écouté côté assistant.
- 📋 Prochaine étape : valider le rendu → `npx hyperframes render` (MP4) ; ensuite, si souhaité,
  l'intégrer comme splash (vidéo dans `public/`, affichage au premier chargement, réglage pour
  la désactiver — cf. règle « ne jamais perdre de fonctionnalité ») + entrée `changelog.ts`.

### 2026-10-15 — ielle, 3ᵉ passe REA : décompilation + domaines hors voix (aucun code modifié)

décompile, dis ce qui pourrait être intégré ». Complète les passes du 24/09 et du jour (voix,
coaching audio) : ne couvre que **stratégie, pneus, météo, stands, setups, données LMU, carrière,
équipe, Moments**. Liste de contrôle : page tarifs V1 (19,99 €/mois, 199,90 €/an). Code

- ✅ **Méthode / décompilation** (outillage dans `%TEMP%\rea_tm`, hors dépôt, cible jamais
  exécutée) :
  - `<app>.exe` : PyInstaller (CPython 3.12, entrée `slm`) ; REA `inspect_pe_resources` =
    icônes + manifeste, aucune version. CArchive + `PYZ` extraits par script maison (3 574 modules).
  - Le pack OTA actif fournit les `.py` en clair ; **13 modules n'existent que compilés** dans
    l'exe → désassemblés avec CPython 3.12 (`marshal` + `dis`).
  - `<app>Capture.exe` / `<app>Updater.exe` : **.NET 8 single-file** (pas PyInstaller) ;
    manifeste du bundle analysé, DLL extraites, puis REA `inspect_managed_artifact/members`.
  - Mise à jour lancée par l'utilisateur pendant l'étude : **0.8.26 (build 277) → 0.8.27
    (278)**, pack 277 copié avant, diff réel (fins de ligne ignorées) : 88 fichiers modifiés,
    9 nouveaux.
- ✅ **Moteur d'endurance compilé** (`noyau_endurance`, `regles_endurance`, `duel_endurance`,
  `physique_pneus`, `regles_strategie`, `instinct_endurance`…, version « lab-1 ») : banc de
  simulation **déterministe à graine** (Sarthe), instantanés/rejeu ; règles de stratégie
  **évoluées par algorithme génétique** (engendrer / muter / croiser, 12 règles max) et politique
  « instinct » = petit réseau de neurones, mis en compétition dans une « arène ». Absent du pack
  OTA : **R&D**, pas une fonction livrée. Paramètres lus dans le bytecode :
  - service au stand = transit 18 s + max(carburant ÷ 2 L/s, pilote 8 s) + pneus 28 s +
    dégâts 25 s/niveau (suspension 150 s) ; relais max 4 h, volant max 14 h ;
  - usure → perte de temps : 0 au-dessus de 82 % de gomme, 2 s × ((82−g)/64)^1,6 jusqu'à la
    falaise à 18 %, puis + 0,3 s par point ; carburant plein = +1,2 s/tour ;
  - piste : humidité += pluie × dt/180 − (5e-5 × (T piste − 5) + 2e-6 × voitures) × dt ;
  - duel attaquer/défendre/céder : chance plafonnée à 0,95, risque d'incident par posture.
- ✅ **Fonctions livrées (pack lisible), nouveau par rapport aux passes précédentes** :
  - **API REST LMU** `127.0.0.1:6397` (thread, TTL 8 s, 5 états de fraîcheur) : lus
    `getVehicleCondition`, `UIScreen/RepairAndRefuel` (table du jeu « N % → M tours »,
    `pitStopLength`, prévision météo du jeu), `tireinfo`, `brakeinfo`, `summary`,
    `getPlayerGarageData` (bornes de chaque réglage), `watch/sessionInfo` (durée de course dès
    la formation), `sessions/weather` ; écrits `PitMenu/loadPitMenu` (pneus, ratio, énergie)
    et `garage/setup` (sauvegarde/chargement).
  - **Stratégie** : registre des arrêts rivaux (états `mPitState` 2-4 seulement : l'état 1 est
    une demande pas toujours suivie), « le leader rentre », undercut/overcut simulés tour par
    tour, combien de pneus changer (3 s/pneu + chauffe, seuil 3 s net), croisement slicks/pluie
    au niveau d'humidité 12 (+4,6 % / −2,5 %, mesuré sur 60 535 tours), temps de service appris
    (ridge λ = 3 : base + % plein + pneus[n]), feuille de relais (doubles, nuit calculée par le
    soleil, rotation ou équilibrage), réponse « je rentre ? » = oui / non / pas encore (« tu as
    jusqu'au tour N »).
  - **Setups** : table symptôme × phase × régime → chaîne de leviers ; une question fermée,
    un levier à la fois ; montée par paliers (+2 / −1 cran, 4 crans max) ; verdict mesuré par
    virage **et** au tour (2σ, Bonferroni, ≥ 2 zones) ; nouvelle version `.svm` à chaque essai
    (jamais d'écrasement) avec lignée ; programme d'essais coché automatiquement. Tout cela est
    gaté en palier payant ; l'A-B-A est cité mais **non implémenté**.
  - **Carrière** : bilan, « ce qu'il me faut pour le titre » (barème WEC, manches à ±7 j),
    défaut récurrent, carte « Wrapped » en PNG 1080×1350.
  - **Équipe / régie** : instantané ~1 Hz vers leur serveur (clé d'équipe), régie locale
    `:8777` pour tablette, page publique streamer (mode masqué).
  - **Carte des positions** : tracé mesuré depuis `mPos` (240 points selon la distance).
  - **Moments** :
    - capture : WGC + D3D11, son du jeu par loopback **par processus**, anneau de 60 s en RAM ;
    - montage : paysage et 9:16, radio en pistes séparées ;
    - détection par faits (contact > 2 000 ou −30 km/h, roue dans roue ≤ 5 m, ≥ 3 places au
      départ…).
  - **Mises à jour** : manifeste signé Ed25519 (Cloudflare R2), packs de code SHA-256 chargés
    par-dessus l'exe, retour au dernier bon pack, quarantaine de 24 h après 2 plantages.
- ✅ **Nouveau en 0.8.27** :
  - ingénieur qui demande ses préférences (chronos : chaque tour / meilleur / quand ça change /
    aucun) et les retient par type de séance ;
  - **concision** : mesuré sur leur flotte (28 345 annonces, 312 pilotes), les « tais-toi »
    suivent des rafales → un incident = constat + bilan, pas plus ; tour lancé de qualif muet ;
  - chauffe des pneus **mesurée** par circuit/voiture sur les sorties de toutes les voitures ;
  - noms courts à la radio (marque + modèle, « au Mans ») ;
  - dossier de faits typé préparé sans IA, le LLM ne fait que formuler ;
  - icône dans la zone de notification, lanceur de jeux.
- ✅ **Déjà chez nous** (vérifié dans le code) : carcasse pneus, énergie virtuelle, batterie,
  prévision `.wet` (`forecast.ts`), « préviens-moi quand » (`router.ts:429`), coach par virage
  (plus fin que le leur).
- 📋 **Idées ⑳–㉞** (priorité = valeur ÷ effort) :
  - ⑳ pont REST LMU en lecture seule (débloque ㉑, ㉒, ㉕) ;
  - ㉑ registre des arrêts rivaux + « le leader rentre » + arrêts restants (dans `rivalPits.ts`) ;
  - ㉒ combien de pneus changer + croisement slicks/pluie ;
  - ㉓ temps de service appris + chauffe mesurée (dans `pitLoss.ts`) ;
  - ㉔ feuille de relais / rotation des pilotes (T11) ;
  - ㉕ assistant setup guidé + bornes par voiture + verdict A/B par virage, avec un **A-B-A**
    qu'ils n'ont pas ;
  - ㉖ programme d'essais coché automatiquement ;
  - ㉗ carrière / saison + carte Wrapped ;
  - ㉘ carte live des positions + **heatmap d'incidents** (données `LMU_Data` + XML ; absente
    chez eux) ;
  - ㉙ Discord Rich Presence + webhook (absents chez eux) ;
  - ㉚ concision incident/qualif + noms courts ;
  - ㉛ préférences de l'ingénieur apprises ;
  - ㉜ dossier de faits typé pour le Coach IA (prolonge ⑰) ;
  - ㉝ marque-pages « moments » dans la timeline de session (sans vidéo) ;
  - ㉞ écriture REST (menu de stand, setup) en opt-in, après ⑲.
- 📋 **Prochaine étape** : arbitrage de l'utilisateur. Recommandation : **⑳ puis ㉑**, avec un
  effort faible, de la valeur en course et une base pour ㉒/㉕. Vérifier sur le jeu réel que
  le port 6397 répond en séance (l'interface web LMU doit être active).



### 2026-10-15 — Voix en ligne : bouton « Préparer la voix »

**Demande** (session lancée par la session coach audio) : pré-générer en une fois les
phrases fixes de l'ingénieur avec la voix en ligne et les ranger dans le cache disque,
pour que leur première annonce soit instantanée.

- ✅ **Liste des phrases** (`src/lib/cloudVoicePrep.ts`, module pur) : `CLOUD_PREP_KEYS` =
  les 22 gabarits `live.v*` sans variable que `useRaceEngineer.ts` dit en `normal` ou
  `chatty`. Toutes les variantes `A | B | C`, normalisées comme `speak`
  (`voice.ts::cloudPrepTexts`), filtrées par `isFixedPhrase` (désormais partagé avec
  `voice.ts` : même critère que la course). Textes personnalisés de l'utilisateur pris
  en compte (`getMessageText`). **Exclus** : `critical` (drapeaux jaune/FCY/rouge, box,
  crevaison, pénalité, mécanique), spotter (`vSpot*`), coach par virage — ils ne passent
  jamais par la voix en ligne. Environ **36 phrases et 1 000 caractères par langue**
  (≈ 0,015 à 0,05 $).
- ✅ **Garde-fou anti-dérive** (`radio.suite.ts`, « préparer la voix en ligne ») : le test
  relit le source de l'ingénieur et retrouve la priorité de chaque `t("live.vX")`. Une
  clé de la liste dite en `critical`, ou une nouvelle annonce `normal`/`chatty` sans
  variable absente de la liste, fait échouer `npm test`.
- ✅ **Devis local avant tout envoi** (`cloudVoice.ts::planCloudPrep` + Rust
  `tts_cloud_cache_missing`) : nombre de phrases à générer sur le total, caractères,
  coût estimé (`estimateCostUsd`, tarifs publics du README de l'étude). Phrases déjà
  en cache comptées comme prêtes, jamais renvoyées.
- ✅ **Génération sur clic seulement** (`runCloudPrep`) : séquentielle, délai 15 s par
  phrase, même clé de cache que `cloudSynth` (`cacheKeyFor`, factorisé). Barre de
  progression + « Annuler » (arrêt après la phrase en vol). **Pause après échecs
  respectée** : deux échecs d'affilée mettent la voix en ligne en pause (règle
  existante), la préparation s'arrête et le dit. **Invalidation** : l'identité
  (fournisseur, modèle, voix, langue, vitesse) est figée au lancement ; si elle change
  en route, la préparation s'arrête (« changé ») ; le devis est recalculé à chaque
  changement, donc l'état « prête » est toujours celui de la voix affichée. Les anciens
  fichiers restent sur disque sous leur ancienne clé (relus si on revient à l'ancienne
  voix) ; « Vider le cache » libère la place.
- ✅ État de la préparation dans le module (`snapshot.prep`) : quitter la Config ne
  l'interrompt pas, la progression réapparaît au retour.
- ✅ i18n 5 langues (12 clés `config.cloudVoicePrep*`), changelog 1.0.10.
- ✅ Contrôles : `tsc -b` OK, lint 0, `npm test` 520 OK, `cargo test` 52 OK (dont
  `missing_keys_lists_absent_empty_and_invalid`).
- ⏳ Non vérifié en réel : aucun appel à un fournisseur (pas de clé), ni dans l'app Tauri
  (l'aperçu navigateur n'a pas `invoke`).
- 📋 **Prochaine étape** : avec une vraie clé, lancer « Préparer la voix » en FR puis
  rouler 10 min : vérifier que les annonces préparées partent sans latence (compteur
  « phrases servies par le cache » qui monte) et que le coût affiché colle à la
  facture du fournisseur.

### 2026-10-15 — Qualité de la voix : Kokoro vs Piper, voix Piper, voix en ligne (étude + prototype)

**Demande** (session lancée par la session coach audio) : évaluer Kokoro-82M, chercher de
meilleures voix Piper (DE/IT surtout), concevoir une voix en ligne avec la clé de
l'utilisateur, puis prototyper la meilleure piste derrière un réglage désactivé par défaut.
Rapport complet, tableau chiffré et WAV d'écoute : **`voice-eval/README.md`**
(`voice-eval/wav/<langue>/`, ignoré par git, ~40 Mo ; scripts dans `scripts/voice-eval/`).

- ✅ **Protocole** : 10 phrases radio par langue tirées des gabarits réels. Piper mesuré
  comme le worker de `tts.rs`. Kokoro en ONNX brut (onnxruntime 1.23, espeak-ng).
  Mesures au repos puis sous charge de 6 et 12 threads (synthèse en priorité basse).
  Intelligibilité : transcription Whisper small et taux d'erreur par caractère (CER).
- ✅ **Kokoro-82M écarté** :
  - Apache-2.0, mais **pas d'allemand** et une seule voix FR (corpus SIWIS, 6,8 %
    d'erreurs, comme Piper) ;
  - fp32 325 Mo seul utilisable : l'int8 est 2 à 3 fois **plus lent**, le q8f16 plante
    onnxruntime CPU ;
  - **1,0-1,2 s** à 2 threads (1,3-1,8 s sous charge), contre 0,1-0,3 s pour Piper
    medium ;
  - il faudrait un second onnxruntime (≥ 1.17, Piper livre le 1.14).
- ✅ **Voix Piper** (catalogue relu au commit HF `c10ece1a`) :
  - **IT Serena medium** : 0,4 % d'erreurs contre 4,4 % (Paola) ;
  - **ES Sharvard medium** : 2,0 % contre 11,1 % (DaveFX), voix homme et femme ;
  - même latence que les voix actuelles ;
  - DE : Thorsten medium reste (high plus net, mais 3 à 14 fois plus lent) ;
  - FR et EN : statu quo. `fr_FR-mls` est inutilisable (78 %).
  - **Ajoutées au catalogue comme alternatives** (`assets.rs` : champ `commit` par voix,
    `HF_COMMIT_2026`, SHA-256). Les défauts ne changent pas.
  - Serena (entraînée avec Piper ≥ 1.5) déclare des diphtongues que notre `piper.exe`
    refuse : `sanitize_voice_json` les retire au téléchargement (3 tests `cargo`).
- ⚠️ **Découverte** : sous 12 threads saturés, Piper en priorité basse monte à **1-5 s**
  par phrase (14 s en « high »). `piper.exe` ne borne pas ses threads onnxruntime. Avec
  6 threads occupés, ça reste correct (0,2-0,6 s). À vérifier en jeu réel, cf. section 7.
- ✅ **Prototype « Voix en ligne (bêta) »**, désactivé par défaut (Config → Audio / Voix,
  sous « Moteur ») : OpenAI (gpt-4o-mini-tts), ElevenLabs (Flash v2.5), Cartesia (Sonic 3.6 ;
    requête recalée le jour même sur la doc API : version `2026-08-14`, `Authorization: Bearer`,
    vitesse dans `generation_config` — la 1ʳᵉ écriture, d’après une doc ancienne, aurait échoué ; voix par défaut **par langue** choisies par le mainteneur — FR `8f1e9d27-96ff-405e-9213-7432a784ac0b`, EN `5ee9feff-1265-424a-9d7f-8e4d431a12c7`, ES `21c2f7ab-dacb-4847-a593-3cd20668c4b3`, IT `c8403b5c-6465-4396-9065-a440d376528a`, DE `b7187e84-fe22-4344-ba4a-bc013fcb533e` — via `defaultVoiceByLang` + `providerDefaultVoice()` ; le champ « Voix » saisi reste prioritaire pour toutes les langues).
  - Rust `tts_cloud.rs` : relais avec **liste blanche d'hôtes HTTPS**, délai borné,
    **cache disque des phrases fixes**, `tts_cloud_cache_clear` ; tests `cargo`.
  - `cloudVoiceProviders.ts` + `cloudVoice.ts` : clé chiffrée par fournisseur
    (`tts-<id>`), pause 60 s après 2 échecs, consommation du mois.
  - `voice.ts` : seulement pour `normal` / `chatty` et les réponses au pilote
    (`announceAnswer`, appelée dans `useCoachVoice` et `AICoachPanel`). **Jamais** pour
    `critical`, le spotter, le coach par virage ni « Répète ». Piper parle à la place en
    cas d'échec ou au-delà de 3 s.
  - i18n 18 clés × 5 langues ; changelog 1.0.10 (2 entrées : voix en ligne, nouvelles
    voix).
- ✅ Contrôles : `tsc -b` OK, lint 0, **428 tests**, `npm run build` OK, `cargo test`
  51 OK (+5).
- ⚠️ **Non vérifié** :
  - aucun appel réel aux fournisseurs (pas de clé) ;
  - rendu dans l'app Tauri non vu à l'écran : le bloc n'apparaît que sous Tauri ;
  - téléchargement de Serena et Sharvard par l'app non testé de bout en bout (le
    nettoyage du JSON est testé, et la voix fonctionne avec un JSON nettoyé de la même
    façon).
- ℹ️ Une session sœur modifiait en même temps `ConfigV2.tsx`, i18n, `voice.ts`,
  `useCoachVoice.ts`, `app.ts` et `changelog.ts` (bouton de volant, mot déclencheur) :
  ajouts localisés, rien d'écrasé constaté (tsc, lint et tests verts sur l'ensemble).
- 📋 **Prochaine étape** :
  - écouter `voice-eval/wav/it` et `voice-eval/wav/es` pour décider si Serena et
    Sharvard deviennent les défauts IT et ES (changer le défaut côté app, pas le fichier
    `<langue>.onnx`) ;
  - avec une clé, cliquer « Tester » pour chaque fournisseur et noter la latence ;
  - rouler 20 min avec la voix en ligne pour valider le relais par Piper (couper le Wi-Fi
    en roulant).

**Complément 2 (même jour) — liste des voix + Google Cloud** (demande : « lister les voix
disponibles », pour Cartesia, ElevenLabs, OpenAI, et « Google le propose aussi »).
- ✅ **Liste des voix dans la Config** (`VoicePicker` de `CloudVoiceSettings.tsx`) :
  - champ avec recherche par nom (`Combobox` existant), liste chargée automatiquement
    (fournisseur, clé ou langue changés), bouton « Recharger » ;
  - **une voix retenue par langue de l'app** (`voiceByLang` dans `voice_cloud`), bouton
    « Par défaut » ;
  - un identifiant saisi à la main reste accepté (aucune perte) ;
  - l'ancien champ « voix pour toutes les langues » est converti au chargement en
    choix par langue (même rendu).
- ✅ **Sources** :
  - Cartesia : `GET /voices?language=` (100 par page) ;
  - ElevenLabs : `GET /v2/voices` (voix du compte ; celles vérifiées pour la langue
    d'abord) ;
  - Google : `GET /v1/voices?languageCode=` (Chirp 3 HD d'abord) ;
  - OpenAI : pas d'API de liste, catalogue fixe de 13 voix.
  - Nouvelle commande Rust `tts_cloud_get_json` (GET, même liste blanche, 15 s).
- ✅ **4ᵉ fournisseur : Google Cloud Text-to-Speech** :
  - hôte `texttospeech.googleapis.com` ajouté à la liste blanche, clé `X-Goog-Api-Key` ;
  - défaut `<locale>-Chirp3-HD-Charon` par langue, pas de ligne « Modèle » (`noModel`) ;
  - audio en base64 dans du JSON, décodé par `decodeAudio` (le cache disque garde la
    réponse brute) ;
  - indice dans la Config : l'API « Cloud Text-to-Speech » doit être activée sur le
    projet de la clé ;
  - tarif de 30 $/M caractères au-delà d'environ 1 M gratuit par mois, **de mémoire**
    (page de prix illisible) : à confirmer.
- ✅ i18n : 7 clés × 5 langues ; changelog 1.0.10 mis à jour ; `tsc`, lint, 520 tests,
  `cargo test` 52 OK. L'app en mode dev s'est recompilée.
- ⚠️ Non vérifié : aucun appel réel (pas de clé), donc ni les listes ni la synthèse
  Google n'ont été vues. Le nom par défaut « Chirp3-HD-Charon » par locale est à
  confirmer avec la liste.

**Complément 3 (même jour) — retours du mainteneur en testant l'app (mode dev)** :
- ✅ **Audio / Voix réorganisé en 5 sous-onglets** sous l'interrupteur « Annonces
  vocales » (retours « pas logique », « trop de menus, c'est le bordel ») :
  - Voix · Annonces · Parler à l'ingénieur · Spotter · Coach par virage ;
  - état `voiceTab` dans `ConfigV2.tsx` ;
  - le dépliant « Réglages des annonces », qui pendait sous « Enregistrer une
    session », est supprimé : son contenu forme l'onglet Voix ;
  - la pastille « Piper actif » est conservée ;
  - message si les annonces sont coupées ;
  - aucun réglage retiré.
- ✅ **Liste des voix** :
  - le `Combobox` partagé faisait défiler **toute la page** (`scrollIntoView`) : le
    champ sortait de l'écran. Il fait maintenant défiler le panneau seul, ce qui
    profite aussi au choix du modèle IA ;
  - champ stylé avec une flèche ; taper = rechercher, sans rien enregistrer ;
    seul un choix dans la liste, ou un identifiant inconnu saisi en entier,
    change la voix ;
  - **seulement les voix de la langue**, d'après la locale de la voix : le filtre
    `language` de Cartesia laisse passer des voix d'autres langues ;
  - **filtre par pays** (fr-FR, fr-CA…), calé sur le pays de la voix utilisée ;
  - mise en page sur deux niveaux.
- ✅ Bloc renommé **« Voix IA en ligne (bêta) »** (5 langues, changelog).
- ✅ **Bouton « Tester » à côté du prénom radio** : « {{name}}, dernier tour. Ramène-la
  à la maison. », dit avec la voix des annonces d'information (voix IA si active).
- ⚠️ **Pendant mes essais de l'app par contrôle d'écran, le mainteneur l'utilisait en
  même temps** : nos clics se sont mélangés, et la voix FR a changé plusieurs fois
  (valeur finale `d9f4af15-…`, sans doute la sienne). Leçon : ne pas piloter l'app
  pendant qu'il teste, se limiter aux captures.
- ✅ Changelog 1.0.10 (entrée « improved » réécrite) ; `tsc`, lint, 520 tests OK.
- ✅ Dépliant **« Réglages du spotter »** supprimé à son tour : l'onglet Spotter montre
  ses réglages directement (pastille d'état de la reconnaissance conservée).
- ✅ **« Parler à l'ingénieur » sans IA utilisable** : avant, une question non
  reconnue recevait « Coach vocal incomplet : choisis un modèle ». Désormais :
  - toujours une réponse locale ;
  - `route()` expose `guess`, la meilleure intention même sous le seuil ou pour
    une question de jugement ; les décisions avec IA ne changent pas ;
  - une commande radio n'est **jamais** exécutée sur supposition ;
  - rien de reconnu → `coach.voiceLocalFallback` + `buildStatus` (le point de
    course) ;
  - l'astuce de configuration passe en toast, sans être dite ;
  - 4 assertions ajoutées à `radio.suite.ts` (524 tests OK).
- ✅ **Fusion ingénieur + spotter** (demande « fusionne les deux en organisant bien »,
  « l'ingénieur doit répondre à toute la liste des commandes », « tester avec et sans
  IA ») :
  - **une seule logique de réponse**, `src/lib/engineer/ask.ts` (`askEngineer`),
    sortie de `useCoachVoice` ; ordre : commandes → routeur → **liste des
    commandes** (`commandPick.ts` : dictée libre puis lecture stricte ; une question
    longue n'y passe que sans IA) → Coach IA → sans IA : supposition ou point de
    course ;
  - **double lecture d'une même prise de parole** : nouvelle commande Rust
    `ptt_end_dual` (dictée libre + grammaire fermée de la liste) ;
    `recognize_grammar_samples` mutualisé dans `stt.rs`. Côté navigateur :
    `stt_recognize_free` + `stt_recognize` ;
  - l'ancienne touche « Parler » du spotter (`spotterKeyTalk`) devient la
    **seconde touche** de l'ingénieur ; `useSpotter` ne garde que Statut / Mute /
    Répète ;
  - réglage **`pttRecognition`** (`ptt_recognition`) : `dual` (défaut) / `strict`
    (= ancien « Parler » du spotter, non reconnu → point de course) ;
  - Config : l'onglet Spotter disparaît (**4 onglets**). « Parler à l'ingénieur »
    est rangé en 6 sections : Parler · Tester l'ingénieur · Raccourcis sans
    parler · Commandes reconnues · Calculs · Reconnaissance vocale ;
  - **`EngineerTester`** : question tapée + exemples, boutons « Sans IA » / « Avec
    IA » (`mode` local / ai), réponse dite et affichée avec sa source ; en test
    (`dryRun`), les commandes qui agissent sont annoncées, pas exécutées ;
  - i18n 27 clés × 5 ; changelog (entrée « added » + 4 onglets) ; `tsc`, lint,
    **529 tests**, `cargo test` 52 OK ; l'app dev s'est recompilée.
  - ⚠️ Non testé à la voix : la double lecture (`ptt_end_dual`) et le secours
    strict sont à essayer en piste. Un test bruité serait idéal (moteur, casque
    ouvert).

v0.8.24) et `annonces`, lus en lecture seule depuis le compte du mainteneur.
Vidéos : interview AD SimRacing du 2026-09-24 (`2DKdWMN9fdc`), découverte Gran-Touriste
du 2026-10-15 (`5k9wxU2l-98`). Idées seulement, rien de repris dans le code.

- **Voix « HD » = cloud payant, financé par l'abonnement.**
  - Annonces : « la génération vocale HD a un coût de serveur réel à chaque seconde
    passée en piste ».
  - V1 sur abonnement : **19,99 €/mois ou 199,90 €/an**, essai gratuit 7 jours. Offre
    « Pionnier » pour les bêta-testeurs : 11,99 €/mois à vie.
  - L'abonnement inclut ingénieur vocal, coaching, spotter 360, assistant setup et
    clips vidéo.
- **Catalogue de voix réduit pour raisons de coût** (2026-10-01, v0.8.4.7) :
  - 16 voix (12 FR, 4 EN) ramenées à 8 : Pierre, Gérard, Inès, Amélie (FR) ; Clive,
    Ronald, Rowan, Gemma (EN) ;
  - **FR et EN seulement**, aucune langue de plus.
- **Incident fournisseur** (v0.7.2) : la voix HD « s'était tue » plusieurs heures.
  - Tout le monde est retombé sur la voix de secours.
  - Retour « sur un nouveau moteur », annoncé à moins d'une seconde de réponse.
  - Les choix de voix ont été remis à zéro.
  - C'est cohérent avec le passage d'ElevenLabs à Cartesia vu dans le code (09-25).
- **Phrases d'alerte pré-générées par voix** (v0.7.2, v0.8.9) : au choix d'une voix, ses
  alertes se téléchargent (« Téléchargement de la voix… » puis « Voix prête ✓ »). Une
  alerte nouvelle est « fabriquée une fois, puis instantanée ». C'est l'équivalent de
  notre cache disque des phrases fixes, mais généré à l'avance côté serveur.
- **Repli local** : la voix hors connexion (Piper) n'est plus proposée comme choix
  (v0.8.10) ; elle reste le secours automatique. Mêmes bugs que chez nous au début :
  spotter dit d'abord par la voix de secours, « go go go » par une voix d'un autre genre.
- **Rythme** : v0.8.23, débit plus nerveux imposé à tous et réglage de vitesse retiré ;
  v0.8.24, réglage remis (vitesse + bip radio). Les utilisateurs veulent garder la
  main : cela conforte notre règle « ne jamais perdre de fonctionnalité ».
- **Discours vs réalité** :
  - Dans l'interview (≈ 23:00), le développeur insiste : « voix locale dans le
    logiciel », « tu débranches Internet, le logiciel fonctionne », « pas des appels
    API », « temps de réponse moyen 100 ms ».
  - C'est vrai pour la compréhension des commandes (routeur local) et pour la voix de
    secours. C'est faux pour la voix HD (cloud payant) et pour les questions ouvertes
    (SDK Anthropic dans le code).
  - En course filmée (≈ 50:30-53:45), il s'écoule **~3 à 5 s** entre la fin de la question
    et la réponse parlée (PTT + STT + voix).
  - Réponses très courtes, style radio (« P6 en LMP2, c'est la 3 Laurent »).
- 📋 **Conséquences pour nous** :
  - notre voix en ligne avec clé personnelle est l'alternative honnête à leur modèle
    (pas d'abonnement, pas de quota imposé, 5 langues) ;
  - leur incident valide le relais automatique par Piper et la pause après échecs ;
  - idée à garder : **pré-générer les alertes fixes au choix d'une voix en ligne**
    (bouton « Préparer la voix » : ~300 phrases × 40 caractères ≈ 12 000 caractères,
    ~0,20 $ chez OpenAI), pour que même la première occurrence soit instantanée ;
  - mesurer notre propre délai question → réponse avec le même découpage (objectif
    < 2 s avec réponse locale).

### 2026-10-15 — Écoute de l'ingénieur : bouton de volant, micro prêt, mot déclencheur

**Demande** : « micro toujours ouvert et un mot déclenche l'écoute », puis, après la veille
de volant, gardé seulement pour un bot Discord d'équipe), « fais les deux : bouton de
volant en canal principal, mot déclencheur en option bêta désactivée par défaut ».

- ✅ **Bouton de volant** (Rust `commands/wheel.rs`, `hidapi` + `windows`
  `Win32_Media_Multimedia`) : `wheel_capture(timeoutMs)` → `WheelBinding` (winmm ≤ 32
  boutons, sinon HID brut appris **bit à bit** sans analyser le descripteur : ligne de
  base 300 ms, bits/octets bruyants exclus, front 0→1 tenu 40 ms) ; `wheel_watch(binding)`
  = fil unique ~100 Hz, événement `ptt-wheel {pressed}` (anti-rebond 20 ms, relâché
  forcé si débranché, reconnexion toutes les 2 s). Réglage `pttWheel` (`ptt_wheel`, JSON).
- ✅ **Moteur micro natif** (Rust `commands/voice_input.rs`, `cpal`/WASAPI) : flux mono
  rééchantillonné 16 kHz, tampon circulaire 1,5 s ; `ptt_begin(autoSend)` amorce la
  capture avec les **0,5 s précédant l'appui** ; `ptt_end` → dictée Vosk
  (`stt::recognize_free_samples`) ; bascule : `ptt-silence` après 1,5 s de silence (VAD
  énergie à plancher adaptatif) ou 8 s sans parole. Réglage `micReady` (`mic_ready`,
  défaut **actif** ; coupé = capture navigateur à l'appui, historique).
- ✅ **Mot déclencheur** (bêta, `wakeWordEnabled` défaut off, `wakeWord`, défaut par
  langue `live.wakeWordDefault`) : Vosk **à grammaire fermée** `[mot, "[unk]"]` (rien
  d'autre n'est transcrit), 2 lectures partielles consécutives → `wake-word` ; la phrase
  (tampon compris) est captée jusqu'à 1 s de silence (8 s max) puis dictée, mot retiré
  (`after_wake`) → `wake-utterance` ; mot seul → attente de la question 6 s
  (`wake-timeout`). Recherche coupée pendant que l'ingénieur parle
  (`voice_input_set_muted`, appelé par `voice.ts` à chaque lecture).
- ✅ Front : `useCoachVoice` refondu — touche, bouton de volant et mot déclencheur
  passent par le même `answerQuestion` (routeur local, IA pour l'ouvert) ; capture par
  le moteur si présent, sinon navigateur. Config Audio / Voix : « Bouton du volant »
  (Capter / Retirer), « Micro prêt en permanence », « Mot déclencheur (bêta) » + champ.
  i18n 5 langues, changelog 1.0.10 (3 entrées).
- ✅ Contrôles : `tsc -b`, lint, 428 tests TS, `cargo test` 46 OK (dont 14 volant + 3
  moteur), clippy sans avertissement sur les nouveaux fichiers, `npm run build` OK ;
  section Config vérifiée à l'écran (serveur de dev, état forcé).
- ⚠️ **Rien de testé sur matériel** : ni volant (aucun branché ici), ni micro en jeu.
  Points à vérifier : lecture du bouton jeu au premier plan, apprentissage HID sur un
  volant > 32 boutons, premier mot conservé, envoi auto au silence, fausses détections
  du mot (Discord, coéquipier), consommation CPU du moteur.
- 📋 **Prochaine étape** : essai en jeu sur la branche `feat/coach-audio` (bouton de
  volant d'abord, puis mot déclencheur) ; test manuel volant :
  `cargo test --lib live_capture -- --ignored --nocapture`.

### 2026-10-15 — Coach audio : lots A à E en une passe

**Demande** : « fais tout en une passe » (les 5 lots proposés dans l'entrée suivante).
code (vérifié par `git grep`). Chaque comportement nouveau a son réglage pour revenir
à l'ancien (règle « ne jamais perdre de fonctionnalité »).

- ✅ **Lot A — parler au bon moment** :
  - `engineer/focus.ts` : `BrakeMap` apprend les attaques de pédale (≥ 0,2, > 60 km/h,
    fusion à 40 m, « connu » si vu sur 2 tours, gardé entre sessions du même circuit) ;
    `driverBusy` = < 200 m d'un freinage connu, frein > 0,15, volant > 0,30
    (télémétrie > 1 s → levée).
  - `voice.ts` : garde `setSpeechGate` revérifiée **juste avant** chaque prise de parole
    non critique (ingénieur ET coach → fenêtres coordonnées) ; file retenue, réessai
    toutes les 150 ms ; TTL des annonces non critiques porté à 10 s quand la garde est
    active. `setDriverTalking` branché dans `mic.ts` (start/stop capture) : PTT tenu →
    l'annonce non critique en cours est coupée (et reprise), rien ne démarre.
  - `engineer/policy.ts` (`RadioPolicy`, dans `engineer.policy`) : familles sécurité /
    décision / situation / confort ; phases (départ jusqu'à 20 s après le tour 1 —
    sauf ingénieur lancé en cours de course —, stands, gel stratégie 20 dernières min
    ou 2 derniers tours avec le box critique conservé, damier, 30 s après un choc,
    20 s après un box).
  - Réglages `radioQuietZones` (`voice_quiet_zones`), `radioPhases` (`voice_race_phases`).
- ✅ **Lot B — être sûr d'être entendu** (`radioReplay`, `voice_replay`) : préemption →
  la phrase coupée revient une fois en tête (« Je répète : », `live.vRepeatPrefix`) si
  encore fraîche ; annonce importante (critique ou « décision ») périmée sans avoir été
  jouée → une seconde chance ; arbitre : anti-redite par texte (5 tours, champ `canon`
  = gabarit complet pour ignorer la variante tirée).
- ✅ **Lot C — voix** :
  - Rust `tts.rs` : **worker Piper persistant** (`--json-input --output_dir`, un process
    par modèle + `length_scale`, lecture stdout sur thread + `recv_timeout`, repli sur
    l'ancien lancement ponctuel, commandes passées en `async`) + commande `tts_warmup`.
    Mesuré : 470-1030 ms → 65-350 ms après la 1ʳᵉ phrase.
  - Cache LRU (60) des phrases fixes sans chiffre ; préchauffage au démarrage des
    annonces (drapeaux, box, crevaison, limiteur, + spotter) ; `prewarmSpeech`
    normalise désormais le texte (les clés de cache ne collaient pas dès qu'il y avait
    un chiffre — bug latent des callouts prédictifs).
  - `engineer/variants.ts` : variantes `A | B | C` (rotation sans redite consécutive,
    départ tiré par session) — 10 gabarits fréquents × 5 langues ; aperçu aléatoire
    dans l'éditeur ; prénom dosé (`radioDriverName`, moments formation / dernier tour
    100 %, tête / podium / record 50 %, ≥ 210 s, jamais deux de suite, jamais en alerte).
  - Chronos au dixième (`voiceLapPrecision`, défaut `tenth`, `ms` = historique).
- ✅ **Lot D — coach rigoureux** (`coachRigor`, défaut actif) dans `coach/voice.ts` :
  échantillons de temps par virage (≤ 12), « avant » figé au moment où le conseil est
  **réellement dit**, verdict de Welch (|t| ≥ 2, écart ≥ 0,05 s, plancher d'erreur
  0,02 s) dès 3 passages « après » ; « mieux » → dixièmes repris ; « pire » →
  `vCornerWorse` + virage clos ; inchangé à 6 passages → silence + virage clos ; non
  concluant à 8 tours → libéré ; conseil dit une fois + `vCornerWatching` ; course :
  12 tours entre deux conseils. Réponses locales « coach-moi » / « où je perds »
  (`coachCornerLosses()` dans `coach/service.ts`).
- ✅ **Lot E** :
  - Régimes à la voix (`radioBattle/Home/Essential/Quiet/Normal` dans `router.ts`,
    5 langues, « tais-toi jusqu'au tour N » via l'entité `lap`) — passent par
    Alt+C (donc seulement si le Coach IA est configuré) ; « tais-toi » seul reste la
    coupure totale historique.
  - Budgets par tour en course (`radioBudgets`) : situation 1/tour, confort 1/3 tours
    (essentiel : 3 / jamais), 2 messages max par rival et par tour.
  - **Spotter de proximité** (`proximitySpotter`, défaut **off**, bêta) : Rust
    `live.rs` expose `nearby` (repère joueur, calibration auto des axes par votes
    vitesse/accélération latérale) + `spotter_calibrated` ; `engineer/proximity.ts`
    (entrée 4,5/4,9 m, sortie 5,4 m, latéral 1,2-7 m, muet < 10 m/s ou |Δv| > 12 m/s,
    2 trames de confirmation, « toujours là » / 5 s) ; nouvelle priorité vocale
    `spotter` (rang 4, TTL 1,5 s) qui tient le canal 4 s.
- ✅ **Coach ≠ Coach IA** (retour utilisateur) : la touche Alt+C devient « Parler à
  l'ingénieur », déplacée de l'onglet Coach IA vers Audio / Voix (avec « Réponses
  instantanées sans IA »), et **écoute sans IA configurée** : commandes radio, questions
  de course et « coach-moi » en local ; sans IA, une intention reconnue est toujours
  répondue en local, une ambiguë prend la meilleure candidate, une question ouverte →
  `coach.voiceNoAi`. Note de renvoi dans l'onglet Coach IA. Vérifié à l'écran via le
  serveur de dev (état forcé `voiceAnnouncements` par import du store).
- ✅ Config (onglet Voix) : 7 réglages + coach rigoureux ; i18n 5 langues (gabarits,
  `vmWhen`, réglages) ; nouveaux gabarits éditables ; changelog 1.0.10 (`dev: true`).
- ✅ Contrôles : `tsc -b` OK, lint OK, **428 tests** (+ suite `radio.suite.ts`, 110
  assertions), `npm run build` OK, `cargo check` OK, `cargo test` 29 OK.
- ⚠️ **Rien de testé en jeu.** À vérifier en piste : apprentissage des freinages (silence
  avant chaque gros freinage dès le tour 3), PTT qui coupe la radio, latence Piper réelle
  en build release, verdicts du coach sur une séance d'essais, et surtout le spotter
  (calibration, côtés gauche/droite, faux positifs voie des stands).
- 📋 **Prochaine étape** : séance d'essais 20 min + course courte multiclasse avec le
  spotter activé ; noter tout faux « voiture à gauche/droite » et toute phrase entamée
  dans un freinage.

### 2026-10-15 — ielle, 2ᵉ passe avec l'outil REA (aucun code modifié)

**Demande** : installer `rea-agents` (outil de rétro-ingénierie, MCP + skill Claude Code)
Complète l'entrée du 2026-09-24, ne liste que **le nouveau**. Code propriétaire : idées
seulement, aucune ligne reprise.

- ✅ **REA installé** : `npx -y rea-agents@6.5.0 setup --client claude_code --yes`
  (serveur MCP `rea` dans `~/.claude.json`, sauvegarde `.claude.json.rea.backup`, skill
  `~/.claude/skills/reverse-engineer-anything`). Aucun moteur natif (Ghidra/IDA) configuré :
  inutile ici, l'app est du Python.
- ✅ **Méthode** : app = PyInstaller Python 3.12 (`<app>.exe` + `_internal/`), donc ni
  Electron ni binaire natif → REA n'apporte rien de direct. Lecture **statique** de la
  table des modules du `PYZ.pyz` (script maison en lecture seule, ~3 570 modules) + chaînes
  de quelques modules + ressources livrées en clair + site. Le serveur local
  (`127.0.0.1:42001`, Bottle) répond 500 hors de sa fenêtre pywebview : pas creusé.
- ✅ **Nouveau côté produit** :
  - **4 simus dans le code** : sources LMU, iRacing, ACC (dont broadcast), **R3E** ; le site
    annonce « ACC en validation, rF2 prévu ».
  - **IA = SDK Anthropic embarqué** (Claude), + voix en ligne `edge_tts` à côté de Piper ;
    STT Parakeet (640 Mo, int8 ONNX) / faster-whisper / Vosk.
  - **Monétisation en préparation** : licence signée Ed25519 liée à la machine, **paliers**
    (un palier sans dialogue IA ; un autre limité à N questions IA **par jour**). Les bêta-
    testeurs tournent en palier « pro » via un jeton bêta (non reproduit ici). La DLL du
    plugin rF2 est GPL « free only » : leur propre note dit « à ré-examiner à la bascule
    commerciale ».
  - **Moments** : clips vidéo automatiques des temps forts (départ réussi, places gagnées,
    dépassement, coude-à-coude, three-wide, contact) via un exécutable de capture séparé
    (`<app>Capture.exe`), rendu 1080p/2K et **9:16** (réseaux sociaux).
  - **Réglage auto du menu des stands** : codé pour l'**énergie** (`pit_controle`, boucle
    fermée Incrément/Décrément + relecture, abandon si `mHWControlInputEnabled = False`,
    « le pilote garde la main »).
  - **Carnet d'ingénieur hors ligne** : 11 fiches markdown (sous/survirage, pression et
    température pneus slick/pluie, pluie, carburant, freinage dégressif, anti-roulis,
    tour de chauffe, undercut/overcut), chacune avec `confiance` ; « faible » = jamais dite
    à la radio, seulement donnée en contexte à l'IA. Bonne règle anti-hallucination.
  - **Laboratoires internes** : `intelligence_lab` (arène de scénarios de conversation,
    oracles, campagnes) et `replay_lab` (capture + rejeu de séances) pour tester l'ingénieur
    sans rouler.
  - **Nouveaux modules « cerveau »** (noms seuls) : jumeau probabiliste/ombre, fantôme,
    registre et hypothèses de rivaux, rejoin, dégâts, soleil, talonnage, coaching pilotage
    / geste pilote, diagnostic + lignée + verdict de setup, feuille de relais, équipage.
  - **Désactivés derrière drapeau** : Régie (`regie_active = False`, « roadmap D22 ») et
    overlay en jeu (« retours bêta 15/07/2026 »).
  - **Circuits** : 46 images issues de « track-atlas (OSM/ODbL) » — tracés réels, pas ceux
    du jeu → incompatible avec notre règle de ne pas intégrer de tracé erroné.
  - **Site** : mise sur « < 10 ms calcul local, ~100 ms voix, 0 % FPS », connexion bêta par
    Discord, assistant setup `.svm` annoncé « en validation » (1 levier, 1 cran, validé en piste).
- 📋 **Idées en plus de ①–⑯** : ⑰ fiches de savoir avec niveau de confiance (seules les
  sûres sont dites à la voix) pour notre Coach IA ⑱ banc de rejeu de séances pour tester le
  coach live hors piste (prolonge le corpus du lot 4) ⑲ réglage auto de l'énergie au stand
  (étude, opt-in, abandon propre si le jeu n'écoute pas).
- 📋 **Prochaine étape** : arbitrage utilisateur sur ⑰–⑲ ; recommandation = ⑰ (effort
  faible, renforce la fiabilité du Coach IA, 100 % hors ligne).

**Complément (même jour) — le coaching audio, comparé au nôtre.** Le pack OTA actif
(`%LOCALAPPDATA%\<dossier de l'app>\maj\pack_277`, v0.8.26) contient les **sources `.py`
lisibles** (489 fichiers). Lecture par 3 agents en parallèle : sortie audio (`voix.py`,
`radio_base.py`, `humanisation.py`…), décision de parole (`cerveau/parole.py`,
`arbitre_proactif.py`, `concentration.py`, `accuses.py`), coaching de pilotage
(`coaching_pilotage.py`, `coaching_geste.py`, `fantome.py`) ; un 4ᵉ a cartographié le
nôtre. Idées seulement, rien de copié.
- ✅ **Où on est déjà au niveau ou devant** : arbitre 3 lois + rafale 3/12 s, ton avec
  tenue 30 s, routeur PTT local (même barème), effet radio, et surtout le **diagnostic
  par virage** (9 causes sur grille 4 m, seuils adaptatifs 2σ/1σ, niveau auto-calibré —
  le leur ne compare qu'au meilleur tour perso sur 60 tranches à ~4 Hz).
- ✅ **Leurs mécanismes qui nous manquent** :
  - **Silence anticipé** : pas de début de phrase non critique à moins de **200 m d'un
    freinage appris**, frein > 0,15, volant > 0,30, lapeur en train de passer ; revérifié
    **juste avant le son** (attente max 12 s, puis dite). Chez nous : frein > 0,5 /
    braquage > 0,4 instantanés (`driving.ts:10`), donc une phrase peut démarrer juste
    avant le freinage ; et la fenêtre calme du coach (`coach/voice.ts`, gaz ≥ 90 % +
    temps avant freinage) n'est pas partagée avec l'ingénieur.
  - **Pilote qui parle** : rien ne démarre pendant le PTT (chez nous : aucune coupure).
  - **Phases** : départ = affiché sans voix jusqu'à 20 s après le tour 1 ; voie des stands
    = messages de piste muets ; **20 dernières minutes = stratégie gelée** (un seul point
    final), pas de box qui ne rapporte rien ; après le damier = débrief seul ; calme
    après crash (sécurité seule) et après un BOX dit.
  - **Préemption** : un critique coupe le non critique en cours, vide la file non urgente,
    et la phrase coupée est **redite une fois** (≤ 12 s). Chez nous : interruption
    seulement par rang strictement supérieur, rien n'est rejoué.
  - **Accusé de lecture** : une consigne n'est « en vigueur » qu'au départ réel du son ;
    perdue → une seule reprise « Je répète… », puis abandon.
  - **Anti-redite** sur 5 tours : texte déjà dit, oscillation A-B-A, phrase proche d'un
    autre émetteur. Chez nous : texte exact seulement.
  - **Budgets par classe et par tour** (situation 1/tour, coaching 1/2 tours, confort
    1/5 tours) + **2 messages par rival et par tour**.
  - **Régimes à la voix** : « bagarre » (sécurité seule), « on ramène la voiture »,
    « juste l'essentiel », « tais-toi jusqu'au tour N » ; mémorisés entre courses.
  - **Voix** : variantes (pools de 5, départ tiré par séance), prénom ≤ 1 fois / 210 s,
    jamais de félicitation après une perte ; chronos **au dixième** ; phrases figées
    (drapeaux, spotter) en **cache + préchauffage** au démarrage. Chez nous : un seul
    gabarit par clé, chrono au millième lu en entier, et **Piper relancé (process +
    modèle) à chaque phrase** (`tts.rs:204-233`), sans cache côté ingénieur.
  - **Coach — verdict honnête** : « avant » = toutes les mesures propres de la zone (≤ 12),
    « après » = ≥ 3 tours propres, test statistique, attente max 8 tours ; seuls
    « mieux » et « pire → oublie mon conseil » sont dits ; inchangé/pire **ferme le
    virage pour la séance**. Chez nous : « voilà, c'est ça » après 2 passages propres
    (sensible au retour à la moyenne) et aucun « oublie ». Le conseil annonce la
    vérification (« je regarde les prochains passages »). En course : 12 tours entre deux
    conseils, détail virage par virage seulement sur « coach-moi ».
  - **Questions locales** (sans IA) : « coach-moi » (2 virages les plus coûteux),
    « je freine trop tard à X ? », « où je perds », « ma vitesse en courbe ».
  - **Spotter de proximité** (gauche/droite/libre, géométrie classique 4,5/4,9 m) qui
    **tient le canal 4 s** : nous n'avons qu'un spotter à la demande.
  - **Mode observateur** : chaque candidat journalisé avec son motif de rejet, pour
    régler l'arbitre par rejeu.
- 📋 **Propositions (réglages pour garder l'ancien comportement)** :
  - **Lot A — parler au bon moment** : module de concentration commun ingénieur + coach
    (zones de freinage déjà connues du coach, seuils 0,15/0,30, revérif avant le son),
    silence pendant le PTT, phases (départ, stands, damier, gel de fin de course).
  - **Lot B — être sûr d'être entendu** : préemption + reprise unique, accusé de lecture,
    anti-redite élargie (A-B-A, 5 tours).
  - **Lot C — une voix plus vivante et plus rapide** : Piper en processus persistant (ou
    cache + préchauffage des phrases figées), variantes par clé (les gabarits édités par
    l'utilisateur restent prioritaires), chrono au dixième (réglage), prénom dosé.
  - **Lot D — un coach plus honnête** : verdict statistique, « oublie mon conseil »,
    fermeture du virage sans effet, réponses locales « coach-moi » / « je freine trop
    tard à X ? ».
  - **Lot E — plus gros** : régimes à la voix, budgets par classe/rival, spotter de
    proximité.
- 📋 **Prochaine étape** : choix utilisateur ; recommandation = **Lot A** (le plus
  ressenti en piste, effort moyen, la carte des freinages existe déjà dans `src/lib/coach`).



### 2026-10-09 — Site unique : vitrine + classements sur lmu.cparfait.ovh

- ✅ **Commits et push** de la veille : `e1e6f75` (travail 1.0.10 : positions en classe, freins,
  coach IA, Setups) et `6be10fc` (comparaison de pilotes) sur `origin/main`.
- ✅ **Demande mainteneur** : « fusionner les deux sites, vitrine et classement ; tout au même
  endroit ». Arbitrages : VPS avec l'API, adresse principale `lmu.cparfait.ovh`, palette de l'app
  partout (décision en §2).
- ✅ **Rapatriement** de la vitrine dans `community/site` : `index.html` (accueil) et
  `changelog.html`, `assets/js/{i18n,app,changelog,analytics}.js`, `assets/css/vitrine.css`
  (ex-`style.css`, réduit au contenu : palette, base, boutons, en-tête, pied de page retirés),
  `assets/img` (5,3 Mo de captures) ; scripts de capture dans `community/site-tools/`. L'ancien
  accueil des classements devient `classements.html` (liens internes, fil d'Ariane, « retour »).
- ✅ **Socle commun** : `assets/boot.js` (thème + langue avant le rendu, fichier car la CSP
  interdit le script en ligne ; `?lang=` retenu > `lmu-lang` > navigateur > anglais ; clair par
  défaut) sur toutes les pages ; `chrome()` (`site.js`) construit l'en-tête (Fonctionnalités,
  Captures, Classements, Installation, FAQ, Nouveautés ; recherche de pilote en loupe ≤ 1360 px,
  menu ☰ ≤ 1100 px, Télécharger avec `data-dl`) et le pied de page de la vitrine (mot du dev,
  licence/OhneSpeed, « aucun cookie… sur ses visiteurs » — précisé : le service, lui, reçoit les
  tours partagés). Libellés repris du dictionnaire de la vitrine ×5 ; 5 clés devenues inutiles
  retirées. La vitrine garde son script (galerie, version GitHub, liens .exe directs, apparitions,
  suivi de section) branché sur le socle (`lmu:theme` pour ses captures claires/sombres) ; son
  dictionnaire devient `VITRINE_I18N` ; `site.js` ne traduit les `data-i18n` que hors vitrine
  (clés homonymes `nav.how`, `how.kicker`, `how.title`).
- ✅ **Serveur** : CSP ouverte à GoatCounter (`gc.zgo.at`, `cparfait.goatcounter.com`) et à
  `api.github.com`, rien d'autre ; redirection 301 des `redirectHosts` (défaut
  `lmustatsviewer.cparfait.ovh`, env `REDIRECT_HOSTS`) vers `PUBLIC_URL`. Tests 38/38.
- ✅ **App** : lien « Aussi sur lmu.cparfait.ovh » → `/classements.html` (avec `?me=`). Changelog.
- ✅ Vérifié sur API locale PGlite + démo : accueil, nouveautés (versions GitHub chargées sous la
  CSP), classements, combo + comparaison ; clair/sombre, FR/EN, mobile (menu ☰), console propre.
  Corrigés en route : ☰ visible sur grand écran (spécificité), repère de section resté allumé
  sur « Classements » (toutes les sections suivies), nom tronqué ≤ 420 px (logo seul).
- 📋 **Prochaine étape (mainteneur)** : DNS `lmustatsviewer` → VPS, l'ajouter au proxy host NPM de
  `lmu.cparfait.ovh` (certificat), redéployer la pile (`update-from-github.sh`), vérifier la
  redirection, puis arrêter le conteneur `lmustatsviewer-site` du Docker domestique. Les liens
  externes (README GitHub, Discord, annonces) peuvent passer à `lmu.cparfait.ovh`.

### 2026-10-08 — Classements : comparaison de pilotes d'un clic sur un pseudo (app + site)

- ✅ **Demande mainteneur** : « en cliquant sur le pseudo, une fenêtre de comparaisons, sur l'app et
  le site », comme l'onglet Comparaison d'une course. Vous à gauche (sinon le 1er ; le pilote juste
  devant si on clique son propre nom), le pilote cliqué à droite, chacun modifiable.
- ✅ **Serveur** : route publique `GET /combos/compare?…&tags=#a,#b` (1 à 4 repères, mêmes filtres
  que le classement) → ligne du classement + `best_s1..3` (tour idéal de la session), `top_speed`,
  `median_lap`, `valid_laps`, pneus, `session_type`/`setting`, `combo_sessions`/`combo_laps`.
  `bestPerDriver` sélectionne ces colonnes ; rang factorisé (`ranks()`). **Aides de pilotage non
  publiées** (envoyées, jamais montrées pilote par pilote). Test dédié, 37/37.
- ✅ **App** (`Classement.tsx`, `DriverCompare`) : nom cliquable dans le classement d'un combo →
  fenêtre (portail) : cartes des 2 pilotes, écart, barres par secteur du côté du plus rapide,
  phrase « X : 1.238 s de retard au tour, dont 0.490 s en S2 » (+ secteur repris), tableau du
  meilleur tour (meilleur des deux en couleur, retard de l'autre à côté). Avertissement si classes
  ou versions diffèrent. **Repli** : serveur sans la route (404 → `null`) → temps, secteurs,
  version, date du classement seulement. Route ajoutée à `PUBLIC_ROUTES` (Rust) et `CommunityRoute`.
  20 clés `leaderboard.cmp*` ×5. Changelog 1.0.10 (added). tsc, eslint, cargo check OK.
- ✅ **Site** (`combo.js`, `site.css`, `?v=50`) : même fenêtre (`select` natifs, Échap/clic dehors),
  clés `cmp.*` ×5. Vérifié sur une API locale PGlite + démo (250 pilotes) : clair/sombre,
  desktop/mobile, anonyme, « (vous) » via le repère mémorisé. Corrigé en route : la grille de la
  fenêtre écrasait les blocs `overflow: hidden` sur petit écran (`grid-auto-rows: max-content`).
- ⚠️ App non vue dans Tauri (pas de rendu hors app) : vérifiée par typage + lint seulement.
- 📋 **Prochaine étape** : déployer l'API + le site sur le VPS (la fenêtre de l'app reste
  minimale tant que la route n'y est pas), puis contrôler la fenêtre dans l'app sur un vrai combo.
- ✅ **Décision mainteneur** : les aides ne sont **pas** publiées dans la comparaison (ni ailleurs,
  pilote par pilote) → section 2.
- ✅ **Retours en test (même jour)** : soulignement au survol des pseudos retiré (app + site).
  **Mise en avant** de la fenêtre (« ça manque de mise en avant des infos ») : conclusion en tête
  dans un encadré (`<b>` via `Trans` côté app, gabarit i18n + nom échappé côté site, tournure neutre
  « En S1, c'est l'inverse : … »), retard en **pastille rouge** à côté du plus lent (cartes,
  secteurs, tableau), carte du plus rapide bordure pleine, **secteur le plus coûteux surligné**,
  ligne « Temps » retirée du tableau (déjà dans les cartes), **contexte** (pneus, session,
  expérience, version, date) séparé et en retrait. Clé `cmpContext` / `cmp.context` ×5.
- ✅ **Classements (app)** : ouvrir un combo ou le classement toutes classes d'un circuit fait
  remonter sa ligne en haut de l'écran (`data-combo` / `data-track` + `scroll-mt-16`,
  `scrollIntoView` à l'ouverture) — demande « la première ligne doit être celle de ce combo ».
  Changelog 1.0.10 (improved).
- ✅ **Couleurs** : tableau de la fenêtre de comparaison rayé une ligne sur deux à l'orange du
  survol (site : `--amber` 5 %, survol 10 % ; app : `even:bg-primary/5`). En-têtes aux couleurs de
  l'app au lieu du gris : classement d'un combo dans l'app (comme `TableHeader` : `bg-primary/15`,
  texte `yellow-900`/`yellow-100`, bloc perf bleu conservé), en-têtes de la fenêtre (app + site,
  `--th-bg` / `--th-text`).

### 2026-10-08 — Testeur italien : réponse sur la beta.1

- ✅ **Setups** : compris (« Understood ») → clos.
- ⏳ **Positions en classe** : il confirme que le réglage est actif par défaut en beta.1, pas encore
  le comportement en piste.
- ⏳ **Freins** : il n'a pas trouvé le « radio mode » — notre réponse employait un terme absent de
  l'UI. Le réglage s'appelle `config.radioMode` = « Frequenza degli annunci » (IT), dans
  Config → « Audio / Voce », visible **seulement si « Annunci vocali (Live) » est activé**, boutons
  « Ingegnere » / « Completa ». Risque de confusion avec « Profilo effetto radio » (`radioStyle`).
- 📋 **Prochaine étape** : lui indiquer l'emplacement exact, puis attendre son retour en course
  multiclasse (annonces LMP3 + freins en mode Ingegnere).

### 2026-10-07 — Testeur italien : vérification des 3 points face à la bêta `1.0.10-beta.1`

- ✅ **Contexte** : le testeur trouve le Coach IA meilleur en beta.1 et « teste encore » 3 points
  remontés sur le forum. Sa capture Setups montre le titre **« Matrice per auto »** = libellé 1.0.9 :
  le `dist/` de la beta.1 (06/10, 20 h 45) contient « una riga per auto » et plus « Matrice per auto ».
  Les 3 points décrivent donc la 1.0.9, déjà traités dans la beta.1 (cf. entrée du 06/10).
- ✅ **Setups** : pas d'inversion. « Per circuito » = on choisit un circuit, une ligne par voiture.
  Seul le titre prêtait à confusion ; corrigé en beta.1 (« Setup per {{name}} — una riga per auto »).
- ✅ **Positions en classe** : relu tous les chemins vocaux. `scopedPosition()` couvre place gagnée/
  perdue, tête de classe, podium, écarts, statut, réponses « quelle position / qui est devant »,
  sortie des stands ; `class_position` côté Rust regroupe bien par `vehicle_class`. Réglage par défaut
  oui (y compris pour les configs existantes). ⏳ Reste au général : alertes « préviens-moi » écart
  devant/derrière (`watches.ts`, `time_behind_next` général) — à ramener à la classe si besoin.
  Note : « P3, posizione guadagnata » ne dit pas « en classe » (seul le statut le précise).
- ✅ **Freins** : la demande du testeur (alerter sur la moyenne, pas à chaque pic) est exactement le
  débit Ingénieur de la beta.1 (défaut). Simulation 10 tours LMP3 (60 pics > 750 °C) : 0 annonce en
  conduite normale (moy. max 527 °C) ou chaude (732 °C), 1 seule en surchauffe réelle (813 °C).
  Le débit Complet garde le pic tenu 6 s (comportement historique), désormais en vrais °C.
  `updateBrakeAvg` n'est pas couvert par un test unitaire (seul `brakeAvgLimits` l'est).
- ✅ Commentaire `live.rs` (conversion Kelvin) : retrait de 2 noms d'outils tiers (règle « aucun nom
  anciennes (TrackMap, radioFx, app.ts, infobulle `voiceAnnounceTip` ×5) : tâche séparée proposée.
- ✅ `npm test` 318/318.
- 📋 **Prochaine étape** : demander au testeur de confirmer les 3 points **sur la beta.1** (titre Setups,
  annonces en LMP3, freins), en mode radio Ingénieur, et quel mode radio il utilise ; s'il trouve encore
  la vue Setups inversée, envisager de renommer les onglets (« Choisir un circuit / une voiture »).

### 2026-10-06 — Retours testeur italien sur la 1.0.9 (Coach IA, positions en classe, freins, Setups)

- ✅ **Coach IA — « S3 perdu »** : le contexte avait été pris **au garage** (100/100 L, pneus 100 %,
  carcasse à 0 K = −273 °C). Le S3 vaut 0 côté Rust quand `mLastLapTime ≤ 0` (tour incomplet/invalidé,
  retour garage) et `live-context.ts` l'envoyait tel quel (`S3 0.000`) → le modèle y voyait un
  secteur perdu. Désormais : secteurs ≤ 0 → `N/A` + mention « pas une perte de temps », secteurs
  meilleurs individuels de la session ajoutés, ligne `Status: IN THE PITS / GARAGE` si `in_pits`,
  températures pneus hors plage (< −50 / ≥ 250 °C) → `N/A` (idem `insights.ts`).
- ✅ **Coach IA — raisonnement affiché** : la réponse du testeur contenait tout le brouillon interne
  du modèle (EN) puis une réponse IT tronquée. Filtre ajouté : parties `thought` Gemini ignorées
  (`google.ts`), blocs `<think>/<thinking>/<reasoning>` retirés en réponse simple et en flux
  (`ai/thinking.ts`, filtre incrémental qui retient une balise coupée entre fragments). ⏳ Fournisseur /
  modèle du testeur inconnu : si c'est un modèle qui raisonne en texte brut sans balise ni champ
  dédié, le filtre ne suffira pas → le lui demander.
- ✅ **Positions en classe (voix)** : seul le contexte du Coach IA était passé en classe en 1.0.9.
  Helper partagé `scopedPosition()` (`livePosition.ts`) : place, voisins et écarts dans la classe en
  multiclasse. Branché sur : place gagnée/perdue, prise de tête (nouvelle annonce `vTakeClassLead`,
  personnalisable), podium, écart devant/sous attaque, écart au leader, statut, « quelle position ? »,
  écarts, sortie des stands (`predictPitExit` ne compte plus les autres classes). Réglage
  `classPositions` (config `voice_class_positions`, défaut oui) — off = général historique.
- ✅ **Freins** : en débit Ingénieur, alerte sur **moyenne glissante exponentielle (τ 30 s)** du frein
  le plus chaud > 750 °C, une annonce par dépassement, réarmée sous 700 °C, ≥ 2 min entre deux,
  remise à zéro aux stands. Débit Complet = ancien comportement (pic tenu 6 s).
- ✅ **Seuil freins par matériau** (recherche web, pas de test en piste possible) : `brakeAvgLimits()` —
  carbone (Hypercar, LMP2) **850 °C** (réarmement 800), acier/fonte (LMP3, LMGT3) et classes inconnues
  **750 °C** (réarmement 700). Sources : Brembo, 24 h du Mans 2025 (Hypercar/LMP2 carbone 250–850 °C,
  LMGT3 fonte 250–750 °C) ; règlement LMP3 ACO/IMSA 2023 art. 12.3 (disques acier imposés) ; seuils
  par matériau d'un ingénieur vocal communautaire open source (fonte course chaud > 700 °C, carbone
  > 1 200 °C). Aucun chiffre officiel LMU publié (les plages `BrakeResponseCurve` des voitures sont dans
  des fichiers chiffrés) ; le mod SimHub calé sur le HUD du jeu ne publie pas ses seuils.
- ✅ **BUG `mBrakeTemp` en Kelvin** (trouvé en cherchant surface/cœur) : `live.rs` le lisait comme des °C
  → toutes les températures de freins live (page Live, overlay pneus, Coach IA, alerte) étaient **+273 °C**,
  et l'alerte « 750 °C » partait vers **477 °C réels** = la vraie cause du spam signalé par le testeur.
  KoDriver (PR #1689) mesure 280–290 à froid et l'API REST LMU `brakeTemp` = 291,16 K. Correctif :
  conversion −273,15, valeur hors (−50, 1500) °C → −1 ; suppression de l'ancien filtre « à l'arrêt et
  > piste + 50 → masqué », qui ne servait qu'à cacher ces ~290 « °C » à froid. Les fichiers de
  télémétrie enregistrés (« Brakes Temp ») ne sont pas concernés (aucune conversion, pneus compris).
- ✅ **Surface ou cœur ?** La mémoire partagée LMU ne fournit qu'**une** température de frein par roue
  (pas de séparation surface/cœur, contrairement aux pneus). LMU 1.4 (28/07/2026) simule surface et cœur
  séparément (« brake disc thermal physics simulation overhaul focusing on core temperatures and
  emissivity ») ; laquelle est exposée n'est documentée nulle part. Seuils 850/750 °C conservés (plages
  réelles Brembo) ; la moyenne glissante lisse de toute façon les pics de surface.
- ✅ **Setups** : pas de bug d'inversion (vue « Par circuit » = choisir un circuit → ses voitures),
  mais le titre « Matrice par voiture » se lisait comme l'inverse de l'onglet. Titres nommant la
  sélection : « Setups pour {{name}} — une ligne par voiture / par circuit » (5 langues).
- ✅ **Bêta `1.0.10-beta.1`** : build LOCAL non signé (pas de clé updater → pas de `latest.json`), version
  propagée dans les 4 fichiers avant le build puis remise à 1.0.9. Contient tous les correctifs ci-dessus
  (dont Kelvin). Installeur : `src-tauri/target/release/bundle/nsis/LMU Stats Viewer_1.0.10-beta.1_x64-setup.exe`.
- ✅ Suite `feedback.suite.ts` (positions classe/général, sortie des stands, filtre thinking, contexte
  garage). `npm test` 313/313, `tsc` et ESLint propres. Changelog 1.0.10 (dev) ×5 langues.
- 📋 **Prochaine étape** : demander au testeur son fournisseur/modèle IA et une nouvelle capture
  d'analyse rapide prise en piste ; valider en multiclasse réelle les annonces de position en classe
  et les seuils freins moyens (750 °C acier / 850 °C carbone) dès qu'un PC de test est disponible.

### 2026-10-05 — Italien, 5ᵉ langue (app, site communautaire, vitrine) — release 1.0.9

- ✅ **App** : `src/i18n/it.ts` (2 118 clés, parité exacte avec `en.ts`, mêmes `{{variables}}` ;
  seul écart voulu : `leaderboard.nth` = `{{n}}°`, ordinal italien qui ignore `sfx` comme fr/de/es).
  Branché dans `i18n/index.ts`, `voiceMessages.ts` (annonces personnalisables), sélecteurs de langue
  (Header + Config, drapeau `public/flags/it.png` déjà présent), `Changelog.tsx` (bouton Traduire),
  message d'accueil « Tester l'IA » (`ConfigV2.tsx`). Tutoiement, vocabulaire simracing italien.
- ✅ **Changelog** : type `LocalizedText` + `pickLang` acceptent `it` ; `it:` ajouté aux **102**
  textes localisés existants ; entrée 1.0.9 « L'app est disponible en italien » (featured) ×5.
- ✅ **Voix** (`assets.rs` + `scripts/fetch-piper.ps1`) : voix Piper `it` = **Paola** (it_IT medium,
  63,5 Mo, défaut, féminine) et **Riccardo** (it_IT x_low, 28,1 Mo, masculine) — SHA-256 relevés sur
  les pointeurs LFS du commit HF figé `e21c7de…`. STT : `vosk-model-small-it-0.22` (49,7 Mo,
  `fetch-vosk.ps1`). `voice.ts` : `it-IT` + lecture des nombres (virgola, secondi…) + prénoms des
  voix système italiennes. Texte « Auto » italien sans « maschile » (la voix par défaut est féminine).
- ✅ **Commandes vocales** : `engineer/router.ts` (27 intentions, nombres en lettres jusqu'à 60 dont
  composés soudés via `itCompounds()`, ordinaux, déclencheurs « dimmi/avvisami/fammi sapere quando »),
  `spotterCommands.ts` (grammaire `it`, mots courants pour le modèle Vosk). 13 tests italiens dans
  `engineer.suite.ts`.
- ✅ **Coach IA** : `system.ts` (IT, « Rispondi in italiano »), `postrace.ts` (rapide + complète),
  `coach.ts` (consigne radio), `phrasebank-gen.ts`.
- ✅ **Site communautaire** : `site.js` (`I18N.it`, 166 clés, `LANGS` + détection navigateur),
  `api/src/steam.ts` (page de retour Steam italienne, `pickLang`) + 2 tests (36/36). ⏳ Non déployé ;
  penser à monter `?v=48` des assets au déploiement.
- ✅ **Vitrine** (`C:	mp\__DEV__\lmusv-site`, hors dépôt) : sauvegarde `lmusv-site.bak-20261005`,
  `assets/js/i18n.js` (bloc `it`, 209 clés), `app.js` (`LANGS`), `index.html`/`changelog.html`
  (drapeau SVG + « Italiano »), compteur « 5 langues ». ⏳ À envoyer (SFTP + redéploiement Portainer).
- ✅ README : 5 langues. Vérifs : `tsc -b` 0, `eslint .` 0, 291/291 tests coach, `cargo check` OK.
- ✅ **Vitrine, notes de version dans la langue du visiteur** (retour mainteneur : les notes GitHub
  s'affichaient en FR + EN quelle que soit la langue). `assets/js/changelog.js` découpe les notes
  en blocs, devine la langue de chacun (mots courants propres à chaque langue ; bloc bilingue =
  affiché partout ; titre = langue de ce qu'il introduit) et n'affiche que la langue du visiteur,
  repli anglais + mention « Notes non traduites dans votre langue » ; ligne « Lire en : FR · EN »
  pour changer de langue sur une version (aucune perte : tout reste lisible). Titres
  `## 🇫🇷 Français`… = langue imposée. Vérifié sur les 10 releases réelles (dont v1.0.5 EN→FR,
  v1.0.3 « ###Français », v1.0.4 sans séparateur) et en navigateur (IT, FR, clic « FR »). Clés
  `cl.readIn`, `cl.notInLang` ×5 ; style `.cl-langs`. Config `vitrine` ajoutée à `.claude/launch.json`.
- ✅ **`scripts/release-notes.mjs`** : génère les notes GitHub d'une version depuis `changelog.ts`
  dans les 5 langues, au format ci-dessus (`node scripts/release-notes.mjs 1.0.9 --out notes.md`).
  Documenté dans `RELEASE.md` (A.2) et le README de la vitrine.
- ✅ **Bêta `1.0.9-beta.4`** (la beta.3 existait déjà) : build LOCAL non signé, version propagée dans
  les 4 fichiers avant le build puis remise à 1.0.8. Installeur :
  `src-tauri/target/release/bundle/nsis/LMU Stats Viewer_1.0.9-beta.4_x64-setup.exe`.
- ✅ **Release `v1.0.9`** (demande mainteneur) : changelog 1.0.9 daté du 2026-10-05 (`dev: false`),
  `version.json` (`version` + `latest_version`) → 1.0.9, propagé par `cargo check` (Cargo.lock compris).
  Site communautaire : assets `?v=49`. Commits : travail en attente (filtres, multiclasse, coach BB) ;
  italien ; release. Tag `v1.0.9` poussé → CI (brouillon). Notes GitHub 5 langues générées par
  `scripts/release-notes.mjs` ; textes forum / Discord rédigés.
- ✅ **v1.0.9 publiée** (2026-10-05 22:02 UTC, notes 5 langues) ; vitrine en ligne avec les notes par langue.
- ✅ **Discord (mainteneur, hors dépôt)** : catégorie `IT · ITALIANO` (7 salons dupliqués du bloc ES →
  benvenuto, paddock, supporto, bug, suggerimenti, classifiche, screenshot ; messages épinglés en
  italien avec mentions cliquables ; sujets supporto/bug/suggerimenti) ; rôle @Italiano ; **catégorie
  vocale commune `VOCAL · VOICE`** (les 5 « General » regroupés et renommés 🔊 Français/English/
  Español/Deutsch/Italiano — droits du vocal FR conservés) ; accueil : question « … Lingua? », 5ᵉ
  réponse Italiano (catégorie IT + vocal + rôle), chaque réponse reçoit son vocal ; **réponse Français
  corrigée** (n'ouvrait que #captures → catégorie FR entière) ; message de bienvenue +IT (limite 300 car.
  → fin en anglais seul) ; profil serveur : tag « FR · EN · ES · DE · IT », description (…/IT) ;
  règlement italien épinglé dans #rules ; annonce 1.0.9 postée ×5 dans #annonces.
- 🐛→✅ **Vitrine : la 1.0.9 n'apparaissait pas** (retour mainteneur) : liste des versions et dernière
  version gardées en `sessionStorage` **sans expiration** → un rechargement réaffichait la 1.0.8.
  Cache horodaté de 10 min (`lmusv.releases.v2`, `lmusv.release.v3` : anciennes entrées ignorées),
  dernière valeur connue en repli si GitHub ne répond pas ; `?v=20261006` sur les JS/CSS des deux
  pages. Vérifié en local avec l'ancien cache simulé : 1.0.9 affichée, liens de téléchargement 1.0.9.
  ⏳ À envoyer (SFTP : `index.html`, `changelog.html`, `assets/js/app.js`, `assets/js/changelog.js`).
- ⏳ Un message « Chronos, télémétrie… (FR/EN/ES/DE) » posté à 00:04 dans #annonces (pas par moi) : à
  vérifier par le mainteneur.
- 📋 **Prochaine étape** : `update-from-github.sh` sur le VPS si pas encore fait (italien du site + page
  Steam) ; forum (textes dans `ANNONCES-1.0.9.md`) ; faire relire l'italien par un joueur italophone ;
  corriger le chemin « Config → Audio / Voix » dans l'entrée changelog italien (1.0.10).

### 2026-10-04 — Coach IA : répartition de freinage inversée

- 🐛→✅ **Retour joueur** (réglage 54:46 dans le jeu, le coach annonçait « 46 % » et conseillait de
  monter vers 50 %) : le canal télémétrie `Brake Bias Rear` est la **part arrière** (fraction) ; le
  contexte IA (`telemetry-context.ts` → `fmtElec`) l'envoyait en `Brake bias: 46.0%`, lu par le
  modèle comme la répartition avant. Désormais `54.0:46.0 (front:rear)`. Idem setup `.svm`
  (`RearBrakeSetting`, commentaire déjà `AV:AR`) : libellé `(front:rear)` ajouté. Encart « BB » de
  la page Télémétrie aligné sur Live/overlay (`54.0 : 46.0`).
- ✅ **Position en classe d'abord** (même joueur : « better to have the position information within
  your class ») : nouveau `src/lib/livePosition.ts` (`playerClassPosition`, `isMulticlass`,
  `gapBetween` — regroupement par `vehicle_class` brut comme le Rust). En multiclasse uniquement
  (une seule classe → inchangé) :
  - coach IA live (`live-context.ts`) : `Class position: P3/12 … (overall P15/40)` + écarts au leader
    de classe / voiture de classe devant (« +N lap(s) » si tours d'écart), écarts généraux gardés à part ;
  - en-tête Live : `P3/12` couleur de classe + `P15 au général` ;
  - overlays Tableau de bord / Endurance : `positionStat()` (`format.ts`) → `P3` + `P15 gén.` ;
  - overlays Classement / Relatif : numéro = position en classe, nouvel élément de contenu
    `classPosition` (actif par défaut, décochable → numérotation générale, rien de perdu).
  - Non traité : l'overlay Classement reste le top 12 général (un GT3 loin au général n'y figure pas)
    → piste : élément « Ma classe uniquement ». La télémétrie ne contient pas la position.
- 📋 Prochaine étape : redemander une analyse coach sur une session avec électronique enregistrée
  et vérifier que la répartition est citée dans le bon sens ; tester une course multiclasse
  (en-tête Live, overlays, coach live) et décider du filtre « Ma classe » pour l'overlay Classement.

### 2026-09-30 — Filtres conservés d'une visite à l'autre sur chaque page

- ✅ **Retour joueur** (« conserver les filtres de chaque onglet au lieu de les reset à chaque
  affichage ») : nouveau hook `src/lib/usePageState.ts` — `usePageState(key, initial, fresh?)`,
  `useState` dont la valeur survit au démontage (Map **en mémoire** : durée de vie = celle de l'app,
  pas de `localStorage` → un filtre oublié ne masque pas de données au lancement suivant ; les `Set`
  sont gardés tels quels). Appliqué : Tableau de bord (6 filtres + groupes repliés), Sessions (6
  filtres, tri, page), Records (recherche, classe), Références (circuit, classe, voiture, version,
  niveau), Classements (onglet, 6 filtres, groupes repliés, « Mes combos » — toujours désactivé au
  lancement), Télémétrie (4 filtres, tri, page), Setups (vue, voiture, circuit
  — repli sur le 1er si la valeur retenue n'existe plus), détail setup (2 cases), Live (filtre de
  classes — seules les classes présentes dans la session comptent, sinon un filtre GT3 resté d'une
  course précédente viderait le tableau).
- ✅ Sessions : un **lien profond** (`?track=&course=&class=&car=…`) impose tous ses filtres et la
  page 1 (`fresh`) ; sans paramètre, on retrouve la dernière visite.
- 🐛→✅ **Liens profonds vers Sessions** : les cascades `useEffect(() => setTrackCourse(""), [track])`
  et `setCar("")` sur `[carClass]` tournaient **au montage** → `course` (Records, Références, Profil)
  et `car` (Profil) des liens étaient effacés. Remplacées par `useChangeEffect` (ne s'exécute que sur
  un vrai changement de dépendance ; comparaison aux deps précédentes pour rester correct sous
  `StrictMode`) ; idem remise à la page 1 (Sessions, Télémétrie), qui aurait sinon écrasé la page
  restaurée. Changelog 1.0.9 ×4 (amélioré + corrigé).
- ✅ **Classements, « Mes combos »** (retour mainteneur) : la case « Masquer les autres » est
  **retirée** — le bouton fait désormais les deux (n'affiche que les combos du joueur, teintés orange ;
  re-clic = liste complète). Libellé fixe « Mes combos » : **sans fond** inactif, **fond orange +
  coupe jaune** (`Trophy`, remplace l'étoile) actif. Survol teinté orange dans les deux états (le
  survol `outline` = `--color-accent` #fff0e8, quasi blanc en thème clair, le rendait illisible).
  Clé `hideOthers` retirée ×4. Changelog 1.0.9 reformulé ×4.
- ✅ **Classements, combo ouvert peu visible** (retour mainteneur, capture LMP2 WEC) : ligne ouverte
  `bg-primary/20` + gras (l'emporte sur « Mes combos »), barre `--color-primary` à gauche prolongée
  sur toute la cellule du détail, bordure basse orange ; titre du détail « Classement · {tracé}
  [badge classe] ». Puis (2ᵉ retour) : **tout le reste grisé** tant qu'un combo est ouvert
  (`opacity-40`, pleine opacité au survol) — autres lignes et sous-titres de tracé du même circuit,
  autres cartes circuit (idem avec un classement toutes classes ouvert) ; teinte de la ligne ouverte
  ramenée à `bg-primary/10` (à `/20`, le badge « Hors rythme » devenait illisible). Changelog 1.0.9
  complété ×4.
- 💡 **Classement général par position moyenne** (idée mainteneur) : proposition faite (score
  « pilotes battus » moyen, seuil de combos, combos ≥ 3 pilotes), puis **abandonnée** par le
  mainteneur — rien de codé.
- ✅ **Bêta `1.0.9-beta.3`** : build LOCAL non signé (comme la bêta 2), version propagée dans
  `version.json`, `tauri.conf.json`, `package.json`, `Cargo.toml` **avant** le build (un seul
  build suffit), puis remise à 1.0.8. Installeur :
  `src-tauri/target/release/bundle/nsis/LMU Stats Viewer_1.0.9-beta.3_x64-setup.exe`.
- ✅ `tsc -b` + `eslint .` : 0 erreur, 0 warning. Aperçu navigateur non probant (l'app exige Tauri,
  pas de mode web) → à vérifier dans `tauri dev`.
- 📋 **Prochaine étape** : vérifier en `tauri dev` (filtrer Sessions page 2 → Records → retour ;
  lien « voir les sessions » d'un record avec tracé) ; puis déploiement serveur et release 1.0.9.

### 2026-09-30 — Classements (app) comme le site, niveau ohne_speed corrigé

- 🐛→✅ **Niveau ohne_speed faux** (retour joueur Discord) : (1) `mapTrackName` renvoyait le circuit
  principal dès que le circuit était connu → toute variante (Bahrain Paddock, Sebring School, Le Mans
  Mulsanne…) comparée au tracé principal, « Alien » quasi systématique ; désormais `COURSE_MAP`
  (tracé du jeu → ligne de la feuille), chaque correspondance **vérifiée sur les temps réels** de la
  base communautaire (record à 100-106 % du hotlap de la bonne ligne) ; tracé absent de la feuille
  (Spa Endurance) → aucune référence (règle « pas de tracé erroné »). Ajouts : Silverstone GP
  ELMS/WEC, Paul Ricard ELMS/1A-V2/short, Interlagos, Lusail short. (2) `computeTier` trop généreux
  d'un cran (« Bon » jusqu'à 104 % exclu) → niveau = premier seuil de la feuille respecté (« Bon » =
  dans les 102 %) ; Sebring GT3 2:04.556 (103,6 %) = « Peloton ». Suite de tests `ohne.suite.ts` (14).
- ✅ **Page Classements de l'app** (demandes mainteneur) : nouvel onglet **« Tous les classements »**
  (toujours visible, même sans OhneSpeed) — une carte par circuit comme l'accueil du site, pilote du
  record (drapeau + avatar), meilleur tour, S1-S3 (violet = meilleur secteur), pilotes, version ; œil
  = classement complet ; **clic sur le nom du circuit = classement toutes classes** (tracé le plus
  roulé, colonne Classe). Détail d'un combo refait comme la page du site : carte « Votre position »,
  classement complet pleine largeur sans défilement interne (secteurs, version, date), puis la
  répartition des temps avec une **règle des places** (P1…Pn sous les temps, « VOUS · P16 ») ; version
  retirée du sous-titre. « Ma position » : pilote du record juste après la classe (drapeau + avatar,
  emplacements fixes), « Position » et « Top » fusionnés (« 16 / 18 16ᵉ »), jauge « Où vous êtes »
  conservée ; marge du haut alignée sur les autres pages. Clés `leaderboard.tabAll`, `allTitle`,
  `allSubtitle`, `colBest`, `colDrivers`, `meTitle`, `lbDriver/lbTime/lbGap/lbDate`, `histPos`,
  `allClassesTip/Title` ×4 ; `colTop` retirée. Changelog 1.0.9 ×4.
- 🐛→✅ **Drapeaux et avatars invisibles dans l'app** : le serveur envoyait
  `Cross-Origin-Resource-Policy: same-origin` (secureHeaders) → images refusées hors du site.
  `cross-origin` pour `/cflags/*` et `/api/v1/avatar/*` seulement (middleware déclaré avant
  secureHeaders) ; test ajouté. ⚠️ Nécessite un déploiement serveur.
- ✅ **Site** : jauge « Où vous êtes » dans la carte « Votre position » d'un classement (clé
  `me.where` ×4). Assets `?v=48`.
- ✅ **Retours mainteneur, suite (même jour)** : onglet « Tous les classements » **retiré** (doublon,
  demande mainteneur) ; à la place, **« Ma position » liste tous les classements** de la communauté
  (même circuits jamais roulés) avec une colonne **Record** et le pilote du record ; ceux du joueur
  mis en évidence par le bouton **« Mes combos »** (désactivé à l'ouverture ; actif = bouton orange,
  étoile jaune, lignes du joueur teintées orange + barre à gauche, autres estompées ; case « Masquer
  les autres » = ancien affichage). Clic sur le **nom d'un circuit** = classement toutes classes (toutes les pages,
  colonne Classe) ; clic sur un **badge de classe** dans ce tableau = filtre par classe (places et
  écarts recalculés) ; clic sur la classe d'une ligne = son classement. Clés `colRecord`, `noTime`,
  `onlyMine`, `clsFilterOn/Off` ×4 ; `tabAll`, `allTitle`, `allSubtitle`, `colBest`, `colDrivers`
  retirées. Changelog 1.0.9 reformulé ×4.
- ✅ **Bêta `1.0.9-beta.2`** (demande mainteneur) : build LOCAL non signé (clé de l'updater non
  chargée → installeur OK, pas de `latest.json` ; test d'installation seulement), version passée à
  `1.0.9-beta.2` le temps du build puis remise à 1.0.8. ⚠️ Un premier build est sorti numéroté 1.0.8 :
  `build.rs` ne propage la version qu'APRÈS la lecture de `tauri.conf.json` par la CLI → lancer le
  build deux fois (ou propager avant) quand on change `version.json`. Installeur :
  `src-tauri/target/release/bundle/nsis/LMU Stats Viewer_1.0.9-beta.2_x64-setup.exe`.
- 📋 **Prochaine étape** : déployer (`update-from-github.sh`) pour les images dans l'app et la jauge
  du site ; retours sur la bêta 2 ; release 1.0.9.

### 2026-09-29 — Site communautaire : lisible sur mobile

- 🐛→✅ **Retour mainteneur « illisible sur mobile »**. Constats à 375-390 px : (1) filtres dépliés
  = tout le premier écran (page d'un classement : tableau à ~960 px du haut) ; (2) cartes circuit
  de l'accueil et de la fiche pilote : `table-layout: fixed` + colonnes masquées + sous-titre de tracé
  en `colspan` → colonne pilote/voiture écrasée à ~14 px (« L. », « K ») et vide à droite ;
  (3) `.grid-2 { 1.7fr 1fr }` déclaré APRÈS la media query → histogramme et calculateur côte à côte
  sur mobile ; (4) recherche de pilote masquée sous 700 px (fonction perdue sur mobile).
- ✅ **Correctifs** (site seul) : `foldFilterBar` (`site.js`, appelé par `bindFilterBar`) — sous 760 px
  les filtres se replient derrière un bouton **« Filtres »** qui rappelle les choix en cours (listes
  « Tous/Toutes » omises), listes pleine largeur ; sur l'accueil, bouton + recherche de circuit sur
  une ligne. **Loupe** dans l'en-tête (≤ 700 px) : champ de recherche de pilote pleine largeur sous
  l'en-tête. Cartes circuit en **grille par ligne** (plus de tableau à colonnes fixes) : accueil =
  classe | pilote du record + voiture (2 lignes) | temps | pilotes ; fiche pilote = classe | voiture |
  temps | position. Vue Liste : voiture/version/› masquées. `.grid-2` en une colonne ≤ 960 px.
  Champs à 16 px (évite le zoom iOS au focus). Bureau inchangé (vérifié 1024 px). Clés
  `f.toggle`, `search.open` ×4. Assets `?v=44`.
- ✅ Vérifié à 390 px sur les données réelles (accueil, Spa GT3, fiche pilote avec sous-titres de
  tracé Fuji) : aucun débordement horizontal, classement visible dès le premier écran.
- ℹ️ Pas d'entrée dans `src/lib/changelog.ts` : changement du site seul.
- 🐛→✅ Mobile, page d'un classement : nom de pilote long qui chevauchait le logo → tronqué (`…`).
- ✅ **Pays + avatar Steam des pilotes** (demande mainteneur, arbitrage « pays + avatar », cf. §2) :
  - **Serveur** : migration 4 `driver_profile` (`installs.nationality`, `steam_id`, `avatar`,
    `avatar_checked_at` ; mode Steam `avatar`). `PATCH /me` accepte `anonymous`, `nationality`
    (2-3 lettres), `avatar: false` (efface SteamID + avatar), au moins un champ. Mode Steam
    `avatar` (jeton requis) : refusé (`other_account`) si le compte n'est pas celui des tours ;
    sinon SteamID gardé + avatar lu. `avatar.ts` : API Web Steam si `STEAM_API_KEY` (compose +
    `.env.example`), sinon profil public XML ; rafraîchi ≤ 1×/jour (minuterie horaire dans
    `index.ts`) ; stocke l'empreinte seule, avatar Steam par défaut ignoré. `GET /api/v1/avatar/:hash`
    relaie l'image (seulement une empreinte connue d'un pilote non anonyme, cache mémoire, réponse
    immuable) → CSP inchangée. `publicDriver` (stats.ts) : `country`/`avatar` sur classements,
    record des combos, recherche, fiche pilote — `null` en anonyme. Export `/me` : pays, SteamID,
    avatar. Retour Steam : pages « Avatar Steam affiché » / « Autre compte Steam » ×4. Test ajouté
    (34/34).
  - **Site** : `driverName` = avatar rond + drapeau + nom ; drapeaux de pays `site/cflags/*.svg`
    (257 codes ISO, `flag-icons` 7.5.0, licence MIT copiée), nom du pays en info-bulle
    (`Intl.DisplayNames`), code inconnu → code en texte ; fiche pilote : avatar à la place de
    l'initiale, drapeau devant le nom ; recherche de pilote aussi. Vérifié sur une API locale
    PGlite (script jetable supprimé) : mobile + bureau, drapeau inconnu « ZZ » en texte.
  - **App** : `read_profile_nationality` (config.rs, test Rust) ; `push_nationality` après chaque
    synchro réussie et à l'activation (envoyé seulement s'il change ; échec = retenté) ;
    `CommunityStatus.avatar/nationality` ; commande `community_avatar_off` ; Steam `avatar` ;
    Configuration → Communauté : ligne « Avatar Steam et pays » (interrupteur, pays du jeu en
    clair, désactivé si anonyme ou non lié à Steam). Page Classements de l'app : avatar + drapeau
    (`DriverMarks`, images du site). Clés `community.avatar*`, `countryLine`, `countryNone` ×4.
    Changelog 1.0.9 (added) ×4.
  - ⚠️ **Ordre de déploiement** : serveur AVANT la sortie de l'app 1.0.9 (un ancien serveur refuse
    le `PATCH /me` du pays → sans gravité, retenté, mais le mode `avatar` échouerait).
- ✅ **Déployé** (commit `d1b40f5`, `update-from-github.sh` lancé par le mainteneur) : vérifié en
  production — assets `?v=44`, `country`/`avatar` présents dans l'API (null tant que la 1.0.9
  n'envoie rien), `/cflags/*` servis, relais d'avatar refusant une empreinte inconnue (404),
  accueil mobile à 390 px sans débordement. Compatible avec les apps 1.0.8 / bêta.
- ℹ️ Clé Steam Web API : existe déjà (projet backlog-killer). À poser à la main dans
  `~/docker/lmustatsviewer/.env` (`STEAM_API_KEY=`) puis `docker compose up -d api` — jamais
  dans le dépôt (public). Sans elle, repli sur le profil Steam public (XML).
- ✅ **Avatar forcé (par défaut)** — demande mainteneur « il faut forcer l'avatar », option 2 retenue
  (l'option 1, lire `loginusers.vdf` du joueur en silence, écartée : lecture de données de compte
  Steam sans action du joueur). Serveur : migration 5 `avatar_default` (`installs.avatar_off`) ;
  SteamID gardé + avatar lu à CHAQUE connexion Steam réussie (register/link/recover/avatar) sauf
  `avatar_off` ; `PATCH /me {avatar: true|false}` ; réponses `avatar` (voulu) + `avatar_ready`
  (SteamID connu). Test réécrit (34/34). App : `K_AVATAR_OFF` / `K_AVATAR_READY` /
  `K_PROFILE_SYNCED` (état relu une fois auprès du serveur via `push_profile`), commande
  `community_set_avatar(on)` ; `AvatarFetch` (un clic → connexion Steam « avatar ») dans
  Configuration → Communauté et en bandeau sur la page Classements (avec « Non merci » = retirer).
  « Ce qui part » (`sent4`) et texte vie privée du site mentionnent pays + avatar ×4. Changelog
  1.0.9 reformulé ×4. Assets `?v=45`.
- ✅ **Test réel profil mainteneur (#7dd4)** : serveur déployé, connexion Steam depuis l'app de dev →
  API en ligne `country: "FR"` + avatar ; affiché sur le site (capture mainteneur).
- ✅ **Colonne avatar + drapeau** (retour mainteneur « pour ne pas tout décaler ») : page d'un
  classement, colonne dédiée (`td.marks`, colspan 11) ; ailleurs (accueil, recherche, carte
  « Votre position ») emplacement de largeur fixe `driverMarks` (avatar à gauche, drapeau à
  droite, vides s'ils manquent) → noms alignés. Assets `?v=46`.
  Puis (retour mainteneur) **pays AVANT l'avatar**, site et app (`DriverMarks` à emplacements fixes
  aussi dans l'app). Assets `?v=47`.
- ✅ **Décision mainteneur** : pays et avatar affichés **par défaut pour tous**, sans demander et
  quelle que soit la version de l'app (pas de restriction à la 1.0.9). Limites de données : pays
  envoyé seulement par la 1.0.9 ; avatar dès la prochaine connexion Steam (nouveaux joueurs
  immédiatement ; inscrits : un clic dans la 1.0.9). Anonyme = rien ; retrait possible (réglage).
- 📋 **Prochaine étape** : (ancienne) déployer le serveur, puis test avec le profil du mainteneur (#7dd4) :
  app en dev → bandeau « Récupérer mon avatar Steam » → vérifier l'avatar sur le site ; puis
  release 1.0.9.

### 2026-09-28 — Site communautaire : année dans les dates

- ✅ **Colonne « Date » du classement avec l'année** (retour mainteneur) : `fmtDate` (`site.js`)
  ajoute `year: "numeric"` ; le format suit la langue choisie (FR/ES 28/09/2026, EN 09/28/2026,
  DE 28.09.2026). Vérifié sur les données réelles dans les 4 langues, colonne sans débordement.
  Assets `?v=43`.
- ℹ️ Pas d'entrée dans `src/lib/changelog.ts` : changement du site seul.
- ✅ **1.0.9 (dev) — page Classements** (demande mainteneur) : le bouton texte « Détail » en fin de
  ligne devient un **œil en première colonne** (même style que Sessions), fond plein quand le détail
  est ouvert, info-bulle Détail / Replier. `tsc`, lint OK ; rendu non vérifiable dans le navigateur
  (classements chargés seulement sous Tauri).
- 🐛→✅ **Télémétrie : courbes plates** (retour d'un joueur, capture Long Beach : axe « Distance »
  de 2,3 à 3,15 m, jauges et carte correctes). Cause : le tour découpé par la table `Lap` et
  l'échantillonnage de `Lap Dist` ne tombent pas pile sur la ligne → premier point encore dans le
  tour précédent (≈ longueur du circuit) ou dernier point déjà dans le suivant (retour à 0) ; uPlot
  cale l'axe X sur le premier et le dernier point → quelques mètres affichés. Mesuré sur les fichiers
  réels du mainteneur : la majorité des tours sont touchés (Spa, Sebring). Correctif :
  `unwrap_lap_edges` (`telemetry.rs`) décale d'une longueur de circuit les points des bords
  (10 % de chaque côté) après un saut > moitié de la distance max ; aucun point retiré (secteurs et
  temps lus au dernier point). 3 tests Rust ; rejoué sur les fichiers réels : chaque tour couvre
  0 → longueur du circuit.
  ✅ **Tour de sortie des stands** (capture mainteneur, Spa tour 0 : vitesse nulle sur 5800 m) : le tour
  contient la voie des stands AVANT la ligne (saut au milieu) et ~6 s à 0 (position inconnue).
  Fonction généralisée en `unwrap_lap_distance` : saut final → fin décalée vers le haut ; tout autre
  saut → ce qui précède passe en négatif (voie des stands ≈ −900 m, le tour reste 0 → longueur) ;
  zéros initiaux avant un saut à la hausse → calés sur la 1re position. 4 tests Rust ; fichiers réels :
  aucun saut restant sur les 17 tours. Tour 1 vérifié dans l'app par le mainteneur (courbes complètes).
- 🐛→✅ **Télémétrie : S2/S3 faux** (même capture : S3 = 0:00.855). `Current/Last Sector2` est
  **cumulé** (S1+S2), comme `mCurSector2` déjà traité ainsi dans `live.rs` ; `TelemetryView` le
  prenait pour S2 → S2 = S1+S2 et S3 = tour − S1 − (S1+S2). Désormais S2 = cumul − S1,
  S3 = tour − cumul. Vérifié sur les tours valides réels (somme = temps du tour).
  Changelog 1.0.9 (fixed ×2, improved ×1) ×4.
- 🐛→✅ **Télémétrie : légende au 1er point** : au tout début d'un tour, `valToPos` pouvait rendre une
  position à peine négative → curseur uPlot masqué → légende sur la DERNIÈRE valeur (tour 1 de Spa :
  « 6978 m, 181 km/h » à 0,0 s). `TelemetryChart` borne la position à la zone du graphe. Changelog ×4.
- ✅ **Bêta `1.0.9-beta.1`** (demande mainteneur, pour le joueur qui a signalé les courbes plates) :
  build LOCAL signé (`npm run tauri:build`, clé exportée dans l'environnement), sans release GitHub
  ni changement de `latest_version`. Numéro `1.0.9-beta.1` et non `1.0.8_beta` : `_` n'est pas du
  SemVer, et `1.0.8-beta` < `1.0.8` → l'auto-update aurait proposé la 1.0.8 (sans les correctifs).
  `1.0.9-beta.1` < `1.0.9` → la vraie 1.0.9 sera proposée à sa sortie. Contient : télémétrie (courbes,
  tour de sortie, S2/S3, curseur) + œil de Classements. `version.json` remis à 1.0.8 après le build.
  Installeur : `src-tauri/target/release/bundle/nsis/LMU Stats Viewer_1.0.9-beta.1_x64-setup.exe`.
- ✅ **1.0.9 (dev) — Classements** (demande mainteneur, après la bêta) : « Écart au 1er » juste après
  « Votre temps » ; colonne « Version » en dernier (version mineure du classement, `pos.version`) ;
  clé `leaderboard.colVersion` ×4. Changelog ×4.
- ✅ **Discord réorganisé** (demande mainteneur, hors dépôt) : `#rules` désabonné des annonces
  Assetto Corsa ; messages du haut réécrits FR 🇫🇷 / EN 🇬🇧 (règlement dans `#rules`, présentation dans
  `#screenshots`, support sans PHP/V1, modèle de bug avec `.duckdb`, suggestions) ; accueil dans
  `#welcome` (lecture seule) ; nouveau salon `#🏆｜classements` ; sujets de salon support/bugs/
  suggestions ; processus d'accueil Discord activé (question de langue → rôles @Français/@English,
  4 tâches) ; profil du serveur (jeu LMU, particularités, description FR/EN). Doublons à effacer
  par le mainteneur (bas de `#rules`, `#support`, `#bugs`).
- ✅ **Discord : salons doublés par langue** (demande mainteneur « tout faire double FR / EN, on
  choisit sa langue au début ») : catégories 🇫🇷 ACCUEIL / COMMUNAUTÉ / LMU / VOCAL (`#bienvenue`,
  `#captures` renommés) et 🇬🇧 WELCOME / COMMUNITY / LMU / VOICE (`#welcome`, `#paddock`, `#help`,
  `#bug-reports`, `#ideas`, `#leaderboards`, `#screenshots`, vocal General), messages épinglés et
  sujets dans une seule langue. Communs : `#rules` (FR+EN) et `#annonces`. Accueil Discord en mode
  avancé : question de langue obligatoire, une seule réponse, Français → catégories FR + @Français,
  English → catégories EN + @English ; salons par défaut = `#rules` + `#annonces` ; message et tâches
  du guide bilingues. Visibilité par opt-in d'accueil (pas de permissions par rôle : tout reste
  consultable via « Parcourir les salons »).
- ✅ **Discord : un bloc par langue, 4 langues de l'app** (demande mainteneur, modèle d'un autre
  serveur) : catégories `FR · FRANÇAIS`, `EN · ENGLISH`, `ES · ESPAÑOL`, `DE · DEUTSCH` (codes en
  texte : Windows affiche les drapeaux en lettres « FR/GB » dans les noms), 8 salons chacune au
  format `emoji・nom` (accueil lecture seule, discussion, support, bugs, idées, classements,
  captures, vocal). ES/DE : salons créés, messages épinglés + sujets ; rôles @Español/@Deutsch ;
  `#rules` : 2ᵉ message épinglé ES+DE. Accueil : question « Langue ? Language? ¿Idioma? Sprache? »
  à 4 réponses (catégorie + rôle) ; message de bienvenue en 4 langues. ⏳ 4 catégories vides
  (ACCUEIL, LMU, VOCAL, WELCOME) à supprimer par le mainteneur.
- 📋 **Prochaine étape** : pousser puis `update-from-github.sh` sur le VPS pour mettre le site à jour ;
  retour du joueur sur la bêta, puis release 1.0.9.

### 2026-09-27 — Site communautaire : accueil recentré sur les classements

- ✅ **Accueil refondu** (demande mainteneur : « plus clair et plus direct sur les pages de
  classement, pas de tracé de circuit ») : en-tête court (titre, une phrase « cliquez sur un temps »,
  4 chiffres en ligne, « Partager mes tours », **« Ma fiche pilote »** si le site connaît déjà le
  pilote), filtres collants, puis **tableau « Tous les classements » circuits × classes** : une
  ligne par tracé (drapeau, nom, pilotes), une colonne par classe dans l'ordre de l'app (§3.6),
  chaque temps = lien direct vers son classement (voiture et version en info-bulle ; gris =
  provisoire < 20 pilotes, légende sous le tableau). Le classement est à **un clic** de l'accueil,
  sans défiler.
- ✅ **Rien de perdu** : « combos les plus roulés » → tri **Plus roulés** (par défaut) ou **A → Z** ;
  l'ancien tableau des combos filtrés devient la vue **Liste** (circuit, classe, record, voiture,
  pilotes, version), disponible à tout moment. Vue et tri retenus (`localStorage`
  `lmu-home-view` / `lmu-home-sort`). Filtres Circuit/Classe/Session/Mode/Version et recherche
  inchangés (la classe filtrée réduit les colonnes).
- ✅ **Aucun tracé sur l'accueil** : vignettes et cartes supprimées, `tracks.js` n'y est plus chargé
  (toujours utilisé par la page combo). CSS de l'ancien accueil (`hero2`, `hot-*`, `tcard`,
  `is-filtered`) et clés i18n orphelines (`hero.*`, `hot.*`, `tracks.*`, `f.results`…) retirées ;
  nouvelles clés `home.*`, `view.*`, `sort.*`, `mx.legend` ×4.
- ✅ Mobile : chiffres sur une ligne, un circuit = une carte avec ses classements en tuiles (badge de
  classe + temps) ; le premier classement est visible dès le premier écran. Thème sombre vérifié.
- ✅ **Outil** : `community/scripts/serve-site.mjs` (aperçu du site sans reconstruire l'image,
  `/api` relayé en lecture seule vers `API=`) + entrée `community-site` dans `.claude/launch.json`.
- ℹ️ Pas d'entrée dans `src/lib/changelog.ts` : changement du site seul, l'app n'est pas touchée.
- ✅ **Retour mainteneur « lignes un peu hautes, manque de peps »** : tuiles à la couleur de la
  classe (fond teinté, liseré gauche, **barre de fréquentation** relative au classement le plus
  roulé de la même classe, pointillés = provisoire), temps + pilotes sur **une ligne**, en-têtes de
  colonne soulignés à la couleur de la classe. Lignes ~70 px → 48 px (bureau) ; mobile : deux
  tuiles par ligne (badge + temps), ligne de circuit ~233 px → ~95 px. Assets `?v=28`.
- ✅ **Vue « Par circuit » calquée sur la page Classements de l'app** (demande mainteneur « inspire-toi
  de cette page ») : bandeau orange en dégradé, puis **une carte par circuit** — en-tête teinté
  repliable (chevron, drapeau, nom en capitales espacées, compteur, total pilotes), titres de colonnes
  teintés, largeurs fixes alignées d'une carte à l'autre, **bloc perf teinté bleu** (meilleur tour en
  vert, pilotes, fréquentation), séparateurs de groupe, lien orange « Classement › ». Une ligne par
  classement (tracé × classe ; le tracé s'affiche sous la voiture s'il diffère), toute la ligne
  cliquable, ~33 px. Provisoire (< 20 pilotes) : barre ambre « Provisoire : n / 20 pilotes », comme
  « Pas encore assez de pilotes » dans l'app. Le tableau croisé circuits × classes est remplacé ;
  vue Liste et tris conservés. Mobile : classe, voiture, temps, pilotes (sans défilement horizontal,
  titres masqués, icône pilote). Assets `?v=29`.
- ✅ **« Contribuer » : étape « Installez l'app » ajoutée en tête** (retour mainteneur) — 4 étapes
  (installer, activer, rouler, comparer), bouton « Télécharger l'app » → vitrine
  lmustatsviewer.cparfait.ovh ; grille 4 → 2 → 1 colonnes. Textes ×4. Assets `?v=30`.
- ✅ **« Offrir un café » retiré de l'en-tête** (demande mainteneur) ; il reste dans le pied de page.
  Clé `coffeeTitle` devenue inutile retirée. Assets `?v=31`.
- ✅ **Page d'un classement (`combo.html`) au même format** (demande mainteneur) : en-tête = carte à
  bandeau teinté (drapeau, CIRCUIT en capitales, badge de classe, versions · pilotes), titre + tuiles
  de chiffres teintées (meilleur tour en vert) ; **miniature du tracé retirée** de l'en-tête ; bandeau
  « Classement » en dégradé ; tableau dense (~33 px au lieu de ~49), **bloc perf teinté bleu**
  (temps en vert, écart, S1-S3 — meilleurs secteurs toujours en violet), séparateurs de groupe,
  médailles plus petites, logo de marque 18 px à place fixe ; panneaux du bas (répartition, votre
  temps, par voiture, freinages, partage) en cartes à bandeau de titre teinté. Mobile : chiffres sur
  3 colonnes, voiture réduite au logo → rang, pilote et temps visibles sans défiler (secteurs,
  version, date en faisant défiler). Le panneau « Zones de freinage — Bientôt » garde son tracé
  (la fonction en a besoin). `mapFallback` et la clé `noOutline`, devenus inutiles, retirés.
  Assets `?v=32`.
- ✅ **Secteurs sur l'accueil** (demande mainteneur « il y a de la place ») : colonnes S1 / S2 / S3 du
  **tour record** dans le bloc perf de chaque carte circuit, en violet quand c'est aussi le meilleur
  secteur du classement (comme la page du classement). Serveur : `GET /combos` renvoie `s1..s3`
  (tour record) et `best_s1..best_s3` (meilleur secteur parmi les meilleurs tours des pilotes) ;
  test ajouté (somme des secteurs = temps, meilleurs ≤ record), 28/28. Mobile : secteurs masqués.
  ⚠️ Nécessite la mise à jour du serveur (sans elle, les colonnes affichent « — »). Assets `?v=33`.
- ✅ **Classement toutes classes d'un circuit** (demande mainteneur : « un clic sur le nom du circuit ouvre
  le classement avec toutes les classes ») : serveur — `class` devient facultatif sur `combos/detail`,
  `leaderboard`, `position` (absent ou `all`) ; une ligne par pilote ET par classe (son meilleur tour
  dans chaque classe), classées au temps, `car_class` renvoyé sur chaque ligne ; test ajouté (29/29).
  Les bornes anti-abus (réception) restent par classe. Site — accueil : le nom du circuit est un lien
  vers ce classement (tracé le plus roulé), le chevron et le reste de l'en-tête replient la carte ;
  page du classement : option « Toutes · n » dans le filtre Classe, badge « Toutes les classes »,
  badge de classe sur chaque ligne. Changer de circuit ou de tracé garde « Toutes ». Assets `?v=34`.
- ✅ **Vitrine (`C:	mp\__DEV__\lmusv-site`, hors dépôt) mise à jour** avec les nouveautés 1.0.3 → 1.0.7 :
  section « Classements communautaires » (3 cartes + lien lmu.cparfait.ovh, entrée de menu), ingénieur
  de course (au lieu de « spotter vocal »), overlays multi-écrans, fournisseurs IA (OpenRouter,
  compatibles OpenAI ; puce « 7 »), réponses factuelles sans IA, « 0 donnée envoyée **sans votre
  accord** », Fonctionnement / FAQ confidentialité réécrits (dont : pour afficher sa place, l'app envoie
  un temps et un combo sans identifiant), 2 questions de FAQ (classements, essai sans le jeu). ×4
  langues (209 clés chacune). Sauvegarde avant modification : `lmusv-site.bak-20260927`.
  ⏳ **À publier seulement avec la sortie de la 1.0.7** (classements et ingénieur y sont décrits).
- ⏳ **Avant la release 1.0.7** (bilan du 2026-09-27) : purge de la démo en production
  (`purge-demo --yes`, ou remise à zéro complète par `TRUNCATE` après `pg_dump`) ; pousser les commits
  puis `update-from-github.sh` ; course multiclasse de test de l'ingénieur ; test de l'invitation ;
  changelog 1.0.7 `dev: false` + date ; **page Confidentialité rédigée par le mainteneur** (aucune
  n'existe ; la clé `footer.privacy` du site est prête pour le lien).
- ✅ **« Rester anonyme » décoché par défaut** (décision mainteneur 2026-09-27, remplace « coché ») :
  `ActivateDialog` (`CommunitySettings.tsx`) part de `false` pour une nouvelle activation (une
  installation déjà inscrite garde son réglage). Le nom LMU qui sera affiché reste écrit en clair à
  côté de la case, et rien ne part sans clic sur « Activer le partage ». Changelog 1.0.7 ×4, §2 et
  vitrine (carte « C'est vous qui décidez » ×4) mis à jour. Désactiver le partage anonymise toujours.
- ✅ **Release v1.0.7 lancée** (voie GitHub Actions, comme la 1.0.6) : changelog `dev: false` daté du
  27/09, `version.json` (`version` + `latest_version`), deux `cargo check` (lock aligné), contrôles
  (`tsc -b`, lint, 265 tests, build) ; commit `fcdcd46`, tag `v1.0.7` poussé. ⏳ Brouillon de release à
  vérifier (`.exe` + `latest.json`) puis publier ; vitrine à envoyer au même moment.
- ✅ **Site : colonne « Pilote du record »** (demande mainteneur) : `GET /combos` renvoie `best_driver`
  (même format que les lignes du classement, anonymat respecté ; départage temps puis premier reçu,
  comme le classement) ; accueil (vue par circuit et liste) : colonne avant « Voiture ». Mobile :
  classe, pilote, temps, pilotes. Test (pilote du record = 1re ligne du classement), 29/29. `?v=35`.
- ✅ **Fiche pilote au format de l'app** (« Vos positions par combo ») : en-tête en carte (avatar, nom,
  repère, « C'est moi », chiffres : combos roulés / classés, records, podiums, meilleur classement),
  bandeau « Ses positions par combo », une carte par circuit (classe, voiture + tracé, temps, position,
  top %, **jauge « Où il se situe »**, écart au 1er, lien « Classement ») ; provisoire = barre ambre
  n / 20 ; ligne cliquable. Mobile : classe, voiture, temps, position. `tracks.js` n'y est plus chargé.
- 🐛→✅ **« Toutes classes » comptait un pilote par classe** (retour mainteneur : seul, 3 chronos dans
  3 classes → « 3 pilotes », rang 1/3, médiane faussée). Désormais **une ligne par pilote** : son
  meilleur tour toutes classes confondues (classe et voiture de ce tour affichées). Accueil : total de
  la carte circuit = **pilotes distincts** (`track_drivers` renvoyé par `GET /combos`), celui de la
  classe si elle est filtrée ; filtre Classe « Toutes » sans total. Test mis à jour (29/29). `?v=37`.
- ❌→⏳ **Release v1.0.7 retirée par le mainteneur** (release + tag supprimés sur GitHub) : au lancement
  de l'app installée, l'ingénieur annonçait « Tour de formation, 100 litres à bord… » hors de toute
  course. Cause : depuis la 1.0.7 l'ingénieur écoute dès l'ouverture (annonces sur toutes les pages) ;
  LMU FIGE le buffer Scoring en quittant une session et la détection de pause met ~2 s (40 trames)
  à reconnaître ces données figées → pendant ce temps elles passent pour une course en cours.
  ✅ Correctif (`useRaceEngineer.ts`) : aucune annonce tant que l'horloge de session (`session_time`)
  n'a pas avancé depuis le (re)démarrage (`clockRunning`, remis à faux à chaque `sessionReset`) ;
  le briefing de formation exige aussi l'horloge en marche. `tsc`, lint, 265 tests OK.
  ✅ `version.json` : `latest_version` remis à 1.0.6 (l'update-checker V1 annonçait une 1.0.7
  inexistante), `version` reste 1.0.7 ; tag local `v1.0.7` supprimé.
  📋 **Avant de republier** : lancer l'app avec LMU ouvert dans les menus après une course → silence ;
  puis une vraie course → le briefing de formation doit passer. Republier en 1.0.7 : changelog daté du
  jour, `latest_version` → 1.0.7, `cargo check` ×2, tag.
- ✅ **Release v1.0.7 republiée** (demande mainteneur) avec le correctif de l'annonce au lancement :
  `latest_version` → 1.0.7, `cargo check` ×2 (lock à 1.0.7), `tsc`, lint, 265 tests, build OK ;
  nouveau tag `v1.0.7`. ⏳ Brouillon à vérifier (`.exe` + `latest.json`) puis publier ; vitrine à envoyer.
- 🐛→✅ **Détection du nom du joueur à l'installation « aléatoire »** (retour mainteneur, 1.0.6 et 1.0.7 :
  code inchangé depuis la V1). `suggest_player_name` prenait le nom le plus fréquent des 10 derniers
  résultats ; en hors ligne les mêmes IA sont dans chaque session, à égalité avec le joueur, et
  l'égalité était tranchée par l'ordre d'un `HashMap` (hasard). Nouvelle règle (`config.rs`,
  `rank_player_names`, 20 fichiers) : ① pilote marqué `isPlayer` (présent par fichier) ② nom du profil
  du jeu `UserData/player/Settings.JSON` « Player Name » ③ présence dans le plus de fichiers ; égalités
  : profil puis ordre alphabétique. `DetectResult.player_candidates` → **liste de choix** dans
  l'assistant seulement en cas de vrai doute (aucun `isPlayer`). Vérifié sur les 219 résultats réels du
  mainteneur (« Cris Tof ») ; 6 tests Rust. Changelog 1.0.7 (fixed ×4).
  ⚠️ Le tag `v1.0.7` en cours de compilation ne contient PAS ce correctif → brouillon à ne pas publier.
  ✅ Tag `v1.0.7` recréé sur `e19b018` (annonce au lancement + nom du joueur), workflow Release relancé.
  ⏳ Mainteneur : supprimer l'ANCIEN brouillon v1.0.7 (installeur sans les correctifs), vérifier le
  nouveau (`.exe` + `latest.json`), publier ; puis vitrine et annonces.
- ✅ **« Envoyer aussi mes sessions passées » coché par défaut partout** (demande mainteneur) : c'était
  déjà le cas dans l'invitation, pas depuis Configuration → Communauté → Activer. Rien ne part sans
  clic sur « Activer le partage ». ⚠️ Pas dans le tag `v1.0.7` déjà compilé → prochaine version.
- 🐛 **Doublon d'installation après désinstallation** (mainteneur) : la désinstallation de la 1.0.6 a
  effacé les données de l'app (jeton compris) → réactivation = nouvelle installation `#58ac`, l'ancienne
  `#d3c7` orpheline (290 sessions, 2 « Cris Tof »). Réglé à la main côté serveur (DELETE `#d3c7`,
  `homonym = false` sur `#58ac`). 📋 Proposé pour 1.0.8 : jeton aussi dans le Gestionnaire
  d'identifications Windows, code de récupération, question « déjà partagé ? » quand le nom est pris,
  repère affiché dans l'app, `admin delete-tag`, nom rendu à l'homonyme suivant à la suppression.
- ✅ **Identité communautaire durable, sans compte** (décision mainteneur : « Tout, Steam compris »,
  dans la 1.0.7 ; tag `v1.0.7` et brouillon supprimés en attendant) :
  - **Coffre Windows** (`community_vault.rs`, `CredWriteW/CredReadW`, cible `LMUStatsViewer/community`,
    `-test` en tests) : identité {serveur, install_id, repère, jeton} copiée à l'inscription ; à
    l'activation, reprise si la base locale l'a perdue (réinstallation) → **même installation** ;
    installation effacée côté serveur (401) → nouvelle ; « Supprimer mes données » passe par le coffre
    si besoin puis le vide. Statut : `vault_tag`.
  - **Se connecter avec Steam** (OpenID 2.0, sans clé d'API) : serveur `steam.ts` + migration 2
    (`installs.steam_hash` = HMAC du SteamID64, `server_secrets`, `steam_logins` 10 min) ; routes
    `steam/start|return|poll`, `DELETE steam/link`. Vérifications : `state` à usage unique,
    `return_to` exact (`PUBLIC_URL`), `op_endpoint`, `claimed_id`, puis `check_authentication` auprès de
    Steam ; `poll_id` secret distinct du `state`. `recover` = **nouveau jeton**, l'ancien est révoqué.
    App : `community_steam_start|poll|unlink` (l'app n'ouvre que `https://steamcommunity.com/openid/login?`),
    « Lier à Steam » (Configuration → Communauté), « Déjà partagé depuis un autre PC ? Retrouver mes tours
    avec Steam » (fenêtre d'activation). Repère affiché (« à citer pour toute demande »).
  - **Serveur** : suppression d'une installation → le nom revient au plus ancien homonyme ;
    `admin delete-tag '#xxxx'`.
  - Tests : serveur 32/32 (dont Steam simulé : lier, retrouver, jeton révoqué, inconnu, déjà lié,
    assertion refusée, retour détourné, délier ; homonyme promu) ; Rust 17 (dont coffre réel) ;
    e2e contre le serveur local sur une copie de la base : réinstallation → même repère, 0 nouvelle
    session / 145 déjà reçues ; suppression par le jeton du coffre. Vrai Steam sondé
    (`is_valid:false` pour une fausse assertion). App : `tsc`, lint, 265 tests. Changelog 1.0.7 ×4.
  - 📋 **Ordre de sortie** : pousser → `update-from-github.sh` sur le VPS (migration 2 automatique) →
    tester dans l'app (Lier à Steam, puis Retrouver depuis un profil vierge) → retaguer v1.0.7.
    ⚠️ Page Confidentialité (mainteneur) : mentionner l'empreinte Steam.
  - ✅ **Testé en production** par le mainteneur : « Lier à Steam » → page de retour « C'est fait ».
    Page de retour refaite aux couleurs du site (en-tête, carte à bandeau, icône, titre selon le cas :
    lié / retrouvé / inconnu / déjà lié / non confirmé / expiré, langue du navigateur FR/EN/ES/DE,
    bouton « Voir les classements ») ; site `?v=38`.
  - ✅ **v1.0.7 retaguée** avec l'identité durable et la case « sessions passées ». ⏳ « Retrouver mes tours
    avec Steam » pas encore essayé avec un vrai compte (testé avec Steam simulé + e2e coffre).
- ✅ **Connexion Steam OBLIGATOIRE pour partager** (demande mainteneur : « sinon doublons et données
  impossibles à effacer ») :
  - Serveur : `POST /sessions` → 403 `steam_required` si l'installation n'est pas liée (anonymiser /
    supprimer restent possibles) ; mode `register` (migration 3) : reprend l'installation du compte
    Steam (même bannie, pas de contournement) ou la crée liée ; `recover` pour effacer depuis un autre
    PC ; « délier » retiré ; quota `steam` 30/h/IP ; `PATCH /me` renvoie `steam_linked` ;
    `admin find-steam|delete-steam <steamid64>` (demandes des joueurs, sans stocker le SteamID) ;
    `REQUIRE_STEAM=0` réservé à la pile locale (compose local) et aux tests ; `smoke.mjs` vérifie le
    refus sans Steam en production. Empreinte + secret dans la même base (sauvegardés ensemble).
  - App : « Se connecter avec Steam et partager » (Steam d'abord, sauf installation déjà liée ; si ce PC
    a une identité, elle est LIÉE plutôt que remplacée) ; tours d'un compte existant repris (« Tours
    retrouvés #xxxx ») ; envoi refusé → message + « Lier à Steam » ; « Supprimer mes données » depuis un
    autre PC via Steam (`recover`) ; `enable` sans identité → `steam_required`.
  - Tests : serveur 33/33 ; Rust 17 ; e2e (pile locale `REQUIRE_STEAM=0`) OK ; app `tsc`, lint, 265.
    Vitrine : carte « C'est vous qui décidez » et FAQ ×4 mentionnent Steam. Changelog 1.0.7 réécrit ×4.
  - ⚠️ Le tag `v1.0.7` actuel (f697bcc) ne contient PAS cette obligation → à supprimer et retaguer.
- ✅ **v1.0.7 retaguée (définitive)** après validation du mainteneur (« tout fonctionne » : serveur à jour,
  connexion Steam obligatoire testée dans l'app). `update-from-github.sh` corrigé (tag recréé : `fetch
  --force`, `trap ERR`). « Supprimer » affiché seulement s'il y a des données partagées depuis ce PC,
  sinon « Effacer avec Steam ». Contrôles : `tsc`, lint, 265, build, `cargo check`, serveur 33/33.
  ⏳ Brouillon à publier ; vitrine (`scp`) ; page Confidentialité (empreinte Steam) ; annonces.
- ✅ **v1.0.7 PUBLIÉE** (2026-09-27 13:25 UTC) ; vitrine en ligne à jour (vérifiée fichier par fichier) ;
  6 vrais pilotes et 643 sessions sur lmu.cparfait.ovh dans l'heure.
- ✅ **1.0.8 (dev) — page Classements de l'app** (retour mainteneur : « il manque le nom du pilote »,
  « l'application ne prend pas les infos du site ») : position, top %, jauge et écart affichés dès le
  1er pilote (badge « provisoire n/20 » sous 20 pilotes) au lieu de « Pas encore assez de pilotes » ;
  nouvelle colonne « Pilote du record » (liste `combos` du serveur, mêmes filtres ; « Vous » si c'est
  le joueur, « Pilote #xxxx » si anonyme). « Supprimer » affiché seulement s'il y a des données
  partagées depuis ce PC (commit précédent). Changelog 1.0.8 `dev: true` ×4.
- ✅ **1.0.8 (dev) — chiffres et jauge** (retours mainteneur sur les vraies données, 6 pilotes) :
  jauge « Où vous êtes » = (rang−1)/(pilotes−1) (un 1er était dans le rouge : rang/pilotes, 1/1 = 100 %),
  app ET fiche pilote du site ; tuiles « Combos classés / Meilleur classement / Position moyenne » et
  chiffre « classés » de l'accueil calculés sur TOUS les classements (définitifs 20+ à part) ; meilleur
  classement = meilleure place réelle puis le plus disputé (le « top % » donnait 1er/1 = top 100 %) ;
  marque « provisoire » = effectif en orange + infobulle (le badge débordait sur la jauge) ; fiche pilote
  du site : positions affichées sous 20 pilotes. Vérifié sur la fiche réelle (8 records → « Meilleur
  temps »). Site `?v=40`.
- ✅ **Colonne « Top » en clair sous 20 pilotes** (retour mainteneur : « je ne comprends pas le
  pourcentage », « Derniers 25 % » pour 4ᵉ/4) : 1er → « Meilleur temps », dernier → « Dernier »,
  sinon « 2ᵉ / 2nd / 2.º / 2. » (vert dans la moitié haute) ; pourcentages à partir de 20 pilotes.
  `standing()` app + site (fiche pilote, page du classement). Vérifié sur la fiche réelle. `?v=41`.
- ✅ **Sous-sections par tracé** (retour mainteneur : « illisible sinon ») : dans chaque carte circuit,
  un sous-titre par tracé (principal d'abord, puis les plus fournis) dès qu'il y en a plusieurs ou que
  l'unique tracé porte un autre nom ; le tracé n'est plus répété sous la voiture. Site : accueil + fiche
  pilote (`groupByCourse`/`courseHeader` dans `site.js`, `?v=42`) ; app : page Classements (clic sur le
  sous-titre = filtre Tracé). Vérifié sur les données réelles (Bahreïn : International / Outer / Paddock).
- ✅ **Release v1.0.8** (numéro choisi par le mainteneur) : changelog réduit à UNE ligne « présentation
  de la page Classements corrigée » ×4 ; `version.json` (`version` + `latest_version`) → 1.0.8, `cargo
  check` ×2 (lock), `tsc`, lint, 265 tests, build. Tag `v1.0.8`. ⏳ Brouillon à publier ; site à mettre à
  jour (`update-from-github.sh`) pour les sous-sections.
- ℹ️ Pas d'invitation au partage sur la version installée du mainteneur : normal, même base que la
  version de développement où le partage a été activé (l'invitation ne s'affiche que si jamais inscrit).
- 📋 **Prochaine étape** : déployer (`update-from-github.sh` sur le VPS après push, ou
  `community\scripts\deploy.cmd`) et vérifier l'accueil en production ; ménage des données de démo
  (`purge-demo --yes`) quand les tests seront finis.

### 2026-09-26 — Base communautaire : invitation au partage, « Ma position », site allégé

- ✅ **Invitation au partage** (`CommunityInvite` dans `CommunitySettings.tsx`, montée dans `App.tsx`) :
  même fenêtre que Config → Communauté, proposée au lancement (jamais pendant l'onboarding, la
  visite guidée ou le Live). Bénéfice montré d'abord : « avec 1:34.912 à Daytona (Hyper), vous
  seriez 12ᵉ sur 65 pilotes » (`myCombos` + `combos/position`, repli sur le nombre de pilotes).
  « Activer le partage » en bouton principal à droite, « Plus tard » discret, historique
  pré-coché. **Consentement toujours explicite** : rien ne part sans clic (la demande « partage
  activé par défaut » a été écartée : RGPD art. 6/7, ePrivacy 5(3), promesse de la vitrine).
  « Plus tard » → photo des meilleurs tours ; **une seule** relance, au premier record battu
  (« Nouveau record personnel : le partager ? »), puis plus jamais (`localStorage`
  `lmu.communityInvite` : absent → `record` → `done`).
- ✅ **« Rester anonyme » coché par défaut** à l'activation (décision mainteneur, rassurant).
  Remplace la décision précédente « nom visible par défaut » (§2 à jour).
- ✅ **App, page Classements** : tableaux au format du tableau de bord (en-tête de circuit
  repliable, titres de colonnes contrastés et alignés, logo de marque, bloc performance teinté),
  barre de filtres Circuit/Tracé/Classe/Voiture et cellules cliquables pour filtrer (comme
  Sessions/Records). « Meilleur temps » au rang 1 (au lieu de « Derniers 100 % »).
  « Voir sur le site » transmet `me=<repère>`.
- ✅ **Site** : bandeau compact (carte miniature | titre | KPIs) → le classement est visible sans
  défiler ; histogramme expliqué (compte par barre, info-bulle, « plus rapide / plus lent »,
  « Top 10 % / Médiane / 90 % », libellés non superposés) ; panneau « Versions » retiré au profit
  d'un **filtre Version à cases** (multi-choix + « Toutes », rien de perdu) ; **« Ma position »**
  (ligne épinglée en couleur au-dessus du tableau, « Voir dans le tableau », « Oublier »), repère
  retenu via `?me=` (lien depuis l'app) ou « C'est moi » sur la fiche pilote ; **logos de marque**
  au lieu des photos (la livrée affichée n'était pas celle du pilote) — l'image Docker copie
  `public/logos` et plus `public/cars` ; bouton **« Offrir un café »** (en-tête + pied de page) ;
  barre de filtres de l'accueil en haut, collante.
- ✅ **Accueil du site : filtre Version** (comme dans l'app) : `GET /combos?version=` (absent =
  la plus récente de chaque combo, `all`, ou liste) + `versions` dans la réponse ; filtre à cases,
  transmis à la page combo. Icônes Circuit/Tracé du site réparées (clés `track`/`course`).
- ✅ **App, Classements : mêmes filtres que Sessions** (Circuit, Tracé, Classe, Voiture, Session,
  Mode, Version + « cette version uniquement », réglage de version partagé avec Sessions).
  `community_my_combos(filters)` filtre les tours locaux (règles session/mode identiques au
  serveur, test Rust ajouté) et la position est demandée au serveur avec les mêmes critères
  (version « ≥ v » → toutes les versions serveur à partir de v). Tuiles colorées selon le rang.
- ✅ **Site : finitions visuelles** — listes de filtres à la largeur de leur valeur
  (`field-sizing: content`), barres plus compactes ; titres équilibrés (`text-wrap`) ; focus
  clavier visible ; badge GTE coloré, badges jamais coupés, contraste thème clair (classes, violet
  des meilleurs secteurs) ; squelettes de chargement + place réservée aux filtres (plus de saut) ;
  tableaux sur une ligne par pilote, en-tête sur fond, lignes alternées ; histogramme et barres
  « par voiture » à la couleur de la classe ; apparition douce des cartes (respecte « réduire les
  animations ») ; barre de filtres non collante sur mobile. NB : les captures du panneau
  navigateur ne suivent pas le défilement (artefact de l'outil, pas du site).
- ✅ **Déploiement VPS aligné sur la doctrine du serveur** (`~/docker/<projet>/`, cf. piles
  coupparfait / laeti / monplandeclasse) : façade dédiée `web-lmustatsviewer` partagée avec NPM
  seulement (plus de réseau `proxy` commun), réseau `internal: true` pour la base (sans accès
  Internet, vérifié), alias NPM `lmustatsviewer-web`, Postgres `scram-sha-256`, service `backup`
  (dump quotidien, 14 j) dans la pile, sonde de santé de l'API. `APP_PUBLIC_DIR` configurable
  (archive de déploiement : compose à la racine + `public/`). Testé en local (pile recréée,
  données conservées). DNS `lmu.cparfait.ovh` → 51.255.34.26 en place.
- ✅ **EN PRODUCTION** (2026-09-26) : `https://lmu.cparfait.ovh` sur le VPS (`~/docker/lmustatsviewer`,
  façade `web-lmustatsviewer`, NPM avec Force SSL + HTTP/2 + HSTS). Compose de NPM mis à jour
  pour déclarer toutes les façades (raccordements durables). `smoke.mjs` contre la prod :
  TOUT EST OK (données de test effacées). Test réel avec l'app de dev : activation + 145 sessions
  reçues, suppression effective, réactivation (nouveau repère). **Cache API passé à `no-cache`**
  (avec `max-age=120`, une suppression restait visible 2 min — contraire à la promesse faite au
  joueur). CI : job `community` (typage + tests). Libellé de l'historique précisé (« le résumé…
  un meilleur tour par session »). Décision : tout reste dans le dépôt public de l'app.
- ✅ **Script de mise à jour du serveur** : `community/scripts/deploy.cmd|.sh` (PC : contrôles,
  archive + `VERSION`, une connexion SSH) → `scripts/update.sh` (VPS : sauvegarde code + image
  `:previous`, remplacement sans toucher `.env`/`backups`/base, build, `up --wait`, **retour
  arrière automatique**). Vérifié sur VPS simulé : succès, API unhealthy → rollback, échec de
  compilation → service jamais arrêté. Cible dans `community/.deploy.env` (ignoré par git).
- ✅ **Mise à jour depuis GitHub** (`community/scripts/update-from-github.sh`, sur le VPS) : clone
  partiel de `community/` + visuels seulement, archive + `VERSION`, puis `update.sh` de cette
  version (verrou, sauvegarde, build, `up --wait`, retour arrière). **Bandeau « Mise à jour en
  cours » sur le site** : `state/maintenance.json` (monté en lecture seule) → `GET /api/v1/status`
  (sans base, `no-store`) → bandeau 4 langues, sondé toutes les 30 s. Testé sur faux dépôt + faux
  VPS (première installation incluse). 27 tests serveur. Le script PC (`deploy.cmd`) reste en secours.
- ✅ **Version par défaut = « Toutes »** (serveur, site, fiche pilote) ; `version=latest` pour la seule
  dernière. Corrige une incohérence : l'app affichait « Toutes les versions » mais le serveur ne comparait
  qu'à la plus récente. 28 tests.
- ✅ **Démo en production** : `admin.js seed-demo` (~870 pilotes, ~2 700 sessions, via `ingestSessions`,
  marqueur `app_version = 0.0.1-demo`, 35 s) / `purge-demo [--yes]` (n'efface que les installations dont
  TOUTES les sessions portent le marqueur). Test + essai local à l'échelle. ⏳ **Ménage à faire** après les tests.
- ✅ **Site : identité de l'app** (« garder l'âme de l'app ») — palette exacte de `src/index.css`
  (primaire #D93B00, fond #f4f5f8, sombre bleu nuit #0b101f/#131a30), **thème clair par défaut**
  comme l'app ; tableaux à **bandeau de titre orange** + compteur (classement, résultats filtrés,
  fiche pilote), en-tête teinté (titres foncés), bloc temps teinté ; tuiles de chiffres à icône ;
  boutons primaires orange/blanc. **« Ma position »** : plus de texte d'explication — on tape son
  nom, on le choisit (rang + temps affichés), la ligne s'épingle aussitôt (repère retenu).
- ✅ **Accueil filtré = tableau** : dès qu'un filtre est actif (circuit, classe, session, mode,
  version, recherche), l'en-tête, les « plus roulés » et les cartes disparaissent au profit d'un
  tableau des combos (circuit, classe, record, voiture, pilotes, version ; ligne cliquable) avec
  compteur et « Réinitialiser les filtres ». Adresse déjà filtrée → tableau dès le chargement.
- ✅ **Site : refonte de l'accueil** — en-tête compact (texte | chiffres en 2×2, ~300 px au lieu
  de ~480) ; « combos les plus roulés » en liste classée (rang, tracé, nom sur une ligne, record,
  pilotes + barre) ; cartes circuits homogènes (titre + vignette tracé OU drapeau, records par
  classe) — plus de grande zone vide « Tracé bientôt disponible » ; « 1 pilote » au singulier ;
  en-tête mobile sur une ligne. Vérifié 1300 px (avec et sans tracés) et mobile.
- ✅ **Serveur** : `GET /combos/leaderboard?tag=#xxxx` → `me` (ligne et vrai rang, `null` si absent).
  Test ajouté ; 26/26 verts.
- ✅ **Question « temps validés ? »** : oui — seuls les tours auxquels le jeu a attribué un temps
  (LMU écrit `--.----` pour un tour invalidé, de sortie ou incomplet), hors tours aux stands ;
  côté serveur, secteurs cohérents (±0,05 s) et bornes anti-abus.
- ✅ **Conditions / Aides** : viennent du XML — aides = attribut `control_aids` du pilote ;
  « Sec / Pluie » = déduit des gommes du meilleur tour (`fcompound`/`rcompound` contenant
  wet/rain), pas de la météo réelle.
- ⏳ **Tracés manquants sur le site** : 7 tracés seulement (5 appris en live, Spa + Sebring depuis
  la télémétrie ; Imola et Paul Ricard rejetés, tours incomplets). Règle : aucun tracé d'une
  source non vérifiée sur la configuration exacte.
- 📋 **Prochaine étape** : tester l'invitation dans l'app (effacer `lmu.communityInvite` du
  localStorage pour la revoir) ; enregistrer un tour complet en télémétrie par circuit manquant
  puis relancer `community/scripts/tracks-from-telemetry.py` ; mettre à jour la vitrine
  (« 0 donnée envoyée sans votre accord », FAQ, confidentialité) avant publication.

### 2026-09-26 — Base communautaire : fusion Références/Classement, anonymisation, filtres du site

- ✅ **Fusion Références + Classement** (proposition discutée, pas une simple juxtaposition) :
  un seul menu « Classements », onglet « Ma position » (rang communautaire + colonne **Niveau
  OhneSpeed** via `TierBadge`) et onglet « Références OhneSpeed » (page `References` inchangée,
  aucune perte). `/references` → `/classement?tab=references`. Option OhneSpeed off → ni onglet
  ni colonne. `nav.community` = « Classements » ×4. Changelog (improved).
- ✅ **Désactiver le partage = anonymiser** (décision mainteneur : « on garde les temps mais on
  anonymise, comme ça on a de la data ») : `community_disable` devient async → `PATCH /me
  {anonymous:true}` ; hors connexion, `community_anon_pending` est retenté en tête de chaque
  Textes ×4 (`disabledToast`, `disableNote`), changelog.
- ⚠️ **« Partage activé par défaut » demandé par le mainteneur : NON implémenté**, objection
  motivée (voir réponse) — RGPD (consentement = acte positif, cases pré-cochées exclues,
  considérant 32 ; protection des données par défaut, art. 25) et ePrivacy (art. 5-3 : lire des
  données sur le terminal et les transmettre exige le consentement), + promesse de la vitrine.
  Contre-proposition : invitation plein écran au 1er lancement, « Rejoindre » en bouton principal.
  **En attente de décision.**
- ✅ **Filtres serveur** : `car`, `session` (race / qualify / practice), `mode` (online =
  `Multiplayer` / offline) sur détail, classement, position et liste ; `eligibility()` passe les
  valeurs libres en paramètres SQL. 26 tests.
- ✅ **Site : barre de filtres façon app** (icône + libellé + liste) — page combo : Circuit,
  Tracé, Classe, Voiture, Session, Mode, Version (Dernière / Toutes / une version ; multi via le
  panneau Versions), Conditions, Aides ; accueil : Circuit, Classe, Session, Mode + recherche.
- ✅ Site pleine largeur (`--maxw` 1 880 px, 5 circuits par ligne à 1 920 px). Réponse à « Vue ? » :
  inutile — le rendu vient du CSS ; si un framework un jour, React (celui de l'app).

📋 **Prochaine étape** : décision du mainteneur sur le partage par défaut ; fin des tests locaux ;
puis commit et déploiement.

### 2026-09-26 — Base communautaire : test local avec les vraies données du mainteneur, retours

Test local complet (serveur Docker + jeu de démo de 989 pilotes fictifs + app en `tauri dev`
pointée sur `http://127.0.0.1:3080` via la clé `community_url`) : le mainteneur a activé le
partage, **ses 145 sessions sont arrivées** (990 pilotes, 1 134 sessions, 17 tracés). Retours
traités dans la foulée :

- ✅ **Page « Classement » de l'app** : colonnes non alignées d'un circuit à l'autre (un tableau
  par circuit, largeurs automatiques) → `table-fixed` + `colgroup` communs.
- ✅ **Visuel manquant « Peugeot 9x8 (2024/25) »** — bug de toute l'app : le mot-clé de
  `cars.json` était « (2024) ». Variante ajoutée (image 9X8 Evo). Changelog 1.0.7 (fixed).
- ✅ **Versions multiples + « Toutes »** : l'API accepte `version=1.42,1.41` ou `version=all`
  (`= any($4::text[])`), le détail renvoie `selected` ; site : pastilles cumulables + « Toutes ».
- ✅ **Trouver vite son temps** : `leaderboard?name=` (rang réel conservé, anonymes jamais
  trouvés) + champ « Trouver un pilote » au-dessus de chaque classement du site.
- ✅ **Recherche de pilote** : `GET /drivers?q=` (≥ 2 caractères, 20 max, anonymes et masqués
  exclus) + champ dans l'en-tête du site ; **fiche pilote** `pilote.html?tag=` via
  `GET /drivers/profile` (rang par combo ; si le pilote n'a pas roulé la version la plus récente,
  toutes les versions — sinon son temps disparaîtrait de sa fiche ; combos < 20 pilotes affichés
  « provisoire (n/20) » au lieu d'un « Top 100 % » trompeur).
- ✅ **Spa non dessiné** → `community/scripts/tracks-from-telemetry.py` : contours tirés de la
  télémétrie du jeu (GPS lat/lon rangés par Lap Dist, 300 tranches moyennées sur tous les tours,
  tour incomplet < 95 % rejeté), **clé = `TrackLayout` exact** (règle « tracé erroné » : un
  contour n'apparaît jamais sur une autre variante ; les contours du site sont désormais indexés
  par `track_course`). Ajoutés : Spa, Sebring. Rejetés (pas de tour complet enregistré) : Imola,
  Paul Ricard ELMS. Sans contour : grand drapeau + « Tracé bientôt disponible ».
- ✅ Défauts trouvés au test et corrigés : cache navigateur (scripts, CSS et données versionnés
  `?v=`), bouton « Afficher plus » visible malgré `hidden` (`[hidden] { display:none !important }`).
- 25 tests serveur (+ versions multiples, recherche, fiche) ; `tsc`/lint app OK.

📋 **Prochaine étape** : fin des tests du mainteneur → « Supprimer mes données du serveur »
dans l'app, retrait de `community_url`, arrêt de la pile locale ; puis commit et déploiement.

### 2026-09-26 — Base communautaire : lots 4 (page « Classement ») et 3 (site) livrés

- ✅ **Lot 4 — page « Classement » de l'app** (`src/routes/Classement.tsx`, route `/classement`,
  menu entre Références et Setups, `nav.community` ×4, espace `leaderboard.*` ×4). Rust :
  `community_public` (lectures publiques, **liste blanche** de 5 routes, HTTPS imposé comme pour
  l'envoi) et `community_my_combos` (meilleur tour **sur le sec** du joueur par circuit × tracé ×
  classe, base locale). La page place le joueur **même s'il ne partage pas** (classements ouverts
  à tous) : tuiles, table par circuit (rang, top %, jauge, écart), combos < 20 pilotes avec
  progression, détail (histogramme + « VOUS », podium + voisins), lien vers le site. Lien direct
  `/config?cat=community` (ConfigV2 ouvre une catégorie par l'URL).
- ✅ **Lot 3 — site `lmu.cparfait.ovh`**, servi **par le même conteneur** que l'API (`serveStatic`
  Hono, pas de service en plus) : `community/site/` en HTML/CSS/JS sans framework, design des
  maquettes validées (feuille propre `site.css` = base marine/ambre + composants des maquettes),
  4 langues, thème clair/sombre. Accueil (bandeau de chiffres, combos les plus roulés, grille
  des circuits filtrable par classe + recherche) et page combo (chiffres clés, histogramme p10/
  p50/p90, **position exacte** d'un temps via `/combos/position`, classement paginé avec
  médailles / anonymes / homonymes / meilleurs secteurs, par voiture, versions, partage de lien,
  aperçu des freinages). Visuels et drapeaux = ceux de l'app (`public/`, via **contexte Docker
  additionnel** `app_public`, mêmes règles `cars.json` / `circuits.json`).
- ✅ **Sécurité du site** : CSP stricte (scripts du site uniquement, aucun gestionnaire en ligne —
  `onerror` d'image remplacé par une écoute globale), `frame-ancestors 'none'`, tout nom de
  pilote passé par `esc()`, sortie du dossier refusée (testé), pages HTML en `no-cache` (une mise
  à jour se voit tout de suite — défaut trouvé au test : page servie depuis le cache), `/assets`
  en cache 1 h.
- ✅ `scripts/seed-local.mjs` : ~1 000 pilotes fictifs pour voir le site peuplé, **refuse toute
  adresse autre que localhost**. Premier essai : 240/989 acceptés → c'était le limiteur de débit
  (240 envois/h/IP) qui fonctionnait ; IP simulée par pilote.
- ✅ **Vérifié** : 23 tests serveur (dont le site) ; e2e Rust étendu (21 combos locaux, position
  sur le serveur, route hors liste blanche refusée) ; site en Docker réel peuplé : accueil,
  grille, page combo, calculateur (1:21.480 → top 49 %, 88/180), visuels (6/6 en 200), aucune
  erreur console malgré la CSP ; deux défauts corrigés au passage (variables de couleur de classe
  oubliées → histogramme noir ; accord « 1 classe »). ~54 Mo en tout au repos.
- ⚠️ Page « Classement » de l'app non vue visuellement (nécessite Tauri) ; commandes Rust
  vérifiées de bout en bout.

📋 **Prochaine étape** : commit (lots 1 à 4) puis déploiement (`community/README.md` ; cloner le
dépôt entier, le build lit `public/`). Avant toute release : mettre à jour la vitrine
(« 0 donnée envoyée sans votre accord », FAQ, page Confidentialité). Ensuite : pastille
« Communauté » dans Records / détail de session, images d'aperçu OpenGraph, étape 2 (freinages
communautaires).

### 2026-09-26 — Base communautaire : lot 2 (app) livré

- ✅ **Rust `commands/community.rs`** : 7 commandes (`community_status/preview/enable/disable/
  set_anonymous/delete/sync`). Résumés construits depuis la base locale — **joueur seul**
  (`is_player`), tours `is_valid=1 AND is_pit=0`, secteurs envoyés seulement s'ils sont complets
  et cohérents (sinon `null`), médiane, meilleurs secteurs, aides parsées de `control_aids`,
  composés (« 0,Soft » → « Soft »), pluie = composé Wet/Rain, `has_telemetry=false` (⏳ à relier
  aux enregistrements). Clé d'idempotence `sha256(install_id|fichier XML)` : stable à la
  réindexation, nom de fichier jamais envoyé en clair.
- ✅ **File `community_outbox`** (nouvelle table, `db.rs`), indexée par la clé : `sent` UNIQUEMENT
  si l'accusé `received` la cite ; `rejected` définitif (jamais renvoyé) ; `pending` avec backoff
  exponentiel (60 s → 6 h) sur coupure / 5xx / 429 / accusé illisible ; quota journalier =
  report à +6 h. Verrou de synchronisation unique ; aucun verrou SQLite tenu pendant un appel
  réseau (`apply_ack` synchrone).
- ✅ **Sécurité** : HTTPS obligatoire (HTTP seulement vers 127.0.0.1/localhost via `community_url`,
  pour le dev), `https_only`, certificat rustls ; `Content-Digest` SHA-256 (base64 maison testé
  sur les vecteurs RFC 4648 + même empreinte que le serveur) ; jeton chiffré AES-GCM
  (`encrypt_key`/`decrypt_key` de `ai.rs` passés `pub(crate)`) ; suppression : rien n'est
  effacé localement si le serveur ne confirme pas (sinon le jeton serait perdu et les données
  serveur inaccessibles).
- ✅ **UI** : Configuration → **Communauté** (`CommunitySettings.tsx`, nouvelle catégorie entre
  Coach IA et Maintenance) — interrupteur désactivé par défaut, écran d'activation de la maquette
  (ce qui part / ne part jamais, nom LMU en lecture seule + « Rester anonyme » sur le même
  écran, historique en case séparée avec le nombre de sessions), statut (partagées, en attente,
  dernier envoi, nom affiché, erreurs traduites), « Envoyer maintenant », aperçu JSON exact,
  suppression avec confirmation. `useCommunitySync` (App) : au lancement, à chaque `dataVersion`,
  toutes les 10 min. i18n ×4 (`config.community` + espace `community.*`), changelog 1.0.7.
- ✅ **Vérifié** : 8 tests Rust (+ 2 outils `#[ignore]`) ; **contrat sur base réelle** : 145
  résumés exportés d'une copie de la base, **145/145 acceptés** par le schéma zod du serveur ;
  **bout en bout** (code Rust de l'app ↔ serveur Docker local, copie de la base) : rien ne part
  avant activation, 145 envoyées / 0 refus, coupure simulée → 10 renvois reconnus sans doublon,
  anonymat, suppression → serveur à 0 session. `tsc -b` OK, lint 0, 265 tests, 22 tests serveur.
- ⚠️ UI non vérifiée visuellement (nécessite l'app Tauri ; le navigateur seul affiche
  « disponible uniquement dans l'application de bureau »).

📋 **Prochaine étape** : le mainteneur déploie le serveur (`community/README.md`) puis teste
l'activation dans l'app (`npm run tauri dev`) ; ensuite **mise à jour de la vitrine** (compteur,
FAQ, page Confidentialité) **avant toute release publique**, puis lot 3 (site `lmu.cparfait.ovh`)
et lot 4 (page « Classement » dans l'app).

### 2026-09-26 — Base communautaire : lot 1 (serveur) livré, à déployer

**Demande** : « lance » le lot 1, avec en cours de route une exigence ajoutée par le
mainteneur : **sécuriser données et échanges, résister à une coupure de lien avec un joueur,
n'afficher que ce qui a été entièrement reçu** → nouvelle §4 bis de `COMMUNITY-SPEC.md`.

- ✅ **`community/`** (espace de travail npm, hors build de l'app ; `eslint.config.js` l'ignore) :
  - `shared/src/session.ts` : contrat d'envoi (zod strict, secteurs = temps ± 0,05 s, médiane ≥
    meilleur, `gameMinor` 1.4200 → 1.42, `normalizeName`).
  - `api/` (Node 22, Hono, `pg`) : migrations embarquées (`installs`, `name_claims`, `sessions`),
    `ingest.ts` (réception), `stats.ts` (un meilleur tour par pilote → percentiles, histogramme
    0,5 s, par voiture, versions, classement, position, liste, chiffres globaux), `app.ts`
    (routes v1), `ratelimit.ts` (mémoire), `admin.ts` (modération), `index.ts`.
  - **Sécurité des échanges** : `Content-Digest` SHA-256 obligatoire (envoi tronqué/altéré →
    400, rien d'écrit) ; lot = 1 transaction (rien de visible avant la fin) ; accusé `received`
    (clés réellement enregistrées) ; renvoi idempotent par `session_key` (clé d'une autre
    installation rejetée) ; jeton 256 bits dont seul le hash est stocké ; aucune IP/jeton en base
    ou en journal ; en-têtes de sécurité ; `no-store` sur les routes authentifiées.
  - Noms : nom LMU de la session la plus récente, réservé par la 1ʳᵉ installation, les suivantes
    en homonymes ; `PATCH /me` n'accepte **que** `anonymous`.
  - Anti-abus : quota 200 sessions/jour/installation, limites de débit (IP, installation),
    bornes dès 20 pilotes (< 97 % du p1 des autres → rejet ; > 130 % de la médiane → « slow »,
    hors percentiles), filtres pluie / aides, modération silencieuse.
  - Déploiement : `Dockerfile` (2 étapes, non-root), `docker-compose.yml` (aucun port publié,
    réseau externe NPM via `NPM_NETWORK`, Postgres interne, `read_only`, `no-new-privileges`,
    256 + 384 Mo, journaux plafonnés), `.env.example`, `scripts/backup.sh` (refuse une
    sauvegarde vide/corrompue, chiffrement `age` optionnel, rotation 14 j), `scripts/smoke.mjs`
    (vérification de bout en bout qui **efface** ses données de test), `README.md` pas à pas
    (DNS OVH, réseau NPM, `.env`, hôte NPM `lmu-api:3000` + Let's Encrypt, cron, restauration).
- ✅ **Tests** : 22/22 sur un vrai Postgres embarqué (PGlite) — dont envoi tronqué, sans
  empreinte, **échec à la 2ᵉ écriture → lot entièrement annulé**, renvoi après coupure sans
  doublon, homonymes, anonymat, agrégats, bornes, quotas, limites de débit, effacement RGPD.
  `npm run typecheck` propre (sources strictes, tests avec lib DOM).
- ✅ **Pile Docker réelle testée en local** (réseau NPM simulé) : conteneurs « healthy »,
  `smoke.mjs` 10/10, **≈ 70 Mo** au repos (API 19 Mo, Postgres 51 Mo) ; sauvegarde puis
  **restauration vérifiée** dans une base neuve ; pile, volume et réseau de test supprimés.
- App non touchée hors `eslint.config.js` (ignore `community`) et `.gitignore`
  (`community/backups/`) : lint 0, `tsc -b` OK, 265 tests verts. Pas d'entrée de changelog :
  rien de visible dans l'app avant le lot 2.
- ⏳ Borne « alien » ohne_speed pour les combos de moins de 20 pilotes : non implémentée (§4).

📋 **Prochaine étape** : le mainteneur commite puis déploie (`community/README.md` étapes 1 à
8 : DNS A `lmu` → IP du VPS, `.env`, `docker compose up -d --build`, hôte NPM, `smoke.mjs`
contre `https://lmu.cparfait.ovh`, cron de sauvegarde). Ensuite **lot 2** (app : opt-in,
file d'envoi avec accusé, jeton chiffré, suppression des données).

### 2026-09-25 — Base communautaire des meilleurs tours : spec v1 (aucun code)

**Demande** : une base alimentée par les utilisateurs (case à cocher) pour avoir des références
de comparaison ; le mainteneur a un VPS et veut un site « super beau, sinon pas crédible ».

- ✅ **`COMMUNITY-SPEC.md`** (racine) : principes (opt-in désactivé par défaut, tours du joueur
  seulement, pseudonymat, hors ligne d'abord, données du jeu uniquement), 3 étapes (résumés de
  session → résumés par virage → tours complets), payload JSON de l'étape 1, validation/
  anti-abus, RGPD, API v1, stack VPS, site public, intégration app, plan en 6 lots, 8 questions.
- Faits vérifiés sur la base locale : tout l'étape 1 existe déjà (`results.is_player`,
  `laps.is_valid/is_pit`, `sessions.game_version/setting`, `results.control_aids`, composés,
  usure) — 570 tours valides chez le mainteneur. Étape 2 : `coach_corner` a déjà
  `brake_dist/vmin/ventry/vexit/full_throttle_dist` (vide sur ce poste).
- **Vitrine existante** `https://lmustatsviewer.cparfait.ovh/` : statique (HTML/CSS/JS maison),
  `Server: openresty` (⚠️ correction 2026-09-26 : c'est le proxy du **Docker domestique** du
  mainteneur, où tourne la vitrine — pas le VPS ; le NPM du VPS est confirmé à part). Elle
  vend « 0 donnée envoyée / aucun serveur » → **principe 8** : la promesse reste vraie par
  défaut, vitrine + FAQ mises à jour dans le lot de l'opt-in. Les classements deviennent une
  **section `/communaute` de la vitrine** (même cadre : marine `#0A0E1A`, ambre `#FFB400`,
  Inter/JetBrains Mono), avec les composants « données » de l'app.
- Stack recommandée : tout TypeScript (React Router v7 SSR + API Hono dans le même service,
  Postgres 16, schémas zod partagés avec l'app), Docker Compose ; envoi côté app depuis le Rust
  (token dans le magasin de clés chiffré existant).

- ✅ **Suite (2026-09-26), décisions du mainteneur** : VPS = Docker + Nginx Proxy Manager, 8 Go
  partagés (→ limites mémoire, < 400 Mo) ; classements **ouverts à tous** ; **pas dans la
  vitrine** (« les joueurs ont déjà l'app ») → page « Classement » dans l'app **+ site dédié
  séparé** ; nom affiché = **nom LMU du XML, non modifiable** (déjà garanti : `is_player` =
  nom de pilote == nom XML, `indexer.rs:551`), option « Rester anonyme » ; homonymes et
  usurpation traités (§1.4 de la spec). Inscrit en §2.
- ✅ **Maquettes** `community/mockups/` (HTML statique, **données fictives clairement
  signalées**, hors build de l'app — la règle « pas de données mockées » vise l'app) : accueil
  du site dédié, page Road Atlanta · GT3 (répartition, calculateur « où se situe mon temps »,
  classement, par voiture, par version, aperçu de partage, teaser des freinages
  communautaires), écran d'activation dans l'app (ce qui part / ne part jamais, nom LMU en
  lecture seule, « Rester anonyme », historique en case séparée). Tracés **réels** (issus des
  tracés appris en jeu). Servies par la config `mockups` de `.claude/launch.json`
  (`python -m http.server 5180`, ouvrir `/community/mockups/index.html`).

- ✅ Retour mainteneur : « tout est top » sauf le bloc de compteurs (4 grosses cartes, chiffres
  mono avec un trou au séparateur de milliers) → bandeau unique fin, police du site en chiffres
  tabulaires, tendance hebdo, « Records battus » à la place de « Classes » (chiffre figé).
- ✅ Sous-domaine du site dédié : **`lmu.cparfait.ovh`**.
- ✅ **Hébergement** : la vitrine reste sur le Docker **domestique** du mainteneur ;
  `lmu.cparfait.ovh` (site + API) va sur le **VPS** (NPM). Seule opération DNS : A `lmu` → IP
  du VPS dans la zone OVH `cparfait.ovh`. Aucun couplage vitrine ↔ service.

- ✅ **Maquette n° 4 — page « Classement » dans l'app** (`app-classement.html`), calquée sur les
  captures réelles Records/Références (en-tête, tuiles, barre de filtres, bandeau orange, groupes
  par circuit) : entrée de menu entre Références et Setups, statut du partage, 5 tuiles (combos
  classés, meilleur classement, position moyenne, progression 7 j, pilotes), tableau « vos
  positions par combo » (temps, rang, top %, jauge, écart, niveau ohne_speed, tendance 7 j),
  ligne dépliée (tracé, répartition avec « VOUS », « Autour de vous » : podium + voisins), combo
  sous le seuil de 20 pilotes affiché avec sa progression. Vérifiée à 1280 px sans débordement.

📋 **Prochaine étape** : retour du mainteneur sur la maquette n° 4, puis lot 1 (serveur sur le
VPS : `community/`, compose, schéma, API register/sessions/me).

### 2026-09-25 — Circuits US : mise à jour des sources de référence (vidéos, freinages, benchmarks, altitude)

**Demande** : après l'ajout du US Track Pack 2, vérifier si vidéos, freinages, etc. sont à
mettre à jour par rapport aux sites sur lesquels on s'appuie. Revue des 4 sources :

- ✅ **Unleashed Drivers** (source vidéo principale) : 6 nouveaux guides commentés depuis le
  2026-08-24 — Daytona GT3 / Hypercar / LMP2 WEC / LMP2 ELMS, Laguna Seca Hypercar, Long
  Beach GT3. Ajoutés dans la partie « générée » de `video-guides-data.ts` + transcriptions
  (6 × ~8,5 k car., nettoyées de `[music]`/`>>`) dans `video-transcripts-data.ts`. Ils
  **passent avant** les anciens ajouts manuels HYMO/GO Setups du même combo (première entrée
  sans layout) : ces derniers, désormais masqués (Daytona Hypercar/GT3, Laguna Hypercar),
  sont retirés.
- ✅ **Ajouts manuels (hotlaps muets, pointeur seul)** pour les combos non couverts : Laguna
  LMP2 (GO Setups), Long Beach Hypercar (HYMO), Road Atlanta GT3/Hypercar (HYMO), Road
  Atlanta LMP2 (GO Setups). Vérifiés via oEmbed. Rien pour Long Beach LMP2.
- ✅ **Choix de spec LMP2** : `pickGuide()` dans `video-guides.ts` — la classe DB `LMP2 ELMS`
  reçoit la variante dont le titre contient « ELMS », sinon comportement inchangé (layout
  principal, puis première entrée). Non-régression vérifiée (Monza LMP2 ELMS → guide LMP2
  historique).
- ✅ **Long Beach reconnu** (`"long-beach": ["long beach", "longbeach"]`) dans
  `video-guides.ts` et `braking-guide.ts` — il manquait, Road Atlanta était déjà câblé.
- ✅ **ApexPoints** : toujours 12 circuits (ni Daytona, ni Laguna, ni Long Beach). **Sa fiche
  Road Atlanta est fausse** au regard du tracé en jeu : « chicane » au T3 (les S, à fond),
  T10A « à fond » (c'est la chicane, plus gros freinage, meilleur dépassement), T5 « à fond »
  4 guides du circuit réel (Allen Berg, Just Track It, Axis of Oversteer, Paddock Pal).
  Probablement rédigée avant la sortie du circuit. → **Réécrite** (T1, T2, T5, T6, T7, T10A,
  T12) avec `source` explicite ; le coach live aurait sinon annoncé « chicane, freinage au
  75 » dans les S.
- ✅ **Long Beach : nouvelle référence de freinage** (T1, T2-T3 fontaine, T4, T5, T6, T8, T9,
  T10 « Indy Left », T11 épingle) : repères GT3 tirés de la transcription Unleashed,
  numérotation officielle IMSA/IndyCar (11 virages). Protos = technique GT3 + « pas d'ABS ».
- **Choix d'honnêteté (Road Atlanta + Long Beach)** : panneaux notés tels que cités
  (« 300 board », unité inconnue — probablement des pieds sur ces circuits US), **sans « m »**
  → `markerM` null, le coach vocal n'annonce pas de distance ; vitesses **qualitatives** (elles
  ne servent qu'au texte IA) ; rapports non numériques (« mid gear ») → pas de rapport annoncé.
  Callouts prédictifs = nom du virage seul (`vPredictName`). Mieux vaut moins qu'un chiffre
  inventé prononcé à un débutant.
- ✅ **Daytona : chicane ignorée par le coach live** (bug du 2026-08-24) : numéro `"Chicane"`
  non parsable par `parseCornerNumber` → le plus gros freinage du tour absent du macro. Passé
  en `T8-T11` (numérotation IMSA : gauche-droite-droite-gauche), fenêtre composite.
- ✅ **ohne_speed** : la feuille couvre maintenant Daytona, Laguna Seca, Long Beach et Road
  Atlanta (noms « Long Beach » / « Road Atlanta » = notre mapping, OK). Mais **Daytona et
  Laguna n'avaient jamais été mappés** au pack 1 → ajout `Daytona International Speedway` /
  `WeatherTech Raceway Laguna Seca` (noms exacts relevés dans `sessions.track` de la base).
  `trackElevation.json` (ajout en fin de fichier, octets existants inchangés). Le profil
  **Daytona** a été ajouté puis **retiré** (cf. règle ci-dessous) : repères faux (« Kink T5/T6 »
  au lieu de T4, « Bus Stop T8-T10 » au lieu de T8-T11) et chicane placée dans un creux de
  9 m alors qu'elle est sur la ligne droite opposée. Pas encore de profil Road Atlanta / Long
  Beach chez eux.

**Règle posée par le mainteneur (même session)** : « ne prends pas les infos avec des tracés
erronés » — une source dont le tracé ne correspond pas au circuit du jeu n'est pas intégrée,
même partiellement. → **Audit des 12 fiches ApexPoints** contre les tracés officiels (3 agents
en parallèle ; sources : sites des circuits, Wikipedia, ACO/F1, RaceControl, wiki LMU
`lemansultimate.wiki.gg`, guides d'écoles de pilotage) :
- **Tracé juste, numéros décalés seulement → conservés** : Le Mans (numérotation propre,
  ni ACO ni RaceControl ; Ford ×2 fusionnées), Monza (Curva Grande comptée T3-T4 → +1 jusqu'à
  Lesmo 2), Spa (+1 à +3 ; « Stavelot » = T14 Campus), Imola (T1 non compté, décalage 1-2
  jusqu'à T11).
- **Tracé erroné → fiches RETIRÉES** de `braking-guide-data.ts` :
  - Sebring : « Webster » (supprimé en 1967), T13 Tower décrit en « Esses » rapides,
    « Hairpin » au T17 (Sunset Bend, rapide), « Ford Chicane » (nom du Mans) au T16.
  - COTA : « Maggots » (Silverstone), T6 décrit à 55 km/h (esses, 3ᵉ).
  - Interlagos : Curva do Sol (à fond) donnée en freinage au T4, Descida do Lago mal placée,
    Mergulho (à fond) en freinage, Bico de Pato absent.
  - Paul Ricard : « Club » (Silverstone), Bendor / Signes / Beausset / Sainte-Baume dans un
    ordre impossible sur les 4 tracés LMU, « Pont de Fos » inexistant.
  - Fuji : T13 donné en gros freinage lent, épingle ADVAN absente (cas limite).
  - Portimão : noms permutés (« Sagres » au T3, « Lagos » au T8, « Galp » sur deux
    freinages alors que c'est le dernier virage, à fond).
  - Bahreïn : T2 (coude à fond) donné en freinage ; T11 et T13 absents.
- `CIRCUIT_CORRECTIONS` (apex.ts) **vidée** : ses deux entrées (COTA, Sebring) rattrapaient
  justement ces fiches. Mécanisme conservé pour une anomalie de forme sur une fiche juste.
- Impact : sur ces 7 circuits, plus de section freinage dans le contexte IA ni de callouts
  prédictifs nommés (le coach live retombe sur les virages détectés). Les guides vidéo +
  transcriptions restent (sauf Paul Ricard, qui n'en a pas).
- ✅ **Bug découvert au test : Imola et Interlagos jamais reconnus.** Le jeu écrit
  « Autodromo Enzo e Dino Ferrari » et « Autodromo Jose Carlos Pace » : aucun ne contient les
  mots-clés « imola » / « interlagos » → ni vidéo ni freinage servis. Ajout de
  `"dino ferrari"` et `"carlos pace"` dans `video-guides.ts` et `braking-guide.ts`.
- ✅ Tests de fumée esbuild : (1) US — noms DB réels × 5 classes : vidéos, ELMS/WEC,
  transcriptions injectées, macro coach parsé (T2-T3, T10A, T8-T11), benchmarks ohne_speed
  trouvés pour les 4 circuits × 3 classes, relief Laguna (44 m) ; (2) exclusions — les 7
  circuits retirés renvoient une section vide et un macro vide, les 4 conservés + Road
  Atlanta non, Sebring garde sa vidéo, Imola / Interlagos servis. `validateCorrections()` vide.
  `tsc -b` OK, eslint OK, 265 tests verts.
- ✅ Changelog 1.0.7 (dev) : 1 « improved » + 4 « fixed », ×4 langues.
- 💡 **Question du mainteneur en fin de session** : une base de meilleurs tours envoyés en
  opt-in par les utilisateurs. Réponse donnée : oui, c'est la vraie solution au problème des
  sources tierces (données issues du jeu = tracé juste par construction). Proposé en 3 étapes :
  temps/secteurs → résumés par virage (freinage, vitesse mini, rapport) calculés en local →
  tours complets. Points durs : premier composant en ligne (décision §2), filtrage des tours,
  RGPD (n'envoyer QUE les tours du joueur, pas ceux des autres pilotes présents dans le XML),
  masse critique (repli ohne_speed). Spec à rédiger si le mainteneur valide.

📋 **Prochaine étape** : reconstruire les repères de freinage des 7 circuits retirés depuis
une source au tracé vérifié (le wiki LMU `lemansultimate.wiki.gg/wiki/Track_Guide:_*` et les
guides RaceControl donnent des repères propres au jeu), ou attendre la base communautaire.
Vérifier aussi les **panneaux** des 4 fiches conservées : l'audit relève des écarts (Spa La
Source 125 m vs ~50 m en GT3, Monza Roggia 125 m vs 50 m, Mulsanne 200 m vs 75-100 m) — le

### 2026-09-25 — Coach live : lots 1-2-3 « ingénieur de course »

Demande : « fais les 3 lots » + « il ne faut pas perdre de fonctionnalité ».
**réécrits** en TS ; aucune ligne de leur Python copiée.

- ✅ **Architecture** : nouveau dossier `src/lib/engineer/` (modules purs, horloge en
  paramètre) — `arbiter` (3 lois : sécurité jamais arbitrée, fusion sans invention,
  TTL/péremption ; anti-radotage par clé ; ≤ 3 non critiques / 12 s), `tone`
  (prudent/normal/attaque, hystérésis 30 s, publié pour le coach par virage),
  `lapPolicy` (point de tour, secteur faible 4 tours ≥ 0,12 s), `closing`
  (tendance ≥ 2 erreurs-types), `traffic` (distance-tour physique, paquet ≥ 3 dans
  5 s sur 3 tours, plus rapide derrière ≤ 12 s), `pitWindow` (+ énergie virtuelle
  mesurée à la ligne), `rivalPits`, `battery`, `forecast` (`.wet`, validé contre la
  température d'air ± 2,5 °C), `vigie` (limiteur), `watches`, `router`, `answers`,
  `state` (singleton partagé Live ↔ push-to-talk), `text` (pseudo nettoyé, classe
  en clair, rang de classe).
- ✅ **`useRaceEngineer.ts`** : la boucle des annonces sort de `Live.tsx`
  (2 655 → 2 026 lignes) ; chaque émetteur dépose un candidat, l'arbitre tranche.
- ✅ **Rust** : `LiveStanding.lap_dist`, `LiveSession.track_length` + `game_phase`,
  commande `list_weather_files` (lecture des `.wet`).
- ✅ **Lot 3** : 15 intentions ajoutées à la grammaire fermée du spotter (Alt+T,
  4 langues, libellés Config) ; push-to-talk du coach (Alt+C) : **routeur local
  d'abord** (barème locution 100 / sujet 40 / indice 30, seuil 60, marge 15,
  ambiguïté inter-familles → l'IA ne choisit **que** l'identifiant d'intention via
  `classifyIntent`, sinon réponse libre précédée d'un accusé « reçu, je regarde ») ;
  questions de jugement (« ça tiendra jusqu'au bout ? ») → IA ; alertes
  « préviens-moi » (temps/tours restants, carburant, arrêt d'un rival, écart, pluie) ;
  « compris » / « je reste dehors » (tait les rappels 2 / 5 tours, jamais le box).
- ✅ **Aucune perte de fonctionnalité** (demande explicite) : réglage **« Débit des
  annonces »** — `Ingénieur` (défaut, filtré) / `Complet` (= comportement historique
  exact : chrono chaque tour, delta chaque secteur ≥ 0,1 s, écart leader chaque tour,
  bleu à chaque épisode, meilleur temps des autres à chaque amélioration, tout dit,
  coach jamais bridé). Mêmes annonces dans les deux modes. Réglage **« Réponses
  instantanées sans IA »** (défaut actif ; coupé = tout part à l'IA comme avant).
- ✅ **Bug corrigé au passage** : `rival.classRelation` ne reconnaissait pas les
  noms de classe du live (« Hypercar », « LMGT3 ») → « autre classe » presque
  toujours. Rang de classe robuste (`classRank`).
  via leur proxy + quota par poste ; repli Piper (5 voix FR/EN) ; cache des phrases
  fixes + pack ~237 sons/voix ; effet radio passe-bande 250-4800 Hz + saturation
  tanh + souffle 0,02 + squelch 30 ms ; bips PTT 1000/700 Hz ; vitesse ×1-×2.
- ✅ Contrôles : `tsc -b` OK, lint 0 avertissement, **265 tests** (+ suite
  `engineer.suite.ts`, 111 assertions), `npm run build` OK, `cargo check` OK.
  Changelog 1.0.7 (`dev: true`, 4 langues).
- ⚠️ **Non testé en jeu** : aucune session LMU jouée pendant la session. Points à
  vérifier en piste : `lap_dist` des autres voitures (trafic), `mGamePhase` = 3 au
  tour de formation, `state_of_charge` en %, `pit_speed_limit` (m/s) pour la vigie,
  reconnaissance Vosk des nouvelles phrases de grammaire.
- 📋 **Prochaine étape** : course multiclasse d'essai (Hypercar + GT3, 30 min, arrêt
  requis) en mode Ingénieur puis Complet ; tester Alt+C (« qui est devant »,
  « préviens-moi quand il reste 5 minutes », « jusqu'à quand je peux rouler »).
  Ensuite : décider des voix (plus de voix Piper vs voix premium BYO-key).

**Complément (même jour)** :
- ✅ **Annonces sans la page Live** (question utilisateur « on ne peut pas l'utiliser
  en course ? ») : le polling `live-data` ne démarrait qu'avec la page Live ou la
  fenêtre overlay → sans elles, ni annonces, ni coach par virage, ni mesure de perte
  au stand. Nouveau `components/RaceEngineerHost.tsx` monté dans `App.tsx` : compte
  pour un consommateur du polling Rust et porte `useVoiceCallouts` (retiré de
  `Live.tsx`). Réglage **« Annonces sur toutes les pages »** (défaut actif ; coupé =
  comportement historique, page Live seulement). Bonus : l'état des annonces ne se
  réinitialise plus à chaque changement de page.
  `radioFx.ts` (`styleVoiceBuffer` : rendu hors ligne `OfflineAudioContext`, passe-
  bande 250-4800 Hz à 2 biquads par bord, crête normalisée → tanh drive 2,6 → 0,9,
  souffle gaussien filtré 0,02, clics de squelch 30 ms + 30 ms de silence) appliqué
  au tampon Piper avant lecture (cache nu) ; pas de bip d'ouverture ni de roger beep
  restauré). **Bips PTT** optionnels 1000/700 Hz (sinus 70 ms). Défauts : profil
  classique, bips coupés (rien ne change sans action).
- ✅ Correctif : une annonce annulée pendant sa synthèse Piper retombait sur la voix
  système (`trySynthAndPlay` renvoyait `false` → repli Web Speech) → abandonnée.
- ✅ Contrôles : `tsc -b` OK, lint 0, 265 tests, build OK.
- 📋 L'utilisateur doit écouter la comparaison (Config → Voix → Comparer) : nécessite
  un build (`npm run tauri:dev`) et la voix Piper.

**Complément 2 (même jour) — choix utilisateur après écoute** : on garde le
nouveau profil **avec les bips radio**, on garde aussi l'ancien, et on le renomme.
- ✅ Profil renommé **« Radio stand »** (EN « Pit radio », ES « Radio de boxes »,
  DE « Boxenfunk »), identifiant interne `pitwall` ; **devient le défaut** (config
  `voice_radio_style` absente ou ancienne valeur → `pitwall` ; `classic` seulement si
  choisi). Bip d'ouverture + roger beep **conservés** (`radioStart(withStatic=false)` :
  bips sans le lit de souffle continu, déjà présent dans le tampon). « Classique »
  reste sélectionnable ; bouton « Comparer » inchangé.
  textes UI, changelog) — vérifié par `git grep` (hors `SUIVI.md`, doc de veille).
- ✅ `tsc -b` OK, lint 0, 265 tests, build OK.

### 2026-09-24 — ielle (aucun code modifié)


- ✅ **Sources** : site (landing + FAQ), app lancée (écran d'accueil derrière le
  tutoriel), et surtout les fichiers d'UI (`_internal/studio/web/index.html`,
  `regie.html`, `ecurie.js`) + les noms/docstrings des modules du pack OTA
  (`%LOCALAPPDATA%\<dossier de l'app>\maj\pack_231\commun\`). Code propriétaire :
  on ne reprend **que des idées**, aucune ligne.
  ingénieur radio en push-to-talk (STT local Parakeet/faster-whisper, voix Piper,
  LLM), LMU + iRacing (ACC en validation). Deux écrans : **Studio** (accueil,
  préparation de course, construction de setup, carrière, écurie) et **Régie**
  (vue ingénieur/spectateur, masquée quand le joueur conduit).
- ✅ **Déjà chez nous** (rien à refaire) : PTT + coach LLM, Piper + effet radio,
  callouts, perte au stand + prédiction de sortie (#151/#152), lift & coast,
  carburant pour finir, énergie virtuelle, pose auto du plugin rF2, télémétrie
  DuckDB, diff de setups `.svm`.
- ✅ **Faits techniques vérifiés** :
  - Prévision météo = fichiers `.wet` JSON dans `UserData\player\Settings\<Circuit>\`
    (par séance : ~5 nœuds `Humidity/RainChance/Sky/Temperature/Wind`, répartis
    linéairement sur la durée). **Présent sur notre install** (`Spa/SPAWECs.wet`).
    La mémoire partagée n'expose pas de prévision.
  - API REST locale LMU `127.0.0.1:6397`, **GET seulement** : `/rest/garage/brakeinfo`
    (usure freins, absente de la mémoire partagée), `/tireinfo`,
    `/getVehicleCondition`, `/UIScreen/RepairAndRefuel`. Lente (~31 ms, > 1,5 s
    au chargement) → worker + snapshot, jamais dans la boucle live.
  - Réglage du menu des stands via le buffer `$rFactor2SMMP_HWControl$` du plugin
    (`PitMenuUp/Down`, `PitMenuIncrement/DecrementValue`, boucle fermée en relisant
    le menu). Chez eux : **opt-in, non validé en jeu**.
  - PTT sur bouton de volant : API joystick winmm + repli HID brut (Simagic, > 32 boutons).
- 📋 **Idées retenues (à arbitrer par l'utilisateur)** : ① prévision météo `.wet`
  ② PTT bouton volant ③ fiche saison PNG (export local) ④ notation des
  interventions du coach (utile / inutile / trop tard / faux → corpus lot 4)
  ⑤ usure freins + temps d'arrêt via REST ⑥ lignée de setups + méthode
  « 1 changement → 1 verdict » ⑦ planificateur de course + briefing vocal
  (références tirées de notre base) ⑧ quota de pneus ⑨ arrêts adverses /
  undercut ⑩ réglage auto du menu des stands (étude) ⑪ régie sur 2e écran via le
  serveur HTTP prévu pour OpenKneeboard ~~⑫ calendrier Special Events~~ (retiré du plan,
  mainteneur, 2026-10-16).
  **Écartés** : écurie en ligne (comptes, serveur), clips « Moments » (vidéo +
  cloud), visualiseur 3D.
- 📋 **Prochaine étape** : choix utilisateur parmi ①–⑫ ; recommandation de départ
  ① + ② + ③ (effort faible, valeur directe, 100 % hors-ligne).

**Complément (même jour) — vidéo AD SimRacing (interview du créateur, v0.7→0.8)
+ test de l'app 0.8.3 écran par écran** (texte lu via UI Automation, la fenêtre
étant illisible en capture sur l'écran 5120 px ; course de test créée puis supprimée).
- ✅ **Programme d'entraînement** (moment 6:12 de la vidéo) : à la création d'une
  course (circuit, voiture, durée, quota de pneus), une checklist de références —
  4 cœur (rythme au sec 3-4 tours, conso au sec, usure moyenne, relais plein) +
  8 options (courbe de dégradation, temps perdu à l'arrêt, secteurs forts/faibles,
  régularité 8 tours, rythme de nuit, pluie, usure par composé). Cochées
  **automatiquement** quand le moteur les mesure ; en essais, l'ingénieur annonce
  la suivante à la voix et ne parle qu'au changement d'état (pas de « rythme de nuit »
  en plein jour). Facultatif : sinon référence prise sur les 3-5 premiers tours de course.
- ✅ **Faille constatée** : « Plan impossible : aucune référence (rythme + conso) pour
  ce combo » — les références ne viennent **que** du roulage live. Pourtant la page
  Carrière lit bien les XML LMU (91 courses chez l'utilisateur). **Notre avantage** :
  `xml_parser.rs` lit déjà par tour `fuel`, `fuel_used`, `twfl..twrr`, composés →
  références calculables depuis l'historique, sans rouler.
- ✅ **Moteur conversationnel** (docstrings `comprehension.py`, `client_7b.py`) :
  routeur local par mots-clés → réponse calculée par le code (~100 ms) ; si ≥ 2 sujets
  s'allument (ambiguïté) → un 7B auto-hébergé ne rend **que l'identifiant
  d'intention** (jamais l'acte) ; Claude en dernier recours. « Le cerveau garde les
  chiffres » = même principe que notre `strategy.ts`.
- ✅ **Questions montrées en vidéo** (absentes de notre grammaire Vosk à 12
  intentions) : « qui est P6 en LMP2 », « qui est premier en GT3 », « est-ce que je
  reviens sur le P1 » (écart de rythme), « quand je rattrape le trafic » (« paquet de
  GT3 dans un tour »), « quand dois-je m'arrêter » (« jusqu'au tour 26, limité par le
  carburant »), température pneus **avec fenêtre** (« 75 à 105 »), répartition de
  freinage du setup.
- ✅ **Réglages** : PTT touche **ou bouton volant** (maintien/bascule), spotter
  à la demande/continu/off, prénom du pilote dit à la radio, gain micro auto, vitesse
  de voix ×1,0–×2,0, effet radio, « un point cinq » vs « un virgule cinq », chrono
  cible au millième ou arrondi, voix premium en ligne.
- ⚠️ **Vie privée (bêta)** : transcription par un prestataire européen **activée par
  défaut** pendant l'appui PTT, enregistrements vocaux envoyés « sous pseudonyme »
  (coché chez l'utilisateur), données de course anonymes remontées. Le « 100 % local »
  du site ne tient pas en bêta → argument pour notre STT Vosk hors ligne.
- ✅ **Anti-radotage** (docstrings) : drapeau bleu oublié 25 tours après annonce
  (24 h de Spa : 117 annonces, dont 19 fois la même phrase) ; meilleur tour
  ré-annoncé seulement si gain ≥ 0,5 s.
- ✅ **Carrière** : filtres jeu/période, victoires, podiums, position moyenne, places
  gagnées/course, « tu vas au bout » (61 %), 5 dernières vs 5 précédentes, rythme
  par circuit (7 dernières vs 7 d'avant), graphe grille→arrivée par course,
  répartition par circuit. Fiche saison PNG = 6 chiffres. Le testeur de la vidéo
  réclame un filtre en ligne/hors ligne (nos filtres Type l'ont déjà).
- 📋 **Nouvelles idées** : ~~⑬ programme d'entraînement **pré-rempli par l'historique**
  (références déjà connues cochées d'office, seules les manquantes demandées)~~ (retiré du
  plan, mainteneur, 2026-10-16)
  ⑭ un seul PTT + routage hybride (dictée → routeur local → LLM limité au choix
  d'intention → réponse `spotter.ts`) ⑮ élargir les intentions vocales (liste
  ci-dessus) ⑯ réglages de diction (vitesse, décimales, prénom).

**Complément 2 — ce qu'on reprend pour le coach LIVE** (demande utilisateur ; on
réécrit les mécanismes en TS, pas de copie de leur Python). Sources : docstrings
`cerveau/arbitre_proactif.py`, `ton.py`, `humanisation.py`, `trafic.py`, `vigie.py`,
`surveillances.py`, `episodes.py` + `cerveau/constantes.py` (~120 seuils calibrés).
- ✅ **Nos manques constatés dans `routes/Live.tsx`** : à la ligne, jusqu'à 3-4
  phrases séparées (dernier tour **à chaque tour** + meilleur secteur + secteur perdu
  + violet) ; drapeau bleu ré-annoncé à chaque bascule du drapeau (aucune mémoire par
  voiture) ; écart < 1 s binaire, sans vitesse de rapprochement ; secteur perdu jugé
  sur **un** tour (≥ 0,3 s). Aucune alerte batterie alors que `battery_charge` est lu.
- 📋 **Lot 1 — parler moins, mieux** : arbitre éditorial (une radio dominante par
  instant ; sécurité jamais arbitrée ; TTL → « périmé » rejeté ; aucun fait
  fabriqué) · « point de tour » unique dit dans le 1er quart du tour · arbitre de ton
  « pousse / gère » partagé (contraintes physiques gagnent, hystérésis 30 s) ·
  anti-radotage (meilleur tour redit si gain ≥ 0,5 s ; bleu oublié 25 tours par
  voiture ; secteur faible = perte moyenne ≥ 0,12 s sur 4 tours propres ; écart de
  rythme affirmé seulement si > 2σ du bruit et < 3 s).
- 📋 **Lot 2 — ingénieur de course** : rattrapage chiffré (moyenne 5 tours, « sur lui
  dans ~N tours ») · trafic anticipé (plus lentes dans 10 s devant, projection
  1-3 tours, paquet ≥ 4 ; plus rapide derrière : préavis 12 s puis 5 s) · fenêtre
  d'arrêt (« jusqu'au tour N », « ta fenêtre se ferme » ≤ 2 tours, BOX critique
  ≤ 1,5 tour, silence 2 tours après accusé / 5 après refus) · arrêts adverses +
  undercut (pneus neufs +1,3 s/tour, out-lap froid −1,8 s, perte au stand mesurée)
  · posture (15 % début = assure, 20 % fin = pousse, bagarre ≤ 3 s même classe,
  pneus < 25 % = ménage) · batterie (critique < 15 % réarmé à 35 %, déficit
  ≤ −8 %/tour, saturée ≥ 95 %) · pluie à venir (`.wet`) · vigie (voie des stands
  sans limiteur, briefing au tour de formation).
  carburant.* dont relais_allonge, chrono.plateau, position.nette, rival.arret_passe
  / rejoin / rythme, pneus.temperature, meteo.prévision…) · routage hybride sur un
  seul PTT · « préviens-moi quand… » (alertes conditionnelles posées à la voix) ·
  consignes du pilote prises en compte (« on vise 3 arrêts », « je reste dehors »).
- 📋 **Prochaine étape** : validation utilisateur ; recommandation = Lot 1 d'abord
  (le plus ressenti, contenu dans `Live.tsx` + `lib/voice.ts`, testable par rejeu).

### 2026-09-23 — Overlays en VR : étude et choix d'architecture (aucun code modifié)

**Demande** : des joueurs (dont l'utilisateur) veulent les overlays **dans le casque**.
Cibles imposées : **Pimax** (casque de test de l'utilisateur) **et Meta Quest**
(demandeur : Quest 3 + Virtual Desktop en OpenXR). « Compatible avec tout. »

- ✅ **Constat** : la fenêtre overlay actuelle (Tauri transparente, `overlay.rs`)
  n'apparaît jamais dans le casque — le runtime VR n'affiche que le rendu du jeu.
- ✅ **Comment LMU fait de la VR** : moteur OpenVR, mais Studio 397 **embarque
  OpenComposite** → hors SteamVR, tout passe par le runtime **OpenXR** du casque
  (Pimax Play, VDXR, Meta Link). SteamVR reste un cas à part.
- ✅ **Options étudiées** :
  - A. **Couche OpenXR maison** (DLL, texture D3D11 partagée, un quad par widget)
    + overlay SteamVR pour le reste → intégration idéale, mais ❌ **bloquée** :
    LMU a **Easy Anti-Cheat** depuis la 1.2 et le guide officiel proscrit les DLL
    injectées ; toute DLL chargée dans un jeu protégé doit être **signée**
    (certificat de signature de code, ~100–400 €/an) — le projet n'en a pas.
    Une couche implicite non signée casserait aussi *d'autres* jeux protégés.
  - B. **OpenKneeboard** (déjà signé, OpenXR **et** SteamVR) via ses **Web
    Dashboards** (page web par onglet, fond transparent CSS,
    `OpenKneeboard.SetPreferredPixelSize`) → **retenu**. Rien n'est injecté par
    l'app ; seule la couche d'OpenKneeboard entre dans le jeu.
- ⏳ **Validation anti-triche demandée par l'utilisateur avant tout code.** Web :
  pas de confirmation formelle pour OpenKneeboard + LMU en ligne ; indices
  favorables (OpenXR Toolkit, autre couche signée, fonctionne depuis la màj EAC du
  **Test sur le Pimax** : lancement par Steam (EAC actif) + onglet *Window capture*
  sur la fenêtre overlay → ☐ démarrage sans alerte EAC ☐ panneau visible dans le
  casque ☐ session **en ligne** de 15–20 min sans exclusion ; noter si lancement
  administrateur requis.
  fermé) — manuels publics LMU/ACC/iR DRIVE : **une fenêtre par widget** + option
  « VR MODE » qui passe le fond en **opaque** pour la *Window capture*
  d'OpenKneeboard (la capture gère mal la transparence) ; jeu en fenêtré exigé.
  Leur guide VR détaillé est sur Discord, non consulté. Notre choix **Web
  Dashboards** fait mieux : vraie transparence, taille auto, aucune fenêtre en
  plus côté app.
- 📋 **Prochaine étape** : résultat du test EAC. S'il passe → implémenter B :
  serveur HTTP/WebSocket local dans le backend Rust (widgets servis par URL,
  données `live-data` poussées en WebSocket), route front par widget sans
  dépendance à l'IPC Tauri, section « VR (OpenKneeboard) » dans `/overlays` avec
  les URL à copier + aide 4 langues + entrée changelog. S'il échoue → A est
  également compromis, revoir la stratégie.

### 2026-09-22 — Release v1.0.6

Bump complet suivant `RELEASE.md` §A.1/§A.2 (voie GitHub Actions, pas
`release.ps1`, pour éviter le double build local + CI).

- `version.json` : **les deux** numéros bumpés — `version` (build Tauri) et
  `latest_version` (lu par l'update-checker de l'ancienne V1 PHP sur
  `raw.githubusercontent.com`). Oublier le second fait silencieusement afficher
  « Application à jour » aux installations V1.
- Propagation par `cargo check` vers `package.json`, `tauri.conf.json` et
  `Cargo.toml`. ⚠️ Piège §A.1 rencontré en direct : **le premier `cargo check`
  ne suffit pas**. Cargo lit `Cargo.lock` avant que `build.rs` ne réécrive
  `Cargo.toml`, donc le lock est resté à 1.0.5 alors que les trois autres
  fichiers étaient déjà à 1.0.6. Un second `cargo check` aligne le lock. Sans
  lui, la CI, qui part d'un checkout propre, aurait produit un installeur
  numéroté 1.0.5 sous le tag `v1.0.6`, **sans la moindre erreur**.
- Changelog : entrée 1.0.6 passée en `dev: false`, date au 2026-09-22.
- Contrôles avant tag : `tsc -b` OK, lint 0 avertissement, 154 tests,
  `npm run build` OK, `cargo check` OK.

Contenu de la 1.0.6 : overlays multi-écrans (10e8ef4), US Track Pack 2 avec
tracés embarqués, rafraîchissement auto de /sessions et /records.

📋 Prochaine étape : surveiller le workflow (~25 min, cache Cargo froid à cause
du bump de `Cargo.toml` qui force la recompilation de DuckDB), puis ouvrir le
**brouillon** de release sur GitHub, rédiger les notes et publier. Tant qu'il
reste en brouillon, aucun client ne reçoit la mise à jour.

### 2026-09-22 — US Track Pack 2 + rafraîchissement auto des listes

Deux sujets, tous deux dans la 1.0.6 (`dev: true`).

**1. Support des deux circuits du US Track Pack 2**
- `public/data/circuits.json` : `Longbeach` et `Road Atlanta` ajoutés à
  `circuits` (drapeaux + dossiers de setups en découlent ; le drapeau Long Beach
  était déjà venu en f3d5b9d).
- `src/lib/ohne_speed.ts` : entrées `TRACK_MAP` `Grand Prix of Long Beach` →
  `Long Beach` et `Michelin Raceway Road Atlanta` → `Road Atlanta`. Les clés de
  gauche sont le `TrackVenue` exact des XML. Tant que la feuille communautaire
  ne couvre pas ces circuits, aucun benchmark ne sort — même comportement que
  sans entrée, donc sans risque.
- **Tracés embarqués** (`src-tauri/src/data/tracks/*.json`, nouveau dossier) :
  `live.rs` expose `BUNDLED_TRACKS` via `include_str!` et `load_track` fusionne
  désormais deux sources — le tracé livré comme base, recouvert bucket par
  bucket par celui accumulé par l'utilisateur. Motif : le tracé s'apprend en
  roulant, donc la carte restait vide tant qu'un tour complet n'avait pas été
  bouclé. ⚠️ Ces JSON sont compilés dans le binaire : les oublier au commit
  casse la compilation.

**2. Sessions et Records ne se rafraîchissaient pas seuls**
Une session couru pendant que l'app tourne est bien indexée au retour du focus
(le Dashboard se mettait à jour), mais `/sessions` et `/records` gardaient
l'affichage précédent jusqu'à un changement de filtre — l'utilisateur croyait la
session oubliée. Nouveau compteur `dataVersion` dans `stores/app.ts`, incrémenté
par `runSetup`, `syncIndex`, la sync au retour de focus (seulement si
`added+updated+removed > 0`) et `reindexAll`. Les deux pages l'ajoutent aux
dépendances de leur chargement.

Correctif d'intégration au commit : dans `Sessions.tsx`, `dataVersion` était
déclaré en dépendance du `useCallback load`, qui ne l'utilise pas → avertissement
`react-hooks/exhaustive-deps`. Déplacé sur le `useEffect` qui appelle `load`,
comportement identique et lint de nouveau à 0 avertissement.

Tout vert : `tsc -b` OK, lint 0 avertissement, `cargo check` OK, 154 tests.

📋 Prochaine étape : le corpus d'enregistrement du lot 4 reste à produire (cf.
entrée du 2026-09-05, étape 2/3) — rouler à Spa avec blocages et patinages
volontaires, puis enchaîner un relais et un passage essais → qualif.

### 2026-09-20 — Overlays multi-écrans (demande utilisateur)

**Demande** : pouvoir déposer un overlay sur un second écran — « je n'ai que la
possibilité sur l'écran principal ». Cas courant en simracing.

- ✅ **Cause** : une seule fenêtre overlay, dimensionnée sur `primary_monitor()`.
  Les widgets étant positionnés en px **à l'intérieur** de cette fenêtre, ils ne
  pouvaient pas en sortir. Ce n'était pas un bug mais une limite de conception.
- ✅ **`overlay.rs`** : `virtual_desktop_bounds()` — la fenêtre couvre l'englobant
  de **tous** les moniteurs. Nouvelle commande `get_overlay_origin` renvoyant, en
  px CSS, l'origine + la taille de l'écran principal et le rectangle de chaque
  écran.
- ✅ **Compatibilité des dispositions** : les positions restent enregistrées
  **relatives à l'écran principal** (aucune migration) ; le front décale le
  calque de widgets de l'origine. Un widget posé sur un écran à gauche prend donc
  un x négatif — d'où la levée du `Math.max(0, …)` au drag, et la mention ajoutée
  au libellé `overlays.positionHint` (4 langues).
- ✅ **Deux défauts trouvés au test réel, corrigés** :
  1. l'encart « Mode Édition » était centré sur la **fenêtre**, donc au milieu du
     bureau virtuel → recentré sur l'écran principal (`w`/`h` renvoyés par la
     commande, repli sur le centre de la fenêtre) ;
  2. le voile d'édition ne se peignait pas au-delà du premier écran : un seul
     calque plein cadre de **10240 px** dépasse la limite de texture du
     compositeur (~8192) → un voile **par écran**, chacun de taille raisonnable.
- ✅ **Vérifié dans l'app** sur un bureau à 3 écrans (5120 + 2560 + 2560 = 10240) :
  fenêtre à (0,0) en 10240×1440 (mesurée au Win32), widgets déplaçables sur
  chaque écran, voile présent sur chacun, encart centré sur le principal.
- ⚠️ **Piste écartée** : borner la fenêtre via `GetSystemMetrics(SM_*VIRTUALSCREEN)`,
  sur l'hypothèse d'un moniteur fantôme. Windows renvoie la même valeur (10240) —
  le 3ᵉ écran est bien actif, simplement éteint. Code retiré.
- ✅ **Écran indiqué sur la carte** : `get_overlay_screens` (indépendante de la
  fenêtre overlay, donc disponible overlay fermé) renvoie chaque écran en px CSS
  **relatifs à l'écran principal** — même repère que les positions enregistrées,
  donc comparable directement. La carte affiche « Actif · Écran 3 ».
  - Le numéro vient du **nom système** `\\.\DISPLAYn`, jamais d'un index calculé :
    les numéros Windows ne sont ni contigus ni ordonnés par position (relevé sur
    le poste : écrans 1, 3 et 4 connectés, le 2 absent). Un index maison
    afficherait un numéro que l'utilisateur ne reconnaîtrait pas.
  - Rien n'est affiché en mono-écran (aucune information à apporter), ni quand le
    nom n'a pas livré de numéro — mieux vaut rien qu'un numéro faux.
  - **Nom commercial écarté** : récupérable (WMI/EDID → « DELL G3223D ») mais
    coûteux à rattacher au bon `DISPLAYn`, et inutile ici où les trois écrans
    portent le même nom.
- ✅ **Changement de disposition en cours de route** — c'est le vrai piège, et il
  est sérieux : en mode Édition la fenêtre capture la souris sur tous les écrans,
  donc un bouton « Terminer » tombé hors champ laissait l'utilisateur **coincé**.
  Trois filets :
  1. `refresh_overlay_bounds` + surveillance de la liste des écrans côté fenêtre
     overlay (comparaison toutes les 4 s — rien dans Tauri ne notifie un
     changement d'écrans) → la fenêtre est recalée sur le nouveau bureau virtuel ;
  2. **sauvetage** des widgets hors de tout écran actif → retour à leur position
     par défaut sur l'écran principal. Ne touche que l'invisible ;
  3. **Échap** quitte le mode Édition quoi qu'il arrive.
- ✅ **Vérifié dans l'app** : étiquette « Actif · Écran 1 », sauvetage effectif
  (widget Delta perdu après réarrangement des écrans, revenu sur le principal),
  Échap confirmé par l'utilisateur.
- 📋 **Prochaine étape** : la surveillance est un sondage à 4 s faute d'event
  Tauri ; passer sur `WM_DISPLAYCHANGE` si le besoin de réactivité se fait sentir.

### 2026-09-19 — Menus déroulants : abandon du `<select>` natif (retour utilisateur)

**Signalement** : sur la page Références, les menus « Tous les circuits / Toutes
les catégories / … » n'affichaient **aucune liste** : seul un cadre orange
(`focus:ring-ring`, `--color-ring: #D93B00`) apparaissait autour du champ.

- ✅ **Cause retenue** : la liste d'un `<select>` **natif** est une **fenêtre
  système** dessinée hors du webview. Sous WebView2, elle peut s'ouvrir hors
  écran (multi-écrans à DPI différents — cas courant en simracing) ou sans
  texte lisible. Le champ, lui, prend bien le focus → le cadre orange. Le
  symptôme est donc **environnemental** : non reproductible ici, mais le
  correctif supprime la dépendance à cette fenêtre système.
- ✅ **`components/ui/select.tsx` (nouveau)** : menu déroulant rendu **dans le
  DOM** (Radix `@radix-ui/react-select`, déjà en dépendance mais jamais utilisé
  jusqu'ici), API proche du natif (`value` / `onValueChange` + `options`).
  La valeur vide `""` de nos filtres « Tous / Toutes » est interdite par Radix
  → transposée sur une sentinelle interne `__all__`.
- ✅ **Migration complète : plus aucun `<select>` natif dans `src/`** (26
  occurrences, 14 fichiers). Le symptôme étant environnemental, il touchait
  toutes les pages, pas seulement Références.
  - `References` (4 filtres) — au changement de catégorie, le circuit choisi
    est relâché s'il n'existe pas dans la nouvelle (sinon filtre invisible).
  - `FilterField` : API passée de `children` (`<option>`) à `options` →
    **18 appels** réécrits dans `Dashboard`, `Sessions`, `Telemetry`. Le
    conteneur redevient un `<div>` (un `<label>` autour d'un déclencheur Radix
    renvoie un second clic qui referme le menu aussitôt).
  - `Records` (2), `ui/pagination` (1), `NewSetupDialog` (3, dont un
    `<optgroup>`), `AiModelPicker` (1 — l'option vide désactivée devient le
    `placeholder` du déclencheur), `AiProvidersPanel` (1),
    `VoiceCoachConfig` (1), `ConfigV2` (6), `Overlays` (2), `SessionDetail`
    (2, dont options désactivées), `SetupDetail` (1), `Setups` (2, dont un
    `<optgroup>`), `TelemetryView` (3).
- ✅ **`ui/select.tsx` étendu** : groupes (`<optgroup>`), options désactivées,
  clés d'items indexées (deux pilotes homonymes possibles), panneau en `z-80`
  (au-dessus des modales `z-50`, toasts `z-60`, confirm `z-70`).
- ✅ **`index.css`** : les règles `select`/`option`/`optgroup` (couleurs des
  popups natives) sont supprimées — sans cible, et de toute façon impuissantes
  face à une popup système hors écran.
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, `vite build` ✅. Vérifié en vrai dans
  le navigateur (dev server) sur Références (ouverture, sélection, filtrage,
  clair **et** sombre, liste longue scrollable), les filtres Sessions et le
  sélecteur de pagination. Changelog 1.0.5 (`fixed` en avant, 4 langues) ✅.
- ✅ **Vérifié dans l'app Tauri** (`tauri dev`, données réelles, dossier de jeu
  lu depuis la config existante) : Références (le filtre signalé), Setups
  (groupes par classe + modale « Nouveau setup », dont le panneau passe bien
  au-dessus), Config (fuseau horaire, modèle IA), `FilterField` (Télémétrie :
  sélection → tableau filtré), vue Télémétrie (tour + comparaison).

**Lot 2 — les deux dernières fenêtres système (même jour)**

- ✅ **`ui/use-anchored-panel.ts`** (nouveau) : panneau flottant ancré, position
  `fixed` calculée depuis le rectangle du déclencheur (jamais rogné par un
  parent en `overflow`), fermeture sur clic extérieur / Échap, suivi au
  défilement. Mutualisé par les deux composants ci-dessous.
- ✅ **`ui/combobox.tsx`** (nouveau) → remplace `<input list>` + `<datalist>`
  dans `AiModelPicker`. La liste de suggestions d'un `<datalist>` est dessinée
  dans une fenêtre système, comme la popup d'un `<select>`. Filtrage par
  sous-chaîne, navigation clavier, valeur libre conservée. Le prop `listId`
  (devenu mort) est retiré de `AiModelPicker`, `VoiceCoachConfig` et des 2
  appels dans `ConfigV2`.
- ✅ **`ui/color-picker.tsx`** (nouveau) → remplace `<input type="color">` dans
  `Overlays`. Carré saturation/luminosité, barre de teinte, saisie hexa,
  12 préréglages. Contrat identique (`#rrggbb`).
- ✅ **Trois bugs trouvés au test réel, corrigés** :
  1. la saisie hexa se réécrivait sous les doigts (« #22D3EE » était capturé
     dès « #22D » par la forme courte à 3 chiffres) → forme courte développée
     seulement à la sortie du champ ;
  2. les curseurs tressautaient sur nos propres émissions (aller-retour
     HSV → hexa → HSV non exact) → garde `emitted` ;
  3. **le panneau se refermait aussitôt ouvert** : fermer au défilement était
     trop large — un champ qui prend le focus provoque lui-même un défilement
     (mise à l'écran par le navigateur) → on suit le déclencheur au lieu de
     fermer, et on ne ferme que s'il quitte l'écran.
- ✅ **Vérifié dans l'app Tauri** : préréglages, carré S/V, barre de teinte et
  saisie hexa du sélecteur de couleur ; ouverture, filtrage (« 3.6 » → 1 seul
  modèle) et sélection à la souris du combobox. Réglages de l'utilisateur
  remis à l'identique après test (couleur d'accent Delta, modèle IA).
- 📋 **Prochaine étape** : publier la 1.0.5 ; demander au reporter sa config
  écrans **et** si le bouton « parcourir » d'un dossier a déjà échoué — si oui,
  le problème est plus large que les popups de `<select>` (`plugin-dialog`).

### 2026-09-10 — Onboarding contournable (entrer sans le jeu)

L'écran de bienvenue était un **mur** : `App.tsx` rendait `<Onboarding />` à la
place de toutes les routes tant que `isConfigured` était faux, sans issue. Sur
une machine sans Le Mans Ultimate (démo, poste de dev, curieux qui découvre
l'outil), l'application était donc inaccessible.

- `stores/app.ts` : `onboardingSkipped` + `skipOnboarding()` / `resumeOnboarding()`.
  État **volontairement non persisté** (pas de `config.set`) : c'est ce qui
  garantit le retour de l'assistant au prochain lancement tant que
  `results_dir` est vide. `runSetup` le remet à `false`.
- `Onboarding.tsx` : bouton « Continuer sans le jeu » sous la carte, visible aux
  étapes `idle` / `error` / `manual` (pas pendant une détection ou une
  indexation en cours).
- `SetupReminderBanner.tsx` (nouveau) : bannière affichée quand
  `!isConfigured && onboardingSkipped`, bouton « Configurer » → `resumeOnboarding()`
  (retour à l'assistant, pas à la page Config : c'est le même parcours).
- i18n ×4 (`onboarding.skip/skipHint/notConfigured/configureNow`) + changelog 1.0.5.

L'app en mode « passé » lit un store vide (`bestLaps: []`, `dashboardStats: null`)
— les pages affichent leurs états vides existants, aucune requête ne part.

📋 **Prochaine étape** : vérifier à l'usage qu'aucune page ne suppose
`playerName` non vide (Profil, Records) dans ce mode.

### 2026-09-05 — Lot 4 (étape 1/3) : outillage d'enregistrement de corpus

Le harnais §14 disposait déjà de `FrameRecorder` (sérialisation JSONL) et de
`replayEngine`, mais **`FrameRecorder` n'était branché nulle part** : aucun
bouton, aucune écriture disque, donc aucune donnée réelle jamais capturée. Les
154 tests tournent tous sur `synth.ts` (3 virages à 550 m, freinage en créneau,
volant constant, aucune chicane) : ils valident le code, pas les **seuils**.

Étape 1 livrée — l'outillage :
- `commands/coach.rs` : `coach_save_corpus(name, content)` écrit dans
  `app_data_dir/corpus/<nom>-<horodatage>.jsonl` et renvoie le chemin. Le nom
  vient de l'UI : caractères non alphanumériques remplacés, extension imposée →
  aucune saisie ne peut écrire hors du dossier. Enregistré dans `lib.rs`.
- `api.ts` : `coachRef.saveCorpus`.
- `src/lib/coach/recorder.ts` (nouveau) : s'abonne au flux **brut** `live-data`,
  normalise via `frameFromLive` (donc exactement ce que voit le moteur) et
  accumule des lignes JSON déjà sérialisées. Arrondi à 4 décimales via le
  `replacer` de `JSON.stringify` (≈ 2× plus petit, sans perte utile). Plafond
  `MAX_FRAMES = 150 000` (~2 h à 20 Hz). Volontairement **hors du service
  coach** : enregistrer ne change rien au comportement du coach.
- `ConfigV2.tsx` : bloc « Enregistrer une session (diagnostic) » dans la section
  Coach, sous l'import de ghost. Compteur de trames sondé à 1 Hz. i18n ×4.

**Décision : l'outil reste dans le build de production**, pas derrière un flag
dev. Motif : il permet de demander à un utilisateur qui signale un comportement
anormal du coach d'enregistrer quelques tours et d'envoyer le fichier — une
trace exacte et rejouable, sur un combo circuit×voiture que le développeur ne
possède pas forcément. L'infobulle précise que le fichier contient les noms des
pilotes présents en session et qu'il faut l'anonymiser avant partage.

⏳ **Étape 2 (utilisateur)** : rouler et produire le corpus. Protocole demandé —
essais libres seul en piste à Spa (1ᵉʳ virage proche de la ligne → éprouve le
bouclage de la fenêtre calme du lot 1), avec 2-3 blocages de roue et 2-3
patinages volontaires (→ valide `slip_ratio` du lot 2, seule vraie inconnue
restante), puis une dizaine de tours sur les mêmes pneus sans repasser aux
stands (→ dérive de vitesse de passage), puis un passage essais → qualif sans
quitter la session (→ `maybeResetSession` du lot 1). Le **niveau du pilote est
sans importance** : un débutant exerce en plus le palier de seuils « beginner »,
jamais couvert, et produit les blocages/patinages qu'un pilote rapide ne fait pas.

⏳ **Étape 3** : charger le corpus dans le lanceur de tests et écrire les
assertions (nombre de virages détectés, stabilité des `corner_uid` entre tours,
taux d'ouverture de la fenêtre calme, éligibilité d'au moins un tour de réf,
`slip_ratio` non nul). Décider alors du stockage : quelques tours représentatifs
committés, ou corpus gardé local avec ces tests exécutés hors CI.

### 2026-09-05 — Lot 3 : fiabilité du transport IA

Les 5 constats MAJEURS « transport LLM » sont corrigés. Tout vert : lint 0
warning, `tsc -b` OK, `cargo check` OK, 154 tests, `npm run build` OK.

1. **UTF-8 coupé entre paquets** (`ai.rs`). `buf.push_str(&String::from_utf8_lossy(
   &bytes))` décodait **chaque chunk TCP isolément** : une séquence multi-octets
   (é, à, °, →, ·) à cheval sur deux paquets devenait deux `U+FFFD` au milieu
   d'une réponse française — et le TTS lisait le caractère de remplacement. Le
   tampon est désormais un `Vec<u8>` découpé sur `b'\n'` : on ne décode qu'une
   **ligne complète**, dont les bornes tombent forcément sur un caractère entier.
2. **Timeout global de 60 s** (`ai.rs`). `.timeout(60s)` couvre requête **et**
   lecture du corps : sur un flux, cela impose « toute la réponse en 60 s ». Une
   analyse complète (3 000 tokens + marge) sur un modèle de raisonnement était
   coupée en plein milieu. Nouveau `build_stream_client()` : `connect_timeout(15s)`
   + `read_timeout(90s)` (délai d'**inactivité**, réarmé à chaque paquet), aucun
   timeout total. `build_client()` garde ses 60 s pour le non-streaming.
3. **Réponse partielle jetée** (`coach.ts`, `AICoachPanel.tsx`). `converseStream`
   propageait l'erreur, et le `catch` du panneau faisait `setThread(nextThread)`
   → 80 % d'analyse lue à l'écran, déjà facturée, effacée. Désormais : si du
   texte est arrivé, on le **conserve** et on signale la troncature via le
   nouveau callback `onTruncated(reason)` → `coach.warnTruncated` (4 langues).
4. **Erreurs et fins anticipées avalées** (`types.ts` + 4 providers).
   `parseStreamChunk` renvoyait `string | null` : tout le reste était jeté en
   silence. Nouveau type `StreamChunk = {kind:"text"|"error"|"stop"}`.
   - Anthropic : événement `error` (529 overloaded en corps HTTP 200) et
     `message_delta.stop_reason === "max_tokens"`.
   - Google : `promptFeedback.blockReason` et `finishReason !== "STOP"`.
   - OpenAI-compat : objet `{error}` dans un corps 200 (OpenRouter, DeepSeek) et
     `finish_reason !== "stop"`.
   - Ollama : champ `error` et `done_reason !== "stop"`.
5. **Anthropic : budget de sortie et tour vide** (`anthropic.ts`,
   `AICoachPanel.tsx`). `max_tokens: maxTokens` brut alors que Google /
   OpenAI-compat / Ollama ajoutent tous `+1024` : avec 160 tokens (vocal) ou 400
   (analyse rapide), la réflexion adaptative consommait tout et la réponse
   revenait **vide**. Ajout de `THINKING_HEADROOM = 1024`. Enchaînement corrigé
   côté panneau : une réponse vide n'est plus empilée dans le fil (un tour
   assistant vide fait échouer l'API en 400, donc **toutes** les questions
   suivantes) et `buildBody` filtre en plus les tours vides par sécurité.
6. **Clé Gemini dans l'URL** (`google.ts`, `ai.rs`). La clé partait en
   `?key=…` ; `reqwest` joint l'URL complète à ses erreurs, et `ai.rs` formatait
   `{e}` tel quel → clé affichée à l'écran et dans toute capture de bug. Elle
   passe désormais par l'en-tête `x-goog-api-key`, et tous les messages d'erreur
   réseau passent par `net_err()` qui applique `e.without_url()`. Bonus :
   `truncate_body()` (500 caractères) évite qu'une page HTML de 502 remonte
   entière dans la bulle d'erreur.

📋 Prochaine étape : lot 4 — enregistrer un corpus JSONL réel (Le Mans, Spa) via
`testkit/record.ts` et le rejouer en CI, seul moyen de calibrer les seuils du
coach (aujourd'hui tous validés sur données de synthèse). Ensuite, refonte du
contexte post-course (σ par secteur, relais, dégradation, incidents pré-calculés
au lieu de 40 tours bruts) et pré-digestion des transcriptions vidéo.

### 2026-09-05 — Lot 2 du coach : justesse des conseils

Les 6 constats MAJEURS « le coach dit des choses fausses » sont corrigés.
Tout vert : lint 0 warning, `tsc -b` OK, `cargo check` OK, **154 tests** (contre
128), `npm run build` OK.

1. **Patinage / blocage mesurés au lieu d'être devinés** (`live.rs`, `api.ts`,
   `frame.ts`, `engine.ts`). Les proxys reposaient sur `gLong` : « plein gaz +
   faible accélération » = patinage, ce qui est l'état normal d'une Hypercar en
   virage rapide et à chaque upshift ; « frein fort + faible décélération » =
   blocage, si restrictif qu'il ne détectait presque rien. Nouveau champ
   `LiveWheel.slip_ratio` calculé côté Rust : `(long_patch_vel − long_ground_vel)
   / long_ground_vel`, borné ±1, 0 sous 1 m/s. Diviser par la vitesse sol
   **signée** rend le résultat indépendant de la convention de signe rF2 : `> 0`
   = patinage, `< 0` = blocage. `CoachFrame` porte `slipMin`/`slipMax` (extrêmes
   des 4 roues — le max positif capte la roue motrice sans savoir quel essieu
   l'est, ce qui varie avec l'hybride). Nouveaux seuils : blocage `slip ≤ −0,20`
   avec frein ≥ 20 % et v > 40 km/h ; patinage `slip ≥ +0,15` avec gaz ≥ 60 % et
   v > 30 km/h. Canal absent → 0 → **silence** (mieux qu'un faux positif).
2. **Lift & coast** (`stint.ts`, `service.ts`). Le déclencheur comparait le
   carburant au besoin **jusqu'à la fin de session** (`strat.fuelToAdd > 0.05`) :
   vrai dès le tour 1 de toute course à ravitaillement obligatoire → conseil en
   boucle pendant des heures. Nouvelle fonction pure `liftCoastShortfall(
   sessionLapsLeft, fuelLapsRemaining)` : `null` si le carburant suffit **ou** si
   le manque dépasse `LIFT_MAX_SHORTFALL_LAPS = 2` (hors de portée → il faut
   s'arrêter, pas lever le pied). `fuelAdvice` prend `shortfallLaps` à la place
   de `fuelShort`.
3. **Dérive `vmin`** (`stint.ts`). Médiane de 2 échantillons, seuil 2 km/h au
   niveau du bruit, trafic non filtré, base = les 2 premiers passages sur pneus
   froids (donc dérive négative → jamais d'alerte sur un vrai relais).
   Désormais : `WARMUP_PASSES = 2` ignorés, base = médiane des passages 3-5,
   fenêtre récente = 3, `MIN_SAMPLES = 8`, seuil 3 km/h ou 2,5 %, et rejet des
   passages avec `ctx.gapAheadEntry < 1,5 s`.
4. **Attribution des coupures de piste** (`risk.ts`, `service.ts`). `lastCorner`
   est posé au `corner-passed`, émis à `dist ≥ endDist` ; or la coupure survient
   sur le vibreur de sortie, **avant** la clôture → imputée au virage précédent.
   `recordTrackLimit` accepte un 3ᵉ argument `driving` (prioritaire), alimenté
   par `drivingCorner(dist)` qui renvoie `windows[nextWin]` si `dist` est dans sa
   fenêtre.
5. **Réf périmée bloquant toute nouvelle capture** (`service.ts`). Le garde-fou
   testait `ref.kind !== "stale"`, mais **rien n'appelle jamais `markStale`** :
   test mort. Après une mise à jour du jeu qui ralentit la voiture, plus aucun
   tour ne battait la réf → coach figé en mode « que d'habitude » à vie.
   `maybeCaptureRef` s'appuie maintenant sur `currentRefMode(frame) === "fresh"`,
   le verdict de fraîcheur réel (build, température, gomme). La frame est
   calculée avant le test.
6. **Historique de progression jeté** (`service.ts`). `flushSession` faisait
   `hist = createSessionHistory()` **avant** de tester `stats.length`, or
   `summarizeSession` exige 3 passages par virage. Avec des sorties de 2 tours
   entrecoupées de retours au garage, aucun virage n'atteignait le seuil et tout
   était jeté à chaque entrée aux stands → `corner_history` vide à vie, donc pas
   de progression, pas d'objectifs, pas de rappel, pas de cibles Drill. La remise
   à zéro n'a plus lieu que si le résumé a produit quelque chose.

Tests : `cm()` de `pure.suite.ts` fournit un `ctx` « piste libre » par défaut
(sinon les nouveaux filtres de trafic ne prouveraient rien). Nouvelles sections
`stint.liftCoastShortfall` et `risk.trackLimits.attribution` ; `stint.
recordStintCorner` couvre la chauffe, la dérive réelle et le trafic ;
`stint.fuel/outlap` migré sur `shortfallLaps`. `synth.ts` : `slipMin`/`slipMax` à 0.

📋 Prochaine étape : lot 3 — fiabilité du transport IA (accumulation en octets
pour l'UTF-8, délai d'inactivité par chunk au lieu du timeout global de 60 s qui
jette la réponse partielle, erreurs et `stop_reason` de flux relayés, marge
`max_tokens` Anthropic, clé Gemini en en-tête + `without_url()` sur les erreurs).

### 2026-09-05 — Chaîne de publication + lot 1 du coach (moment de parole)

Suite des correctifs critiques. Deux chantiers.

**A. Chaîne de publication (garde-fous CI)**
- Nouveau `.github/workflows/ci.yml` : lint + `tsc -b` + `npm test` sur chaque
  push/PR de `main`. Sur `ubuntu-latest` et **sans Rust** : `cargo` recompile
  DuckDB (`bundled`), ~25 min, inacceptable à chaque commit. Le coach est du TS
  pur (§14), donc indépendant de la plateforme. `concurrency` avec
  `cancel-in-progress` pour ne pas empiler les runs.
- `release.yml` : les **mêmes** contrôles sont ajoutés en steps **avant**
  `tauri-action`, juste après `npm ci`. Un tag poussé avec un test cassé
  produisait jusqu'ici un installeur signé et une release ; l'unique protection
  était la checklist manuelle de `RELEASE.md`. Placés en steps (et non en job
  séparé) pour réutiliser le `npm ci` et échouer avant les ~25 min de Rust.
  Ajout de `concurrency: release` (`cancel-in-progress: false`) : deux tags
  rapprochés ne se disputent plus le cache Cargo.
- `Profile.tsx` : import `Trophy` inutilisé retiré → **lint 0 warning**, le
  signal CI est propre.
- ⏳ **Reste à faire** (nécessite le réseau, non fait ici) : épingler les actions
  par SHA (`tauri-action@v0` est une majeure instable, et le job manipule
  `TAURI_SIGNING_PRIVATE_KEY`), figer un SHA-256 pour les binaires Piper/Vosk,
  `npm audit fix` (react-router en plage vulnérable).

**B. Lot 1 du coach — parler au bon moment (§1.1)**
- `voice.ts` : extraction de `isCalmWindow(frame, windows, nextWin, trackLengthM)`,
  exportée, et **bouclage de fin de tour**. Après la dernière fenêtre, `nextBrake`
  valait `Infinity` : la ligne droite des stands était « calme à l'infini » et un
  conseil lancé avant la ligne se terminait dans le freinage du virage 1 (La
  Source à Spa, T1 à Sebring/Bahreïn/Imola). On vise désormais
  `windows[0].brakeDist + longueurTour`. Longueur déduite de la réf dense
  (`n_points × step_m`) via `trackLengthFromRef()` ; 0 (inconnue) conserve
  l'ancien comportement, et le mode Découverte (aucune fenêtre) reste sans
  contrainte. `stepCoachVoice` prend un 5ᵉ paramètre optionnel.
- `service.ts` : **file d'attente des canaux secondaires** (`sideQueue`,
  `queueSide`/`drainSide`). Stint (dérive, lift & coast, out-lap), risque
  (limites de piste, cible de classe), verdict de Drill et rappel inter-sessions
  parlaient **immédiatement**, donc en pleine sortie de virage ou à l'instant de
  la coupure — en contradiction directe avec §1.1 et avec le retour #150
  (« silence en freinage »). Ils passent par la même fenêtre calme, un seul
  message par trame, jamais sur la trame où un diagnostic est prononcé.
  Péremption à 20 s (plus permissive que les 8 s d'un diagnostic ancré sur un
  passage), file plafonnée à 3. Vidée aux 4 resets (combo, session, start, stop).
  `maybeEmitRecall` prend désormais `elapsed`.
- Tests : nouvelle section `voice.calmWindow` dans `coach.suite.ts` (7
  assertions) — premier test de `voice.ts`, qui n'était pas couvert du tout.
  **128 tests** (contre 121).

Tout vert : lint 0 warning, `tsc -b` OK, `cargo check` OK, 128/128 tests,
`npm run build` OK.

📋 Prochaine étape : lot 2 du coach (justesse des conseils) — lift & coast borné
au relais courant et non à la fin de session, dérive `vmin` (ignorer les 2
premiers tours, exclure `gapAheadEntry < 1,5 s`, fenêtre ≥ 3 passages), coupures
attribuées à `windows[nextWin]` plutôt qu'au virage précédent, proxies
patinage/blocage remplacés par un vrai glissement de roue
(`lat_patch_vel`/`long_patch_vel`/`rotation` sont déjà exposés).

### 2026-09-05 — Correction des 6 points CRITIQUES de l'audit

Suite de l'entrée d'audit ci-dessous. Les 6 constats CRITIQUES sont corrigés.
Tout vert : `tsc -b` OK, `cargo check` OK, eslint 0 erreur (1 warning préexistant
`Trophy` dans Profile.tsx), 121/121 tests coach, `npm run build` OK.

1. **Purge « joueur » destructrice** (`indexer.rs`) — garde-fou : si `results` ne
   contient aucune ligne `is_player = 1`, la purge est **refusée** avec un message
   nommant le `player_name` configuré (le problème est le nom, pas les fichiers).
   La suppression physique passe **après** `tx.commit()` et utilise le `file_path`
   stocké (plus de reconstruction depuis `results_dir`, qui pouvait viser un
   homonyme d'un autre dossier). Compteur de fichiers réellement supprimés loggué.
2. **Panique → abort sur télémétrie vide** (`telemetry.rs:655`) — garde
   `!ld.data[0].is_empty()` : un canal `Lap Dist` déclaré mais vide retombe sur
   `Vec::new()` au lieu de `clamp(0, -1)`.
3. **Coach muet seul en piste** (`frame.ts`) — `gapOrFree()` : tout écart `≤ 0`
   (piste libre **ou** `LMU_Data` illisible) vaut désormais `NO_CAR_GAP_S = 999`.
   Débloque l'éligibilité réf (§3.2, `> 2 s`) et l'inhibiteur trafic (`< 1,5 s`).
4. **Coach éteint au changement de session** (`engine.ts` + `service.ts`) —
   nouvel export `resetCoachSession(state, frame)` (réaligne `lapNum`, vide le
   tour courant, remet `validLaps` à 0 ; conserve réf/fenêtres/apex). Le moteur
   traite un `lapNum` **décroissant** comme un reset (au lieu de figer le
   compteur), et le service détecte le changement via `maybeResetSession()`
   (`sessionNum` différent **ou** recul de `lapNum`) : flush de session + reset
   de `voice`/`shortRef`/`predict`/`drillPredict`/`stint`/`risk`/`hist`/
   `recentDiags`/`sessionBestSaved`/`recallDone`. `diag` (σ) et le niveau pilote
   sont conservés (propriétés du combo). Nouveau `lastSessionNum`.
5. **Thread live jamais arrêté** (`live.rs`, `lib.rs`, `useOverlayData.ts`,
   `Live.tsx`) — `LIVE_CONSUMERS` passe d'un `AtomicUsize` à une **map par
   fenêtre** ; `release_window(label)` appelé sur `WindowEvent::Destroyed` purge
   d'un coup les souscriptions d'une fenêtre morte (l'overlay est détruit sans
   cleanup React). Ajout de `LIVE_GEN` : un thread de génération périmée s'arrête
   seul et n'écrase plus le drapeau d'un thread plus récent (course stop→start).
   Côté front, `stopPolling()` est appelé au démontage, gardé par un booléen
   `polling` pour ne jamais décrémenter un compteur non incrémenté ; le listener
   `live-data` de Live.tsx est désabonné même si le démontage précède la
   résolution de `listen()`.
6. **Corruption de setups `.svm`** (`setups.rs`, `Setups.tsx`, `SetupDetail.tsx`) —
   `write_svm_atomic()` (fichier temporaire + `sync_all` + copie `.bak` +
   `rename`) pour `update_setup`/`set_setup_notes` (avec `.bak`) et `export_setup` (sans `.bak`) ;
   `write_svm_new()` (`create_new`) pour `create_setup`/`duplicate_setup` → plus
   d'écrasement silencieux. `load_svm_from_disk()` : les écritures repartent du
   **fichier réel** et non du `content_json` (instantané du dernier scan) — une
   note n'efface plus les réglages faits en jeu. `sanitize_component()` sur
   `circuit`/`name`/`new_name` (refus de `/ \ : * ? " < > |`, `..`, noms réservés
   Windows, point/espace final) + vérification canonique que le dossier reste
   sous `Settings`. `export_setup` refuse un chemin relatif ; les deux boutons
   Exporter passent par `save()` de `plugin-dialog` (`dialog:default` couvre déjà
   `allow-save`).

Changelog utilisateur : entrée **1.0.5** (`dev: true`, `localized: true`, 4 langues)
dans `src/lib/changelog.ts`, 7 items `fixed` dont 2 `featured` (purge, setups).

📋 Prochaine étape : lot MAJEUR du coach (fenêtre calme incluant le T1 du tour
suivant, canaux stint/drill/risk/rappel passant par la fenêtre calme, lift & coast
borné au relais, proxies patinage/blocage sur vrai glissement de roue), puis le
transport LLM (UTF-8 par octets, délai d'inactivité au lieu du timeout global de
60 s, erreurs de flux relayées, marge Anthropic).

### 2026-09-05 — Audit complet de l'application (lecture seule, aucun code modifié)

Audit en 5 axes (IA/LLM, coach live, backend Rust, frontend React, build/CI + setups) + lecture directe du moteur de coaching. État de départ : lint 0 erreur (1 warning), `tsc -b` OK, `cargo check` OK, 121 tests verts.

**CRITIQUE (à corriger avant toute release)** :
- `indexer.rs` `purge_empty_sessions("player")` : si aucun XML ne matche `player_name` (pseudo changé, espace), la purge sélectionne **tous** les fichiers et les supprime du disque avant le commit → perte totale de l'historique. Garde-fou « 0 session joueur → refus » + suppression après commit.
- `telemetry.rs:655` : `clamp(0, n-1)` avec `n = 0` (table `Lap Dist` vide) → panique → abort de l'app (`panic = "abort"`).
- Coach : `gap_ahead = 0` (seul en piste / `LMU_Data` illisible) est lu comme « 0 s d'écart » → tour jamais éligible réf → coach muet en Découverte à vie (`frame.ts`/`engine.ts`). Traiter `≤ 0` comme infini.
- Coach : redémarrage/changement de session (`total_laps` repart à 0) non géré → plus de `lap-completed`, cooldowns négatifs, coach éteint (`engine.ts:562-571`, `service.ts`).
- Overlay : `useOverlayData` ne fait jamais `stopPolling()` → thread live 20 Hz + `app.emit` vers toutes les fenêtres jusqu'à fermeture de l'app (candidat n°1 aux saccades 1.0.1).
- Setups : écriture `.svm` non atomique, depuis le `content_json` en base (périmé si le jeu a réécrit le fichier), traversal sur `circuit`/`name`, export vers le cwd.

**MAJEUR (coach)** : fenêtre calme ignore le T1 du tour suivant ; stint/drill/risk/rappel parlent hors fenêtre calme ; escalade Course répétée tous les 2 tours ; « lift & coast » faux positif dès le T1 en course à arrêts ; dérive vmin fragile (2 échantillons, trafic non exclu) ; coupures attribuées au virage précédent ; `markStale` jamais appelé ; ghost `.ld` multi-tours ; proxy patinage (gaz ≥ 85 % et gLong < 0,12 g) déclenche en virage rapide/upshift ; fenêtres `brakeDist−150 m` chevauchent le virage précédent (chicanes) ; `flushSession` jette les passages < 3 par virage ; double abonnement start/stop.
**MAJEUR (LLM)** : UTF-8 coupé entre chunks (`ai.rs:289`) ; timeout global 60 s tue l'analyse complète et le partiel est jeté ; erreurs in-stream ignorées ; Anthropic sans marge thinking + tour vide persisté ; clé Gemini dans l'URL → messages d'erreur ; contexte post-course = 40 tours bruts (pas de σ/secteur, relais, incidents) ; transcriptions ASR 2-4 k tokens injectées à chaque question ; aucun suivi de coût/usage ; pas d'annulation backend.
**MAJEUR (autres)** : commandes Tauri synchrones (Piper, Vosk, DuckDB, indexation) sur le thread principal ; offsets `LMU_Data` sans garde-fou de version ; CSP nulle + proxy IA vers URL libre ; Live 20 Hz sans memo ; overlay highFps setState par rAF ; deep-links Sessions perdent `car`/`course` ; `mapTrackName` layoutMap mort ; relation de classe rival jamais calculée ; delta live sur `lap_dist` (5 Hz) ; CI sans lint/tests ; binaires Piper/Vosk sans hash ; react-router vulnérable.

📋 Prochaine étape : traiter les 6 CRITIQUES (≈ 1 jour), puis le lot coach (session/fenêtre calme/proxies/L&C), puis transport LLM (UTF-8, timeout, erreurs). Enregistrer un corpus JSONL réel (Le Mans, Spa) pour calibrer les seuils et tester `voice.ts`.

### 2026-09-01 — Retour utilisateur : page Records → « Minified React error #185 »

Un utilisateur signale un crash (écran blanc + `Minified React error #185`) en cliquant l'icône **Records** d'une ligne de session (à côté de Détails) → `/records?track=…&course=…&class=…&car=…`.

- ✅ **Cause : sélecteur zustand renvoyant un objet littéral.** `routes/Records.tsx` lisait le filtre de version global via `useAppStore((s) => ({ selectedVersion, setSelectedVersion, versionExact, setVersionExact, gameVersions }))`. Depuis **zustand v5** (5.0.13 ici), le hook s'appuie directement sur `useSyncExternalStore` **sans comparateur d'égalité par défaut** : un objet littéral crée une nouvelle référence à chaque rendu, React croit le store modifié et re-rend en boucle → `#185 Maximum update depth exceeded`. En dev le symptôme est masqué par l'avertissement « The result of getSnapshot should be cached » ; en build minifié c'est l'écran blanc.
- ✅ **Correctif** : sélecteurs atomiques (`useAppStore((s) => s.selectedVersion)`, etc.), l'idiome déjà utilisé partout ailleurs dans le projet. `Records.tsx` était **le seul** fichier avec le sélecteur-objet (vérifié par grep) — pas d'autre page exposée.
- ✅ Le crash touchait **toute** la page Records, quel que soit le chemin d'accès (icône Sessions ou Dashboard), depuis le passage à zustand v5.
- ✅ `tsc` propre. Changelog utilisateur : entrée **1.0.4** (`dev: true`, 4 langues).
- 📋 **Prochaine étape** : ajouter une règle ESLint (ou une note MAINTENANCE.md) interdisant les sélecteurs zustand renvoyant un objet/tableau littéral, pour que la régression ne puisse pas revenir ailleurs.

### 2026-08-22 — Retour utilisateur : Gemini 2.5 en erreur, « ajouter Gemini 3.6 »

Un utilisateur signale que le coach ne marche plus avec Gemini 2.5 et demande d'« ajouter » Gemini 3.6. Diagnostic : **rien à ajouter**, le champ Modèle est déjà libre depuis la 1.0.0 (`AiModelPicker`, mode SAISIE par défaut + lien `docsUrl` vers la liste officielle du fournisseur) — l'app ne bride aucun identifiant. Le vrai problème est en aval.

- ✅ **Cause réelle : Google retire les `gemini-2.5-*`.** Depuis juillet 2026, l'API renvoie `404 — This model is no longer available to new users` pour toute clé créée récemment (arrêt complet annoncé au 16/10/2026). Le coach affichait le JSON brut du fournisseur : illisible, et rien n'indiquait qu'il fallait changer de modèle.
- ✅ **`friendlyError` : cas 404 + libellés explicites** (`no longer available`, `not found for API version`, `model … not found`) → nouvelle clé `coach.errModel` (×4 langues) qui renvoie vers Configuration → Coach IA → Modèle et le lien « Voir la liste des modèles ».
- ✅ **Repli statique Google réactualisé** : `gemini-3.7-flash` / `gemini-3.6-flash` / `gemini-3.5-flash-lite`. Ce repli ne sert que sans clé ou hors ligne (avec clé, `/models` fait foi), mais il amorçait le champ sur un modèle mort.
- ✅ **Réponses Gemini vides.** Chez Gemini les tokens de raisonnement sont **décomptés de `maxOutputTokens`** : avec nos budgets courts (160 vocal, 400 analyse rapide, 600 question libre), un modèle de la génération 3 peut tout consommer en réflexion et renvoyer un texte vide — symptôme déjà entrevu (cf. commentaire de `testConnection`). `google.ts` ajoute désormais une marge de 1024 tokens au plafond. Choix d'une marge plutôt que de `thinkingConfig` : `thinkingBudget` (2.5) et `thinkingLevel` (3.x) ne s'appliquent pas aux mêmes générations, un champ inadapté fait échouer la requête en 400 — la marge, elle, est valable partout.
- ✅ **Le champ Modèle ne dit pas qu'il est libre.** Deuxième moitié du retour : la valeur enregistrée (`gemini-2.5-flash`, choisie il y a des mois) reste affichée telle quelle, sans placeholder visible ni indication qu'on peut la remplacer. `AiModelPicker` affiche maintenant, sous le champ, une note permanente `config.aiModelHint` — « Champ libre — exemple : `gemini-3.7-flash` » — dont l'exemple est tiré de `fallbackModels[0]` du fournisseur : jamais périmé tant que le repli est tenu à jour, et absent chez Ollama dont les tags sont locaux (repli `aiModelHintPlain`, idem pour le placeholder).
- ✅ **Champ Modèle : liste d'abord, saisie en secours** (design final après deux allers-retours dans la session : « brouillon » → champ libre seul → retour de la liste demandé, capture harness à l'appui). Ce qui a changé entre-temps et rend la liste pertinente : avec les clés par fournisseur, le sondage `/models` est fiable — le menu montre la **liste vivante** du fournisseur, pas un repli figé. « Saisir manuellement… » reste en dernière option (modèle trop récent) ; saisie seule quand le sondage est vide (hors ligne, custom muet). Un id hors liste est affiché tel quel, jamais écrasé (règle du 08/08).
- ✅ **Changement de fournisseur → modèle remis à zéro** (`setAIProvider`) puis ré-amorcé par le sondage. Découvert au test Ollama du mainteneur : le champ gardait `gemini-2.5-flash` avec Ollama actif — combinaison qui ne pouvait qu'échouer.
- ✅ **Bouton « Tester l'IA »** (demande du mainteneur : « quelque chose de sympa ») à côté du test de connexion : envoie au modèle les stats réelles (nom du pilote, dernière course via `get_sessions_list` filtré `Race` trié `Date` — ⚠️ pas `timestamp`, colonnes V1 —, voiture/circuit favoris du Dashboard, carrière) et affiche un message radio 2-3 phrases dans la langue de l'UI. La réponse est affichée ET lue par `announce()` (même chaîne radio/TTS que les annonces en course, priorité `normal`). Valide la chaîne complète clé→modèle→données→langue→TTS, là où « Tester » ne valide que l'appel. Sans données en base : message dédié `aiTestFunNoData` (×4).
- ✅ **Circuits US Track Pass intégrés au coaching** (demande mainteneur « 4 circuits américains »). Réalité vérifiée (recherche web) : le Pack 1 (28/07, V1.4) n'apporte QUE **Daytona + Laguna Seca** ; packs 2/3 (sept./déc., Watkins Glen + Indianapolis pressentis) pas encore sortis — COTA/Sebring/Road Atlanta étaient déjà couverts.
  - **Guides vidéo** ajoutés (4 combos, vérifiés via oEmbed YouTube) : Daytona Hypercar (GO Setups), Daytona LMGT3 + Laguna Hypercar + Laguna LMGT3 (HYMO Academy). Unleashed Drivers n'a pas couvert ces circuits → nouveau champ `channel?` sur `VideoGuide` (absent = Unleashed, entrées historiques) et source dynamique dans `buildVideoGuideText`. Crédits mis à jour : page Crédits (2 entrées) + `coach.sources` ×4.
  - Pas de transcriptions ASR pour ces vidéos (tenté via youtube-transcript-api : sous-titres vides, vidéos sans commentaire).
- ✅ **TTS : temps au tour, 2e retour** : « 2:26.707 » → « 2 26 707 » était lu « vingt-six mille sept cent sept » (séparateur de milliers). Virgules entre les blocs : « 2, 26, 707 ».
- ✅ **Lecture d'analyse : pause après les titres.** `stripMarkdown` retirait `###`/`**gras**` sans ponctuation → « Point fort principal » s'enchaînait avec le paragraphe. Les lignes-titres se terminent désormais par un point (`punctuateTitle`), ce qui fait marquer la pause au TTS.
- ✅ **TTS : normalisation phonétique du jargon course** (déclencheur : « P13 » prononcé « pétré »). `normalizeForTts(text, lang)` dans `speak()` ET `announce()` (chemins distincts) : « P13 »/« T4 » → espacés ; temps `m:ss.mmm` → convention radio « une 42 881 » (retour mainteneur : pas de « minute »/« virgule » ; « une » au féminin en FR, chiffre brut ailleurs ; minute à 1 chiffre pour ne pas toucher une heure « 14:30 ») ; écarts `+0.5s`/`-0.3s` → « plus/moins … secondes » ; `km/h`, `°C` → en toutes lettres ; catégories (GT3, LMP2, LMGT3, LMDh, GTE — liste fermée, pas de motif générique) → épelées ; décimales `x.y` → mot local hors EN (lookahead pour les suites « 1.0.3 »). Mots de liaison par langue (`TTS_WORDS` ×4). Motifs validés par dry-run Node (6 phrases). Le texte AFFICHÉ n'est jamais modifié.
- ✅ **Amorçage : saut des modèles retirés.** Google liste encore les `gemini-2.5-*` pour les clés anciennes → l'amorçage prenait `models[0]` = un modèle condamné, alerte d'entrée. `refreshAiModels` amorce sur le premier modèle NON `isRetiredModel`. Ligne « Fournisseur » renommée **« Fournisseur actif »** (le titre de section « Fournisseurs » créait un doublon) + tooltip actualisé ×4. Lien « Voir la liste des modèles » limité au mode saisie (doublon du menu en mode liste).
- ✅ **Avertissement « modèle retiré » + remplacement en un clic** (« Utiliser `gemini-3.7-flash` »). Pas de réécriture automatique de la config : c'est exactement la régression corrigée le 08/08 (`refreshAiModels` écrasait un id saisi à la main à chaque ouverture de la page). Nouveau hook optionnel `AIProvider.isRetiredModel?(id)` : implémenté pour Google seulement (`/^(models\/)?gemini-[012](\D|$)/`), il déclenche une ligne ambre sous le champ avant même le premier appel. Choix d'un motif de génération plutôt que d'une liste d'ids : un motif incomplet ne produit **aucun faux positif** (au pire, pas d'avertissement) — c'est ce qui le distingue de la table de coûts supprimée le 08/08, qui affichait des valeurs fausses en silence.
- ✅ **Même bug chez OpenAI, corrigé préventivement** (inspection du modèle de config de `deepseek-harness`, demandée par le mainteneur : leurs profils `compat` pointent la divergence `maxTokensField`). Les modèles de raisonnement OpenAI (o-séries, GPT-5.x) **rejettent `max_tokens`** en 400 `unsupported_parameter` — or `openai-compat.ts` l'envoyait en dur, et notre repli suggérait `o4-mini`. Nouveau champ `maxTokensField` dans `OpenAICompatConfig` : `max_completion_tokens` pour OpenAI (accepté par tous leurs modèles actuels), `max_tokens` conservé pour DeepSeek/Mistral/OpenRouter/passerelles. Repli OpenAI rafraîchi : `gpt-5-mini` / `gpt-5.2` / `gpt-5.5` (ids vérifiés dans la doc officielle ; la famille « GPT-5.6 Luna/Terra/Sol » n'a pas d'id documenté → pas mise).
- ✅ **Marge « thinking » généralisée aux 3 chemins de sortie** (`google.ts` +1024, `openai-compat.ts` +1024, `ollama.ts` `num_predict`+1024) — le custom l'a mise en évidence : **testé en réel** contre l'Ollama local du poste (API OpenAI-compat ET native), `gemma4:12b` avec `max_tokens:16` renvoie `content:""` + tout le budget en `reasoning`/`thinking` (`finish_reason: length`) ; avec la marge, `"OK"` + `finish_reason: stop`. Anthropic non concerné (le thinking y est opt-in et nous ne l'activons pas).
- ✅ **Refonte complète en « panneau fournisseurs » façon harness** (2e itération dans la même session, sur demande « je veux vraiment la même chose ») : TOUS les fournisseurs — intégrés comme customs — deviennent des **cartes** avec **clé chiffrée propre** + pastille d'état, deux boutons d'ajout (« Ajouter un fournisseur » = catalogue des 7 intégrés ; « … personnalisé » = nom + URL). Conséquences structurantes :
  - **Fin des créneaux de clé globaux** `aiApiKey`/`aiVoiceApiKey` → `aiProviderKeys[id]` pour tous (générique Rust `ai_key_enc_<id>`). **Migration au 1er chargement** : clé analyse → fournisseur actif, clé vocale → fournisseur vocal, liste `ai_provider_list` amorcée avec ces fournisseurs. Les anciens créneaux ne sont plus lus mais **pas effacés** (retour arrière de version possible).
  - Les menus (analyse + vocal) ne proposent QUE les fournisseurs configurés ; l'ancien champ « Clé API vocale » disparaît (une clé par fournisseur, plus de doublon analyse/vocal). `resolveVoiceTarget`, `AICoachPanel`, `coachPhrasebank`, test/probe ConfigV2 : tous sur `aiProviderKeys`.
  - Non repris de leur formulaire : « Customized settings » (URL override d'un intégré, liste de modèles par carte, protocole) — un seul protocole chez nous (`openai-completions`) et le modèle se choisit dans le champ Modèle.
- ✅ *(étape intermédiaire, remplacée le jour même)* **Gestionnaire de fournisseurs custom façon deepseek-harness** (demande explicite du mainteneur après capture de leur panneau Settings → Models ; a remplacé dans la même session une v1 « URL unique » jamais publiée). Fournisseurs OpenAI-compatibles **multiples et nommés**, gérés en cartes (ajouter/modifier/supprimer) avec **pastille d'état** (sondage `GET /models` au montage, pas de polling).
  - **Backend** : 2 commandes génériques `ai_set/get_provider_key(provider_id)` → clé chiffrée AES-GCM par fournisseur sous `ai_key_enc_<id>`, id validé (`[A-Za-z0-9_-]{1,64}`). Les intégrés gardent le créneau global `aiApiKey` (comportement inchangé).
  - **Frontend** : définitions non secrètes en config JSON (`ai_custom_providers`), ids `custom-<8 hex>`, registre dynamique `allProviders()` = `PROVIDERS` + customs (injection `setCustomProviders()` par le store, pas d'import du store dans les providers — cycle). `AIProvider.custom: true` → clé résolue par fournisseur dans **tous** les chemins : ConfigV2 (test + sondage modèles), `AICoachPanel`, `resolveVoiceTarget` (vocal), `coachPhrasebank`. Champ Clé API global masqué pour un custom (sa clé vit sur sa carte). Suppression d'un custom sélectionné → retour à `google` (+ purge du vocal s'il l'utilisait).
  - `needsKey: false` (LM Studio/vLLM sans clé) mais Authorization envoyée si clé présente. Ajout d'un fournisseur → sélection immédiate.
  - Non repris de deepseek-harness (hors périmètre pour une app desktop grand public) : `settings.yaml`, architecture plugins, modalités par modèle, profils compat par route.
  - ⚠️ Découverte au passage : `npx tsc --noEmit -p tsconfig.json` **ne vérifie rien** (tsconfig « solution » à references, sans fichiers) — le vrai check est `tsc -b`, comme dans `npm run build`. Les « tsc OK » précédents de la session ne prouvaient rien ; repassé en `tsc -b --force` : OK.
- 📋 **Prochaine étape** : réponse à l'utilisateur (taper l'id du modèle dans le champ, ex. `gemini-3.6-flash`), puis publier une **1.0.3** — l'entrée changelog est déjà en place en `dev: true`, `version.json` reste à bumper. Tester en vrai le fournisseur custom contre un endpoint local (LM Studio/Ollama en mode OpenAI) avant la release.

### 2026-08-12 — Retour utilisateur 1.0.1 : fenêtre noire + saccades en jeu, annonces trop faibles

Deux retours d'un utilisateur en course, tous deux reproduits par lecture du code (rien à voir avec le coach lui-même — c'est la couche TTS).

- ✅ **Fenêtre console noire à chaque phrase du coach → saccades.** `tts_synthesize` lance `piper.exe`, une application **console**, par `std::process::Command` sans drapeau de création. Windows lui ouvre donc une fenêtre à chaque synthèse : elle passe au premier plan, vole le focus au jeu en plein écran et provoque le à-coup. Correctif : `creation_flags(CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS)` — plus de fenêtre, et la synthèse (~200 ms) ne dispute plus le CPU au simulateur. Même correctif sur `reg query` (`config.rs`, détection Steam au démarrage), seul autre processus externe du projet.
- ✅ **Annonces trop faibles face au jeu.** Le volume était plafonné à 100 % avec un **défaut à 30 %** (≈ −10 dB), auquel s'ajoutent la chaîne radio (passe-bande 380–2700 Hz, sortie 0,85) qui retire de l'énergie. Défaut porté à **100 %** et plafond à **200 %** (`MAX_VOICE_VOLUME`, radioFx). Pour rendre le gain > 1 sûr, le gain maître passe désormais par un **limiteur** (`DynamicsCompressor`, seuil −3 dB, ratio 20, attaque 3 ms) avant `destination` : les crêtes sont rattrapées au lieu d'écrêter sur la carte son.
  - Le boost > 100 % ne vaut que pour le moteur **Piper** (graphe Web Audio) ; le moteur « système » (Web Speech) reste borné à 1, l'API n'exposant pas d'amplification. `u.volume` est clampé en conséquence.
  - Pas de migration de la valeur stockée : `voice_volume` n'est écrit qu'au déplacement du curseur, donc les installations qui n'y ont jamais touché récupèrent le nouveau défaut ; un 30 % choisi explicitement est respecté.
- ✅ **Changelog utilisateur** : entrée **1.0.2** ajoutée dans `src/lib/changelog.ts`, `localized: true` ×4 langues. La version y est écrite en dur (`"1.0.2"`) et non via `APP_VERSION` comme le suggère `MAINTENANCE.md` — c'est d'ailleurs ce que font déjà toutes les entrées existantes ; la convention documentée n'est pas appliquée dans le code.
- ✅ **Règle ajoutée à `CLAUDE.md`** : loguer toute modification visible par l'utilisateur dans `changelog.ts` **dans la foulée**, sans attendre la publication. `SUIVI.md` est le journal technique, il ne remplace pas le changelog utilisateur.
- ✅ **Release 1.0.2 lancée.** `version.json` bumpé sur **les deux** numéros (`version` **et** `latest_version` — `release.ps1` ne touche pas au second, cf. `a5c4746`), propagation par double `cargo check` (le premier compile encore l'ancienne version, cf. avertissement `RELEASE.md` A.1), puis commit des 5 fichiers dérivés + tag `v1.0.2` poussés. Voie CI plutôt que `release.ps1` : le script est interactif (`Read-Host`) et fait un build local de 5-10 min, sans intérêt ici puisque la CI construit et signe.
- ✅ **Workflow *Release* vert en 24 min** (run `31542686306`). `releases/tags/v1.0.2` renvoie 404 en anonyme et `releases/latest` reste sur v1.0.1 : le brouillon est bien créé et invisible des clients, comme attendu.
  - ⏱️ **`RELEASE.md` corrigé** : l'estimation « ~5–10 min » était fausse. Un bump modifie `Cargo.toml` → une partie du cache Cargo est invalidée → `duckdb` (feature `bundled`) recompile tout son C++ sur le runner. Une release tombe donc quasi systématiquement dans le cas « cache froid ». Compter ~25 min.
- ✅ **v1.0.2 PUBLIÉE** (2026-08-12, 10:14 UTC). Brouillon vérifié avant publication : `latest.json` (1,74 KB), installeur (43,7 MB) et `.exe.sig` (428 o) présents — jeu d'assets identique à la 1.0.1, et **taille d'installeur inchangée** (+0,02 MB), donc les voix Piper / modèles Vosk ne se sont pas retrouvés bundlés par accident. `releases/latest` redirige bien sur `v1.0.2` : l'auto-update est actif pour tout le parc.
- 📋 **Prochaine étape** : attendre la confirmation en jeu de **fugltind** et **Pillot69**, qui ont remonté les deux problèmes — c'est le seul moyen de valider réellement les correctifs (fenêtre console et niveau audio ne se constatent qu'avec le jeu lancé en plein écran).

### 2026-08-08 — Audit pré-publication : sélection de modèle IA, coach vocal, indicateur de coût

Tour de l'application avant publication. **Tout vert** : `npm test` 121/121, `cargo check` OK, `npm run build` OK, ESLint 0 erreur sur le diff, parité i18n **1728 ×4** (inchangée : 1 clé retirée, 1 ajoutée).

- ✅ **Publication en 1.0.0 — auto-update fonctionnel.** La **dernière version réellement en production est la 0.9.4** (confirmé par le mainteneur) : `latest.json` à `1.0.0` est donc strictement supérieur au parc installé, la notification de mise à jour partira normalement.
  - ⚠️ **Piège à connaître pour la suite** : les tags `v1.0.1` → `v1.0.7` existent sur le remote mais **ne correspondent à aucune release publiée**. Tous datent des 28-29 mai, `v1.0.5` et `v1.0.7` pointent sur le même commit (`baee068`), et les commits de cette journée sont une série de correctifs du pipeline (`fix: artefacts Tauri v2`, `fix: URL latest.json`, `fix: TAURI_SIGNING_PRIVATE_KEY_PASSWORD`) — ce sont des tentatives de mise au point.
  - 🔑 **Mécanique à retenir** : le workflow ne passe le tag qu'en `tagName`/`releaseName`, **jamais dans la version**. Celle-ci vient uniquement de `version.json` via `build.rs` → `tauri.conf.json` → `latest.json`. Un tag `vX.Y.Z` sans bump de `version.json` produit donc un installeur qui se déclare à l'ancienne version — c'est exactement ce qui s'est passé pour les sept tags de mai (`git show v1.0.7:version.json` renvoie `1.0.0`). `release.ps1` fait le bump + commit correctement (l. 127-155) ; il n'avait pas été utilisé.
- ✅ **Modèle IA saisi à la main : plus d'écrasement.** `refreshAiModels` (ConfigV2) remplaçait le modèle stocké par `models[0].id` dès qu'il n'apparaissait pas dans la liste sondée — donc **à chaque ouverture de la page Config** pour tout id saisi manuellement. Désormais l'amorçage n'a lieu que si aucun modèle n'est choisi ; une valeur existante n'est jamais remplacée.
- ✅ **Champ libre par défaut pour tous les fournisseurs** (`AiModelPicker`) : les endpoints `/models` sont incomplets ou absents selon les cas (modèle tout juste sorti, repli statique hors ligne, tag Ollama local). Le mode LISTE reste accessible d'un clic. Le drapeau `preferManualModel` (types + openai-compat + OpenRouter) devient sans objet et est supprimé.
- ✅ **Coach vocal : garde de disponibilité corrigée.** `ready` jugeait sur `aiProvider`/`aiModel`/`aiApiKey` (identifiants de l'**analyse**) alors que l'appel pouvait partir sur `aiVoiceProvider`/`aiVoiceModel`/`aiVoiceApiKey`. Avec un fournisseur vocal distinct, `VoiceCoachConfig` pose volontairement `aiVoiceModel = ""` — le PTT restait actif et l'appel partait avec `model: ""`. Nouvelle fonction `resolveVoiceTarget()` : source unique partagée par la garde et le site d'appel, + annonce vocale `coach.voiceNotConfigured` (×4 langues) si la cible est incomplète.
- ✅ **Indicateur de coût supprimé** (`src/lib/ai/cost.ts` supprimé, clé `coach.costTip` retirée ×4). La table de tarifs était maintenue à la main et se périmait en silence ; les regex ancrées (`^gpt-4o-mini`, `^deepseek-chat`) ne matchaient pas les ids préfixés d'OpenRouter alors que les non ancrées (`/sonnet/i`, `/flash/i`) matchaient — coût affiché pour certains modèles et pas d'autres, tarif non nul possible sur un modèle `:free`. **Décision : ne plus afficher ni coût ni tokens.**
- ✅ **Repli Anthropic hors ligne** : `claude-opus-4-8` → `claude-opus-5` (génération courante, même tarif).
- ✅ **v1.0.0 PUBLIÉE** (tag `v1.0.0` → `4df3baf`). Chaîne de mise à jour vérifiée : `releases/latest/download/latest.json` renvoie HTTP 200, `version: 1.0.0`, signature présente, URL pointant sur `LMU.Stats.Viewer_1.0.0_x64-setup.exe` (les espaces convertis en points par GitHub sont bien pris en compte). Cibles `windows-x86_64` et `windows-x86_64-nsis`.
- ❌ **Deux échecs CI avant d'y arriver** — les deux dus à des angles morts, pas à des régressions :
  1. **DuckDB ne compilait pas** (`'stdext' is not a class or namespace name`, `/std:c++17` et `/EHsc` absents). `duckdb` est en feature `bundled` → tout le C++ est recompilé sur le runner. Il a été ajouté le 10 juin (`ac553a3`) et **aucun build CI n'avait tourné depuis** : cette chaîne n'avait jamais été exercée. Le runner `windows-latest` embarque MSVC 14.51, le poste de dev 14.44. Corrigé par `4df3baf` (duckdb 1.10505.0 + runner épinglé `windows-2022` + `CXXFLAGS`).
  2. **Le secret `TAURI_SIGNING_PRIVATE_KEY` n'existait tout simplement pas** sur le dépôt. `${{ secrets.… }}` se résolvait en chaîne vide → tauri échouait sur `Missing secret comment in secret key`, message trompeur qui pointe vers un problème de format. C'est très probablement ce qui bloquait déjà la session de mise au point du 29 mai, et pourquoi aucune release n'avait jamais abouti.
- ✅ **Réorganisation des branches** : `main` (app V1 PHP) archivé en `v1-legacy`, `V2` renommé `main` et remis en branche par défaut. Le POC de migration du 12 mai (branche `v2` minuscule, 2 commits non contenus ailleurs) est préservé par le tag `poc-migration-20260512`. `release.ps1` pousse désormais sur `main` (`10a43cb`).
- 📋 **Prochaine étape** : pour la prochaine version, **toujours bumper `version.json` avant de taguer** — de préférence via `release.ps1`, qui enchaîne bump, commit, tag et push. Penser aussi à rafraîchir l'entrée 1.0.0 de `src/lib/changelog.ts`, datée `2026-06` et antérieure aux travaux de juillet-août (coach par virage, voix téléchargeables, visite guidée, numéro de voiture).

### 2026-08-08 — Numéro de voiture dans les tableaux pilotes

L'info **existe déjà** dans la chaîne : balise XML `CarNumber` → `xml_parser.rs` → colonne `results.car_number` → `ResultRow.car_number` exposé au front. Elle n'était affichée que pour le joueur (bandeau + bloc « Infos pilote »). Aucune modif backend nécessaire.

- ✅ Nouveau composant `src/components/CarNumber.tsx` — pastille compacte `#12` (mono, tabulaire), rendu `null` si numéro absent (`0` : sessions solo/IA sans numéro attribué).
- ✅ Helper texte `carNumberPrefix()` dans `lib/utils.ts` pour les `<option>` de `<select>` (pas de JSX possible).
- ✅ Branché dans `SessionDetail.tsx` : **Classement**, **Tours course** (titre de carte + sélecteur « aller au pilote »), **Meilleurs tours**, **Stratégie**, **Comparaison** (sélecteurs + en-têtes du tableau), **Track limits** (via une map `nom → numéro`, le flux ne fournissant que le nom).
- ✅ Placement **inline devant le nom** plutôt qu'en colonne dédiée : le tableau Classement pilote ses bordures/fonds via des sélecteurs `nth-child(3/7/11/12)`, qu'une colonne supplémentaire décalerait. Zéro clé i18n ajoutée (parité inchangée).
- ❌ **Onglet Live non couvert** : les standings viennent de la mémoire partagée (`VehicleScoring`), qui n'expose ni `CarNumber` ni équivalent — seulement `mDriverName`/`mVehicleName`.
- 📋 **Prochaine étape** : vérifier le rendu sur une session multi-classes réelle (lisibilité de la pastille dans la colonne Pilote du Classement, qui est déjà dense).

### 2026-07-07 — Nettoyage final pré-V1.0 (bugs mineurs + cohérence + code mort)

Traitement du reliquat MINEUR de l'audit. **Tout vert** : `cargo check` OK, `npm run build` OK, ESLint 0 sur tout le diff, `npm test` 121/121, parité i18n **1736 clés ×4**.

**Bugs mineurs** :
- ✅ Dates Records respectent le fuseau : nouveau `formatDateShort` (utils.ts) remplace le `fmtDateShort` local qui ignorait le fuseau configuré.
- ✅ 6 libellés en dur → `t()` : ScrollToTop (aria + title, **visible**), Header/Live « Toggle theme », TrackMap, OverlayFrame (Réduire/Agrandir/Configurer). +6 clés i18n (`header.toggleTheme/scrollTop`, `telemetry.trackMapAria`, `overlays.scaleDown/scaleUp/configure`) ×4. `useTranslation` ajouté à ScrollToTop/TrackMap/OverlayFrame (la fenêtre overlay a bien le contexte i18n via OverlayRoot).
- ✅ Garde collision `event_id` : `session_detail` filtre les sessions sœurs par `event_id` **ET** `track` (deux circuits au même timestamp ne mélangent plus leurs sessions).

**Cohérence de présentation** :
- ✅ Dashboard : `N/A` → « — » sur Arrivée/Progression hors course (aligné Sessions) ; livrée masquée si = nom voiture ; secteurs sans suffixe « s » (aligné Records) ; ordre colonnes **Date · Version** (aligné Sessions/§3.8).
- ✅ Unité **km/h** ajoutée aux en-têtes Vmax (Dashboard + Records + stat card Records).

**Code mort** :
- ✅ **84 clés i18n mortes** supprimées dans les 4 langues (détection conservatrice : familles dynamiques `telemetry.group.*`/`phase_*` etc. préservées ; suppression par ligne exacte à leaf unique ; parité re-vérifiée). Inclut les 5 clés hero orphelinées par la refonte du hero Sessions.
- ✅ **20 exports morts** retirés : 13 accesseurs lecture-seule de `coach/service.ts` (coachState/Macro/Objectives/Progression/DriverLevel/DrillActive/DrillCounts/StintActive/RiskActive/MappedMacro/HasPhraseBank + onDiagnostic/onRefCaptured), `ai/coach.ts::converse`, `ohne_speed::clearBenchmarkCache`, `staticData::{invalidateStaticDataCache,tierColorMap}`, `drill::isDrillTarget`, `phrasebank::{isPhraseBankEmpty,situationFor}`. (Déjà tree-shakés du bundle ; gain = propreté du source. Tests coach 121/121 inchangés.)

- ✅ **Reliquat traité (même jour)** :
  - **4 clés i18n ambiguës** restantes supprimées (vérifiées mortes : `dashboard.outdatedHidden`, `records.outdatedHidden`, `records.activeVersion`, `config.activeVersion` — 0 réf) → i18n **1736 ×4** (après ajout des 4 clés de la colonne Type ci-dessous).
  - **Classification incidents Vehicle/Other (§3.7)** implémentée : colonne « Type » dans l'onglet Incidents (`sessionDetail.tsx`) — ≥ 2 pilotes impliqués → « Voitures », 1 → « Individuel » (comptage filtré par `driverNames`, sans compter les scores de sévérité). +4 clés i18n (`colType`, `colTypeTip`, `typeVehicle`, `typeOther`) ×4.
  - **Alias route `/config-v2`** supprimé (`App.tsx`) — plus aucun lien ne le référençait.
- ✅ **Points « à confronter au PHP V1 » — clos sans action** : `format_game_version` multi-segments et fuel « dernier tour ». **Règle d'or** (CLAUDE.md) : la migration est terminée, **la V3 fait foi** et la V1 PHP n'est plus une référence → le comportement V3 actuel est authoritatif. Aucune divergence à corriger.
- 📋 **Prochaine étape** : test en conditions réelles (poste vierge) — case « version uniquement », cellules cliquables Dashboard, deep-link `?tab=`, colonne Type des incidents. **Audit fonctionnel pré-V1.0 : entièrement traité.**

### 2026-07-06 — Corrections d'audit appliquées (pré-V1.0)

Traitement des constats de l'audit du jour. **Tout vert** après coup : `cargo check` OK, `npm run build` OK, ESLint 0 sur tous les fichiers touchés, `npm test` 121/121, parité i18n stricte **1814 clés ×4**.

**Backend Rust** :
- ✅ Dashboard `totalLaps`/`totalDrivingTime`/distance valide → lus depuis les agrégats `results` (SUM `total_laps_valid`/`total_lap_time`), **conformes §3.4** et cohérents avec les favoris. `total_laps` = tous tours (enrichissement V3), `total_laps_valid` = 4-chronos. (`queries.rs`)
- ✅ Garde `class_position ≥ 1` sur podiums/top5/top10/best_finish (global + online + offline) : une position 0 fantôme (balise XML absente) ne compte plus. (`queries.rs`)
- ✅ Ordre de classe : `LMP2` nu = 3 (famille LMP2, avant LMP3) au lieu de 99 après GTE ; `models.rs::class_order` **et** le CASE SQL de tri (`queries.rs`) synchronisés.
- ✅ `purged_files` désormais vidé au changement de joueur (`indexer.rs`).
- ✅ Records : `get_records_overview(min_version, version_exact)` — filtre `=` si exact (`records.rs`).

**i18n / frontend** :
- ✅ 2 clés affichées brutes corrigées : `common.close` → `coach.close` (HelpModal), `sessions.colDate` → `sessions.date` (Telemetry).
- ✅ Pluriel `sessions.filteredCount` : suffixe v3 `_plural` → `_one`/`_other` (i18next v26) ×4.
- ✅ Regex incidents : `[a-zA-Z0-9…]` → `[\p{L}…]/u` (noms accentués comptés). (`SessionDetail.tsx`)
- ✅ +4 clés (`sessions.heroCars/heroTracks/heroLayouts` + `sessions.versionExact`) ×4.

**UI (4 des 5 MAJEUR livrés ; le 5ᵉ = hero Dashboard, acté comme layout /profile §3.8)** :
- ✅ Hero **Sessions** conforme §3.8 (Sessions·Courses·Qualifs·Essais·Voitures·Circuits·Tracés) via `get_sessions_overview` → **fin des stats calculées sur la page paginée** (plus de chiffres « carrière » qui changeaient à chaque page).
- ✅ **Dashboard** : cellules Type/Session/Classe/Voiture **cliquables-filtres** (comme Sessions).
- ✅ **SessionDetail** : deep-link `?tab=` honoré (état déplacé dans `SessionView`, là où sont les onglets). Le lien `?tab=laps` de `LapChartModal` ouvre enfin l'onglet Tours.
- ✅ **Case « cette version uniquement »** (§3.8, était non branchée) : flag store `versionExact` + case à cocher sur Sessions/Dashboard/Records, filtre `=` (backend pour Sessions/Records, client pour Dashboard). N'apparaît que si une version est sélectionnée.

**Repo** :
- ✅ `.gitignore` : `src-tauri/resources/**/*_bak/` (~800 Mo de sauvegardes voix/modèles ne risquent plus un commit accidentel).

**Doc** : §2 (thème défaut = Light, supersède « dark par défaut ») et §3.8 (hero Dashboard → /profile) mis en accord avec le code.

- ⏳ **Reste (non bloquant V1.0, cf. audit)** : ~153 clés i18n mortes + ~20 exports morts (nettoyage cosmétique) ; cohérences mineures N/A vs « — », Vmax sans unité, ordre Date/Version, secteurs avec/sans « s » ; dates Records hors fuseau (`fmtDateShort`) ; classification incidents Vehicle/Other (§3.7) non affichée ; alias route `/config-v2` ; divergences à confronter au PHP V1 (`format_game_version` multi-segments, fuel « dernier tour »).
- 📋 **Prochaine étape** : décider du nettoyage des clés/exports morts (script de purge) ; passer les 6 aria-labels en dur par `t()` ; harmoniser N/A/« — » et unités.

### 2026-07-06 — Audit fonctionnel complet pré-V1.0 (5 axes, en parallèle)

Audit avant lancement V1.0 : calculs métier Rust vs règles §3, pont IPC, code mort, i18n, conformité UI vs §3.8/§4. Builds verts au moment de l'audit : tests 121/121, `npm run build` OK, `cargo check` OK.

- ✅ **Sain** : pont IPC parfait (87 commandes Rust = 87 enregistrées = 87 appelées, 0 orphelin, events tous appariés) ; aucune donnée mockée ; 0 TODO/FIXME/console.log de debug ; aucun fichier/route mort ; parité i18n stricte 1810 clés ×4 langues ; formatage temps conforme §3.5 ; sentinelles 99/−99 proprement remplacées par NULL.
- ❌ **MAJEUR calculs** : Dashboard `totalLaps`/`totalDrivingTime` calculés sur `laps.is_valid` (= lap_time>0 seul) au lieu des tours 4-chronos (règle §3.4) → deux définitions de « tour valide » coexistent (queries.rs:209-233 vs indexer.rs:645).
- ❌ **MAJEUR UI** (5) : cellules cliquables-filtres absentes du Dashboard (§3.8) ; case « cette version uniquement » jamais branchée (backend `version_exact` prêt, aucune UI) ; stats hero de Sessions calculées sur la page paginée courante (trompeur) ; hero Dashboard ≠ §3.8 (Temps de conduite/Tours/favoris déplacés sur /profile sans MAJ du SUIVI) ; deep-link `?tab=laps` de LapChartModal ignoré par SessionDetail.
- ❌ **i18n** : 2 clés utilisées non définies (`common.close` HelpModal.tsx:79, `sessions.colDate` Telemetry.tsx:279 — affichent la clé brute) ; `sessions.filteredCount_plural` en suffixe v3 ignoré par i18next v26 (→ `_one`/`_other`) ; 153 clés mortes ; 6 aria-labels en dur.
- ⚠️ **Risque repo** : `voices_bak/` (516 Mo) + `models_bak/` (282 Mo) sous `src-tauri/resources/` NON couverts par `.gitignore` → ~800 Mo committables par accident. Supprimer ou ignorer avant release.
- ⚠️ **Mineurs notables** : classe `LMP2` nue triée à 99 (après GTE) ; `purged_files` non purgé au changement de joueur ; incidents front sans classification Vehicle/Other + regex sans accents (SessionDetail.tsx:118) ; podiums/bestFinish sans garde `class_position ≥ 1` ; N/A vs « — » incohérents Dashboard/Sessions ; thème par défaut light ≠ §2 « dark par défaut » (choix récent non documenté) ; ~20 exports morts (13 accesseurs `coach/service.ts`) ; dates Records hors fuseau configuré (`fmtDateShort`).
- 📋 **Prochaine étape** : corriger dans l'ordre — (1) `.gitignore` `*_bak`, (2) les 2 clés i18n cassées + pluriel `filteredCount`, (3) unification « tour valide » Dashboard, (4) les 5 MAJEUR UI (ou acter les déplacements hero/profile dans §3.8), puis nettoyage mineurs.

### 2026-07-05 — Préparation public large : robustesse, Config V1 supprimée, visite guidée + aide

Suite de l'audit du jour, décisions utilisateur : diffusion **publique large**, Config V2 validée (après vérif de parité), onboarding complet.

- ✅ **Robustesse** : `indexer.rs` — l'`unwrap()` sur `path.file_name()` (chemin de prod, crash possible au premier scan) remplacé par un `continue` défensif. Le second `unwrap()` signalé (l.827) était dans `#[cfg(test)]` → non concerné. `cargo check` OK.
- ✅ **Parité Config V1 → V2 vérifiée puis comblée** : 7 fonctions manquaient en V2 (toggles coach Drill/Stint/Risque/Phrasebank + boutons Générer/Vider, import ghost `.duckdb`/`.ld`, Perte au stand, Réserve carburant) → toutes portées dans `ConfigV2.tsx` (section Audio/Voix + Spotter). **`Config.tsx` (V1, 2312 l.) supprimée** ; `/config` et `/config-v2` pointent tous deux sur la V2 (aucun lien cassé) ; menu Header → `/config`.
- ✅ **Visite guidée** (`src/components/GuidedTour.tsx` + `stores/tour.ts`) : 9 étapes expliquant tout (stats, références, garage, live+plugin, télémétrie+recording, spotter+raccourcis, coach par virage/IA, overlays, aide). Lancée automatiquement à la fin de l'onboarding (`Onboarding.tsx:handleFinish`), navigation clavier ←/→/Échap, rendue globalement dans `App.tsx`.
- ✅ **Modale d'aide** (`src/components/HelpModal.tsx`) : icône « ? » dans le Header → raccourcis globaux (valeurs réelles du store, « non défini » si vide), prérequis par fonction (plugin shared memory, Telemetry Recording, voix à télécharger, clé API optionnelle), bouton « Revoir la visite guidée », liens Changelog/Discord.
- ✅ **i18n** : +68 clés (`tour.*` 47, `help.*` 21) ×4 langues → parité stricte maintenue (extract_keys OK).
- ✅ Vérifs : `tsc` 0 erreur, ESLint (1 warning préexistant Profile.tsx), 121/121 tests coach, `npm run build` OK, `cargo check` OK.
- ✅ **Correctif d'audit (même jour)** : P5.3/P5.4 ne sont **pas** des stubs — vérification ligne à ligne : logique complète (`stint.ts` dérive vmin/lift & coast/out-lap, `risk.ts` coupures/cible de classe), branchée dans `service.ts` (y c. `classBestSectors()` l.600), 5 clés vocales ×4 langues présentes. L'audit du matin s'était trompé (les `return null` sont le chemin nominal « rien à signaler »). Seule réserve réelle : pas de suite de tests dédiée ni de validation en roulage.
- 📋 **Prochaine étape** : tester la visite guidée en conditions réelles (poste vierge) ; valider P5.3/P5.4 en roulage + suite de tests dédiée ; supprimer le warning `Trophy` de Profile.tsx.

### 2026-07-05 — STT obligatoire dans tout build (fin de la feature Cargo `stt`)

Décision utilisateur : les commandes vocales font partie de l'app de base ; seuls les
modèles par langue restent téléchargeables (déjà en place via `assets.rs`).

- ✅ **Cargo** : `vosk` devient une dépendance standard ; feature `stt` supprimée (`Cargo.toml`, `build.rs` sans early-return, plus aucun `#[cfg(feature = "stt")]` dans `mod.rs`/`lib.rs`/`assets.rs` — le catalogue propose toujours les 4 modèles Vosk). Conséquence : `fetch-vosk.ps1` (libvosk) est **requis pour compiler**.
- ✅ **Bundle unifié** : les 4 DLL Vosk rejoignent `tauri.conf.json` ; `tauri.stt.conf.json` supprimé ; scripts npm `tauri:dev:stt`/`tauri:build:stt` supprimés (le build standard fait tout) ; CI `release.yml` sans `args`.
- ✅ **Textes/docs dépoussiérés** : clé i18n `config.spotterCmdTestUnavailable` (×4) pointe vers le téléchargement en Config (plus vers `tauri:dev:stt`) ; commentaires `AICoachPanel`/`SpotterCommandsModal`/`useCoachVoice`/`VoiceDownloads`/`stt.rs` ; README §assets vocaux + build ; MAINTENANCE §4.1/4.4/4.5 ; RELEASE A.3/A.4 ; hint de `fetch-vosk.ps1`.
- ✅ Vérifs : **`cargo build` complet** (link libvosk OK), `tsc + vite build`, ESLint, 121/121 tests, i18n 1788 clés ×4.
- ✅ **Poids mesuré** : installeur complet (STT inclus) = **44 Mo** au lieu de 650 (−93 %) — build local `npm run tauri:build` OK. Le « Error … no private key » en fin de build = signature updater sautée faute de `TAURI_SIGNING_PRIVATE_KEY` (normal hors `release.ps1`/CI, qui la fournissent).
- ✅ **Modale d'intro aux annonces vocales** (retour utilisateur) : à l'activation du toggle « Annonces vocales », si la voix neuronale de la langue manque, `VoiceIntroModal` (pattern `AiCoachHelpModal`) explique ce qui parle (alertes/coach/spotter), pourquoi la voix se télécharge (~60 Mo, une fois, hors-ligne ensuite), le repli voix Windows, et embarque `VoiceDownloads` (liste + progression). Note sur le modèle STT séparé (proposé à l'activation du spotter). 5 clés `voiceIntro*` ×4 langues.
- ✅ **Clarification coach vs IA** (retour utilisateur : « les 4 options Coach, c'est pas de l'IA ? ») : intertitre « Coach de pilotage (automatique) » + description (déterministe/hors-ligne, seule « Phrases variées » appelle l'IA une fois) au-dessus des 4 toggles dans Config V2 ; libellés raccourcis (`coachDrill` → « Mode Drill », etc. — le préfixe « Coach — » disparaît) ; `aiCoachDesc` précise « questions libres à un LLM, indépendant du coach automatique ». 2 clés `coachSectionTitle`/`coachSectionDesc` ×4 langues.
- ✅ **UX retouchée** (retour utilisateur : téléchargement pas intuitif, enterré dans la section repliée) : `VoiceDownloads` gagne un `variant="banner"` — bandeau ambré affiché **directement dans la page** Config → Audio / Voix (sous le toggle Annonces pour la voix, sous le toggle Spotter pour le modèle Vosk), avec bouton « Télécharger (61 Mo) » + progression intégrés ; disparaît une fois installé. Le badge `voiceEngineFallback` (qui débordait) est raccourci (« ⚠ repli voix système ») ; 2 nouvelles clés i18n `assetVoiceMissing`/`assetSttMissing` (×4).
- 📋 **Prochaine étape** : test E2E d'un téléchargement de voix + modèle Vosk sur poste « vierge » (installer le .exe, ou en dev renommer `resources/tts/voices` et `resources/stt/models`) ; item changelog « installeur allégé (650 → 44 Mo), voix téléchargeables ».

### 2026-07-05 — Voix TTS/STT téléchargées à la demande (installeur 650 Mo → ~100 Mo attendu)

Implémentation du plan validé (cf. entrée d'analyse du même jour) :

- ✅ **Backend** : nouveau `src-tauri/src/commands/assets.rs` — catalogue des 9 voix Piper (URLs HuggingFace figées sur le commit `e21c7de8`, SHA-256 vérifiés au téléchargement via `ring`) + 4 modèles Vosk (zips alphacephei, extraits avec aplatissement du dossier racine via crate `zip`, garde anti path-traversal). Commandes `assets_catalog` / `asset_download` (async, progression via l'événement `asset-progress`, garde anti double téléchargement, écriture `.part` puis rename). Cible : `app_data_dir/tts/voices` et `app_data_dir/stt/models/<code>`.
- ✅ **Résolution** : `tts_bases()` / `stt_bases()` scannent `app_data_dir` en premier → les modèles téléchargés sont vus par `tts_available`/`tts_list_voices`/`stt_available` sans autre changement. Les modèles STT ne sont proposés au catalogue que si la feature `stt` est compilée.
- ✅ **Bundle** : `tauri.conf.json` n'embarque plus que `resources/tts/piper` (moteur, ~38 Mo) ; `tauri.stt.conf.json` garde les DLL Vosk mais plus les modèles. Les exécutables restent bundlés (télécharger un .exe au runtime = risque antivirus) ; seuls des fichiers de données sont téléchargés.
- ✅ **Frontend** : composant `VoiceDownloads` (Config V2 → Audio / Voix : voix de la langue active avec bouton « Télécharger (61 Mo) », barre de progression, toasts ; idem modèle Vosk sous le spotter). Rafraîchit `tts/stt_available` après installation (`assetsVersion`). Invite unique dans Live si annonces actives + voix Piper manquante (`live.voiceDlHint`). Groupe `assets` dans `api.ts`.
- ✅ **i18n** : 11 clés `config.asset*` + `live.voiceDlHint` + reformulation `config.voiceEngineFallback` — FR/EN/ES/DE équilibrés (1788 clés partout, extract_keys OK).
- ✅ Vérifs : `cargo check` (avec et sans `--features stt`), `tsc + vite build`, ESLint, 121/121 tests coach.
- 📋 **Prochaine étape** : builder l'installeur (`release.ps1`) pour mesurer le gain réel ; tester un téléchargement de bout en bout (renommer temporairement `src-tauri/resources/tts/voices` pour simuler un poste vierge) ; prévoir l'item changelog « installeur allégé, voix téléchargeables » ; si HuggingFace/alphacephei posent problème un jour, basculer les URLs du manifeste vers des assets d'une release GitHub dédiée.

### 2026-07-05 — Vérification changelog 1.0.0 + posts d'annonce forum (FR/EN)

**Contexte** : préparation de l'annonce publique de la v1.0 (passage 0.9.4 → 1.0.x) sur les forums LMU. Audit de l'entrée changelog 1.0.0 (`src/lib/changelog.ts`) contre l'état réel du code (routes, `overlays.ts`, README).

- ✅ **Changelog 1.0.0 complété** (2 items joueur manquants, ×4 langues) : **ingénieur de course vocal / spotter** (annonces automatiques + commandes vocales offline Vosk + catalogue personnalisable — l'item « Live voice coaching » ne couvrait que le push-to-talk coach) et **page Profil** (heatmap d'activité + régularité).
- ✅ **README corrigé** : « 16 overlays » → **23** (compte réel de `OverlayId` dans `src/lib/overlays.ts` ; le « 20+ » du changelog était correct).
- ✅ **Posts d'annonce v1.0 rédigés** (FR + EN) pour les forums LMU — ton « pilote débutant + codeur débutant, seul avec l'aide de l'IA », remis dans la conversation (non versionnés).
- 📋 **Prochaine étape** : penser à une entrée changelog pour la prochaine release (les travaux en cours — coach par virage P2/P3/P4, MoTeC, pit loss, rival — ne sont pas couverts par l'entrée 1.0.0).

### 2026-07-05 — Documentation de release + ajout de données (`RELEASE.md`)

**Livré** : nouveau fichier **`RELEASE.md`** à la racine, doc opérationnelle vérifiée contre
le code, en deux parties :
- **A. Sortir une version** : `version.json` (source unique ; `build.rs` synchronise
  package.json/Cargo.toml/tauri.conf.json + injecte `APP_VERSION`) ; procédure = bump →
  commit → `git tag vX.Y.Z` → push (déclenche `.github/workflows/release.yml` : fetch
  Piper/Vosk → build `--features stt` → **release brouillon** signée + `latest.json`) →
  publier ; secrets (`TAURI_SIGNING_PRIVATE_KEY` = `_lmu_updater.key`) ; build local
  (`tauri:build` vs `:stt`, sortie `target/release/bundle/nsis/…setup.exe`) ; auto-update
  (endpoint GitHub `latest.json` + pubkey) ; checklist.
- **B. Ajouter des données/assets** : voiture (`public/data/cars.json`), circuit
  (`public/data/circuits.json`), logo (`public/logos/`), image voiture (`public/cars/`,
  slug `.webp/.png/.svg`, scripts `process_cars*.py` / `gen-car-placeholders.mjs`), volant
  (`public/steering_wheels/` + `src/lib/steeringWheels.ts`, `optimize-steering-wheels.py`),
  drapeau (`public/flags/<iso>.png`), élévation (`trackElevation.json`), version de jeu
  (auto-détectée) + tableau récap « quel fichier pour quoi ».

**📋 Prochaine étape** : prêt pour la V1.0 (cf. checklist §A.6 de `RELEASE.md`).

### 2026-07-05 — Analyse : sortir les voix TTS/STT de l'installeur (lecture seule, aucun code modifié)

Question : l'installeur pèse 650 Mo — proposer les voix en option et les télécharger au premier lancement ?

- ✅ **Diagnostic** : ~890 Mo de ressources bundlées = TTS Piper 553 Mo (moteur 38 Mo + **9 voix .onnx ≈ 516 Mo**, 4 langues) + STT Vosk ~335 Mo (4 modèles ≈ 282 Mo + DLL ≈ 53 Mo). Un utilisateur n'a besoin que d'1 langue (~61 Mo TTS + ~66 Mo Vosk) → ~85 % du poids est inutile pour chacun.
- ✅ **Faisable et recommandé** : téléchargement **in-app au premier usage** (pas une option NSIS). Le code s'y prête déjà : `tts.rs` scanne des dossiers candidats (`tts_bases()`) → ajouter `app_data_dir` est trivial ; le repli voix navigateur existe déjà si les fichiers manquent ; `scripts/fetch-piper.ps1` contient déjà les URL HuggingFace. Bonus majeur : les MàJ auto (updater) ne repousseront plus 650 Mo à chaque version.
- ✅ **Garder bundlés** : `piper.exe` + espeak-ng-data (38 Mo) et les DLL Vosk (53 Mo) — télécharger des exécutables au runtime = risque antivirus/SmartScreen ; seuls les modèles `.onnx`/Vosk (données) sont téléchargés. Installeur cible ≈ 100 Mo.
- 📋 **Prochaine étape** (si validé) : héberger les modèles en assets d'une release GitHub dédiée (URLs stables + SHA-256) ; commande Rust de téléchargement avec progression ; ajouter `app_data_dir` aux bases TTS/STT ; UI Config « Télécharger la voix (61 Mo) » par langue + invite au premier lancement.

### 2026-07-05 — Audit complet de l'application (lecture seule, aucun code modifié)

Tour d'horizon en profondeur (frontend/UX, coach/spotter, backend Rust, i18n, chantier en cours) à la demande de l'utilisateur, en vue de l'adoption par d'autres joueurs. Constats principaux :

- ✅ **i18n exemplaire** : 1777 clés strictement identiques FR/EN/ES/DE ; 178 clés vocales à parité. Seules 9 strings en dur (aria-labels/titles, dont 7 en FR : `ScrollToTop.tsx`, `OverlayFrame.tsx`, `TrackMap.tsx:534`, `SetupCompare.tsx:352`).
- ✅ **Tests verts** : 121/121 (`npm test`), tsc/eslint/build/cargo check OK. Chantier coach P0→P4 + P5.5 quasi complet ; **P5.3 (stint) et P5.4 (risque) = stubs** (~40 %, logique métier manquante).
- ❌ **Découvrabilité** : `/changelog` n'est accessible que via un lien dans Config (aucune entrée Header/Footer) ; `/records` absente du menu (le libellé « records » du menu pointe `/`) ; 6 raccourcis globaux (Alt+S/M/R/T/C/O) documentés nulle part hors Config ; entrée « Références » disparaît silencieusement si ohne_speed OFF.
- ❌ **Robustesse backend** : `indexer.rs:273` et `:827` (`unwrap()` sur chemin/read_dir → crash si dossier résultats invalide) ; erreurs HTTP IA remontées en string (`ai.rs:183`, 401/429/5xx indistinguables) ; parseur MoTeC `.ld` (`motec.rs`) jamais validé sur fichier réel.
- ⚠️ **Dette** : Config.tsx (2312 l.) + ConfigV2.tsx (2113 l.) coexistent ; ~3000 insertions non commitées (monolithe) ; `driving.ts` = stub inutilisé ; pas de corpus d'or annoté pour le coach (spec §14 point 6).
- Rapport détaillé + recommandations d'adoption livrés en conversation (session du 2026-07-05).

✅ **Suite immédiate (même session)** : lien « Notes de version » ajouté au Footer (`Footer.tsx`, clé i18n `changelog.title` existante ×4) → le Changelog est désormais découvrable ; commit + push de tout le chantier en cours (demande utilisateur).

📋 **Prochaine étape** : corriger les 2 `unwrap()` d'`indexer.rs`, ajouter une modale « Raccourcis clavier », finir ou masquer P5.3/P5.4 (toggles sans effet).

### 2026-07-03 — T13 #157 (fuel-to-end) + #161 (install plugin) + #150 (silence en freinage)

**Trois items T13, choix utilisateur** (#161 « en prévenant l'utilisateur » = pas d'install silencieuse).

**#157 — « Carburant pour finir » avec réserve** :
- ✅ **`strategy.ts`** : `fuelToEnd(snapshot, reserveLaps)` (litres à ajouter avec réserve, suffisant ?, marge en tours) + type `FuelToEnd`.
- ✅ **`spotter.ts`** : `case "fuel"` enrichi (`computeStrategy` + `fuelToEnd`) → « il te faut X L de plus » / « assez, marge N tours » ; repli sur l'autonomie brute. Param `fuelReserveLaps` sur `buildAnswer`.
- ✅ **Store** `fuelReserveLaps` (clé `fuel_reserve_laps`, défaut 1) + **Config** (champ, section Spotter) + `useSpotter` le passe. **i18n ×4** (`spFuelShort`/`spFuelToEnd`/`config.fuelReserve*`).

**#161 — Installation auto du plugin (avec confirmation)** :
- ✅ **Rust `install_plugin(lmu_path, app)`** (`system.rs`) : résout le **DLL bundlé** (ressource Tauri) → copie dans `<lmu>/Plugins/` (créé au besoin). Enregistré `lib.rs`. `cargo check` ✅.
- ✅ **`api.ts`** `system.installPlugin` + **`Live.tsx`** : bouton « Installer automatiquement » en tête du `PluginInstallGuide`, **`confirmDialog` avant** toute écriture (dossier du jeu), toast succès/échec, repli sur le guide manuel. **i18n ×4** (`pluginInstallAuto/AutoConfirm/Ok/Err`).

**#150 — Silence en zone de freinage/virage** :
- ✅ **`driving.ts`** : `inCriticalZone(brake, steer)` (frein > 0,5 **ou** braquage > 0,4).
- ✅ **`Live.tsx` `useVoiceCallouts`** : import `speak as rawSpeak` + wrapper local `speak` — les callouts **non-critiques** sont mis en file en zone critique et **rejoués à la sortie** (péremption 4 s) ; les `critical` (drapeaux, pénalités, dégâts, carburant) passent toujours.

**✅ Validé** : **`npm test` = 121/121** (+10 : `fuelToEnd`, `inCriticalZone`), `tsc -b` ✅, `eslint` ✅,
`cargo check` ✅, `npm run build` ✅.

**⚠️ Réserves** : #157 réserve globale (pas par circuit). #161 nécessite le **dossier LMU connu**
(sinon bouton masqué → guide manuel) et un **rebuild** pour que `install_plugin` existe ; écriture
dans le dossier du jeu **uniquement après confirmation**. #150 seuils frein/braquage à confirmer
en piste ; les commandes vocales du spotter restent immédiates (seuls les callouts **auto** sont différés).

**📋 Prochaine étape** : T13 quasi épuisé (reste #153 compounds, #156 météo, #159 compte à rebours,
#160 incidents — plus spécialisés). Sinon autre thème (T9 stats, T11 stratégie) ou pause.

### 2026-07-03 — T13 #148 (attack/defend) + #149 (multiclasse) : commande vocale « Rival »

**Contexte** : les deux items portent sur le **rival le plus proche** → livrés ensemble via
une commande spotter « Rival » (choix utilisateur : #148 + #149, pas #154/#158).

**Livré** :
- ✅ **`rival.ts` (pur, testé)** : `nearestRival` (voiture la plus proche devant/derrière dans
  3 s) ; `classRelation` (#149 : `same`/`faster`/`slower`/`other`, via `classOrder` de `utils.ts`
  — pas de 6ᵉ copie) ; `sectorEdge` (#148 : compare tes `last_sectors` aux secteurs du rival →
  secteur le plus fort/faible) ; `buildRivalInfo` (synthèse).
- ✅ **Commande spotter `rival`** : intention + grammaire ×4 (« rival », « bagarre », « battle »,
  « duel »…) + `case "rival"` dans `buildAnswer` assemblant côté/écart + classe + forces secteur.
- ✅ **i18n ×4** : `live.spRival*` (8 clés) + `config.spotterCmdRival` + `spotterTalkCommands`.
- ✅ **Validé** : **`npm test` = 111/111** (+17 : `classRelation`, `sectorEdge` fort/faible/vide,
  `nearestRival`/`buildRivalInfo` côté+classe+secteur+aucun-rival), `tsc -b` ✅, `eslint` ✅,
  `npm run build` ✅.

**⚠️ Réserve** : #148 compare **par secteur** (S1/S2/S3), pas par virage (pas de télémétrie du
rival exposée) ; faster/slower ne s'affiche que si les deux classes sont dans `classOrder`
(sinon « autre classe »). Commande vocale → nécessite le build STT.

**📋 Prochaine étape** : T13 quasi épuisé côté « faisable sans télémétrie rival ». Restant utile :
#150 (silence dans les virages), #156 (prédiction météo), #159 (compte à rebours emplacement).
Sinon autres thèmes (T9 stats, T11 stratégie) ou pause.

### 2026-07-03 — T13 #152 : **benchmark automatique du temps d'arrêt** (affine #151)

**Contexte** : complément de #151. Au lieu d'une perte au stand estimée à la main, on la
**mesure automatiquement** à chaque arrêt et on l'applique par circuit×voiture.

**Livré** :
- ✅ **`pitLoss.ts` (pur, testé)** : `computePitLoss(inLapS3, outLapS1, refS3, refS1)` = surplus
  du S3 d'entrée + du S1 de sortie vs meilleurs secteurs (filtré 5–120 s) ; `PitLossTracker`
  (machine à états : entrée stands → clôture in-lap [saisit S3] → clôture out-lap [saisit S1] →
  perte) alimenté par instantané/trame.
- ✅ **`usePitLoss.ts`** (monté App) : abonné `live.onData`, alimente le tracker, **enregistre**
  la perte mesurée par combo + **applique** la perte connue au changement de combo. Toast à la mesure.
- ✅ **Store** : `pitLossByCombo` (persisté `pit_loss_map`) + `recordPitLoss`/`applyPitLossForCombo` ;
  la mesure met à jour `pitLossSeconds` → **#151 utilise la vraie valeur**.
- ✅ **i18n ×4** : `live.pitLossMeasured` + `config.pitLossDesc` (mention « mesuré automatiquement »).
- ✅ **Validé** : **`npm test` = 94/94** (10 nouvelles : `computePitLoss` bornes + `PitLossTracker`
  séquence d'arrêt complète / sans arrêt), `tsc -b` ✅, `eslint` ✅, `npm run build` ✅.

**⚠️ Réserve** : l'attribution S3/S1 suppose l'entrée pit en fin de tour et la sortie en début
de tour suivant (cas standard LMU) ; un box très en amont/aval pourrait décaler la mesure — le
filtre 5–120 s écarte les valeurs aberrantes. Passif : ne mesure que quand le flux live tourne.

**📋 Prochaine étape** : autres briques T13 — #149 messages multiclasse, #148 attack/defend,
ou #154/#158 (suivi des arrêts adverses).

### 2026-07-03 — Backlog remis au propre + **T13 #151 (prédiction position sortie stands)**

**1) Mise au propre du suivi** (T7/T13/T14) : le backlog surestimait le « restant ».
Bannières de statut ajoutées + marqueurs corrigés :
- **T7 (Télémétrie)** ≈ **70 % FAIT** — #79 lecteur DuckDB ✅, #93 AI Coach ✅ (+ coach P0→P5).
  Restant réel : export MoTeC (#80), PDF (#89), comparaison pros (#91), ghost 3D. #78 `.bt` sans objet.
- **T13 (Spotter avancé)** = surtout à faire ; déjà couvert : #155 variantes ✅, #157/#160 partiels.
- **T14 (Overlays)** = base **faite par la Phase 9** (figée) ; l'expansion (radar, ping…) reste parquée.

**2) T13 #151 — Prédiction de position à la sortie des stands** (première brique T13) :
- ✅ **`spotter.ts`** : fonction **pure** `predictPitExit(data, pitLossSec)` — les voitures **du
  même tour** dont l'écart derrière est `< pitLossSec` passent devant → `{currentPos, newPos, lost}`.
  Nouveau `case "pit"` dans `buildAnswer` (param `pitLossSec`, défaut 25).
- ✅ **`spotterCommands.ts`** : intention **`pit`** + grammaire ×4 langues (« stand », « pit »,
  « boxes », « box ») + ordres de matching/affichage.
- ✅ **`useSpotter.ts`** : passe `pitLossSeconds` (store) à `buildAnswer`.
- ✅ **Store** `pitLossSeconds` (clé `pit_loss_seconds`, défaut 25) + **Config** : champ numérique
  (section Spotter) + libellé commande `spotterCmdPit`.
- ✅ **i18n ×4** : `live.spPitExit`/`spPitKeep`, `config.spotterCmdPit`, `config.pitLoss`/`pitLossDesc`,
  + `spotterTalkCommands` mis à jour.
- ✅ **Validé** : **`npm test` = 84/84** (10 assertions `predictPitExit` : sauts même tour, filtrage
  lapped, perte faible/forte, pas de joueur→null), `tsc -b` ✅, `eslint` ✅, `npm run build` ✅.

**⚠️ Réserve** : `pitLossSeconds` est un **estimé global configurable** (défaut 25 s) — la vraie
perte varie par circuit ; la mesure auto (#152 benchmark temps d'arrêt) l'affinera plus tard. La
commande vocale « Stand » nécessite le **build STT** (`tauri:build:stt`) comme les autres commandes
push-to-talk ; sans STT, seules les touches Statut/Mute/Répète répondent.

**📋 Prochaine étape** : autres briques T13 au choix — #152 benchmark temps d'arrêt (affine #151),
#149 messages multiclasse, ou #148 attack/defend.

### 2026-07-03 — Décision : **Phase 9 (Overlays in-game) figée** (conservée, non développée)

**Décision (utilisateur)** : on **arrête de développer** la Phase 9. ⚠️ Précision importante :
les overlays **existent déjà, fonctionnent et sont livrés en l'état** (page `/overlays`,
fenêtre transparente, 9 widgets, drag, persistance ; opérationnels en **borderless**). On ne
les **retire pas** — on **cesse de les finir/enrichir** (« Itération 1 » stoppée). Statut =
**figé**, pas « supprimé ».

**Motifs** :
1. **Limite technique de l'approche** : une fenêtre Tauri transparente always-on-top ne
   s'affiche **que si LMU tourne en borderless/fenêtré**, pas en **plein écran exclusif**
   (mode courant). Overlayer le plein écran exclusif exigerait une injection/hook DirectX
   — hors de portée de l'archi Tauri (ce serait un sous-projet distinct).
   pilotes utilisent déjà. Peu de valeur à refaire un énième widget delta/pneus.

**Conséquences** : le **plan principal (phases 0→8) est considéré comme complet** pour la
V1.0 ; la Phase 9 n'est plus un pré-requis. L'alternative « plugin SimHub » (§7, sous-projet
C# séparé) reste l'idée de repli si le besoin d'overlay in-game revient plus tard.

**📋 Prochaine étape** : app **livrable** (phases 0→8 + coach P0→P5 + tests §14). Restant =
backlog **optionnel** T1→T16 (le plus rentable : responsive T3/T4, tests T2, télémétrie/stats
T7/T9) + validation terrain du coach. Aucun chantier obligatoire pour la V1.0.

### 2026-07-03 — Coach par virage : §14 — **infra de test commitée** (`npm test`)

**Contexte** : après P5, choix de **boucler le coach par §14** (« tests sans rouler »).
Objectif : transformer les smoke tests jetables (esbuild+node one-offs) en **suite de
régression permanente**, commitée et exécutable, sans framework lourd.

**Livré** (`src/lib/coach/testkit/`) :
- ✅ **`assert.ts`** : micro-lib d'assertions (compteurs partagés + `report()` code de sortie).
- ✅ **`replay.ts` (§14.2)** : harnais de rejeu du **module pur** — `replayEngine(frames, ref?)`
  passe des `CoachFrame` dans `stepCoach` et récolte les événements (corner-passed, lap-completed…) ;
  `refFromLapFrames` bâtit une réf `ghost` depuis le 1ᵉʳ tour auto-détecté (`buildRefPayload`).
- ✅ **`synth.ts` (§14.3)** : fixtures déterministes — `synthMeasurement` (mesure alignée sur
  sa réf, mutée champ par champ) ; `synthSession(nLaps)` (frames 20 Hz d'un circuit à virages,
  profil trapézoïdal + rampes de frein) ; mutations `noiseSpeed`/`duplicateFrames`/`shiftByOne`.
- ✅ **`record.ts` (§14.1)** : format **JSONL rejouable** (`serializeFramesJsonl`/`parseFramesJsonl`
  + `FrameRecorder` borné). Le branchement live (`live.onData → frameFromLive → rec.push`) +
  l'écriture disque restent une petite couche applicative à ajouter (non validable hors app).
- ✅ **Suites** : `pure.suite.ts` (consolide P5.1 heatmap, P5.3 stint, P5.4 risque, P5.5 ghost
  duckdb+ld) ; `coach.suite.ts` (**diagnostics §14.3** : décalage franc → 1 brake-timing au 2ᵉ
  passage, calibration < 3 → muet, inhibiteurs, sous-seuil ; **rejeu §14.2** : détection de
  virages + mesures avec réf ; **property tests §14.4** : bruit σ=0.5, frames dupliquées, shift
  → détection conservée ; round-trip JSONL).
- ✅ **Runner** `scripts/run-coach-tests.mjs` (esbuild bundle `run.ts` → node ; alias `@/` via
  tsconfig) + scripts **`npm test`** / `npm run test:coach`.
- ✅ **Validé** : **`npm test` = 74/74** ✅, `tsc -b` ✅, `eslint` ✅, `npm run build` ✅
  (le testkit n'est pas bundlé dans l'app — non importé par le code applicatif).

**Non fait (volontaire)** : §14.5 (abstraire `read_shm` Rust derrière un trait — refactor
backend, faible valeur immédiate) ; §14.6 **corpus d'or** (nécessite de **vrais**
enregistrements annotés — l'`record.ts` fournit le format, la capture live reste à câbler).

**📋 Prochaine étape** : coach **complet** (P0→P5 + infra de test §14). Options restantes :
corpus d'or §14.6), ou reprendre **Phase 9 Overlays** (plan principal, 🟠 Itération 1).

### 2026-07-03 — Coach par virage : P5.5 ghost — **support des DEUX formats** (`.duckdb` + `.ld`)

**Décision (choix utilisateur)** : garder **les deux** voies d'import ghost —
`.duckdb` (principale, format natif de l'app) **et** `.ld` MoTeC (secondaire, pour les
tours exportés depuis MoTeC i2). Le `.ld` avait été retiré à l'étape précédente ; il est
réintégré comme option, en plus du `.duckdb`.

**Livré** :
- ✅ **Rust `commands/motec.rs` réintégré** (parser `.ld` + commande `coach_parse_ld`,
  ré-enregistrée `mod.rs`/`lib.rs`) + `LdChannel`/`coachRef.parseLd` (`api.ts`). `cargo check` ✅.
- ✅ **`ghost.ts` unifié** : cœur commun `saveGhostFromBuffer` (buffer → `detectAllCorners`
  → `buildRefPayload(kind:"ghost")` → save) partagé par **deux constructeurs de tampon** :
  `buildLapBufferFromChannels` (`.duckdb`, canaux nommés) et `buildLapBufferFromLd` (`.ld`,
  résolution de noms + ré-échantillonnage + normalisation unités). Trois entrées :
  `importGhostFromDuckdb`, `importGhostFromLd`, et **`importGhost(path)`** qui **dispatche
  selon l'extension** (`.ld` → MoTeC, sinon `.duckdb`).
- ✅ **Config** : le dialog accepte **`duckdb` + `ld`** ; appel `importGhost` ; **i18n ×4**
  décrivant les deux formats (`.duckdb` recommandé, `.ld` MoTeC optionnel).
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, `cargo check` ✅, `npm run build` ✅, +
  **smoke test déterministe** (esbuild+node, **18 assertions**) couvrant **les deux voies**
  (`.duckdb` : rebase distance, frein %/gaz fraction→%, volant∈[-1,1], canal absent→0,
  no-speed→null, `pickBestLap` ; `.ld` : `resolveChannel`, frein fraction→80 %, gLat
  m/s²→g, lapTime, distance intégrée, m/s→km/h, no-speed→null).

**⚠️ Réserve** : seule la voie **`.ld`** garde la réserve « **parser binaire à valider
sur un vrai fichier** » (rebuild backend requis pour cette voie). La voie **`.duckdb`**
est entièrement validée et sans rebuild. En pratique, privilégier `.duckdb` ; `.ld` est
un bonus pour les utilisateurs MoTeC.

### 2026-07-03 — Coach par virage : P5.5 **pivoté vers `.duckdb`** (correction du format ghost)

**Motif** : l'app **n'utilise pas** le `.ld` MoTeC — sa télémétrie native est le
**`.duckdb`** (`UserData/Telemetry/`, lu partout via `telemetry.getChannels`). L'import
ghost initial (`.ld`, cf. entrée précédente) lisait donc un **format étranger** au flux
de données réel, non validable ici. Corrigé : le ghost s'importe désormais depuis un
**`.duckdb`** (un bon tour à soi d'une autre session, ou un tour de référence partagé) —
le même format que le reste de l'app.

**Livré** :
- ✅ **Supprimé** : `commands/motec.rs` (parser binaire), sa commande `coach_parse_ld`
  (retirée de `lib.rs`/`mod.rs`), le type `LdChannel` + `coachRef.parseLd` (`api.ts`).
  **Plus aucun code Rust ajouté par P5.5** → `cargo check` ✅ (le seul reste Rust de P5.5
  est l'`ORDER BY` ghost > best de `coach_ref_load`, conservé — toujours pertinent).
- ✅ **`ghost.ts` réécrit** : `buildLapBufferFromChannels(TelemetryChannelData)` (canaux
  `.duckdb` `Ground Speed`/`Brake Pos`/… → tampon 8-canaux ; distance rebasée à 0 ;
  frein/gaz normalisés en % ; volant → [-1,1] ; g/gear passthrough) ; `pickBestLap(meta)`
  (tour le plus rapide du fichier) ; `importGhostFromDuckdb(path, combo)` (getMeta →
  getChannels → tampon → `detectAllCorners` → `buildRefPayload(kind:"ghost")` → save).
- ✅ **Config** : dialog `.duckdb` (au lieu de `.ld`), `importGhostFromDuckdb` ; **i18n ×4**
  mis à jour (« tour de référence », `.duckdb`, plus de mention MoTeC/`.ld`).
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, `cargo check` ✅, `npm run build` ✅, +
  **smoke test déterministe** (esbuild+node, **18 assertions**) : `buildLapBufferFromChannels`
  (distance rebasée, lapTime = span, frein % passthrough, gaz fraction→%, volant∈[-1,1] plein
  échelle, gLat passthrough, canal absent→zéros, vitesse nulle→null, tour court→null) ;
  `pickBestLap` (plus rapide, ignore durée 0, vide→null).

**✅ Résultat** : P5.5 est maintenant **entièrement validable et collé au workflow réel**.
Plus de réserve « parser binaire non testé » ni de rebuild backend requis pour l'import
ghost (le seul rebuild restant concerne les tables coach des phases P4). Reste la
validation terrain (importer un vrai `.duckdb` en session et vérifier la réf ghost).

### 2026-07-03 — Coach par virage : P5.5 (ghost `.ld` MoTeC) implémenté — **Phase P5 terminée**

**Contexte** : dernier sous-item de P5. Import d'un tour « alien » MoTeC `.ld` comme
**référence coach de meilleur rang** (§2.2/§3.4). Architecture : **Rust parse le binaire
en canaux bruts** ; **TS réutilise le pipeline existant** (`detectAllCorners` +
`buildRefPayload(kind:"ghost")`) → zéro logique de format dupliquée, et la seule partie
non validable ici (le parsing binaire) est isolée. `buildRefPayload` acceptait déjà
`kind:"ghost"`.

**Livré** :
- ✅ **Backend Rust (rebuild requis)** : module `commands/motec.rs` — `parse_ld(&[u8])`
  (liste chaînée de canaux : offsets documentés `meta_ptr`@0x08, `data_ptr`/`n`/`freq`/
  `scale`/`dec`/`shift`, décodage int16/int32 mis à l'échelle + float16/float32, défensif
  bornes + garde anti-boucle) + commande `coach_parse_ld(path) -> Vec<LdChannel>`,
  enregistrée dans `lib.rs`. `cargo check` ✅.
- ✅ **`coach_ref_load`** : `ORDER BY` explicite **ghost > best > stale** (§3.4), puis
  `lap_time` — un ghost importé prime désormais sur le best du joueur.
- ✅ **`ghost.ts` (pur + orchestration, §14)** : `resolveChannel` (mapping noms de canaux
  par priorité, insensible casse) ; `buildLapBufferFromLd` (vitesse = canal maître →
  grille temporelle ; ré-échantillonnage linéaire des autres canaux ; **normalisation
  unités** : m/s→km/h, frein/gaz fraction→%, volant→[-1,1], accel m/s²→g ; distance =
  canal dédié monotone sinon intégration de la vitesse) ; `importGhostFromLd` (parse →
  buffer → `detectAllCorners` → `buildRefPayload(kind:"ghost")` → `coachRef.save`).
- ✅ **`api.ts`** : type `LdChannel` + `coachRef.parseLd(path)`.
- ✅ **Config UI** : ligne « Coach — importer un ghost (.ld) » (icône Upload, gated
  annonces) → dialog `.ld` sur le **combo actif** (`coachComboInfo()`, repli toast si aucun)
  → import + toast (virages + temps). + **i18n ×4** (`config.coachGhost*`/`ghost*`).
- ✅ **Validé** : `cargo check` ✅, `tsc -b` ✅, `eslint` ✅, `npm run build` ✅, +
  **smoke test déterministe** (esbuild+node, **19 assertions**) : `resolveChannel`
  (exact/priorité/miss) ; `buildLapBufferFromLd` (no-speed→null, longueur, lapTime, km/h,
  frein fraction→80 %, gaz %, volant∈[-1,1], distance intégrée, gear arrondi, m/s→km/h,
  canal distance rebasé, gLat m/s²→g).

**⚠️ Réserve majeure** : le **parsing binaire `.ld` n'a PAS été validé sur un vrai
fichier** (aucun `.ld` disponible dans cet environnement, app Tauri non lancée). Les
offsets et la mise à l'échelle suivent le format MoTeC documenté (réf. « ldparser »)
mais peuvent nécessiter un ajustement localisé (formule de scale, `mul` non appliqué,
dtype float16) au premier test réel. **Tout le reste** (mapping canaux→buffer, détection
virages, construction/priorité de la réf ghost, UI) **est validé** (smoke test + build).
Le mapping des noms de canaux est heuristique (LMU/rF2/MoTeC varient) — `resolveChannel`
couvre les noms usuels, à compléter si un export utilise d'autres libellés.

**📋 Prochaine étape** : **Phase P5 (Extensions) terminée** — P5.1 heatmap des pertes,
P5.2 inputs par virage, P5.3 coaching de stint, P5.4 risque + cible classe, P5.5 ghost
`.ld`. **Rebuild `npm run tauri:build:stt` requis** (nouveau code Rust `motec.rs`).
**Validation terrain à faire** : ghost `.ld` sur un vrai fichier + essai en session des
canaux stint/risque/cible-classe. Le plan Coach par virage (P0→P5) est **complet**.

### 2026-07-03 — Coach par virage : P5.3 (coaching de stint) + P5.4 (risque + cible classe) implémentés

**Contexte** : suite de P5. Deux extensions **entièrement frontend** (canaux coach
indépendants du diagnostic par virage), modélisées sur le pattern P4.2/Drill (module
**pur** + câblage service + hook + toggle Config + i18n ×4). Aucun code Rust touché →
pas de rebuild requis. Nouveaux codes widget `CoachMsgKind` (le widget applique l'accent
par défaut aux codes non stylés).

**P5.3 — Coaching de stint (§12 P2, différenciateur)** — livré :
- ✅ **`stint.ts` (pur, rejouable §14)** : `StintState` (`vmin`/virage du relais courant) ;
  `recordStintCorner` (dérive confirmée = médiane début vs médiane récente > max(2 km/h,
  2 %), **une alerte par virage et par stint**) ; `fuelAdvice` (lift & coast si FUEL SHORT
  + haute charge, cooldown 3 tours) ; `takeOutLapAdvice` (prudence pneus froids, 1×/sortie) ;
  `resetStint({outLap})`.
- ✅ **`service.ts`** : état `stint`/`stintActive` ; `recordStintCorner` sur `corner-passed` ;
  `computeStrategy(lastData)` chaque trame → `fuelAdvice` ; **front de sortie des stands**
  (`lastInPits && !inPits`) → `resetStint({outLap:true})` + `takeOutLapAdvice` ; reset au
  combo/start/stop ; `onCoachStint`/`setStintMode`/`coachStintActive`.
- ✅ **Hook `useCornerCoach`** : abonnement `onCoachStint` → speak `coach` + widget
  `coach-corner` (code = `adv.kind`) ; effet `setStintMode` reflétant le toggle.
- ✅ **Store `coachStint`** (clé `coach_stint`) + **Config ToggleRow** (icône Fuel, gated
  annonces) + **i18n ×4** (`vStintTireFade`/`vStintLiftCoast`/`vStintOutLap` + libellés
  éditeur + `config.coachStint*`) + enregistrement `voiceMessages` (groupe `corners`).
- ✅ **Smoke test déterministe** (esbuild+node, **24 assertions**) : dérive (tainted/vmin≤0
  null, stable null, drift au 4ᵉ passage = 10 km/h, 1×/virage, virages indépendants) ;
  lift & coast (gates + cooldown 3 tours) ; out-lap (consommé 1×) ; reset.

**P5.4 — Risque (track_limits) + cible de classe (§12 P3)** — livré :
- ✅ **`risk.ts` (pur, rejouable §14)** : `recordTrackLimit` (compteur cumulé amorcé au 1ᵉʳ
  appel, delta attribué au **dernier virage franchi** via `noteCorner` ; alerte « pas
  rentable » à ≥ 3 coupures/virage, 1×) ; `classTargetAdvice` (secteur où l'écart aux
  **meilleurs secteurs de la classe présente en session** est le plus grand ≥ 0,15 s,
  cooldown 5 tours) ; `resetRisk`.
- ✅ **`service.ts`** : `noteRiskCorner` sur `corner-passed` ; `recordTrackLimit(frame.trackLimits)`
  chaque trame ; helper `classBestSectors()` (min positif `last_sN` des standings de la
  classe du joueur, hors joueur) + `classTargetAdvice` sur `lap-completed` (vs `player.best_sectors`) ;
  `onCoachRisk`/`setRiskMode`/`coachRiskActive` ; reset combo/start/stop.
- ✅ **Hook + Store `coachRisk`** (clé `coach_risk`) + **Config ToggleRow** (icône ShieldAlert)
  + **i18n ×4** (`vRiskLimits`/`vClassTarget` + libellés + `config.coachRisk*`) + `voiceMessages`.
- ✅ **Smoke test déterministe** (esbuild+node, **16 assertions**) : amorçage compteur,
  attribution au dernier virage, alerte au 3ᵉ hit + 1×, reset delta<0 ignoré, virage
  `tainted` non attribué ; cible classe (pire secteur, écart 0,30 s, cooldown, secteurs
  nuls ignorés, sous-seuil null) ; reset.

**✅ Validé** : `tsc -b` ✅, `eslint` ✅, `npm run build` ✅ (P5.3+P5.4). **Aucun code Rust
touché → pas de rebuild requis.**

**⚠️ Réserves** : messages délivrés à des **moments intrinsèquement calmes** (sortie de
virage, ligne droite haute charge, franchissement de ligne) plutôt que via la machinerie
complète de fenêtre de délivrance (§1) — simple et robuste ; priorité `coach` (ne coupe
jamais le spotter). Attribution des coupures = **dernier virage franchi** (heuristique :
coupures en sortie) ; pas de position piste exacte. Cible de classe = `last_sN` des
standings (meilleurs secteurs récents des rivaux) — pas les secteurs théoriques absolus.
Stint et risque tournent **indépendamment** du Drill (chevauchement possible mais alertes
rares + cooldowns). Le « lift & coast » exige une conso mesurée (`computeStrategy` null en
début de session). Non branché en panneau Live dédié (widget overlay `cornercoach` partagé).

**📋 Prochaine étape** : **P5.5** — ghost `.ld` MoTeC comme référence coach (parser binaire
Rust + `kind='ghost'` + import UI). **Rebuild `npm run tauri:build:stt` requis** (code Rust).
⚠️ Parsing binaire à **valider sur un vrai fichier `.ld`** (non disponible dans cet env).

### 2026-07-03 — Coach par virage : P5.1 (heatmap des pertes) + P5.2 (inputs par virage) implémentés

**Contexte** : démarrage de la **phase P5** (extensions, spec §12/§13). Choix utilisateur :
« tout » → les 5 sous-items enchaînés. Cartographie préalable (4 agents) : découverte
que **plusieurs prérequis annoncés sont déjà acquis** — `track_points`+`track_dists`
(lap_dist par point) exposés en live, `analysis.ts` calcule déjà `timeLost`/virage, la
table `coach_ref` supporte déjà `kind='ghost'`. Frontend pur pour P5.1/P5.2 (0 code Rust).

**P5.1 — Heatmap des pertes (§12)** — livré :
- ✅ **`analysis.ts` (pur)** : `lossColor(loss)` (dégradé vert→jaune→rouge, plafond
  0,25 s ; `null`/≤0 gérés) + `lapLossHeatColors(analysis, n)` (couleur par index de
  trace, colorée par virage du point de freinage au virage suivant ; `null` sans réf.).
- ✅ **`TrackMap.tsx`** : prop `heatColors?: (string|null)[]` qui, si fournie, remplace
  la coloration accél./frein/coast dans `stateOf` (ajoutée aux deps du memo `paths`).
- ✅ **`TelemetryView.tsx`** : état `mapLoss` + memo `lossHeat` + bouton toggle « Pertes »
  (gated sur `analysis.hasRef`) avec swatch dégradé + légende à niveau/perte ; branché
  `heatColors={mapLoss ? lossHeat : undefined}`.
- ✅ **i18n ×4** : `telemetry.lossHeat/lossHeatHint/lossLegendOk/lossLegendBad`.
- ✅ **Smoke test déterministe** (esbuild+node, **21 assertions**) : `lossColor` (bornes,
  clamp, hex valides, jaune médian), `lapLossHeatColors` (longueur, coloration par
  segment, gain→vert, hors-virage→null, sans réf.→null).

**P5.2 — Inputs superposés par virage (§12)** — livré (réutilise l'existant) :
- ✅ **`TelemetryView.tsx`** : helper pur module `cornerZoomWindow(dist, brakeIdx, apexIdx)`
  (fenêtre [freinage−40 m ; apex+150 m]) ; état `focusCorner` ; **barre de chips T1..Tn**
  (+ « Tout » reset) au-dessus des graphes qui `setZoom` sur la fenêtre du virage (zoom X
  partagé par tous les uPlot) ; zones à travailler teintées rouge ; wrapper `onChartZoom`
  (zoom par glisser efface la sélection) ; **deep-link `?corner=N`** (effet une-fois qui
  zoome à l'ouverture) ; **clic sur un virage de « Analyse assistée » → zoome les graphes**
  (en plus de déplacer la tête de lecture).
- ✅ **i18n ×4** : `telemetry.cornerZoom/cornerZoomAll/cornerZoomFocus/cornerZoomSeek`.

**✅ Validé** : `tsc -b` ✅, `eslint` ✅, `npm run build` ✅ (P5.1+P5.2). **Aucun code Rust
touché → pas de rebuild requis.**

**⚠️ Réserves** : la heatmap et les chips virages exigent une **référence** (comparaison
active) pour être pertinentes — sans réf., `lossHeat=null` (bouton masqué) et les chips
zooment mais sans coloration de perte. Le deep-link `?corner=N` cible la vue télémétrie
locale ; brancher un lien depuis le **rapport de session live** (page Live, P4.1) reste à
faire (le coach live n'a pas le chemin `.duckdb`). Chips gated sur `data.dist.length>0`
(axe distance) — en axe temps pur, pas de chips.

**📋 Prochaine étape** : **P5.3** — coaching de stint (dérive Vmin/virage au fil du relais
+ lift&coast si FUEL SHORT), puis **P5.4** (risque track_limits + cible classe) et **P5.5**
(ghost `.ld` MoTeC — rebuild requis). Cf. entrées suivantes.

### 2026-07-03 — Coach par virage : P4.3 (banque de phrases LLM à slots + « pourquoi ? » vocal) implémenté

**Contexte** : fin de la phase P4. Deux briques indépendantes de la spec : (1) §10
**banque de phrases LLM à slots** — sortir la formulation des gabarits déterministes
sans jamais mettre un appel LLM sur le chemin critique (« la latence est LE
problème », §10) ; (2) §12 **« pourquoi ? » vocal** — après un callout, `Alt+C`
« pourquoi ? » répond avec le diagnostic chiffré du virage.

**Décisions (validées)** :
- Banque **par (virage, diagnostic)** clé (code, sign, n° macro | générique). Les
  chiffres réels **ne transitent jamais par le modèle** : le LLM ne produit que des
  gabarits à slots (`{{d}}` mètres/km·h⁻¹, `{{n}}` virage) remplis **en code** au
  franchissement → garantie mécanique du « le LLM ne recalcule rien » (§10).
- **Un seul appel batch** par combo circuit×voiture **× langue**, déclenché au
  changement de combo (mode actif) ou à la demande (Config). Cache SQLite ;
  invalidation par `ref_key = classe#{virages macro}` (la réf change les *chiffres*,
  remplis en code, pas la *formulation* → pas de régénération au moindre best).
- Repli **toujours** sur le gabarit i18n déterministe (mode off, virage non couvert,
  slot vide, génération échouée) — le coach ne se tait jamais faute de banque.
- « pourquoi ? » = **enrichissement du PTT existant** (`useCoachVoice`, `Alt+C`) : pas
  de nouveau raccourci ni de détection d'intention. Les N derniers diagnostics sont
  injectés au contexte live → le LLM peut expliquer un callout avec ses chiffres.

**Livré** :
- ✅ **Backend (Rust, rebuild requis)** : table `coach_phrasebank` (`db.rs`, PK
  combo×langue, `ref_key` + `variants` JSON opaque) + 3 commandes `commands/coach.rs`
  (`coach_phrasebank_load`/`_save` upsert/`_clear`), enregistrées dans `lib.rs`.
  `cargo check` ✅.
- ✅ **`phrasebank.ts` (pur, rejouable §14)** : catalogue `DIAG_SITUATIONS` (10
  situations = 9 diagnostics, `brake-timing` dédoublé par sens) ; `buildPhraseBank`
  (index (code,sign,n)) ; `resolvePhrase` (préférence **spécifique** virage →
  **générique**, **rotation** des variantes, `fillSlots`, slot non substitué →
  `null`) ; `phrasebankRefKey` ; `parse`/`serialize` tolérants ; `isDiagCode`.
- ✅ **`ai/phrasebank-gen.ts`** : `buildPhrasebankPrompt` (langue + règles radio +
  situations + virages macro nom/tip) → **1 appel batch** ; `extractJsonArray`
  (tolère fences markdown **et troncature** = referme au dernier objet complet) ;
  `generatePhrasebank` filtre sur le catalogue.
- ✅ **`coachPhrasebank.ts` (orchestration)** : `applyOrGeneratePhrasebank` (cache
  SQLite compatible → sinon génère+persiste si Coach IA configuré → sinon repli) +
  `clearPhrasebankForCurrentCombo`. Anti-doublon (combo×langue×refKey).
- ✅ **`service.ts`** : état banque + `uidToMacroN` (recalculé au combo/à la charge
  de réf) + `setCoachPhraseBank`/`resolveCoachPhrase`/`coachComboInfo` ; anneau
  `recentDiags` (6) + `coachRecentDiagnostics` (§12). Reset au combo/start/stop.
- ✅ **Hook `useCornerCoach`** : `resolveCoachPhrase(msg) ?? t(live.…)` dans les
  handlers speak **et** verdict de drill (le widget porte le même texte + magnitude
  exacte) ; effet dédié (gated `coachPhrasebank`) qui charge/génère au `combo-changed`.
- ✅ **Hook `useCoachVoice`** : bloc « Recent per-corner coaching » (diagnostics
  chiffrés récents) joint au contexte du PTT → « pourquoi ? » répond avec les chiffres.
- ✅ **Store + Config** : `coachPhrasebank` (clé `coach_phrasebank`) + `setCoachPhrasebank` ;
  **ToggleRow** « Coach — phrases variées (IA) » + boutons Générer/Effacer (gated).
- ✅ **i18n ×4** : `config.coachPhrasebank*` + `phrasebankGenerate/Clear/GenOk/GenErr/NoCombo/Cleared`.
- ✅ **Validé** : `cargo check` ✅, `tsc -b` ✅, `eslint` ✅, `npm run build` ✅, +
  **smoke test déterministe** (esbuild + node, **36 assertions**) : `fillSlots`/slots
  manquants, `situationFor`/`isDiagCode`, `buildPhraseBank` (entrées vides ignorées),
  `resolvePhrase` (spécifique>générique, rotation, slot manquant→null, code absent→null),
  `phrasebankRefKey` (tri/ignore null/sensible à la classe), parse/serialize tolérants,
  `extractJsonArray` (fences + **troncature**).

**⚠️ Réserves** : la génération est **automatique** au changement de combo quand le
mode est actif (comportement §10 « à l'activation du mode sur un combo ») → 1 appel
LLM par nouveau combo tant qu'aucune banque compatible n'est en cache ; best-effort
(échec = repli i18n silencieux). La banque est **par langue** : changer de langue
régénère au combo suivant (effet re-déclenché sur `lang`, mais pas re-généré pour le
combo courant tant qu'il ne change pas). Le **seuil abaissé** en Drill (§11, réserve
P4.2) reste non câblé. « pourquoi ? » n'a **pas** de détection d'intention dédiée : le
contexte des diagnostics récents est joint à **toute** question PTT (léger, utile).
Pas de branchement panneau complet page Live. Les tips ApexPoints nourrissent le
prompt de génération mais **pas** de transcript vidéo injecté (matière §10 optionnelle).

**📋 Prochaine étape** : **Phase P4 terminée**. Suite au choix — **P5** (ghost `.ld`,
coaching de stint, heatmap des pertes, inputs par virage, coaching du risque) ou **T**
(infra de test sans rouler §14 : enregistreur de frames JSONL + rejeu). Rappel :
**rebuild `npm run tauri:build:stt`** requis (nouvelle table Rust `coach_phrasebank`).

### 2026-07-03 — Coach par virage : P4.2 (mode Drill : entraînement ciblé + toggle Config) implémenté

**Contexte** : suite de P4.1. Le **mode Drill** (§8/§11) transforme le coach en
*entraîneur ciblé* : sur 1-2 virages-chantiers **seulement**, le budget nominal
(3 msg/tour) saute et le coach donne un retour à **chaque** passage — repère « ton
virage » avant, verdict + compteur de réussites après ; silence partout ailleurs.
**Décision (validée)** : sélection des virages = **auto** (les *objectifs* chroniques
déjà calculés par P4.1, §11 « le coach propose »), activée par un simple **toggle
Config** ; pas de sélecteur manuel (= P7, différé). Le coach reste headless.

**Livré** — module **pur** + câblage service (aucun backend touché cette fois) :
- ✅ **`drill.ts` (pur, rejouable §14)** : compteurs par virage (série/réussites/total,
  `setDrillTargets` **conserve** les compteurs des virages toujours ciblés) ·
  `buildDrillPredictTargets` (ancre chaque virage à sa fenêtre dense → `PredictiveTarget`
  `vDrillNext`) · `recordDrillPass` (muet → non compté ; propre → `vDrillClean` puis
  `vDrillStreak` avec compteur ; fautif → série cassée + verdict = le diagnostic chiffré,
  réutilise `voiceKeyForDiag`).
- ✅ **`predictive.ts`** : `stepPredictive(..., fadeMax=Infinity)` — le Drill répète le
  repère à **chaque** tour (pas de fade, contrairement à la Découverte).
- ✅ **`service.ts`** : état Drill + `setDrillMode(active)` (corners = objectifs) ·
  `runDiagnostic` court-circuite la pédagogie nominale et route vers `recordDrillPass` ·
  ordonnanceur prédictif Drill dédié (`drillPredict`, réutilise les canaux `onCoachPredict`/
  `onPredictTargets` = pré-synthèse TTS gratuite) · reset combo/start/stop · listener
  `onCoachDrillVerdict` + getters `coachDrillActive`/`coachDrillCounts`. L'historique
  (progression P4.1) continue d'accumuler pendant le drill.
- ✅ **Hook `useCornerCoach`** : prononce le verdict (priorité `coach`, miroir widget —
  propre = vert « validé », fautif = accent + détail chiffré) ; effet dédié qui reflète
  l'interrupteur Config dans `setDrillMode` (actif seulement si la voix l'est).
- ✅ **Store + Config** : `coachDrill` (clé `coach_drill`) + `setCoachDrill` ; **ToggleRow**
  « Coach — mode Drill » dans la carte Audio/Voix (gated sur les annonces).
- ✅ **i18n ×4** : `vDrillNext`/`vDrillClean`/`vDrillStreak` (+ `vmWhen` + registre
  `voiceMessages` groupe `corners`, personnalisables) + `config.coachDrill*`.
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, `npm run build` ✅, + **smoke test déterministe**
  (esbuild + node, **24 assertions**) : `setDrillTargets` (borne 2, conservation/oubli/init),
  `recordDrillPass` (hors-cible/muet null, clean→streak, streak c=2, fautif→diagnostic +
  détail chiffré + reset série, total/made), `buildDrillPredictTargets` (ancrage brakeDist,
  tri, cible sans fenêtre ignorée).

**⚠️ Réserves** : le « seuil abaissé » sur les virages drillés (§11) n'est **pas** câblé
— le drill donne un feedback **systématique** (chaque passage) mais garde les seuils
nominaux du diagnostic ; abaisser le seuil par virage exigerait un flag jusqu'à
`diagnoseCorner` (reserve P4.3/P5). Sans **objectifs** chargés (combo neuf, aucun
historique), le drill s'active mais n'a **aucune cible** tant qu'une session n'a pas
alimenté `corner_history` → repli silencieux (pas de faux repère). Sélecteur **manuel**
de virages = non fait (décision : auto ; UI dédiée = P7). Callout « ton virage » sans
marqueur de panneau (générique) — l'enrichissement ApexPoints (`vDrillNext` + marker) est
possible mais non retenu ici. Pas de branchement panneau complet page Live (idem P4.1).

**📋 Prochaine étape** : **P4.3** — **banque de phrases LLM à slots** (§10 : un seul appel
batch par combo, variantes par (virage, diagnostic), slots `{delta}/{vmin}/{ref}` remplis
en code → zéro appel sur le chemin critique) + **« pourquoi ? » vocal** (`Alt+C` après un
callout → le LLM répond avec le diagnostic chiffré + les N derniers `corner-passed`, §12).
Rappel : **rebuild `npm run tauri:build:stt`** toujours requis (backend P4.1 : table
`corner_history` + commandes `coach_history_*`) — P4.2 n'a touché **aucun** code Rust.

### 2026-07-03 — Coach par virage : P4.1 (apprentissage : objectifs + rapport 1+1+1 + corner_history + rappel) implémenté

**Contexte** : début de la phase P4 (apprentissage §11). Fermer la boucle **conseil →
pratique → rapport → objectif** : mémoriser la progression **par virage** d'une session
à l'autre, débriefer au retour aux stands (« 1+1+1 »), et **rappeler** le chantier au
prochain roulage sur le combo. Premier morceau de P4 (Drill = P4.2, banque LLM = P4.3).

**Livré** :
- ✅ **Backend (Rust, rebuild requis)** : table `corner_history` (`db.rs`, une ligne par
  virage × session : `passes`, `median_dt`, `iqr_dt`, `success_rate`, `best_dt`,
  `session_at` commun au débrief) + 2 commandes `commands/coach.rs` — `coach_history_upsert`
  (batch, `session_at` = horloge mur, **purge 30 sessions/combo**) et `coach_history_load`
  (trié `session_at` ↑). Enregistrées dans `lib.rs` ; wrappers + type `CornerHistoryRow`
  dans `api.ts` (`coachRef.historyUpsert/historyLoad`). `cargo check` ✅.
- ✅ **`history.ts` (pur, rejouable §14)** : accumulateur de session (`recordPass`,
  `passFromResult` = ne compte que les passages **avec réf, non muets**), résumé par
  virage (`summarizeSession` : **pace** = Δt médian, **constance** = IQR, **taux de
  réussite** = % `none`, ≥ 3 passages sinon bruit) → `toHistoryRows` ; agrégation
  inter-sessions `buildProgression` (dernière valeur + **tendance** = pente OLS du Δt
  médian sur 5 sessions). Stats robustes (`median`/`iqr` par quantiles interpolés/`slope`).
- ✅ **`report.ts` (pur)** : `buildSessionReport` = rapport **« 1+1+1 »** (progrès =
  plus gros gain vs dernière session persistée · chantier = pire virage restant, pace vs
  **constance** si IQR domine · cap = prochain palier ohne_speed), `buildRecall` (chantier
  du dernier passage), `pickObjectives` (1-2 faiblesses chroniques structurées), `nextCapMs`
  (palier de temps juste sous le best). Δt négatif (réf courte/périmée) jamais compté faiblesse.
- ✅ **`service.ts`** : accumule les passages au diagnostic ; **débrief au front d'entrée
  aux stands** (`inPits` ↑, ≥ 6 passages) → résume + persiste + émet le rapport ; flush
  **silencieux** au `combo-changed`/stop (ne perd rien) ; charge l'historique au combo
  (`buildProgression`/`pickObjectives`/`buildRecall`) → **rappel** au 1ᵉʳ virage (1×/combo) ;
  cap calculé des benchmarks ohne_speed + `formatTime`. Listeners `onCoachReport`/`onCoachRecall`,
  getters `coachProgression`/`coachObjectives`.
- ✅ **Hook `useCornerCoach`** : prononce le rapport d'un bloc (TTL 15 s) + rappel (priorité
  `coach`) et miroir widget (`coach-corner`, codes `report`/`recall`). **Widget** : `report`
  ambre / `recall` violet ; pastille `T{n}` masquée quand le cap n'a pas de virage.
- ✅ **i18n ×4** : `vReportProgress`/`vReportChantierPace`/`vReportChantierConsistency`/
  `vReportCap`/`vRecallChantier` (+ `vmWhen`) + registre `voiceMessages` (groupe `corners`,
  personnalisables). Équilibré (10 occurrences × 4).
- ✅ **Validé** : `cargo check` ✅, `tsc -b` ✅, `eslint` ✅, `npm run build` ✅, +
  **smoke test déterministe** (esbuild + node, **48 assertions**) : stats (median/iqr/slope),
  éligibilité (`passFromResult` : muted/tainted/no-ref → null, none → succès), résumé
  (MIN_PASSES, médiane/IQR/taux/best), progression (regroupement, tendance < 0, prev/1-point),
  rapport (progrès 0.5→0.2 = 3 dixièmes + 8/10, chantier pace vs constance, ordre 1+1+1),
  rappel (pire virage / null vide), objectifs (rang + métrique), `nextCapMs` (4 cas).

**⚠️ Réserves** : le rapport se déclenche au **retour stand** (front `inPits`), pas sur un
vrai signal « fin de session » (LMU n'en expose pas de propre) — un pilote qui quitte via
menu sans passer par les stands déclenche le flush **silencieux** au `combo-changed`/stop
(persisté, non parlé). Deux relais dans la même session comparent au **même** historique
pré-session (la progression n'est rechargée qu'au combo suivant) → un progrès peut être
re-annoncé au 2ᵉ arrêt (mineur). Les **objectifs structurés** (`pickObjectives`) sont exposés
(getter) mais la seule **délivrance** P4.1 est le rappel vocal ; une UI dédiée (page
service (déterminisme) ; l'âge des sessions vient de `session_at` backend. Pas de branchement
sur le **panneau complet** page Live (§11) — miroir widget in-game seulement pour l'instant.

**📋 Prochaine étape** : **P4.2** — mode **Drill** (l'utilisateur choisit 1-2 virages, budget
levé, feedback à **chaque** passage : callout prédictif « ton virage » + verdict après +
compteur de réussites, silence ailleurs). **Rebuild `npm run tauri:build:stt` requis** avant
test live (table `corner_history` + commandes ajoutées).

### 2026-07-03 — Coach par virage : P3.3 (mode Découverte prédictif + pré-synthèse TTS) implémenté

**Contexte** : dernière brique de la phase P3. En **Découverte** (pas de réf joueur →
le moteur mute tout diagnostic §5), remplacer le « silence radio » de la v1 par des
**callouts prédictifs** ApexPoints prononcés *avant* le freinage — le moment où le
pilote a le plus besoin d'aide (§8).

**Livré** :
- ✅ **`predictive.ts` (pur, rejouable §14)** : `voiceKeyForMacro` (repère parlé →
  clé i18n `vPredict*` + vars, gabarit choisi selon marqueur/rapport connus) ·
  `buildPredictiveTargets` (chaque virage macro **apparié** à une fenêtre reçoit le
  `brakeDist` **absolu** de cette fenêtre — jamais le marqueur, position de panneau
  sans coordonnée piste §3.3) · `windowsFromDetected` (Découverte pure : fenêtres
  bâties des virages **auto-détectés** du tour, UID stable via `assignUid`) ·
  `stepPredictive` (déclenche la **prochaine** zone à `brakeDist − v·(TTS 2,2 s +
  2 s)`, un callout/virage/tour, **fade** après 3 émissions §8).
- ✅ **Pré-synthèse TTS** (`voice.ts`) : Piper étant asynchrone (~100-300 ms),
  synthétiser au déclenchement raterait la fenêtre « ≥ 2 s avant ». `prewarmSpeech`
  synthétise+décode les textes fixes au (re)calcul des cibles et met en cache
  l'`AudioBuffer` (réutilisable) ; `trySynthAndPlay` rejoue le cache → **zéro
  latence** ; `clearSpeechCache` à l'arrêt/combo.
- ✅ **`mode.ts`** : `ModePolicy.predictive` (true **seulement** en Découverte ;
  jamais de prédictif permanent quand une réf existe — dépendance §8).
- ✅ **`service.ts`** : `refreshPredictiveTargets` au `lap-completed` (Découverte
  pure : fenêtres détectées → mapping macro → cibles, ne remplace que par une
  géométrie **plus complète**) ; `stepPredictive` par trame gardé sur `state.ref ===
  null` ; abonnements `onCoachPredict` (parler) + `onPredictTargets` (pré-synthèse).
- ✅ **`useCornerCoach.ts`** : prononce le callout (priorité `coach`), émet le widget
  (`coach-corner` code `predict`) ; localise+`prewarmSpeech` à la pose des cibles.
- ✅ **Widget `CornerCoachWidget`** : code `predict` stylé bleu « repère à venir ».
- ✅ **i18n ×4** : `vPredictBrakeGear/Brake/Gear/Name` (+ `vmWhen` + registre
  `voiceMessages` groupe `corners`, personnalisables).
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, `npm run build` ✅, i18n équilibré (8×4),
  + **smoke test déterministe** (esbuild + node, **22 assertions**) : sélection de
  gabarit, cibles ancrées/triées (brakeDist = fenêtre ≠ marqueur), `windowsFromDetected`
  (UID réutilisé < 40 m / forgé sinon), ordonnanceur (fenêtre de déclenchement,
  1×/tour, fade 3 tours, pit/vitesse basse muets, première zone seulement).

**⚠️ Réserves** : la Découverte pure ne délivre **pas de callout au 1ᵉʳ tour** (aucune
coordonnée piste a priori : les fenêtres viennent des virages détectés du tour
précédent → callouts dès le tour 2). Le `brakeDist` des fenêtres détectées est celui
**du pilote** (pas un idéal) — suffisant pour ancrer un repère parlé, jamais un delta.
`markerM`/`gearN` **anglais** des noms ApexPoints (proper nouns, non traduits). Le
mode **Drill** (feedback à chaque passage, prédictif « ton virage ») reste **P4.2**
(retombe sur la politique nominale, `predictive:false`). Escalade prédictive (un
chantier qui résiste à 3 correctifs, §8) non câblée (P4). Durée TTS toujours estimée
forfaitairement 2,2 s (pas de mesure réelle avant synthèse).

**📋 Prochaine étape** : **P4** — apprentissage : objectifs structurés + rapport
1+1+1 + `corner_history` (mémoire chronique inter-sessions), mode **Drill** (virages
choisis, budget levé, prédictif + verdict + compteur de réussites), banque de phrases
LLM à slots (0 appel sur le chemin critique) + « pourquoi ? » vocal (Alt+C après un
callout → le LLM répond avec le diagnostic chiffré + extrait transcript).

### 2026-07-03 — Coach par virage : P3.2 (niveau auto-calibré + réf courte + péremption) implémenté

**Contexte** : suite de P3.1. Trois briques de fiabilité (§3.3, §7) : le coach cesse
de raisonner avec un niveau pilote figé et une réf dense supposée éternellement valide.

**Livré** — trois modules **purs** (rejouables §14) + câblage service :
- ✅ **`calibration.ts`** — `driverLevelFromPercent` (§7 : `< 102 %` rapide / `102–107 %`
  intermédiaire / `> 107 %` débutant, bornes au palier favorable) + `calibrateDriverLevel(bestMs, alienMs)`.
  Calibration sur le **meilleur tour propre** (potentiel réel, monotone → pas de va-et-vient de palier).
- ✅ **`shortref.ts`** — anneau des 3 derniers passages **propres** par `corner_uid`,
  `shortRefTargets` = **médiane** par champ (robuste à un aberrant), `null` sous 2 passages.
  Ne peut exister que si le moteur produit des `corner-passed` → jamais en Découverte pure.
- ✅ **`staleness.ts`** — `refFreshness(refMeta, current, kind)` → `fresh | indicative` si
  build ≠ / |trackTemp| > 8 °C / |wetness| > 0.1 / composé ≠ / `kind = stale`. Comparaisons
  gardées sur données présentes (pas de fausse péremption si build/composé inconnu).
- ✅ **`diagnostics.ts`** — `computeHits` scindé en `thresholds` (échelle = réf dense, même
  périmée) + `paceHits(targets)` + `baseHits` (binaire/constance, indépendants de la cible).
  Politique de réf (§3.3) : **frais** → cible dense mais retenue **seulement si confirmée aussi
  sur la réf courte** (« sur les deux réfs ») ; **indicatif** → cible **courte** seule, deltas
  **relatifs** (`relative`), sinon silence (préférer se taire §15). Champ `relative` sur le diagnostic.
- ✅ **`voice.ts` + i18n ×4** — variantes « que d'habitude » (`vCornerBrakeEarly/LateUsual`,
  `vCornerOverSlowUsual`) choisies quand `relative` ; registre `voiceMessages` (personnalisables).
- ✅ **`service.ts`** — fetch benchmarks (best-effort), résolution alien paresseuse par combo
  (`liveClassToOhne` exporté d'`ohne_speed`, réutilisé par `useAlienTarget`), re-calibration au
  tour propre éligible ; `refMode` calculé par trame (méta réf vs conditions live) + réf courte du
  virage passés à `diagnoseCorner`, `updateShortRef` **après** (habitude = passages antérieurs).
  Reset au start/stop/combo. `setDriverLevel` **épingle** (override manuel, coupe l'auto-calibration).
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, `npm run build` ✅, + **smoke test déterministe**
  (esbuild + node, **34 assertions**) : calibration (bornes 101/102/107/107.01 + gardes), réf courte
  (médiane 2/3, fenêtre glissante, tainted ignoré), péremption (build/temp ±8/wetness/compound/stale/inconnu),
  diagnostic (confirmation sur les deux réfs : émet si confirme, **silence si l'habitude contredit** ;
  indicatif + short → **relatif** ; indicatif sans short → silence ; calibration < 3 → silence).

**⚠️ Réserves** : la confirmation « sur les deux réfs » en mode frais **masque volontairement**
un écart *systématique* vs le best qui est devenu ton habitude (anti-nag §15 ; le best reste
aspiratif via l'analyse IA post-course). Calibration niveau sur le **meilleur** tour (un tour
aspiré éligible pourrait sur-classer — atténué par le critère `gap_ahead > 2 s` de l'éligibilité).
Péremption **âge > 60 jours** (re-calibration proposée §3.3) non implémentée (nécessite horloge
mur — nicety UI, hors chemin critique). Normalisation carburant (§3.3, ~0,03 s/tour/L) non faite.
Mapping classe ohne_speed ELMS/WEC indiscernable en live (WEC par défaut) — sans effet sur le palier.

**📋 Prochaine étape** : **P3.3** — mode **Découverte prédictif** : consommer `coachMacro`/
`coachMappedMacro` (posés en P3.1) pour émettre des callouts ApexPoints **avant** le freinage
(déclenchement à `brakeDist − v × (durée_TTS + 2 s)`, §8), **pré-synthétisés** au chargement du
combo (Piper asynchrone) ; s'estompent au fil des tours ; réservés Découverte/Drill/escalade (§8).

### 2026-07-03 — Coach par virage : P3.1 (mapping ApexPoints + corrections par circuit) implémenté

**Contexte** : début de la phase P3 (références enrichies). Transformer le guide **macro** ApexPoints (`braking-guide-data.ts` — repères de freinage par panneau, 6-10 zones/circuit, jamais tous les virages) en source *structurée* pour le coach : parsée, **corrigée** (anomalies vérifiées §0.7), enrichie, et **mappée sur les fenêtres de la réf dense** — matière des callouts prédictifs (§8, câblés en P3.3).

**Livré** — nouveau module **pur** `src/lib/coach/apex.ts` (rejouable/testable §14) :
- ✅ **Parsing des numéros** : `parseCornerNumber` (regex `^T(\d+)([A-Z])?(-T(\d+))?$`) → `{start, end, suffix}`. Gère `T5`, `T10A` (suffixe, Road Atlanta), `T2-T9`/`T20-T26` (plages → **fenêtres composites**). Rejette les libellés non conformes et les plages inversées.
- ✅ **Parseurs de champs** : `parseMarkerMeters` (« 150m board » → 150, mais **jamais** une coordonnée piste §3.3), `parseSpeedRange` (« 320→100 km/h » → {entry, apex}), `parseGearNumber` (« 3rd » → 3), `hasTrailBraking` (mot-clé `trail` §5#8).
- ✅ **Table de correction par circuit** `CIRCUIT_CORRECTIONS` (**embarquée, obligatoire — pas un filet**, §4.2/§15) : **COTA** — `T6` (listé *après* la plage `T2-T9` qui l'englobe) **replié** en détail de la fenêtre composite, pas une fenêtre ordinale ; **Sebring** — fichier non trié (`T17` avant `T16`), **ordre physique rétabli** (`order` explicite). `validateCorrections()` = **table de validation** : échoue si un `number` cité n'existe pas, si `order` ne couvre pas exactement les virages non repliés, ou si un numéro devient non parsable → garde-fou contre la dérive des données.
- ✅ **Réf macro enrichie** : `guideMacroCorners(trackId, classId)` (corrigée + triée + parsée, fallback classe → `hypercar` §0.7) et `macroForCombo({track, carClass})` (réutilise `matchBrakingTrackId`/`matchBrakingClass` du coach IA).
- ✅ **Mapping ordinal** `mapMacroToWindows(corners, windows)` : alignement **monotone** sur position normalisée (n°/n°max ↔ apexDist/apexMax) — les marqueurs n'ayant **pas** de coordonnée piste (§3.3), seul l'*ordre* est aligné, pas des distances absolues. Borne de capacité (réserve une fenêtre par virage restant) → jamais de virage échoué quand `#virages ≤ #fenêtres`, aucune réutilisation. Sans réf (Découverte) → toutes ancres `null`.
- ✅ **Branchement service** (`service.ts`) : réf macro résolue au `combo-changed` (via `frame.carClass`), remappée sur les fenêtres à chaque charge de réf (`loadRefFor`). Getters `coachMacro()` / `coachMappedMacro()` pour P3.3. Réinitialisée au start/stop.
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, + **smoke test déterministe** (rejeu bundlé esbuild, 30 assertions) : parsing (6 cas), 5 parseurs de champs, `validateCorrections` = [] (table synchrone), COTA (T6 hors séquence + replié composite, séquence `T1,T2-T9,T11,T12,T15,T19-T20`), Sebring (ordre `…,T16,T17`), enrichissement Dunlop (150/320→100/3ᵉ/trail/composite), fallback classe inconnue, `macroForCombo` (match + circuit non couvert → []), mapping monotone `[0,1,2,3,4,5]` sans réutilisation, Découverte (null).

**⚠️ Réserves** : le mapping macro→fenêtres est une **heuristique ordinale documentée** (n° de virage ↔ apexDist normalisés) — les panneaux ApexPoints n'ayant pas de coordonnée piste, on ne peut aligner que l'ordre ; suffisant pour ancrer un callout prédictif à une fenêtre (récupérer son `brakeDist`), jamais pour un delta absolu (§3.4.3). La **Découverte pure** (pas de réf → pas de fenêtre) délivrera les callouts sur les virages détectés à la volée, pas via ce mapping (P3.3). Getters `coachMacro`/`coachMappedMacro` posés mais **non encore consommés** (aucun callout émis — c'est P3.3). Corrections limitées à COTA/Sebring (seules anomalies vérifiées dans les données ; `validateCorrections` protège l'ajout d'autres). Table de fenêtres pneus (§2.2) et péremption/réf courte (§3.3) = suite de P3.

**📋 Prochaine étape** : **P3.2** — niveau pilote **auto-calibré** par les benchmarks ohne_speed (Débutant > 107 % / Intermédiaire / Rapide < 102 %, §7) remplaçant le `driverLevel` figé `intermediate` du service, + **réf courte** (médiane glissante 3 derniers tours propres) et **péremption** (build/temp/wetness/compound → deltas relatifs seulement, §3.3).

### 2026-07-03 — Coach par virage : P2.4 (modes par session + pédagogie) implémenté

**Contexte** : suite de P2.3 — passer d'un coach qui **annonce des fautes** à un coach qui **coache un humain** (§1) : un seul chantier à la fois, feedback qui s'espace, fermeture de boucle sur les réussites — et un comportement adapté au **type de session** (§8). Dernière brique de la phase P2 (P0+P1+P2 = premier coach utile).

**Livré** :
- ✅ **`coach/mode.ts` (pur)** : `CoachMode` (5 modes §8) + `modeFromSession(sessionNum, hasRef)` (0 = test, 1-4 practice, 5-8 qualif, 9 warm-up, 10+ course ; sans réf → découverte) + `policyFor(mode)` → `ModePolicy` (`live`, `budgetPerLap`, `escalationOnly`, `positive`, `degressive`). **Practice** = nominal (focus + dégressif + positif, budget 3) ; **Course** = silence sauf erreur répétée coûteuse ≥ 3× (budget 1, sans focus/positif) ; **Qualif** = muet en roulage.
- ✅ **Pédagogie dans `voice.ts`** : `pushCoachVoice` (P2.2, diagnostics seuls) remplacé par **`observeCorner`** appelé à **chaque** clôture de virage (fautif / propre / muet) →
  - **Focus collant §1.3** : le 1ᵉʳ diagnostic non-binaire confirmé devient le **virage-chantier** ; les diagnostics d'**autres** virages sont ignorés (pas de zapping) ; même virage + nouvelle cause = reformulation (compteurs remis à zéro) ; chantier libéré après **résolution** ou **5 tours** sans résolution. Les binaires (blocage/patinage) restent prononcés **hors focus** (sécurité).
  - **Dégressif §1.5** : `degressiveGap(spokenCount)` = 0,0 (systématique) → 1 (1/2) → 2 (1/3) → ∞ (silence, on attend la validation).
  - **Renforcement positif §1.4** : sur **2 passages propres** consécutifs du chantier déjà commenté → `queuePositive` (dixièmes repris = worstΔt − Δt courant) → `vCornerResolved` (avec gain) ou `vCornerClean` (générique). Passe par la **même fenêtre de délivrance** (§1.1) et compte dans le budget.
- ✅ **`frame.ts`** : ajout `sessionNum` (depuis `LiveSession.session`) — seul canal du mode.
- ✅ **`service.ts`** : calcule la `ModePolicy` par trame (`modeFromSession(frame.sessionNum, state.ref !== null)`) et route **tout** verdict (diagnostic/none/muted) vers `observeCorner`.
- ✅ **Widget** : `CoachCornerEvent` gagne `positive` + `code` élargi (`resolved`/`clean`) ; `CornerCoachWidget` stylise le positif en **vert** (`#34d399`). `coachCornerEvent(msg, text)` (au lieu de `msg.diag`).
- ✅ **i18n ×4** + registre `voiceMessages` (groupe `corners`) : `vCornerResolved` ({{n}},{{d}}) + `vCornerClean` ({{n}}) + libellés `vmWhen`.
- ✅ **Validé** : `tsc -b` ✅.

**⚠️ Réserves** : **Qualif** = simple silence en roulage — le coaching sur l'**out-lap** (§8 « Tour annulé au 3… ») nécessite un pipeline de débrief différé = **P4**. **Découverte** ne fait rien en P2.4 (le moteur mute déjà tout sans réf ; callouts prédictifs = P3.3). **Drill** = P4.2 (retombe sur la politique nominale). Sélection du chantier = **1ᵉʳ diagnostic confirmé** (pas de score Δt×chronicité×faisabilité inter-virages : le flux est séquentiel, on ne voit pas tous les virages d'un tour à la fois) — approximation raisonnable, à affiner avec la mémoire chronique (P4). `spokenCount` incrémenté à la **mise en file** (engagement) et non à la parole effective → un message abandonné pour péremption (§1.1) compte quand même comme « dit » (rare, fenêtre généralement atteinte). Pas de tests automatisés (pas de runner configuré ; infra de rejeu = tâche **T**).

**📋 Prochaine étape** : **P3.1** — mapping ApexPoints + **table de correction par circuit** (chevauchement COTA, ordre Sebring — obligatoire, pas un filet), en enrichissant la réf *macro* et en préparant les callouts prédictifs (§4.2/§8).

### 2026-07-03 — Coach par virage : P2.3 (widget overlay chiffré) implémenté

**Contexte** : suite de P2.2 — donner un **miroir visuel** au conseil parlé dans le HUD in-game, avec le **détail chiffré exact** que la voix n'énonce pas (§1.2 : la voix arrondit « radio » à un seul chiffre).

**Livré** :
- ✅ **Type + builder purs** (`coach/voice.ts`) : `CoachCornerEvent` ({`text`, `corner`, `code`, `magnitude` **exacte non arrondie**, `unit`, `sign`}) + `coachCornerEvent(diag, text)` — source de vérité unique partagée émetteur ↔ widget (rejouable §14, aucune dépendance React/Tauri).
- ✅ **Émission** (`useCornerCoach`) : à la délivrance vocale (`onCoachSpeak`, donc **au bon moment** §1 et déjà anti-spam §9), `emit("coach-corner", coachCornerEvent(msg.diag, text))` en plus du `speak`. Le widget ne montre donc que ce qui est **prononcé** (mêmes gating/fenêtre que la voix).
- ✅ **Widget `CornerCoachWidget`** (calqué sur `CoachWidget`) : écoute `coach-corner`, affiche badge `T{virage}` + le texte du conseil + le **détail chiffré exact** (`magnitude`+`unit`, masqué si unité vide comme lockup/wheelspin) ; effacement **15 s**. Enregistré partout : `OverlayId` + `OVERLAY_DEFS` (icône `Waypoints`, accent `#a855f7`) + `WIDGETS` (les défauts du store `overlays` en découlent automatiquement).
- ✅ **i18n ×4** — `overlays.items.cornercoach.{title,desc,tip}` + `overlays.elements.cornerCoachIdle` (FR/EN/ES/DE, équilibrés).
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, i18n équilibré (4×4), + **smoke test déterministe** (rejeu bundlé esbuild) : le builder préserve la magnitude exacte (14.3 m alors que la voix dirait « 15 m »), n'expose pas d'unité pour un blocage, mappe correctement `corner/unit/sign`.

**⚠️ Réserves** : le widget est **couplé à la voix** (émission dans `onCoachSpeak`) → muet quand `voiceAnnouncements` est coupé, et n'affiche pas les diagnostics filtrés par l'anti-spam/la fenêtre (choix volontaire : miroir du parlé). Un canal « écrit seul » (afficher sans parler) serait un ajout P2.4 si voulu. `magnitude` formatée point décimal (`toFixed`, comme les autres widgets) — pas de virgule FR.

**📋 Prochaine étape** : **P2.4** — modes par session (Course/Qualif/Practice/Drill/Découverte) + pédagogie (focus collant §1.3, renforcement positif ≥ 1:2 §1.4, dégressif §1.5), en pilotant le gating/la formulation du coach vocal et du widget.

### 2026-07-03 — Coach par virage : P2.2 (restitution vocale) implémenté

**Contexte** : suite de P2.1 — transformer les verdicts `onDiagnostic` en **conseils parlés**, au bon moment (§1) et sans spam (§9). Pas de widget chiffré (P2.3) ni modes/pédagogie (P2.4).

**Livré** :
- ✅ **Priorité vocale `coach`** (`voice.ts`) : nouveau rang dans `VoicePriority` (= `chatty`, rang 1 → ne coupe **jamais** le spotter `normal`/`critical`, §9) + TTL court dédié (5 s) + paramètre `ttlMs` optionnel sur `speak()` (l'expiration fine est pilotée en amont par la fenêtre de délivrance, pas par un TTL fixe).
- ✅ **`coach/voice.ts`** — module **pur** (types seuls, rejouable §14) : **formateur** `voiceKeyForDiag` (9 diagnostics → clé i18n `live.vCorner*` + variables, format radio « Virage — verbe — **1 chiffre** » §1.2 ; `brake-timing` scindé en `BrakeEarly`/`BrakeLate` selon le sens ; arrondis radio 5 m / 1 km/h) + **ordonnanceur** `pushCoachVoice`/`stepCoachVoice` : **fenêtre de délivrance** §1.1 (gaz > 90 % **et** temps avant prochain freinage ≥ TTS≈2,2 s + 1,5 s, borne = `windows[nextWin].brakeDist`) + **fraîcheur** (abandon > 8 s → report débrief) + **anti-spam** §9 (état porteur : clé `corner_uid × code`, **focus** = 1 conseil en vol, budget **3/tour**, pas de répétition < 2 tours sauf aggravation ×1,25). Horloge = `frame.elapsed` sim (pas `Date.now()`).
- ✅ **`service.ts`** — l'état voix (`CoachVoiceState`) réinitialisé au `combo-changed`/start/stop ; au `corner-passed` diagnostiqué, `pushCoachVoice` ; **tick par trame** `stepCoachVoice` (après le pas moteur → `nextWin` pointe le prochain virage) qui relaie via le nouveau `onCoachSpeak`.
- ✅ **`voiceMessages.ts` + i18n ×4** — groupe **`corners`** (10 gabarits) éditable/testable dans la modale d'annonces (icône `Waypoints`, `vmCatCorners`, `vmWhen` documentés) → conseils personnalisables comme les annonces existantes.
- ✅ **`useCornerCoach`** (monté dans `App.tsx` à côté de `useSpotter`/`useCoachVoice`) : démarre le **service coach autonome**, gate sur `voiceAnnouncements` (interrupteur vocal global), formate via `t("live.<suffix>", vars)` et prononce en priorité `coach`. **1ʳᵉ activation réelle du service coach** (P1.2→P2.1 n'étaient que des modules purs non branchés).
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, i18n équilibré (20 occurrences `vCorner` × 4 langues), + **smoke test déterministe** (rejeu bundlé esbuild) : formateur des 9 codes + arrondis ; délivrance (gaz 50 % → muet, freinage proche → muet, fenêtre calme → parlé) ; fraîcheur (> 8 s → abandon) ; budget (3/5 délivrés) + focus (2ᵉ refusé) ; anti-répétition (stable → refusé, aggravation → re-parlé).

**⚠️ Réserves** : TTS estimé forfaitairement à 2,2 s (pas de mesure réelle de durée avant synthèse) ; gating unique sur `voiceAnnouncements` (pas encore de mode Course/Qualif/Practice ni de canal coach mutable séparément — P2.4) ; formulation collante/positive/dégressive (§1.3-1.5) non implémentée (P2.4) ; niveau pilote figé `intermediate` (P3.2).

**📋 Prochaine étape** : **P2.3** — widget overlay `cornercoach` : event Tauri `coach-corner` ({texte, virage, delta, **détail chiffré** que la voix ne dit pas, §1.2}) émis depuis le service/hook, composant `FC<WidgetProps>` (id `OverlayId` + `OVERLAY_DEFS` + `WIDGETS` + i18n ×4), effacement 15 s (calqué sur `CoachWidget`).

### 2026-07-03 — Coach par virage : P2.1 (moteur de diagnostic) implémenté

**Contexte** : suite de P1.3 — transformer les `corner-passed` du moteur en **une cause dominante** par virage, filtrée (inhibiteurs §6) et confirmée (seuils §7). Pas de voix ni widget (P2.2/P2.3).

**Livré** :
- ✅ **Mesure enrichie** (`engine.ts`) : `CornerMeasurement` porte désormais les **cibles de réf** projetées dans la fenêtre (`refBrakeDist/refVmin/refVentry/refVexit/refFullThrottleDist/refGLatMax/refBrakeReleaseDist/refCornerTime`, échantillonnées via `refValueAt`), les **faits de pilotage** manquants (`brakeReleaseDist` pour le trail, proxies `lockupProxy`/`wheelspinProxy` — frein fort + décél. faible / plein gaz + accél. faible, sans slip au tampon), et un **contexte d'inhibiteurs par fenêtre** (`CornerContext` : gap devant/derrière, jaune, coupures, crevaison, usure, tête-à-queue, impact, maps TC/ABS). Le taint reste **par fenêtre** (§6) : un dépassement en T1 ne mute pas T9. Un **tampon de contexte parallèle** (non persisté, hors réf) est agrégé sur `[i0,i1]`.
- ✅ **`frame.ts`** — la `CoachFrame` expose les signaux §6 (`trackLimits, wheelFlat, minWear, tcMap, absMap, antiStall, impact`), seul point qui connaît `LiveData`.
- ✅ **`diagnostics.ts`** — moteur **pur** `(measurement, state, config) → diagnostic | muted | none`. Les 9 diagnostics §5 avec **priorité** (binaire blocage/patinage → **constance avant pace** → pace) ; **inhibiteurs** §6 → `muted` motivé ; **seuils adaptatifs** §7 : plancher relatif (`max(0,15 s ; 8 % t_virage)`, `max(5 km/h ; 4 % Vmin)`…) **+ 2σ** pilote (anneau par `corner_uid`), **hystérésis 2σ armement / 1σ extinction**, **confirmation sur 2 passages** (sauf binaire), élargissement pneus usés (< 30 %), **calibration ≥ 3 tours**, gating par **niveau** (pas de trail au débutant). Subtilité clé : la base σ de pace n'accumule **que les passages sous seuil** (un écart armé ne gonfle pas sa propre dispersion, sinon la confirmation retombe sous 2σ) ; `dtHist` reste complet pour la constance.
- ✅ **`service.ts`** — au `corner-passed`, applique `diagnoseCorner` (niveau, `validLaps`, maps TC/ABS lues des méta de la réf) et relaie via `onDiagnostic`. Anneaux σ réinitialisés au `combo-changed`. `setDriverLevel` (auto-calibration = P3.2).
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, + **smoke test déterministe** (rejeu bundlé esbuild) : réf bâtie d'un tour propre → 6 tours propres bruités **silencieux**, 2 tours « frein ~50 m tard » → **brake-timing** confirmé (sign +, ~40 m) au 2ᵉ passage, trafic devant (`gap < 1,5 s`) → **muted traffic-ahead**.

**⚠️ Réserves** : proxies blocage/patinage **grossiers** (pas de canal slip au tampon 8 canaux → à affiner quand `long/lat_patch_vel` seront bufferisés) ; seuil d'impact `IMPACT_MUTE` à calibrer sur données réelles ; niveau pilote figé `intermediate` jusqu'à P3.2.

**📋 Prochaine étape** : **P2.2** — voix : priorité `coach` dédiée + fenêtre de délivrance (§1) + gabarits `voiceMessages` (groupe `corners`) ×4 langues, en consommant les verdicts `onDiagnostic`.

### 2026-07-03 — Coach par virage : P1.3 (capture/éligibilité réf v2) implémenté

**Contexte** : suite de P1.2 — transformer un tour bouclé éligible en **référence dense v2** persistée (§3.1/§3.2 de `COACH-LIVE-SPEC.md`).

**Livré** :
- ✅ **Éligibilité dans le moteur** (`frame.ts` + `engine.ts`) : la `CoachFrame` porte désormais `yellow` (FCY **ou** drapeau secteur) et `tiresReady` (carcasse mini des 4 roues ≥ 60 °C — heuristique conservatrice qui attrape l'out-lap froid, tolère le chaud, en attendant des fenêtres par gomme en P3). Le moteur **accumule** sur tout le tour `lapMinGap`/`lapYellow`/`lapTiresOk` (trames en piste), et attache un verdict `LapEligibility` détaillé au `lap-completed` : `eligible = clean ∧ gapOk (gap_ahead > 2 s) ∧ noYellow ∧ tiresOk`. Chaque critère reste exposé (futur message « non retenu : trafic »). Déterminisme/rejouabilité préservés (§14).
- ✅ **`capture.ts`** — module **pur** `(CompletedLap, CaptureMeta) → CoachRefSavePayload` : rééchantillonne les 8 canaux du tampon (~20 Hz, pas irrégulier) sur la **grille curviligne régulière 4 m** (schéma `channels[c·n_points + i]` attendu par `windows.refAt`), et bâtit les fenêtres `coach_corner` (une par virage auto-détecté ; `corner_uid` déterministe par bucket d'apex = ancre d'identité des tours live). Interpolation bornée (clamp) aux extrémités. `captureMetaFromLive` snapshotte les conditions (temps piste/air, wetness, gommes, fuel, tc/abs, pit).
- ✅ **`service.ts`** — au `lap-completed` **éligible** qui bat le meilleur temps enregistré de la session (et plus rapide que la réf courante, sauf si `stale`), construit la charge et l'**enregistre** via `coachRef.save` (purge backend 3/combo, déjà en place P1.1 → **aucun rebuild Rust**), puis recharge la réf pour réaligner les fenêtres. Nouveau hook `onRefCaptured`. Le moteur reste pur : toute l'I/O vit dans le service.
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, + **smoke test déterministe** (rejeu bundlé esbuild) : tour propre → éligible + payload `n_points=299`, `channels` plat 8×n, canal time croissant, `corner_uid` déterministe ; 4 variantes inéligibles vérifiées (jaune / aspiration `gap<2 s` / pneus froids / pit).

**📋 Prochaine étape** : **P2.1** — 9 diagnostics (dont constance) + table d'inhibiteurs (§6) + seuils adaptatifs 2σ / hystérésis / confirmation sur 2 passages, en consommant les `corner-passed` du moteur.

### 2026-07-03 — Coach par virage : P1.2 (moteur de mesure) implémenté

**Contexte** : suite de la spec `COACH-LIVE-SPEC.md` — P1.2 = le cœur, le moteur de mesure par virage.

**Livré** — nouveau module `src/lib/coach/` (4 fichiers) :
- ✅ **`frame.ts`** — `CoachFrame` + `frameFromLive(LiveData)` : seul point qui connaît le schéma `LiveData`. Normalise les unités (frein/gaz fraction [0,1] → **%**, cf. bug §0.4), utilise **`lap_dist_est`** (dead-reckoning P0.2). Le moteur ne dépend que de `CoachFrame` → pur et rejouable hors Tauri.
- ✅ **`windows.ts`** — fenêtres curvilignes `[brakeDist−150 m ; exitDist]` : `windowsFromRef` (projection depuis la réf dense, décodage grille `step_m`), `detectAllCorners` (freinage via `detectCorners` **+ détecteur gLat** pour les virages à fond > 1 g soutenu > 1 s), `assignUid` (identité stable par appariement apexDist < 40 m, déterministe — pas d'aléa).
- ✅ **`engine.ts`** — moteur **pur** `stepCoach(state, frame) → (state, events)` : tampon 8 canaux du tour, clôture de fenêtre à la **sortie** (pas apex−12 m), mesure vs réf (point de freinage interpolé sous-trame, Vmin, Ventry/exit, gLatMax, plein-gaz, **Δt fenêtre vs réf**). Événements `corner-passed` / `lap-completed` (tour complet + virages auto-détectés = matière de la réf P1.3) / `lap-reset` / `combo-changed`. État muté en place (déterminisme préservé, évite O(n²)).
- ✅ **`service.ts`** — service autonome abonné au flux **`live-data` brut** (pas le High FPS lissé), gère la charge async de la réf au `combo-changed` (`coachRef.load` → `setCoachRef`), relaie les événements aux abonnés.
- ✅ **Validé** : `tsc -b` ✅, `eslint` ✅, + **test de fumée déterministe** (rejeu d'un tour synthétique avec réf → 1 `combo-changed`, 1 `corner-passed` mesuré correctement, 1 `lap-completed`). Pas de diagnostic/inhibiteur/voix ici (P2).

**📋 Prochaine étape** : **P1.3** — capture/éligibilité de la réf v2 en session (tour propre + `gap_ahead > 2 s` + pas de jaune + pneus en fenêtre) : consommer les `lap-completed` du moteur pour construire une `CoachRefSavePayload` (8 canaux rééchantillonnés à 4 m + fenêtres `coach_corner`) et l'enregistrer via `coachRef.save`. Rebuild `npm run tauri:build:stt` si backend touché.

### 2026-07-03 — Coach par virage : spec v2 approfondie + P0/P1.1 implémentés

**Contexte** : décision de développer le « coach live par virage » **avant la sortie de la V1.0** (périmètre choisi : tout, P0 → P5). Spec de référence : `COACH-LIVE-SPEC.md` à la racine.

- Le flux n'est **pas 50 Hz mais 20 Hz** (`live.rs:1440`), et `lap_dist` vient du bloc scoring (~5 Hz par rafales) → jusqu'à ~17 m entre points à 300 km/h.
- `tc_slip`/`tc_cut`/`abs` = **réglages de map** (u8), pas des événements d'activation.
- La réf `useLiveDelta` ne stocke **ni point de freinage ni Vmin ni aucun canal** ; `brakeDist`/`minSpeed` de `detectCorners` sont jetés.
- **Bug bloquant** : `detectCorners` attend des % mais le live pousse `brake ∈ [0,1]` → point de freinage live structurellement faux.
- Transcripts vidéo : **0 nom de virage** (pas « parfois faux »), aucun timestamp.
- Nouveautés spec : principes de coaching (fenêtrage cognitif, focus collant, renforcement positif, dégressif), 5 modes par session (Course/Qualif/Practice/Drill/Découverte), seuils adaptatifs 2σ, banque de phrases LLM à slots (0 appel sur le chemin critique), boucle d'apprentissage (objectifs → rapport 1+1+1), plan en 6 phases + tests sans rouler.

**Suivi** : 18 tâches créées (P0 → P5 + infra de test). **5 terminées**, toutes validées (cargo ✅, tsc ✅, eslint ✅, build ✅).

- ✅ **P0.1 — Bug d'unités frein** : `useLiveDelta.ts` convertit `tel.brake × 100` avant `detectCorners` ; unité documentée dans `corners.ts`. Corrige aussi le widget Corner Delta existant.
- ✅ **P0.2 — Dead-reckoning distance** (`live.rs`) : nouveau champ `LiveTelemetry.lap_dist_est` = `lap_dist` extrapolé (trapézoïdal, borné 0,5 s) via `m_elapsed_time`. ~±1 m vs ~±17 m. `lap_dist` inchangé (zéro régression). Champs `dr_*` ajoutés à `PollState`.
- ✅ **P0.3 — Exports backend** : `LiveWeather.{wind_dir_deg, path_wetness_avg, path_wetness_max}`, `LiveWheel.{rotation, lat_patch_vel, long_patch_vel}` (vrais signaux blocage/patinage), `LiveExtended.game_version` (péremption réfs), `LiveData.track_dists` (distance-tour alignée à `track_points`, pour heatmap). Types `api.ts` + `OverlayRoot.tsx` à jour.
- ✅ **P1.1 — Persistance réf v2** : 3 tables SQLite (`db.rs`) — `coach_ref` (8 canaux Float32 en BLOB, clé **par voiture** pas par classe, métadonnées build/météo/fuel), `coach_corner` (fenêtres curvilignes + `corner_uid` stable), `coach_stats` (dispersion 2σ). Nouveau module `commands/coach.rs` : 5 commandes (`coach_ref_save` avec purge 3/combo, `coach_ref_load` priorité best/ghost puis stale, `coach_ref_mark_stale`, `coach_stats_for_combo/upsert`) enregistrées dans `lib.rs`. Wrappers typés + interfaces dans `api.ts` (`coachRef`).

**⏳ Reste (13 tâches)** :
- **P1.2** (prochaine) — Moteur coach : module TS **pur** `(frame, state) → (state, events)` hors React, abonné à `live-data` brut (pas le flux High FPS lissé) ; tampon 8 canaux, fenêtres curvilignes `[brakeDist−150 m ; exitDist]`, `corner_uid` stable (appariement apexDist < 40 m), détecteur gLat pour virages à fond, événement `corner-passed`.
- ✅ **P1.3** — Capture/éligibilité réf v2 en session (tour propre + gap_ahead > 2 s + pas de jaune + pneus en fenêtre) : `LapEligibility` accumulée dans le moteur + `capture.ts` (rééchantillonnage 4 m + fenêtres `coach_corner`) + enregistrement `coachRef.save` dans le service (2026-07-03).
- ✅ **P2.1** — Moteur de diagnostic pur `diagnostics.ts` : 9 diagnostics §5 (priorité binaire → constance → pace) + inhibiteurs §6 par fenêtre (`CornerContext`) + seuils adaptatifs 2σ / hystérésis 2σ↑/1σ↓ / confirmation 2 passages / calibration ≥ 3 tours / gating niveau. Mesure enrichie (cibles réf + proxies) dans `engine.ts` ; relais `onDiagnostic` dans le service (2026-07-03).
- ✅ **P2.2** — Voix : priorité `coach` dédiée + ttl custom + fenêtre de délivrance (`coach/voice.ts`) + gabarits `voiceMessages` (groupe `corners`) ×4 langues + hook `useCornerCoach` (2026-07-03).
- ✅ **P2.3** — Widget overlay `cornercoach` : event `coach-corner` émis par `useCornerCoach` à la délivrance vocale ({texte, virage, code, magnitude **exacte**, unité, sens}) ; composant + registre (`OverlayId`/`OVERLAY_DEFS`/`WIDGETS`) + i18n ×4 ; effacement 15 s (2026-07-03).
- ✅ **P2.4** — Modes par session (`coach/mode.ts` : Practice nominal / Course = erreur répétée ≥ 3× / Qualif = muet en roulage) + pédagogie dans `voice.ts` (`observeCorner` sur **chaque** clôture de virage) : focus collant §1.3 (un chantier, tenu ≤ 5 tours, pas de zapping), dégressif §1.5 (systématique → 1/2 → 1/3 → silence), renforcement positif §1.4 (résolution sur 2 passages propres → `vCornerResolved`/`vCornerClean`, widget vert). i18n ×4 + registre `voiceMessages` (2026-07-03).
- ✅ **P3.1** — Mapping ApexPoints (`apex.ts` : parsing `T2-T9`/`T10A`, table de correction COTA/Sebring embarquée + `validateCorrections`, réf macro enrichie, mapping ordinal monotone → fenêtres) + branchement service (getters `coachMacro`/`coachMappedMacro`) (2026-07-03).
- ✅ **P3.2** — Niveau pilote **auto-calibré** ohne_speed (`calibration.ts`) + **réf courte** médiane glissante 3 tours propres (`shortref.ts`) + **péremption** build/temp/wetness/compound (`staleness.ts`) ; `diagnostics.ts` : cible dense **confirmée sur les deux réfs** en frais / cible **courte relative** (« que d'habitude ») si périmée ; câblage service (2026-07-03).
- ✅ **P3.3** — Mode Découverte prédictif (`predictive.ts` : cibles ApexPoints ancrées aux fenêtres auto-détectées + ordonnanceur `brakeDist − v·(TTS+2 s)` + fade 3 tours) ; pré-synthèse TTS (`prewarmSpeech`/cache `voice.ts`) ; `mode.ts` `predictive` en Découverte ; câblage service (`onCoachPredict`/`onPredictTargets`) + hook + widget (code `predict`) + i18n ×4 (2026-07-03).
- ✅ **P4.1** — Apprentissage : table `corner_history` (backend) + modules purs `history.ts` (agrégation session : Δt médian/IQR/taux de réussite + progression/tendance) & `report.ts` (rapport « 1+1+1 », rappel inter-sessions, objectifs, cap ohne_speed) ; câblage service (débrief au retour stand, rappel au 1ᵉʳ virage, persistance) + hook + widget (codes `report`/`recall`) + i18n ×4 (2026-07-03).
- ✅ **P4.2** — Mode **Drill** (module pur `drill.ts` : compteurs par virage + verdict propre/série/diagnostic + cibles « ton virage » ancrées aux fenêtres) ; `stepPredictive` `fadeMax=Infinity` ; câblage service (`setDrillMode` = objectifs auto, court-circuit pédagogie, ordonnanceur dédié, `onCoachDrillVerdict`) + hook + toggle Config `coachDrill` + i18n ×4. Aucun code Rust touché (2026-07-03).
- ✅ **P4.3** — Banque de phrases LLM à slots (`phrasebank.ts` pur + `ai/phrasebank-gen.ts` + orchestration `coachPhrasebank.ts` + backend `coach_phrasebank_*`) : 1 appel batch/combo×langue, variantes par (virage, diagnostic), slots `{{d}}`/`{{n}}` remplis en code → 0 latence/coût en roulage, hors-ligne après génération. + « pourquoi ? » vocal (§12) : anneau des N derniers diagnostics injecté au contexte du PTT `Alt+C`. Toggle Config `coachPhrasebank` + bouton Générer/Effacer + i18n ×4 (2026-07-03).
- **P5** — Ghost `.ld` · coaching de stint · heatmap · inputs/virage · risque.
- **T** — Infra de test sans rouler (enregistreur de frames JSONL, rejeu ×1000, fixtures, corpus d'or).

**📋 Prochaine étape** : **Phase P4 terminée** (P4.1 apprentissage + P4.2 Drill + P4.3 banque LLM/« pourquoi ? »). Suite = **P5** (extensions : ghost `.ld`, coaching de stint, heatmap des pertes, inputs par virage, coaching du risque) ou **T** (infra de test sans rouler §14). Rappel : **rebuild `npm run tauri:build:stt` nécessaire** (backend Rust : table `coach_phrasebank` P4.3 + `corner_history` P4.1).

### 2026-06-22 + plan évolution coach IA

- 📋 **Plan complet pour passer le coach IA de « analyste » à « entraîneur »** rédigé en §7 (9 sous-sections P1→P9) : scores mécaniques par virage, heatmap, flags d'erreurs, prompt structuré, plans d'entraînement persistants, boucle d'évaluation auto, mémoire de progression, drills ciblés, calibration pédale.
- 📋 **Prochaine étape** — en cas de reprise : démarrer par le **bloc analytique** (P1→P4→P2→P3) puis le **bloc entraîneur** (P5→P6→P7→P8). Décision ouverte : mode unique entraîneur vs toggle (recommandation : mode unique).

### 2026-06-22 — Télémétrie : trajectoires superposées + temps au tour dans les listes

- ✅ **Toggle « Trajectoire réf. »** dans l'en-tête carte de `TelemetryView` (visible en mode comparaison 2D, actif par défaut) + extraction du GPS de `refData`.
- ✅ **Vraie surface de piste reconstruite (sans comparaison)** — demande : « voir ma trajectoire sur la piste », puis « la piste et la trajectoire sont deux choses différentes » → vraie piste, pas l'enveloppe de mes tours.
  - **Investigation** : les fichiers de piste du jeu (`Installed/Locations/*/**.mas`) sont **chiffrés/signés par Studio 397** (entête non‑rFactor2, ~41 % d'octets imprimables, `.mft` avec signatures) → AIW/bords **non extractibles**. Impasse.
  - **Validé visuellement** (proto Python) : tracé complet de Spa, largeur médiane **10,4 m**, ruban propre suivant la ligne.
  - Module `src/lib/telemetry/trackSurface.ts` (`reconstructTrackSurface`). `TrackMap` : prop `trackSurface` (bords lat/lon → polygone plein gris + liseré, ligne accel/frein par‑dessus). Tour le plus rapide chargé via `getChannels(lap=N)` (découpage fiable par la table `Lap`), statique pour la session. Toggle « Piste » (actif par défaut). `projectLine()`/`projectPts()` factorisés (réf + piste partagent la projection du tour courant).
  - **Épaisseur de ligne proportionnelle** : sur grand circuit, 1 m ≈ 0,45 u (Spa) → l'ancienne ligne fixe (9 u) était plus large que la piste (~4,5 u). `surfacePath` calcule la largeur médiane projetée et fixe `lineW = 20 % de la largeur` (plancher 0,8, plafond 9) → corde lisible dans les virages.
  - **Vue 3D** (`Track3D`) : même `trackSurface` → maillage `BufferGeometry` entre bords gauche/droit, altitude de chaque sommet reprise du point de trajectoire le plus proche (dévers ignoré), matériau gris sous la ligne. Toggle « Piste » désormais visible en 2D **et** 3D. Maillage libéré (`dispose`) au changement de fichier.
- ✅ **Meilleur temps au tour exposé par fichier** : nouveau champ `best_lap: Option<f64>` sur `TelemetryFileInfo` (Rust), calculé via `best_lap_time()` = min des durées de tours en excluant le dernier segment (partiel) + plancher 20 s. Renseigné dans `list_telemetry_files` (segmentation légère table `Lap` + bornes GPS) et `get_telemetry_meta`.
- ✅ **Temps affichés côté front** : nouvelle colonne triable « Meilleur tour » dans le tableau général `Telemetry.tsx` ; meilleur tour ajouté à chaque option du sélecteur de comparaison dans `TelemetryView` (avant : seulement la date). i18n `telemetry.bestLap` / `refLine` / `refLineHint` (FR/EN/ES/DE).
- ✅ `tsc` et `cargo check` propres.
- 📋 **Prochaine étape** : envisager de colorer la trajectoire principale selon le delta temps (vert/rouge) en plus de la superposition, et vérifier le coût de `list_telemetry_files` sur un gros dossier Telemetry (segmentation par fichier ajoutée).

### 2026-06-21 — Audit pré-production + correctifs bloqueurs

- ✅ **Audit complet avant diffusion communauté**. État sain : `tsc`/ESLint propres, build front OK, i18n FR/EN/ES/DE parfaitement équilibré (0 clé manquante), updater configuré (endpoint + pubkey), détection Steam robuste (registre + `libraryfolders.vdf` + scan A→Z), clé API coach chiffrée, aucun secret commité, 21 widgets overlay tous enregistrés et cohérents, aucun TODO/FIXME en suspens.
- ✅ **ErrorBoundary global** (T6.76 → fait) : `src/components/ErrorBoundary.tsx` (composant classe, lit i18n via l'instance). Enveloppe les `<Routes>` dans `App.tsx` → un crash de page n'affiche plus d'écran blanc (Header/Footer restent navigables) ; boutons Réessayer / Tableau de bord + détails techniques copiables. i18n `errorBoundary.*` (4 langues).
- ✅ **Route 404 catch-all** (T4.63 → fait) : `src/routes/NotFound.tsx` + `<Route path="*">` dans `App.tsx`. i18n `notFound.*` (4 langues).
- ✅ **2 panics `NaN` corrigés** : `queries.rs:336` et `indexer.rs:700` — `partial_cmp(...).unwrap()` → `unwrap_or(Ordering::Equal)` (un temps `NaN` issu d'un XML corrompu ne plante plus le tri backend).
- ✅ `tsc`, ESLint et `cargo check` propres.
- 📋 **Prochaine étape** : migrer les 13 `alert()`/`prompt()`/`confirm()` natifs de `Setups.tsx`/`SetupDetail.tsx` vers dialogs shadcn (T1.23), puis envisager le code-splitting `React.lazy` des routes lourdes (T5.69, bundle JS principal à 2,1 Mo). Restent ouverts pour plus tard : CSP non définie (T1.13), 27 `.catch(()=>{})` silencieux côté front (toasts).

### 2026-06-21 — ABS/TC live : lecture de la mémoire native LMU (`LMU_Data`)

- ✅ **Implémentation** (`live.rs`) : `read_lmu_electronics()` ouvre `LMU_Data`, lit `playerHasVehicle`/`playerVehicleIdx`, puis le véhicule du joueur. **Offsets calculés depuis la struct officielle via Python/ctypes** (zéro transcription : `sizeof(LMUObjectOut)==324820` confirmé) → base telemetry `128464`, stride `1888`, `mTC`@750, `mABS`@756, etc. Lecture par offsets bruts (pas de port des 324 Ko de structures).
- ✅ `LiveExtended` enrichi : `tc`/`abs` viennent **désormais de `LMU_Data`** (plus de `mPhysics` rF2) + nouveaux `tc_max`/`abs_max`/`motor_map`. Overlay **Aids** affiche `valeur/max` (ex. ABS 9/9). Coach : ligne « In-car electronics maps » **re-branchée** avec les vraies valeurs (si >0).
- ✅ **VALIDÉ EN LIVE** (2026-06-21) : l'utilisateur a confirmé — overlay Aids affiche `ABS 6/9` et `TC 7/11`, identiques au setup en jeu (ABS 6, TC à bord 7). Offsets corrects, nom de map `LMU_Data` OK, interface native active par défaut. 🎯
- ✅ **3 réglages TC ajoutés** (retour utilisateur : LMU en a 3) : `mTCCut` (@754) et `mTCSlip` (@752) + leurs max → champs `tc_cut`/`tc_slip`/`tc_cut_max`/`tc_slip_max` (Rust+TS). Overlay Aids affiche désormais **TC · TC CUT · TC SLIP · ABS** (+ Bias, Limiteur). Coach : ligne électronique enrichie (3 TC).
- ✅ **Nettoyage éléments rF2 inutiles sur LMU** : overlay Aids — retiré **Richesse** (fuelMix), **Turbo** (=pression atmo, pas de turbo), **DRS** (inutilisé). Onglet Télémétrie Live — retiré **Turbo**, tag **DRS**, tag **Volet AV**. Clés i18n orphelines `lTurbo`/`tagDrs`/`tagFrontFlap` supprimées des 4 langues (équilibre vérifié). Anti-stall conservé (vrai système LMU).
- 📋 Bonus dispo dans la même struct (cf. « Opportunités LMU_Data » section 7).

### 2026-06-21 — Page Profil : 5 stats ajoutées

- ✅ Backend `DashboardStats` (`queries.rs`) enrichi : `races_total`, `races_finished`, `dnf` (finish_status='DNF'), `fastest_laps` (courses où le joueur a le meilleur tour de SA classe, sous-requête MIN par classe/session), `avg_progression` (AVG progression sur courses finies). + type TS.
- ✅ Profil affiche désormais : **Abandons (DNF)**, **% courses finies**, **Tours complétés** (total_laps), **Meilleurs tours**, **Progression moy.** (+/- places). Icônes Ban/CheckCircle2/Repeat/Zap/ArrowUpDown.
- ✅ `cargo check`, `tsc`, ESLint propres.

### 2026-06-21 — Coach IA : optimisations Axes 1-2-3

- ✅ **Axe 1 — digest records conditionnel + cache** : `buildLiveCoachContext(data, question?)` ne joint le digest de tous les records **que si la question est historique** (`isHistoricalQuestion`, multilingue) → contexte vocal/Live léger pour les questions courantes. Digest **caché** (1 appel SQLite, réutilisé), invalidé après sync/réindex (`resetRecordsDigestCache` dans `app.ts`). **Post-course + comparaison inchangés** (historique toujours inclus via leur propre contexte). Question passée via `getContext(question)` (panneau + vocal).
- ✅ **Axe 2 — verdicts déterministes pneus/freins** : `lib/ai/insights.ts::buildTyreInsights` pré-calcule en code (indépendant de la voiture) : balance de température (avant/arrière → sur/sous-virage, gauche/droite, pneu le plus chaud), **gonflage** déduit du profil de bande (centre vs bords), usure (pneu le plus usé), balance de freins av/ar. Injecté dans le contexte live sous « Computed insights (trust these) » — même principe que le STRATEGY COMPUTER. Le LLM ne fait que **formuler** (anti-hallucination).
- ✅ **Axe 3 — lexique LMU dans le prompt système** (4 langues) : énergie virtuelle = jauge de relais carbu+hybride (≠ litres), 3 réglages TC (intervention/power cut/slip angle), track limits = points avant pénalité, hybride = part de la perf/stratégie → interprétation correcte des données.
- ✅ **Correctif TC** : le coach conseillait « baisse les 3 TC à 4 » (valeur unique, illogique). Prompt renforcé (4 langues) : les 3 TC sont **indépendants**, rôle de chacun explicité, consigne de conseiller **séparément** (direction+raison par paramètre, pas de valeur unique, chiffre seulement si justifié et dans la plage). **+ « TC = Traction Control » explicité** dans le prompt ET dans les données du contexte live (le modèle ne reconnaissait pas l'abréviation « TC »).
- ✅ `tsc`, ESLint propres.
- ✅ **Axe 4 — modèle dédié vocal** : nouveau réglage `aiVoiceModel` (store + `ai_voice_model`), 2e sélecteur en Config (« Modèle vocal », défaut « = modèle d'analyse »). `useCoachVoice` utilise `aiVoiceModel || aiModel` ; panneau/post-course gardent `aiModel`. → modèle rapide pour le vocal en course, puissant pour l'analyse. i18n 4 langues.
- ✅ **Axe 5 — texte STT reconnu affiché** : `useCoachVoice` toaste la **question reconnue** (« 🎤 … ») dès la transcription → l'utilisateur voit si la dictée a mal compris ; la **réponse** est aussi affichée (toast succès, en plus du TTS). Réutilise le système de toasts. (Limite : toasts dans la fenêtre principale, pas dans l'overlay in-game.)
- ✅ **Axe 6 — mémoire de progression** : `driver-history-context` ajoute un verdict **déterministe** de tendance (improving / plateau / regressing) — moyenne des 3 dernières sessions vs 3 précédentes + jours depuis le PB. Donne au coach (post-course) une « mémoire » de la trajectoire du pilote sur le combo, en plus de la faiblesse de secteur récurrente déjà présente. (Complète les « pinned coaching objectives » manuels existants.)
- ✅ **Coach IA : Axes 1→6 terminés.** `tsc`/ESLint propres.
- ✅ **Overlay Coach IA in-game** : nouveau widget `CoachWidget` (id `coach`) affichant la question vocale reconnue (🎤) + la réponse du coach dans le HUD, effacé 15 s après. Diffusion via event `coach-voice` émis par `useCoachVoice` (question puis réponse), reçu par la fenêtre overlay. Opt-in (page Overlays). Complète l'Axe 5 côté in-game (les toasts restent pour la fenêtre principale). i18n `items.coach` + `elements.coachIdle` (4 langues). Le message au repos affiche la **touche push-to-talk configurée** (lue via `config.get("spotter_key_coach")`, interpolée `{{key}}`) → l'utilisateur voit quelle touche maintenir.

### 2026-06-21 — Conclusion plugin rF2 (REQUIS) + fix menu hors session

- ✅ **Plugin rF2 = INDISPENSABLE, migration abandonnée** : test live de l'utilisateur — sans `rFactor2SharedMemoryMapPlugin64.dll`, l'overlay Aides affiche « — » partout → **`LMU_Data` n'est plus alimenté**. Le DLL (version adaptée LMU) écrit **les deux** : les maps `$rFactor2SMMP_*$` ET le bloc natif `LMU_Data`. On **garde l'architecture** (3 maps rF2 + LMU_Data) ; le tuto d'installation du plugin **reste pertinent**. Ne pas re-poser la question.
- ℹ️ **ABS/TC/brake bias = « — » hors piste, normal** : ces champs n'existent que pendant une session sur piste (télémétrie voiture). En menus/garage → « — ». Pas un bug, pas besoin de relancer l'app.
- ✅ **Fix menu bloqué hors session** : le **Dashboard figé** (données d'une session passée + voile « aucune session ») n'avait pas de menu → navigation bloquée. Ajout du `<Header />` **au-dessus du voile** (z-50 > z-40) quand `overlay` actif (figé/pause/fin). Session active = immersif sans menu (inchangé). Complète le fix précédent sur l'`InfoScreen`.

### 2026-06-21 — 4 quick-wins LMU_Data + widget Session retiré + fixes Live

- ✅ **Widget Session retiré** (choix utilisateur, redondant) : registre, def overlay, type, fichier, i18n (items.session + elements.type/timeLeft) supprimés. Créneau libéré → Limites de piste.
- ✅ **#1 Delta « live » au PB** : `lap_delta` vient désormais de `mDeltaBest`@696 (delta roulant natif LMU, comme le HUD) quand dispo, sinon repli sur l'estimation rF2. → overlay Delta + vue d'ensemble précis.
- ✅ **#2 Lift & Coast réel** : `mLiftAndCoastProgress`@766 → valeur officielle affichée dans LiftCoastWidget (repli heuristique sinon).
- ✅ **#3 Overlay « Limites de piste »** (NOUVEAU) : `mTrackLimitsSteps`@767 + seuil `mTrackLimitsStepsPerPenalty`@1983 (abs, bloc ScoringInfo) → `TrackLimitsWidget` (points/seuil, barre vert→jaune→rouge ≥85 %). Coach : section « Track limits » avec alerte ≥60 %. i18n `items.tracklimits` + `elements.beforePenalty` (4 langues).
- ✅ **#4 Écarts à fréquence télémétrie** : `mTimeGapCarAhead`@780 / `mTimeGapCarBehind`@784 → vue d'ensemble utilise ces gaps lissés (repli classement rF2 ~5 Hz sinon).
- ✅ Champs ajoutés à `LiveExtended` (Rust+TS) : `lift_coast`, `track_limits`, `track_limits_per_penalty`, `gap_ahead`, `gap_behind`. Tous lus dans la même struct joueur que ABS/TC.
- ✅ Fixes Live précédents : menu accessible sur écrans d'info (Header), **usure pneus corrigée** (`m_wear*100`, neuf=100 %), coach **sur-remplissage** carburant, brake bias **AV:AR** 1 décimale.
- ✅ `cargo check`, `tsc`, ESLint, i18n équilibré.
- ⚠️ **À TESTER EN LIVE** : delta roulant (doit bouger en continu), L&C, overlay Limites de piste (activer dans Overlays — position du créneau Session), écarts plus fluides. Valider les 4 d'un coup.

### 2026-06-21 — Énergie virtuelle / hybride (LMU_Data) + brake bias 3 décimales

- ✅ **Page Setup vérifiée** (à la demande, via screenshots du jeu) : `setupParams.ts` couvre bien tous les paramètres montrés — Slow/Fast Bump/Rebound, Anti-Roll Bar (av/ar), Toe/Pincement, Steering Lock, Spring Rate, Ride Height, Brake Bias/Migration, Third Spring, etc. La page lit le `.svm` réel et affiche tout avec libellés FR. RAS.
- ✅ **Brake bias en 3 décimales** (retour utilisateur) : overlay Aids + onglet Télémétrie passent `toFixed(0)` → `toFixed(3)` (ex. `48.500%`) → on voit la migration de frein en live.
- ✅ **Énergie virtuelle & hybride implémentés** (option A) : lecture `mVirtualEnergy`(@776), `mStateOfCharge`(@772), `mRegen`(@768), `mBatteryChargeFraction`(@704→f32), `mElectricBoostMotorState`(@744) dans `read_lmu_electronics`. Nouveaux champs `LiveExtended` (Rust+TS). **Overlay Fuel** : Stat « Énergie virt. » (xx.x %) affiché **uniquement si voiture hybride** (>0). **Coach** : section « Hybrid / virtual energy » (énergie restante %, SoC %, regen kW, état hybride deploying/regenerating). i18n `overlays.elements.virtualEnergy` (4 langues).
- ✅ `cargo check`, `tsc`, ESLint, i18n équilibré.
- ⚠️ **À TESTER EN LIVE** : valeurs énergie virtuelle / SoC / regen sur une Hypercar (LMH/LMDh). Sur GT3 (non-hybride) la section reste masquée (=0), normal.
- 📋 Suite possible (mêmes offsets, déjà connus) : alerte limites de piste (`mTrackLimitsSteps`@767), lift & coast (`mLiftAndCoastProgress`@766).

### 2026-06-21 — Opportunités futures de la mémoire native `LMU_Data`

> La struct complète (`LMUVehicleTelemetry`/`LMUVehicleScoring`/`LMUScoringInfo`, cf. pyLMUSharedMemory) expose **bien plus** que le rF2 standard. Tout se branche comme l'ABS/TC (offset via Python/ctypes + wiring + test live). Priorisé par valeur communauté :

- 🔴 **Énergie virtuelle & hybride** (LE différenciateur WEC) : `mVirtualEnergy` (@776, énergie restante = vraie métrique de relais combinant carbu+hybride), `mStateOfCharge` (@772), `mBatteryChargeFraction`, `mRegen` (@768, kW), `mElectricBoostMotorState`/`Torque`/`RPM`/`Temperature`. → overlay/coach « énergie restante → X tours », gestion déploiement/récup, calcul de relais basé énergie (pas litres).
- 🔴 **Alerte limites de piste** : `mTrackLimitsSteps` + seuils `mTrackLimitsStepsPerPenalty`/`PerPoint` (ScoringInfo). → overlay « track limits 2/3 avant pénalité » live. Rapide à faire.
- 🟡 **Lift & coast** : `mLiftAndCoastProgress` → coaching éco-conduite/énergie.
- 🟡 **Pneus/freins détaillés** (par roue, absents du rF2) : `mBrakeTemp`, `mBrakePressure`, `mTireCarcassTemperature`, `mTemperature` (3 pts int/centre/ext), `mPressure` (à chaud), `mGripFract`, `mRideHeight`, `mCamber`, `mToe`. → overlay pneus enrichi, alertes « freins froids »/« surchauffe avant-G », pressions à chaud.
- 🟡 **Écarts & conditions fins** : `mTimeGapCarAhead/Behind` (fréquence télémétrie), `mTrackGripLevel` (green→saturated), `mCloudCoverage`, `mAvgPathWetness`, `mTimeOfDay`, `mSessionTimeRemaining` ; `mFuelFraction` **par voiture** (scoring → estimer carbu/fenêtre d'arrêt des rivaux).
- 📋 Ordre conseillé : (1) énergie virtuelle/hybride → (2) limites de piste → (3) pneus/freins.

### 2026-06-21 — Bug coach « TC/ABS 0 » : mauvais champ (aides rF2 ≠ maps voiture)

- ⚠️ **Diagnostic** : le coach annonçait « TC 0 · ABS 0 » alors que l'utilisateur a ABS 9 / TC 5. Les valeurs `extended.tc/abs` viennent de `Extended.mPhysics` (`live.rs:1184`) = **aides de pilotage rF2** (réglage de difficulté, 0 = off), **pas** les maps ABS/TC **électroniques** de la voiture LMU (réglables au volant). La télémétrie rF2 standard lue par le plugin n'expose pas ces maps embarquées → toujours 0 si les aides rF2 sont off. Même source pour l'overlay Aids (affiche « — » si 0, donc moins trompeur).
- ✅ **Correctif** : `live-context.ts` n'envoie plus `tc/abs` au coach (bloc « Electronics (adjustable) » retiré) → fini les affirmations fausses. Commentaire explicatif laissé. `tsc`/ESLint propres.
- 📋 Reste ouvert : trouver si LMU expose réellement les maps ABS/TC embarquées quelque part (sinon non récupérable). Overlay Aids : à relabel/retirer si jugé trompeur (montre « — » actuellement).
- ℹ️ **Coach live sur la page Live** : possible — onglet « Coach » présent (`Live.tsx:1225`), affiché **uniquement si `aiCoachEnabled`** (Config). Le coach vocal push-to-talk marche en parallèle partout.

### 2026-06-21 — Live & Coach : 4 améliorations

- ✅ **Coach live → accès à tout l'historique** : le coach (vocal `useCoachVoice` + onglet Coach `LiveCoachPanel`) ne voyait que la session courante (« pas de temps sur cette session »). Nouveau `lib/ai/context/records-context.ts` : `buildRecordsDigest()` (résumé compact de `records.getOverview()` = best lap/combo, trié par classe/circuit) + `buildLiveCoachContext(data)` = contexte live + digest records. Le coach répond désormais à « mon meilleur temps à Spa en Mercedes ? » pour n'importe quel combo.
- ✅ **Filtres de classe sur le classement Live** (`StandingsTable`) : barre de boutons par classe présente (ordre canonique, `ClassBadge` solid, multi-sélection ; ensemble vide = toutes). Lien « Toutes les classes » pour réinitialiser. Affiché seulement si >1 classe.
- ✅ **Position dans la vue d'ensemble** (`OverviewView`) : bloc position en haut du chrono — **P{classe}** en grand (couleur de classe) + badge classe + **P{général} au général**. Distinction position de classe / position globale.
- ✅ i18n `live.overall` + `live.filterAllClasses` (4 langues ; `live.position` réutilisé). `tsc`, ESLint, `vite build` propres.

### 2026-06-21 — Logos de marques : ADESS manquant + Ford à mettre à jour

- ✅ **Audit logos** (`public/logos/` vs `cars.json` brands, logique de match réelle = strip espaces/`-`/`_` des 2 côtés) : seule marque sans logo = **ADESS** (LMP3 ADESS AD25). `acura → acura.png` = référence morte (aucune voiture Acura, inoffensive).
- ✅ **ADESS** : placeholder wordmark rouge généré (`public/logos/adess.png`, Arial Bold, lisible clair+sombre) + mapping `"adess": "adess.png"` ajouté dans `cars.json`. Remplaçable par le vrai logo.
- ✅ **Ford → « Ford Racing »** + **ADESS réel** (2026-06-21) : l'utilisateur a fourni les 2 logos (blanc sur fond coloré). Traités (rognage marge uniforme + resize h≈84) et installés : `ford.png` (badge bleu Ford Racing) remplace l'ovale ; `adess.png` (badge noir, texte blanc) remplace le placeholder rouge. Fond conservé volontairement (logo blanc monochrome → invisible sur thème clair si transparent ; le badge reste lisible clair+sombre).

### 2026-06-21 — Vrais rendus voitures (lot 2 : 24 captures, identifiées à la vue)

- ✅ Captures fournies **sans nom** → identification visuelle (livrée/logos/forme) de chacune, puis mapping timestamp→slug (`scripts/process_cars_mapped.py`), même pipeline rembg.
- ✅ **24 modèles installés** → **32/36** voitures ont désormais un vrai rendu. Restent **4 silhouettes** : `aston-martin-vantage-amr-gte`, `chevrolet-corvette-c8-r-gte` (GTE non fournies), `bmw-m4-lmgt3-evo`, `ferrari-296-lmgt3-evo` (variantes Evo — image base dispo, duplication possible).
- ✅ **LMP3 confirmés par l'utilisateur** (2026-06-21) : #12→`duqueine-d09`, #4→`ginetta-g61-lt-p325-evo`, #8→`ligier-js-p325`.
- ✅ **Variantes Evo comblées** (2026-06-21, choix utilisateur) : `bmw-m4-lmgt3-evo` et `ferrari-296-lmgt3-evo` réutilisent le PNG de la version de base (visuellement identiques).
- ✅ **2 GTE finales** (2026-06-21) : 1er essai = livrées GT3 par erreur (badge « LM GT3 » détecté au zoom → écarté) ; 2e essai correct via le badge « AM » (catégorie GTE Am, absente du LMGT3) : `aston-martin-vantage-amr-gte` (#25 orange) + `chevrolet-corvette-c8-r-gte` (#33 jaune). → **36/36 vrais rendus, 0 silhouette.**
- 📋 Astuce d'identification : distinguer GTE de GT3 par le badge de classe en jeu (« AM » doré = GTE ; « LM GT3 » = LMGT3).
- ✅ **Peugeot confirmé** (2026-06-21) : lot 1 = la plus récente (2026) = `peugeot-9x8-evo` ; #93 = la plus ancienne = `peugeot-9x8`. Attribution correcte, pas de permutation.
- 📋 Fournir les 4 manquantes ou valider la duplication base→Evo pour BMW/Ferrari.

### 2026-06-21 — Vrais rendus voitures (lot 1 : 8 Hypercars)

- ✅ **Pipeline de traitement** : `scripts/process_cars.py` — détourage IA (`rembg`, modèle `isnet-general-use`, alpha matting) → rognage sur contenu → marge 1,5 % → resize largeur 700 px → PNG transparent. Entrée `_incoming_cars/*`, sortie `_incoming_cars/out/`. `rembg`+`onnxruntime` installés (Python 3.10, modèle ~179 Mo dans `~/.u2net/`).
- ✅ **8 Hypercars traitées et installées** dans `public/cars/` (captures garage fond studio sombre fournies par l'utilisateur) : alpine-a424, aston-martin-valkyrie-amr-lmh, bmw-m-hybrid-v8 (remplace l'ancien PNG), cadillac-v-series-r, ferrari-499p, genesis-gmr-001, peugeot-9x8-evo, toyota-tr010. Détourage propre (roues intactes, ailerons fins préservés). Les 7 `.svg` placeholders correspondants supprimés (le PNG prime).
- ✅ Reste **28 silhouettes** SVG pour les modèles non encore fournis (LMP/GT/GTE + 6 hypercars manquantes). `_incoming_cars/` vidé, prêt pour le prochain lot.
- 📋 Léger résidu sombre au-dessus de la Ferrari (aileron) — retouche possible. 📋 Fournir les lots suivants → relancer `python scripts/process_cars.py` puis copier `out/*.png` dans `public/cars/`.

### 2026-06-21 — Placeholders silhouettes pour les images de voitures

- ✅ **Constat** : `public/cars/` ne contenait qu'1 image (`bmw-m-hybrid-v8.png`) sur 36 modèles → menu Setups visuellement « troué ». Les vrais rendus sont sous copyright (non fournis).
- ✅ **Repli SVG** : `CarImage.tsx` essaie désormais `.webp` → `.png` → **`.svg`** (un `.svg` placeholder s'affiche tant que le vrai rendu n'est pas déposé ; le rendu réel prime ensuite).
- ✅ **35 silhouettes générées** par `scripts/gen-car-placeholders.mjs` (idempotent, n'écrase pas un rendu réel) : forme « proto » (Hyper/LMP) ou « gt » (GT3/GTE), teintée par couleur de classe (`CAR_CLASS_SOLID_COLORS` : Hyper #ef4444, LMP2 #3b82f6, LMP3 #a855f7, GT3 #22c55e, GTE #f97316). `README` du dossier mis à jour.
- ✅ `tsc` propre. 📋 Remplacer les `.svg` par de vrais rendus au fil de l'eau ; relancer le script si LMU ajoute des voitures.

### 2026-06-21 — Toasts sur les CRUD silencieux (T6.75 / partiel T1.11)

- ✅ **Tri des 27 `.catch(() => {})`** : la plupart sont des lectures en tâche de fond (préchargements, comptes, overview) ou des internes de la **fenêtre overlay** (qui n'a pas de `DialogHost` → un toast n'y apparaîtrait pas) → laissés tels quels à dessein. Ciblé uniquement les **écritures déclenchées par l'utilisateur** sans aucun feedback.
- ✅ **Config — maintenance** (`handleReindex`/`handleSync`/`handleClearCache`/`handlePurge`) : ces 4 actions affichaient un message de succès mais **n'avaient aucun `try/catch`** → un échec = promesse rejetée non gérée + zéro retour utilisateur. Ajout `try/catch` + `toastError("config.maintError : …")`. Nouveau libellé i18n `config.maintError` (4 langues).
- ✅ **Overlays — ouverture de la fenêtre** : les 5 `overlayApi.open().catch(() => {})` déclenchés par l'utilisateur (activer un overlay, mode édition, retour, création de profil, ré-ouverture au chargement) routés via un helper `openOverlay()` (`useCallback`) qui toaste `overlays.openError` en cas d'échec. Sinon : on active un overlay et rien n'apparaît, sans explication. Nouveau libellé i18n `overlays.openError` (4 langues).
- ✅ i18n FR/EN/ES/DE toujours équilibré (0 clé manquante). `tsc`, ESLint, `vite build` propres.
- 📋 **Non retenu** : toggle tray (`stores/app.ts` `setTrayEnabled`) — toggle de réglage mineur, pas une vraie opération de données ; les internes overlay (pas de host de toast). Reste backlog : code-splitting `React.lazy` (T5.69), CSP (T1.13).

### 2026-06-21 — Migration des dialogs natifs → toasts/modales (T1.23)

- ✅ **Nouveau système de dialogs** : `src/stores/dialogs.ts` (Zustand) expose une API impérative drop-in — `toast()`/`toastError()`/`toastSuccess()` (notifications transitoires auto-dismiss 4 s) + `confirmDialog()` → `Promise<boolean>` + `promptDialog()` → `Promise<string|null>`. Rendu par `src/components/DialogHost.tsx` (monté une fois dans `App`, hors conditions `isLive`/onboarding).
- ✅ **DialogHost** suit le pattern maison « backdrop + Card » (comme `NewSetupDialog`) : toasts bottom-right empilés avec icône par variante ; modales confirm/prompt avec `role="dialog"`/`aria-modal`, fermeture Échap + clic backdrop, focus auto + sélection sur le prompt, Entrée pour valider, bouton désactivé si vide, variante `destructive` pour les suppressions.
- ✅ **13 appels natifs migrés** : `SetupDetail.tsx` (5 `alert` → `toastError`/`toastSuccess`, 1 `confirm` → `confirmDialog` destructif) et `Setups.tsx` (3 `alert` → toasts, 1 `prompt` → `promptDialog`, 1 `confirm` → `confirmDialog` destructif). La suppression dans `SetupDetail` réutilise désormais le vrai message `setups.confirmDelete` (au lieu de l'ancien `setupDetail.deleted` = « Suppression confirmée », trompeur).
- ✅ Plus aucun `alert/prompt/confirm` natif dans `src/`. `tsc`, ESLint et `vite build` propres.
- 📋 **Prochaine étape** : code-splitting `React.lazy` des routes lourdes (T5.69) ; brancher des toasts sur les autres actions CRUD silencieuses (T6.75) ; définir la CSP (T1.13).
---

### Entrées antérieures au 21/06/2026 — archivées

Le journal des phases de migration V3 et des fonctionnalités livrées avant le 21/06/2026
(du 18/05 au 17/06, ~220 entrées) a été déplacé dans **`SUIVI-ARCHIVE.md`** pour garder
ce fichier lisible d'un bloc. Aucune information perdue — s'y référer pour l'historique complet.

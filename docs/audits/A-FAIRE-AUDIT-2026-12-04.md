# À faire — lot de corrections issues de l'audit du 4 décembre 2026

> **Destinataire** : Claude Code (ou tout agent travaillant sur ce dépôt).
> **Source** : `docs/audits/AUDIT-2026-12-04.md` (65 constats, 16 P1). Références données en `fichier:ligne` **au commit `52e3641` (v1.0.10)** — relire le fichier avant d'éditer, la ligne peut avoir bougé ; se fier au nom de fonction cité.
> **Contexte non négociable** : lire `SUIVI.md` §2 (décisions verrouillées) et §3 (règles métier) avant de toucher au calcul. Toute modification visible par l'utilisateur va dans `src/lib/changelog.ts` (5 langues, `dev: true`), et le journal `SUIVI.md` §8 reçoit une entrée datée avec « Prochaine étape ». Réponses, documentation et commentaires en français ; code, variables et noms de fichiers en anglais.

## Règles de travail pour ce lot

1. **Un lot = une branche = un commit par item.** Ne pas mélanger un correctif de sécurité et un refactor d'interface dans le même commit.
2. **Preuve d'abord** : pour chaque item, relire le code cité, écrire (si possible) le test **qui échoue aujourd'hui**, puis corriger. Un item sans test reproductible = commentaire dans le commit expliquant pourquoi.
3. **Ne jamais faire tourner un correctif de purge ou de réindexation sur les XML d'origine** : copier `D:\SteamLibrary\...\UserData\Log\Results` dans un dossier de test.
4. **Ne pas modifier une décision verrouillée** de `SUIVI.md` §2 sans demande explicite du mainteneur (en particulier : « pas de données mockées », fusions de classes, défauts des réglages).
5. **Vert avant de rendre** : `npx tsc -b`, `npx eslint .`, `npm test`, `cargo test --lib` (avec `PATH` = `src-tauri\resources\stt\lib;...\sherpa`, cf. `.github/workflows/ci.yml`).

---

## Lot 1 — Chaîne de livraison (aucun changement visible, risque maximum)

| # | Action | Preuve | Terminé quand |
| --- | --- | --- | --- |
| 1.1 | Régénérer la paire de signature de l'updater **avec une phrase de passe**, restreindre l'ACL de la clé au seul compte de build (`icacls _lmu_updater.key /inheritance:r /grant:r "%USERNAME%:R"`), sortir la clé de l'arborescence du dépôt, et faire passer la phrase de passe par variable d'environnement dans `release.ps1` et dans le workflow. | `_lmu_updater.key` (clé secrète minisign **sans passphrase**, ACL `Authenticated Users: FullControl`), `release.ps1:171`, `.github/workflows/release.yml:140` | Signature impossible sans la phrase de passe ; `Get-Acl` ne liste qu'un compte ; `tauri.conf.json` porte la nouvelle `pubkey` ; une installation 1.0.9 se met à jour avec le nouveau couple. |
| 1.2 | Épingler **chaque** action GitHub par SHA de 40 caractères (commentaire de version à côté), au minimum dans `release.yml` (job qui détient la clé). | `release.yml:136` (`tauri-apps/tauri-action@v0`), `:90` (`dtolnay/rust-toolchain@stable`), `ci.yml` (`checkout@v4`, `setup-node@v4`, `cache@v4`, `Swatinem/rust-cache@v2`) | `grep -n 'uses:' .github/workflows/*.yml` ne montre plus que des SHA. |
| 1.3 | Restreindre le job de release aux tags : `if: startsWith(github.ref, 'refs/tags/v')`, et retirer `target/` du cache de ce job (ne garder que `~/.cargo/registry` et `~/.cargo/git`). | `release.yml:12-16` (`workflow_dispatch`), `:92-101` | Un `workflow_dispatch` sur une branche ne produit plus d'artefact signé. |
| 1.4 | Ajouter un job `audit` en CI : `npm audit --omit=dev --audit-level=high`, `cargo audit` (installer `cargo-audit`), et `permissions: contents: read` en tête des deux workflows. | `ci.yml` (aucun audit, pas de `permissions:`) | Le job échoue sur une vulnérabilité critique connue ; il est vert aujourd'hui après 1.5. |
| 1.5 | Mettre à jour les dépendances vulnérables de production : `i18next` vers la version corrigée (l'avis annonce 26.3.4), `cross-spawn` ≥ 7.1.2 en outillage. | `npm audit --omit=dev` = 5 vulnérabilités (3 critiques, 2 modérées) | `npm audit --omit=dev` → 0 ; `npm test`, `npm run build` verts. |
| 1.6 | `release.ps1` : rendre `git commit` / `git push` / `git tag` **opt-in** (`-Push`), et construire `latest.json` via `ConvertTo-Json -Depth 5` au lieu d'un échappement manuel. | `release.ps1:152-158`, `:244-275` | Sans `-Push`, le script s'arrête avant toute écriture git ; `Get-Content latest.json \| ConvertFrom-Json` passe dans tous les cas. |

---

## Lot 2 — Intégrité des données (Rust, à tester sur une copie)

| # | Action | Preuve | Terminé quand |
| --- | --- | --- | --- |
| 2.1 | Rendre `reset_index` transactionnel (ou marquer l'index « incomplet » et forcer une réindexation complète au démarrage). | `src-tauri/src/db.rs:723` — six `DELETE` en `execute_batch`, sans transaction, alors que `reindex_all` enchaîne une sync qui **saute les `mtime` inchangés** (`commands/indexer.rs:453`) | Test Rust : couper après les trois premiers `DELETE`, relancer `sync_results` sans changer les `mtime` → `COUNT(laps) > 0`. |
| 2.2 | Purge des sessions vides : re-parser chaque candidat juste avant suppression, refuser la purge au-delà d'un pourcentage des fichiers indexés, déplacer en quarantaine (`{app_data}/purged/`) au lieu de `remove_file`, comparer le `mtime` en nanosecondes. | `commands/indexer.rs:227` (`remove_file`), `:57` (`has_any_laps` calculé à l'indexation), `:180` (revalidation à la seconde) | Test Rust : XML sans tour réécrit avec un tour dans la même seconde → `files_removed == 0` ; test « 100 % des fichiers vides » → purge refusée. |
| 2.3 | `scan_setups` : ne supprimer une ligne que si le fichier est **absent** (`!path.exists()`), jamais sur une erreur de lecture ; une erreur de `metadata` ne doit pas annuler tout le scan. | `commands/setups.rs:626-638` (`continue` sur erreur de `fs::read`), `:729-732` (suppression des absents) | Test : remplacer un `.svm` par un dossier homonyme → la ligne survit et `source` reste `app`. |
| 2.4 | Ajouter `PRAGMA busy_timeout=5000` et `tauri-plugin-single-instance` (focus de la fenêtre existante) ; dédupliquer `setup_laps` par (`recorded_at`, `lap_num`, `setup_file`). | `Cargo.toml` (pas de plugin single-instance), `db.rs:556-560` (pragmas sans `busy_timeout`) | Test : deux `Connection` concurrentes → attente, pas `SQLITE_BUSY` ; un second lancement refocalise la première fenêtre. |
| 2.5 | Migrations : `PRAGMA user_version` + migrations numérotées, erreurs propagées sauf « duplicate column » (aujourd'hui dix `let _ =`). | `db.rs:569-603` | Test : base avec un sous-ensemble de colonnes → `user_version` correct, aucune erreur silencieuse. |
| 2.6 | Mémoire des fichiers illisibles : table `failed_files(filename, path, mtime, error)` consultée comme `purged_files`, réessai seulement si le `mtime` change. | `commands/indexer.rs:506-533` (ancien `mtime` conservé → re-parsing et log à chaque démarrage) | Test : deux syncs sur un XML tronqué → une seule tentative de parse. |
| 2.7 | `recompute_event_ids` : ne recalculer que le lot modifié. | `commands/indexer.rs:917-971` (`UPDATE` sur toute la base à chaque sync) | Test : deuxième sync sans changement → `conn.total_changes()` stable. |

---

## Lot 3 — Exactitude des chiffres affichés (le plus sensible pour l'utilisateur)

> **Ordre imposé** : 3.1 et 3.2 d'abord (une seule définition par concept), puis les tests, puis les autres écarts.

| # | Action | Preuve | Terminé quand |
| --- | --- | --- | --- |
| 3.1 | **Une seule définition de « tour valide »** : exposer `is_lap_valid` (4 chronos) et renommer l'actuel `laps.is_valid` en `is_timed` ; faire consommer la même fonction par le détail de séance, le débrief, la régularité, les pastilles et les agrégats. | `xml_parser.rs:672` (`is_valid = lap_time > 0`), `indexer.rs:806` (4 chronos), `SessionDetail.tsx:369`, `lib/regularity.ts:46`, `lib/debrief/compute.ts:146` | Test : tour `lap_time=95` **sans** secteurs → rejeté partout, y compris dans le graphique et les pastilles. |
| 3.2 | **Un seul « tour optimal »** : exposer côté Rust `optimal_lap` (séance) et l'optimal du groupe ; supprimer `theoBest` de `SessionDetail.tsx`. | `indexer.rs:818-852`, `commands/queries.rs:422-462`, `commands/records.rs:159`, `SessionDetail.tsx:393-405` | Test : séance avec un tour pit aux meilleurs secteurs → Dashboard et page Session affichent **la même** valeur. |
| 3.3 | **Écart-type** : une seule convention (population, alignée sur Rust) ; interdire `std_dev ?? 0` ; masquer la carte « cohérence » si la valeur est nulle. | `SessionDetail.tsx:377-380` (affiche **100 %** avec un seul tour), `indexer.rs:876-886` (population), `lib/regularity.ts:35` (échantillon), `lib/ai/context/postrace-context.ts:237` | Test : séance à 1 tour → `consistency === null` ; séance à 5 tours → même valeur affichée et même valeur envoyée au coach. |
| 3.4 | **Carburant** : un seul helper `guardPerLap` utilisé par la stratégie, l'ingénieur et le détail de séance ; libeller explicitement « % réservoir / tour » là où c'est le cas. | `lib/strategy.ts:38` (lit `fuel_consumption` sans garde), `lib/lmuRest.ts:73` (`guardPerLap`, tolérance 40 %), `SessionDetail.tsx:384-391`, `postrace-context.ts:61-63` | Test : `fuel_consumption` aberrant (×2) → page Live et réponse vocale retombent sur la valeur du jeu. |
| 3.5 | **Compteur « Tours » du Profil** : afficher `total_laps_valid`, ou renommer (« Tours parcourus » vs « Tours valides ») et calculer le ratio sur une seule source. | `commands/queries.rs:233-247` (`COUNT(*) FROM laps`), `Profile.tsx:866-882`, `SUIVI.md` §3.4 | Test Rust : séance avec out-lap sans secteurs → les deux compteurs diffèrent, libellés explicites dans les 5 langues. |
| 3.6 | **Médiane** : deux champs distincts (`median_all_laps`, `median_clean_laps`) et deux libellés. | `indexer.rs:838-849` (pit incluses), `lib/regularity.ts:33-50` (exclusions), `SessionDetail.tsx:439`, `SessionExtras.tsx:69` | Test : séance avec 2 tours pit lents → l'écart attendu entre les deux valeurs est asserté. |
| 3.7 | **Pénalités / contacts** : remplacer `String.includes(nom)` par une regex sur le format réel du jeu + égalité de nom exacte. | `lib/debrief/compute.ts:201`, `lib/ai/context/postrace-context.ts:133` | Test : `Penalty given to Tommy:` → 0 pénalité pour « Tom ». |
| 3.8 | **Ordre des classes** : une seule table exportée (Rust + TS généré ou constantes identiques), départage secondaire, puis **mettre à jour `SUIVI.md` §3.6** (le code dit `LMP2 ELMS = 3`, la doc dit 2) après accord du mainteneur. | `models.rs:9-22`, `commands/queries.rs:767-772`, `lib/utils.ts:26-39`, `lib/engineer/text.ts:39`, `lib/ai/context/records-context.ts:24` | Test : unicité des rangs + valeur conforme à la doc mise à jour ; `rules.suite.ts` cesse d'asserter une liste recopiée. |
| 3.9 | **Pagination** : ajouter `, s.id DESC` à tous les tris paginés des séances. | `commands/queries.rs:744-748` puis `LIMIT/OFFSET` | Test Rust : deux séances même `event_id` et même type → union des pages 1 et 2 sans doublon. |
| 3.10 | **Filtre « version ≥ »** : filtrer avec le comparateur segment par segment (ou stocker une clé entière), plus de comparaison de chaînes en SQL. | `commands/queries.rs:731-737`, comparateur existant `:636-648` | Test : versions `9.9000` et `10.0000` avec `≥ 9.9`. |
| 3.11 | **Divers chiffres** : signe de `best_progression` (`Dashboard.tsx:243`), sentinelles 99 uniformisées (Rust `Option`, jamais de sentinelle en TS : `Profile.tsx:768` vs `Dashboard.tsx:248`), égalités de flottants dans `fastest_laps` (`queries.rs:196`), départage des favoris (`queries.rs:254`). | cf. `docs/audits/AUDIT-2026-12-04.md` §2 P3 | Tests unitaires Rust pour chacun ; aucun « +-3 » ni « P99 » possible. |

---

## Lot 4 — Réactivité et robustesse du runtime

| # | Action | Preuve | Terminé quand |
| --- | --- | --- | --- |
| 4.1 | Passer en asynchrone (`#[tauri::command(async)]` + `spawn_blocking`) les commandes longues : `sync_index`, `reindex_all`, `purge_empty_sessions`, `scan_setups`. Émettre la progression par événement. | `commands/indexer.rs:30,40,78`, `commands/setups.rs:583` — synchrones, donc sur le thread principal (règle documentée `commands/overlay.rs:13-20`) | Pendant une réindexation, la fenêtre reste peinte et l'UI reçoit au moins un événement de progression. |
| 4.2 | Ne plus tenir le `Mutex<Connection>` pendant le scan disque et le parsing : parser d'abord, écrire par lots (ou seconde connexion en lecture pour les commandes de lecture). | `commands/indexer.rs:34-35` + `commands/setup_usage.rs:142` (le thread live a besoin du verrou → plus de trames `live-data`) | Test : indexation lente simulée + `insert_lap` concurrent aboutit en < 100 ms ; les overlays continuent de bouger pendant la réindexation. |
| 4.3 | `get_live_data` : `async`, et renvoyer l'état par défaut si le thread de polling n'est pas actif (aujourd'hui extraction complète sur le thread appelant). | `commands/live.rs:2834-2850`, `:2734` | `get_live_data` sans jeu < 20 ms côté thread appelant. |
| 4.4 | Supprimer les `lock().unwrap()` des chemins audio / STT (`unwrap_or_else(|e| e.into_inner())`) : en `panic = "abort"`, une panique tue l'app en pleine course. | `Cargo.toml:75`, `commands/voice_input.rs` (~11 sites), `commands/stt_parakeet.rs:79,90,140` | Un `Mutex` empoisonné ne fait plus tomber le processus (test unitaire sur le helper). |
| 4.5 | Correctifs ponctuels Rust : `from_hex` refuse le non-ASCII (panique possible, `ai.rs:55-63`), arrêt/démarrage immédiat de la régie et des widgets ne doit plus renvoyer `EADDRINUSE` (`regie.rs:646-655`, `widget_server.rs:599-611`), valeurs `.svm` refusant les caractères de contrôle (`setups.rs:877-888`). | cf. `docs/audits/AUDIT-2026-12-04.md` §1/§4 | Tests unitaires dédiés à chaque cas (dont `regie_start → regie_stop → regie_start`). |

---

## Lot 5 — Interface : démarrage, fluidité, erreurs

| # | Action | Preuve | Terminé quand |
| --- | --- | --- | --- |
| 5.1 | Sortir les **données** du chunk initial : `APP_VERSION` dans un module dédié (plus d'import de tout `changelog.ts`), un seul dictionnaire i18n chargé (`import()` + `addResourceBundle`), changelog en `import()` paresseux. | `src/i18n/index.ts:4-9`, `stores/app.ts:23`, mesuré : chunk `index` **3,73 Mo** / 1,21 Mo gzip, dont ~2,07 Mo de données | Chunk `index` nettement réduit ; premier rendu inchangé dans les 5 langues (vérifier un changement de langue à chaud). |
| 5.2 | `lazy()` sur `LapChartModal` (et sur le graphe Recharts) dans le Dashboard ; envisager uPlot (déjà embarqué) pour la courbe. | `App.tsx:10` (Dashboard statique), `Dashboard.tsx:3-12`, `:60` | Recharts n'est plus dans le graphe statique du démarrage. |
| 5.3 | Télémétrie : stabiliser `yRange` (useMemo + comparaison par ref) pour que uPlot ne soit plus détruit/recréé à chaque image ; `useMemo` sur `lapSelectors` ; ne piloter le curseur que sur le graphe survolé. | `components/telemetry/studio/TelemetryStudio.tsx:543`, `TelemetryChart.tsx:221` (`yRange` en dépendance de création), `TelemetryView.tsx:863-886` | Lecture ×1 et ×10 sans reconstruction de graphe (compteur temporaire dans l'effet). |
| 5.4 | Carte Live : `useMemo` sur la projection et les tracés, `React.memo` avec positions seules, dichotomie dans `nearestIndex`. | `Live.tsx:1899-1916` (à 20 Hz), `components/IncidentDots.tsx:21-25`, `lib/trackMapGeom.ts:96-107` | Profiler sur `/live` en session : pas de recalcul de géométrie par trame. |
| 5.5 | Corriger la **fuite de listeners** : motif `alive` (`listen().then(fn => alive ? push(fn) : fn())`) partout où le motif fautif existe. | `Overlays.tsx:184,196,201,206` (le bon motif est 30 lignes plus haut, `:146-153`), `overlay/OverlayRoot.tsx:60-78`, `App.tsx:149-155`, `UpdateBanner.tsx:49-55`, `overlay/widgets/CoachWidget.tsx:34-36` | Compteur d'abonnements stable après 10 navigations `/overlays ↔ /live`. |
| 5.6 | Écritures de configuration : wrapper unique `apply(fn)` = `await` + `toastError` + retour arrière, appliqué aux ~64 sites de `ConfigV2.tsx`. | `ConfigV2.tsx` (64 `useAppStore.getState().set…`, aucun `.catch`), `stores/app.ts:1073` (IPC **avant** la mutation) | Forcer `set_config` en échec → l'utilisateur voit un message, l'interrupteur revient à sa position. |
| 5.7 | Erreurs de lecture : wrapper `safeInvoke` journalisant (`logError`, aujourd'hui 3 appels pour 144 `.catch(() => {})`) et état `{loading \| error \| empty \| data}` par liste, avec « Réessayer ». | `Profile.tsx:111`, `Classement.tsx:1005,1023,1176`, `Sessions.tsx:254`, `lib/log.ts:19` (`logWarn` sans appelant) | Couper le réseau : chaque liste affiche une erreur, pas un tableau vide ; le rapport de bug contient la trace. |
| 5.8 | `Classement` : `useMemo` sur les rangs (tri + `Map` au lieu de `same.filter` par ligne), pagination au-delà de ~200 lignes, `React.memo` sur la ligne. | `Classement.tsx:1029-1044` (O(n²) dans le corps du rendu, 1 000 lignes non virtualisées) | Profiler sur un combo > 500 pilotes : rendu fluide, rang identique. |
| 5.9 | `useTheme` : en faire un vrai store (`useSyncExternalStore`/Zustand) au lieu d'un `useState` par appelant. | `stores/theme.ts:19-35`, appelé en 5 endroits (dont `Header.tsx:56` et `ConfigV2.tsx:330`) | Basculer le thème par l'en-tête puis par la carte d'apparence laisse un seul état cohérent. |
| 5.10 | `SessionDetail` : garde `cancelled` sur le chargement principal ; overlays High FPS : ne `setState` que si les valeurs lissées changent et couper la boucle sans donnée ; `ConfigV2` : sortir les branches mortes (`const flat = true`, `ExpertOnly` inopérant) et factoriser `SettingRow`/`Segmented`. | `SessionDetail.tsx:176-185`, `overlay/useOverlayData.ts:127-147`, `ConfigV2.tsx:3352`, `:314` | Navigation rapide A→B affiche B ; pas de re-rendu 60 Hz sans trame ; une seule ligne de réglage dans le code. |

---

## Lot 6 — Sécurité applicative et vie privée

| # | Action | Preuve | Terminé quand |
| --- | --- | --- | --- |
| 6.1 | `ai_chat` / `ai_chat_stream` / `ai_list_models` : valider l'URL côté Rust (liste blanche d'hôtes, `https` obligatoire sauf boucle locale explicitement autorisée), refuser les en-têtes `Host`/`Cookie`, journaliser l'hôte seul. | `commands/ai.rs:285-299,305-370,472-483` ; le bon modèle existe : `commands/tts_cloud.rs:31-38` ; côté front `lib/ai/providers/custom.ts:24-42` | Test : `ai_chat("http://192.168.1.1/")` rejeté sans requête réseau ; un fournisseur « personnalisé » légitime fonctionne toujours. |
| 6.2 | Resserrer la CSP : énumérer les hôtes réellement utilisés (`https://lmu.cparfait.ovh`), retirer `https:` de `connect-src`/`img-src`, retirer `asset:`/`http://asset.localhost` (non utilisés), `frame-src` au strict nécessaire. | `src-tauri/tauri.conf.json:30` | Classements, widget local, régie et overlays fonctionnent ; un `fetch` vers un hôte non listé est bloqué. |
| 6.3 | Chemins issus de l'IPC : n'accepter pour `save_image_file`/`save_text_file`/`export_setup` que des emplacements autorisés (`app_data_dir` + sélecteur natif mémorisé), et valider `tools_launch_now` contre la liste `KNOWN` + chemins configurés. | `commands/queries.rs:1048-1071`, `commands/setups.rs:1126-1158`, `commands/tools.rs:349-377,577-588`, `commands/system.rs:70-88` | Test : `tools_launch_now("C:\\Windows\\System32\\calc.exe")` échoue ; l'export d'image du graphique fonctionne toujours. |
| 6.4 | Clés API IA : les déplacer dans le coffre Windows (`CredWriteW`, comme `community_vault.rs:32-49`) et **purger** l'ancien stockage en clair `ai_api_key`. | `commands/ai.rs:19-45` (clé dérivée de `COMPUTERNAME`+`USERNAME`), `:118-129` (lecture en clair conservée) | Base copiée sur une autre machine → aucun déchiffrement ; `grep ai_api_key` ne trouve plus de lecture en clair. |
| 6.5 | Intégrité des téléchargements : SHA-256 (et taille) pour les modèles Vosk, hash figés dans les scripts `fetch-piper.ps1` / `fetch-vosk.ps1` / `fetch-sherpa.ps1`, voix `.onnx` figées sur un commit (déjà fait côté `assets.rs:56-70`). | `commands/assets.rs:475-503` (Vosk sans somme), `scripts/fetch-*.ps1` (aucun `Get-FileHash`, `resolve/main` flottant) | Modifier un octet de l'archive fait échouer le téléchargement/le script ; le modèle valide s'installe toujours. |
| 6.6 | Régie : plafond de connexions actives (≈ 8), pool plutôt qu'un thread par connexion, expiration des jetons (12 h d'inactivité), purge périodique des états, `clients` = connexions réellement ouvertes. | `commands/regie.rs:625-631`, `:534-537`, `:592` (compteur = jetons cumulés) | Test : 20 connexions → la 9ᵉ reçoit `503` ; 3 connexions + 1 déconnexion → `clients == 1`. |
| 6.7 | Service communautaire : documenter **et** aligner le stockage SteamID (le code garde le SteamID64 en clair alors que `steam.ts` affirme ne garder qu'un HMAC) — décision à faire valider par le mainteneur ; restreindre `clientIp` à un seul en-tête de confiance ; jeton minimal sur `/register` ; `permissionsPolicy` sur le site ; `Content-Type` d'avatar limité à jpeg/png/webp. | `community/api/src/steam.ts:10-12` vs `:142-148`, `ingest.ts:228-243`, `app.ts:137-143,216,296`, `avatar.ts:84` | La documentation et la base disent la même chose ; varier `X-Forwarded-For` ne contourne plus un quota ; les en-têtes du site incluent `Permissions-Policy`. |
| 6.8 | Secrets et sauvegardes sur le poste : chiffrer les dumps, vérifier après chaque dump (`pg_restore -l` + taille non nulle, sinon alerte), sortir les dumps du poste de développement. | `community/backups/` (dumps réels en clair, six fichiers de **0 octet**), `community/docker-compose.yml:85-103` | `Get-ChildItem community/backups \| Where Length -eq 0` vide + restauration vérifiée. |

---

## Lot 7 — Accessibilité

| # | Action | Preuve | Terminé quand |
| --- | --- | --- | --- |
| 7.1 | Migrer les modales maison sur `@radix-ui/react-dialog` (déjà présent) : `role`, `aria-modal`, `aria-labelledby`, piège de focus, restitution du focus, Échap. 25 modales concernées ; `DialogHost` est déjà le bon modèle. | `ConfigV2.tsx:3155`, `NewSetupDialog.tsx:128`, `LapChartModal.tsx:408`, `SpotterCommandsModal.tsx:166`, `VoiceIntroModal.tsx:25` ; modèle : `DialogHost.tsx:39-54,117-128` | Parcours au clavier seul (Tab, Maj+Tab, Entrée, Échap) sur la configuration et les setups ; focus rendu à l'élément déclencheur. |
| 7.2 | `id` + `htmlFor` sur les 53 `<label>` sans cible, `aria-labelledby` sur les contrôles de `SettingRow`/`ToggleRow` (curseurs, interrupteurs, champs numériques, zones de texte). | `ConfigV2.tsx:1070-1151` (aucun `htmlFor`, aucun `id`), `components/config/VoiceSetupRows.tsx:403-416` | Audit axe-core sur `/config` : plus de champ sans nom accessible. |
| 7.3 | Noms des boutons icône seule (9 cas, dont deux « fermer ») ; `CarLogo` : motif `useState` + `useEffect` (effet de bord en rendu aujourd'hui) ; `CarImage` : ne plus demander un `.webp` inexistant. | `LapChartModal.tsx:518`, `NewSetupDialog.tsx:140`, `ConfigV2.tsx:1101`, `components/CarLogo.tsx:9-13`, `CarImage.tsx:14` | Axe-core `button-name` propre ; logos visibles au premier affichage ; plus de 404 dans la console. |
| 7.4 | i18n : trois clés `lapChart.*` (aujourd'hui « Tours »/« Best »/« Date » en dur), aligner `leaderboard.nth` (l'anglais attend `{{sfx}}`), pluriel de `live.vLapTime`, et supprimer/wirer les 14 exports morts (dont `logWarn`). | `LapChartModal.tsx:854-862`, `src/i18n/fr.ts` / `en.ts`, `lib/log.ts:26` | Plus aucune chaîne française en dur ; rendu correct du rang en anglais ; `logWarn` utilisé par le wrapper de 5.7. |

---

## Ce qu'il ne faut PAS faire sans le mainteneur

- **Changer l'ordre des classes** (§3.6) : code et documentation se contredisent ; trancher est une décision produit.
- **Modifier le périmètre de la purge** (quarantaine, seuil) **et** la politique SteamID : deux choix visibles qui touchent les données de l'utilisateur et la conformité.
- **Déplacer la clé de signature / régénérer la paire** : à coordonner avec les installations existantes et le secret GitHub (`TAURI_SIGNING_PRIVATE_KEY`).
- **Toucher aux défauts des réglages** (§2 : annonces actives, analyse toujours active, thème sombre par défaut).
- Toute correction visible par l'utilisateur doit **loger dans `src/lib/changelog.ts`** (5 langues, `dev: true`) et être annoncée dans `SUIVI.md` §8 — sinon la revue de sortie la refusera.

## Ordre recommandé sur une journée

1. **Lot 1** (1.1 → 1.3) : sécurité de la livraison, sans effet sur le produit.
2. **Lot 2** (2.1 → 2.3) : intégrité, avec copies des XML.
3. **Lot 3** (3.1 → 3.5) : cohérence des chiffres + tests extraits de `SessionDetail`/`Dashboard`.
4. Le reste au fil de l'eau, un lot par branche.

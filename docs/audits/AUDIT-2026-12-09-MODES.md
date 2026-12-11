# Audit des modes — Setups, Coach IA, Voix ingénieur/spotter

Date : 2026-12-09 · Périmètre : arbre de travail non commité (`git status` = 147 fichiers modifiés, dont ~2 200 ajouts sur les trois domaines) · Aucun fichier de code modifié par cet audit.

> **Suivi (2026-12-09, après l'audit)** : les correctifs du §7 ont été appliqués le jour même — voir
> l'entrée de tête de `SUIVI-JOURNAL.md`. Résultat : `npm run lint` 0 erreur (le `\b` du test), radio
> fiabilisée (chiens de garde, file/priorité, « Répète »), Coach (annulation par tour, doctrine unique,
> contexte de la bonne séance, objectifs plafonnés), setups (fichier relu du disque, notes multilignes,
> groupes LMP2 WEC/ELMS, dupliquer, mixte, bornes), mode « Complet » rendu à son comportement historique.
> **Les quatre optimisations restantes ont été traitées le même jour** : « oui » mains libres (reconnaisseur
> dédié à la fenêtre de réponse, sans mot déclencheur), latence (rendu radio mémorisé, double reconnaissance
> en parallèle, préchauffage annulable), budget de contexte (transcription 6 000 caractères, 24 tours, plafond
> global `capContext`), service de pénalité (exception documentée en **D-45**). À vérifier en jeu : micro et
> pénalité.

## 0. État de santé mesuré

| Vérification | Résultat |
|---|---|
| `tsc -b` | ✅ 0 erreur |
| `npm run build` | ✅ build OK (chunk principal 2,03 Mo, avertissement de taille inchangé) |
| `cargo check` | ✅ 0 erreur (1 avertissement : `MiniSectors::zones` jamais utilisé) |
| `npm test` (runner coach) | ✅ **11 825 assertions, 0 échec** |
| `eslint .` | ❌ **1 erreur** (`atelier.suite.ts:470`) + 9 avertissements |
| i18n 5 langues | ✅ 5 057 clés par langue, 0 manquante, 0 vide (vérifié par script, pas seulement par le typage) |
| Changelog 1.0.11 | ✅ présent (`dev: true`, localisé) mais **contient des entrées contradictoires** (§4.1) |

Conclusion : le socle est sain (typage, build, backend, 11 825 tests). Ce qui ne va pas est localisé et corrigeable sans refonte.

---

## 1. Trois défauts transverses à corriger d'abord

### 1.1 `npm run lint` est cassé, et le test concerné ne teste plus rien

`src/lib/coach/testkit/suites/atelier.suite.ts:470` contient **deux caractères de contrôle 0x08 (backspace) à la place du `\b`** :

```
!/<0x08>aero<0x08>/.test(sys)
```

- ESLint échoue (`no-control-regex`) → `npm run lint` ne passe plus.
- Surtout : la regex ne peut jamais correspondre à « aero » → **l'assertion est vide**, elle passe toujours. Le garde-fou « pas de rubrique Aero sans écart aéro » ne protège plus rien.
- Cause probable : un `\b` converti en caractère de contrôle par un outil de réécriture ou un copier-coller.

Correctif : `!/\baero\b/.test(sys)`.

### 1.2 Le même type de corruption existe dans le code de production

`src/lib/voice.ts:830` :

```ts
const sig = entries.map((e) => e.text).join("<0x01>");
```

Le séparateur est un **caractère 0x01 littéral**, invisible à la lecture (on croit voir `join("")`). C'est la signature qui décide de recompiler le lexique des gabarits ; sans séparateur effectif, deux listes différentes peuvent produire la même signature. Le fichier a déjà subi ce type d'altération une fois (§1.1).

Correctif : `join("\u0001")` (échappé) ou `JSON.stringify(texts)`.

### 1.3 `SUIVI.md` décrit des fonctions qui ne sont plus dans le code

- `SUIVI.md:5` annonce « Dernière mise à jour : 2026-11-23 » (le journal va jusqu'au 2026-12-09).
- Le journal du 2026-12-09 (`SUIVI.md:1046-1067`) décrit un **bandeau `GameVoicesBanner`**, des réglages `gameVoicesCoexist` / `gameSpotterCoexist` et `lib/gameVoicesActions.ts`. **Aucun de ces trois éléments n'existe** : `0` occurrence dans `src/`, pas de fichier. Le code a été simplifié ensuite en cohabitation **automatique** (lue dans le profil du jeu), et le changelog l'écrit (`« Voix de Le Mans Ultimate : l'option et le bandeau d'avertissement disparaissent »`), mais le journal ne l'a pas été.
- L'entrée la plus récente (« gommes, devant/derrière, bandeau régie centré, Piper ») est **à la fin du fichier** (`SUIVI.md:11533`), après la note d'archives, donc hors du journal en ordre antéchronologique où on la cherche.

Correctif : mettre à jour la ligne 5, réécrire la fin de l'entrée du 9/12 avec l'état réel (cohabitation automatique), remonter l'entrée égarée en tête de section 8.

---

## 2. Setups

### 2.1 Ce qui ne va pas

**A. La fiche affiche un instantané, l'écriture repart du fichier — sans le dire.** (à vérifier en usage réel)
`get_setup_content` renvoie `entry.content_json`, la base (`src-tauri/src/commands/setups.rs:901-906`), alors que `update_setup` relit le disque (`setups.rs:974-977`). Les patchs de l'assistant/audit/profils sont calculés en **index absolus** à partir de l'instantané (`src/lib/setupAssistant.ts:304-323`). Si le pilote a retouché le setup dans le garage du jeu après le dernier scan, « +1 cran » peut écrire un cran **inférieur** : le fichier protégé n'est pas écrasé, mais la valeur écrite est fausse.
→ Faire lire le disque par `get_setup_content`, ou envoyer des **deltas** bornés côté Rust.

**B. Une note sur plusieurs lignes fait échouer toute la sauvegarde.** (certain)
`src/routes/SetupDetail.tsx:649-652` écrit la note en `Notes="…"`, y compris ses `\n` ; `setups.rs:931-933` refuse tout caractère de contrôle et **annule l'ensemble des réglages de la session d'édition**. Le champ est une `<textarea rows={5}>` (`SetupDetail.tsx:863-869`), donc le cas est normal, pas exotique. Le retour est un toast d'erreur technique.
→ Normaliser la note en une ligne avant l'envoi (comme le fait déjà Rust pour les commentaires) ou la router par `set_setup_notes`.

**C. « Un seul groupe par nom de voiture » mélange LMP2 WEC et ELMS.** (certain)
`setups.rs:829-833` : `groups.entry(s.car.clone())`, et `car_class` vient du **premier** fichier rencontré. La classe du groupe sert ensuite de filtre dans `coachSetup.ts:294,371`. Contraire à la règle verrouillée « LMP2 WEC / ELMS jamais mélangées ».
→ Clé de groupe `(car, car_class)`.

**D. Un réglage présent seulement dans B est promis par la vue « mixte » puis jamais écrit.**
`src/lib/setupMix.ts:24-26` retient `value_b` pour toute ligne `is_diff` (vrai aussi quand A n'a pas la clé) ; `setups.rs:936-940` ne fait que **mettre à jour** un paramètre existant, sans jamais l'ajouter. Le fichier produit ne correspond pas à l'écran, sans message.
→ Insérer la clé manquante, ou griser/désactiver ces lignes à la sélection.

**E. Audit IA : après « Créer », les mêmes propositions peuvent rester actives.** (à confirmer sur navigation)
`src/components/SetupAuditPanel.tsx:158-161` crée la version puis `navigate()` **sans remettre `result` à zéro** ; `SetupDetail` n'est pas re-monté par la route (`key` absent). La `Map pending` n'est lue qu'au montage (`:78-79`), donc elle ne sert pas dans ce cas. Un second clic écrit les mêmes crans une deuxième fois.
→ `key={entry.id}` sur le panneau, ou `setResult(null)` avant `navigate`.

**F. Trois définitions de « bornes d'un réglage », deux définitions de « circit écrivable ».**
`restMax` (`setupAssistant.ts:195-198`) ne reconnaît pas les réglages **par roue** (`WM_SPRING-W_FL`…) que `restTarget` (`setupNotches.ts:105-113`) sait mapper → pas de maximum, donc « +1 » possible au-delà de la plage. Même duplication pour les circuits écrivables (`NewSetupDialog.tsx:136-150`, `coachSetup.ts:273-300`, `CoachSetupCard.tsx:63-70`) et pour le trio `garageBounds → learnForCar → learnableEntries` recopié dans 4 écrans.

**G. Détails réels mais mineurs** : « Dupliquer » utilise un nom fixe `_copy` (`SetupDetail.tsx:300-303`) quand les autres chemins calculent un nom libre ; `delete_setup` efface sans `.bak` alors que toute écriture en crée un (`setups.rs:1172-1176` vs `:188-191`) ; les commentaires `//` du `.svm` sont perdus à la première réécriture (`setups.rs:426-428`) ; `inertParams(svm, null, table)` fiche setup (`SetupDetail.tsx:388`) n'a pas les bornes du jeu alors que l'audit les a → des réglages réellement ajustables peuvent être grisés.

### 2.2 Comment ça marcherait mieux

1. **Une seule source pour les bornes** (`setupNotches.ts`) utilisée par l'audit, l'assistant, les profils et la fiche — supprime la classe de bug « cran hors plage » et le grisage à tort.
2. **Écriture par deltas** plutôt que par index absolus : la base périmée ne peut plus inverser un cran.
3. **Une commande Rust unique** « créer une version » (duplicate + update + notes = 3 réécritures aujourd'hui, `src/lib/setupVersion.ts:58-82`).
4. **Mutualiser les lectures de la fiche** : `Setups.tsx:717` relit toutes les statistiques à chaque clic alors que la page a déjà la `Map` ; `SetupDetail` enchaîne 4 lectures que chaque panneau refait.
5. **Découper `SetupDetail.tsx`** (1 347 lignes) et mémoïser `garageCell`/`garageTable` (recréés à chaque frappe → tout le garage se re-rend à chaque caractère).

---

## 3. Coach IA

### 3.1 Ce qui ne va pas

**A. Le « Stop » de génération n'arrête rien et peut réécrire la réponse suivante.** (certain)
`stopGeneration` pose `cancelRef=true` (`src/components/AICoachPanel.tsx:590`) mais `runTurn` **remet `false` dès le tour suivant** (`:528`) ; il n'y a aucune annulation côté Rust (`ai_chat_stream` n'accepte pas d'identifiant, `read_timeout` 90 s). Le flux abandonné continue, ses `onToken` voient `false` et réécrivent le fil par-dessus la nouvelle réponse (`:550-552`), et son `finally` remet `busy=false` en pleine génération (`:584`).
→ Identifiant de flux par tour + comparaison avant chaque `setThread`, et une commande Rust d'annulation.

**B. Deux doctrines de setup contradictoires dans le même prompt.** (certain)
`src/lib/ai/context/general-context.ts:547-557` : « base: the driver's setup … propose changes as deltas from this base » ; `src/lib/ai/coachSetup.ts:523` : « The app — not you — builds the setup … not from one of the driver's setups ». Les deux blocs sont concaténés au même message (`AICoachPanel.tsx:669-673`). Contraire à la décision verrouillée du 2026-12-07.
→ Quand `prepareCoachSetup` a produit un plan, ne pas joindre `setupRequestText`.

**C. « Compare mon setup complet » est pris pour « fabrique-moi un setup complet ».** (certain)
`src/lib/ai/coachSetup.ts:89-92` : la seule présence de « setup » + « complet » à ±3 mots suffit, sans verbe de fabrication. La réponse du modèle est alors remplacée par `lab.coachSetup.reply` (`AICoachPanel.tsx:682-687`).
→ Exiger un verbe de fabrication, ou la forme « setup complet » en tête de question.

**D. Contexte injecté d'une autre séance.** (certain)
`AICoachPanel.tsx:665-668` joint `chassisContext(ch.report, ch.trial, …)` et `insightsContext(...)` pour **n'importe quelle** analyse, alors que le store châssis porte la voiture/circuit de la **dernière séance roulée** (`src/lib/chassis/useChassisMeasure.ts`, clé `track|car|session`). Le bloc s'annonce « Measured on track this session ». Sur une analyse post-course d'un autre combo, le coach conseille à partir de mesures étrangères.
→ Clé de session dans le store, injection conditionnelle.

**E. Aucun budget de tokens.** (à confirmer sur une session réelle avec transcription vidéo)
`postrace-context.ts:24` garde 40 tours, `video-guides.ts:17` plafonne la transcription à 16 000 caractères, 5 notes épinglées de 1 500 caractères (`ai.rs:516`), historique borné en **tours** (8) et non en caractères (`AICoachPanel.tsx:92`), alors qu'Ollama a `num_ctx = 16384` et `num_predict = maxTokens + 1024` (`providers/ollama.ts`). Quand ça dépasse, Ollama **coupe le début**, donc le prompt système.
→ Budget par section + global, calculé avant l'envoi, et `num_ctx` ajusté.

**F. Latence et pertes silencieuses** : l'analyse post-course attend la référence communautaire **jusqu'à 8 s** avant d'ouvrir le flux (`AICoachPanel.tsx:1457-1461`) ; une demande de setup venue de la page Setups est **perdue sans message** si le coach n'est pas prêt (`:697`) ; la dictée PTT vide le champ puis abandonne si `ready` est faux (`:639` + `:522`).

**G. Code mort trompeur** : la branche « base neutre d'un autre circuit » (`coachSetup.ts:525`, `CoachSetupCard.tsx:315`, clé `lab.coachSetup.baseOther` en 5 langues) est **inatteignable** — le filtre impose le circuit demandé (`coachSetup.ts:397-399`). Le commentaire d'en-tête (`coachSetup.ts:13-14`) autorise encore ce que la décision interdit. À supprimer, sinon il sera « corrigé » un jour dans le mauvais sens.

### 3.2 Comment ça marcherait mieux

1. **Annulation de bout en bout** : un identifiant de flux, un `ai_chat_cancel`, un cleanup au démontage — supprime les réponses fantômes et la perte au changement de page.
2. **Budget de contexte explicite** (plafond par section + `num_ctx`/`maxTokens` cohérents) : protège le prompt système, réduit le coût et accélère le premier jeton.
3. **Premier jeton** : ne plus bloquer sur la communauté (8 s), précharger le contexte à l'ouverture, lancer `ensureOllamaModel` en parallèle de la construction du contexte.
4. **Un seul chemin pour le setup** (app qui fabrique, modèle qui explique) : supprime la contradiction et le faux positif « compare ».
5. **Vérification de complétude de la banque de phrases** : la génération est plafonnée à 3 000 jetons de sortie (`ai/phrasebank-gen.ts:24`), la troncature est absorbée en silence et l'échec est invisible (`coachPhrasebank.ts:109-113`). Générer par lots et exposer l'état.

---

## 4. Voix ingénieur / spotter

### 4.1 Ce qui ne va pas (les deux plus graves d'abord)

**A. Une perte du relâchement push-to-talk coupe la radio pour de bon.** (certain, non reproduit à l'audio)
`src/lib/voice.ts:442` : `if ((talkSilence && driverTalking) || …) return false;` — `driverTalking` n'a **aucun délai d'expiration** (`:425-438`). Si l'événement de relâchement manque (bouton volant débranché, changement de micro, `voice_input_stop` pendant l'écoute), vrai pour toujours : spotter, écarts, carburant, pneus, stratégie muets, seuls les `critical` passent. Le pilote conclut que l'app est cassée.
→ Horodatage + libération automatique (30 s) dans `setDriverTalking`, et libération dans le `catch` de `ptt_begin`.

**B. Une lecture qui n'émet jamais `end` gèle la file et laisse le micro coupé.** (certain sur le code)
`pump()` sort immédiatement tant que `current` existe (`voice.ts:1206`), et la fin n'est signalée que par `u.onend` / `src.onended` (`:563-572`, `:615-619`) — sans délai maximal. `micMuted(true)` (`:561`, `:613`) n'est alors jamais annulé : plus aucune annonce **et** plus de mot déclencheur.
→ Durée maximale de lecture (longueur estimée × 3 + 5 s) qui appelle `end(false)`.

**C. « Dis oui pour confirmer » n'écoute rien dans la configuration par défaut.** (certain)
`voice_input.rs:671` : `let Some(r) = rec.as_mut() else { continue };` — `rec` n'est construit que si un mot déclencheur est fourni (`:526`). Or `useCoachVoice.ts:121` passe `null` quand le mot déclencheur est désactivé, ce qui est **le défaut** (`src/stores/app.ts:610` : `wakeWordEnabled: false`). Le bloc « réponse attendue » (`:687-711`) qui émet `answer-listen` est donc inatteignable : l'ordre du stand expire en 30 s sans avoir été écouté. Le journal du 9/12 affirme l'inverse.
→ Reconnaisseur dédié à grammaire fermée (`answerGrammar`) même sans mot déclencheur, ou annoncer « appuie sur Parler et dis oui ».

**D. `announce()` vide la file, y compris les alertes critiques en attente.**
`voice.ts:1382` appelle `cancelSpeech()` qui fait `queue = []` (`:1355`). Toutes les réponses au pilote passent par là (`ask.ts:286`) : une crevaison en file derrière un callout spotter est perdue au moment où le pilote pose une question.
→ `cancelSpeech({ keepCritical: true })`.

**E. Le dédoublonnage rejette la nouvelle annonce quel que soit son rang.**
`voice.ts:1333` : `if (queue.some((it) => it.text === text)) return;` — un `critical` dont le texte est déjà en file `chatty` est refusé.
→ Si le rang est supérieur, remplacer l'entrée existante.

**F. « Répète » redit la dernière annonce *mise en file*, pas la dernière *entendue*, et n'est pas remis à zéro.**
`voice.ts:1328-1330` (affecté avant le test de doublon), et `cancelSpeech()` ne remet rien à zéro (`:1351-1364`). Après un changement de séance, « Répète » redit l'annonce précédente avec des chiffres faux.
→ Mémoriser dans `notifySpeech("start")`, vider dans `cancelSpeech()`.

**G. Le canal est tenu deux fois autour d'un appel spotter.**
`holdChannel(item)` est appelé au début **et** à la fin (`voice.ts:560`/`555`, `:612`/`607`) avec `SPOT_HOLD_MS = 4000` : ~8 s de silence pour les annonces non critiques à chaque appel, et des appels rapprochés repoussent le canal en continu.
→ Ne tenir le canal qu'à la fin.

**H. Le mode « Complet » n'est plus le comportement historique.** (écart avec `SUIVI.md:68`)
Les filtres **nouveaux** s'appliquent avant `decide(..., full)` : cohabitation (`useRaceEngineer.ts:2614`), politique radio dont le filtre « gros dégâts » non conditionné par `phases` (`policy.ts:224`). « Complet » ne redit donc pas tout.
→ Conditionner ces filtres à `mode === "engineer"`, ou le dire dans l'UI.

**I. Anti-redite par tours bloquée au tour 0.**
`arbiter.ts:171-177` : `lap - at < textRepeatLaps` — au tour de formation et au 1er tour (très longs), aucune phrase ne peut être redite ; idem sans bouclage de tour.
→ Compter en secondes.

**J. Les notes vocales court-circuitent le pipeline.**
`useVoiceNotes.ts:174` teste `isSpeaking()` **avant** un `await` puis démarre `src.start()` directement (`:177-192`) : ni priorité, ni `radioStart`, ni coupure du son du jeu, ni sous-titre.
→ Passer par `speak()`/`playBuffer` avec `priority: "chatty"`.

**K. Raccourcis morts et petits surcoûts** : `parsePressureUnit` n'est plus qu'un repli ; `RACE_PROFILES` porte 4 champs (`radioMode`, `radioPhases`, `radioBudgets`, `proximitySpotter`) que `radioAuto.ts:32` n'applique jamais ; le texte d'aide du préréglage (`fr.ts:3656`) promet encore de régler « le débit, les phases, les budgets, le spotter » d'un coup ; 130 ms de retard ajoutés à **chaque** annonce Piper même quand l'habillage radio est coupé (`voice.ts:623` vs `radioFx.ts:290`) ; `prewarmSpeech` est séquentiel et non annulable (`voice.ts:722-731`) ; `clearSpeechCache()` du coach efface aussi les tampons de l'ingénieur (`voice.ts:755-758`, appel `useCornerCoach.ts:327`).

### 4.2 Comment ça marcherait mieux

1. **Deux chiens de garde** (lecture + `driverTalking`) avant toute optimisation : ce sont eux qui produisent le symptôme « la radio ne dit plus rien ».
2. **Priorité et file honnêtes** : `announce` qui préserve les critiques, dédoublonnage par rang, « Répète » indexé sur le parlé réel.
3. **Latence** : mémoïser le rendu radio par (tampon, style) au lieu de le refaire à chaque lecture (`voice.ts:1196`), et supprimer l'offset de 130 ms quand l'habillage est coupé.
4. **STT** : `ptt_end_dual` fait **deux** reconnaissances **en série** sur le même PCM (`voice_input.rs:981-983`) — les paralléliser et sauter la lecture stricte si la dictée libre matche déjà une commande ; ajouter le reconnaisseur de réponse (§4.1 C).
5. **Diagnostic visible** : l'arbitre calcule `rejected` (cooldown, dominé, rafale, périmé, doublon) et **rien n'est journalisé** (`useRaceEngineer.ts:2622,2639`). Une ligne par rejet critique rendrait « pourquoi ça n'a pas parlé » diagnosticable en une minute.

---

## 5. Le point « modes » proprement dit

Les trois domaines ont chacun un sélecteur de mode ; c'est là que les incohérences se voient le plus :

| Mode | Ce que l'UI promet | Ce que le code fait |
|---|---|---|
| Radio `Auto` / `Personnalisé` | « s'adapte à ta course » | applique **uniquement** `extras` du profil (`radioAuto.ts:32`) ; un seul interrupteur de famille bascule en `Personnalisé` (`app.ts:1505`), sans le dire |
| Radio `Ingénieur` / `Complet` | « Complet dit tout, à chaque fois » (5 langues) | les filtres de cohabitation et de politique s'appliquent aussi en `Complet` (§4.1 H) |
| Coach `Practice/Qualif/Course/Drill/Découverte` | modes par séance | la Qualif est **muette en roulage** (`coach/mode.ts:63-83`) sans réglage pour revenir au comportement complet |
| Setups (onglets Basique/Audit/Profils/Partage) | une même fiche, une même vérité | trois définitions des bornes, deux des circuits écrivables, compteur « réglages figés » calculé sur tout le fichier en onglet Basique (`SetupDetail.tsx:667`) |

Décision à prendre (mainteneur) : soit « Complet » redevient littéralement l'ancien comportement, soit son libellé change. Aujourd'hui les deux sont faux.

---

## 6. Changelog 1.0.11 : contradictions à nettoyer avant publication

Trois entrées décrivent une option et un bandeau qui **n'existent plus** dans la même version :

- « Ingénieur, spotter et directeur de course de LMU ensemble : **une nouvelle option** laisse au directeur du jeu… »
- « Voix du jeu : quand tu actives l'ingénieur, **un bandeau** prévient… »
- « Voix de Le Mans Ultimate : **l'option et le bandeau disparaissent.** »

Elles sont mélangées à 250 autres items. Avant de publier : garder la dernière formulation, supprimer les deux premières, et vérifier que les deux entrées « Spotter de proximité : plus aucun réglage à remplir » et « Pressions : unité du jeu » restent cohérentes avec la suppression de `SpotterTuningRows`.

---

## 7. Ordre d'action conseillé

1. **Jour 1 — réparer ce qui casse** : `\b` du test (§1.1), séparateur de `voice.ts:830` (§1.2), chien de garde lecture + `driverTalking` (§4.1 A/B), notes multilignes (§2.1 B).
2. **Jour 2 — sécurité radio** : `announce` qui garde les critiques, dédoublonnage par rang, « Répète » indexé sur le parlé, canal tenu une seule fois, `answer-listen` sans mot déclencheur.
3. **Semaine — cohérence des trois domaines** : doctrine de setup unique (§3.1 B/C), annulation du coach (§3.1 A), base périmée des setups (§2.1 A), groupe LMP2 WEC/ELMS (§2.1 C).
4. **Ensuite — optimisation** : budget de contexte, latence TTS/STT, mutualisation des lectures setups, diagnostic des rejets radio.

## 8. Ce que cet audit n'a pas vérifié

- Aucun essai **en jeu** : pas de LMU, pas de micro, pas de carte son ici. Les constats radio sont lus dans le code, pas entendus.
- Le rendu Tauri des écrans (fiche setup, panneaux d'audit) n'a pas été ouvert : seuls le typage, le build et les tests automatiques ont tourné.
- `tts_local_server.rs` (voix Piper locale) survolé seulement.
- Les tailles réelles de contexte du coach (tokens) ne sont pas mesurées : le constat §3.1 E est un calcul de marge.
- `router.ts`, `cloudVoiceSegments.ts`, `radioFx.ts` (profil/limiteur) lus par blocs ciblés, pas intégralement.

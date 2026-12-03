# Plan — Voix Cartesia préparée, livrée à tous les joueurs

> Demande du mainteneur (2026-11-06, redite le 2026-11-23) : « proposer les voix Cartesia
> par défaut, sauf quand on n'a pas la phrase ». Statut (2026-11-23) : **lots A, B, C faits** ; D en partie (ligne de téléchargement) ; E à faire ;
> paquet FR prêt, EN/ES/DE/IT à générer ; publication bloquée par la réponse de Cartesia (§ 3).

## 1. Objectif

Un joueur **sans clé Cartesia** entend par défaut la voix Cartesia pour toutes les phrases
que l'ingénieur dit mot pour mot (drapeaux, spotter, coach, accusés…) et pour les annonces
chiffrées recollées à partir de morceaux. Piper ne parle que **quand la phrase n'existe pas**
dans le paquet : noms de pilotes, textes libres, réponses de l'IA, phrases personnalisées
par le joueur, phrases ajoutées dans une version plus récente que le paquet.

Rien ne part sur le réseau en course : le paquet est un téléchargement unique, lu sur le disque.

## 2. Ce qui existe déjà (réutilisé tel quel)

| Brique | Où | Rôle dans le plan |
|---|---|---|
| Liste exacte des phrases et morceaux | `lib/cloudVoicePrepList.ts` (`buildPrepList`) | Liste à générer, par langue |
| Clé d'une phrase | `cloudVoice.ts` `cacheKeyFor` = sha256(`fournisseur\|modèle\|voix\|langue\|vitesse\|texte`) | Nom de fichier dans le paquet |
| Lecture depuis le disque, sans réseau | `cloudCachedAudio(Many)`, `tts_cloud.rs` | Lecture du paquet |
| Assemblage des annonces chiffrées | `cloudVoiceSegments.ts`, `assembledBuffer` | Annonces chiffrées en voix Cartesia |
| Repli Piper si absent | `voice.ts` `cloudAudio` → `null` | « Sauf quand on n'a pas la phrase » |
| Téléchargements vérifiés (taille + sha256) | `assets.rs` | Téléchargement du paquet |

Mesure réelle (2026-11-23, script du lot A) : **318 phrases et morceaux en FR, 9,4 Mo**, tous repris du cache
local du mainteneur (0 $). Estimation précédente (SUIVI 2026-11-06) : ≈ 850 phrases et morceaux par langue, ≈ 25 Ko par
fichier → **≈ 20 Mo par langue, ≈ 100 Mo pour les 5**. Coût de génération mesuré :
784 caractères ≈ 0,04 $ → ≈ 35 000 caractères par langue ≈ **2 $ par langue, ≈ 10 $ en tout**.

## 3. Conditions de Cartesia (à confirmer par écrit — bloquant)

Lu le 2026-11-23 dans les [Terms of Service](https://www.cartesia.ai/legal/terms) (révision du
14/06/2024), l'[Acceptable Use Policy](https://cartesia.ai/legal/acceptable-use) (23/07/2025)
et les [Disclosure Requirements](https://www.cartesia.ai/legal/disclosure-requirements) :

- **Propriété** : Cartesia ne revendique pas les sorties (§ 5.3), mais ne garantit pas qu'on
  en soit propriétaire (§ 7.1) et garde une licence large, dont l'entraînement de ses modèles
  (§ 5.3 c, désactivable pour l'avenir seulement).
- **Usage commercial** : interdit sauf si **l'abonnement le permet expressément** (§ 4.1, 5.3 b).
  Le texte ne dit pas quels plans ; des avis tiers parlent du plan Pro. « Commercial » n'est
  pas défini : une app gratuite n'est pas clairement exclue.
- **Redistribution aux joueurs** : **ni autorisée ni interdite** explicitement. Utiliser une
  sortie « en dehors des Services » est permis (§ 5.3 b) ; distribuer des « modèles » est
  interdit (§ 4.2) — les sorties ne sont pas des modèles, mais le texte est proche.
- **Outil qui appelle l'API** : § 4.2 (4) interdit les logiciels qui interagissent avec les
  Services « sans autorisation (par exemple via nos API) » — à faire confirmer pour le script
  de génération (et, au passage, pour la voix en ligne déjà présente dans l'app).
- **Mention « voix IA »** : exigée seulement pour une **interaction en direct** avec un produit
  Cartesia. Des phrases pré-générées lues hors ligne ne sont pas traitées. On la met quand même
  (crédits + écran de la voix) : coût nul, risque nul.

**À envoyer à Cartesia (mainteneur)**, réponse écrite à archiver hors dépôt :
1. Notre plan (nom) permet-il un usage commercial des sorties, pour une app gratuite ?
2. Peut-on distribuer à tous les utilisateurs de l'app ≈ 4 000 extraits générés avec notre
   compte (téléchargés, lus hors ligne, non revendus) ?
3. Le script de génération (appel API avec notre clé) est-il une « application autorisée » (§ 4.2 4) ?
4. Une mention « voix générée par IA (Cartesia) » dans l'app suffit-elle ?

Tant que 1 et 2 ne sont pas confirmés : **on peut développer et tester en local (lot A à C),
on ne publie pas de paquet**.

## 4. Décisions à prendre (mainteneur)

| # | Question | Proposition |
|---|---|---|
| D1 | Quelle voix Cartesia par langue ? | Celles des vidéos : Jules (FR), Finn (EN), Carlos (ES), Leander (DE), Lorenzo (IT) — ou celles de ta config actuelle si tu préfères |
| D2 | Vitesse : le paquet est généré à 1,05×. Un joueur qui change la vitesse ne correspond plus. | Lire le paquet quelle que soit la vitesse réglée (la vitesse ne règle alors que Piper) ; plus simple qu'un paquet par vitesse |
| D3 | Hébergement | **Décidé (2026-11-23) : le VPS, pas GitHub** — `https://lmu.cparfait.ovh/packs/`, dépôt par `community/scripts/upload-packs.cmd` |
| D4 | Activé par défaut ? | Oui une fois le paquet téléchargé ; l'assistant propose le téléchargement comme « recommandé » à côté de Piper (Piper reste nécessaire pour le repli) |
| D5 | Voix Piper de repli | Choisir une voix Piper du même genre que la voix Cartesia (ex. FR : Pierre avec Jules) pour que le passage s'entende moins |
| D6 | Joueur qui a sa propre clé | Ses réglages priment (comportement actuel) ; le paquet sert seulement si sa voix/son fournisseur sont les mêmes que le paquet |

## 5. Lots

### Lot A — Script de génération (hors app, lancé par le mainteneur)
- `scripts/voice-pack/generate.mjs` (bundle esbuild comme `run-coach-tests.mjs`) :
  `buildPrepList` sur les **textes par défaut** des 5 langues (aucune phrase personnalisée),
  appels Cartesia avec la clé passée en variable d'environnement (**jamais écrite dans le dépôt**),
  reprise après coupure, 3 essais par phrase, débit limité.
- Sortie : `voice-pack/<langue>/` = fichiers `<clé>.audio` + `manifest.json`
  (fournisseur, modèle, voix, langue, vitesse, version des textes, liste texte → clé, totaux).
- Contrôles : aucun fichier vide, nombre = liste, devis (caractères, coût) affiché **avant** tout appel.
- Archive par langue (`voice-pack-fr-v1.zip`) + taille + sha256.

### Lot B — Téléchargement du paquet dans l'app
- `assets.rs` : nouveau type `voicepack` dans le catalogue (une ligne par langue, URL figée,
  taille, sha256, version), téléchargé et décompressé dans `app_data/voice_pack/<langue>/`
  — **pas** dans le cache `tts_cloud` (que « Vider le cache » efface).
- Suppression comme les autres modèles ; test du catalogue (une entrée par langue, sha256 valide).

### Lot C — Lecture « paquet d'abord, Piper sinon »
- `cloudVoice.ts` : source « paquet » = paramètres lus dans `manifest.json` ; clé calculée avec
  ces paramètres (et la vitesse du paquet, cf. D2).
- `voice.ts` `cloudAudio` : sans voix en ligne active, si le paquet de la langue est installé et
  activé → phrase fixe : fichier du paquet ; annonce chiffrée : assemblage depuis le paquet ;
  sinon `null` → Piper. **Jamais de réseau** dans ce mode.
- Réglage `voice_pack` (activé par défaut, coupé = comportement actuel) ; trace dans `app.log`
  (« dit par le paquet » / « absent du paquet, Piper »).
- Tests (`voice.suite`) : phrase présente → paquet ; phrase personnalisée ou nom propre → Piper ;
  aucune requête réseau ; paquet absent → comportement actuel.

### Lot D — Interface et explications
- Assistant, écran Ingénieur vocal : « Voix de l'ingénieur (recommandée, ≈ 20 Mo) » avec écoute,
  au-dessus des voix Piper (présentées comme voix de secours).
- Config › Audio / Voix : interrupteur, état (version, couverture « 812 / 850 phrases »),
  bouton Tester, suppression. `CloudVoiceGuide` : une étape « voix préparée livrée avec l'app ».
- Crédits : « Voix de l'ingénieur générée par IA (Cartesia) ». Changelog 5 langues.

### Lot E — Suivi des versions
- Test qui compare la liste actuelle (`buildPrepList`) au manifeste publié et donne la
  couverture par langue : une phrase modifiée dans une version = Piper jusqu'au paquet suivant.
- À chaque release qui change des phrases : relancer le lot A (seules les phrases manquantes
  sont générées), publier `v2`, monter la version dans le catalogue. Les fichiers inchangés
  gardent leur clé : rien à retélécharger côté logique, seul le zip change.

## 6. Ordre et estimation

1. **Mail à Cartesia** (mainteneur) — en parallèle de tout le reste.
2. Lot A + C sur une langue (FR) en local, avec ta clé : on écoute en course de test.
3. Lot B + D, puis les 4 autres langues.
4. Publication du paquet **seulement après la réponse de Cartesia**, puis lot E.

Ordre de grandeur : lots A à D ≈ 3 à 4 sessions de travail ; génération ≈ 10 $ et ≈ 1 h de
traitement pour les 5 langues.

## 7. Risques

- **Deux voix dans la même course** : Cartesia pour les phrases connues, Piper pour le reste.
  C'est voulu (« sauf quand on n'a pas la phrase ») ; D5 l'atténue.
- **Phrases personnalisées** par le joueur (fenêtre « Personnaliser les annonces ») : jamais
  dans le paquet → Piper. À dire dans l'aide.
- **Variantes « A | B | C »** : toutes générées par `buildPrepList` ; à vérifier sur le manifeste.
- **Retrait de l'autorisation par Cartesia** : le réglage coupé rend le comportement actuel ;
  on retire le paquet du catalogue.

# Site et service communautaire — `lmu.cparfait.ovh`

Le site unique de LMU Stats Viewer (présentation de l'app + classements communautaires, spec :
`../COMMUNITY-SPEC.md`) : **l'API** (`/api/v1`) et **le site public** (`community/site/`) dans
un même conteneur. Depuis le 2026-10-09, la vitrine (`lmustatsviewer.cparfait.ovh`, ex-Docker
domestique) est fusionnée ici : son ancienne adresse redirige en 301 vers `lmu.cparfait.ovh`.
Node 22 + Hono + Postgres 16, en Docker Compose, derrière le **Nginx Proxy Manager du VPS**.

```
community/
  api/            service HTTP (TypeScript) + tests
  shared/         contrat d'envoi app ↔ serveur (schémas zod)
  site/           site public (HTML/CSS/JS, sans framework ; CSP stricte, 5 langues) :
                  vitrine (/, /changelog.html) + classements (/classements.html, combo, pilote)
  site-tools/     captures d'écran de la vitrine (PowerShell), total des téléchargements
  scripts/        backup.sh (sauvegarde), smoke.mjs (vérification de bout en bout),
                  seed-local.mjs (données de démonstration, LOCAL uniquement),
                  serve-site.mjs (aperçu du site sans reconstruire l'image)
  mockups/        maquettes (hors déploiement)
  docker-compose.yml         pile de production (VPS)
  docker-compose.local.yml   surcharge pour tester en local
```

---

## Déploiement sur le VPS (première fois)

### 1. DNS (espace client OVH)

Zone `cparfait.ovh` → ajouter un enregistrement **A** : sous-domaine `lmu`, cible = **IP du
VPS** (et un **AAAA** si le VPS a une IPv6). Vérifier la propagation : `nslookup lmu.cparfait.ovh`
doit renvoyer l'IP du VPS.

**Ancienne adresse de la vitrine** : faire pointer `lmustatsviewer` (A/AAAA, ou CNAME vers
`lmu.cparfait.ovh.`) sur le VPS, puis l'ajouter au proxy host de l'étape 6. Le service la
redirige lui-même en 301 vers `lmu.cparfait.ovh` (chemin et paramètres conservés : `/`,
`/changelog.html`, `?lang=`…) ; liste réglable par `REDIRECT_HOSTS` (séparées par des virgules).
Le conteneur `lmustatsviewer-site` du Docker domestique peut alors être arrêté.

### 2. Récupérer le dossier sur le VPS

**Option A — archive (organisation `~/docker/<projet>/` du VPS)** : l'archive contient le
contenu de `community/` à la racine (compose compris) et `public/` à côté. Sur le PC :

```sh
tar --exclude='./node_modules' --exclude='./*/node_modules' --exclude='./backups' --exclude='./.env' \
  --exclude='./*/dist' --exclude='./mockups' -czf lmustatsviewer.tar.gz -C community . \
  -C .. public/logos public/flags public/data/cars.json public/data/circuits.json
scp -P 22222 lmustatsviewer.tar.gz debian@<IP-du-VPS>:~/docker/
```

Sur le VPS : `mkdir -p ~/docker/lmustatsviewer && tar -xzf ~/docker/lmustatsviewer.tar.gz -C ~/docker/lmustatsviewer`,
puis **`APP_PUBLIC_DIR=./public`** dans `.env` (étape 4).

**Option B — dépôt git** :

```sh
git clone https://github.com/cparfait/lmustatsviewer.git
cd lmustatsviewer/community
```

⚠️ Le build utilise aussi le dossier `public/` **de l'app** (logos des marques, drapeaux,
`cars.json`, `circuits.json`) via un contexte Docker additionnel : cloner le **dépôt entier**
(ou copier `community/` **et** `public/` côte à côte).

### 3. Façade et NPM (cloisonnement)

La pile ne partage **aucun** réseau avec les autres applications du serveur : sa façade
`web-lmustatsviewer` n'est partagée qu'avec Nginx Proxy Manager, et la base vit sur un réseau
interne sans accès à Internet. Pas de réseau `proxy` commun (tout conteneur voisin pourrait
sinon joindre l'API en clair, hors des règles du proxy).

```sh
docker network create web-lmustatsviewer
docker network connect web-lmustatsviewer npm-npm-1      # nom du conteneur NPM : docker ps
```

⚠️ `docker network connect` ne survit pas à une **recréation** du conteneur NPM (mise à jour
de l'image, `docker compose up` après modification). Pour un raccordement durable, déclarer
aussi la façade dans le compose de NPM :

```yaml
services:
  npm:
    networks: [proxy, web-lmustatsviewer]   # + les façades des autres applications
networks:
  proxy: { external: true }
  web-lmustatsviewer: { external: true }
```

### 4. Fichier `.env`

```sh
cp .env.example .env
chmod 600 .env
```

Remplir :

- `POSTGRES_PASSWORD` : lettres et chiffres uniquement, par exemple le résultat de `openssl rand -hex 24`.
- `FACADE_NETWORK` : à laisser vide (défaut `web-lmustatsviewer`).
- `APP_PUBLIC_DIR` : `./public` avec l'archive (option A) ; vide avec le dépôt (option B).

Ne jamais commiter ce fichier (il est ignoré par git).

### 5. Démarrer

```sh
docker compose up -d --build
docker compose ps          # db et api « healthy », backup « running »
docker compose logs api    # doit afficher {"listening":3000}
```

Les migrations de la base s'appliquent toutes seules au démarrage.

### 6. Nginx Proxy Manager → *Hosts* → *Proxy Hosts* → *Add Proxy Host*

| Onglet | Réglage |
|---|---|
| Details | Domain Names : `lmu.cparfait.ovh` **et** `lmustatsviewer.cparfait.ovh` (redirigée par le service) · Scheme : `http` · Forward Hostname : **`lmustatsviewer-web`** · Forward Port : **`3000`** · *Block Common Exploits* ✓ · WebSocket inutile |
| SSL | *Request a new SSL Certificate* (Let's Encrypt) · *Force SSL* ✓ · *HTTP/2 Support* ✓ · *HSTS Enabled* ✓ |

NPM transmet déjà l'IP réelle (`X-Real-IP`), utilisée **uniquement** en mémoire par le
limiteur de débit : elle n'est jamais écrite en base ni dans les journaux.

### 7. Vérifier de bout en bout

Depuis n'importe quelle machine avec Node 18 ou plus :

```sh
node scripts/smoke.mjs https://lmu.cparfait.ovh
```

Le script crée une installation de test, envoie une session, rejoue une coupure (renvoi,
envoi tronqué, envoi sans empreinte), vérifie l'agrégat et l'export, puis **efface tout** :
aucune donnée factice ne reste en production. Attendu : `TOUT EST OK`.

### 8. Sauvegardes

Le service `backup` de la pile fait **un dump par jour** dans `./backups`
(`lmu-AAAAMMJJ-HHMMSS.dump`, format personnalisé de `pg_dump`), conservé 14 jours. Rien à
planifier.

- **Copier les sauvegardes hors du VPS** (rclone, scp vers le serveur de la maison…) : une
  sauvegarde sur le même disque ne protège pas d'une perte du VPS.
- `scripts/update.sh` ajoute un dump avant chaque mise à jour (`lmu-avant-maj-….dump`, même durée).
- Dump à la demande, éventuellement chiffré (`age`) : `sh scripts/backup.sh`
  (→ `backups/lmu-….sql.gz[.age]`, `BACKUP_AGE_RECIPIENT=age1…` pour chiffrer).

**Restaurer** un dump quotidien :

```sh
docker compose exec -T db createdb -U lmu lmu_restore
docker compose exec -T db pg_restore -U lmu -d lmu_restore --no-owner < backups/lmu-AAAAMMJJ-HHMMSS.dump
# contrôle, puis bascule : arrêter l'api, renommer les bases, relancer l'api
```

(Un dump `.sql.gz` de `scripts/backup.sh` se restaure avec
`gzip -dc … | docker compose exec -T db psql -U lmu -d lmu_restore -v ON_ERROR_STOP=1`.)

---

## Mise à jour

**Méthode principale — depuis GitHub, sur le VPS** (après un push sur `main`) :

```sh
bash ~/docker/lmustatsviewer/scripts/update-from-github.sh          # branche main
bash ~/docker/lmustatsviewer/scripts/update-from-github.sh v1.0.7   # un tag ou un commit
```

Le script récupère **seulement** `community/` et les visuels de l'app (`public/logos`,
`public/flags`, `public/data`) dans `.source/` (clone partiel, le code de l'app n'est jamais
téléchargé), puis lance le `scripts/update.sh` de cette version. Pendant toute l'opération,
le site affiche le bandeau **« Mise à jour en cours »** (`state/maintenance.json`, lu par
`/api/v1/status`), retiré à la fin quoi qu'il arrive. Nécessite `git` sur le VPS.

Première fois (le script n'est pas encore sur le VPS) :

```sh
curl -fsSL https://raw.githubusercontent.com/cparfait/lmustatsviewer/main/community/scripts/update-from-github.sh -o /tmp/maj.sh && bash /tmp/maj.sh
```

**En secours — depuis le PC, sans passer par GitHub** (un seul mot de passe SSH) :

```sh
community\scripts\deploy.cmd            # cmd / PowerShell
bash community/scripts/deploy.sh         # Git Bash
community\scripts\deploy.cmd --smoke    # … puis test de bout en bout en production
```

Cible dans `community/.deploy.env` (non versionné) :

```sh
DEPLOY_TARGET=debian@lmu.cparfait.ovh
DEPLOY_PORT=22222
DEPLOY_DIR=docker/lmustatsviewer     # relatif au dossier personnel du VPS
```

Déroulé : contrôles locaux (typage, tests, syntaxe du site) → archive (+ fichier `VERSION` :
date et commit) → envoi et exécution sur le VPS de `scripts/update.sh` **de la nouvelle
archive** :

1. sauvegarde de la version en place (code dans `.releases/`, 5 dernières ; image `:previous`), puis
   de la base (`backups/lmu-avant-maj-….dump`, relu par `pg_restore`) : **si ce dump échoue, la mise
   à jour est annulée** avant tout changement. Le retour automatique (étape 5) ne défait pas les
   migrations ; ce dump le permet ;
2. remplacement du code — `.env`, `backups/` et la base ne sont jamais touchés ;
3. construction de l'image : **si elle échoue, le service en place n'est pas arrêté** et le code
   précédent est remis ;
4. redémarrage de l'API seule (la base reste en marche) et attente de la sonde de santé ;
5. **si l'API n'est pas « healthy » : retour automatique à la version précédente** (journaux affichés).

Les trois cas (réussite, API en échec, compilation en échec) ont été vérifiés sur un VPS simulé.

Version en place : `cat ~/docker/lmustatsviewer/VERSION`. Retour manuel à une version :
`tar -xzf .releases/code-AAAAMMJJ-HHMMSS.tar.gz && docker compose up -d --build api`.

Les nouvelles migrations s'appliquent au démarrage. Une migration publiée n'est jamais
modifiée (on en ajoute une).

## Administration / modération

**Page `/cris`** (D-95) : graphiques d'activité, versions de l'app, liste des joueurs. Lecture seule, ouverte par
connexion Steam aux comptes déclarés dans `.env`, puis `docker compose up -d api` :

```sh
ADMIN_STEAM_IDS=7656119…          # SteamID64, séparés par des virgules ; vide = pas de page (404)
```

Les actions restent en ligne de commande :

```sh
docker compose exec api node dist/api/src/admin.js help
docker compose exec api node dist/api/src/admin.js stats
docker compose exec api node dist/api/src/admin.js versions             # version de l'app de chaque joueur
docker compose exec api node dist/api/src/admin.js homonyms
docker compose exec api node dist/api/src/admin.js hide-install <id>     # bannissement silencieux
docker compose exec api node dist/api/src/admin.js unban-steam 7656119…  # lève celui d'un compte qui a supprimé ses données
docker compose exec api node dist/api/src/admin.js hide-session <session_key>
docker compose exec api node dist/api/src/admin.js delete-install <id>   # masquée : le bannissement reste (table bans)
docker compose exec api node dist/api/src/admin.js delete-tag '#58ac'   # par le repère affiché dans l'app
docker compose exec api node dist/api/src/admin.js find-steam 7656119…   # installation d'un compte Steam
docker compose exec api node dist/api/src/admin.js delete-steam 7656119… # l'effacer (demande du joueur)
# Données de DÉMONSTRATION (tester le site peuplé), marquées app_version = 0.0.1-demo :
docker compose exec api node dist/api/src/admin.js seed-demo          # ~870 pilotes, ~2 700 sessions
docker compose exec api node dist/api/src/admin.js purge-demo         # compte, n'efface rien
docker compose exec api node dist/api/src/admin.js purge-demo --yes   # efface la démo, et elle seule
```

---

## Sécurité des données et des échanges

- **Chiffrement du transport** : HTTPS de bout en bout, terminé par NPM (Let's Encrypt, HSTS).
  Le service n'a **aucun port publié** : il n'est joignable qu'à travers NPM.
- **Réception complète vérifiée** : chaque envoi porte une empreinte SHA-256 du corps
  (`Content-Digest`, RFC 9530), recalculée sur ce qui a réellement été reçu. Un envoi coupé
  ou tronqué est refusé en entier, sans rien enregistrer.
- **Tout ou rien** : un lot est écrit dans une seule transaction. Rien n'est visible dans
  les classements tant que tout n'est pas écrit (testé : un échec à la 2ᵉ écriture annule
  tout le lot).
- **Accusé de réception** : la réponse liste les sessions effectivement enregistrées
  (`received`). L'app ne marque « envoyé » et n'affiche la position qu'après cet accusé.
- **Renvoi sans doublon** : une coupure après l'écriture mais avant l'accusé est sans
  conséquence ; le renvoi est reconnu (`session_key`) et simplement confirmé.
- **Authentification** : jeton aléatoire de 256 bits par PC, dont seul le hash SHA-256 est
  stocké (`installs.token_hash` pour le dernier PC connecté, `install_tokens` pour les autres).
  Un compte Steam garde cinq PC au plus : le moins récemment vu perd son accès. Effacer les
  données depuis un PC retire l'accès de tous.
- **Minimisation** : ni IP, ni jeton, ni nom de fichier en base ou dans les journaux ; seuls
  les tours du joueur sont acceptés (schéma strict, champ inconnu = rejet).
- **Abus** : limites de débit par IP et par installation ; l'envoi des sessions a les siennes
  (lots de 50, 600 lots/h par installation et 2 400/h par IP, sans plafond journalier : tout
  l'historique d'un pilote part en quelques minutes), bornes par combo
  (trop rapide = rejet, trop lent = hors classement), modération. Les lectures lourdes sont
  gardées 45 s en mémoire, vidée à chaque effacement, changement de profil ou masquage ; une
  requête est coupée au bout de 20 s.
- **Conteneurs** : utilisateur non-root, système de fichiers en lecture seule,
  `no-new-privileges`, mémoire bornée (API 256 Mo, Postgres 384 Mo ; mesuré ≈ 70 Mo au repos).
- **Droits RGPD** : export (`GET /me`) et effacement réel (`DELETE /me`, en cascade). Compte
  banni : seule l'empreinte du compte Steam est gardée (`bans`), pour que le bannissement tienne.

## API v1 (résumé)

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/v1/health` | santé |
| POST | `/api/v1/register` | crée une installation → `install_id`, `token`, `tag` |
| POST | `/api/v1/sessions` | lot de résumés (≤ 50), `Authorization: Bearer` + `Content-Digest` obligatoires → `received`, `accepted`, `duplicates`, `rejected` |
| POST | `/api/v1/phrases` | questions non comprises par l'ingénieur (≤ 50), envoyées à la demande du pilote : **sans jeton**, `Content-Digest` obligatoire, 20 envois par heure et par IP → 204 (D-132) ; une phrase refusée est écartée, les autres sont gardées |
| GET / PATCH / DELETE | `/api/v1/me` | export / anonymat (`{"anonymous": true}`, avec `"rotate_tag": true` pour changer aussi de repère : la réponse porte `tag`) / effacement |
| GET | `/api/v1/stats` | chiffres globaux |
| GET | `/api/v1/combos` | liste des combos (version la plus récente) |
| GET | `/api/v1/combos/detail?track=&course=&class=[&version=&aids=&conditions=]` | percentiles, histogramme, par voiture, versions |
| GET | `/api/v1/combos/leaderboard?…&limit=&offset=` | classement (noms au choix de chaque pilote) |
| GET | `/api/v1/combos/position?…&time=` | rang, top %, écarts d'un temps |
| GET | `/api/v1/combos/compare?…&tags=#a,#b` | comparaison de 1 à 4 pilotes (détail du meilleur tour, expérience du combo ; sans les aides) |
| POST | `/api/v1/steam/start` | `{"mode":"link"}` (jeton requis) ou `{"mode":"recover"}` → `url` (page Steam), `poll_id` |
| GET | `/api/v1/steam/return` | retour de Steam (navigateur) : assertion vérifiée auprès de Steam, page de résultat |
| GET | `/api/v1/steam/confirm?key=` | bouton de la page « Est-ce bien vous ? », affichée quand le navigateur n'a pas la même connexion Internet que l'app (lien piégé) ; comparaison en mémoire seulement |
| GET | `/api/v1/steam/poll?id=` | `pending` / `ok` (+ jeton de ce PC si `recover`, les autres gardent le leur) / `not_found` / `taken` / `invalid` / `expired` |
| DELETE | `/api/v1/steam/link` | délier Steam (jeton requis) |

`class` est facultatif sur `detail`, `leaderboard` et `position` : absent (ou `all`) = classement du
circuit toutes classes, une ligne par pilote. **Steam** : seul un HMAC du SteamID64 est conservé
(`installs.steam_hash`, secret du serveur dans `server_secrets`) ; l'adresse de retour vient de
`PUBLIC_URL` (défaut `https://lmu.cparfait.ovh`).

## Site public

Un seul site, servi par le même conteneur :

- **Vitrine** : `/` (présentation, captures, installation, FAQ) et `/changelog.html` (notes de
  version lues sur l'API GitHub). Contenu traduit par `assets/js/i18n.js` (`VITRINE_I18N`) et
  `assets/js/app.js` (galerie, version courante, liens de téléchargement directs) ; styles de
  contenu dans `assets/css/vitrine.css`, chargé après `assets/site.css`.
- **Classements** : `/classements.html` (chiffres, puis tous les classements — une carte
  repliable par circuit ou vue liste ; filtrable), `/combo.html?track=&course=&class=`
  (répartition, position d'un temps, classement paginé, comparaison de pilotes, par voiture,
  versions) et `/pilote.html?tag=`. Les liens de l'app vers `/combo.html` restent valables.
- **Socle commun** (`assets/site.js`, `assets/site.css`, `assets/boot.js`) : en-tête (navigation,
  recherche de pilote, langue, thème, Télécharger), pied de page, palette de l'app (clair par
  défaut). `boot.js` pose thème et langue avant le rendu : `?lang=` (retenu) > choix mémorisé
  (`lmu-lang`) > navigateur > anglais ; thème `lmu-theme`.

Visuels et drapeaux = ceux de l'app (mêmes règles de correspondance). Pages HTML en `no-cache`,
`/assets` en cache 1 h. CSP stricte : aucun script en ligne ; seules exceptions, pour la vitrine,
la mesure d'audience GoatCounter (sans cookie, ignorée en local) et l'API GitHub. Tout nom de
pilote est échappé avant affichage.

Captures de la vitrine (`assets/img/shots/<nom>-light|dark.png`) : depuis `community/site`,
`powershell -ExecutionPolicy Bypass -File ../site-tools/capture-set.ps1 -Theme dark` (guide écran
par écran), puis `-Theme light`.

Tracés (`site/assets/tracks/<tracé>.json`, carte des freinages D-96) : générés depuis la géométrie
du jeu, avec les virages officiels de l'app. Depuis la racine du dépôt :

```sh
node community/node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.app.json community/scripts/tracks-from-game.mts <dossier des g_*.json>
```

Après toute modification du site, incrémenter le `?v=` des liens CSS/JS dans les pages HTML.

Aperçu local du site sans reconstruire l'image (lit l'API indiquée, en lecture seule) :

```sh
node scripts/serve-site.mjs                                  # API locale 127.0.0.1:3080
API=https://lmu.cparfait.ovh node scripts/serve-site.mjs     # données de production
# → http://127.0.0.1:5190
```

Voir le site peuplé en local (jamais en production — le script refuse toute autre adresse) :

```sh
node scripts/seed-local.mjs http://127.0.0.1:3080    # ~1 000 pilotes fictifs
```

## Développement

```sh
npm install          # à la racine de community/
npm test             # 23 tests sur un vrai Postgres embarqué (PGlite)
npm run typecheck
# pile complète en local :
docker network create npm_local_test
cp .env.example .env    # FACADE_NETWORK=npm_local_test + un mot de passe
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build
node scripts/smoke.mjs http://127.0.0.1:3080
```

# D-70 — Setups de la communauté récupérables uniquement avec l'app (2026-12-13)

**Contexte.** Demande de Cris : la page Setups du site doit pousser à installer l'app. Pas de
téléchargement sans l'app, seulement le bouton « Ouvrir dans l'app », sinon « installe l'app ».
Le partage de setups sort en 1.0.11 : aucune version publiée de l'app ne dépend de l'ancienne route.

**Décision.**

- **API** : `GET /api/v1/setups/item` reste publique pour la fiche (auteur, tours, versions), mais
  le contenu `.svm` n'est rendu qu'avec un jeton d'installation valide (`Authorization: Bearer`).
  Le compteur de téléchargements n'avance qu'avec ce jeton. Un jeton inconnu → 401, sans repli
  silencieux sur la fiche.
- **App** : nouvelle commande `community_setup_item(id, download)` (Rust). Jeton du partage
  communautaire s'il existe. Sinon, **jeton de lecture** : installation anonyme créée au premier
  téléchargement (`POST /register`), rangée à part (`community_reader_token_enc`), qui n'envoie
  rien d'autre et ne touche pas au parcours « Partager » (identité Steam). Recréé une fois s'il est
  refusé (401). `setups/item` n'est plus dans les routes publiques de l'app.
- **Site** : plus de bouton « Télécharger le .svm ». Il reste « Ouvrir dans l'app »
  (`lmustats://setup/<id>`), une légende avec le lien « Installer l'app », et le message affiché
  quand rien ne s'ouvre invite à installer l'app (6 langues).

**Limite connue.** `/register` est ouvert (limité par IP) : quelqu'un qui lit le code peut obtenir
un jeton et lire un `.svm` sans l'app. C'est un frein pour les visiteurs, pas une protection
cryptographique, et ce n'est pas l'objectif.

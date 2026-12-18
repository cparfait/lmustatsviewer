# D-95 — Page d'administration du site (2026-12-18)

**Demandé le 2026-12-18 par le mainteneur** (« une belle page d'admin », « pas /admin », « avec /cris »).

1. **Adresse** : `/cris`, sur le site et jamais dans l'app. `/admin` répond 404 comme toute page inconnue (trop
   sondée par les robots). L'adresse n'est pas un secret : elle est lisible dans le dépôt.
2. **Accès** : connexion Steam officielle, réservée aux SteamID64 de `ADMIN_STEAM_IDS` (`.env` du serveur). Vide =
   page et routes absentes. Aucun mot de passe. Demande à usage unique, liée au navigateur ; session de 12 h en
   mémoire, perdue à chaque redémarrage ; cookie illisible par les scripts et jamais envoyé depuis un autre site.
3. **Lecture seule** : aucune action depuis la page. Masquer ou effacer reste en ligne de commande (`admin.js`).
4. **Joueur actif** = a envoyé au moins une session pendant la période (heure de Paris). Seule la dernière visite
   sans envoi est connue du serveur : elle a son propre graphique.
5. **Rien de plus n'est collecté** : tout est calculé sur les données déjà reçues. Un compte supprimé disparaît
   aussi des courbes passées. Les noms des joueurs anonymes sont visibles de l'administrateur seul.

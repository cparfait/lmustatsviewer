# Visite guidée — texte de la voix off

> **Intégré** (2026-11-23) : textes dans `tour.<étape>Voice` (5 langues), lus par la voix
> locale de l'ingénieur (Piper, sinon voix système) via `src/lib/tourNarration.ts`.
> Bouton haut-parleur sur la bulle pour couper / rétablir (préférence locale au poste).
> **Prochaine voix : Cartesia** — seul `tourNarration.ts` change (appel en ligne, ou
> fichiers audio générés d'avance avec Cartesia et livrés avec l'app). Ce document reste
> la référence française du texte : toute correction se reporte dans `src/i18n/*.ts`.

Une narration par étape de la visite (`GuidedTour.tsx`, 15 étapes). Le texte est écrit
**pour l'oreille** : phrases courtes, pas de symboles (›, ←, « ? ») ni d'abréviations
qu'une synthèse vocale lirait mal, nombres en toutes lettres. Il complète la bulle à
l'écran sans la relire mot pour mot.

Durée visée : 12 à 20 secondes par étape (≈ 2,5 mots par seconde), environ 4 min 30 au
total. Ton : celui de l'ingénieur de course de l'app, tutoiement, détendu.

À valider en français avant la traduction dans les 4 autres langues.

---

### 1. Accueil — *pas de page, bulle au centre* (≈ 15 s)

> Salut, et bienvenue dans LMU Stats Viewer ! Je vais te faire le tour du propriétaire,
> menu par menu, de gauche à droite. Pour avancer, clique sur Suivant ou utilise les
> flèches du clavier. Et si tu veux arrêter, appuie sur Échap : tu pourras reprendre la
> visite quand tu veux.

### 2. Profil (≈ 15 s)

> On commence par ton profil. C'est ta carrière de pilote en un coup d'œil : tes
> sessions, ton temps de piste, tes victoires et tes podiums, en ligne comme hors ligne.
> Plus bas, ta régularité sur l'année et les temps forts de ta saison.

### 3. Records (≈ 15 s)

> Voici tes records. Pour chaque circuit et chaque voiture, ton meilleur tour, avec ses
> secteurs, ton tour optimal et ta vitesse de pointe. Tu vois aussi ton niveau face aux
> temps de référence de la communauté LMU Stats Viewer et OhneSpeed.

### 4. Sessions (≈ 17 s)

> Dans Sessions, tu retrouves tout ton historique : essais, qualifications et courses.
> Clique sur un circuit ou une voiture pour filtrer la liste. En course, ta place est
> toujours comptée dans ta classe. Ouvre une session pour voir le classement complet,
> tes tours et les incidents.

### 5. Classements (≈ 16 s)

> Les classements te disent où tu te situes. Ton rang parmi les autres pilotes de
> l'application, circuit par circuit et classe par classe, et la comparaison avec les
> temps de référence. Partager tes tours reste un choix : c'est toi qui décides, dans la
> configuration.

### 6. Setups (≈ 18 s)

> Ici, c'est ton garage. L'application lit les setups enregistrés par le jeu, rangés
> par voiture et par circuit. Tu peux les annoter, les dupliquer, en comparer deux côte
> à côte. Et si la voiture ne te plaît pas, l'assistant te propose quoi changer, un cran
> à la fois.

### 7. Live — *la page ne s'ouvre pas* (≈ 16 s)

> Le menu Live, c'est pour quand tu roules : classement en temps réel, télémétrie,
> carte et coach, idéal sur un deuxième écran. Il demande un petit plugin dans le jeu ;
> l'application t'aide à l'installer. Cette page s'ouvre en plein écran : on la gardera
> pour ta prochaine séance.

### 8. Stratégie (≈ 15 s)

> Avant une course, passe par Stratégie. Tu y prépares ton programme d'essais, puis ta
> feuille de relais : carburant, pneus et arrêts au stand, calculés pour la durée de la
> course.

### 9. Overlays (≈ 17 s)

> Les overlays, ce sont des petits panneaux posés par-dessus le jeu : écarts, pneus,
> carburant, pédales, carte. Active ceux que tu veux, place-les à la souris, et choisis
> quand ils s'affichent. Ils marchent aussi en réalité virtuelle et dans tes logiciels de
> streaming.

### 10. Télémétrie (≈ 17 s)

> La télémétrie, c'est l'analyse fine de tes tours : vitesse, freinage, accélérateur et
> trajectoire. Compare deux tours et tu verras exactement où tu perds du temps, virage par
> virage. Pense juste à activer l'enregistrement dans les options du jeu.

### 11. Configuration (≈ 14 s)

> Tous les réglages sont dans Config, rangés par catégorie à gauche : ton nom et les
> dossiers du jeu, l'affichage, la voix, le coach, la communauté, et des outils de
> diagnostic si quelque chose coince.

### 12. Ingénieur vocal — *Config, catégorie Audio et voix* (≈ 18 s)

> Pendant la course, je peux te parler : carburant, pneus, écarts, drapeaux. Tu peux même
> me poser une question à la voix, en maintenant une touche. Tout fonctionne hors ligne ;
> il suffit de télécharger la voix de ta langue, ici, une seule fois.

### 13. Coach — *Config, catégorie Coach IA* (≈ 17 s)

> Deux coachs t'accompagnent. Le premier te conseille virage par virage en roulant, sans
> rien configurer. Le second, le coach IA, analyse tes sessions en détail et répond à tes
> questions ; pour lui, il faut brancher une clé, ici.

### 14. Lancer le jeu (≈ 10 s)

> Ce bouton lance Le Mans Ultimate directement depuis l'application. Il passe au vert
> quand le jeu tourne déjà.

### 15. Fin — *aide* (≈ 14 s)

> Et voilà, tu sais tout ! Ce point d'interrogation, en haut à droite, rouvre cette visite
> et liste tous les raccourcis. Bonne route, et à tout à l'heure en piste !

---

## Points à décider avant l'intégration

- **Voix utilisée** :
  - la voix hors ligne déjà installée pour l'ingénieur (Piper) : rien à embarquer, mais il
    faut que le joueur l'ait téléchargée ;
  - des fichiers audio pré-enregistrés, livrés avec l'app : meilleure qualité, au prix
    de 15 fichiers par langue ;
  - la voix en ligne (« voix IA ») : la plus naturelle, mais elle dépend du réseau.
- **Déclenchement** : lecture automatique à chaque étape, ou bouton « écouter » sur la
  bulle (respecte le réglage de volume et le mode muet). Un clic sur Suivant coupe la
  phrase en cours.
- **Persona** : les étapes 12 et 15 parlent à la première personne (« je peux te
  parler »), comme l'ingénieur de course. À garder seulement si la narration utilise la
  même voix que lui.

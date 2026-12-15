# D-83 — Premier lancement allégé, voix téléchargée sans question, visite après chaque mise à jour (2026-12-15)

**Décidé le 2026-12-15 par le mainteneur.** Remplace les étapes de
[D-15](D-15-premier-lancement-2026-12-06.md) (thème, sons, micro, test) et la confirmation du
point 2 de [D-81](D-81-plus-de-voix-windows.md). Le reste de ces deux décisions tient.

1. **Un seul écran de réglages.** Cris : « on ne met que le choix des voix et le nom du pilote, le
   reste le joueur le fera après ». Après la détection du jeu : interrupteur de l'ingénieur (éteint
   par défaut, D-81 §2 bis), choix de la voix, nom du pilote. Pas de défilement.
2. **Plus de question avant le téléchargement.** Cris : « si on a activé l'ingénieur il faut juste la
   fenêtre qui dit que ça se télécharge ». Ingénieur allumé et voix manquante (installation, mise à
   jour, changement de langue ou de voix) : elle part seule, une fenêtre montre l'avancement ;
   « Masquer » la ferme sans arrêter le téléchargement. Ingénieur éteint : rien n'est téléchargé.
   À l'installation, la voix part après « Terminer », une fois Derek ou Nina choisi.
3. **Visite guidée après chaque mise à jour** comme après l'installation : à la fermeture des
   nouveautés, même si leur fenêtre est désactivée. Journal complet ouvert : en le quittant.
   Après une mise à jour, la fenêtre de téléchargement attend la fin de la visite ; à l'installation
   c'est l'inverse (point 5). La visite attend la fin de l'animation de lancement, et la quitter en
   route ramène sur Records.
4. **Coach IA et régie tablette éteints sans activation**, à l'installation comme à la mise à jour.
   Cris : « doivent être sur off lors d'une installation ou une mise à jour qui ne les avait pas déjà
   activés ». Ils étaient allumés d'office sans rien enregistrer : pour un réglage absent, `init`
   cherche une trace d'usage (`lib/optInDefaults.ts` : clé saisie, fournisseur sans clé ou
   personnalisé ; tablette déjà connectée ou port réglé), puis enregistre la réponse. Un choix
   enregistré n'est jamais touché.
5. **Pas de page de bilan.** « Terminer » mène à la fenêtre de téléchargement de la voix, puis à la
   visite. Le nombre de sessions est déjà sur l'écran des réglages.
6. **Nom du pilote.** Les résultats en ligne marquent tous les pilotes `isPlayer` (125 fichiers sur
   156 chez Cris) : un fichier à plusieurs marqués ne désigne personne. La liste de choix n'apparaît
   que si ni une marque seule ni le nom du profil ne tranchent.
7. **Invitation aux classements courte.** Ce qui part tient en une phrase, toujours visible avant
   l'accord (compte Steam, rythme, aides et sessions passées compris).
   Le même jour, Cris fait retirer « Détails du partage », la case des sessions passées (toujours
   envoyées) et « Rester anonyme » : l'anonymat et l'aperçu exact restent dans Configuration →
   Communauté. Les secteurs du tour et leur écart au 1er s'ajoutent à la place.
   Une seule coupe (le titre) ; place, temps et écart au 1er aux couleurs de la page Classements
   (`lib/gapTone.ts`, partagé).
8. **Nina présente la visite si elle est choisie.** Cris : « si on choisit Nina il faut Nina ici ».
   Derek et Nina en ingénieurs, polo aux couleurs de l'app (dessins de Cris, `public/guide/derek.webp`
   et `nina.webp`). Voix Nina installée sur le PC : les pistes livrées sont celles
   de Derek. Nina pas encore installée : Derek, image et voix, pour ne jamais mêler les deux.
   Cartes de choix de la voix : Derek, Nina et Allan bras croisés, même tenue et même hauteur ; le
   doigt pointé est réservé à la visite. Allan choisi : Derek présente (tranché par Cris : la
   visite lue en ligne serait facturée au joueur).
9. **Derek ou Nina d'abord, le nom ensuite** (complément du même jour, remplace l'ordre du point 1).
   Cris : « il manque le choix de l'ingénieur entre Derek et Nina, on laisse Allan dans la config, car
   c'est le gros changement de cette version », puis « il faut les mettre face à face, les bras
   croisés ». Les deux cartes sont toujours visibles, ingénieur éteint compris. Choisir
   Derek ou Nina allume l'ingénieur (Cris) ; éteint, aucun des deux n'est marqué choisi. Deux grands blocs (`EngineerPicker`) : nom, « Écouter », personnage,
   « Sélectionner », au design du site (validé par Cris). La voix est dite « Locale », jamais « Gratuite », et « Sur ce PC » ne s'affiche
   (Configuration) que si elle est installée. Allan n'apparaît que s'il était déjà choisi.
   Nom du pilote : montré seulement ingénieur allumé, car la voix n'est pas dans l'installeur et
   « Écouter » n'existe pas sans elle. Ingénieur éteint : le prénom trouvé dans le jeu est gardé sans
   question. Voix pas encore là : le bouton annonce le téléchargement et sa taille.
10. **Choix de l'ingénieur après une mise à jour** (accord de Cris). Ordre : nouveautés, choix Derek ou
    Nina (`EngineerPickModal`, même contenu qu'au premier lancement), visite guidée, téléchargement de
    la voix choisie. Une seule fois par PC (`engineer_picked`). Rien n'est téléchargé avant le choix,
    sauf en Live, où l'ingénieur se tairait sinon. Allan déjà utilisé : page jamais montrée. App fermée
    avant le choix : proposé au lancement suivant. Fermer la page garde les réglages en place.
11. **Retours de Cris sur la bêta 5.** Le bouton du prénom dit simplement « Écouter » ; voix absente, le
    clic la télécharge sous la fenêtre « Téléchargement de la voix de ton ingénieur », puis le prénom
    est dit. « Sur ce PC » retiré aussi des cartes de Config (remplace ce qu'en dit le point 9).

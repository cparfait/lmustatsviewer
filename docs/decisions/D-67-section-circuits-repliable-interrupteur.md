# D-67 — Circuits non officiels : section repliable, interrupteur, explication, vérification de version (2026-12-13)

**Décidé le 2026-12-13 par le mainteneur** (écran jugé trop chargé : « menu déroulant », « on / off
pour le mode mods », « modale d'explication au premier On » ; « il ne faut pas mettre télécharger si
c'est déjà installé mais un bouton pour vérifier si une version plus récente est dispo » ; « il faut
une alerte sur la version du jeu et la version pour laquelle le mod est fait »). Complète D-64.

1. **Une ligne repliable** : titre, état (Mode officiel / Circuit modé : X / Désactivé) et
   interrupteur ; repliée par défaut, état retenu (`lmusv.trackMods.open`).
2. **Interrupteur de la section** (`lmusv.trackMods.enabled`) : coupé = installation et liste cachées,
   le jeu reste officiel. Couper avec un circuit actif demande confirmation puis passe par le retour
   au mode officiel de D-64 §5 ; si ce retour échoue (jeu lancé), la section reste allumée. Jamais
   choisi : allumé seulement si l'app a déjà servi (bibliothèque) ou si un circuit est dans le jeu.
   Un circuit actif l'allume toujours. L'interrupteur de la Vue d'ensemble (D-64 §8) ouvre la section
   tant qu'elle est coupée.
3. **Explication au premier allumage** (une fois, `lmusv.trackMods.introSeen`) : ce qu'est un circuit
   non officiel, course en ligne seulement en mode officiel, sauvegarde des fichiers, les 3 étapes, et
   une **alerte** quand les circuits du catalogue visent une autre version du jeu que celle installée.
4. **Vérifier les mises à jour** remplace « Télécharger » pour un circuit installé (assouplit D-64 §7) :
   compare la version installée à `version` du catalogue, relevée à la main (`checkedAt`), puis renvoie
   à la page du mod. overtake.gg sert une page « Checking your browser » aux programmes : l'app ne lit
   pas le site. « Télécharger » reste pour les circuits pas installés.
5. **Planète et poubelle** (même jour, « il faut mettre une planète pour le lien […] et une poubelle pour
   supprimer le mod »). Les liens vers la page d'un mod ont l'icône planète. La poubelle de chaque
   circuit rangé demande confirmation ; un circuit actif repasse d'abord par le retour au mode
   officiel (D-64 §5). `track_mods_delete` efface seulement le dossier du mod **sous** le dossier des
   circuits modés et le retire de la bibliothèque ; un dossier choisi ailleurs est seulement oublié.
   L'archive `.zip` téléchargée n'est jamais touchée.

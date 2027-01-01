# SUIVI — LMU Stats Viewer V3

> **Document de reprise. À lire en premier — il tient en une lecture.**
> L'historique a été sorti : [`SUIVI-JOURNAL.md`](SUIVI-JOURNAL.md) (journal vivant) et [`SUIVI-ARCHIVE.md`](SUIVI-ARCHIVE.md) (avant le 21/06/2026).
> Dernière mise à jour : 2026-12-09 — restructuration documentaire (sections 1, 3, 4, 5 reprises sans modification de fond).

---

## Carte des documents

| Fichier | Rôle |
|---|---|
| `SUIVI.md` | ce fichier : objectif, décisions, règles, phases, points ouverts |
| `SUIVI-JOURNAL.md` | journal vivant, verbatim, plus récent en haut |
| `SUIVI-ARCHIVE.md` | journal avant le 21/06/2026 |
| `docs/decisions/` | décisions verrouillées, une par fichier (index en §2) |
| `docs/open-points/` | détail et historique des points ouverts |
| `docs/specs/` | specs non implémentées ou historiques |
| `docs/audits/`, `docs/analyses/`, `docs/releases/` | rapports datés, figés |
| `VALIDATION-EN-JEU.md`, `RELEASE.md`, `MAINTENANCE.md` | listes d'action : piste, publication, entretien |
| `COACH-LIVE-SPEC.md`, `COMMUNITY-SPEC.md`, `PLAN-VOIX-PREPAREE.md`, `VISITE-VOIX.md` | specs vivantes, citées par le code — ne pas déplacer |
| `AGENTS.md` | consignes aux assistants (fichier canonique) ; `CLAUDE.md` y renvoie |

## 1. Objectif

Construire la **V3** de LMU Stats Viewer :

- **Visuel + stack** = repris de la **V2** (jugée plus aboutie graphiquement).
- **Règles de calcul, d'affichage, fonctionnalités, onglets, tableaux** = héritées de la V1, puis **verrouillées en §3** et implémentées en Rust/TypeScript.
- Toutes les informations de V1 sont présentes ; leurs calculs font foi en §3, plus dans le PHP d'origine. Une divergence se tranche par une décision (§2), jamais en relisant la V1.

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

> ⚠️ Les chemins V1 / V2 ci-dessus sont **historiques** : le code V3 ne les lit plus. Ils restent pour comprendre une décision ancienne, pas pour la vérifier.

---

## 2. Décisions verrouillées

> Décisions, **une par fichier** dans [`docs/decisions/`](docs/decisions/INDEX.md) — contenu mot pour mot, index local inclus.
> Une nouvelle décision = un fichier `D-<numéro suivant>-….md` + une ligne dans ce tableau. On n'en modifie pas une sans demande explicite du mainteneur.

| # | Décision | Fichier |
|---|---|---|
| D-01 | Stack | [D-01-stack.md](docs/decisions/D-01-stack.md) |
| D-02 | Backend | [D-02-backend.md](docs/decisions/D-02-backend.md) |
| D-03 | Base | [D-03-base.md](docs/decisions/D-03-base.md) |
| D-04 | Initialisation | [D-04-initialisation.md](docs/decisions/D-04-initialisation.md) |
| D-05 | Périmètre | [D-05-perimetre.md](docs/decisions/D-05-perimetre.md) |
| D-06 | NON retenu de V2 | [D-06-non-retenu-de-v2.md](docs/decisions/D-06-non-retenu-de-v2.md) |
| D-07 | Garage / car_config | [D-07-garage-car-config.md](docs/decisions/D-07-garage-car-config.md) |
| D-08 | Langues | [D-08-langues.md](docs/decisions/D-08-langues.md) |
| D-09 | Thèmes | [D-09-themes.md](docs/decisions/D-09-themes.md) |
| D-10 | Essai de palettes LMU (2026-12-06) | [D-10-essai-de-palettes-lmu-2026-12-06.md](docs/decisions/D-10-essai-de-palettes-lmu-2026-12-06.md) |
| D-11 | Palettes aux couleurs du jeu (2026-12-06) | [D-11-palettes-aux-couleurs-du-jeu-2026-12-06.md](docs/decisions/D-11-palettes-aux-couleurs-du-jeu-2026-12-06.md) |
| D-12 | Couleurs de position dans Classements (2026-12-06) | [D-12-couleurs-de-position-dans-classements-2026-12.md](docs/decisions/D-12-couleurs-de-position-dans-classements-2026-12.md) |
| D-13 | Titres des classements (2026-12-06) | [D-13-titres-des-classements-2026-12-06.md](docs/decisions/D-13-titres-des-classements-2026-12-06.md) |
| D-14 | Logo de l’en-tête (2026-12-06) | [D-14-logo-de-l-en-tete-2026-12-06.md](docs/decisions/D-14-logo-de-l-en-tete-2026-12-06.md) |
| D-15 | Premier lancement (2026-12-06) | [D-15-premier-lancement-2026-12-06.md](docs/decisions/D-15-premier-lancement-2026-12-06.md) |
| D-16 | Voix Piper française (2026-12-06, remplacée par D-58) | [D-16-voix-piper-francaise-2026-12-06.md](docs/decisions/D-16-voix-piper-francaise-2026-12-06.md) |
| D-17 | Ordre de Configuration (2026-12-06) | [D-17-ordre-de-configuration-2026-12-06.md](docs/decisions/D-17-ordre-de-configuration-2026-12-06.md) |
| D-18 | Visite guidée (2026-12-06) | [D-18-visite-guidee-2026-12-06.md](docs/decisions/D-18-visite-guidee-2026-12-06.md) |
| D-19 | Choix du modèle Ollama local (2026-12-06) | [D-19-choix-du-modele-ollama-local-2026-12-06.md](docs/decisions/D-19-choix-du-modele-ollama-local-2026-12-06.md) |
| D-20 | Distribution | [D-20-distribution.md](docs/decisions/D-20-distribution.md) |
| D-21 | Langue de travail | [D-21-langue-de-travail.md](docs/decisions/D-21-langue-de-travail.md) |
| D-22 | Cadence | [D-22-cadence.md](docs/decisions/D-22-cadence.md) |
| D-23 | Pas de données mockées | [D-23-pas-de-donnees-mockees.md](docs/decisions/D-23-pas-de-donnees-mockees.md) |
| D-24 | Overlays en VR | [D-24-overlays-en-vr.md](docs/decisions/D-24-overlays-en-vr.md) |
| D-25 | Nouveautés issues de la veille | [D-25-nouveautes-issues-de-la-veille.md](docs/decisions/D-25-nouveautes-issues-de-la-veille.md) |
| D-26 | Annonces de course (passe 2026-10-18) | [D-26-annonces-de-course-passe-2026-10-18.md](docs/decisions/D-26-annonces-de-course-passe-2026-10-18.md) |
| D-27 | Ingénieur : 8 réglages de la veille du 2026-12-02 | [D-27-ingenieur-8-reglages-de-la-veille-du-2026-12-0.md](docs/decisions/D-27-ingenieur-8-reglages-de-la-veille-du-2026-12-0.md) |
| D-28 | Analyse : 9 fonctions de la veille du 2026-10-21, toujours actives | [D-28-analyse-9-fonctions-de-la-veille-du-2026-10-21.md](docs/decisions/D-28-analyse-9-fonctions-de-la-veille-du-2026-10-21.md) |
| D-29 | Config : vue d'ensemble + 9 menus (Crédits à part, Coach IA, Outils fusionné dans Maintenance), tout visible (plus de « Plus de réglages » depuis le 2026-12-03 soir, demande de Cris) | [D-29-config-vue-d-ensemble-9-menus-credits-a-part-c.md](docs/decisions/D-29-config-vue-d-ensemble-9-menus-credits-a-part-c.md) |
| D-30 | Setup chargé reconnu en piste | [D-30-setup-charge-reconnu-en-piste.md](docs/decisions/D-30-setup-charge-reconnu-en-piste.md) |
| D-31 | Setup complet depuis le Coach IA | [D-31-setup-complet-depuis-le-coach-ia.md](docs/decisions/D-31-setup-complet-depuis-le-coach-ia.md) |
| D-33 | Débit des annonces live | [D-33-debit-des-annonces-live.md](docs/decisions/D-33-debit-des-annonces-live.md) |
| D-34 | Références circuit | [D-34-references-circuit.md](docs/decisions/D-34-references-circuit.md) |
| D-35 | Base communautaire | [D-35-base-communautaire.md](docs/decisions/D-35-base-communautaire.md) |
| D-36 | Site unique | [D-36-site-unique.md](docs/decisions/D-36-site-unique.md) |
| D-37 | Aides de pilotage publiques | [D-37-aides-de-pilotage-publiques.md](docs/decisions/D-37-aides-de-pilotage-publiques.md) |
| D-38 | Mémoire des filtres | [D-38-memoire-des-filtres.md](docs/decisions/D-38-memoire-des-filtres.md) |
| D-39 | Overlays in-game | [D-39-overlays-in-game.md](docs/decisions/D-39-overlays-in-game.md) |
| D-40 | Moteurs de voix | [D-40-moteurs-de-voix.md](docs/decisions/D-40-moteurs-de-voix.md) |
| D-41 | Fournisseurs IA gratuits | [D-41-fournisseurs-ia-gratuits.md](docs/decisions/D-41-fournisseurs-ia-gratuits.md) |
| D-42 | Ordres du stand à la voix | [D-42-ordres-du-stand-a-la-voix.md](docs/decisions/D-42-ordres-du-stand-a-la-voix.md) |
| D-43 | Alerte de blocage / plat retirée (2026-12-09) | [D-43-alerte-de-blocage-retiree.md](docs/decisions/D-43-alerte-de-blocage-retiree.md) |
| D-44 | Aucun doublon avec les voix du jeu (2026-12-09) | [D-44-aucun-doublon-voix-du-jeu.md](docs/decisions/D-44-aucun-doublon-voix-du-jeu.md) |
| D-45 | Service de la pénalité sans relecture (2026-12-09) | [D-45-service-de-la-peine-sans-relecture.md](docs/decisions/D-45-service-de-la-peine-sans-relecture.md) |
| D-46 | Overlays : fusion et réglages sur l'écran (2026-12-09) | [D-46-overlays-fusion-et-reglages-sur-ecran.md](docs/decisions/D-46-overlays-fusion-et-reglages-sur-ecran.md) |
| D-47 | Live : mémoire native LMU en source primaire (2026-12-09) | [D-47-memoire-native-lmu-source-primaire.md](docs/decisions/D-47-memoire-native-lmu-source-primaire.md) |
| D-48 | Le plugin mémoire reste la source par défaut (2026-12-10) | [D-48-le-plugin-memoire-reste-la-source-par-defaut.md](docs/decisions/D-48-le-plugin-memoire-reste-la-source-par-defaut.md) |
| D-49 | Phrases du coach écrites à la main, pénalités sans explication (2026-12-10) | [D-49-phrases-du-coach-ecrites-a-la-main.md](docs/decisions/D-49-phrases-du-coach-ecrites-a-la-main.md) |
| D-50 | Beaucoup plus de variantes à la radio, paquet Piper (2026-12-10) | [D-50-beaucoup-de-variantes-pour-la-radio.md](docs/decisions/D-50-beaucoup-de-variantes-pour-la-radio.md) |
| D-51 | Portugais (Brésil), sixième langue de l'app et du site (2026-12-10) | [D-51-portugais-bresil-sixieme-langue.md](docs/decisions/D-51-portugais-bresil-sixieme-langue.md) |
| D-52 | Voix locale entraînée sur Derek (2026-12-10) | [D-52-voix-locale-entrainee-sur-derek.md](docs/decisions/D-52-voix-locale-entrainee-sur-derek.md) |
| D-53 | Portugais du Portugal, septième langue de l'app (2026-12-11) | [D-53-portugais-portugal-septieme-langue.md](docs/decisions/D-53-portugais-portugal-septieme-langue.md) |
| D-54 | Moteur Piper : le piper.exe de 2023 reste celui de l'app (2026-12-11) | [D-54-moteur-piper-2023-garde.md](docs/decisions/D-54-moteur-piper-2023-garde.md) |
| D-55 | Voix IA locale : plus de serveur installé ni lancé par l'app, adresse d'un serveur à soi seulement (2026-12-11) | [D-55-voix-ia-locale-retiree.md](docs/decisions/D-55-voix-ia-locale-retiree.md) |
| D-57 | Index voitures : médiane de tous les pilotes, plus les 3 meilleurs (2026-12-12) | [D-57-index-voitures-mediane-tous-pilotes.md](docs/decisions/D-57-index-voitures-mediane-tous-pilotes.md) |
| D-58 | Voix de l'ingénieur : Derek entraîné (Piper) et Allan, rien d'autre ; corrections de prononciation (2026-12-12) | [D-58-voix-derek-entrainee-seule-voix-locale.md](docs/decisions/D-58-voix-derek-entrainee-seule-voix-locale.md) |
| D-59 | Prompt du coach IA : variables d'identité, consigne par sujet, mode détaillé (2026-12-13) | [D-59-prompt-ia-variables-sujets-detail.md](docs/decisions/D-59-prompt-ia-variables-sujets-detail.md) |
| D-60 | Nina, voix féminine de l'ingénieur sur le PC (2026-12-13) | [D-60-nina-voix-feminine.md](docs/decisions/D-60-nina-voix-feminine.md) |
| D-61 | Setups suivis par l'empreinte de leurs réglages (2026-12-13) | [D-61-setups-suivis-par-empreinte.md](docs/decisions/D-61-setups-suivis-par-empreinte.md) |
| D-62 | Une seule présentation pour toutes les fenêtres (révisée : en-tête gris, plus de bandeau rose) (2026-12-13) | [D-62-fenetres-harmonisees.md](docs/decisions/D-62-fenetres-harmonisees.md) |
| D-63 | Coach IA : résultats des courses en ligne seulement, historique des discussions sur le PC (2026-12-13) | [D-63-coach-ia-courses-en-ligne-et-historique.md](docs/decisions/D-63-coach-ia-courses-en-ligne-et-historique.md) |
| D-64 | Circuits non officiels : installation et retrait d'un circuit modé, contrôle de version (2026-12-13) | [D-64-circuits-non-officiels.md](docs/decisions/D-64-circuits-non-officiels.md) |
| D-65 | Écran du jeu lu aux menus : `navigation/state` seule, une minute après le lancement (2026-12-13) | [D-65-ecran-du-jeu-lu-aux-menus.md](docs/decisions/D-65-ecran-du-jeu-lu-aux-menus.md) |
| D-66 | Toute fenêtre lue à voix haute, bouton pour couper le son (2026-12-13) | [D-66-fenetres-lues-a-voix-haute.md](docs/decisions/D-66-fenetres-lues-a-voix-haute.md) |
| D-67 | Circuits non officiels : section repliable, interrupteur, explication, vérification de version (2026-12-13) | [D-67-section-circuits-repliable-interrupteur.md](docs/decisions/D-67-section-circuits-repliable-interrupteur.md) |
| D-68 | Aides et tutos au style des guides, en listes (révisée : en-tête gris commun) (2026-12-13) | [D-68-aides-au-style-des-guides.md](docs/decisions/D-68-aides-au-style-des-guides.md) |
| D-69 | Score de sécurité de session sur 100 (contacts signalés, limites de piste, DT/SG), depuis le fichier de résultats (2026-12-13) | [D-69-score-de-securite.md](docs/decisions/D-69-score-de-securite.md) |
| D-70 | Setups de la communauté récupérables uniquement avec l'app : `.svm` servi sur jeton, site sans téléchargement (2026-12-13) | [D-70-setups-du-site-reserves-a-l-app.md](docs/decisions/D-70-setups-du-site-reserves-a-l-app.md) |
| D-72 | Replays du jeu (`.Vcr`) : inventaire, lien séance par date, « Voir dans le replay » et régie depuis l'app, jamais en roulant (2026-12-13) | [D-72-replays-du-jeu.md](docs/decisions/D-72-replays-du-jeu.md) |
| D-73 | Accueil : Meilleure progression, Meilleur résultat, Podiums, Victoires, Top 10 en deux valeurs, en ligne et week-end, jamais additionnées (2026-12-13) | [D-73-accueil-en-ligne-et-week-end.md](docs/decisions/D-73-accueil-en-ligne-et-week-end.md) |
| D-74 | Voix du jeu (directeur de course, spotter) coupées par l’app sur réglage, valeurs d’origine rendues à la fermeture ou après un plantage (2026-12-13) | [D-74-voix-du-jeu-coupees.md](docs/decisions/D-74-voix-du-jeu-coupees.md) |
| D-75 | Rendus des voitures du jeu livrés avec l’app dans `public/cars/` (32 images), droits du studio et des constructeurs assumés (2026-12-13) ; étendue aux logos de marques du jeu, `public/logos/game/` (2026-12-14) | [D-75-rendus-du-jeu-livres.md](docs/decisions/D-75-rendus-du-jeu-livres.md) |
| D-76 | Courses en ligne coupées par une reconnexion : fichiers reliés à la lecture (« Partie N », bilan), jamais fusionnés en base (2026-12-14) | [D-76-courses-reliees-pas-fusionnees.md](docs/decisions/D-76-courses-reliees-pas-fusionnees.md) |
| D-77 | Écran du jeu lu en mémoire partagée (`mOptionsLocation`) : aucune requête au jeu pendant un chargement (2026-12-14) | [D-77-ecran-du-jeu-en-memoire.md](docs/decisions/D-77-ecran-du-jeu-en-memoire.md) |
| D-78 | Studio 3D : silhouettes génériques par classe (Blender), rouge réservé au freinage sur la trajectoire (2026-12-14) | [D-78-studio-3d-silhouettes-par-classe.md](docs/decisions/D-78-studio-3d-silhouettes-par-classe.md) |
| D-79 | Studio 3D : un modèle par voiture, fait main d'après les images du jeu, couleur unie (BMW M4 GT3, Camaro NASCAR) (2026-12-14) | [D-79-studio-3d-modeles-par-voiture.md](docs/decisions/D-79-studio-3d-modeles-par-voiture.md) |
| D-80 | Studio 3D : la voiture bouge d'après la télémétrie (roues, suspensions), glisse de l'arrière estimée faute de lacet enregistré (2026-12-14) | [D-80-studio-3d-comportement-voiture.md](docs/decisions/D-80-studio-3d-comportement-voiture.md) |
| D-81 | Plus de voix Windows : Derek proposé (avec confirmation) dans la langue de l'app, plus de repli (2026-12-14) | [D-81-plus-de-voix-windows.md](docs/decisions/D-81-plus-de-voix-windows.md) |
| D-82 | Menu « Ce que dit ton ingénieur » : un interrupteur par type d'annonce, sécurité toujours active (2026-12-15) | [D-82-menu-des-types-d-annonces.md](docs/decisions/D-82-menu-des-types-d-annonces.md) |
| D-83 | Premier lancement allégé (voix et nom du pilote), voix téléchargée sans question, visite après chaque mise à jour (2026-12-15) | [D-83-premier-lancement-allege.md](docs/decisions/D-83-premier-lancement-allege.md) |
| D-84 | Thème Le Mans à l'installation et à la mise à jour, clair ou sombre gardé (2026-12-15) | [D-84-theme-le-mans-par-defaut.md](docs/decisions/D-84-theme-le-mans-par-defaut.md) |
| D-85 | Russe, polonais et néerlandais, voix et reconnaissance comprises, cachés jusqu'à ce que tout soit prêt (2026-12-16), ouverts avec la 1.2 (2026-12-18) | [D-85-russe-et-polonais.md](docs/decisions/D-85-russe-et-polonais.md) |
| D-86 | Spotter en stéréo, annonces fausses gardées, « tu veux dire… ? », coût des contacts au débrief, virages comparés à la dernière fois (2026-12-16) | [D-86-radio-debrief-cinq-ajouts.md](docs/decisions/D-86-radio-debrief-cinq-ajouts.md) |
| D-87 | Silence jusqu'à la fin, « parle plus / moins », demandes retenues, verdict du virage travaillé, prévisions d'arrêt vérifiées (2026-12-16) | [D-87-memoire-des-demandes-radio.md](docs/decisions/D-87-memoire-des-demandes-radio.md) |
| D-88 | Partage communautaire proposé avant la visite guidée, reproposé une fois avec la 1.0.11 (2026-12-16) | [D-88-partage-propose-avant-la-visite.md](docs/decisions/D-88-partage-propose-avant-la-visite.md) |
| D-89 | Notes de version courtes, par thème, même format dans l'app, sur GitHub et sur le site, contrôlé par un test (2026-12-17) | [D-89-notes-de-version-courtes.md](docs/decisions/D-89-notes-de-version-courtes.md) |
| D-90 | Coach en direct : chiffres remplis au moment de parler, trois conseils aux pédales, mémoire par circuit, remarques spontanées de l'IA coupées par défaut (2026-12-17) | [D-90-coach-ia-en-direct.md](docs/decisions/D-90-coach-ia-en-direct.md) |
| D-91 | Partage de setups actif avec le partage de classement, plus d'option à part (2026-12-18) | [D-91-partage-de-setups-avec-le-classement.md](docs/decisions/D-91-partage-de-setups-avec-le-classement.md) |
| D-92 | Perte au stand mesurée à l'horloge de la séance sur les tours touchés par l'arrêt, à chaque arrêt, même enchaînés (2026-12-18) | [D-92-perte-au-stand-mesuree-dans-la-voie.md](docs/decisions/D-92-perte-au-stand-mesuree-dans-la-voie.md) |
| D-93 | Données de course de la communauté : arrêts, conso et usure en résumé, dernier recours après les mesures du joueur (2026-12-18) | [D-93-donnees-de-course-de-la-communaute.md](docs/decisions/D-93-donnees-de-course-de-la-communaute.md) |
| D-94 | Un seul numéro de virage partout (radio, carte, télémétrie), posé à sa position et contrôlé sur le tracé ; quatre tracés de plus livrés avec l'app ; sources WEC, ELMS, IMSA ou circuit, jamais la F1 (2026-12-18, précisé le 2026-12-26) | [D-94-numeros-de-virages-uniques.md](docs/decisions/D-94-numeros-de-virages-uniques.md) |
| D-95 | Page d'administration du site à l'adresse `/cris` : connexion Steam réservée, lecture seule (2026-12-18) | [D-95-page-d-administration-du-site.md](docs/decisions/D-95-page-d-administration-du-site.md) |
| D-96 | Zones de freinage de la communauté : quelques nombres par virage sur le meilleur tour, jamais la télémétrie (2026-12-18) | [D-96-zones-de-freinage-de-la-communaute.md](docs/decisions/D-96-zones-de-freinage-de-la-communaute.md) |
| D-97 | Métrique ou impérial partout : tout reste calculé et envoyé en métrique, conversion à l'affichage, à la saisie et à la voix (2026-12-18) | [D-97-metrique-ou-imperial.md](docs/decisions/D-97-metrique-ou-imperial.md) |
| D-98 | Version corrective : petite page des corrections pour qui a déjà la version complète, les autres voient celle-ci telle quelle (2026-12-19) | [D-98-version-corrective-page-des-corrections.md](docs/decisions/D-98-version-corrective-page-des-corrections.md) |
| D-99 | Réserve de carburant : un seul verdict « assez pour finir », la réserve ne déclenche jamais d'arrêt (2026-12-19) | [D-99-reserve-de-carburant-sans-arret.md](docs/decisions/D-99-reserve-de-carburant-sans-arret.md) |
| D-100 | Carburant de départ : inconnu quand le jeu écrit 50 % pile en ligne, jamais deviné (2026-12-19) | [D-100-carburant-de-depart-inconnu-en-ligne.md](docs/decisions/D-100-carburant-de-depart-inconnu-en-ligne.md) |
| D-101 | Meilleure progression sur les arrivées normales seules ; « abandons compris » de D-73 retiré (2026-12-19) | [D-101-progression-sur-arrivees-normales.md](docs/decisions/D-101-progression-sur-arrivees-normales.md) |
| D-102 | Un abandon, c'est le statut « DNF » du jeu, et rien d'autre (2026-12-19) | [D-102-abandon-dnf-du-jeu.md](docs/decisions/D-102-abandon-dnf-du-jeu.md) |
| D-103 | Marge de fin de course au temps : comptée dans ce qu'on remet, jamais seule cause d'un arrêt (2026-12-19) | [D-103-marge-de-fin-sans-arret.md](docs/decisions/D-103-marge-de-fin-sans-arret.md) |
| D-104 | Paliers : version du jeu la plus récente avec au moins 20 pilotes, sinon la plus fournie (2026-12-19) | [D-104-version-de-reference-des-paliers.md](docs/decisions/D-104-version-de-reference-des-paliers.md) |
| D-105 | Falaise des pneus : un seul seuil, 20 % (22 % tendre, 18 % dur), alertes et calcul d'arrêt (2026-12-19) | [D-105-falaise-des-pneus-unique.md](docs/decisions/D-105-falaise-des-pneus-unique.md) |
| D-106 | Sauvegarde de la base avant une migration ou une réindexation complète, effacée si tout va bien (2026-12-19) | [D-106-sauvegarde-de-la-base-avant-migration.md](docs/decisions/D-106-sauvegarde-de-la-base-avant-migration.md) |
| D-107 | Verdict d'un essai de réglage dit à la radio, hors course, avec l'effet mesuré sur la voiture (2026-12-19) | [D-107-verdict-essai-de-reglage.md](docs/decisions/D-107-verdict-essai-de-reglage.md) |
| D-108 | Niveau OhneSpeed : la feuille OhneSpeed par défaut, la base communautaire au choix (2026-12-19) | [D-108-niveau-ohnespeed-sur-la-feuille.md](docs/decisions/D-108-niveau-ohnespeed-sur-la-feuille.md) |
| D-109 | Course au temps : les arrêts à venir du leader et du joueur sont déduits du temps restant (2026-12-22) | [D-109-arrets-a-venir-course-au-temps.md](docs/decisions/D-109-arrets-a-venir-course-au-temps.md) |
| D-110 | Supertonic 3 essayé et écarté : Derek sous Piper reste la voix (2026-12-26) | [D-110-supertonic-3-ecarte.md](docs/decisions/D-110-supertonic-3-ecarte.md) |
| D-111 | Studio 3D : décor sobre, une couleur par tour (rose et cyan de l'app), lignes et repères peints au sol (2026-12-26) | [D-111-studio-3d-habillage.md](docs/decisions/D-111-studio-3d-habillage.md) |
| D-112 | Studio : quatre repères par virage, quatre tours au plus, relief ; courbes du coach tirées des données ; transfert de charge au box (2026-12-26) | [D-112-studio-quatre-tours-et-reperes.md](docs/decisions/D-112-studio-quatre-tours-et-reperes.md) |
| D-113 | Ambiance du stand derrière l'ingénieur : sons calculés par l'app, jamais ceux du jeu, active par défaut, jamais sur l'urgent (2026-12-26) | [D-113-ambiance-du-stand.md](docs/decisions/D-113-ambiance-du-stand.md) |
| D-114 | Carburant de départ : lu au tour 1 du fichier, ou inconnu (2026-12-27) | [D-114-carburant-de-depart-tour-1.md](docs/decisions/D-114-carburant-de-depart-tour-1.md) |
| D-115 | Copies de la base : gardées tant qu'elles contiennent des séances perdues (2026-12-27) | [D-115-copies-de-la-base-gardees.md](docs/decisions/D-115-copies-de-la-base-gardees.md) |
| D-116 | Serveur : bannissement qui tient, version du jeu confirmée à 20 pilotes, nouveau repère en anonyme (2026-12-27) | [D-116-serveur-bannissement-version-anonymat.md](docs/decisions/D-116-serveur-bannissement-version-anonymat.md) |
| D-117 | Ordre du stand : il n'attend le « oui » qu'une fois relu (2026-12-28) | [D-117-ordre-ouvert-une-fois-relu.md](docs/decisions/D-117-ordre-ouvert-une-fois-relu.md) |
| D-118 | Fenêtre sans la barre de titre de Windows : boutons dans l'en-tête (2026-12-28) | [D-118-fenetre-sans-barre-windows.md](docs/decisions/D-118-fenetre-sans-barre-windows.md) |
| D-119 | Drapeaux et voitures arrêtées : coupables à la voix, hors course seulement (2026-12-29) | [D-119-securite-coupable-hors-course.md](docs/decisions/D-119-securite-coupable-hors-course.md) |
| D-120 | « Driver Swap » seulement si la cause d'abandon (`DNFReason`) est vide (2026-12-30) | [D-120-driver-swap-cause-vide.md](docs/decisions/D-120-driver-swap-cause-vide.md) |
| D-121 | Coach : une grosse perte face à la référence suffit pour parler (2026-12-30) | [D-121-perte-face-a-la-reference.md](docs/decisions/D-121-perte-face-a-la-reference.md) |
| D-122 | Ordres au stand : « et… » complète l'ordre en attente (2026-12-30) | [D-122-deux-ordres-de-suite.md](docs/decisions/D-122-deux-ordres-de-suite.md) |
| D-123 | Perte au stand : médiane des derniers vrais arrêts, sec et pluie à part (2026-12-30) | [D-123-perte-au-stand-mediane.md](docs/decisions/D-123-perte-au-stand-mediane.md) |
| D-124 | Base : journal vidé à la fermeture et copie chaque semaine (2026-12-30) | [D-124-copie-hebdomadaire-de-la-base.md](docs/decisions/D-124-copie-hebdomadaire-de-la-base.md) |
| D-125 | Fournisseurs IA gratuits : revue du 30/12 et modèle par défaut (2026-12-30) | [D-125-revue-des-fournisseurs-gratuits.md](docs/decisions/D-125-revue-des-fournisseurs-gratuits.md) |
| D-126 | OVHcloud et LLM7 retirés des fournisseurs gratuits (2026-12-30) | [D-126-retrait-ovhcloud-llm7.md](docs/decisions/D-126-retrait-ovhcloud-llm7.md) |
| D-127 | Textes de l'IA vérifiés avant affichage, réflexion courte pour les analyses (2026-12-30) | [D-127-textes-ia-verifies.md](docs/decisions/D-127-textes-ia-verifies.md) |
| D-128 | Fournisseurs gratuits triés après essai avec clés : Groq conseillé, Z.ai retiré (2026-12-30) | [D-128-tri-des-fournisseurs-gratuits.md](docs/decisions/D-128-tri-des-fournisseurs-gratuits.md) |
| D-129 | Groq : demandes raccourcies à sa limite, relais entre ses trois modèles (2026-12-30) | [D-129-groq-taille-et-relais-entre-modeles.md](docs/decisions/D-129-groq-taille-et-relais-entre-modeles.md) |
| D-130 | Overlays : un seul style, classement par classe et relatif refaits (2026-12-30) | [D-130-overlays-style-unique.md](docs/decisions/D-130-overlays-style-unique.md) |
| D-131 | Modèles payants à jour, un modèle conseillé posé d'office et non le plus récent (2026-12-30) | [D-131-modeles-payants-conseilles.md](docs/decisions/D-131-modeles-payants-conseilles.md) |
| D-132 | Utilisation de l'IA suivie sur le PC ; questions non comprises gardées, envoyées si le pilote le veut (2026-12-30) | [D-132-utilisation-ia-et-questions-non-comprises.md](docs/decisions/D-132-utilisation-ia-et-questions-non-comprises.md) |
| D-133 | Derek et Nina : l'ingénieur s'accorde avec sa voix (2026-12-30) | [D-133-derek-et-nina.md](docs/decisions/D-133-derek-et-nina.md) |
| D-134 | Mémoire rendue quand elle ne sert pas : overlays, voix, télémétrie (2026-12-31) | [D-134-memoire-rendue.md](docs/decisions/D-134-memoire-rendue.md) |
| D-135 | Partage : un accès par PC, cinq au plus ; jamais d'effacement annoncé à tort (2027-01-01) | [D-135-un-acces-par-pc.md](docs/decisions/D-135-un-acces-par-pc.md) |
| D-136 | « Un ou deux tours de plus » : conso à viser dite à la voix, 8 % d'économie au plus (2027-01-01) | [D-136-tours-de-plus-chiffres.md](docs/decisions/D-136-tours-de-plus-chiffres.md) |
| D-137 | Conso mesurée en essais : sec et pluie à part (2027-01-01) | [D-137-conso-sec-et-pluie.md](docs/decisions/D-137-conso-sec-et-pluie.md) |
| D-138 | IA à la radio : questions générales cadrées sur LMU, limite des stands, dictée redite (2027-01-01) | [D-138-ia-questions-generales.md](docs/decisions/D-138-ia-questions-generales.md) |
| D-139 | Questions sur la communauté posées à la radio (2027-01-01) | [D-139-questions-communaute-voix.md](docs/decisions/D-139-questions-communaute-voix.md) |
| D-140 | Ordre au stand mal corrigé : il est relu avant le « oui » (2027-01-01) | [D-140-correction-d-un-ordre-relu.md](docs/decisions/D-140-correction-d-un-ordre-relu.md) |
| D-141 | Ordre au stand : les deux moitiés d'une correction, toujours relu (2027-01-01) | [D-141-correction-en-deux-moities.md](docs/decisions/D-141-correction-en-deux-moities.md) |
| D-142 | Slicks, pneus froids, ABS : l'app corrige l'IA (2027-01-01) | [D-142-l-app-corrige-l-ia.md](docs/decisions/D-142-l-app-corrige-l-ia.md) |
| D-143 | « J'ai l'arrière qui décroche » : où dans le virage, puis un conseil (2027-01-01) | [D-143-ressenti-ou-dans-le-virage.md](docs/decisions/D-143-ressenti-ou-dans-le-virage.md) |
| D-144 | « S'il pleut, pneus pluie » : une consigne pour plus tard (2027-01-01) | [D-144-consignes-au-conditionnel.md](docs/decisions/D-144-consignes-au-conditionnel.md) |

---

## 3. Règles métier verrouillées

### 3.1 Schéma SQLite

> Remis à jour le 2026-12-27 (audit, T-3) : les noms de la V1 (`player_sessions`, `player_laps`, `db_meta`,
> `car_configs`, `session_classes`) n'existent plus. Le schéma fait foi dans `SCHEMA` (`src-tauri/src/db.rs`).

- **xml_index** : 1 ligne / fichier XML. `filename` UNIQUE, `mtime`, `timestamp`, `track`, `track_course`, `setting`, `game_version`, `has_any_laps`, `event_id`, `indexed_at`.
- **sessions** : 1 ligne / section du fichier (Practice1 | Qualify | Race), liée à `xml_index`.
- **results** : 1 ligne / pilote et séance, `is_player` = 1 pour le pilote suivi. Tous les agrégats (best_lap + secteurs, abs_best_sN, optimal_lap, vmax, progression, total_laps_valid, total_lap_time, class_position, grid_pos, finish_status, pitstops, carburant, médiane, voiture).
- **laps** : tours de tous les pilotes (lap_num, lap_time, s1/s2/s3, top_speed, carburant, usure, gommes, is_pit, is_valid).
- **stream_events** : chat, pénalités, incidents. **config** : clé/valeur (ex. `player_name`).
- **setups**, **setup_laps**, **setup_prints** : fichiers `.svm`, tours roulés avec, empreintes (D-61).
- Le reste : tours et arrêts du direct (`live_*`), mémoire du coach (`coach_*`, `corner_history`), fichiers écartés (`purged_files`, `failed_files`), caches, envois communautaires (`community_outbox`).

### 3.2 Indexation delta (cf. `includes/indexer.php`)

- Sync delta par `mtime` : seuls fichiers nouveaux/modifiés parsés ; fichiers disparus supprimés (cascade).
- Changement de joueur → `DELETE player_sessions` + reset des `mtime` (réindex complet).
- Sections parsées : `Practice1`, `Qualify`, `Race`.
- `game_version` : `_format_game_version` — split sur `.`, `major` + mineur 4 chiffres paddé droite (ex. `0.9200`).
- Normalisation classe : `Hyper` reste `Hyper` ; `LMP2 ELMS` / `LMP2_ELMS` / `LMP2 Elms` → `LMP2 ELMS` ; sinon trim.
- `unique_car_name` : `Peugeot 9x8` + catégorie `WEC YYYY` → `Peugeot 9x8 (2024/25)` si 2024/2025, sinon `... (YYYY)` ; sinon = car_type.
- `has_any_laps` = 1 si un pilote (toute section) a ≥ 1 tour.
- **Driver Swap** : section Race + `FinishStatus=DNF` + dernier tour `pit=1` ET temps > 0 **ET `DNFReason` vide** (D-120, sinon abandon à cause mécanique → reste `DNF`) → `FinishStatus = "Driver Swap"`.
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

`Hyper(1), LMP2 ELMS(2), LMP2 WEC(3), LMP2 non résolue(3), LMP3(4), GT3(5), GTE(6), Innovative(7)`, inconnue = 99.

- **Innovative en dernier** (ajouté le 2026-12-08, LMU 1.5) : la Camaro NASCAR Garage 56 est une voiture à part, hors grille WEC ; ajoutée en fin sans renuméroter. **Nom du jeu gardé** (« Innovative », décision utilisateur du 2026-12-08), reconnu par « innovative » seulement (`is_innovative_class` en Rust, `isInnovativeClass` en TS). « NASCAR » / « Garage 56 » / « G56 » désignent **la Camaro seule**, pas la classe (`mentionsNascar`, `isNascarCar`). Migration DB n° 3 : `NASCAR` → `Innovative` (rattrape la version de développement qui avait renommé). Rang de vitesse radio (`classRank`) provisoire : 4.5, entre LMP3 et GT3.

- **LMP2 ELMS avant LMP2 WEC** (tranché le 2026-12-04, audit 3.8) : même châssis Oreca 07, mais la version ELMS (appui fort sur tous les circuits, plus légère) est la plus rapide en piste. C'était déjà l'ordre de la V1, du Profil, des Setups, de la page Classements et du site.
- **GT3 avant GTE** : ordre V1 conservé (la classe actuelle avant celle retirée fin 2023), bien que la GTE soit plus rapide.
- Une seule table par langage : `CLASS_RANKS` dans `src-tauri/src/models.rs` (`class_order`, `class_order_sql` pour les tris SQL) et dans `src/lib/utils.ts` (`classOrder`, qui accepte aussi « Hypercar » et « LMP2_ELMS »). Exceptions voulues : `classRank` de `lib/engineer/text.ts` (rang de **vitesse** pour la radio, LMP2 fusionnées), la page Classements et le site (motifs sur les noms de la communauté, même ordre), `References.tsx` (ordre de la source).

### 3.7 Détails de course (cf. `functions.php::process_session_data`)

Par pilote : stints (relais), fuel départ/arrivée, usure pneus, compounds, tours en tête (`lap p=1`), best lap + best secteurs, vmax, médiane, écart-type, moyenne des 5 meilleurs tours.
- Fuel départ = `(fuel + fuelUsed) * 100` au tour 1 du fichier, chronométré ou non ; mesure absente ou 50,0 % pile = inconnu (D-100, D-114) ; fuel arrivée = `fuel * 100` du dernier.
- Usure = `(1 - twXX) * 100` (twfl/twfr/twrl/twrr).
- Stream events : `ChatMessage`, `Penalty` (regex `Penalty given to (.+?):`), `Incident` (regex pilotes impliqués → Vehicle si 2, Other si 1).
- Tableau classement : Pos / Prog / Classe / Pilote / Voiture / Tours / Tours en tête / Temps total (écart) / Best lap / Vmax / Carb. départ / Carb. arrivée / Incidents / Pénalités / Statut.

> ✅ Ces règles sont **implémentées** (Rust et TypeScript) et font foi. La V1 PHP n'est plus une référence : on ne la relit plus pour décider. Une divergence code ↔ règle se tranche par une décision (§2), jamais par le PHP. Les renvois `(cf. includes/…)` disent d'où la règle vient, pas où aller vérifier.

### 3.8 Inventaire des colonnes de tableaux (référence)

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
> **Màj 2026-12-13 (D-73)** : les cinq compteurs de course y sont en deux valeurs,
> en ligne et week-end (hors ligne).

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

## 4. Historique — pages V1 d'origine et routes V3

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

> Migration terminée : ce tableau ne liste plus du travail à faire, il explique d'où viennent les routes et les écrans actuels. Une page manquante serait une régression, pas un reste de migration.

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
| 9 | Overlays in-game : framework + 9 overlays + mode Édition | 🔒 **Figé (2026-07-03)** — 🧪 volet **VR** rouvert le 2026-09-23 (cf. [D-24](docs/decisions/D-24-overlays-en-vr.md)) | **Fonctionnel et livré en l'état** (page `/overlays`, fenêtre transparente, 9 widgets, drag, persistance ; marche en borderless). Développement **arrêté** (plus de widgets ni de correctif plein écran) — cf. journal. Refonte 2026-12-09 : 22 widgets, réglages sur l'écran ([D-46](docs/decisions/D-46-overlays-fusion-et-reglages-sur-ecran.md)). |

**Phase 7, suivi du 2026-12-06** : six palettes d’essai disponibles pour comparer les directions ardoise, tons chauds et couleurs du jeu en clair et en sombre. Choix final en attente.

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

### Coach IA — plans de la phase 1 (archivés)

Le plan détaillé de la phase 1 (« AI Coach — Phase 1 », 42 lignes, juin 2026) est archivé dans
[`docs/specs/COACH-PHASE1-PLAN-2026-06.md`](docs/specs/COACH-PHASE1-PLAN-2026-06.md) : il est **livré**,
conservé pour l'intention d'origine seulement.

---

## 6. Reprendre le travail

```bash
cd "C:\tmp\__DEV__\_LMU_V3 - Copie"
npm install        # si node_modules absent
npm run dev        # web seul (http://localhost:5173)
npm run tauri:dev  # desktop (Rust + VS Build Tools)
npm run dev:reset  # débloque puis lance : arrête l'app de dev restée vive, libère 5173
```

1. Lire ce fichier en entier (≈ 336 lignes), puis **la première entrée** de [`SUIVI-JOURNAL.md`](SUIVI-JOURNAL.md) — c'est la plus récente — et sa « Prochaine étape ».
2. Avant de toucher au produit : la décision concernée (§2 → `docs/decisions/`), puis les règles §3, puis le code.
3. Avant une publication : [`VALIDATION-EN-JEU.md`](VALIDATION-EN-JEU.md) (ce qui reste à prouver en piste), puis [`RELEASE.md`](RELEASE.md).
4. Après le travail : une entrée datée **en tête** de `SUIVI-JOURNAL.md`, et `src/lib/changelog.ts` si c'est visible par l'utilisateur.

### Pièges connus

- `vite.config.ts` fixe `strictPort: true` : si 5173 est occupé, Vite **échoue** au lieu de glisser sur 5174, et Tauri signale `beforeDevCommand` en erreur. Un `tauri dev` resté vivant garde le port : `netstat -ano | findstr :5173`, puis `taskkill /PID <pid> /T /F`. Tuer le seul `node vite.js` ne suffit pas — le CLI Tauri le relance ; il faut couper l'arbre depuis `npm run tauri dev`.
- **`npm run dev:reset` / `npm run dev:clean`** (`scripts/dev-reset.ps1`) règlent les deux blocages de dev d'un coup : arrêt de l'app `target\debug\lmustatsviewer.exe` restée vive, arrêt des CLI `node`/`tauri` du dépôt, vérification du **verrou Windows** sur l'exécutable (une app en cours d'exécution ne peut pas être réécrite : cargo échoue alors en `os error 5` et `tauri dev` sort sans fenêtre), puis libération du port 5173. `dev:reset` enchaîne sur le lancement, `dev:clean` s'arrête après le nettoyage ; `-Force` n'est là que pour un port tenu par un processus étranger au dépôt (jamais tué par défaut). L'app installée n'est jamais touchée.
- **Plantage « mémoire abîmée » (`0xc0000374`)** : en dev, lancer l'app par `python scripts/heap-watch.py` (sans administrateur, commandes vocales comprises ; rapport dans `src-tauri/target/heap-watch/`). Pour l'app installée, `scripts/memcheck-on.ps1` active la vérification mémoire de Windows pour `lmustatsviewer.exe` (installée et dev), `scripts/memcheck-off.ps1` la coupe. Administrateur, à lancer par Cris, et sans commande vocale : Vosk l'arrête. L'image mémoire complète va dans `%LOCALAPPDATA%\CrashDumps` : elle peut contenir des clés d'accès, jamais dans le dépôt.
- Specs (`COACH-LIVE-SPEC.md`, `COMMUNITY-SPEC.md`, `PLAN-VOIX-PREPAREE.md`) : citées par le code Rust/TS, **ne pas les déplacer**.
- Autre session ouverte sur le dépôt ? `SUIVI-JOURNAL.md` est le seul endroit où l'on ajoute — en tête, jamais à la fin.

---

## 7. Points ouverts

> Détail, contexte et historique de chaque point : [`docs/open-points/POINTS-OUVERTS.md`](docs/open-points/POINTS-OUVERTS.md).
> Ce qui doit être **prouvé en piste** avant publication : [`VALIDATION-EN-JEU.md`](VALIDATION-EN-JEU.md).
> État au 2026-12-09 : **19 entrées ouvertes** (plus 4 sous-points), 2 risques, 9 clos, 4 notes —
> plus **4 points découverts** après l'audit des modes, en fin de `POINTS-OUVERTS.md` (confirmation orale
> sans mot déclencheur, latence TTS/STT, plafond global du contexte Coach, ordre de pénalité écrit sans relecture).

### 7.1 Risques ouverts

| Risque | Détail |
|---|---|
| **LMU plante** si on interroge `garage/*` pendant son initialisation (reproduit 2/2, BugSplat) | lecture REST réservée aux séances confirmées ; `garage/*` seulement joueur en piste |
| **LMU plante depuis les écrans d'interface** (garage, réglages) quand on l'interroge, jamais en piste | réglage `rest_poll_off_track` = ancien comportement, à valider en jeu |

### 7.2 Ouverts — produit, technique, données

1. Classe Innovative
2. Plan d'ajouts LMU 1.5
3. Ordres du stand en une phrase
6. Setup complet depuis le Coach IA
7. Audit V3
8. Tests, lots 2 et 3
10. Atelier setup
11. Noms de setup en ASCII
12. Setup chargé reconnu en piste
13. Fournisseurs IA gratuits
14. Branche `feat/veille-pistes`
15. VR / anti-triche
16. Piper sous forte charge CPU
18. Branche `feat/radio-parity`
23. Rival de la semaine mis de côté (onglet masqué, code gardé)
24. Banc de test Ollama + LMU (config minimale), avant le tuto d'installation
25. Huit défauts relevés par lecture de code : corrigés, à essayer en jeu
26. Idée pour plus tard : travail en équipe sur plusieurs PC (endurance)
27. Mémoire du coach par circuit : faite (D-90), à essayer en jeu
28. Audit du 2026-12-28 : [rapport](docs/audits/AUDIT-2026-12-28.md), 8 points graves et ordres au stand corrigés, le reste à faire
29. Audit du 2026-12-31, avant la 1.2.2 : [rapport](docs/audits/AUDIT-2026-12-31.md), corrigé le jour même (§10) ; restent la publication (§8) et les essais en jeu
30. Audit du 2027-01-01 : [rapport](docs/audits/AUDIT-2027-01-01.md), les 25 points à corriger avant la 1.2.2 le sont (§15), serveur en ligne, `zbus` 5.19.3 posé ; restent les essais en jeu, les autres points et six décisions de Cris (§14)

> Intitulés seuls : le contexte, les mesures déjà faites et ce qu'il reste à faire sont dans le fichier. La
> « prochaine étape » qui compte est en tête de `SUIVI-JOURNAL.md`.

### 7.3 Clos

Les 9 points marqués ✅ restent dans `POINTS-OUVERTS.md` comme trace (décision prise, mesure faite) : plus d'action attendue, ne pas les relire au démarrage.

---

## 8. Journal de bord

> Le journal complet (verbatim, ~10 500 lignes) est dans **[`SUIVI-JOURNAL.md`](SUIVI-JOURNAL.md)** :
> du plus récent au plus ancien, une entrée par session (`### YYYY-MM-DD — Titre`), marqueurs ✅ / ⏳ / ❌ / 📋
> et toujours une « Prochaine étape » concrète.
> Antérieur au 21/06/2026 : [`SUIVI-ARCHIVE.md`](SUIVI-ARCHIVE.md).

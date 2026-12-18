# D-85 — Russe, polonais et néerlandais, voix et reconnaissance comprises

**Décidé le 2026-12-16 par le mainteneur.** « ajoute le russe et le polonais », puis « je veux
aussi les voix et la reconnaissance ».

1. **Pourquoi ces deux langues** : parmi les langues des avis Steam du jeu, ce sont les deux plus
   présentes qui manquaient à l'app (russe 665, polonais 386 sur 16 365).
2. **Cachées jusqu'à ce que tout soit prêt** : liste `SOON` de `src/i18n/dicts.ts`. Visibles en
   développement seulement ; un Windows en russe ouvre l'app publiée en anglais. Vider la liste
   pour les ouvrir. La 1.0.11 sort sans elles.
3. **Textes** : `i18n/ru.ts` et `i18n/pl.ts` (dictionnaires complets, bloc `lab` compris), blocs
   `ru` et `pl` de `garage.ts`. Pluriels `_one`, `_few`, `_many`, `_other`.
4. **Nombres** : les phrases insèrent des nombres ; `lib/slavicAgreement.ts` accorde le nom qui
   suit (« 2 круга », « 5 кругов »), à l'écran (phrases `live.*`) et à la voix. À la voix, les
   nombres passent en plus en lettres, au genre et au cas voulus (`spokenNumbers`).
5. **Reconnaissance** : `lib/latinize.ts` ramène le cyrillique et le « ł » à `a-z` avant toute
   comparaison ; tables dans les fichiers voisins `.ru.ts`, `.pl.ts`, `.slavic.ts`. La grammaire
   envoyée à Vosk reste en orthographe normale. Modèles `vosk-model-small-ru-0.22` et
   `vosk-model-small-pl-0.22` (Apache 2.0).
6. **Voix** choisies à l'écoute par le mainteneur chez Cartesia : Derek = Sergei (ru) et Marcin
   (pl), Nina = Tatiana (ru) et Ewa (pl). Entraînées comme les autres (D-58, D-60) depuis des
   voix CC0 : Dmitri, Darkman, Denis, Gosia. Irina (licence inconnue) et Ruslan (non commerciale)
   écartées. L'ingénieur ne parle pas de lui au passé (accord au masculin ou au féminin).
   Toute nouvelle voix se fait en deux temps (demande du mainteneur) : première passe de
   200 époques à écouter, puis optimisation (`scripts/voice-train/nouvelles-voix.sh`).
7. **Pas touché** : le site, le journal des versions (repli anglais).
8. Traduction faite par l'IA, **sans relecture native** : à faire relire par un joueur de chaque
   langue avant l'ouverture.
9. **Néerlandais** (même jour, « ajoute aussi le neerlandais ») : mêmes règles, caché lui aussi.
   Écrit pour les Pays-Bas, tournures de Flandre comprises. Pas de cas ni d'alphabet à traiter :
   tables dans les voisins `.nl.ts`, pluriels `_one` et `_other`. Vosk `vosk-model-small-nl-0.22`
   (Apache 2.0 ; les modèles plus gros interdisent l'usage commercial). Voix : Derek = Lucas,
   Nina = Noa, depuis Pim et Ronnie (CC0).
10. **Choix de la langue** : une seule liste, `components/LanguageSelect.tsx` (en-tête, réglages,
    premier lancement), triée par nom affiché. Un seul nom par langue, dans la langue affichée,
    premier lancement compris (Cris, 2026-12-17) ; les deux portugais portent leur pays.
11. **Ouverture avec la 1.2** (Cris, 2026-12-18 : « il faut changer ça et vérifier que ces langues
    sont bien intégrées ») : liste `SOON` vidée ; `Russian`, `Polish`, `Dutch` (et `nsis/Polish.nsh`)
    repris dans `tauri.conf.json` ; les six voix passent de `UNPUBLISHED_VOICES` à `TTS_VOICES`
    (exports à 850 époques, version 1). Vérifié : dictionnaires complets (0 clé manquante), tests
    de l'app et Rust verts, modèles Vosk en ligne. **Avant la sortie** : déposer les douze fichiers
    `brag-output/voix-a-deposer/` dans `lmu.cparfait.ovh/packs/` ; relecture native toujours pas faite
    (point 8) ; page Nouveautés en anglais pour ces langues (point 7).

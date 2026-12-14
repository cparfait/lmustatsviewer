# D-68 — Aides et tutos au style des guides, en listes (2026-12-13)

**Décidé le 2026-12-13 par le mainteneur** (« il faut mettre des listes dans les menus d'aides pour bien
comprendre et mieux lire » ; « le mode graphique doit être celui-ci pour tout ce qui est aide / tuto »,
capture du guide de l'ingénieur). Précise D-62 §5 (bandeau rose réservé aux guides).

1. **Toute aide ou tuto** (« Comment ça marche ? » des menus de la Config, explication du premier
   allumage des circuits non officiels, guides à étapes) prend le gabarit des guides : bandeau rose
   dégradé, pastille d'icône, sur-titre, titre, croix ; une phrase d'introduction ; des points cochés
   en cartes ; pied avec le bouton principal.
2. **Composant** : `GuideCard` (`src/components/ui/guide-card.tsx`) pour une page ; `StepGuide`
   (`CloudVoiceGuide.tsx`) pour plusieurs étapes, même gabarit.
3. **Texte d'aide** : une ligne d'introduction, puis un point par ligne (`\n`, `splitHelp`). « Le jeu
   et moi » cite les circuits non officiels ; la Vue d'ensemble se présente comme la page de raccourcis
   des principaux modes et outils.
4. Bouton haut-parleur dans le bandeau (`ModalSpeechSlot`), lecture sans bandeau ni pied (D-66).

## Révision du 2026-12-13 (refonte sobre)

Le bandeau rose dégradé, la pastille d'icône et le filigrane sont abandonnés (« ia slop »). Les aides
et tutos gardent leur structure (introduction, points en liste, pied) mais prennent l'en-tête commun
de D-62 révisée : fond gris `bg-muted`, petite icône primaire, sur-titre gris, titre `font-garage`,
liseré primaire plein et ombre marquée. Flèches de la visite guidée assorties (bord primaire, fond gris).

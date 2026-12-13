# D-62 — Une seule présentation pour toutes les fenêtres (« style B ») (2026-12-13)

**Décidé le 2026-12-13 par le mainteneur** (« Oui, version B », après maquette comparant le style
du guide partout et un style hybride).

1. **Carte commune.** Toute fenêtre s'écrit avec `ModalCard`, `ModalHeader`, `ModalBody`,
   `ModalFooter` (`src/components/ui/modal.tsx`), dans la coquille `Modal` :
   fond `bg-card`, coins `rounded-2xl`, anneau `ring-2 ring-primary/80`, hauteur ≤ 92 vh.
2. **En-tête.** Pastille d'icône **pleine** (10 × 10, `bg-primary`, rouge `tone="danger"` pour
   une suppression), sur-titre rose facultatif, titre `text-base` gras, sous-titre `text-xs`,
   boutons compacts (28 px) puis croix fantôme, toujours à droite.
3. **Pied.** Trait du haut, action principale à droite, Annuler à sa gauche.
4. **Tailles nommées** : `sm` (md), `md` (xl), `lg` (3xl), `xl` (5xl), `2xl` (6xl),
   `full` (90rem × 92 vh). Une valeur hors liste passe par `className`, à justifier.
5. **Bandeau rose plein réservé aux guides** (visite guidée, guides du Coach IA, de l'ingénieur et
   des voix cloud, avertissement de coût, carte d'attente de la page Live) : même anneau et même
   fond `bg-card`, voile à 70 %. Les autres fenêtres : voile noir 60 % flouté.
6. **Exceptions tenues.** Le tiroir des widgets (Overlays) reste un panneau latéral : bord gauche
   rose, même gabarit d'en-tête. Le graphique des tours et le profil pilote (Classements) gardent
   un en-tête écrit à la main (menu de comparaison, lien vers le site), aux mêmes mesures.

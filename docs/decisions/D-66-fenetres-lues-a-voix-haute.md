# D-66 — Toute fenêtre est lue à voix haute, avec un bouton pour couper le son (2026-12-13)

**Décidé le 2026-12-13 par le mainteneur** (« désormais toutes les modales doivent être lues par une
voix, avec la possibilité de couper le son »).

1. **Toute fenêtre** bâtie sur `Modal` / `ModalCard` (`src/components/ui/modal.tsx`, D-62) lit son
   titre puis son texte à l'ouverture (`src/lib/modalSpeech.ts`). Les dialogues de `DialogHost`
   (confirmations, saisies) aussi, par `SpokenModal`. Une nouvelle fenêtre écrite selon D-62 parle
   sans rien ajouter.
2. **Voix** : celle de l'app, voix locale seulement (`announceLocal` : Piper / voix système), dans la
   langue de l'interface. Ni paquet ni voix en ligne.
3. **Texte lu** : titre, sous-titre, paragraphes et listes (jamais le sur-titre ; `speakTitle={false}` saute aussi titre et sous-titre, ex. l'aide de chaque menu de la Config, demande de Cris : « il ne faut pas lire le titre mais que le contenu ») ; jamais les boutons, champs, icônes ni ce
   qui porte `data-no-speech`. Coupé à ~700 caractères, en fin de phrase. Un guide pas à pas est relu
   quand son titre change.
4. **Couper le son** : bouton haut-parleur dans `ModalHeader` (à gauche de la croix), en haut à droite
   de l'écran pour une fenêtre sans `ModalHeader`. Choix **commun à toutes les fenêtres**, retenu
   (`localStorage` `lmusv.modalSpeech.muted`).
5. **Fermeture** : la lecture s'arrête ; seules les alertes critiques de l'ingénieur restent en file.
6. **Exceptions** (`speech={false}`) : la visite guidée, qui a déjà sa voix et son bouton ; la fenêtre « Aide » (`HelpModal`, demande de Cris le même jour : « ne fais pas parler la page aides »).
7. **Ni titres ni barre du bas** (même jour, « ne jamais lire les titres pour tout le monde sauf
   l'installation des mods » ; « ne pas dire à l'audio ce qui est dans la barre du bas non plus ») :
   `h1` / `h2` et sur-titres jamais lus, sauf un en-tête marqué `speakTitle` (confirmations
   « Installer … ? » des circuits modés) ; `ModalFooter`, le pied et le bandeau des guides portent
   `data-no-speech`. Un guide pas à pas est relu à chaque étape (titre visible qui change).

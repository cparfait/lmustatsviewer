# D-118 — Fenêtre sans la barre de titre de Windows

- **Date** : 2026-12-28

## Problème

La barre de titre de Windows, au-dessus de l'en-tête, vieillissait l'app et prenait de la hauteur (remarque de Cris).

## Décision

1. La fenêtre principale n'a plus de barre Windows (`decorations: false`). Réduire, agrandir et fermer sont en haut à droite, dans l'en-tête.
2. Toute zone vide de l'en-tête déplace la fenêtre ; un double-clic l'agrandit. Le logo aussi la déplace (cliquer-glisser) ; un simple clic ouvre toujours l'accueil.
3. Les écrans sans en-tête (chargement, premier lancement, Live en piste) gardent une bande de 32 px pour la déplacer.
4. Les boutons restent au-dessus de tout, fenêtres de l'app comprises, et vivent dans une racine React à part : un plantage de l'affichage ne les emporte pas.
5. La croix suit le même chemin qu'avant : zone de notification ou arrêt, selon le réglage.

## Limites

- Le choix de disposition de Windows 11 au survol du bouton Agrandir n'apparaît plus. Win+Z et Win+flèches restent.
- Si la page se fige, les boutons aussi, le temps que la sonde la recharge. Alt+F4 reste.

## Où

`src/components/layout/WindowControls.tsx`, `Header.tsx`, `ui/modal.tsx`, `routes/Live.tsx`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`.

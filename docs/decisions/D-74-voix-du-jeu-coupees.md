# D-74 — Voix du jeu coupées par l'app, valeurs d'origine rendues (2026-12-13)

**Contexte.** Le directeur de course et le spotter intégrés à LMU parlent par-dessus l'ingénieur.
L'app ne faisait que lire ces options (`config.rs`). Seconde écriture au jeu après le menu des stands.

**Décision.**

- Réglage « Couper les voix du jeu », **désactivé par défaut**.
- À chaque séance confirmée (`route_allowed_now`, jamais pendant un chargement) : valeurs d'origine
  mémorisées dans `game_voices_restore.json`, puis options mises à 0 et relues.
- Valeurs rendues quand le réglage est décoché, à la fermeture de l'app, ou au lancement suivant
  si l'app s'est arrêtée brutalement (fichier de restauration encore présent).
- Code : `src-tauri/src/commands/game_voices_mute.rs`, `src/lib/useGameVoicesMute.ts`.

**Réserve.** La route d'écriture (`POST /rest/options/long`, `{optionEntry, value}`) n'est pas
encore confirmée en jeu : à vérifier (coupure effective, retour des valeurs à la fermeture).

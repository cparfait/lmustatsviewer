# D-39 — Overlays in-game

> Décision verrouillée, contenu repris **mot pour mot** de `SUIVI.md` §2 (déplacement du 2026-12-09).
> Ne pas modifier sans demande explicite du mainteneur ; une nouvelle décision crée un nouveau fichier.

~~🔒 Figé (2026-07-03)~~ **Rouvert de fait** : développement repris depuis (26 widgets, widgets par adresse pour VR/OBS, apparence, et le 2026-11-19 masquage aux stands / par type de séance sur retour testeur). Limite inchangée : fonctionne en borderless, pas en plein écran exclusif. *(Archi : fenêtre Tauri transparente unique `label = overlay`, always-on-top, click-through, config SQLite `overlays_config`, event `overlays-config`, pipeline `live-data`.)*

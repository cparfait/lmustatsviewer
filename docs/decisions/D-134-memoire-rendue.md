# D-134 — Mémoire rendue quand elle ne sert pas

Date : 2026-12-31.

Demande de Cris : « un audit pour optimiser la mémoire qu'utilise l'app et la réduire sans perdre de fonctionnalité ». Mesures : `docs/audits/AUDIT-2026-12-31-MEMOIRE.md`.

1. **Fenêtre des overlays** (`overlay.rs`, `OverlayRoot.tsx`) : elle ne couvre que les écrans où un widget est posé, au lieu de tout le bureau. Elle couvre de nouveau tout en mode Édition, si les écrans n'ont pas la même échelle, ou si aucun widget ne tombe sur un écran connu. Les positions enregistrées ne changent pas.
2. **Moteurs vocaux** (`voice_idle.rs`) : jeu fermé, Piper et la dictée Parakeet sont arrêtés après 10 min sans servir. Ils repartent au lancement du jeu, ou à l'appui sur le bouton de parole pour la dictée. Jeu ouvert, ils ne sont jamais arrêtés.
3. **Phrases prêtes** (`phraseCache.ts`) : l'app garde le fichier audio de chaque phrase, et seulement les 12 derniers sons décodés.
4. **Télémétrie** (`telemetry.rs`) : les canaux d'un tour sont lus un par un, au lieu d'être tous chargés avant d'être réduits.
5. **Laissés tels quels** : les modèles Vosk (plantage pas encore expliqué), la limite mémoire de DuckDB (aucun besoin constaté), le mode économe de WebView2 (risque de retard sur la radio).

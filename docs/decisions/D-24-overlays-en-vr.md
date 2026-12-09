# D-24 — Overlays en VR

> Décision verrouillée, contenu repris **mot pour mot** de `SUIVI.md` §2 (déplacement du 2026-12-09).
> Ne pas modifier sans demande explicite du mainteneur ; une nouvelle décision crée un nouveau fichier.

🧪 **Décidé (2026-09-23), en attente de validation anti-triche** — la VR passe par **OpenKneeboard** (signé, OpenXR + SteamVR) via ses **Web Dashboards** : l'app sert chaque widget sur une URL locale (fond transparent, données live par WebSocket). **Pas de couche OpenXR maison** tant qu'on n'a pas de certificat de signature de code : une DLL non signée chargée dans LMU se heurterait à Easy Anti-Cheat (actif depuis LMU 1.2). Cibles de test : Pimax (Pimax Play OpenXR) + Quest 3 (Virtual Desktop / VDXR). Rouvre partiellement la Phase 9. **Étape 1 livrée (2026-10-17, branche `feat/veille-pistes`)** : widgets servis par adresse locale + WebSocket (`widget_server.rs`, section « Widgets par adresse » de `/overlays`), aussi pour OBS et un 2ᵉ écran.

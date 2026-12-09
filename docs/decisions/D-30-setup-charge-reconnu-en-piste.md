# D-30 — Setup chargé reconnu en piste

> Décision verrouillée, contenu repris **mot pour mot** de `SUIVI.md` §2 (déplacement du 2026-12-09).
> Ne pas modifier sans demande explicite du mainteneur ; une nouvelle décision crée un nouveau fichier.

**Décidé (mainteneur, 2026-10-22 : « je veux absolument ça, c'était mon objectif de base »)** — l'app lit `activeSetup` / `unsavedChanges` dans `garage/summary` (lecture seule, en piste seulement, même régime que `getPlayerGarageData`) et note chaque tour bouclé avec le setup chargé (`setup_laps`). **Activé par défaut** (exception à « Nouveautés issues de la veille : désactivé par défaut ») ; Config › Atelier › « Reconnaître le setup chargé » le coupe (ancien comportement : lien manuel seul). Quand il est actif, la lecture live tourne en arrière-plan (consommateur Rust `setup-watch`) même page Live fermée. Sessions reconnues par **empreinte des chronos** (2 ms, numéro ±1), jamais « au plus proche » ; le lien de référence `linked_session_id` n'est rempli **que s'il est vide**.

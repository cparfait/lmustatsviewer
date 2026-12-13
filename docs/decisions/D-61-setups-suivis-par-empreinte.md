# D-61 — Setups suivis par l'empreinte de leurs réglages, plus seulement par leur chemin (2026-12-13)

**Décidé le 2026-12-13 par le mainteneur** (« fais tout », sur la liste des points ouverts dont

1. **Empreinte.** À chaque tour noté (`setup_usage.rs`, `insert_lap`), le fichier `.svm` chargé
   est lu et réduit à un dictionnaire `SECTION.Clé → index` des réglages ajustables. Exclus : les
   réglages figés (même liste multilingue que `FIXED`, `setupNotches.ts`), carburant, énergie
   virtuelle, arrêts, `Symmetric`. Empreinte = SHA-256 des lignes triées (32 caractères hexa).
   Lecture mise en cache par chemin + date + taille : le disque n'est relu que si le fichier change.
2. **Stockage.** Colonne `setup_laps.fingerprint` (NULL pour les tours d'avant : suivi par chemin
   comme avant) et table `setup_prints` (dictionnaire par empreinte). Migration 4 de `db.rs`.
3. **Filiation** (`resolve_lineages`, dans l'ordre des tours) :
   - même chemin, même empreinte → même version ;
   - empreinte déjà vue pour la même voiture dans le même dossier → ce setup-là (renommage, copie,
     retour à une version antérieure) ;
   - même chemin, empreinte changée : part commune (réglages égaux ÷ réunion des clés) ≥ 0,5 →
     **nouvelle version** ; sinon **autre setup** (refonte).
4. **Affichage.** Les chiffres d'un setup sont ceux de sa **version courante** ; mention
   « v2 depuis le JJ/MM/AA » quand il y a plusieurs versions, total toutes versions en infobulle
   (`SetupUsageSummary.tsx`). API Tauri inchangée, champs ajoutés optionnels.
   Liste dépliable des versions sous cette mention (`SetupStats.versions_detail`, rempli seulement
   à partir de deux versions) : numéro, date de **première apparition**, tours, sec / pluie,
   meilleur tour, version en place marquée. Retour à une version antérieure : « depuis » donne la
   date du retour (`Lineage.current_since`), la liste garde la date de première apparition.
5. **Limites connues.** Tours « non enregistrés » : empreinte du fichier, pas des réglages roulés.
   Setups intégrés au jeu (sans fichier) : suivis par chemin.

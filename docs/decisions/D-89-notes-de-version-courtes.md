# D-89 — Notes de version courtes, par thème, partout le même format (2026-12-17)

**Décidé le 2026-12-17 par le mainteneur** : « trop long », « sous ce format et l'imposer », « ne pas
parler des petites modifs », « il faut faire comme sur l'app » (modèle : les notes de la 1.0.5).

1. **Contenu.** Un titre, une phrase d'intro, puis un bloc par thème. Seuls les points importants pour
   le joueur ; un petit détail ne va que dans `SUIVI-JOURNAL.md`.
2. **Taille maxi**, pour chaque version depuis la 1.0.0 (`CHANGELOG_LIMITS`, `src/lib/changelogView.ts`) :
   22 lignes par version, 4 par thème, 200 caractères par ligne dans chacune des 6 langues ; titre et
   intro dès 5 lignes. `theme` est écrit sur chaque ligne.
3. **Contrôle.** La suite « nouveautés » de `npm test` échoue si une version dépasse. Pour ajouter un
   point quand c'est plein : fusionner ou retirer une ligne, jamais relever la limite.
4. **Un seul format.** `scripts/release-notes.mjs` écrit les notes GitHub, donc la page « Notes de
   version » du site, avec les mêmes thèmes et dans le même ordre que l'app.
5. **Reprise de l'existant.** 1.0.0 à 1.0.11 réécrites (1.0.10 : 301 lignes → 22 ; 1.0.11 : 41 → 22).
   Anciens textes : `docs/releases/CHANGELOG-COMPLET-1.0.0-1.0.10.md` et `CHANGELOG-COMPLET-1.0.11.md`.

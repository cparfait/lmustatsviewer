# Instructions aux assistants IA — LMU Stats Viewer V3

## À lire en premier

**Avant toute action sur ce projet : lire `SUIVI.md` (≈ 340 lignes, une seule lecture), puis la première entrée de `SUIVI-JOURNAL.md`.**
`SUIVI.md` porte l'état courant : objectif (§1), décisions verrouillées (§2, une par fichier dans
`docs/decisions/`), règles métier (§3), historique des pages (§4), phases (§5), reprise (§6),
points ouverts triés (§7). `SUIVI-JOURNAL.md` est l'historique verbatim, du plus récent au plus
ancien ; `SUIVI-ARCHIVE.md` couvre l'avant 21/06/2026.

Ne pas lire le journal en entier : il fait ~10 500 lignes. Une entrée = une session.

## Maintenance

À **chaque** session de travail :

1. Nouvelle décision structurante → un **nouveau** fichier `docs/decisions/D-43-….md` + une ligne
   dans le tableau §2. On ne modifie pas une décision existante sans demande explicite du mainteneur.
2. Phase démarrée / terminée → §5 de `SUIVI.md`.
3. Point ouvert résolu ou découvert → `docs/open-points/POINTS-OUVERTS.md`, puis le triage §7
   (entrées ouvertes, risques 🔴, clos ✅).
4. **Toujours** : une entrée datée **en tête** de `SUIVI-JOURNAL.md` — `### YYYY-MM-DD — Titre`,
   marqueurs ✅ fait / ⏳ en attente / ❌ bloqué / 📋 prochaine étape. Jamais en fin de fichier
   (l'ordre est le plus récent en premier ; une entrée ajoutée à la fin est perdue de vue).

## Changelog utilisateur

Toute modification visible par l'utilisateur (correctif, nouveauté, changement de
comportement) doit être **loguée dans `src/lib/changelog.ts`** dans la foulée, sans
attendre la publication : entrée de la prochaine version, `dev: true` tant qu'elle
n'est pas sortie, `localized: true` avec les 5 langues (FR/EN/ES/DE/IT). Le journal
technique (`SUIVI-JOURNAL.md`) ne remplace pas le changelog utilisateur.

Le changelog est un **résumé par blocs**, pas une liste de tout (demande de Cris, [D-89](docs/decisions/D-89-notes-de-version-courtes.md)) :
seulement les points importants pour le joueur, une phrase d'intro, puis des lignes courtes rangées par
`theme`. Maximum **22 lignes par version, 4 par thème, 200 caractères par ligne** dans chaque langue :
`npm test` échoue au-delà. Compléter, fusionner ou remplacer une ligne plutôt qu'en ajouter une ; ne pas
relever la limite. Un petit détail ne va que dans `SUIVI-JOURNAL.md`.

## Ne rien casser

À **chaque** ajout ou correction (demande de Cris, 2026-12-15) :

1. Chercher d'abord ce qui existe déjà (annonce, phrase, réglage, question, module) : l'améliorer
   ou le réutiliser, plutôt qu'ajouter un doublon.
2. Avant de conclure, lancer `npm test` **et** `npm run test:regressions` (compare avec le dernier
   commit ; `-- HEAD~5` pour remonter plus loin). Il pose toutes les questions connues à l'ancien et
   au nouveau code, puis exécute les anciens tests sur le code actuel. Si du Rust a changé :
   `cargo test` aussi.
3. Chaque différence listée est soit corrigée, soit voulue et notée dans le journal. Ne pas
   modifier un ancien test pour le faire passer sans dire pourquoi.
4. Une régression trouvée laisse un test qui l'empêche de revenir.

## Règle d'or

La migration depuis la V1 PHP est **terminée** : la V3 fait foi. Les calculs et affichages se
basent sur le code TypeScript/Rust actuel et sur les règles **verrouillées en `SUIVI.md` §3**.
La V1 PHP n'est plus une référence : on ne la relit pas pour décider, et une divergence entre le
code et une règle se tranche par une décision (§2), pas en relisant le PHP.

## Rangement des documents

- `COACH-LIVE-SPEC.md`, `COMMUNITY-SPEC.md`, `PLAN-VOIX-PREPAREE.md`, `VISITE-VOIX.md` : specs
  vivantes, **citées par le code Rust/TS** — ne pas les déplacer.
- `VALIDATION-EN-JEU.md` (à prouver en piste), `RELEASE.md` (publier), `MAINTENANCE.md` (entretenir) :
  listes d'action à la racine.
- `docs/audits/`, `docs/analyses/`, `docs/releases/`, `docs/specs/` : rapports datés et specs figées.
  Un nouveau rapport daté va dans le dossier correspondant, pas à la racine.

## Langue

- Réponses utilisateur + documentation + commentaires : français.
- Code, variables, noms de fichiers : anglais.
- Strings UI : via `t("key")` (react-i18next), 5 langues FR/EN/ES/DE/IT.

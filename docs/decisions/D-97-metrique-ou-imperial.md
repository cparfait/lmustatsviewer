# D-97 — Métrique ou impérial (2026-12-18)

**Demandé le 2026-12-18 par le mainteneur** après la remarque d'un joueur (« Metric vs Imperial »), avec la consigne
« partout (affichages, calculs, voix) ».

1. **Le métrique reste la seule unité interne** : calculs, base, échanges avec le jeu et envois à la communauté ne
   changent pas. Seul ce qui est montré, saisi ou dit est converti (`src/lib/units.ts`).
2. **Deux réglages** dans Configuration › Affichage, comme dans LMU : « Unité de vitesse » et « Unités » (tout le
   reste). Chacun : « Comme dans LMU » (défaut) ou imposé. Profil illisible : dernières unités connues.
   Valeurs en direct du jeu (`GAMEOPT_kph`, `GAMEOPT_units`), sinon fichier du profil ; affichées en vert.
   Relu au démarrage, quand le jeu se lance ou se ferme, au retour sur l'app et à l'ouverture de la page Affichage.
3. **Impérial** = mph, pieds, miles, pouces, °F, gallons américains et psi. Une unité plus grande garde des décimales
   en plus (0,85 gal). Les pieds dits à la radio sont arrondis (5 puis 10).
4. **Phrases** : les dix dictionnaires restent écrits en métrique. Une liste fermée (`unitPhrases.ts`) donne la
   grandeur de chaque variable ; un `t("clé")` de la liste reçoit des valeurs **métriques**. Un test refuse toute
   phrase à unité absente de la liste.
5. **Écart de température** : grandeur à part (`dtemp`), 5 °C d'écart = 9 °F et non 41 °F.
6. **Stands** : les gallons dits sont compris quel que soit le réglage ; un menu du jeu en gallons est lu en litres.
7. **Coach IA** : l'app convertit les données avant l'envoi, le modèle ne calcule jamais. Les réglages de setup
   restent écrits comme dans le jeu. Le garde-fou compare la réponse aux deux écritures.
8. **Pression** : « Auto » suit ce réglage ; un choix explicite (kPa, bar, psi) reste prioritaire.
9. **Non convertis** : le site communautaire, et les valeurs de setup, affichées comme le jeu les écrit.

Code : `units.ts`, `unitPhrases.ts`, `useUnitsSync.ts`, `ai/aiUnits.ts`, `engineer/gallons.ts` ; `config.rs`,
`regie.rs`, `lmu_rest.rs` ; tests `units.suite.ts`.

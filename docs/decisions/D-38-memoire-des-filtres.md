# D-38 — Mémoire des filtres

> Décision verrouillée, contenu repris **mot pour mot** de `SUIVI.md` §2 (déplacement du 2026-12-09).
> Ne pas modifier sans demande explicite du mainteneur ; une nouvelle décision crée un nouveau fichier.

**Décidé (2026-09-30)** — filtres, tris, page et vue de chaque page conservés **le temps que l'app tourne** (`usePageState`, en mémoire) ; remis à zéro au redémarrage. Un lien profond (`?track=…`) impose ses filtres. **Révisé le 2026-12-02 (retour utilisateur relayé par le mainteneur : « sauver les filtres appliqués quand on relance l'app »)** : les clés déclarées `persist` (filtres de liste, tris, cases d'affichage) sont aussi gardées d'un lancement à l'autre, dans une seule entrée `localStorage` `lmu-page-filters-v1` ; même hook, même état. Une valeur relue inconnue (`allowed`, type) ou disparue des données (`useDropStaleChoice`, vérifié une fois à l'arrivée de la liste, jamais sur liste vide) revient au défaut. **Non persistés** : recherches texte, numéro de page, groupes repliés, Live, Stratégie, VR, assistant setup, année de la carrière (défaut = année en cours). La version du jeu reste réglée par Config (`default_since_version`).

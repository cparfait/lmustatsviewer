# D-94 — Un seul numéro de virage partout, posé à sa position (2026-12-18)

**Demandé le 2026-12-18 par le mainteneur** après le retour d'un joueur (Indianapolis : 14 virages sur
la carte, 6 en télémétrie, et un « virage 7 » introuvable dit par l'ingénieur) : « il faut faire ça
pour tous les circuits », « valide avant ».

1. **Même numéro partout.** Radio, carte Live, pages Télémétrie et Studio prennent les virages de
   `circuitCorners` (`cornerVoice.ts`) : fiche officielle, sinon ordre du tour sur le tracé. Un creux de
   vitesse qui porte deux virages s'écrit « T8-9 » ; un creux loin de tout virage s'écrit « C3 ».
2. **Position et sens, plus de comptage.** Chaque virage de `cornerNames.ts` porte sa distance-tour et
   son sens. L'ancienne règle (« autant de virages détectés que d'officiels ») donnait de faux numéros :
   à Spa, Les Combes devenait « 7, Malmedy » ; à Road Atlanta, 5 à 8 étaient faux ; Long Beach n'avait rien.
3. **Contrôle à l'affichage.** Longueur à 2,5 % près, tracé complet, et au moins 80 % des virages qui
   tournent du bon côté ; sinon aucun numéro officiel. Les variantes courtes sont écartées par leur nom.
4. **Rien plutôt que faux.** Un virage trop peu marqué n'a pas de position et n'est pas affiché. Sans
   numérotation sûre : Le Mans, Fuji, Paul Ricard, Watkins Glen (ordre du tour).
5. **Réglage « Noms des virages »** : ne décide plus que des noms et des annonces situées ; le numéro dit
   par le coach est toujours celui du circuit.
6. **Tracés livrés avec l'app** : Interlagos, Le Mans, Spa Endurance et Laguna Seca s'ajoutent à Road
   Atlanta et Long Beach. La carte Live y est là dès l'entrée en piste, même après une réinstallation.

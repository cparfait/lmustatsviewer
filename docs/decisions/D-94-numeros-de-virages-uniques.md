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
   numérotation sûre : Le Mans et les variantes courtes (ordre du tour).
5. **Réglage « Noms des virages »** : ne décide plus que des noms et des annonces situées ; le numéro dit
   par le coach est toujours celui du circuit.
   **À la voix : le nom s'il existe, sinon le numéro, jamais les deux** (Cris, 2026-12-18). Un nom étalé sur
   plus de 400 m (Virages Porsche) ne situe pas un conseil : numéro. À l'écran : « Tosa (T7) ».
6. **Tracés livrés avec l'app** : Interlagos, Le Mans, Spa Endurance et Laguna Seca s'ajoutent à Road
   Atlanta et Long Beach. La carte Live y est là dès l'entrée en piste, même après une réinstallation.
7. **Noms** : sources officielles seulement (circuit, ACO, FIA, IMSA, équipe F1). Le Mans n'a pas de numéros
   officiels : ses noms (`CORNER_LANDMARKS`) se posent sur les virages comptés dans l'ordre du tour.
   **Référence : l'endurance (WEC, IMSA), pas la F1** (Cris, 2026-12-18). Dossier de presse WEC 2026 : même
   nombre de virages que nous, sauf Spa (20, total sans carte ; 19 pour le briefing des 24 Heures et la FIA).
   **Précisé le 2026-12-26 (Cris)** : seulement les courses compatibles avec le jeu, « pas de F1 ou autre ». Les fiches
   qui ne citent que la F1 ou l'IndyCar restent en place, leur source est à remplacer.
8. **Questions par nom ou par numéro** : `citedCorner` (`cornerMute.ts`) ramène « Tosa » et « virage 7 » au même
   endroit, en neuf langues. « Où je perds » répond pour ce virage ; les autres questions passent à l'IA avec le
   virage et la mesure du coach. Un nom d'un autre circuit est ignoré.

## Sources

Chaque fiche de `src/data/cornerNames.ts` cite les siennes. Copies locales : `docs/prive/sources-virages/`
(hors git), avec les 41 tracés lus dans le jeu.

- WEC, dossier de presse 2026 (nombre de virages) : <https://press.fiawec.com/assets/fileuploads/69/f3/69f36281048a5.pdf>
- Watkins Glen, IMSA 2025 : <https://imsa.results.alkamelcloud.com/Results_NoticeBoard/25_2025/14_Watkins%20Glen%20International/01_Event%20Maps.pdf>
- Sebring, IMSA 2025 : <https://imsa.results.alkamelcloud.com/Results_NoticeBoard/25_2025/06_Sebring%20International%20Raceway/09_Briefing%20Photos/02_IMPC%20DRIVER%20BRIEFING.pdf>
- Daytona, IMSA 2026 : <https://imsa.results.alkamelcloud.com/Results_NoticeBoard/26-2026/02_Rolex%2024%20-%20Daytona%20International%20Speedway/09_Briefing%20Photos/01_IWSC%20DRIVER%20BRIEFING.pdf>
- Laguna Seca, IMSA 2025 : <https://imsa.results.alkamelcloud.com/Results_NoticeBoard/25_2025/10_WeatherTech%20Raceway%20Laguna%20Seca/09_Briefing%20Photos/02_IMPC%20DRIVER%20BRIEFING.pdf>
- Spa, 24 Heures (SRO) : <https://www.gt-world-challenge-europe.com/documents/notice/8367/Briefing+Notes+Spa+24Hrs.pdf>
- Spa, carte FIA 2025 : <https://www.fia.com/system/files/decision-document/2025_spa_francorchamps_event_-_circuit_map_-_spa_2025.pdf>
- Paul Ricard 1A-V2 (SRO 2024) : <https://www.gt-world-challenge-europe.com/documents/notice/8148/Team+Manager+&+Briefing+Presentation+Paul+Ricard.pdf>
- Fuji, plan du circuit : <https://www.fsw.tv/freeinfo/pdf-cms/SF_test_map.pdf>
- Fuji, guide WEC : <https://www.fiawec.com/assets/fileuploads/5d/8a/5d8a3c3596e5d.pdf>

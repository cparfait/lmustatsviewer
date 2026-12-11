# D-53 — Portugais du Portugal, septième langue de l'app

**Décidé le 2026-12-11 par le mainteneur.**

1. **Demande** : « ajoute le portugais du Portugal, on fera la voix Derek plus tard ». Vient
   après D-51 (portugais du Brésil, code `pt`), qui ramenait un système pt-PT sur le brésilien.
2. **Code `pt-PT`**, seule langue régionale. `dictLang()` (`src/i18n/dicts.ts`) garde « pt-PT »
   (toute casse, `pt_PT` compris) et ramène le reste à deux lettres ; i18next charge la langue
   exacte (`load: "currentOnly"`, `convertDetectedLanguage`), avec repli `pt-PT → pt → en`.
   Un Windows en portugais du Portugal ouvre donc l'app en pt-PT.
3. **Textes propres** : `i18n/pt-PT.ts` (dictionnaire complet, bloc `live` de la radio compris),
   blocs `"pt-PT"` de `lab.ts` et `garage.ts`, adaptés du brésilien : « tu », « a + infinitif »,
   orthographe et vocabulaire du Portugal (ecrã, ficheiro, equipa, travão, mudança, depósito).
   Textes personnalisés de la radio rangés sous `pt-PT`, à part de `pt`.
4. **Ailleurs, repli sur le brésilien** : `langCode()` reste à deux lettres, donc les modules
   du coach et de l'ingénieur (intentions parlées, ordres au stand, spotter, insultes…), la
   reconnaissance Vosk, la Régie, le changelog (champ `pt`) et le site reprennent `pt`. L'IA
   reçoit le prompt brésilien avec une consigne « português de Portugal, tu » en tête et en
   verrou de langue final.
5. **Voix** : même langue de voix « pt » (réglages, cache). Piper : voix **Tugão**
   (`pt_PT-tugao-medium`, CC0, `HF_COMMIT_2026`), prise par défaut quand l'app est en pt-PT et
   que le pilote n'a pas choisi de voix ; voix système : celles en « pt-PT » d'abord.
6. **Derek en pt-PT : plus tard** (mainteneur). Pas de paquet ni de voix Cartesia européenne.
7. **Site : pas touché** (pages classements/combo/pilote verrouillées) ; à proposer à part.
8. Adaptation faite par l'IA, **sans relecture native**.

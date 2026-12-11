# D-51 — Portugais (Brésil), sixième langue de l'app et du site

**Décidé le 2026-12-10 par le mainteneur.**

1. **Pourquoi** : la Search Console du site (lmu.cparfait.ovh) place le Brésil en tête des
   impressions (16, devant les États-Unis 15 et la France 13). Mainteneur : « ajoute le portugais
   à la liste des langues », puis « partout ».
2. **Code `pt`, variante brésilienne** (pt-BR) : « você », vocabulaire des simracers brésiliens
   (volta, box, setup, classificação ; la séance qualificative est « classificatório »). Un
   système en pt-PT retombe aussi sur `pt`.
3. **Partout** : site (dictionnaires `site.js` et `js/i18n.js`, hreflang et sitemap, page de
   retour Steam), app (`i18n/pt.ts`, Atelier, garage, modules du coach et de l'ingénieur, Régie,
   message de démarrage), voix Piper : **Faber** (défaut), Cadu et Jeff, toutes trois CC0
   (OHF-Voice/voice-datasets), commit `HF_COMMIT_2026`.
4. **Derek en portugais : en attente.** Mainteneur : « tu ne génères pas la voix Derek pour le
   moment, tu prépares les textes et on génère plus tard ». Aucune ligne `pt` dans
   `VOICE_PACKS` tant que l'archive n'est pas en ligne ; la voix Cartesia portugaise reste à
   choisir (`defaultVoiceByLang` sans `pt`).
5. **Changelog** : `pt` facultatif dans `LocalizedText` (repli sur l'anglais). Les entrées à
   partir de 1.0.11 sont écrites en 6 langues ; les anciennes restent en 5.
6. Traductions faites par l'IA, **sans relecture native** : à faire relire par un joueur
   brésilien.

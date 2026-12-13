# D-58 — Voix de l'ingénieur : Derek entraîné (Piper) et Allan, rien d'autre (2026-12-12)

**Décidé le 2026-12-12 par le mainteneur.** Mainteneur : « on n'utilise plus Piper normal. On
utilise les voix Piper que l'on a créées uniquement et l'option IA Allan ». Distribution : « pour
tous les joueurs ». Remplace [D-16](D-16-voix-piper-francaise-2026-12-06.md) (voix française UPMC
« Pierre ») et le §3 de [D-50](D-50-beaucoup-de-variantes-pour-la-radio.md) (paquet Piper des voix
d'origine). Lève le §5 de [D-52](D-52-voix-locale-entrainee-sur-derek.md) (essai seulement) ; le
§4 de D-52 reste.

1. **Deux voix.** Config › La voix propose deux cartes :
   - **Derek** : notre voix Piper entraînée sur Derek, sur le PC, gratuite et sans internet ;
   - **Allan** : la voix en ligne avec la clé du joueur (`cloudVoice.ts`).
   Derek dit aussi tout ce qu'Allan ne dit pas (alertes, délai dépassé, phrases non préparées).
   Henri (Piper d'origine) et le choix du locuteur disparaissent ; le locuteur est toujours 0.
2. **Catalogue** (`TTS_VOICES`, `assets.rs`), une voix par langue, servie par
   `lmu.cparfait.ovh/packs/voice-<id>-v<N>.onnx` (+ `.onnx.json`) :
   `fr_FR-derek`, `en_US-derek`, `es_ES-derek`, `de_DE-derek`, `it_IT-derek`,
   `pt_BR-felipe` (Felipe), `pt_PT-derek` (Tiago). Seules ces voix sont lues (`pick_voice`,
   `tts.rs`) ; au démarrage, les anciennes voix téléchargées et l'ancien paquet Cartesia
   sont effacés (`remove_legacy_voices`).
3. **Versions.** Une voix réentraînée est republiée avec `version + 1` : l'app la propose
   après la mise à jour et l'installe seule au démarrage (`postUpdate.ts`), puis récupère ses
   phrases préparées (les anciennes sont effacées avec l'ancienne voix).
4. **Phrases préparées pour les 7 voix** (`PIPER_PACKS`, `scripts/piper-pack/`,
   `--langs fr,en,es,de,it,pt,pt-pt`) : téléchargées avec la voix, et pour une voix déjà
   installée dès qu'elles sont publiées. Plus aucune proposition « Préparer ».
5. **Paquet de voix Cartesia retiré de l'app.** Il reste dans le dépôt pour l'entraînement de
   nos voix (`scripts/voice-pack/`, `voice-pack/`, `scripts/voice-train/from-pack.mjs`).
   Mainteneur : « Pack Cartesia retiré, garde-les pour l'entraînement de nos voix par contre ».
6. **Corrections de prononciation par le joueur.** Mainteneur : « une page de correction en
   proposant d'ajouter les mots à corriger phonétiquement […] le mot actuel et le mot à prononcer
   à la place ». Config › La voix › Prononciation : « mot écrit » → « à dire », par langue,
   écoute ▶, enregistré dans `voice_pronunciations` (`lib/pronunciation.ts`). Appliqué par la
   voix du PC avant les règles de l'app (`localPronunciation`) ; Allan n'est pas concerné.
7. **Licences.** Voix de départ de l'entraînement : Siwis (fr) CC BY 4.0, crédit dû ; Ryan
   (en) CC BY-NC-SA 4.0, donc `en_US-derek` publiée sous la même licence, non commerciale (l'app
   est gratuite et open source : accepté par le mainteneur) ; Thorsten, DaveFX, Paola, Faber,
   Tugão CC0.
8. **Garde-fou (D-52 §4).** Rien n'est déposé sur le serveur ni publié avant l'accord écrit de
   Cartesia archivé (« on l'ajoutera une fois le projet fini ») et le feu vert du mainteneur.
   Tant que les voix ne sont pas en ligne, un nouveau joueur n'a que la voix de Windows.

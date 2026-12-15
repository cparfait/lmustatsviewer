# D-60 — Nina, voix féminine de l'ingénieur sur le PC (2026-12-13)

**Décidé le 2026-12-13 par le mainteneur.** Mainteneur : « ajoute un choix pour le français entre
Derek et la voix féminine, trouve un nom commun pour toutes les langues », puis « en priorité ».
Complète [D-58](D-58-voix-derek-entrainee-seule-voix-locale.md) ; le §4 de
[D-52](D-52-voix-locale-entrainee-sur-derek.md) (rien de publié sans l'accord écrit de Cartesia)
s'applique aussi à Nina.

1. **Nom : Nina**, le même dans toutes les langues (prononcé pareil partout, distinct de Derek et
   d'Allan).
2. **Source.** Voix Cartesia `90358bc7-3328-4b93-a942-d0447d7d4b5c`, choisie par le mainteneur ;
   1 300 phrases (`scripts/voice-train/corpus/fr.txt`, les textes du jeu de Derek) dans
   `voice-train/fr-femme`. Entraînement depuis Siwis (voix de femme française), 540 époques
   (`scripts/voice-train/queue-femme.sh`, prioritaire sur la prolongation de la nuit).
3. **Catalogue.** `fr_FR-nina` dans `TTS_VOICES` (`assets.rs`), taille et empreinte à relever à la
   fin de l'entraînement. Phrases préparées : son propre paquet (`piper-pack-fr_FR-nina-v1.zip`).
4. **Choix.** Config › La voix : une carte **Nina** entre Derek et Allan, seulement dans les
   langues où elle existe (toutes depuis le 2026-12-14, portugais du Portugal et du Brésil séparés ; `NINA_VOICES`, `lib/voicePersona.ts`).
   Réglage `voice_persona` (`derek` / `nina`). Sans mention « voix féminine » sur la carte
   (demande du mainteneur). Portrait dessiné par le mainteneur (`src/assets/voices/nina.webp`).
5. **Repli.** Nina choisie mais pas encore téléchargée : Derek parle (`pick_voice`, `tts.rs`).
   Chaque voix garde son cache et ses phrases préparées : changer de voix ne mélange rien.
6. **Autres langues** : même méthode quand le mainteneur aura choisi une voix Cartesia par langue
   (≈ 2 $ par langue au tarif Pro, ≈ 2,70 $ en dépassement).
   Voix choisies le 2026-12-13 : Skylar (en), Marta (es), Marlene (de), Elena (it), Mariana (pt-PT),
   Larissa (pt-BR) — `scripts/voice-train/nina-toutes.mjs`, entraînement `queue-nina.sh` (300 époques
   pour un premier jet). Anglais livré au catalogue le 2026-12-13 (`en_US-nina`), les cinq autres le 2026-12-14
   (`es_ES-nina`, `de_DE-nina`, `it_IT-nina`, `pt_PT-nina`, `pt_BR-nina`). Portugais : clé `pt-PT` de
   `NINA_VOICES`, choisie d'après la langue de l'app quand la couche voix ne donne que « pt ».
7. **Écouter avant de choisir** (mainteneur, 2026-12-13). Un extrait par voix est livré avec l'app
   (`src/assets/voices/samples/<voix>.ogg`, ≈ 30 Ko, fabriqué avec la voix entraînée ;
   `lib/voiceSamples.ts`) : bouton « Écouter » sur les cartes Derek et Nina, tant que la voix n'est
   pas installée et choisie (« Tester » prend alors le relais). À l'installation, dans une langue où
   Nina existe, la voix n'est téléchargée qu'après l'écran de la voix (`SetupPreferences`) : une
   seule voix installée, celle choisie. Chaque nouvelle Nina apporte son extrait.
8. **Visite guidée** (2026-12-15) : Nina la présente, image et voix ; voir [D-83](D-83-premier-lancement-allege.md) §8.

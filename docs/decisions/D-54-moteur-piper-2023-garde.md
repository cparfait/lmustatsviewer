# D-54 — Moteur Piper : le piper.exe de 2023 reste celui de l'app (2026-12-11)

**Décidé le 2026-12-11 par le mainteneur.** Mainteneur : « je préfère avoir la dernière version
plus performante », puis, après les mesures ci-dessous et les trois options : « Oui, option 1 ».

1. **L'app garde le `piper.exe` 2023.11.14-2** (rhasspy/piper, MIT, archivé en octobre 2025),
   téléchargé par `scripts/fetch-piper.ps1`. piper1-gpl (GPL-3.0) ne sert qu'à **entraîner** les
   voix (D-52), chez nous, sous WSL.
2. **Pourquoi** : la CLI de piper1-gpl v1.9.0, compilée pour Windows, n'est pas plus rapide dans
   l'app. Mesures sur 2 cœurs (le budget de `tts.rs`), entraînement GPU en parallèle :
   | Voix | Phrase courte (2023 / v1.9.0) | Phrase longue | Chargement |
   |---|---|---|---|
   | fr (Tom) | 261 / 352 ms | 1 124 / 1 473 ms | 0,9 / 2,5 s |
   | pt (Faber) | 150 / 180 ms | 786 / 870 ms | 0,5 / 1,6 s |

   Sans nos correctifs 0002 et 0003, la v1.9.0 était 3 à 4 fois plus lente. Son « premier son en
   0,2 s » exige une voix découpée (encodeur/décodeur) lue en flux par l'API C ; la CLI écrit un
   WAV entier.
3. **Option écartée pour l'instant** : appeler `piper.dll` depuis Rust (FFI) avec des voix
   découpées, pour le premier son en 0,2 s. Gain surtout sur les longues phrases dites en direct
   (réponses du Coach IA), les annonces habituelles sortant déjà du paquet ou du cache ; chantier
   de plusieurs jours, et la GPL-3.0 s'appliquerait à une bibliothèque liée à l'app. À rouvrir si
   la radio paraît lente sur des phrases longues en course.
4. **Ce qui reste prêt** : `scripts/piper-build/build.ps1` compile la v1.9.0 (Visual Studio +
   CMake) avec `patches/` : sortie standard binaire et réglages d'inférence de la voix (0001),
   `PIPER_INTRA_OP_THREADS` (0002), arène mémoire et optimisation complète du graphe (0003).
   `tts.rs` lit les deux moteurs (WAV flottant 32 bits converti en PCM 16 ; `--output_raw` pour
   l'ancien, `--output_file -` pour piper1-gpl, reconnu à son `piper.dll`).

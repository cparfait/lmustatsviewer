# D-52 — Voix locale entraînée sur Derek (2026-12-10)

**Décidé le 2026-12-10 par le mainteneur.** Mainteneur : « on peut se faire un outil local pour
générer les voix Derek pour éviter de payer Cartesia », puis, après le rappel des conditions de
Cartesia (§4.2-5 : pas de sortie utilisée pour développer un modèle concurrent) : « j'ai demandé au
support, c'est bon, on va générer des voix via Cartesia en portugais pour avoir une source ».

1. **Cartesia sert de source, Piper de moteur.** On fait dire un corpus à la voix Derek une fois
   (WAV 22 050 Hz), puis on affine un modèle Piper **medium** de la même langue (piper1-gpl,
   `--model.warmstart_ckpt`). Résultat : un `.onnx` lu par le moteur Piper actuel, en direct.
2. **Outil hors de l'app** : `scripts/voice-train/` (`generate.mjs`, `from-pack.mjs`, `train.sh`
   sous WSL2 + CUDA). Données et modèles dans `voice-train/` (hors git), environnement dans
   `~/piper-train` (WSL).
3. **Portugais d'abord**, comme essai : corpus `corpus/pt-BR.txt` (les 1 643 phrases de
   « Préparer la voix » traduites du français, ≈ 2,55 $). Les langues du paquet Derek v5 n'ont
   rien à payer (`from-pack.mjs`).
4. **Accord de Cartesia** : rapporté par le mainteneur, réponse écrite à conserver. Aucune voix
   entraînée n'est distribuée aux joueurs avant que cet accord soit archivé avec l'outil.
5. Pas encore de branchement dans l'app ni de catalogue (`assets.rs`) : d'abord écouter, mesurer
   (Whisper) et vérifier que le `piper.exe` de 2023 lit un modèle piper1-gpl.

# Voix locale entraînée sur Derek (D-52)

But : une voix Piper (ONNX, rapide, utilisable en direct, gratuite) au timbre de Derek,
pour ne plus payer Cartesia à chaque nouvelle phrase. Cartesia sert de **source** : on lui fait
dire un corpus une fois, puis on affine un modèle Piper sur ces enregistrements.

> Accord : Cris a interrogé le support Cartesia (10/12/2026), réponse favorable selon lui.
> Garder la réponse écrite avec ce dossier : c'est elle qui couvre l'usage (conditions §4.2-5).

Tout ce qui est produit va dans `voice-train/` (hors git).

## 1. Jeu de données

**Langue sans paquet (portugais)** : corpus `corpus/pt-BR.txt` = les 1 643 phrases et
morceaux de « Préparer la voix », traduits du français (1 632 uniques, ≈ 50 000 caractères,
≈ 2,55 $).

```powershell
$env:CARTESIA_API_KEY = "<clé>"
node scripts/voice-train/generate.mjs --lang pt --list-voices
node scripts/voice-train/generate.mjs --corpus scripts/voice-train/corpus/pt-BR.txt --lang pt --voice <id> --limit 20 --yes
node scripts/voice-train/generate.mjs --corpus scripts/voice-train/corpus/pt-BR.txt --lang pt --voice <id> --yes
```

Quand les textes `pt` de l'app existeront (D-51, `src/i18n/pt.ts`) et que la voix portugaise sera
dans `defaultVoiceByLang`, préférer le **paquet** (`scripts/voice-pack/build.mjs --langs pt`) puis
`from-pack.mjs --lang pt` : une seule génération sert à la fois l'app et l'entraînement.

Sans `--yes` : devis seul. Écouter les 20 premières (`voice-train/pt/wavs`) avant de tout lancer.
Relancer ne repaie que les phrases nouvelles ou manquantes ; un autre `--voice` ou `--speed`
dans le même dossier est refusé (deux rendus mélangés gâchent l'entraînement).

**Anglais britannique (Derek UK, Nina UK)** : voix Cartesia choisies par Cris (2026-12-13), corpus
`corpus/en.txt` (1 290 phrases, ≈ 1,80 $ par voix). `--lang en-GB` est envoyé tel quel à Cartesia.
Écouter l'essai d'abord (`essai-accent-uk.mjs`).

```powershell
node scripts/voice-train/generate.mjs --corpus scripts/voice-train/corpus/en.txt --lang en-GB --voice 4bc3cb8c-adb9-4bb8-b5d5-cbbef950b991 --out voice-train/en-GB --yes
node scripts/voice-train/generate.mjs --corpus scripts/voice-train/corpus/en.txt --lang en-GB --voice c46cf1f6-49a1-4d67-9a57-ff859a4046d3 --out voice-train/en-GB-nina --yes
```

**Langue avec paquet Derek (FR, EN, ES, DE, IT)** : rien à payer.

```powershell
node scripts/voice-pack/build.mjs --langs fr --texts
node scripts/voice-train/from-pack.mjs --lang fr
```

Mesuré le 10/12 : FR 1 300 phrases, 40 min d'audio, 106 Mo, 2 min 30 de conversion.

## 2. Entraînement (WSL2 + carte NVIDIA)

```powershell
wsl bash scripts/voice-train/train.sh --data voice-train/pt --name pt_BR-derek --espeak pt-br --base pt/pt_BR/faber/medium
wsl bash scripts/voice-train/train.sh --data voice-train/fr --name fr_FR-derek --espeak fr-fr --base fr/fr_FR/upmc/medium
```

- Première fois : paquets système (sudo), piper1-gpl, PyTorch CUDA, point de départ
  (~850 Mo) dans `~/piper-train` côté WSL.
- Affinage depuis un modèle **medium** existant de la même langue (`--model.warmstart_ckpt`).
  2 000 époques par défaut (recommandation piper1-gpl sous 5 h d'audio). Interrompre
  et reprendre : `--resume`. Écouter en cours de route ou s'arrêter avant la fin :
  `--export` (exporte le dernier point de contrôle sans entraîner). Sur une 4090,
  ~28 s par époque pour 1 h d'audio.
- Résultat : `voice-train/out/<nom>.onnx` + `.onnx.json`.

## 3. Avant de l'utiliser dans l'app

- 40 min d'audio, c'est le bas de la fourchette : écouter, et transcrire avec Whisper
  (`scripts/voice-eval/intelligibility.py`) pour comparer à Piper et à Derek.
- Le `piper.exe` livré date de 2023 : vérifier qu'il lit un modèle exporté par piper1-gpl
  (cf. Serena, `assets.rs::sanitize_voice_json`).
- Le portugais n'est pas une langue de l'app (`src/i18n/pt.ts` vide) : le corpus sert à
  entraîner la voix, il ne remplace pas une traduction relue.

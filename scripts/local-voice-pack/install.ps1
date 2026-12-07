<#
.SYNOPSIS
  Installe le serveur de voix locale (Chatterbox Multilingual, carte graphique NVIDIA)
  pour le fournisseur « Local (ce PC) » de LMU Stats Viewer.

.DESCRIPTION
  - vérifie la carte graphique NVIDIA, la mémoire vidéo et la place disque ;
  - crée un environnement Python à part (aucun paquet installé dans le Python du système) ;
  - installe PyTorch CUDA et chatterbox-tts, puis télécharge le modèle (~3 Go) ;
  - copie le serveur et le dossier des voix ;
  - écrit la commande à coller dans l'app (Config → Audio / Voix → Démarrage du serveur).
  Environ 6 à 8 Go au total. Relancer le script met l'installation à jour.

.PARAMETER InstallDir
  Dossier d'installation (défaut : %LOCALAPPDATA%\LMU Stats Viewer\voix-locale).

.PARAMETER VoicesFrom
  Dossier de fichiers .wav à copier comme voix (fr.wav, en.wav, es.wav, de.wav, it.wav :
  5 à 10 s de parole propre). Sans voix d'une langue, le serveur prend sa voix anglaise.

.PARAMETER SkipModel
  Ne pas télécharger le modèle maintenant (il le sera au premier démarrage).

.PARAMETER Pause
  Attendre une touche avant de fermer la fenêtre (lancement depuis l'app).
#>
[CmdletBinding()]
param(
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA "LMU Stats Viewer\voix-locale"),
  [string]$VoicesFrom = "",
  [switch]$SkipModel,
  [switch]$Pause
)

$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$torchIndex = "https://download.pytorch.org/whl/cu124"

function Step($msg) { Write-Host "`n== $msg" -ForegroundColor Cyan }
function Wait-Close { if ($Pause) { Write-Host "`nAppuie sur une touche pour fermer cette fenêtre."; [void][System.Console]::ReadKey($true) } }
function Fail($msg) { Write-Host "`nÉCHEC : $msg" -ForegroundColor Red; Wait-Close; exit 1 }
# Voix fournies avec le pack (dossier `voices` à côté du script) si aucune n'est indiquée.
if (-not $VoicesFrom -and (Test-Path (Join-Path $here "voices"))) { $VoicesFrom = Join-Path $here "voices" }

# ── 1. Carte graphique ─────────────────────────────────────────────────────────
Step "Carte graphique"
$smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if (-not $smi) { Fail "aucune carte NVIDIA détectée (nvidia-smi absent). Ce pack demande une carte NVIDIA récente." }
$gpu = (& nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits | Select-Object -First 1).Split(",")
$vram = [int]$gpu[1].Trim()
Write-Host ("{0} · {1} Go de mémoire vidéo" -f $gpu[0].Trim(), [math]::Round($vram / 1024, 1))
if ($vram -lt 8000) {
  Write-Host "Attention : moins de 8 Go de mémoire vidéo. Le serveur en prend ~4 Go : n'utilise-le que jeu fermé (« Préparer la voix »)." -ForegroundColor Yellow
}

# ── 2. Place disque ────────────────────────────────────────────────────────────
Step "Place disque"
$drive = (Split-Path -Qualifier ([System.IO.Path]::GetFullPath($InstallDir))).TrimEnd(":")
$free = [math]::Round((Get-PSDrive $drive).Free / 1GB, 1)
Write-Host "$free Go libres sur $drive`:"
if ($free -lt 12) { Fail "il faut au moins 12 Go libres sur $drive`: (Python, PyTorch, modèle)." }

# ── 3. Python 3.10 ou 3.11 ─────────────────────────────────────────────────────
Step "Python"
function Find-Python {
  # Installation « pour l'utilisateur » (winget, python.org) : chemin connu, même hors PATH.
  foreach ($v in "311", "310") {
    $exe = Join-Path $env:LOCALAPPDATA "Programs\Python\Python$v\python.exe"
    if (Test-Path $exe) { return $exe }
  }
  if (Get-Command py -ErrorAction SilentlyContinue) {
    foreach ($v in "3.11", "3.10") {
      # Version absente : `py` écrit sur stderr, ce qui lève une erreur sous PowerShell 5.1.
      try {
        $exe = & py "-$v" -c "import sys; print(sys.executable)" 2>$null
        if ($LASTEXITCODE -eq 0 -and $exe) { return "$exe".Trim() }
      } catch { }
    }
  }
  return $null
}
$python = Find-Python
if (-not $python -and (Get-Command winget -ErrorAction SilentlyContinue)) {
  Write-Host "Python 3.11 absent : installation pour ton compte Windows (winget)…"
  & winget install -e --id Python.Python.3.11 --scope user --silent --accept-package-agreements --accept-source-agreements
  $python = Find-Python
}
if (-not $python) {
  Fail "Python 3.10 ou 3.11 introuvable. Installe-le depuis https://www.python.org/downloads/ (case « py launcher » cochée), puis relance l'installation."
}
Write-Host "Python : $python"

# ── 4. Environnement à part ────────────────────────────────────────────────────
Step "Environnement Python ($InstallDir)"
New-Item -ItemType Directory -Force $InstallDir | Out-Null
$venvPy = Join-Path $InstallDir "venv\Scripts\python.exe"
if (-not (Test-Path $venvPy)) {
  & $python -m venv (Join-Path $InstallDir "venv")
  if ($LASTEXITCODE -ne 0) { Fail "création de l'environnement Python impossible." }
}
& $venvPy -m pip install --upgrade pip --quiet
if ($LASTEXITCODE -ne 0) { Fail "mise à jour de pip impossible (connexion ?)." }

# ── 5. PyTorch CUDA + Chatterbox ───────────────────────────────────────────────
Step "PyTorch CUDA et Chatterbox (plusieurs Go, plusieurs minutes)"
& $venvPy -m pip install chatterbox-tts --extra-index-url $torchIndex
if ($LASTEXITCODE -ne 0) { Fail "installation de chatterbox-tts impossible." }
$cuda = & $venvPy -c "import torch; print(torch.cuda.is_available())"
if ($cuda.Trim() -ne "True") { Fail "PyTorch ne voit pas la carte graphique (pilote NVIDIA trop ancien ?)." }

# ── 6. Serveur et voix ─────────────────────────────────────────────────────────
Step "Serveur et voix"
# Pack livré avec l'app : serveur à côté du script ; dépôt : dans scripts\voice-eval.
$serverSrc = if (Test-Path (Join-Path $here "local_tts_server.py")) { $here } else { Join-Path $here "..\voice-eval" }
foreach ($f in "local_tts_server.py", "_boot.py") {
  Copy-Item -Force (Join-Path $serverSrc $f) (Join-Path $InstallDir $f)
}
$voices = Join-Path $InstallDir "voices"
New-Item -ItemType Directory -Force $voices | Out-Null
if ($VoicesFrom) {
  Get-ChildItem -Path $VoicesFrom -Filter *.wav | ForEach-Object {
    Copy-Item -Force $_.FullName (Join-Path $voices $_.Name)
    Write-Host "Voix : $($_.Name)"
  }
}
$present = @(Get-ChildItem $voices -Filter *.wav | ForEach-Object { $_.BaseName })
foreach ($lang in "fr", "en", "es", "de", "it") {
  if (-not ($present | Where-Object { $_ -eq $lang -or $_ -like "*-$lang" })) {
    Write-Host "Pas de voix « $lang » : le serveur prendra sa voix anglaise pour cette langue (ajoute $lang.wav dans $voices)." -ForegroundColor Yellow
  }
}

# ── 7. Modèle ──────────────────────────────────────────────────────────────────
if (-not $SkipModel) {
  Step "Téléchargement du modèle (~3 Go)"
  & $venvPy -I -c "from chatterbox.mtl_tts import ChatterboxMultilingualTTS as M; M.from_pretrained(device='cpu'); print('modèle prêt')"
  if ($LASTEXITCODE -ne 0) { Fail "téléchargement du modèle impossible." }
}

# ── 8. Commande pour l'app ─────────────────────────────────────────────────────
$cmd = "`"$venvPy`" -I `"$(Join-Path $InstallDir 'local_tts_server.py')`" --voices `"$voices`""
Set-Content -Encoding utf8 (Join-Path $InstallDir "commande-app.txt") $cmd
Step "Terminé"
Write-Host "La voix locale est installée : LMU Stats Viewer la démarre tout seul quand il en a besoin." -ForegroundColor Green
Write-Host "(Commande du serveur, pour un lancement à la main : commande-app.txt)"
Wait-Close

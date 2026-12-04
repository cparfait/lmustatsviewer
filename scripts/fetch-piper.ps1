# fetch-piper.ps1 - Download the Piper engine (Windows) + neural voice models
# into src-tauri/resources/tts/ (kept out of git).
#
# Usage:  powershell -ExecutionPolicy Bypass -File scripts/fetch-piper.ps1
#
# Voices are configurable below. Prefer permissive licences (MIT / CC-BY).
# If a download fails (404), change the voice path and re-run; other files are
# not lost.

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"  # speeds up Invoke-WebRequest

# --- Configuration ---
$PiperRelease = "2023.11.14-2"
$PiperUrl = "https://github.com/rhasspy/piper/releases/download/$PiperRelease/piper_windows_amd64.zip"
$PiperSha256 = "f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea"

# language code (2 letters) -> voice path on HuggingFace rhasspy/piper-voices
# out = nom de fichier (= id de la voix). "<langue>" sert de voix par defaut.
$Voices = @(
  @{ out = "en"; path = "en/en_US/ryan/medium/en_US-ryan-medium"; sha256 = "abf4c274862564ed647ba0d2c47f8ee7c9b717d27bdad9219100eb310db4047a" },
  @{ out = "en_GB-alan-medium"; path = "en/en_GB/alan/medium/en_GB-alan-medium"; sha256 = "0a309668932205e762801f1efc2736cd4b0120329622adf62be09e56339d3330" },
  @{ out = "fr"; path = "fr/fr_FR/tom/medium/fr_FR-tom-medium"; sha256 = "bf65074ccdeeeeaa832e75edb1c0a513c01c9a972bdf085ff8a6e71ea234fd41" },
  @{ out = "fr_FR-siwis-medium"; path = "fr/fr_FR/siwis/medium/fr_FR-siwis-medium"; sha256 = "641d1ab097da2b81128c076810edb052b385decc8be3381814802a64a73baf99" },
  @{ out = "fr_FR-upmc-medium"; path = "fr/fr_FR/upmc/medium/fr_FR-upmc-medium"; sha256 = "9abb3800c199148897a9ed64e100d224f3de83579f100044174ad19418f1786f" },
  @{ out = "es"; path = "es/es_ES/davefx/medium/es_ES-davefx-medium"; sha256 = "6658b03b1a6c316ee4c265a9896abc1393353c2d9e1bca7d66c2c442e222a917" },
  @{ out = "es_MX-claude-high"; path = "es/es_MX/claude/high/es_MX-claude-high"; sha256 = "3ef40a71ea63852cd8ab7e6fa7d2ecdcfa67a0b47c9c48e3f10e02ee02083ea0" },
  @{ out = "de"; path = "de/de_DE/thorsten/medium/de_DE-thorsten-medium"; sha256 = "7e64762d8e5118bb578f2eea6207e1a35a8e0c30595010b666f983fc87bb7819" },
  @{ out = "de_DE-eva_k-x_low"; path = "de/de_DE/eva_k/x_low/de_DE-eva_k-x_low"; sha256 = "e88cf290fbfb768bf111330d2e8a46e376b0d85e3423a28bfebbc863a260dad8" },
  @{ out = "it"; path = "it/it_IT/paola/medium/it_IT-paola-medium"; sha256 = "6fc918b5a0ea6137382833dddfa567bffbe6a5060c02043c87192ee59c04210c" },
  @{ out = "it_IT-riccardo-x_low"; path = "it/it_IT/riccardo/x_low/it_IT-riccardo-x_low"; sha256 = "1368de15f123275a7ef951c9e5e30be0f58a032daa14a0da44037443c1d1d21b" }
)
# Pinned on a commit (immutable URLs), same commit and hashes as commands/assets.rs (TTS_VOICES).
$HfCommit = "e21c7de8d4eab79b902f0d61e662b3f21664b8d2"
$HfBase = "https://huggingface.co/rhasspy/piper-voices/resolve/$HfCommit"

# Integrity: a download whose SHA-256 differs from the pinned value is deleted and the
# script stops (audit 6.5). To change a version, update the URL AND its hash together.
function Assert-Sha256([string]$Path, [string]$Expected) {
  $got = (Get-FileHash -Algorithm SHA256 -Path $Path).Hash.ToLower()
  if ($got -ne $Expected.ToLower()) {
    Remove-Item $Path -Force
    throw "[sha256] $(Split-Path -Leaf $Path): expected $Expected, got $got"
  }
}

# --- Paths ---
$Root = Split-Path -Parent $PSScriptRoot
$TtsDir = Join-Path $Root "src-tauri/resources/tts"
$PiperDir = Join-Path $TtsDir "piper"
$VoicesDir = Join-Path $TtsDir "voices"
New-Item -ItemType Directory -Force -Path $TtsDir, $VoicesDir | Out-Null

# --- Piper binary ---
if (Test-Path (Join-Path $PiperDir "piper.exe")) {
  Write-Host "[piper] already present - skipped"
}
else {
  Write-Host "[piper] downloading $PiperUrl"
  $zip = Join-Path $env:TEMP "piper_windows_amd64.zip"
  Invoke-WebRequest -Uri $PiperUrl -OutFile $zip
  Assert-Sha256 $zip $PiperSha256
  Write-Host "[piper] extracting..."
  # The archive contains a top-level "piper/" folder -> extract into tts/
  Expand-Archive -Path $zip -DestinationPath $TtsDir -Force
  Remove-Item $zip -Force
  if (Test-Path (Join-Path $PiperDir "piper.exe")) {
    Write-Host "[piper] OK -> $PiperDir"
  }
  else {
    Write-Warning "[piper] piper.exe not found after extraction - check the archive."
  }
}

# --- Voices ---
foreach ($v in $Voices) {
  $code = $v.out
  $onnxUrl = "$HfBase/$($v.path).onnx"
  $jsonUrl = "$HfBase/$($v.path).onnx.json"
  $onnxOut = Join-Path $VoicesDir "$code.onnx"
  $jsonOut = Join-Path $VoicesDir "$code.onnx.json"

  if ((Test-Path $onnxOut) -and (Test-Path $jsonOut)) {
    Write-Host "[voice:$code] already present - skipped"
    continue
  }
  try {
    Write-Host "[voice:$code] $($v.path)"
    Invoke-WebRequest -Uri $onnxUrl -OutFile $onnxOut
    Assert-Sha256 $onnxOut $v.sha256
    Invoke-WebRequest -Uri $jsonUrl -OutFile $jsonOut
    Write-Host "[voice:$code] OK"
  }
  catch {
    # A wrong hash is never a warning: stop the build.
    if ($_.Exception.Message -like "*sha256*") { throw }
    Write-Warning "[voice:$code] failed ($onnxUrl): $($_.Exception.Message)"
    Write-Warning "  -> adjust the voice path at the top of the script and re-run."
  }
}

Write-Host ""
Write-Host "Done. Contents of ${TtsDir}:"
Get-ChildItem -Recurse $TtsDir | Select-Object FullName | Format-Table -AutoSize

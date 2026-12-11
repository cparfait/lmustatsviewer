# CLI native de piper1-gpl (libpiper), compilée pour Windows x64 avec MSVC. Essai du
# 2026-12-11 : pas plus rapide dans l'app, qui garde le piper.exe 2023 (D-54). Gardé
# pour rouvrir la question (voix découpées, API C) sans tout refaire.
#
#   powershell -ExecutionPolicy Bypass -File scripts/piper-build/build.ps1
#
# Options : -Tag v1.9.0 (version de piper1-gpl), -Work C:\tmp\piper-build (hors dépôt).
# Résultat : <Work>\dist\ (piper.exe + DLL + espeak-ng-data), prêt à copier dans
# src-tauri/resources/tts/piper/. Les correctifs appliqués sont dans patches/ : la
# licence GPL-3.0 de piper1-gpl impose de publier le source de ce qu'on distribue.
param(
  [string]$Tag = "v1.9.0",
  [string]$Work = "C:\tmp\piper-build"
)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

# Visual Studio (Build Tools 2022 ou plus récent) avec les outils C++ x64.
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
# L'installation doit avoir les outils CMake (CMake + Ninja livrés avec Visual Studio).
$vs = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 Microsoft.VisualStudio.Component.VC.CMake.Project -property installationPath
if (-not $vs) { throw "Visual Studio avec les outils C++ x64 et CMake introuvable." }
$devCmd = Join-Path $vs "Common7\Tools\VsDevCmd.bat"
# VsDevCmd appelle vswhere par son nom : son dossier doit être dans le PATH.
$env:PATH = "$(Split-Path $vswhere);$env:PATH"
Write-Host "== Visual Studio : $vs"

$src = Join-Path $Work "src"
if (-not (Test-Path $src)) {
  git clone --depth 1 --branch $Tag https://github.com/OHF-Voice/piper1-gpl.git $src
  if ($LASTEXITCODE) { throw "git clone a échoué" }
  foreach ($p in Get-ChildItem (Join-Path $here "patches") -Filter *.patch | Sort-Object Name) {
    git -C $src apply --whitespace=nowarn $p.FullName
    if ($LASTEXITCODE) { throw "correctif $($p.Name) non appliqué" }
    Write-Host "== correctif $($p.Name)"
  }
}

$lib = Join-Path $src "libpiper"
$build = Join-Path $Work "build"
$install = Join-Path $Work "install"
$cmd = "`"$devCmd`" -arch=x64 -host_arch=x64 -no_logo && " +
  "cmake -S `"$lib`" -B `"$build`" -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=`"$install`" && " +
  "cmake --build `"$build`" --config Release && " +
  "cmake --install `"$build`" --config Release"
cmd /c $cmd
if ($LASTEXITCODE) { throw "compilation échouée" }

# dist\ : ce que l'app embarque (exe renommé piper.exe, DLL, données espeak-ng).
$bin = Join-Path $install "bin"
$dist = Join-Path $Work "dist"
if (Test-Path $dist) { Remove-Item -Recurse -Force $dist }
New-Item -ItemType Directory $dist | Out-Null
Copy-Item (Join-Path $bin "*.dll") $dist
Copy-Item (Join-Path $bin "piper_exe.exe") (Join-Path $dist "piper.exe")
Copy-Item -Recurse (Join-Path $bin "espeak-ng-data") (Join-Path $dist "espeak-ng-data")
& (Join-Path $dist "piper.exe") --version
Write-Host "== Fini : $dist"

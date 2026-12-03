@echo off
rem Depot des paquets de voix sur le VPS depuis cmd / PowerShell (voir upload-packs.sh).
rem   community\scripts\upload-packs.cmd [langues...]
setlocal
set "GITBASH=%ProgramFiles%\Git\bin\bash.exe"
if not exist "%GITBASH%" (
  echo Git Bash introuvable : %GITBASH%
  exit /b 1
)
"%GITBASH%" "%~dp0upload-packs.sh" %*

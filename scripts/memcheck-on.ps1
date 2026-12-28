#Requires -Version 5.1
<#
.SYNOPSIS
    Active la vérification mémoire de Windows (« page heap ») pour LMU Stats Viewer.

.DESCRIPTION
    Sert à trouver l'origine d'un plantage « mémoire abîmée » (code 0xc0000374). En temps normal,
    Windows ne voit le dégât que plus tard, dans un code innocent. Avec cette vérification, l'app
    s'arrête sur l'instruction qui écrit au mauvais endroit, et une image mémoire complète est gardée.

    Deux réglages sont posés, pour le seul programme `lmustatsviewer.exe` (version installée et app
    de dev, qui portent le même nom) :

      1. Image File Execution Options : GlobalFlag = 0x02000000, PageHeapFlags = 3 ;
      2. Windows Error Reporting, LocalDumps : DumpType = 2 (image complète), DumpCount = 2.

    Chaque clé reçoit une marque (`LmuMemcheck`) : `memcheck-off.ps1` ne retire que ce qui la porte.
    Un réglage déjà présent, posé par un autre outil, n'est jamais remplacé.

    L'app est un peu plus lente et prend plus de mémoire tant que la vérification est active : à
    couper dès le plantage obtenu. Les droits administrateur sont demandés par Windows au lancement.

    Le réglage ne vaut que pour une app lancée après. Relancer ce script pendant qu'elle est
    ouverte dit si la vérification y tourne vraiment.

    Une image mémoire complète contient tout ce que l'app a en mémoire, clés d'accès comprises :
    ne pas la partager ni la ranger dans le dépôt.

.PARAMETER CrashDumps
    Dossier des images mémoire. Rempli tout seul.

.PARAMETER Elevated
    Usage interne : le script s'est relancé en administrateur.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts/memcheck-on.ps1

.NOTES
    Codes de sortie : 0 = active, 1 = droits refusés, 2 = réglage étranger déjà présent, 3 = échec.
#>
[CmdletBinding()]
param(
    [string]$CrashDumps = (Join-Path $env:LOCALAPPDATA 'CrashDumps'),
    [switch]$Elevated
)

$ErrorActionPreference = 'Stop'

$app = 'lmustatsviewer.exe'
$mark = 'LmuMemcheck'
$ifeoKey = "SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\$app"
$dumpKey = "SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps\$app"

function Write-Step([string]$Text) { Write-Host "-- $Text" }
function Write-Ok([string]$Text) { Write-Host "   OK  $Text" -ForegroundColor Green }
function Write-Info([string]$Text) { Write-Host "   ..  $Text" -ForegroundColor DarkGray }
function Write-Warn2([string]$Text) { Write-Host "   !   $Text" -ForegroundColor Yellow }
function Write-Err2([string]$Text) { Write-Host "   X   $Text" -ForegroundColor Red }

# La fenêtre administrateur se ferme avec le script : on laisse le temps de lire.
function Exit-Script([int]$Code) {
    if ($Elevated) { Write-Host ''; $null = Read-Host 'Entrée pour fermer' }
    exit $Code
}

function Test-Admin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    return ([Security.Principal.WindowsPrincipal]$id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

# Vue 64 bits demandée explicitement : un PowerShell 32 bits écrirait à côté.
function Open-Hive {
    return [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::LocalMachine, [Microsoft.Win32.RegistryView]::Registry64)
}

# Clé présente, non vide et sans notre marque : elle vient d'un autre outil.
function Test-ForeignKey($Hive, [string]$Path) {
    $key = $Hive.OpenSubKey($Path)
    if ($null -eq $key) { return $false }
    try {
        if ($null -ne $key.GetValue($mark)) { return $false }
        return (($key.ValueCount + $key.SubKeyCount) -gt 0)
    } finally { $key.Close() }
}

# Marque posée en premier : une écriture interrompue reste retirable par memcheck-off.ps1.
function Set-MarkedKey($Hive, [string]$Path, [hashtable]$Values, [string]$Stamp) {
    $key = $Hive.CreateSubKey($Path)
    try {
        $key.SetValue($mark, $Stamp, [Microsoft.Win32.RegistryValueKind]::String)
        foreach ($name in $Values.Keys) {
            $key.SetValue($name, $Values[$name], [Microsoft.Win32.RegistryValueKind]::DWord)
        }
    } finally { $key.Close() }
}

# Windows charge verifier.dll dans un programme vérifié. $null = liste des modules illisible.
function Test-Checked($Process) {
    try { return (@($Process.Modules | Where-Object { $_.ModuleName -eq 'verifier.dll' }).Count -gt 0) } catch { return $null }
}

# --- 1. Droits administrateur ------------------------------------------------------------------

if (-not (Test-Admin)) {
    Write-Step "Droits administrateur : Windows va demander ton accord"
    $line = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -CrashDumps `"$CrashDumps`" -Elevated"
    try {
        $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $line -Wait -PassThru
        if ($p.ExitCode -eq 0) { Write-Ok "Vérification mémoire active" } else { Write-Err2 "Non activée (code $($p.ExitCode))" }
        exit $p.ExitCode
    } catch {
        Write-Err2 "Accord refusé : rien n'a été changé"
        exit 1
    }
}

# --- 2. Réglages -------------------------------------------------------------------------------

try {
    $hive = Open-Hive

    Write-Step "Vérification mémoire pour $app"
    foreach ($path in @($ifeoKey, $dumpKey)) {
        if (Test-ForeignKey $hive $path) {
            Write-Err2 "Un autre outil a déjà un réglage ici : HKLM\$path"
            Write-Info "Rien n'a été changé"
            Exit-Script 2
        }
    }

    $stamp = (Get-Date).ToString('s')
    Set-MarkedKey $hive $dumpKey @{ DumpType = 2; DumpCount = 2 } $stamp
    Write-Ok "Image mémoire complète en cas de plantage"
    Set-MarkedKey $hive $ifeoKey @{ GlobalFlag = 0x02000000; PageHeapFlags = 3 } $stamp
    Write-Ok "Vérification mémoire active"
} catch {
    Write-Err2 "Échec : $($_.Exception.Message)"
    Write-Info "Lance memcheck-off.ps1 pour retirer ce qui a pu être posé"
    Exit-Script 3
}

# --- 3. À savoir avant de rouler ---------------------------------------------------------------

Write-Step "Avant de rouler"
$running = @(Get-Process -Name 'lmustatsviewer' -ErrorAction SilentlyContinue)
if ($running.Count -eq 0) { Write-Info "Lance LMU Stats Viewer comme d'habitude" }
foreach ($p in $running) {
    if (Test-Checked $p) {
        Write-Ok "LMU Stats Viewer est ouvert et vérifié : tu peux rouler"
    } else {
        Write-Warn2 "LMU Stats Viewer est ouvert sans la vérification : quitte-le (icône près de l'horloge) puis relance-le"
    }
}
try {
    $freeRam = (Get-CimInstance Win32_OperatingSystem -ErrorAction Stop).FreePhysicalMemory / 1MB
    if ($freeRam -lt 6) { Write-Warn2 ("Mémoire libre : {0:n1} Go. Ferme ce qui ne sert pas (navigateur, IA locale)" -f $freeRam) }
} catch { }
try {
    $drive = New-Object System.IO.DriveInfo ([System.IO.Path]::GetPathRoot($CrashDumps))
    $freeDisk = $drive.AvailableFreeSpace / 1GB
    if ($freeDisk -lt 15) { Write-Warn2 ("Disque : {0:n0} Go libres. Une image mémoire peut prendre plusieurs Go" -f $freeDisk) }
} catch { }
Write-Info "Après un plantage, l'image est dans $CrashDumps"
Write-Info "Ne la partage pas : elle peut contenir tes clés d'accès (IA, communauté)"
Write-Info "Pour couper : scripts\memcheck-off.ps1"
Exit-Script 0

#Requires -Version 5.1
<#
.SYNOPSIS
    Coupe la vérification mémoire posée par `memcheck-on.ps1` pour LMU Stats Viewer.

.DESCRIPTION
    Retire les réglages de `lmustatsviewer.exe` qui portent la marque `LmuMemcheck`, et eux seuls :
    un réglage posé par un autre outil reste en place. Les clés ne sont supprimées que si elles
    sont vides ensuite. Les images mémoire gardées pendant la vérification sont listées, jamais
    effacées : elles servent à lire le plantage.

    Peut être lancé plusieurs fois sans risque.

.PARAMETER CrashDumps
    Dossier des images mémoire. Rempli tout seul.

.PARAMETER Elevated
    Usage interne : le script s'est relancé en administrateur.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts/memcheck-off.ps1

.NOTES
    Codes de sortie : 0 = coupée, 1 = droits refusés, 3 = échec.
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

# Vue 64 bits demandée explicitement : un PowerShell 32 bits lirait à côté.
function Open-Hive {
    return [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::LocalMachine, [Microsoft.Win32.RegistryView]::Registry64)
}

# Retire nos valeurs d'une clé marquée, puis la clé si elle est vide. La marque part en dernier :
# un retrait interrompu peut être repris. Renvoie la date d'activation, ou $null si rien à faire.
function Remove-MarkedKey($Hive, [string]$Path, [string[]]$Names) {
    $key = $Hive.OpenSubKey($Path, $true)
    if ($null -eq $key) { Write-Info "Déjà retiré : HKLM\$Path"; return $null }
    $empty = $false
    try {
        $stamp = $key.GetValue($mark)
        if ($null -eq $stamp) { Write-Warn2 "Laissé en place, posé par un autre outil : HKLM\$Path"; return $null }
        foreach ($name in $Names) { $key.DeleteValue($name, $false) }
        $key.DeleteValue($mark, $false)
        $empty = (($key.ValueCount + $key.SubKeyCount) -eq 0)
    } finally { $key.Close() }
    if ($empty) { $Hive.DeleteSubKey($Path, $false) }
    Write-Ok "Retiré : HKLM\$Path"
    return $stamp
}

# --- 1. Droits administrateur ------------------------------------------------------------------

if (-not (Test-Admin)) {
    Write-Step "Droits administrateur : Windows va demander ton accord"
    $line = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -CrashDumps `"$CrashDumps`" -Elevated"
    try {
        $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $line -Wait -PassThru
        if ($p.ExitCode -eq 0) { Write-Ok "Vérification mémoire coupée" } else { Write-Err2 "Échec (code $($p.ExitCode))" }
        exit $p.ExitCode
    } catch {
        Write-Err2 "Accord refusé : la vérification reste active"
        exit 1
    }
}

# --- 2. Réglages -------------------------------------------------------------------------------

$since = $null
try {
    $hive = Open-Hive
    Write-Step "Vérification mémoire de $app"
    $a = Remove-MarkedKey $hive $ifeoKey @('GlobalFlag', 'PageHeapFlags')
    $b = Remove-MarkedKey $hive $dumpKey @('DumpType', 'DumpCount')
    foreach ($s in @($a, $b)) { if ($s -and -not $since) { $since = [datetime]$s } }
} catch {
    Write-Err2 "Échec : $($_.Exception.Message)"
    Exit-Script 3
}

if (Get-Process -Name 'lmustatsviewer' -ErrorAction SilentlyContinue) {
    Write-Warn2 "LMU Stats Viewer est ouvert : relance-le pour qu'il retrouve sa vitesse normale"
}

# --- 3. Images mémoire obtenues ----------------------------------------------------------------

if ($since) {
    Write-Step "Images mémoire depuis l'activation ($($since.ToString('dd/MM/yyyy HH:mm')))"
    $dumps = @(Get-ChildItem -LiteralPath $CrashDumps -Filter "$app*.dmp" -ErrorAction SilentlyContinue |
        Where-Object { $_.LastWriteTime -ge $since } | Sort-Object LastWriteTime)
    if ($dumps.Count -eq 0) { Write-Info "Aucune : l'app n'a pas planté" }
    foreach ($d in $dumps) { Write-Ok ("{0}  ({1:n0} Mo)" -f $d.FullName, ($d.Length / 1MB)) }
}
Exit-Script 0

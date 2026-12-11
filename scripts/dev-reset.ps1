#Requires -Version 5.1
<#
.SYNOPSIS
    Débloque `npm run tauri dev` : arrête la session de dev restée en vie et vérifie que le port 5173 est libre.

.DESCRIPTION
    Sur Windows, `npm run tauri dev` cesse de démarrer dans deux cas, traités ici :

      1. `src-tauri\target\debug\lmustatsviewer.exe` tourne encore alors que son serveur Vite est
         mort (terminal fermé, Ctrl+C sur le parent seul, fenêtre fermée alors que l'icône tray
         garde l'app). Windows interdit de réécrire un exécutable en cours d'exécution : au premier
         changement de code, l'édition de liens de cargo échoue (`Accès refusé, os error 5`) et
         `tauri dev` s'arrête sans ouvrir de fenêtre. Le processus est arrêté, puis le verrou est
         vérifié par une ouverture exclusive du fichier.

      2. Un `node` (Vite) survivant garde le port 5173. `vite.config.ts` est en `strictPort: true` :
         Vite échoue au lieu de glisser sur 5174, et Tauri signale `beforeDevCommand` en erreur.
         Les propriétaires du port sont identifiés (il peut y en avoir deux : écoute IPv4 et IPv6)
         et arrêtés **avec leur arbre** — tuer le seul `node vite.js` ne suffit pas, le CLI Tauri
         relance son `beforeDevCommand`.

    Seul l'exécutable de **développement** (`target\debug`) est ciblé : l'app installée n'est
    jamais touchée. Un processus étranger au dépôt sur le port n'est jamais arrêté sans `-Force`.

.PARAMETER Launch
    Lance `npm run tauri:dev` après le nettoyage (c'est ce que fait `npm run dev:reset`).

.PARAMETER Port
    Port du serveur de dev Vite. 5173 par défaut (cf. `vite.config.ts`).

.PARAMETER Force
    Arrête aussi un processus étranger au dépôt qui garderait le port (par défaut : refus, code 1).

.EXAMPLE
    npm run dev:reset        # nettoie, vérifie, puis lance `tauri dev`

.EXAMPLE
    npm run dev:clean        # nettoie et vérifie seulement

.NOTES
    Codes de sortie : 0 = prêt, 1 = port occupé par un tiers, 2 = exécutable toujours verrouillé,
    3 = `tauri dev` a échoué au lancement.
#>
[CmdletBinding()]
param(
    [switch]$Launch,
    [int]$Port = 5173,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root 'src-tauri\target\debug\lmustatsviewer.exe'

function Write-Step([string]$Text) { Write-Host "-- $Text" }
function Write-Ok([string]$Text) { Write-Host "   OK  $Text" -ForegroundColor Green }
function Write-Info([string]$Text) { Write-Host "   ..  $Text" -ForegroundColor DarkGray }
function Write-Warn2([string]$Text) { Write-Host "   !   $Text" -ForegroundColor Yellow }
function Write-Err2([string]$Text) { Write-Host "   X   $Text" -ForegroundColor Red }

# Chemin d'un processus, ou $null si le système refuse de le lire (droits, processus protégé).
function Get-ProcessPath($Process) {
    try { return $Process.Path } catch { return $null }
}

# Ligne de commande d'un processus, ou $null si CIM est indisponible (le tri est alors prudent).
function Get-ProcessCommandLine([int]$ProcessId) {
    try {
        return (Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction Stop).CommandLine
    } catch { return $null }
}

# Le processus appartient-il à ce dépôt ? $null = impossible à dire (CIM indisponible).
function Test-OwnedByRepo([int]$ProcessId) {
    $cmd = Get-ProcessCommandLine $ProcessId
    if (-not $cmd) { return $null }
    return $cmd.ToLower().Contains($root.ToLower())
}

# Une simple lecture réussit même sur un .exe en cours d'exécution : seule une ouverture
# en écriture exclusive révèle le verrou Windows.
function Test-FileLocked([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { return $false }
    try {
        $fs = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
        $fs.Close()
        $fs.Dispose()
        return $false
    } catch {
        return $true
    }
}

# Propriétaires du port en écoute. Il peut y en avoir deux (écoute IPv4 *et* IPv6) : n'en tuer
# qu'un laisserait le port occupé, donc on renvoie la liste complète, dédoublonnée.
function Get-PortOwners([int]$PortNumber) {
    $pids = @()
    foreach ($line in (netstat -ano | Select-String -Pattern ":$PortNumber\s" | Select-String -Pattern 'LISTENING')) {
        $m = [regex]::Match($line.Line, ":$PortNumber\s+\S+\s+LISTENING\s+(\d+)")
        if ($m.Success) { $pids += [int]$m.Groups[1].Value }
    }
    return @($pids | Sort-Object -Unique)
}

# Arrête un processus. `Stop-Process` d'abord (fiable et sans sortie parasite) ; `taskkill /T` en
# repli pour couper la descendance d'un CLI qui relaierait sinon son enfant. La préférence d'erreur
# est abaissée le temps de l'appel : sous 'Stop', le stderr natif de taskkill devient terminal.
function Stop-Tree([int]$ProcessId) {
    try {
        Stop-Process -Id $ProcessId -Force -ErrorAction Stop
        return $true
    } catch {
        $previous = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            $null = & taskkill.exe /PID $ProcessId /T /F 2>&1
            return ($LASTEXITCODE -eq 0)
        } catch {
            return $false
        } finally {
            $ErrorActionPreference = $previous
        }
    }
}

# --- 1. App de dev restée en vie -------------------------------------------------------------

Write-Step "App de dev restante (target\debug\lmustatsviewer.exe)"
$stopped = @()
if (-not (Test-Path -LiteralPath $exe)) {
    Write-Info "binaire absent (premier build) — rien à arrêter"
} else {
    foreach ($proc in @(Get-Process -Name 'lmustatsviewer' -ErrorAction SilentlyContinue)) {
        $path = Get-ProcessPath $proc
        # Chemin illisible : on ne tue pas à l'aveugle (ce pourrait être l'app installée).
        if (-not $path) {
            Write-Warn2 "PID $($proc.Id) : chemin illisible, laissé intact"
            continue
        }
        if ($path -ieq $exe) {
            if (Stop-Tree $proc.Id) { $stopped += $proc.Id }
            else { Write-Warn2 "PID $($proc.Id) : arrêt impossible" }
        } else {
            Write-Info "PID $($proc.Id) : autre binaire ($path), laissé intact"
        }
    }
    if ($stopped.Count -gt 0) { Write-Ok "arrêté : PID $($stopped -join ', ')" }
    else { Write-Info "aucune app de dev à arrêter" }
}

# --- 2. CLI Tauri supervisors restés vivants -------------------------------------------------

Write-Step "CLI Tauri / npm de dev restés vivants (ils relancent Vite)"
# Sur Windows, `npm run tauri dev` et Vite tournent tous deux en `node.exe` : on ne garde que les
# processus dont la ligne de commande cite ce dépôt, et on laisse `cargo` tranquille (un `cargo
# build` d'un autre terminal n'est pas un superviseur de dev).
$cli = @()
$candidates = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -in @('tauri', 'node', 'npm', 'npx') })
foreach ($proc in $candidates) {
    if ((Test-OwnedByRepo $proc.Id) -eq $true) {
        if (Stop-Tree $proc.Id) { $cli += "$($proc.ProcessName) (PID $($proc.Id))" }
        else { Write-Warn2 "$($proc.ProcessName) (PID $($proc.Id)) : arrêt impossible" }
    }
}
if ($cli.Count -gt 0) { Write-Ok "arrêté : $($cli -join ', ')" }
else { Write-Info "aucun CLI de dev à arrêter" }

# --- 3. Verrou de l'exécutable ---------------------------------------------------------------

Write-Step "Verrou de l'exécutable (Windows interdit de réécrire un .exe en cours d'exécution)"
$locked = $true
for ($i = 0; $i -lt 32; $i++) {
    $locked = Test-FileLocked $exe
    if (-not $locked) { break }
    Start-Sleep -Milliseconds 250
}
if ($locked) {
    Write-Err2 "toujours verrouillé : un processus tient encore le fichier"
    Write-Info "identifie-le : Get-Process lmustatsviewer | Select-Object Id,Path"
    exit 2
}
Write-Ok "fichier réinscriptible - cargo pourra relier"

# --- 4. Port du serveur de dev ---------------------------------------------------------------

Write-Step "Port $Port (vite.config.ts est en strictPort : occupé = échec de beforeDevCommand)"
$owners = @(Get-PortOwners $Port)

if ($owners.Count -eq 0) {
    Write-Ok "port libre"
} else {
    $first = $owners[0]
    $ownerProc = Get-Process -Id $first -ErrorAction SilentlyContinue
    $ownerName = if ($ownerProc) { $ownerProc.ProcessName } else { 'inconnu' }
    $owned = Test-OwnedByRepo $first
    # Un node sur le port fixé du projet est le serveur de dev (Vite glisse sur 5174 s'il
    # n'a pas pu prendre 5173 : le tenir ici signifie qu'il est bien à nous).
    $probablyOurs = ($owned -eq $true) -or ($ownerName -eq 'node')

    if ($probablyOurs -or $Force) {
        $why = if ($owned -eq $true) { 'appartient au dépôt' } elseif ($ownerName -eq 'node') { 'serveur de dev Node sur le port du projet' } else { '-Force' }
        Write-Info "propriétaire(s) : $($owners -join ', ') ($ownerName) - $why - arrêt de l'arbre"
        foreach ($pidOwner in $owners) { $null = Stop-Tree $pidOwner }
        for ($i = 0; $i -lt 12; $i++) {
            if (@(Get-PortOwners $Port).Count -eq 0) { break }
            Start-Sleep -Milliseconds 250
        }
        $remaining = @(Get-PortOwners $Port)
        if ($remaining.Count -gt 0) {
            Write-Err2 "le port $Port est toujours occupé après l'arrêt (PID $($remaining -join ', '))"
            exit 1
        }
        Write-Ok "port $Port libéré"
    } else {
        Write-Err2 "port $Port tenu par $ownerName (PID $($owners -join ', ')), étranger au dépôt - non arrêté"
        $cmd = Get-ProcessCommandLine $first
        if ($cmd) { Write-Info "commande : $cmd" }
        Write-Info "libère-le, ou relance avec : npm run dev:clean -- -Force"
        exit 1
    }
}

# --- 5. Lancement ----------------------------------------------------------------------------

if ($Launch) {
    Write-Step "Lancement de tauri dev"
    Push-Location $root
    try {
        & npm run tauri:dev
        $code = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    if ($code -ne 0) {
        Write-Err2 "tauri dev a quitté avec le code $code"
        exit 3
    }
    exit 0
}

Write-Ok "prêt : npm run tauri dev"
exit 0

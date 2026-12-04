# Capture une série d'écrans de LMU Stats Viewer pour le site.
#
# Le script vous guide écran par écran : il affiche celui à afficher, attend
# que vous appuyiez sur Entrée, puis capture. Vous gardez donc la main sur
# l'application et sur le moment de la prise.
#
# Usage (depuis community/site, les captures vont dans assets/img/shots) :
#   powershell -ExecutionPolicy Bypass -File ../site-tools/capture-set.ps1 -Theme dark
#   powershell -ExecutionPolicy Bypass -File ../site-tools/capture-set.ps1 -Theme light -Set live
#
#   -Theme dark|light   suffixe des fichiers produits (obligatoire)
#   -Set   site|all|live|app|new  sous-ensemble d'écrans (site par défaut = les
#                       8 écrans que le site affiche aujourd'hui ; all = tous ;
#                       new = seulement les écrans ajoutés en 1.0.10)
#   -Delay 2            secondes d'attente après Entrée, le temps de lâcher
#                       le clavier et de laisser l'interface se stabiliser

param(
  [Parameter(Mandatory = $true)][ValidateSet("dark", "light")][string]$Theme,
  [ValidateSet("site", "all", "live", "app", "new")][string]$Set = "site",
  [int]$Delay = 2,
  [string]$OutDir = "assets/img/shots"
)

Add-Type -AssemblyName System.Drawing

$app = @(
  @{ f = "profile";        d = "Profil pilote" },
  @{ f = "records";        d = "Records - meilleurs temps par circuit" },
  @{ f = "leaderboard";    d = "Classements - Ma position (classement communautaire)" },
  @{ f = "sessions";       d = "Sessions - la liste complete" },
  @{ f = "session-detail"; d = "Detail d'une course - onglet Resultat" },
  @{ f = "session-laps";   d = "Detail d'une course - onglet Tours" },
  @{ f = "references";     d = "References OhneSpeed" },
  @{ f = "setups";         d = "Garage - liste des setups" },
  @{ f = "setup-editor";   d = "Editeur de setup" },
  @{ f = "telemetry-list"; d = "Telemetrie - liste des enregistrements" },
  @{ f = "telemetry";      d = "Telemetrie - VUE STUDIO (pas la vue classique), un virage selectionne, reference chargee (premier ecran du site)" },
  @{ f = "overlays";       d = "Overlays - plusieurs widgets ACTIFS (pas la page vide)" },
  @{ f = "config-ai";      d = "Config - Coach IA" },
  @{ f = "config";         d = "Config - Joueur & dossiers" },
  @{ f = "changelog";      d = "Notes de version (un theme deplie, ex. Ingenieur et radio)" }
)

# Ecrans ajoutes en 1.0.10. La galerie du site les garde caches tant que
# l'image n'existe pas : on peut deployer le site avant de les avoir pris.
# `p` / `w` : processus et titre de fenetre a capturer, si ce n'est pas l'app
# (la regie tablette s'affiche dans un navigateur).
$new = @(
  @{ f = "strategy";         d = "Strategie - plan de course (etape 2), avec un plan rempli" },
  @{ f = "telemetry-studio"; d = "Telemetrie - VUE STUDIO (pas la vue classique), un virage selectionne, reference chargee" },
  @{ f = "setup-compare";    d = "Setups - comparaison A/B avec l'analyse detaillee ouverte" },
  @{ f = "session-debrief";  d = "Detail d'une course - onglet Debrief" },
  @{ f = "config-home";      d = "Config - vue d'ensemble (cartes), ingenieur radio et Coach IA actives" },
  @{ f = "tablet";           d = "Regie tablette - ecran Classement, dans Edge en plein ecran (F11)"; p = "msedge"; w = "" }
)

$live = @(
  @{ f = "live-overview";  d = "LIVE - onglet Vue d'ensemble, en session (ingenieur actif)" },
  @{ f = "live-standings"; d = "LIVE - onglet Classement" },
  @{ f = "live-telemetry"; d = "LIVE - onglet Telemetrie" },
  @{ f = "live-map";       d = "LIVE - onglet Carte 2D" },
  @{ f = "live-coach";     d = "LIVE - onglet Coach IA" }
)

# Ecrans affiches par le site depuis la refonte de l'accueil (decembre 2026) :
# premier ecran et 3 ecrans forts (telemetry, live-overview, overlays), galerie
# (records, sessions, leaderboard, setup-editor + les 3 memes), page des notes
# de version (changelog). Les autres images de assets/img/shots ne servent plus.
$siteNames = @("telemetry", "live-overview", "overlays", "records", "sessions", "leaderboard", "setup-editor", "changelog")
$all = $app + $new + $live
$site = @($siteNames | ForEach-Object { $n = $_; $all | Where-Object { $_.f -eq $n } })

switch ($Set) {
  "live" { $screens = $live }
  "app"  { $screens = $app }
  "new"  { $screens = $new }
  "all"  { $screens = $all }
  default { $screens = $site }
}

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$capture = Join-Path $here "capture.ps1"
if (-not (Test-Path $capture)) { Write-Error "capture.ps1 introuvable a cote de ce script"; exit 1 }

Write-Host ""
Write-Host "  Captures pour le site - theme $Theme - $($screens.Count) ecrans" -ForegroundColor Cyan
Write-Host "  Entree = capturer   |   S = sauter   |   Q = arreter" -ForegroundColor DarkGray
Write-Host ""

$done = 0; $skipped = 0
foreach ($s in $screens) {
  $out = Join-Path $OutDir "$($s.f)-$Theme.png"

  Write-Host "  -> " -NoNewline -ForegroundColor Yellow
  Write-Host "$($s.d)" -NoNewline
  Write-Host "   [$($s.f)-$Theme.png]" -ForegroundColor DarkGray

  $answer = Read-Host "     pret ?"
  if ($answer -match '^[qQ]') { Write-Host "  Arret demande." -ForegroundColor DarkGray; break }
  if ($answer -match '^[sS]') { $skipped++; Write-Host "     saute" -ForegroundColor DarkGray; Write-Host ""; continue }

  Start-Sleep -Seconds $Delay
  $extra = @()
  if ($s.p) { $extra += @("-ProcessName", $s.p, "-TitleLike", $s.w) }
  & powershell -NoProfile -ExecutionPolicy Bypass -File $capture -Out $out @extra | Out-Null

  if (Test-Path $out) {
    $img = [System.Drawing.Image]::FromFile($out)
    $size = "$($img.Width)x$($img.Height)"
    $img.Dispose()
    Write-Host "     capture ($size)" -ForegroundColor Green
    $done++
  } else {
    Write-Host "     ECHEC" -ForegroundColor Red
  }
  Write-Host ""
}

Write-Host ""
Write-Host "  $done capture(s), $skipped saut(s)." -ForegroundColor Cyan
Write-Host "  Relancez avec -Theme $(if ($Theme -eq 'dark') { 'light' } else { 'dark' }) pour l'autre variante." -ForegroundColor DarkGray
Write-Host ""
